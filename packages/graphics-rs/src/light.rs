mod depth;
pub(crate) use depth::Surface;
use image::{Rgba, RgbaImage};
use serde::Deserialize;
use std::sync::OnceLock;

const RELIEF: f32 = 0.42;
const FORM: f32 = 1.5;
const FALLOFF: f32 = 0.16;
// Keep in sync with lampReach in packages/core.
const REACH: f32 = 0.75;
const RIM: f32 = 520.;
const GLOW: f32 = 2.4;
const GLOW_SPREAD: f32 = 0.055;
const STEPS: usize = 20;
const PAPER_EDGE: f32 = 512.;

#[derive(Deserialize, Clone, PartialEq)]
pub(crate) struct Light {
    x: f32,
    y: f32,
    // Runs from behind the subject at -1 to in front of it at 1.
    z: Option<f32>,
    power: f32,
    color: [f32; 3],
}

impl Light {
    pub fn on(&self) -> bool {
        self.power > 0.
    }

    fn depth(&self) -> f32 {
        self.z
            .unwrap_or_else(|| (1. - self.x * self.x - self.y * self.y).max(0.).sqrt())
    }

    /// Moves a lamp to another frame, given the size of that frame relative to this one.
    pub fn moved(&self, span: f32, place: impl Fn(f32, f32) -> (f32, f32)) -> Self {
        let (x, y) = place(self.x * REACH, self.y * REACH);
        let z = self.depth();
        Self {
            x: x / REACH,
            y: y / REACH,
            z: Some(if z > 0. { z / span } else { z }),
            ..self.clone()
        }
    }

    fn position(&self, width: f32, height: f32) -> [f32; 3] {
        let z = self.depth();
        let above = if z < 0. {
            RELIEF * (1.1 + z * 0.95)
        } else {
            RELIEF * 1.1 + z * 0.85
        };
        [
            (0.5 + self.x * REACH) * width,
            (0.5 + self.y * REACH) * height,
            above,
        ]
    }
}

/// Everything about a surface that stays the same while a lamp moves.
pub(crate) struct Relief {
    width: u32,
    height: u32,
    form: Vec<f32>,
    solid: Vec<f32>,
    rise: Vec<f32>,
    slope: Vec<[f32; 2]>,
}

