use crate::{
    wrap::{is_skin, SkinMap, Wrap},
    Result,
};
use image::RgbaImage;
use serde_json::{json, Value};

#[derive(Clone, Copy)]
struct Axis {
    origin: [f32; 2],
    cos: f32,
    sin: f32,
}

impl Axis {
    fn point(self, x: f32, y: f32) -> [f32; 2] {
        [
            self.origin[0] + self.cos * x - self.sin * y,
            self.origin[1] + self.sin * x + self.cos * y,
        ]
    }

    fn skin_support(self, photo: &RgbaImage, width: f32) -> bool {
        let mut matches = 0;
        let mut contours = 0;
        for step in -3..=3 {
            let y = step as f32 * width * 0.25;
            let Some((offset, span)) = self.section(photo, y) else {
                continue;
            };
            if offset.abs() > width * 0.32 || !(0.51..=1.56).contains(&(span / width)) {
                continue;
            }
            contours += 1;
            let mut row = 0;
            for across in -2..=2 {
                let [x, y] = self.point(offset + across as f32 * span * 0.14, y);
                if let Some(p) = photo.get_pixel_checked(x as u32, y as u32) {
                    if is_skin(p) {
                        row += 1;
                    }
                }
            }
            if row >= 3 {
                matches += 1;
            }
        }
        contours >= 6 && matches >= 5
    }

    fn curvature(self, photo: &RgbaImage, width: f32) -> Option<f32> {
        // Opposing samples cancel a linear lighting gradient. Use the median across
        // sections to keep a single tattoo or specular highlight from driving the fit.
        let mut relief = Vec::new();
        for row in -3..=3 {
            let y = row as f32 * width * 0.15;
            let Some((offset, span)) = self.section(photo, y) else {
                continue;
            };
            let luma = |u: f32| {
                let [px, py] = self.point(offset + u * span, y);
                let pixel = photo.get_pixel_checked(px as u32, py as u32)?;
                if !is_skin(pixel) {
                    return None;
                }
                let [r, g, b, _] = pixel.0.map(f32::from);
                Some(0.299 * r + 0.587 * g + 0.114 * b)
            };
            if let (Some(left), Some(mid), Some(right)) = (luma(-0.4), luma(0.), luma(0.4)) {
                let falloff = 1. - (left + right) / (2. * mid.max(1.));
                if (0.025..0.48).contains(&falloff) && (left - right).abs() < mid * 0.45 {
                    relief.push(falloff);
                }
            }
        }
        if relief.len() < 4 {
            return None;
        }
        relief.sort_unstable_by(f32::total_cmp);
        Some((0.55 + relief[relief.len() / 2] * 1.45).min(1.))
    }

    fn section(self, photo: &RgbaImage, y: f32) -> Option<(f32, f32)> {
        let sample = |d: f32| {
            let [x, y] = self.point(d, y);
            if x < 0. || y < 0. {
                return None;
            }
            photo.get_pixel_checked(x as u32, y as u32)
        };
        let side = |sign: f32| {
            let mut prev = sample(0.)?;
            let mut score = 0;
            let mut best = None;
            for d in 1..photo.width().max(photo.height()) {
                let Some(next) = sample(sign * d as f32) else {
                    break;
                };
                if d >= 5 {
                    let delta = (0..3)
                        .map(|i| prev[i].abs_diff(next[i]) as i32)
                        .sum::<i32>();
                    let exposure = (0..3).map(|i| prev[i] as i32 + next[i] as i32).sum::<i32>();
                    if delta > score && delta > (exposure / 6).clamp(42, 82) {
                        score = delta;
                        best = Some(d as f32 - 2.);
                    }
                    if score > 130 && best.is_some_and(|edge| d as f32 > edge + 5.) {
                        break;
                    }
                }
                if d >= 4 {
                    prev = sample(sign * (d - 3) as f32)?;
                }
            }
            best
        };
        let left = side(-1.)?;
        let right = side(1.)?;
        let width = left + right;
        if width < 14. || left.min(right) < width * 0.12 {
            return None;
        }
        Some(((right - left) * 0.5, width))
    }
}

fn detect(photo: &RgbaImage, origin: [f32; 2], rotation: f32) -> Option<(Axis, f32, f32)> {
    let mut result = None;
    let mut best = f32::MAX;
    for i in -18..18 {
        let angle = rotation + 5. * i as f32;
        let (sin, cos) = angle.to_radians().sin_cos();
        let axis = Axis { origin, cos, sin };
        let Some((offset, width)) = axis.section(photo, 0.) else {
            continue;
        };
        let half = (width * 0.48).min(photo.width().max(photo.height()) as f32 * 0.18);
        let Some((a, wa)) = axis.section(photo, -half) else {
            continue;
        };
        let Some((b, wb)) = axis.section(photo, half) else {
            continue;
        };
        let variation = (wa + wb - 2. * width).abs();
        if variation > width * 0.52 || (wa - wb).abs() > width * 0.85 || (a - b).abs() > half {
            continue;
        }
        let score = width + 2. * (a - b).abs() + variation + 0.2 * offset.abs();
        let centered = Axis {
            origin: axis.point(offset, 0.),
            ..axis
        };
        if score < best && centered.skin_support(photo, width) {
            best = score;
            result = Some((centered, width, angle));
        }
    }
    result
}

pub fn estimate(
    photo: &RgbaImage,
    design: (u32, u32),
    center: [f32; 2],
    rotation: f32,
    mut wrap: Wrap,
) -> Result<Value> {
    let (w, h) = (photo.width() as f32, photo.height() as f32);
    let origin = [(center[0] + 0.5) * w, (center[1] + 0.5) * h];
    let (axis, width, angle) = detect(photo, origin, rotation)
        .or_else(|| detect(photo, SkinMap::detect(photo, origin)?.seed, rotation))
        .ok_or("No clear contour. Center the design on a well-lit area or use manual controls.")?;
    if wrap.curve == 0. && wrap.taper == 0. && wrap.dome == 0. && wrap.bend == 0. {
        wrap.curve = axis.curvature(photo, width).unwrap_or(0.82);
    }
    let (sw, sh) = (design.0 as f32, design.1 as f32);
    let fit = (w / sw).min(h / sh);
    let mut scale = (width * 0.83 / (sw * fit * wrap.width_factor())).min(3.);
    let mut section = None;
    for _ in 0..10 {
        let dy = 0.4 * sh * fit * scale;
        if dy < 4. || scale < 0.1 {
            break;
        }
        if let (Some((a, wa)), Some((b, wb))) = (axis.section(photo, -dy), axis.section(photo, dy))
        {
            let slope = (b - a) / (2. * dy);
            let taper = (wa - wb) / (width * 2. * 0.45 * 0.8);
            let bend = (a + b) / (0.56 * 0.8 * 0.8 * sw * fit * scale);
            if slope.abs() < 0.4
                && taper.abs() < 1.15
                && bend.abs() < 1.15
                && wa.min(wb) > 0.52 * width
            {
                wrap.taper = taper.clamp(-1., 1.);
                wrap.bend = bend.clamp(-1., 1.);
                section = Some(angle - slope.atan().to_degrees());
                break;
            }
        }
        scale *= 0.85;
    }
    let direction =
        section.ok_or("Move the design closer to the center of the limb and try again.")?;
    Ok(json!({
        "x":axis.origin[0]/w-0.5,"y":axis.origin[1]/h-0.5,
        "scale":scale,"rotation":(direction+180.).rem_euclid(360.)-180.,"wrap":wrap
    }))
}
