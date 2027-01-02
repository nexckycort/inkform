use crate::Result;
use image::{imageops, GrayImage, RgbaImage};
use rten::{Model, RunOptions, ThreadPool, Value};
use std::{
    path::Path,
    sync::{Arc, OnceLock},
};

const EDGE: u32 = 192;
const AREA: usize = (EDGE * EDGE) as usize;
const UNCLEAR: &str = "No clear subject. Try removing the background by color or use the brush.";
const UNAVAILABLE: &str =
    "Local cutout unavailable. Use the brush or remove the background by color.";

fn input(source: &RgbaImage) -> Result<(RgbaImage, Value)> {
    let mut guide = imageops::resize(source, EDGE, EDGE, imageops::FilterType::Triangle);
    let (mut low, mut high) = ([255u8; 3], [0u8; 3]);
    for p in guide.pixels_mut() {
        let a = u16::from(p[3]);
        for c in 0..3 {
            p[c] = 255 - (((255 - u16::from(p[c])) * a + 127) / 255) as u8;
            low[c] = low[c].min(p[c]);
            high[c] = high[c].max(p[c]);
        }
    }
    if (0..3).all(|c| high[c] - low[c] < 8) {
        return Err(UNCLEAR.into());
    }
    let peak = f32::from(*high.iter().max().unwrap());
    let mut data = Vec::with_capacity(3 * AREA);
    for (c, (mean, deviation)) in [(0.485, 0.229), (0.456, 0.224), (0.406, 0.225)]
        .into_iter()
        .enumerate()
    {
        data.extend(
            guide
                .pixels()
                .map(|p| (f32::from(p[c]) / peak - mean) / deviation),
        );
    }
    let tensor = Value::from_shape([1, 3, EDGE as usize, EDGE as usize], data)?;
    Ok((guide, tensor))
}

pub(super) fn threads() -> Arc<ThreadPool> {
    static THREADS: OnceLock<Arc<ThreadPool>> = OnceLock::new();
    THREADS
        .get_or_init(|| Arc::new(ThreadPool::with_num_threads(3)))
        .clone()
}

fn predict(input: Value) -> Result<Vec<f32>> {
    static MODEL: OnceLock<Option<Model>> = OnceLock::new();
    let model = MODEL
        .get_or_init(|| Model::load_static_slice(include_bytes!("../../models/u2netp.onnx")).ok())
        .as_ref()
        .ok_or(UNAVAILABLE)?;
    let opts = RunOptions::default().with_thread_pool(Some(threads()));
    let output = model
        .run_one(input.into(), Some(opts))
        .map_err(|_| UNAVAILABLE)?;
    let (shape, mut scores) = output.into_shape_vec::<f32, 4>().map_err(|_| UNAVAILABLE)?;
    if shape != [1, 1, EDGE as usize, EDGE as usize] || scores.iter().any(|s| !s.is_finite()) {
        return Err(UNAVAILABLE.into());
    }
    let low = scores.iter().copied().fold(1.0, f32::min);
    let high = scores.iter().copied().fold(0.0, f32::max);
    if high - low < 0.35 {
        return Err(UNCLEAR.into());
    }
    for score in &mut scores {
        *score = (*score - low) / (high - low);
    }
    Ok(scores)
}

// Joint bilateral interpolation favors samples on the same side of a color edge.
pub(super) fn matte(guide: &RgbaImage, scores: &[f32], x: f32, y: f32, pixel: [u8; 4]) -> u8 {
    let edge = guide.width();
    let cx = x.round() as u32;
    let cy = y.round() as u32;
    let center = scores[(cy * edge + cx) as usize];
    let mut sum = 0.;
    let mut total = 0.;
    for v in cy.saturating_sub(1)..=(cy + 1).min(edge - 1) {
        for u in cx.saturating_sub(1)..=(cx + 1).min(edge - 1) {
            let p = guide[(u, v)];
            let mut diff = 0.;
            for c in 0..3 {
                let color = 255. - (255. - pixel[c] as f32) * pixel[3] as f32 / 255.;
                diff += (color - p[c] as f32).powi(2);
            }
            let spatial = (x - u as f32).powi(2) + (y - v as f32).powi(2);
            let weight = 1. / ((0.25 + spatial).powi(2) * (1800. + diff));
            total += weight;
            sum += weight * scores[(v * edge + u) as usize];
        }
    }
    let value = 0.9 * sum / total + 0.1 * center;
    ((value - 0.08) * (255. / 0.84)).round() as u8
}

pub(super) fn isolate(path: &Path, mask: &mut GrayImage) -> Result<bool> {
    let source = image::open(path)?.into_rgba8();
    let (guide, tensor) = input(&source)?;
    let scores = predict(tensor)?;
    let sx = EDGE as f32 / source.width() as f32;
    let sy = EDGE as f32 / source.height() as f32;
    let mut visible = 0u64;
    let mut kept = 0u64;
    let mut changed = false;
    for ((x, y, src), value) in source.enumerate_pixels().zip(mask.iter_mut()) {
        if *value == 0 || src[3] == 0 {
            continue;
        }
        let u = (x as f32 + 0.5) * sx - 0.5;
        let v = (y as f32 + 0.5) * sy - 0.5;
        let alpha = matte(&guide, &scores, u, v, src.0);
        visible += u64::from(*value) * u64::from(src[3]);
        changed |= alpha < *value;
        *value = alpha.min(*value);
        kept += u64::from(*value) * u64::from(src[3]);
    }
    if kept == 0 || kept * 1000 < visible {
        return Err(UNCLEAR.into());
    }
    Ok(changed)
}
