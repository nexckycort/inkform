use super::{is_skin, SkinMap, Wrap};
use image::{Rgba, RgbaImage};

pub struct Surface {
    center: [f32; 3],
    texture: f32,
    age: f32,
    occlusion: f32,
    skin: f32,
    cover: f32,
    map: Option<SkinMap>,
}

fn tone(pixel: &Rgba<u8>) -> [f32; 3] {
    let [r, g, b, _] = pixel.0.map(f32::from);
    let light = 0.299 * r + 0.587 * g + 0.114 * b;
    let scale = 1. / (light + 40.);
    [light, (r - g) * scale, (b - g) * scale]
}

impl Wrap {
    pub fn surface(&self, photo: &RgbaImage, x: f32, y: f32) -> Option<Surface> {
        if self.texture == 0.
            && self.age == 0.
            && self.occlusion == 0.
            && self.skin == 0.
            && self.cover == 0.
        {
            return None;
        }
        let (w, h) = photo.dimensions();
        let map = if self.skin > 0. || self.cover > 0. {
            SkinMap::detect(photo, [(x + 0.5) * w as f32, (y + 0.5) * h as f32])
        } else {
            None
        };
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
            skin: self.skin,
            cover: self.cover,
            map,
        })
    }
}

impl Surface {
    #[inline]
    pub fn apply_at(&self, p: &mut Rgba<u8>, dst: &Rgba<u8>, x: u32, y: u32) -> Rgba<u8> {
        let mut substrate = *dst;
        let [light, red, blue] = tone(dst);
        let [base, r, b] = self.center;
        let mut alpha = 1. - self.age * 0.46;
        if let Some(map) = &self.map {
            let region = map.classify(x, y);
            let on_skin = region == 255 && is_skin(dst);
            let reference = tone(&map.color)[0].max(1.);
            let old_ink = region != 0 && dst[3] >= 128 && light < reference * 0.78;
            if !on_skin {
                let reveal = if old_ink { self.cover } else { 0. };
                alpha *= 1. - self.skin * (1. - reveal);
            }
            if old_ink && self.cover > 0. {
                let density = 1. - tone(p)[0] / 255.;
                let contrast = 1. - light / reference;
                let strength = self.cover * contrast;
                alpha *= 1. - strength * (1. - density);
                for i in 0..3 {
                    let lift = map.color[i].saturating_sub(dst[i]) as f32;
                    substrate[i] = (dst[i] as f32 + lift * strength * density + 0.5) as u8;
                }
            }
        } else {
            alpha *= 1. - self.skin;
        }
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
        substrate
    }
}
