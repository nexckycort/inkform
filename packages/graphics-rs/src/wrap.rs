use crate::Result;
use serde::{Deserialize, Serialize};

#[derive(Default, Deserialize, Serialize, Clone, Copy, PartialEq, Debug)]
pub struct Wrap {
    pub curve: f32,
    pub taper: f32,
    pub bend: f32,
    pub dome: f32,
}
const STEPS: usize = 1024;

pub struct Projection {
    shape: Wrap,
    half: [f32; 2],
    inverse: [f32; 2],
    arc: Vec<f32>,
    extent: f32,
}

impl Wrap {
    pub fn width_factor(self) -> f32 {
        let angle = self.curve * 1.46;
        if angle < 0.0001 {
            1.
        } else {
            angle.sin() / angle
        }
    }
    pub fn validate(self) -> Result<()> {
        if !(0.0..=1.).contains(&self.curve)
            || !(0.0..=1.).contains(&self.dome)
            || !(-1.0..=1.).contains(&self.taper)
            || !(-1.0..=1.).contains(&self.bend)
        {
            return Err("Invalid anatomical wrap".into());
        }
        Ok(())
    }
    pub fn projection(self, w: f32, h: f32) -> Option<Projection> {
        if self == Wrap::default() {
            return None;
        }
        let angle = self.curve * 1.46;
        let extent = self.width_factor();
        let arc = if angle < 0.0001 {
            Vec::new()
        } else {
            let limit = angle.sin();
            (0..=STEPS)
                .map(|i| (i as f32 / STEPS as f32 * limit).asin() / angle)
                .collect()
        };
        Some(Projection {
            shape: self,
            half: [w * 0.5, h * 0.5],
            inverse: [2. / w, 2. / h],
            arc,
            extent,
        })
    }
}

impl Projection {
    #[inline]
    pub fn source(&self, x: f32, y: f32) -> Option<(f32, f32)> {
        let v = y * self.inverse[1];
        if v.abs() >= 1. {
            return None;
        }
        let Wrap {
            taper, bend, dome, ..
        } = self.shape;
        let span = (1. - 0.45 * taper * v) * (1. - 0.35 * dome * v * v);
        let projected = (x * self.inverse[0] - 0.56 * bend * v * v) / span;
        if projected.abs() > self.extent {
            return None;
        }
        let u = if self.arc.is_empty() {
            projected
        } else {
            let p = projected.abs() * (STEPS as f32 / self.extent);
            let i = (p as usize).min(STEPS - 1);
            let a = self.arc[i];
            (a + (self.arc[i + 1] - a) * (p - i as f32)).copysign(projected)
        };
        let v = v / (1. - 0.30 * dome * u * u);
        if v.abs() > 1. {
            return None;
        }
        Some((u * self.half[0], v * self.half[1]))
    }
}
