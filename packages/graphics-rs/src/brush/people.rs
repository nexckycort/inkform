use super::subject::{matte, threads};
use crate::Result;
use image::{imageops, GrayImage, Luma, RgbaImage};
use rten::{Model, RunOptions, Value};
use std::sync::OnceLock;

const EDGE: usize = 256;
const CLASSES: usize = 6;
const UNAVAILABLE: &str = "Local skin detection unavailable. Use Auto skin mask or the brush.";

fn scores(guide: &RgbaImage) -> Result<Vec<f32>> {
    static MODEL: OnceLock<Option<Model>> = OnceLock::new();
    let model = MODEL
        .get_or_init(|| Model::load_static_slice(include_bytes!("../../models/skin.onnx")).ok())
        .as_ref()
        .ok_or(UNAVAILABLE)?;
    let data = guide
        .pixels()
        .flat_map(|p| [p[0], p[1], p[2]])
        .map(|v| f32::from(v) / 127.5 - 1.)
        .collect::<Vec<_>>();
    let input = Value::from_shape([1, EDGE, EDGE, 3], data)?;
    let options = RunOptions::default().with_thread_pool(Some(threads()));
    let output = model
        .run_one(input.into(), Some(options))
        .map_err(|_| UNAVAILABLE)?;
    let (shape, logits) = output.into_shape_vec::<f32, 4>().map_err(|_| UNAVAILABLE)?;
    if shape != [1, EDGE, EDGE, CLASSES] || logits.iter().any(|v| !v.is_finite()) {
        return Err(UNAVAILABLE.into());
    }
    Ok(logits
        .chunks_exact(CLASSES)
        .map(|pixel| {
            let peak = pixel.iter().copied().fold(f32::MIN, f32::max);
            let weight = |i: usize| (pixel[i] - peak).exp();
            (weight(2) + weight(3)) / (0..CLASSES).map(weight).sum::<f32>()
        })
        .collect())
}

pub(crate) fn skin(photo: &RgbaImage) -> Result<GrayImage> {
    let edge = EDGE as u32;
    let guide = imageops::resize(photo, edge, edge, imageops::FilterType::Triangle);
    let scores = scores(&guide)?;
    if scores.iter().filter(|&&v| v > 0.5).count() * 200 < scores.len() {
        return Err("No bare skin found. Try a closer, well-lit photo.".into());
    }
    let sx = edge as f32 / photo.width() as f32;
    let sy = edge as f32 / photo.height() as f32;
    Ok(GrayImage::from_fn(photo.width(), photo.height(), |x, y| {
        let u = ((x as f32 + 0.5) * sx - 0.5).clamp(0., edge as f32 - 1.);
        let v = ((y as f32 + 0.5) * sy - 0.5).clamp(0., edge as f32 - 1.);
        Luma([matte(&guide, &scores, u, v, photo[(x, y)].0)])
    }))
}
