use crate::{Result, Scene};
use image::RgbaImage;
use serde_json::{json, Value};
use std::{io::Write, path::Path};

fn record(out: &mut Vec<u8>, layer: &Value, width: u32, height: u32) -> Result<()> {
    out.extend([0; 8]);
    out.extend(height.to_be_bytes());
    out.extend(width.to_be_bytes());
    out.extend(4u16.to_be_bytes());
    for channel in [-1i16, 0, 1, 2] {
        out.extend(channel.to_be_bytes());
        out.extend((width * height + 2).to_be_bytes());
    }
    out.extend(b"8BIMnorm");
    let opacity = layer["opacity"].as_f64().ok_or("Invalid layer opacity")?;
    let visible = layer["visible"]
        .as_bool()
        .ok_or("Invalid layer visibility")?;
    out.extend([
        (opacity * 255.).round() as u8,
        0,
        if visible { 0 } else { 2 },
        0,
    ]);
    let name = layer["name"].as_str().unwrap_or("Layer");
    let mut extra = vec![0; 8];
    let fallback: Vec<_> = name
        .chars()
        .take(255)
        .map(|c| if c.is_ascii() { c as u8 } else { b'?' })
        .collect();
    extra.push(fallback.len() as u8);
    extra.extend(fallback);
    extra.resize(extra.len().next_multiple_of(4), 0);
    let mut unicode = Vec::new();
    for c in name.chars() {
        if unicode.len() + c.len_utf16() > 255 {
            break;
        }
        unicode.extend_from_slice(c.encode_utf16(&mut [0; 2]));
    }
    extra.extend(b"8BIMluni");
    let size = (4 + 2 * unicode.len() as u32).next_multiple_of(4);
    extra.extend(size.to_be_bytes());
    extra.extend((unicode.len() as u32).to_be_bytes());
    extra.extend(unicode.into_iter().flat_map(u16::to_be_bytes));
    extra.resize(extra.len().next_multiple_of(4), 0);
    out.extend((extra.len() as u32).to_be_bytes());
    out.extend(extra);
    Ok(())
}

fn plane(out: &mut impl Write, pixels: &RgbaImage, channel: usize) -> Result<()> {
    let mut row = vec![0; pixels.width() as usize];
    for line in pixels.rows() {
        for (v, p) in row.iter_mut().zip(line) {
            *v = p[channel];
        }
        out.write_all(&row)?;
    }
    Ok(())
}

pub(super) fn document(root: &Path, source: &Value, out: &mut impl Write) -> Result<()> {
    let mut scene = source.clone();
    let layers = scene["layers"].as_array_mut().ok_or("Missing layers")?;
    layers.retain(|layer| layer["reference"] != true);
    if layers.is_empty() {
        return Err("Add a non-reference layer before exporting.".into());
    }
    let mut merged: Scene = serde_json::from_value(scene.clone())?;
    let (width, height) = merged.dimensions(4096)?;
    let layers = scene["layers"].take();
    let layers = layers.as_array().ok_or("Missing layers")?;
    let count = layers.len() as i16;
    let mut records = Vec::new();
    for layer in layers {
        record(&mut records, layer, width, height)?;
    }
    let planes = 4 * width * height;
    let info = 2 + records.len() as u32 + count as u32 * (planes + 8);
    if u64::from(info + planes + 48) > super::LIMIT {
        return Err("PSD exceeds 256 MiB. Reduce the canvas or layer count.".into());
    }
    out.write_all(b"8BPS\0\x01\0\0\0\0\0\0\0\x04")?;
    out.write_all(&height.to_be_bytes())?;
    out.write_all(&width.to_be_bytes())?;
    out.write_all(b"\0\x08\0\x03")?;
    out.write_all(&[0; 8])?;
    out.write_all(&(info + 8).to_be_bytes())?;
    out.write_all(&info.to_be_bytes())?;
    out.write_all(&(-count).to_be_bytes())?;
    out.write_all(&records)?;
    for layer in layers {
        let mut single = layer.clone();
        single["opacity"] = json!(1.);
        single["visible"] = json!(true);
        scene["layers"] = Value::Array(vec![single]);
        let mut raster: Scene = serde_json::from_value(scene.clone())?;
        let pixels = raster.transparent(root, width, height, false)?;
        for channel in [3, 0, 1, 2] {
            out.write_all(&[0; 2])?;
            plane(out, &pixels, channel)?;
        }
    }
    out.write_all(&[0; 6])?;
    let mut pixels = merged.transparent(root, width, height, false)?;
    // Photoshop stores the merged RGB preview matted against white.
    for p in pixels.pixels_mut() {
        let alpha = u16::from(p[3]);
        for c in &mut p.0[..3] {
            *c = (255 - ((255 - u16::from(*c)) * alpha + 127) / 255) as u8;
        }
    }
    for channel in 0..4 {
        plane(out, &pixels, channel)?;
    }
    Ok(())
}
