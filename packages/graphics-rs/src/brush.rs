#[path = "brush/elements.rs"]
mod elements;
#[path = "brush/fill.rs"]
mod fill;
#[path = "brush/holes.rs"]
mod holes;
#[path = "brush/people.rs"]
mod people;
#[cfg(test)]
#[path = "brush/rebuild_tests.rs"]
mod rebuild_tests;
#[path = "brush/regions.rs"]
mod regions;
#[path = "brush/subject.rs"]
mod subject;
pub(crate) use subject::threads;
#[cfg(test)]
#[path = "brush/tests.rs"]
mod tests;
use super::{Layer, Scene};
use crate::{file, id, store, Result};
use image::{imageops, GrayImage, Luma, Rgba, RgbaImage};
use serde::Deserialize;
use serde_json::{json, Value};
use std::path::Path;

#[derive(Deserialize, PartialEq, Clone, Copy)]
enum Tip {
    Pen,
    Pencil,
    Shade,
}

#[derive(Deserialize)]
struct Stroke {
    size: f32,
    points: Vec<[f32; 2]>,
    #[serde(default)]
    pressures: Vec<f32>,
    restore: bool,
}

fn rasterize(scene: &Scene, strokes: &[Stroke], tip: Tip, masking: bool) -> Result<GrayImage> {
    let (w, h) = (scene.width, scene.height);
    let neutral = if masking { 128 } else { 0 };
    let mut result = GrayImage::from_pixel(w, h, Luma([neutral]));
    let mut remaining = 100_000usize;
    for stroke in strokes {
        remaining = remaining
            .checked_sub(stroke.points.len())
            .ok_or("Too many brush points")?;
        if !(0.0..=1.).contains(&stroke.size)
            || stroke.size == 0.
            || !(stroke.pressures.is_empty() || stroke.pressures.len() == stroke.points.len())
        {
            return Err("Invalid brush settings".into());
        }
        let mut last = None;
        let target = if masking == stroke.restore { 255 } else { 0 };
        for (i, &[x, y]) in stroke.points.iter().enumerate() {
            let pressure = stroke.pressures.get(i).copied().unwrap_or(1.);
            if ![x, y, pressure].iter().all(|v| (0.0..=1.).contains(v)) {
                return Err("Invalid brush point".into());
            }
            let x = x * w as f32;
            let y = y * h as f32;
            let r = (stroke.size * w as f32 * 0.5 * pressure).max(0.5);
            let (ox, oy, old) = last.unwrap_or((x, y, r));
            let dx = x - ox;
            let dy = y - oy;
            let distance = dx * dx + dy * dy;
            let pad = r.max(old) + 0.5;
            let left = (ox.min(x) - pad) as u32;
            let right = ((ox.max(x) + pad).ceil() as u32).min(w);
            for row in (oy.min(y) - pad) as u32..((oy.max(y) + pad).ceil() as u32).min(h) {
                let v = row as f32 + 0.5 - oy;
                for col in left..right {
                    let u = col as f32 + 0.5 - ox;
                    let t = if distance == 0. {
                        1.
                    } else {
                        ((u * dx + v * dy) / distance).clamp(0., 1.)
                    };
                    let radius = old + (r - old) * t;
                    let square = (u - t * dx).powi(2) + (v - t * dy).powi(2);
                    if square >= (radius + 0.5).powi(2) {
                        continue;
                    }
                    let edge = radius + 0.5 - square.sqrt();
                    let amount = match tip {
                        Tip::Pen => edge.min(1.),
                        Tip::Pencil => {
                            let grain = (col.wrapping_mul(1337) ^ row.wrapping_mul(571))
                                .wrapping_mul(2654435761)
                                >> 24;
                            edge.min(1.) * (0.52 + grain as f32 / 540.)
                        }
                        Tip::Shade => (edge / radius).min(1.) * 0.48,
                    };
                    let pixel = &mut result.get_pixel_mut(col, row)[0];
                    let shade =
                        (neutral as f32 + (target as f32 - neutral as f32) * amount).round() as u8;
                    *pixel = if target == 0 {
                        (*pixel).min(shade)
                    } else {
                        (*pixel).max(shade)
                    };
                }
            }
            last = Some((x, y, r));
        }
    }
    Ok(result)
}

pub(crate) fn selection(scene: &Scene, strokes: &Value) -> Result<Vec<u8>> {
    let strokes: Vec<Stroke> = serde_json::from_value(strokes.clone())?;
    let mut alpha = rasterize(scene, &strokes, Tip::Pen, false)?.into_raw();
    for sample in &mut alpha {
        *sample = if *sample >= 64 { 255 } else { 0 };
    }
    Ok(alpha)
}

