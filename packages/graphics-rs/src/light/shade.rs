use super::{blur, depth, Light, Paper, Relief, RELIEF};
use image::{Pixel, Rgba, RgbaImage};
use std::sync::OnceLock;

const FALLOFF: f32 = 0.16;
const RIM: f32 = 520.;
const GLOW: f32 = 2.4;
const GLOW_SPREAD: f32 = 0.055;
const STEPS: usize = 20;

/// Smooth light multipliers computed from depth, so artwork lines cannot create false edges.
pub(crate) struct Shade<'a> {
    width: u32,
    height: u32,
    gain: Vec<[f32; 3]>,
    wall: Option<Vec<[f32; 3]>>,
    paper: Option<&'a Paper>,
}

impl<'a> Shade<'a> {
    pub fn new(
        relief: &Relief,
        lights: &[Light],
        paper: Option<&'a Paper>,
        backdrop: bool,
    ) -> Option<Self> {
        let lights: Vec<_> = lights.iter().take(2).filter(|l| l.on()).collect();
        let key = lights.iter().map(|l| l.power).reduce(f32::max)?;
        let (w, h) = (relief.width as usize, relief.height as usize);
        let edge = w.max(h) as f32;
        let total: f32 = lights.iter().map(|l| l.power).sum();
        // Front light fills shadows. Beside or behind the subject they fall close to black.
        let drama = lights
            .iter()
            .map(|l| l.power * (1. - l.depth()).clamp(0., 2.))
            .sum::<f32>()
            / total;
        let ambient = 1. - (1. - 0.14 * (-1.1 * drama).exp()) * key.min(1.);
        let mut gain = vec![[ambient; 3]; w * h];
        let mut wall = (backdrop && paper.is_some()).then(|| gain.clone());
        for light in lights {
            let position = light.position(w as f32 / edge, h as f32 / edge);
            let mut shadow = shadows(&relief.solid, w, h, position);
            blur(&mut shadow, w, h, (edge / 100.).round() as usize);
            let beam = Beam::new(light, position, w, h);
            for (y, row) in gain.chunks_exact_mut(w).enumerate() {
                beam.front(relief, &shadow, y, row);
            }
            if let Some(wall) = &mut wall {
                for (y, row) in wall.chunks_exact_mut(w).enumerate() {
                    beam.wall(&shadow, y, row);
                }
            }
        }
        Some(Self {
            width: relief.width,
            height: relief.height,
            gain,
            wall,
            paper,
        })
    }

    #[inline]
    pub fn apply(&self, u: f32, v: f32, p: &mut Rgba<u8>) {
        let gain = depth::sample(self.width, self.height, u, v, |i| self.gain[i]);
        let white = p[0].min(p[1]).min(p[2]);
        let (keep, wall) = match (self.paper, &self.wall) {
            (Some(paper), Some(wall)) => (
                backed(white, paper.at(u, v)),
                depth::sample(self.width, self.height, u, v, |i| wall[i]),
            ),
            (Some(paper), None) if white > 200 => (blank(white, paper.at(u, v)), [1.; 3]),
            _ => (0., [1.; 3]),
        };
        light(p, gain, wall, keep);
    }

    /// Reads light for a canvas whose columns keep the same horizontal position on every row.
    pub fn reader(&self, columns: &[f32]) -> Reader<'_> {
        let stretch = |cells| Stretch::new(cells, self.width, self.height, columns);
        Reader {
            gain: stretch(&self.gain),
            wall: self.wall.as_deref().map(stretch),
            paper: self
                .paper
                .map(|paper| Stretch::new(&paper.cells, paper.width, paper.height, columns)),
        }
    }

    /// Lights an image that covers the same canvas as this shade.
    pub fn cover(&self, image: &mut RgbaImage) {
        let (w, h) = (image.width() as usize, image.height() as f32);
        let columns: Vec<_> = (0..w).map(|x| (x as f32 + 0.5) / w as f32).collect();
        let mut reader = self.reader(&columns);
        for (y, row) in image.chunks_exact_mut(w * 4).enumerate() {
            reader.seek((y as f32 + 0.5) / h);
            for (x, p) in row.chunks_exact_mut(4).enumerate() {
                reader.apply(x, Rgba::from_slice_mut(p));
            }
        }
    }
}

/// Gives the same light as `Shade::apply`, but shares work between the pixels of a row.
pub(crate) struct Reader<'a> {
    gain: Stretch<'a>,
    wall: Option<Stretch<'a>>,
    paper: Option<Stretch<'a>>,
}

