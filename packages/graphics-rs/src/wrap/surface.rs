use super::Wrap;
use image::{Rgba, RgbaImage};

pub struct Surface {
    center: [f32; 3],
    texture: f32,
    age: f32,
    occlusion: f32,
}

fn tone(pixel: &Rgba<u8>) -> [f32; 3] {
    let [r, g, b, _] = pixel.0.map(f32::from);
    let light = 0.299 * r + 0.587 * g + 0.114 * b;
    let scale = 1. / (light + 40.);
    [light, (r - g) * scale, (b - g) * scale]
}

impl Wrap {
    pub fn surface(&self, photo: &RgbaImage, x: f32, y: f32) -> Option<Surface> {
        if self.texture == 0. && self.age == 0. && self.occlusion == 0. {
            return None;
        }
        let (w, h) = photo.dimensions();
        let x = ((x + 0.5) * w as f32) as i32;
        let y = ((y + 0.5) * h as f32) as i32;
        let r = (w.min(h) as i32 / 100).max(1);
        let mut tones = [[0.; 9]; 3];
        for i in 0..9 {
            let sample = tone(
                &photo[(
                    (x + (i % 3 - 1) * r).clamp(0, w as i32 - 1) as u32,
                    (y + (i / 3 - 1) * r).clamp(0, h as i32 - 1) as u32,
                )],
            );
            for j in 0..3 {
                tones[j][i as usize] = sample[j];
            }
        }
        let center = tones.map(|mut channel| {
            channel.sort_unstable_by(f32::total_cmp);
            channel[4]
        });
        Some(Surface {
            center,
            texture: self.texture,
            age: self.age,
            occlusion: self.occlusion,
        })
    }
}

impl Surface {
    #[inline]
    pub fn apply(&self, p: &mut Rgba<u8>, dst: &Rgba<u8>) {
        let [light, red, blue] = tone(dst);
        let [base, r, b] = self.center;
        let mut alpha = 1. - self.age * 0.46;
        if self.occlusion > 0. {
            let difference = (red - r).abs() + (blue - b).abs();
            let shade = (light - base).abs() / (base + 75.);
            let distance = difference + (shade - 0.33).max(0.) * 1.2;
            let reject = ((distance - 0.12) / 0.15).clamp(0., 1.);
            alpha *= 1. - self.occlusion * reject;
        }
        if self.texture > 0. {
            let highlight = ((light - base) / (base + 24.)).clamp(-0.25, 0.7);
            alpha *= 1. - self.texture * (0.16 + highlight * 0.62);
        }
        if self.age > 0. {
            let [lum, _, _] = tone(p);
            for i in 0..3 {
                let channel = p[i] as f32;
                let faded = lum + (255. - lum) * [0.08, 0.21, 0.24][i];
                p[i] = (channel + self.age * 0.64 * (faded - channel) + 0.5) as u8;
            }
        }
        p[3] = (p[3] as f32 * alpha + 0.5) as u8;
    }
}
