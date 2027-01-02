use super::{Light, Paper, Relief, Shade};
use crate::{render::brush::threads, Result};
use image::{imageops, RgbaImage};
use rten::{Model, RunOptions, Value};
use std::{
    collections::VecDeque,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, OnceLock},
};

const EDGE: u32 = 392;
const PATCH: u32 = 14;
const CACHED: usize = 12;

/// Canvases up to this edge are gesture previews and use half the depth resolution.
const COARSE: u32 = 460;

pub(crate) struct Surface {
    pub width: u32,
    pub height: u32,
    pub depth: Vec<f32>,
    fine: OnceLock<Relief>,
    coarse: OnceLock<Relief>,
    paper: OnceLock<Option<Paper>>,
}

impl Surface {
    fn new(width: u32, height: u32, depth: Vec<f32>) -> Self {
        Self {
            width,
            height,
            depth,
            fine: OnceLock::new(),
            coarse: OnceLock::new(),
            paper: OnceLock::new(),
        }
    }

    fn relief(&self, canvas: u32, paper: Option<&Paper>) -> &Relief {
        if canvas <= COARSE {
            self.coarse.get_or_init(|| Relief::new(self, 2, paper))
        } else {
            self.fine.get_or_init(|| Relief::new(self, 1, paper))
        }
    }

    fn paper(&self, image: &RgbaImage) -> Option<&Paper> {
        self.paper
            .get_or_init(|| Paper::find(image, |u, v| self.behind(u, v)))
            .as_ref()
    }

    /// Lights an image of this surface for a canvas of the given size.
    pub fn shade(
        &self,
        image: &RgbaImage,
        canvas: u32,
        lights: &[Light],
        backdrop: bool,
    ) -> Option<Shade<'_>> {
        let paper = self.paper(image);
        Shade::new(self.relief(canvas, paper), lights, paper, backdrop)
    }

    pub fn flat(width: u32, height: u32) -> Self {
        let f = (EDGE as f32 / width.max(height) as f32).min(1.);
        let side = |n: u32| ((n as f32 * f).round() as u32).max(1);
        let (width, height) = (side(width), side(height));
        Self::new(width, height, vec![0.; (width * height) as usize])
    }

    pub fn load(path: &Path) -> Result<Arc<Self>> {
        static CACHE: Mutex<VecDeque<(PathBuf, Arc<Surface>)>> = Mutex::new(VecDeque::new());
        let mut cache = CACHE.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(i) = cache.iter().position(|entry| entry.0 == path) {
            let item = cache.remove(i).unwrap();
            let surface = item.1.clone();
            cache.push_back(item);
            return Ok(surface);
        }
        let preview = path.with_extension("preview.png");
        let image = image::open(if preview.exists() { &preview } else { path })?.into_rgba8();
        let surface = Arc::new(
            estimate(&image).unwrap_or_else(|_| Self::flat(image.width(), image.height())),
        );
        cache.push_back((path.to_owned(), surface.clone()));
        if cache.len() > CACHED {
            cache.pop_front();
        }
        Ok(surface)
    }

    /// Lowest depth close to a point, because estimates bleed past a silhouette.
    fn behind(&self, u: f32, v: f32) -> f32 {
        let reach = 0.015 * self.width.max(self.height) as f32;
        let (x, y) = (reach / self.width as f32, reach / self.height as f32);
        [(0., 0.), (x, 0.), (-x, 0.), (0., y), (0., -y)]
            .into_iter()
            .map(|(x, y)| self.at(u + x, v + y))
            .fold(1., f32::min)
    }

    pub fn at(&self, u: f32, v: f32) -> f32 {
        sample(self.width, self.height, u, v, |i| [self.depth[i]])[0]
    }
}

pub(super) fn sample<const N: usize>(
    w: u32,
    h: u32,
    u: f32,
    v: f32,
    at: impl Fn(usize) -> [f32; N],
) -> [f32; N] {
    let x = (u * w as f32 - 0.5).clamp(0., (w - 1) as f32);
    let y = (v * h as f32 - 0.5).clamp(0., (h - 1) as f32);
    let (x0, y0) = (x as usize, y as usize);
    let (fx, fy) = (x - x0 as f32, y - y0 as f32);
    let right = usize::from(x0 + 1 < w as usize);
    let down = if y0 + 1 < h as usize { w as usize } else { 0 };
    let i = y0 * w as usize + x0;
    let (a, b, c, d) = (at(i), at(i + right), at(i + down), at(i + down + right));
    std::array::from_fn(|n| {
        let top = a[n] + (b[n] - a[n]) * fx;
        let bottom = c[n] + (d[n] - c[n]) * fx;
        top + (bottom - top) * fy
    })
}

fn estimate(source: &RgbaImage) -> Result<Surface> {
    let scale = EDGE as f32 / source.width().max(source.height()) as f32;
    let side = |n: u32| ((n as f32 * scale / PATCH as f32).round() as u32).max(1) * PATCH;
    let (width, height) = (side(source.width()), side(source.height()));
    let guide = imageops::resize(source, width, height, imageops::FilterType::Triangle);
    let mut data = Vec::with_capacity((3 * width * height) as usize);
    let (mut low, mut high) = (f32::MAX, f32::MIN);
    for (c, (mean, deviation)) in [(0.485, 0.229), (0.456, 0.224), (0.406, 0.225)]
        .into_iter()
        .enumerate()
    {
        data.extend(guide.pixels().map(|p| {
            let value = 1. - (1. - p[c] as f32 / 255.) * p[3] as f32 / 255.;
            low = low.min(value);
            high = high.max(value);
            (value - mean) / deviation
        }));
    }
    if high - low < 0.03 {
        return Ok(Surface::flat(width, height));
    }
    // Reloading takes less than an estimate, while the unpacked weights hold about 100 MB.
    let model =
        Model::load_static_slice(include_bytes!("../../models/depth-anything-v2-small.onnx"))?;
    let input = Value::from_shape([1, 3, height as usize, width as usize], data)?;
    let options = RunOptions::default().with_thread_pool(Some(threads()));
    let output = model.run_one(input.into(), Some(options))?;
    let (shape, mut depth) = output.into_shape_vec::<f32, 3>()?;
    if shape != [1, height as usize, width as usize] || depth.iter().any(|d| !d.is_finite()) {
        return Err("Invalid depth estimate".into());
    }
    let mut sorted = depth.clone();
    sorted.sort_unstable_by(f32::total_cmp);
    let near = sorted[sorted.len() * 99 / 100];
    let far = sorted[sorted.len() / 100];
    let range = (near - far).max(0.5);
    for d in &mut depth {
        *d = ((*d - far) / range).clamp(0., 1.);
    }
    Ok(Surface::new(width, height, depth))
}
