use crate::{file, id, Result};
use image::{imageops, Rgba, RgbaImage};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{f32::consts::TAU, fs, path::Path};

/// Rings run from top to bottom as height, half width, half depth and sideways offset.
#[derive(Deserialize)]
struct Body {
    rings: Vec<[f32; 4]>,
    image: String,
    rotation: f32,
    around: f32,
    coverage: f32,
    height: f32,
    vertical: f32,
    opacity: f32,
    skin: [f32; 3],
    backdrop: [u8; 3],
}

#[derive(Deserialize)]
pub(crate) struct Frame {
    body: Body,
    w: u32,
    h: u32,
}

impl Body {
    fn validate(&self) -> Result<()> {
        let unit = [self.coverage, self.height, self.opacity];
        let ordered = self.rings.windows(2).all(|pair| pair[1][0] > pair[0][0]);
        let solid = self
            .rings
            .iter()
            .all(|r| r.iter().all(|v| v.is_finite()) && r[1] > 0. && r[2] > 0.);
        if !(2..=64).contains(&self.rings.len())
            || !ordered
            || !solid
            || unit.iter().any(|v| !(0.01..=1.).contains(v))
            || !(0.0..=1.).contains(&self.vertical)
            || ![self.rotation, self.around].iter().all(|v| v.is_finite())
            || self.skin.iter().any(|v| !(0.0..=255.).contains(v))
        {
            return Err("Invalid body preview".into());
        }
        Ok(())
    }
    /// Interpolates with a cubic so the silhouette and its shading stay smooth between rings.
    fn ring(&self, v: f32) -> Option<([f32; 3], [f32; 3])> {
        let rings = &self.rings;
        let i = rings.iter().rposition(|r| r[0] <= v)?;
        let (a, b) = (rings[i], *rings.get(i + 1)?);
        let slope = |i: usize, j: usize| {
            let (before, after) = (
                rings[i.saturating_sub(1)],
                rings[(i + 1).min(rings.len() - 1)],
            );
            (after[j] - before[j]) / (after[0] - before[0])
        };
        let span = b[0] - a[0];
        let t = (v - a[0]) / span;
        let (mut value, mut change) = ([0.; 3], [0.; 3]);
        for j in 1..4 {
            let (from, to) = (slope(i, j) * span, slope(i + 1, j) * span);
            let gap = b[j] - a[j];
            let (c, d) = (3. * gap - 2. * from - to, from + to - 2. * gap);
            value[j - 1] = a[j] + t * (from + t * (c + t * d));
            change[j - 1] = (from + t * (2. * c + t * 3. * d)) / span;
        }
        value[0] = value[0].max(0.001);
        value[1] = value[1].max(0.001);
        Some((value, change))
    }
}

const TEXTURE: &str = "turntable-";

/// Keeps one texture at a time. It is derived from the project and never referenced by it.
pub(crate) fn texture(root: &Path, ink: &RgbaImage) -> Result<Value> {
    for entry in fs::read_dir(root)?.flatten() {
        if entry.file_name().to_string_lossy().starts_with(TEXTURE) {
            fs::remove_file(entry.path())?;
        }
    }
    let name = format!("{TEXTURE}{}.png", id());
    ink.save(root.join(&name))?;
    Ok(json!({"file":name}))
}

pub(crate) fn draw(root: &Path, Frame { body, w, h }: Frame, pixels: &mut [u8]) -> Result<()> {
    body.validate()?;
    if w == 0 || h == 0 || w.max(h) > 2048 || pixels.len() != (w * h * 4) as usize {
        return Err("Invalid preview size".into());
    }
    let art = crate::render::read(file(root, &body.image)?)?;
    let (aw, ah) = (art.width() as f32, art.height() as f32);
    let (sin, cos) = body.rotation.to_radians().sin_cos();
    let around = body.around.to_radians();
    let scale = 0.92 * (h as f32).min(w as f32 / 0.79);
    let [r, g, b] = body.backdrop;
    for (i, pixel) in pixels.chunks_exact_mut(4).enumerate() {
        pixel.copy_from_slice(&[r, g, b, 255]);
        let px = ((i as u32 % w) as f32 + 0.5 - w as f32 / 2.) / scale;
        let v = ((i as u32 / w) as f32 + 0.5 - h as f32 / 2.) / scale + 0.5;
        let Some(([rx, rz, offset], [drx, drz, shift])) = body.ring(v) else {
            continue;
        };
        // Solve the rotated ellipse for the front surface at this column.
        let along = px - offset * cos;
        let reach = (rx * rx * cos * cos + rz * rz * sin * sin).sqrt();
        let side = along / reach;
        if side.abs() >= 1. {
            continue;
        }
        let phase = side.asin() - (rz * sin).atan2(rx * cos);
        let (ps, pc) = phase.sin_cos();
        let (nx, nz) = (ps / rx, pc / rz);
        let ny = -(nx * (drx * ps + shift) + nz * drz * pc);
        let length = (nx * nx + ny * ny + nz * nz).sqrt();
        let facing = (nz * cos - nx * sin) / length;
        let light = -0.42 * (nx * cos + nz * sin) / length - 0.36 * ny / length + 0.83 * facing;
        let shade = 0.46 + 0.66 * light.clamp(0., 1.);
        let mut color = body.skin.map(|c| (c * shade).min(255.));
        let u = ((phase - around) / TAU + 1.5).rem_euclid(1.) - 0.5;
        let sx = aw * (0.5 + u / body.coverage) - 0.5;
        let sy = ah * (0.5 + (v - body.vertical) / body.height) - 0.5;
        if sx > -0.5 && sy > -0.5 && sx < aw - 0.5 && sy < ah - 0.5 {
            let Rgba([r, g, b, a]) =
                imageops::interpolate_bilinear(&*art, sx.clamp(0., aw - 1.), sy.clamp(0., ah - 1.))
                    .unwrap();
            let amount = f32::from(a) / 255. * body.opacity;
            for (c, ink) in color.iter_mut().zip([r, g, b]) {
                *c += (f32::from(ink) - *c) * amount;
            }
        }
        let edge = ((1. - side.abs()) * reach * scale).min(1.);
        for (out, c) in pixel.iter_mut().zip(color) {
            *out = (f32::from(*out) + (c - f32::from(*out)) * edge + 0.5) as u8;
        }
    }
    Ok(())
}

#[cfg(test)]
#[path = "tests/body.rs"]
mod tests;