fn sample_canvas(scene: &Scene, x: f32, y: f32, brush: &GrayImage, neutral: u8) -> u8 {
    let [yaw, pitch] = scene.angle;
    let u = x * (1. - 0.25 * yaw.abs());
    let v = y * (1. - 0.25 * pitch.abs());
    let depth = 1. + 0.52 * (yaw * u + pitch * v);
    if depth <= 0. {
        return neutral;
    }
    let x = (u / depth + 0.5) * scene.width as f32;
    let y = (v / depth + 0.5) * scene.height as f32;
    if x < 0. || y < 0. || x >= scene.width as f32 || y >= scene.height as f32 {
        return neutral;
    }
    imageops::interpolate_bilinear(
        brush,
        (x - 0.5).clamp(0., (scene.width - 1) as f32),
        (y - 0.5).clamp(0., (scene.height - 1) as f32),
    )
    .unwrap()[0]
}

fn to_layer(
    scene: &Scene,
    layer: &Layer,
    dimensions: (u32, u32),
    brush: GrayImage,
    neutral: u8,
) -> GrayImage {
    let (w, h) = dimensions;
    if brush.dimensions() == dimensions
        && !layer.flip
        && layer.x == 0.
        && layer.y == 0.
        && layer.rotation == 0.
        && layer.scale == 1.
        && scene.angle == [0., 0.]
        && layer.wrap == Default::default()
    {
        return brush;
    }
    let (sw, sh) = (w as f32, h as f32);
    let (wf, hf) = (scene.width as f32, scene.height as f32);
    let (sn, cs) = layer.rotation.to_radians().sin_cos();
    let fit = layer.scale.max(0.01) * (wf / sw).min(hf / sh);
    let wrap = layer.wrap.projection(sw, sh);
    GrayImage::from_fn(w, h, |x, y| {
        let sx = (x as f32 + 0.5 - sw * 0.5) * if layer.flip { -1. } else { 1. };
        let sy = y as f32 + 0.5 - sh * 0.5;
        let (lx, ly) = if let Some(projection) = &wrap {
            let Some(point) = projection.destination(sx, sy) else {
                return Luma([neutral]);
            };
            point
        } else {
            (sx, sy)
        };
        let x = layer.x + fit * (cs * lx - sn * ly) / wf;
        let y = layer.y + fit * (sn * lx + cs * ly) / hf;
        Luma([sample_canvas(scene, x, y, &brush, neutral)])
    })
}

