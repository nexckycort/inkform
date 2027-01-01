use crate::Result;
use image::RgbaImage;
use serde::Deserialize;

#[derive(Default, Deserialize)]
pub struct Stencil {
    detail: f32,
    weight: f32,
    shade: f32,
}

impl Stencil {
    pub fn apply(&self, image: &mut RgbaImage) -> Result<()> {
        if ![self.detail, self.weight, self.shade]
            .iter()
            .all(|v| (0.0..=1.).contains(v))
        {
            return Err("Invalid stencil settings".into());
        }
        let (w, h) = (image.width() as usize, image.height() as usize);
        let edge = w.max(h) as f32;
        let mut gray: Vec<u8> = image
            .pixels()
            .map(|p| ((77 * p[0] as u32 + 150 * p[1] as u32 + 29 * p[2] as u32 + 128) >> 8) as u8)
            .collect();
        let mut row = vec![0; w];
        for _ in 0..(edge / 1100.).round() as usize {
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
        let r = (edge / 560.).round().max(1.) as usize;
        let threshold = 5. + (1. - self.detail).powi(2) * 70.;
        let mut lines = Vec::with_capacity(gray.len());
        for y in 0..h {
            let top = y.saturating_sub(r) * w;
            let bottom = (y + r).min(h - 1) * w;
            let row = y * w;
            for x in 0..w {
                let left = x.saturating_sub(r);
                let right = (x + r).min(w - 1);
                let center = gray[row + x] as i32;
                let pair = |a: usize, b: usize| gray[a] as i32 + gray[b] as i32 - 2 * center;
                let h_edge = pair(row + left, row + right);
                let v_edge = pair(top + x, bottom + x);
                let diagonals = pair(top + left, bottom + right) + pair(top + right, bottom + left);
                let ridge = (h_edge.max(v_edge) * 2 + h_edge + v_edge + diagonals) as f32 / 6.;
                lines.push(((ridge - threshold) * 28. + 128.) as u8);
            }
        }
        let spread = (edge / 850.).max(1.) * self.weight;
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
                if self.shade > 0. && gray[i] < 220 {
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
