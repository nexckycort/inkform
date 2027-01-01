mod mesh;
mod skin;
pub(crate) use skin::{is_skin, SkinMap};
mod surface;
use crate::Result;
use mesh::{Mesh, SHIFT};
use serde::{Deserialize, Serialize};

fn zero(v: &f32) -> bool {
    *v == 0.
}

#[derive(Default, Deserialize, Serialize, Clone, Copy, PartialEq, Debug)]
pub struct Wrap {
    pub curve: f32,
    pub taper: f32,
    pub bend: f32,
    pub dome: f32,
    #[serde(default, skip_serializing_if = "zero")]
    pub joint: f32,
    #[serde(default, skip_serializing_if = "zero")]
    pub pivot: f32,
    #[serde(default, skip_serializing_if = "zero")]
    pub texture: f32,
    #[serde(default, skip_serializing_if = "zero")]
    pub age: f32,
    #[serde(default, skip_serializing_if = "zero")]
    pub occlusion: f32,
    #[serde(default, skip_serializing_if = "zero")]
    pub skin: f32,
    #[serde(default, skip_serializing_if = "zero")]
    pub cover: f32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mesh: Option<[[f32; 2]; 9]>,
}

const STEPS: usize = 1024;

pub struct Projection {
    shape: Wrap,
    half: [f32; 2],
    inverse: [f32; 2],
    arc: Vec<f32>,
    extent: f32,
    slope: f32,
    bound: f32,
    mesh: Option<Box<Mesh>>,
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
        let unsigned = [
            self.curve,
            self.dome,
            self.texture,
            self.age,
            self.occlusion,
            self.skin,
            self.cover,
        ];
        let signed = [self.taper, self.bend, self.joint, self.pivot];
        if unsigned.iter().any(|x| !(0.0..=1.).contains(x))
            || signed.iter().any(|x| !(-1.0..=1.).contains(x))
            || self
                .mesh
                .iter()
                .flatten()
                .flatten()
                .any(|x| !(-1.0..=1.).contains(x))
        {
            return Err("Invalid anatomical wrap".into());
        }
        Ok(())
    }
    pub fn projection(self, w: f32, h: f32) -> Option<Projection> {
        if self.curve == 0.
            && self.taper == 0.
            && self.bend == 0.
            && self.dome == 0.
            && self.joint == 0.
            && self.mesh.is_none()
        {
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
            slope: angle.cos(),
            bound: if self.mesh.is_some() { 1. + SHIFT } else { 1. },
            mesh: self.mesh.map(|pins| Box::new(Mesh::new(pins))),
        })
    }
}

impl Projection {
    #[inline]
    fn section(&self, v: f32) -> (f32, f32) {
        let Wrap {
            taper,
            bend,
            dome,
            joint,
            pivot,
            ..
        } = self.shape;
        let span = (1. - 0.45 * taper * v) * (1. - 0.35 * dome * v * v);
        let shift = 0.56 * bend * v * v + 0.85 * joint * (v - pivot * 0.75).max(0.);
        (span, shift)
    }

    #[inline]
    pub fn source(&self, x: f32, y: f32) -> Option<(f32, f32)> {
        let v = y * self.inverse[1];
        if v.abs() > self.bound {
            return None;
        }
        let (span, shift) = self.section(v);
        let projected = (x * self.inverse[0] - shift) / span;
        if projected.abs() > self.extent + self.slope * (self.bound - 1.) {
            return None;
        }
        let u = if self.arc.is_empty() {
            projected
        } else if projected.abs() > self.extent {
            (1. + (projected.abs() - self.extent) / self.slope).copysign(projected)
        } else {
            let p = projected.abs() * (STEPS as f32 / self.extent);
            let i = (p as usize).min(STEPS - 1);
            let a = self.arc[i];
            (a + (self.arc[i + 1] - a) * (p - i as f32)).copysign(projected)
        };
        let v = v / (1. - 0.30 * self.shape.dome * u * u);
        if v.abs() > self.bound {
            return None;
        }
        let [u, v] = match &self.mesh {
            Some(mesh) => mesh.source([u, v])?,
            None => [u, v],
        };
        Some((u * self.half[0], v * self.half[1]))
    }

    #[inline]
    pub fn destination(&self, sx: f32, sy: f32) -> Option<(f32, f32)> {
        let input = [sx * self.inverse[0], sy * self.inverse[1]];
        if input.iter().any(|n| n.abs() > 1.) {
            return None;
        }
        let [u, v] = match &self.mesh {
            Some(mesh) => mesh.destination(input)?,
            None => input,
        };
        let angle = self.shape.curve * 1.46;
        let projected = if self.arc.is_empty() {
            u
        } else if u.abs() > 1. {
            (self.extent + (u.abs() - 1.) * self.slope).copysign(u)
        } else {
            (u * angle).sin() / angle
        };
        let y = v * (1. - 0.30 * self.shape.dome * u * u);
        let (span, shift) = self.section(y);
        Some(((projected * span + shift) * self.half[0], y * self.half[1]))
    }
}

#[cfg(test)]
mod tests;