impl Reader<'_> {
    pub fn seek(&mut self, v: f32) {
        self.gain.seek(v);
        for other in [&mut self.wall, &mut self.paper].into_iter().flatten() {
            other.seek(v);
        }
    }

    #[inline]
    pub fn apply(&self, x: usize, p: &mut Rgba<u8>) {
        let white = p[0].min(p[1]).min(p[2]);
        let (keep, wall) = match (&self.paper, &self.wall) {
            (Some(paper), Some(wall)) => (backed(white, paper.row[x]), wall.row[x]),
            (Some(paper), None) if white > 200 => (blank(white, paper.row[x]), [1.; 3]),
            _ => (0., [1.; 3]),
        };
        light(p, self.gain.row[x], wall, keep);
    }
}

/// How much a color belongs to lit paper.
#[inline]
fn backed(white: u8, [cover, near, _]: [f32; 3]) -> f32 {
    let pale = ((white as f32 - 120.) / 110.).clamp(0., 1.);
    cover.max(near * pale)
}

/// How much a color belongs to paper that stays blank.
#[inline]
fn blank(white: u8, [cover, ..]: [f32; 3]) -> f32 {
    ((white as f32 - 200.) / 46.).min(1.) * cover
}

#[inline]
fn light(p: &mut Rgba<u8>, gain: [f32; 3], wall: [f32; 3], keep: f32) {
    let (linear, encoded) = curves();
    for ((c, gain), wall) in p.0.iter_mut().zip(gain).zip(wall) {
        let gain = gain + (wall - gain) * keep;
        let value = linear[*c as usize];
        let lit = if gain > 1. {
            value * gain / (1. + value * (gain - 1.))
        } else {
            value * gain
        };
        *c = encoded[(lit * 4095. + 0.5) as usize];
    }
}

/// Reads a grid row by row with the same result as `depth::sample`.
struct Stretch<'a> {
    cells: &'a [[f32; 3]],
    width: usize,
    height: usize,
    columns: Vec<(usize, usize, f32)>,
    held: [usize; 2],
    lines: [Vec<[f32; 3]>; 2],
    row: Vec<[f32; 3]>,
}

impl<'a> Stretch<'a> {
    fn new(cells: &'a [[f32; 3]], width: u32, height: u32, columns: &[f32]) -> Self {
        let columns: Vec<_> = columns
            .iter()
            .map(|u| {
                let x = (u * width as f32 - 0.5).clamp(0., (width - 1) as f32);
                let left = x as usize;
                (left, (left + 1).min(width as usize - 1), x - left as f32)
            })
            .collect();
        let line = vec![[0.; 3]; columns.len()];
        Self {
            cells,
            width: width as usize,
            height: height as usize,
            columns,
            held: [usize::MAX; 2],
            lines: [line.clone(), line.clone()],
            row: line,
        }
    }

    fn seek(&mut self, v: f32) {
        let y = (v * self.height as f32 - 0.5).clamp(0., (self.height - 1) as f32);
        let top = y as usize;
        let mix = y - top as f32;
        if self.held[1] == top {
            self.held.swap(0, 1);
            self.lines.swap(0, 1);
        }
        for (i, y) in [top, (top + 1).min(self.height - 1)]
            .into_iter()
            .enumerate()
        {
            if self.held[i] != y {
                self.held[i] = y;
                let cells = &self.cells[y * self.width..][..self.width];
                for (out, &(left, right, mix)) in self.lines[i].iter_mut().zip(&self.columns) {
                    let (a, b) = (cells[left], cells[right]);
                    *out = std::array::from_fn(|n| a[n] + (b[n] - a[n]) * mix);
                }
            }
        }
        let [above, below] = &self.lines;
        for ((out, a), b) in self.row.iter_mut().zip(above).zip(below) {
            *out = std::array::from_fn(|n| a[n] + (b[n] - a[n]) * mix);
        }
    }
}

/// One lamp, with the values that are the same for the whole surface.
struct Beam {
    position: [f32; 3],
    edge: f32,
    strength: f32,
    rim: f32,
    tint: [f32; 3],
    pure: f32,
    paint: f32,
    behind: f32,
}

impl Beam {
    fn new(light: &Light, position: [f32; 3], w: usize, h: usize) -> Self {
        let edge = w.max(h) as f32;
        let center = [
            position[0] - 0.5 * w as f32 / edge,
            position[1] - 0.5 * h as f32 / edge,
            position[2] - 0.5 * RELIEF,
        ];
        let reach = 1. + center.iter().map(|v| v * v).sum::<f32>() / FALLOFF;
        let behind = (-light.depth()).max(0.);
        let tint = light.color.map(|c| c * c);
        let pure = 1. - tint.iter().copied().fold(1., f32::min);
        Self {
            position,
            edge,
            strength: light.power * 1.5 * reach.powf(0.85) * (1. - 0.5 * behind),
            rim: light.power * RIM * behind,
            tint,
            pure,
            paint: light.power * (1. - 0.55 * pure),
            behind,
        }
    }

