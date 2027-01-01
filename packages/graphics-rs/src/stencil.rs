mod strokes;
use crate::Result;
use image::RgbaImage;
use serde::Deserialize;

#[derive(Clone, Copy, Default, Deserialize, PartialEq)]
enum Subject {
    #[default]
    General,
    Portrait,
    Flower,
    Animal,
    Sculpture,
    Drawing,
}

#[derive(Clone, Copy, Default, Deserialize, PartialEq)]
enum Pattern {
    #[default]
    Solid,
    Dash,
    Dot,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Pass {
    Complete,
    Outline,
    Major,
    Shadows,
}

#[derive(Default, Deserialize)]
pub struct Stencil {
    detail: f32,
    #[serde(default)]
    preserve: f32,
    weight: f32,
    shade: f32,
    #[serde(default)]
    subject: Subject,
    #[serde(default)]
    pattern: Pattern,
    spacing: Option<f32>,
}

impl Stencil {
    pub fn apply(&self, image: &mut RgbaImage) -> Result<()> {
        self.draw(image, Pass::Complete, None)
    }
    pub fn draw(&self, image: &mut RgbaImage, pass: Pass, stroke: Option<f32>) -> Result<()> {
        let spacing = self.spacing.unwrap_or(0.4);
        let detail = if pass == Pass::Major {
            self.detail * 0.25
        } else {
            self.detail
        };
        let pattern = if pass == Pass::Major {
            Pattern::Solid
        } else {
            self.pattern
        };
        if ![self.detail, self.weight, self.shade, spacing, self.preserve]
            .iter()
            .all(|v| (0.0..=1.).contains(v))
        {
            return Err("Invalid stencil settings".into());
        }
        let (w, h) = (image.width() as usize, image.height() as usize);
        let edge = w.max(h) as f32;
        let mut gray: Vec<u8> = image
            .pixels()
            .map(|p| {
                let [r, g, b, _] = p.0.map(u32::from);
                let luma = (77 * r + 150 * g + 29 * b + 128) >> 8;
                match self.subject {
                    Subject::Flower => ((luma + r.min(g).min(b)) / 2) as u8,
                    Subject::Portrait => ((luma * 3 + r) / 4) as u8,
                    _ => luma as u8,
                }
            })
            .collect();
        let (smooth, radius, sensitivity) = match self.subject {
            Subject::Portrait => (1.45, 1.1, 1.12),
            Subject::Flower => (0.85, 1., 0.9),
            Subject::Animal => (0.5, 0.72, 0.85),
            Subject::Sculpture => (1.6, 1.5, 1.3),
            Subject::Drawing => (0., 1., 1.),
            Subject::General => (1., 1., 1.),
        };
        let mut row = vec![0; w];
        let threshold = (5. + (1. - detail).powi(2) * 70.) * sensitivity;
        let mut lines = vec![0; gray.len()];
        if self.preserve > 0. && matches!(pass, Pass::Complete | Pass::Outline) {
            let floor = (1. - self.preserve) * threshold + 5.;
            for y in 1..h.saturating_sub(1) {
                for x in 1..w.saturating_sub(1) {
                    let i = y * w + x;
                    let contrast = supported_line(&gray, i, w) as f32;
                    lines[i] = ((contrast - floor) * 28. + 128.) as u8;
                }
            }
        }
        for _ in 0..(edge * smooth / 1100.).round() as usize {
            for pixels in gray.chunks_exact_mut(w) {
                for (x, out) in row.iter_mut().enumerate() {
                    *out = blur(
                        pixels[x.saturating_sub(1)],
                        pixels[x],
                        pixels[(x + 1).min(w - 1)],
                    );
                }
                pixels.copy_from_slice(&row);
            }
            row.copy_from_slice(&gray[..w]);
            for y in 0..h {
                let next = (y + 1).min(h - 1) * w;
                for (x, prev) in row.iter_mut().enumerate() {
                    let i = y * w + x;
                    let center = gray[i];
                    gray[i] = blur(*prev, center, gray[next + x]);
                    *prev = center;
                }
            }
        }
        let r = (edge * radius / 560.).round().max(1.) as usize;
        for y in 0..h {
            let top = y.saturating_sub(r) * w;
            let bottom = (y + r).min(h - 1) * w;
            let row = y * w;
            for x in 0..w {
                let left = x.saturating_sub(r);
                let right = (x + r).min(w - 1);
                let center = gray[row + x] as i32;
                let ink = &mut lines[row + x];
                if self.subject == Subject::Drawing {
                    *ink = (*ink).max(((55. + detail * 185. - center as f32) * 12. + 128.) as u8);
                    continue;
                }
                let pair = |a: usize, b: usize| gray[a] as i32 + gray[b] as i32 - 2 * center;
                let h_edge = pair(row + left, row + right);
                let v_edge = pair(top + x, bottom + x);
                let diagonals = pair(top + left, bottom + right) + pair(top + right, bottom + left);
                let ridge = (h_edge.max(v_edge) * 2 + h_edge + v_edge + diagonals) as f32 / 6.;
                *ink = (*ink).max(((ridge - threshold) * 28. + 128.) as u8);
            }
        }
        let spread = stroke.map_or((edge / 850.).max(1.) * self.weight, |diameter| {
            ((diameter - 1.) * 0.5).max(0.)
        });
        if pass == Pass::Shadows {
            lines.fill(0);
        } else if stroke.is_some() || pattern != Pattern::Solid {
            strokes::trace(&mut lines, w, h, pattern, spacing, spread);
        }
        let spread = if let Some(diameter) = stroke {
            strokes::calibrate(&mut lines, w, h, diameter.round() as usize);
            0.
        } else {
            spread
        };
        let radius = spread.ceil() as usize;
        if radius > 0 {
            for pixels in lines.chunks_exact_mut(w) {
                for (x, out) in row.iter_mut().enumerate() {
                    *out = expand(pixels, x, radius, spread);
                }
                pixels.copy_from_slice(&row);
            }
        }
        let period = (edge / 155.).round().max(3.);
        for y in 0..h {
            let offset = y * w;
            row.copy_from_slice(&lines[offset..offset + w]);
            if radius > 0 {
                for other in y.saturating_sub(radius)..=(y + radius).min(h - 1) {
                    if other == y {
                        continue;
                    }
                    let coverage = (1. + spread - other.abs_diff(y) as f32).min(1.);
                    for (v, &src) in row.iter_mut().zip(&lines[other * w..other * w + w]) {
                        *v = (*v).max((src as f32 * coverage + 0.5) as u8);
                    }
                }
            }
            for (x, &line) in row.iter().enumerate() {
                let i = offset + x;
                let mut ink = line;
                if matches!(pass, Pass::Shadows | Pass::Complete)
                    && self.shade > 0.
                    && gray[i] < 220
                {
                    let dy = (y as f32 + 0.5) % period - period * 0.5;
                    let stagger = ((y as f32 / period) as usize % 2) as f32 * 0.5;
                    let dx = (x as f32 + 0.5 + stagger * period) % period - period * 0.5;
                    let area = (220 - gray[i]) as f32 / 220. * self.shade;
                    let dot = period * 0.48 * area.sqrt();
                    ink = ink.max(((dot - (dx * dx + dy * dy).sqrt() + 0.5) * 255.) as u8);
                }
                image.as_mut()[4 * i..4 * i + 3].fill(255 - ink);
            }
        }
        Ok(())
    }
}

fn expand(line: &[u8], center: usize, radius: usize, spread: f32) -> u8 {
    let lo = center.saturating_sub(radius);
    let hi = (center + radius).min(line.len() - 1);
    let mut ink = line[center];
    for (offset, &v) in line[lo..=hi].iter().enumerate() {
        let distance = (offset + lo).abs_diff(center);
        let coverage = (1. + spread - distance as f32).min(1.);
        ink = ink.max((v as f32 * coverage + 0.5) as u8);
    }
    ink
}

fn blur(a: u8, b: u8, c: u8) -> u8 {
    ((a as u16 + 2 * b as u16 + c as u16 + 2) / 4) as u8
}

// Require a dark run across three samples and lighter paper on both sides.
// A single dark speck or one side of a broad edge cannot qualify.
fn supported_line(gray: &[u8], i: usize, w: usize) -> u8 {
    let axis = |along: usize, across: usize| {
        let dark = gray[i].max(gray[i - along]).max(gray[i + along]);
        gray[i - across].min(gray[i + across]).saturating_sub(dark)
    };
    axis(1, w)
        .max(axis(w, 1))
        .max(axis(w - 1, w + 1))
        .max(axis(w + 1, w - 1))
}

#[test]
fn faint_runs_survive_without_promoting_isolated_noise_or_shadow_passes() -> Result<()> {
    use image::Rgba;
    let source = RgbaImage::from_fn(32, 32, |x, y| {
        let v = if x == y || (x, y) == (4, 20) || x == 25 {
            237
        } else {
            255
        };
        Rgba([v, v, v, 255])
    });
    let render = |preserve, pass| -> Result<RgbaImage> {
        let mut image = source.clone();
        Stencil {
            preserve,
            detail: 0.1,
            ..Default::default()
        }
        .draw(&mut image, pass, None)?;
        Ok(image)
    };
    let legacy = render(0., Pass::Complete)?;
    let restored = render(1., Pass::Complete)?;
    for xy in [(12, 12), (25, 8)] {
        assert_eq!(legacy[xy][0], 255);
        assert_eq!(restored[xy][0], 0);
        assert_eq!(render(1., Pass::Outline)?[xy][0], 0);
        assert_eq!(render(1., Pass::Shadows)?[xy][0], 255);
        assert_eq!(render(1., Pass::Major)?[xy][0], 255);
    }
    assert_eq!(restored[(4, 20)][0], 255);
    assert!(render(1.1, Pass::Complete).is_err());
    Ok(())
}
