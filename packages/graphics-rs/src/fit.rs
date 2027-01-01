use crate::{wrap::Wrap, Result};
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
                    if delta > score && delta > 82 {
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
        if score < best {
            best = score;
            result = Some((
                Axis {
                    origin: axis.point(offset, 0.),
                    ..axis
                },
                width,
                angle,
            ));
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
        .ok_or("No clear contour. Center the design on a well-lit area or use manual controls.")?;
    if wrap == Wrap::default() {
        wrap.curve = 0.82;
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