impl Relief {
    fn new(surface: &Surface, step: u32, paper: Option<&Paper>) -> Self {
        let (width, height) = (surface.width.div_ceil(step), surface.height.div_ceil(step));
        let (w, h) = (width as usize, height as usize);
        let edge = w.max(h) as f32;
        let mut form: Vec<_> = (0..width * height)
            .map(|i| {
                let (x, y) = ((i % width) as f32 + 0.5, (i / width) as f32 + 0.5);
                surface.at(x / width as f32, y / height as f32)
            })
            .collect();
        blur(&mut form, w, h, (edge / 130.).round() as usize);
        let solid: Vec<_> = match paper {
            Some(paper) => form
                .iter()
                .enumerate()
                .map(|(i, f)| {
                    let (x, y) = ((i % w) as f32 + 0.5, (i / w) as f32 + 0.5);
                    let [cover, _, level] = paper.at(x / w as f32, y / h as f32);
                    (f - level).max(0.) * (1. - cover)
                })
                .collect(),
            None => form.clone(),
        };
        let mut around = solid.clone();
        blur(&mut around, w, h, (edge / 45.).round() as usize);
        let rise = solid
            .iter()
            .zip(&around)
            .map(|(f, a)| (f - a).max(0.))
            .collect();
        let slope = (0..w * h)
            .map(|i| {
                let (x, y) = (i % w, i / w);
                let change = |a: usize, b: usize, span: usize| {
                    (form[b] - form[a]) * FORM * edge / span.max(1) as f32
                };
                let (l, r) = (x.saturating_sub(1), (x + 1).min(w - 1));
                let (t, b) = (y.saturating_sub(1), (y + 1).min(h - 1));
                [
                    change(y * w + l, y * w + r, r - l),
                    change(t * w + x, b * w + x, b - t),
                ]
            })
            .collect();
        Self {
            width,
            height,
            form,
            solid,
            rise,
            slope,
        }
    }
}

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
        let form = &relief.form;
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
            let center = [
                position[0] - 0.5 * w as f32 / edge,
                position[1] - 0.5 * h as f32 / edge,
                position[2] - 0.5 * RELIEF,
            ];
            let reach = 1. + center.iter().map(|v| v * v).sum::<f32>() / FALLOFF;
            let behind = (-light.depth()).max(0.);
            let strength = light.power * 1.5 * reach.powf(0.85) * (1. - 0.5 * behind);
            let rim = light.power * RIM * behind;
            let tint = light.color.map(|c| c * c);
            let pure = 1. - tint.iter().copied().fold(1., f32::min);
            let paint = light.power * (1. - 0.55 * pure);
            let mut shadow = shadows(&relief.solid, w, h, position);
            blur(&mut shadow, w, h, (edge / 100.).round() as usize);
            for (i, out) in gain.iter_mut().enumerate() {
                let [gx, gy] = relief.slope[i];
                let ray = [
                    position[0] - ((i % w) as f32 + 0.5) / edge,
                    position[1] - ((i / w) as f32 + 0.5) / edge,
                    position[2] - form[i] * RELIEF,
                ];
                let distance = ray.iter().map(|v| v * v).sum::<f32>();
                let facing = (ray[2] - gx * ray[0] - gy * ray[1])
                    / ((1. + gx * gx + gy * gy) * distance.max(1e-6)).sqrt();
                let wrapped = ((facing + 0.12) / 1.12).max(0.);
                let amount = strength * wrapped * shadow[i] / (1. + distance / FALLOFF)
                    + rim * relief.rise[i] * relief.rise[i]
                        / (1. + (distance - ray[2] * ray[2]) / FALLOFF);
                for (out, tint) in out.iter_mut().zip(tint) {
                    *out += amount * tint;
                }
                if let Some(wall) = &mut wall {
                    let across = ray[0] * ray[0] + ray[1] * ray[1];
                    let distance = across + position[2] * position[2];
                    let facing = position[2] / distance.sqrt();
                    let open = shadow[i] + (1. - shadow[i]) * behind;
                    let front =
                        strength * 1.3 * (1. - 0.55 * pure) * facing / (1. + distance / FALLOFF);
                    let glow = paint * GLOW / (1. + across / GLOW_SPREAD).powi(2);
                    let amount = open * (front + (glow - front) * behind);
                    for (out, tint) in wall[i].iter_mut().zip(tint) {
                        *out += amount * tint;
                    }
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
        let white = p[0].min(p[1]).min(p[2]) as f32;
        let (keep, wall) = match (self.paper, &self.wall) {
            (Some(paper), Some(wall)) => {
                let [cover, near, _] = paper.at(u, v);
                let pale = ((white - 120.) / 110.).clamp(0., 1.);
                (
                    cover.max(near * pale),
                    depth::sample(self.width, self.height, u, v, |i| wall[i]),
                )
            }
            (Some(paper), None) if white > 200. => {
                (((white - 200.) / 46.).min(1.) * paper.at(u, v)[0], [1.; 3])
            }
            _ => (0., [1.; 3]),
        };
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
}

/// Marches from each point toward the light and softens shadows with distance.
fn shadows(form: &[f32], w: usize, h: usize, position: [f32; 3]) -> Vec<f32> {
    let edge = w.max(h) as f32;
    let (sw, sh) = (w.div_ceil(2), h.div_ceil(2));
    let mut small = Vec::with_capacity(sw * sh);
    for y in 0..sh {
        for x in 0..sw {
            let (px, py) = ((x * 2) as f32 + 0.5, (y * 2) as f32 + 0.5);
            let start = form[y * 2 * w + x * 2] * RELIEF;
            let ray = [position[0] * edge - px, position[1] * edge - py];
            let mut open = 1f32;
            for step in 1..=STEPS {
                let t = (step as f32 / STEPS as f32).powf(1.5);
                let (qx, qy) = (px + ray[0] * t, py + ray[1] * t);
                if qx < 0. || qy < 0. || qx >= w as f32 || qy >= h as f32 {
                    break;
                }
                let height = start + (position[2] - start) * t;
                let blocker = form[qy as usize * w + qx as usize] * RELIEF;
                let softness = 0.035 + 0.16 * t;
                open = open.min(1. - (blocker - height - 0.012) / softness);
            }
            small.push(open.clamp(0., 1.));
        }
    }
    let mut full = Vec::with_capacity(w * h);
    for y in 0..h {
        for x in 0..w {
            full.push(small[y / 2 * sw + x / 2]);
        }
    }
    full
}

fn blur(values: &mut [f32], w: usize, h: usize, radius: usize) {
    if radius == 0 {
        return;
    }
    let mut line = vec![0.; w.max(h)];
    for _ in 0..2 {
        for y in 0..h {
            smooth(values, y * w, 1, w, radius, &mut line);
        }
        for x in 0..w {
            smooth(values, x, w, h, radius, &mut line);
        }
    }
}

fn smooth(
    values: &mut [f32],
    start: usize,
    stride: usize,
    len: usize,
    radius: usize,
    line: &mut [f32],
) {
    for (i, v) in line[..len].iter_mut().enumerate() {
        *v = values[start + i * stride];
    }
    let at = |i: isize| line[i.clamp(0, len as isize - 1) as usize];
    let r = radius as isize;
    let mut sum: f32 = (-r..=r).map(at).sum();
    for i in 0..len as isize {
        values[start + i as usize * stride] = sum / (2 * r + 1) as f32;
        sum += at(i + r + 1) - at(i - r);
    }
}

/// Finds the white paper around and inside flash, which should stay white under any light.
pub(crate) struct Paper {
    width: u32,
    height: u32,
    cells: Vec<[f32; 3]>,
}

impl Paper {
    pub fn find(image: &RgbaImage, depth: impl Fn(f32, f32) -> f32) -> Option<Self> {
        let (w, h) = image.dimensions();
        let f = (PAPER_EDGE / w.max(h) as f32).min(1.);
        let side = |n: u32| ((n as f32 * f).round() as u32).max(1);
        let (width, height) = (side(w), side(h));
        let white = |x: u32, y: u32| {
            let p = image.get_pixel(
                ((x as f32 + 0.5) / width as f32 * w as f32) as u32,
                ((y as f32 + 0.5) / height as f32 * h as f32) as u32,
            );
            if p[3] > 127 {
                p[0].min(p[1]).min(p[2])
            } else {
                0
            }
        };
        let mut blank = 0;
        let mut border = 0;
        let mut cover = vec![0.; (width * height) as usize];
        let mut seed = cover.clone();
        let mut gap = vec![false; cover.len()];
        let mut seen = vec![false; cover.len()];
        let mut region = Vec::new();
        for y in 0..height {
            for x in 0..width {
                let edge = x == 0 || y == 0 || x + 1 == width || y + 1 == height;
                border += u32::from(edge);
                blank += u32::from(edge && white(x, y) > 236);
                if seen[(y * width + x) as usize] || white(x, y) <= 236 {
                    continue;
                }
                region.clear();
                region.push((x, y));
                seen[(y * width + x) as usize] = true;
                let (mut next, mut open, mut pure) = (0, false, 0);
                while let Some(&(x, y)) = region.get(next) {
                    next += 1;
                    open |= x == 0 || y == 0 || x + 1 == width || y + 1 == height;
                    pure += usize::from(white(x, y) > 248);
                    for (x, y) in [
                        (x.wrapping_sub(1), y),
                        (x + 1, y),
                        (x, y.wrapping_sub(1)),
                        (x, y + 1),
                    ] {
                        if x < width && y < height {
                            let i = (y * width + x) as usize;
                            if !seen[i] && white(x, y) > 236 {
                                seen[i] = true;
                                region.push((x, y));
                            }
                        }
                    }
                }
                // Gaps between locks of hair are evenly white, unlike highlights on a face.
                if open || region.len() > 24 && pure * 10 > region.len() * 6 {
                    for &(x, y) in &region {
                        let i = (y * width + x) as usize;
                        cover[i] = 1.;
                        seed[i] = f32::from(open);
                        gap[i] = !open;
                    }
                }
            }
        }
        if blank * 2 < border {
            return None;
        }
        let (w, h) = (width as usize, height as usize);
        let at = |i: usize| {
            let (x, y) = ((i % w) as f32 + 0.5, (i / w) as f32 + 0.5);
            depth(x / w as f32, y / h as f32)
        };
        let depths: Vec<_> = (0..w * h).map(at).collect();
        let total = seed.iter().sum::<f32>().max(1.);
        let mean = seed.iter().zip(&depths).map(|(s, d)| s * d).sum::<f32>() / total;
        let mut level: Vec<_> = seed.iter().zip(&depths).map(|(s, d)| s * d).collect();
        let wide = w.max(h) / 12;
        blur(&mut level, w, h, wide);
        blur(&mut seed, w, h, wide);
        for (level, seed) in level.iter_mut().zip(&seed) {
            *level = (*level + mean * 0.01) / (seed + 0.01);
        }
        // White areas that stand out from the paper around them belong to the subject.
        for (i, cover) in cover.iter_mut().enumerate() {
            let slack = if gap[i] { 0.05 } else { 0.12 };
            *cover *= (2. - (depths[i] - level[i]) / slack).clamp(0., 1.);
        }
        let mut near = cover.clone();
        blur(&mut cover, w, h, 1);
        blur(&mut near, w, h, 5);
        let cells = cover
            .iter()
            .zip(&near)
            .zip(&level)
            .map(|((c, n), l)| [(c * 4.).min(1.), (n * 2.5).min(1.), *l])
            .collect();
        Some(Self {
            width,
            height,
            cells,
        })
    }

    /// Returns coverage, closeness to covered paper, and the depth of the paper around a point.
    fn at(&self, u: f32, v: f32) -> [f32; 3] {
        depth::sample(self.width, self.height, u, v, |i| self.cells[i])
    }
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
