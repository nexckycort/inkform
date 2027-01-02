use super::{Layer, Light};

pub(super) struct Placement<'a> {
    layer: &'a Layer,
    angle: [f32; 2],
    canvas: (f32, f32),
    size: (f32, f32),
    turn: (f32, f32),
    fit: f32,
    pub wrap: Option<crate::wrap::Projection>,
}
impl<'a> Placement<'a> {
    pub fn new(layer: &'a Layer, angle: [f32; 2], canvas: (f32, f32), size: (f32, f32)) -> Self {
        Self {
            layer,
            angle,
            canvas,
            size,
            turn: layer.rotation.to_radians().sin_cos(),
            fit: layer.scale.max(0.01) * (canvas.0 / size.0).min(canvas.1 / size.1),
            wrap: layer.wrap.projection(size.0, size.1),
        }
    }
    #[inline]
    pub fn point(&self, x: u32, y: u32) -> (f32, f32) {
        let [yaw, pitch] = self.angle;
        let (wf, hf) = self.canvas;
        let mut u = (x as f32 + 0.5) / wf - 0.5;
        let mut v = (y as f32 + 0.5) / hf - 0.5;
        if yaw != 0. || pitch != 0. {
            let depth = 1. - 0.52 * (yaw * u + pitch * v);
            u /= depth * (1. - 0.25 * yaw.abs());
            v /= depth * (1. - 0.25 * pitch.abs());
        }
        (u, v)
    }
    /// Returns the image position of every column and row when they do not depend on each other.
    pub fn axes(&self) -> Option<[Vec<f32>; 2]> {
        if self.angle != [0., 0.] || self.turn.0 != 0. || self.wrap.is_some() {
            return None;
        }
        let columns: Option<_> = (0..self.canvas.0 as u32)
            .map(|x| Some(self.locate(self.point(x, 0))?.0 / self.size.0))
            .collect();
        let rows: Option<_> = (0..self.canvas.1 as u32)
            .map(|y| Some(self.locate(self.point(0, y))?.1 / self.size.1))
            .collect();
        Some([columns?, rows?])
    }
    #[inline]
    pub fn source(&self, point: (f32, f32)) -> Option<(f32, f32)> {
        let (sw, sh) = self.size;
        self.locate(point)
            .filter(|&(sx, sy)| sx >= 0. && sy >= 0. && sx < sw && sy < sh)
    }
    #[inline]
    fn locate(&self, (u, v): (f32, f32)) -> Option<(f32, f32)> {
        let ((wf, hf), (sw, sh), (sn, cs)) = (self.canvas, self.size, self.turn);
        let (dx, dy) = ((u - self.layer.x) * wf, (v - self.layer.y) * hf);
        let local = (
            (cs * dx + sn * dy) / self.fit,
            (-sn * dx + cs * dy) / self.fit,
        );
        let (lx, ly) = match &self.wrap {
            Some(projection) => projection.source(local.0, local.1)?,
            None => local,
        };
        let sx = (if self.layer.flip { -lx } else { lx }) + sw * 0.5;
        let sy = ly + sh * 0.5;
        Some((sx, sy))
    }
    /// Expresses lamps from the canvas in the coordinates of this layer's image.
    pub fn lamps(&self) -> Vec<Light> {
        let ((wf, hf), (sw, sh), (sn, cs)) = (self.canvas, self.size, self.turn);
        let span = self.fit * sw.max(sh) / wf.max(hf);
        self.layer
            .lights
            .iter()
            .map(|light| {
                light.moved(span, |u, v| {
                    let (dx, dy) = ((u - self.layer.x) * wf, (v - self.layer.y) * hf);
                    let x = (cs * dx + sn * dy) / self.fit / sw;
                    let y = (-sn * dx + cs * dy) / self.fit / sh;
                    (if self.layer.flip { -x } else { x }, y)
                })
            })
            .collect()
    }
}