    fn front(&self, relief: &Relief, shadow: &[f32], y: usize, row: &mut [[f32; 3]]) {
        let w = row.len();
        let span = y * w..(y + 1) * w;
        let Self {
            position: [px, py, pz],
            edge,
            strength,
            rim,
            tint,
            ..
        } = *self;
        let dy = py - (y as f32 + 0.5) / edge;
        let (form, slope) = (&relief.form[span.clone()], &relief.slope[span.clone()]);
        let (rise, shadow) = (&relief.rise[span.clone()], &shadow[span]);
        for (x, ((((out, form), [gx, gy]), rise), shadow)) in
            (0u32..).zip(row.iter_mut().zip(form).zip(slope).zip(rise).zip(shadow))
        {
            let dx = px - (x as f32 + 0.5) / edge;
            let dz = pz - form * RELIEF;
            let distance = dx * dx + dy * dy + dz * dz;
            let facing =
                (dz - gx * dx - gy * dy) / ((1. + gx * gx + gy * gy) * distance.max(1e-6)).sqrt();
            let wrapped = ((facing + 0.12) / 1.12).max(0.);
            let amount = strength * wrapped * shadow / (1. + distance / FALLOFF)
                + rim * rise * rise / (1. + (distance - dz * dz) / FALLOFF);
            for (out, tint) in out.iter_mut().zip(tint) {
                *out += amount * tint;
            }
        }
    }

    fn wall(&self, shadow: &[f32], y: usize, row: &mut [[f32; 3]]) {
        let shadow = &shadow[y * row.len()..][..row.len()];
        let [px, py, pz] = self.position;
        let dy = py - (y as f32 + 0.5) / self.edge;
        let strength = self.strength * 1.3 * (1. - 0.55 * self.pure);
        for (x, (out, shadow)) in (0u32..).zip(row.iter_mut().zip(shadow)) {
            let dx = px - (x as f32 + 0.5) / self.edge;
            let across = dx * dx + dy * dy;
            let distance = across + pz * pz;
            let facing = pz / distance.sqrt();
            let open = shadow + (1. - shadow) * self.behind;
            let front = strength * facing / (1. + distance / FALLOFF);
            let near = 1. + across / GLOW_SPREAD;
            let glow = self.paint * GLOW / (near * near);
            let amount = open * (front + (glow - front) * self.behind);
            for (out, tint) in out.iter_mut().zip(self.tint) {
                *out += amount * tint;
            }
        }
    }
}

/// Marches from each point toward the light and softens shadows with distance.
fn shadows(form: &[f32], w: usize, h: usize, position: [f32; 3]) -> Vec<f32> {
    let edge = w.max(h) as f32;
    let (sw, sh) = (w.div_ceil(2), h.div_ceil(2));
    let steps: [_; STEPS] = std::array::from_fn(|i| {
        let t = ((i + 1) as f32 / STEPS as f32).powf(1.5);
        (t, 0.035 + 0.16 * t)
    });
    let mut small = Vec::with_capacity(sw * sh);
    for y in 0..sh {
        for x in 0..sw {
            let (px, py) = ((x * 2) as f32 + 0.5, (y * 2) as f32 + 0.5);
            let start = form[y * 2 * w + x * 2] * RELIEF;
            let ray = [position[0] * edge - px, position[1] * edge - py];
            let mut open = 1f32;
            for (t, softness) in steps {
                let (qx, qy) = (px + ray[0] * t, py + ray[1] * t);
                if qx < 0. || qy < 0. || qx >= w as f32 || qy >= h as f32 {
                    break;
                }
                let height = start + (position[2] - start) * t;
                let blocker = form[qy as usize * w + qx as usize] * RELIEF;
                open = open.min(1. - (blocker - height - 0.012) / softness);
            }
            small.push(open.clamp(0., 1.));
        }
    }
    (0..w * h)
        .map(|i| small[i / w / 2 * sw + i % w / 2])
        .collect()
}

fn curves() -> &'static ([f32; 256], Vec<u8>) {
    static CURVES: OnceLock<([f32; 256], Vec<u8>)> = OnceLock::new();
    CURVES.get_or_init(|| {
        (
            std::array::from_fn(|i| (i as f32 / 255.).powf(2.2)),
            (0..4096)
                .map(|i| ((i as f32 / 4095.).powf(1. / 2.2) * 255. + 0.5) as u8)
                .collect(),
        )
    })
}
