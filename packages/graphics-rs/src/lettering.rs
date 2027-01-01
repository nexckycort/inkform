use super::{id, store, Result};
use image::{ImageDecoder, ImageReader, Rgba, RgbaImage};
use serde_json::{json, Value};
use std::{fs, path::Path};

pub(super) fn command(root: &Path, req: &Value) -> Result<Value> {
    let amount = |key: &str| {
        req[key]
            .as_f64()
            .filter(|v| (-1.0..=1.0).contains(v))
            .ok_or("Invalid lettering adjustment")
    };
    let curve = amount("curve")? as f32;
    let warp = amount("warp")? as f32;
    let preview = req["preview"].as_bool().ok_or("Missing preview flag")?;
    let decoder = ImageReader::open(req["path"].as_str().ok_or("Missing path")?)?
        .with_guessed_format()?
        .into_decoder()?;
    let (w, h) = decoder.dimensions();
    if w == 0 || h == 0 || w > 3072 || h > 1536 {
        return Err("Invalid lettering dimensions".into());
    }
    let source = image::DynamicImage::from_decoder(decoder)?.into_rgba8();
    let img = shape(source, curve, warp);
    if preview {
        let dir = root.join("lettering-preview");
        fs::create_dir_all(&dir)?;
        let mut files = fs::read_dir(&dir)?
            .flatten()
            .map(|e| e.path())
            .collect::<Vec<_>>();
        files.sort();
        for file in files.iter().rev().skip(1) {
            let _ = fs::remove_file(file);
        }
        let path = dir.join(format!("{}.png", id()));
        img.save(&path)?;
        return Ok(json!({"path":path}));
    }
    Ok(json!({"file":store(root,&img)?,"width":img.width(),"height":img.height()}))
}

// Remap complete shaped runs so joining strokes and combining marks stay attached.
fn shape(src: RgbaImage, curve: f32, warp: f32) -> RgbaImage {
    if curve == 0.0 && warp == 0.0 {
        return src;
    }
    let (w, h) = src.dimensions();
    let rise = w as f32 * 0.24 * curve;
    let radius = h as f32 * 0.5;
    let extra = rise.abs() + radius * 1.2 * warp.abs();
    let mut out = RgbaImage::new(w, h + extra.ceil() as u32);
    for x in 0..w {
        let t = (2.0 * x as f32 + 1.0) / w as f32 - 1.0;
        let arch = 1.0 - t * t;
        let scale = 1.0 + 0.6 * warp * (2.0 * arch - 1.0);
        let center = out.height() as f32 * 0.5 + rise * (0.5 - arch);
        for y in 0..out.height() {
            let sy = (y as f32 + 0.5 - center) / scale + radius - 0.5;
            if sy < 0.0 || sy > (h - 1) as f32 {
                continue;
            }
            let row = sy as u32;
            let a = src.get_pixel(x, row);
            let b = src.get_pixel(x, (row + 1).min(h - 1));
            let f = sy.fract();
            let aa = a[3] as f32 * (1.0 - f);
            let ab = b[3] as f32 * f;
            let alpha = aa + ab;
            if alpha < 0.5 {
                continue;
            }
            let mix = |i: usize| ((a[i] as f32 * aa + b[i] as f32 * ab) / alpha).round() as u8;
            out.put_pixel(x, y, Rgba([mix(0), mix(1), mix(2), alpha.round() as u8]));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preview_and_saved_layer_use_identical_pixels() -> Result<()> {
        let root = std::env::temp_dir().join(id());
        fs::create_dir_all(&root)?;
        let path = root.join("source.png");
        RgbaImage::from_pixel(120, 40, Rgba([12, 24, 48, 180])).save(&path)?;
        let mut req = json!({"op":"lettering","path":path,"curve":0.6,"warp":-0.4,"preview":true});
        for _ in 0..3 {
            command(&root, &req)?;
        }
        let preview = command(&root, &req)?;
        assert_eq!(fs::read_dir(root.join("lettering-preview"))?.count(), 2);
        req["preview"] = json!(false);
        let layer = command(&root, &req)?;
        let saved = image::open(root.join(layer["file"].as_str().unwrap()))?.into_rgba8();
        assert_eq!(
            saved,
            image::open(preview["path"].as_str().unwrap())?.into_rgba8()
        );
        assert_eq!(saved.width(), 120);
        assert!(saved.height() > 40);
        req["warp"] = json!(1.1);
        assert!(command(&root, &req).is_err());
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn bends_both_ways_and_warps_without_cutting_edges() {
        let mut src = RgbaImage::new(101, 31);
        for x in 0..101 {
            for y in 10..21 {
                src.put_pixel(x, y, Rgba([0, 0, 0, 255]));
            }
        }
        assert_eq!(shape(src.clone(), 0., 0.), src);
        for curve in [-1., 1.] {
            for warp in [-1., 1.] {
                let img = shape(src.clone(), curve, warp);
                let rows = |x| {
                    (0..img.height())
                        .filter(|&y| img.get_pixel(x, y)[3] > 0)
                        .collect::<Vec<_>>()
                };
                let edge = rows(0);
                let mid = rows(50);
                assert_eq!(edge, rows(100));
                assert_eq!(mid.len() > edge.len(), warp > 0.);
                assert_eq!(mid[0] < edge[0], curve > 0.);
                for x in 0..101 {
                    let span = rows(x);
                    assert!(span[0] > 0 && span.last().unwrap() < &(img.height() - 1));
                }
            }
        }
    }
}
