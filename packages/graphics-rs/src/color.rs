use image::Rgba;
use serde::Deserialize;

type Curve = [f32; 3];

#[derive(Clone, Deserialize, PartialEq)]
pub struct Grade {
    temperature: f32,
    tint: f32,
    saturation: f32,
    hue: f32,
    contrast: f32,
    exposure: f32,
    master: Curve,
    red: Curve,
    green: Curve,
    blue: Curve,
}

impl Default for Grade {
    fn default() -> Self {
        let line = [0.25, 0.5, 0.75];
        Self {
            temperature: 0.,
            tint: 0.,
            saturation: 0.,
            hue: 0.,
            contrast: 0.,
            exposure: 0.,
            master: line,
            red: line,
            green: line,
            blue: line,
        }
    }
}

fn curve(points: Curve, value: f32) -> f32 {
    let x = value.clamp(0., 1.) * 4.;
    let i = (x as usize).min(3);
    let knots = [0., points[0], points[1], points[2], 1.];
    knots[i] + (knots[i + 1] - knots[i]) * (x - i as f32)
}

pub struct Transform {
    tables: [[f32; 256]; 3],
    matrix: [[f32; 3]; 3],
}

impl Grade {
    pub fn transform(&self) -> Option<Transform> {
        if *self == Self::default() {
            return None;
        }
        let exposure = (self.exposure.clamp(-1., 1.) * 2. / 2.2).exp2();
        let contrast = (self.contrast * 1.5).exp2();
        let t = self.temperature * 0.46;
        let m = self.tint * 0.33;
        let balance = [t + m * 0.6, -m, -t + m * 0.6];
        let curves = [self.red, self.green, self.blue];
        let tables = std::array::from_fn(|c| {
            std::array::from_fn(|x| {
                let v = ((x as f32 / 255. * exposure - 0.5) * contrast + 0.5).clamp(0., 1.);
                let tint = balance[c];
                let v = v + tint * v * (1.65 - v);
                curve(curves[c], curve(self.master, v)) * 255.
            })
        });
        let (sn, cs) = (self.hue * std::f32::consts::PI).sin_cos();
        let sat = 1. + self.saturation;
        let rotated = [
            [-0.213, 0.143, -0.787],
            [-0.715, 0.140, 0.715],
            [0.928, -0.283, 0.072],
        ];
        let luma = [0.213, 0.715, 0.072];
        let matrix = std::array::from_fn(|i| {
            std::array::from_fn(|j| {
                let id = if i == j { 1. } else { 0. };
                luma[j] + sat * ((id - luma[j]) * cs + rotated[j][i] * sn)
            })
        });
        Some(Transform { tables, matrix })
    }
}

impl Transform {
    #[inline]
    pub fn apply(&self, p: &mut Rgba<u8>) {
        let [r, g, b] = std::array::from_fn(|i| self.tables[i][p[i] as usize]);
        for (channel, row) in p.0.iter_mut().zip(&self.matrix) {
            *channel = (row[0] * r + row[1] * g + row[2] * b + 0.5) as u8;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn neutral_and_channel_curves_preserve_alpha() {
        let mut g = Grade::default();
        assert!(g.transform().is_none());
        let mut p = Rgba([128, 128, 128, 74]);
        g.red[1] = 0.85;
        g.transform().unwrap().apply(&mut p);
        assert!(p[0] > 210);
        assert_eq!(&p.0[1..], &[128, 128, 74]);
    }
    #[test]
    fn saturation_hue_and_exposure() {
        let mut g = Grade {
            saturation: -1.,
            ..Grade::default()
        };
        let mut p = Rgba([200, 25, 40, 172]);
        g.transform().unwrap().apply(&mut p);
        assert_eq!(p[0], p[1]);
        assert_eq!(p[2], p[1]);
        g.saturation = 0.;
        g.hue = 0.5;
        let mut gray = Rgba([143, 143, 143, 36]);
        g.transform().unwrap().apply(&mut gray);
        assert_eq!(gray.0, [143, 143, 143, 36]);
        g.exposure = 0.5;
        g.transform().unwrap().apply(&mut p);
        assert!(p[0] > 70);
    }
}