fn draw(root: &Path, scene: &Scene, strokes: &[Stroke], req: &Value) -> Result<Value> {
    if scene.layers.len() >= 12 {
        return Err("Remove a layer to add a drawing.".into());
    }
    let color = req["color"]
        .as_str()
        .and_then(|c| c.strip_prefix('#'))
        .filter(|s| s.len() == 6 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or("Invalid brush color")?;
    let [_, r, g, b] = u32::from_str_radix(color, 16)?.to_be_bytes();
    let tip: Tip = serde_json::from_value(req["tip"].clone())?;
    let opacity = match req.get("opacity") {
        None => 1.,
        Some(value) => value
            .as_f64()
            .filter(|v| (0.01..=1.).contains(v))
            .ok_or("Invalid brush settings")? as f32,
    };
    let alpha = rasterize(scene, strokes, tip, false)?;
    if !alpha.iter().any(|&p| p > 0) {
        return Err("Draw a line first.".into());
    }
    let image = RgbaImage::from_fn(scene.width, scene.height, |x, y| {
        let a = if scene.angle == [0., 0.] {
            alpha.get_pixel(x, y)[0]
        } else {
            sample_canvas(
                scene,
                (x as f32 + 0.5) / scene.width as f32 - 0.5,
                (y as f32 + 0.5) / scene.height as f32 - 0.5,
                &alpha,
                0,
            )
        };
        Rgba([r, g, b, (a as f32 * opacity).round() as u8])
    });
    Ok(json!({"file":store(root,&image)?}))
}

pub(crate) fn skin(root: &Path, photo: &RgbaImage) -> Result<Value> {
    Ok(json!({"file":save_mask(root,&people::skin(photo)?)?}))
}

fn save_mask(root: &Path, mask: &GrayImage) -> Result<String> {
    let name = format!("{}.png", id());
    let path = file(root, &name)?;
    mask.save(&path)?;
    let edge = mask.width().max(mask.height());
    if edge > 1080 {
        let scale = 1080. / edge as f32;
        let size = |v: u32| ((v as f32 * scale).round() as u32).max(1);
        imageops::resize(
            mask,
            size(mask.width()),
            size(mask.height()),
            imageops::FilterType::Triangle,
        )
        .save(path.with_extension("preview.png"))?;
    }
    Ok(name)
}

pub(crate) fn command(root: &Path, scene: &Scene, req: &Value) -> Result<Value> {
    let action = req["action"].as_str().ok_or("Missing brush action")?;
    let strokes: Vec<Stroke> = serde_json::from_value(req["strokes"].clone())?;
    if action == "paint" {
        return draw(root, scene, &strokes, req);
    }
    let index = req["index"].as_u64().ok_or("Choose a layer")? as usize;
    let active = scene
        .layers
        .get(index)
        .filter(|layer| layer.visible)
        .ok_or("Choose a visible layer")?;
    let path = file(root, &active.file)?;
    let size = image::image_dimensions(&path)?;
    if size.0.min(size.1) == 0 || size.0.max(size.1) > 4096 {
        return Err("Project exceeds supported limits".into());
    }
    let mut mask = if let Some(name) = &active.mask {
        let mask_path = file(root, name)?;
        if image::image_dimensions(&mask_path)? != size {
            return Err("Layer mask size mismatch.".into());
        }
        image::open(mask_path)?.into_luma8()
    } else {
        GrayImage::from_pixel(size.0, size.1, Luma([255]))
    };
    let mut changed = false;
    match action {
        "fill" => {
            let strokes = rasterize(scene, &strokes, Tip::Pen, false)?;
            let mut hole = to_layer(scene, active, size, strokes, 0);
            for v in hole.iter_mut() {
                *v = if *v >= 64 { 255 } else { 0 };
            }
            let mut source = image::open(path)?.into_rgba8();
            fill::fill(&mut source, &hole)?;
            return Ok(json!({"file":store(root,&source)?}));
        }
        "elements" => {
            let limit = (13 - scene.layers.len().min(12)).min(8);
            let source = image::open(path)?.into_rgba8();
            let files = elements::separate(&source, &mask, limit)?
                .iter()
                .map(|part| save_mask(root, part))
                .collect::<Result<Vec<_>>>()?;
            return Ok(json!(files));
        }
        "mask" => {
            let strokes = rasterize(scene, &strokes, Tip::Pen, true)?;
            let samples = to_layer(scene, active, size, strokes, 128);
            for (pixel, &v) in mask.iter_mut().zip(samples.iter()) {
                if v == 128 {
                    continue;
                }
                let next = if v > 128 {
                    ((v - 128) as u16 * 255 / 127) as u8
                } else {
                    (v as u16 * 255 / 128) as u8
                };
                let next = if v > 128 {
                    (*pixel).max(next)
                } else {
                    (*pixel).min(next)
                };
                changed |= next != *pixel;
                *pixel = next;
            }
        }
        "isolate" => {
            let mut subject = GrayImage::from_pixel(size.0, size.1, Luma([255]));
            subject::isolate(&path, &mut subject)?;
            let mut found = false;
            let mut retained = false;
            for (fg, bg) in subject.iter_mut().zip(mask.iter_mut()) {
                if *fg >= 128 {
                    *fg = *bg;
                    *bg = 0;
                    found |= *fg != 0;
                } else {
                    *fg = 0;
                    retained |= *bg != 0;
                }
            }
            if !found || !retained {
                return Err("No distinct foreground and background.".into());
            }
            let mut result = json!({"foreground":save_mask(root,&subject)?});
            if req["fill"] == true {
                let mut source = image::open(&path)?.into_rgba8();
                let hole = holes::around(&subject, size.0.max(size.1) / 200 + 2);
                fill::fill(&mut source, &hole)?;
                result["filled"] = json!(store(root, &source)?);
            } else {
                result["background"] = json!(save_mask(root, &mask)?);
            }
            return Ok(result);
        }
        "subject" => {
            changed = subject::isolate(&path, &mut mask)?;
        }
        "keep" | "background" => {
            let tolerance = req["tolerance"]
                .as_f64()
                .filter(|v| (0.0..=1.).contains(v))
                .ok_or("Invalid tolerance")?;
            let seeds = if action == "keep" {
                let strokes = rasterize(scene, &strokes, Tip::Pen, false)?;
                Some(to_layer(scene, active, size, strokes, 0))
            } else {
                None
            };
            let source = image::open(path)?.into_rgba8();
            let cut = regions::select(&source, seeds, tolerance as f32)?;
            let mut visible = false;
            for ((pixel, &v), src) in mask.iter_mut().zip(cut.iter()).zip(source.pixels()) {
                if src[3] == 0 {
                    continue;
                }
                changed |= v < *pixel;
                *pixel = (*pixel).min(v);
                visible |= *pixel > 0;
            }
            if !visible {
                return Err("No subject found. Lower tolerance or mark the object.".into());
            }
        }
        _ => return Err("Invalid brush action".into()),
    }
    if !changed {
        return Err("The mask is unchanged. Paint over the selected layer.".into());
    }
    Ok(json!({"file":save_mask(root,&mask)?}))
}

pub(crate) fn presets(root: &Path, req: &Value) -> Result<Value> {
    use std::fs;
    let path = root.join("brushes.json");
    let stored = match req.get("codes") {
        Some(codes) => codes.clone(),
        None if path.exists() => serde_json::from_slice(&fs::read(&path)?)?,
        None => return Ok(json!([])),
    };
    let codes: Vec<String> = serde_json::from_value(stored)?;
    if codes.len() > 24
        || codes
            .iter()
            .any(|s| s.len() > 512 || !s.starts_with("Inkform/brush/1/"))
    {
        return Err("Invalid brush settings".into());
    }
    if req.get("codes").is_some() {
        let tmp = root.join("brushes.tmp");
        fs::write(&tmp, serde_json::to_vec(&codes)?)?;
        fs::rename(tmp, path)?;
    }
    Ok(json!(codes))
}
