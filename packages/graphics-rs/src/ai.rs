use super::{file, id, store, Result, Scene};
use base64::{engine::general_purpose::STANDARD, Engine};
use image::{imageops, DynamicImage, ImageDecoder, ImageReader, Rgba, RgbaImage};
use serde_json::{json, Value};
use std::{fs, io::Cursor, path::Path};

const LIMIT: u32 = 4096;

fn decode(mut decoder: impl ImageDecoder, limit: u32) -> Result<RgbaImage> {
    let (w, h) = decoder.dimensions();
    if w.min(h) == 0 || u64::from(w) * u64::from(h) > 32_000_000 {
        return Err("Invalid image size or more than 32 megapixels.".into());
    }
    let orientation = decoder.orientation()?;
    let mut img = DynamicImage::from_decoder(decoder)?;
    img.apply_orientation(orientation);
    if w.max(h) > limit {
        img = img.resize(limit, limit, imageops::FilterType::Triangle);
    }
    Ok(img.into_rgba8())
}

fn canvas(root: &Path, req: &Value, limit: u32) -> Result<RgbaImage> {
    let scene: Scene = serde_json::from_value(req["scene"].clone())?;
    let (w, h) = scene.dimensions(limit)?;
    scene.render(root, w, h, false)
}

fn padded(img: RgbaImage) -> (RgbaImage, RgbaImage) {
    let (w, h) = img.dimensions();
    let (x, y) = ((w / 4).max(1), (h / 4).max(1));
    let mut frame = RgbaImage::new(w + 2 * x, h + 2 * y);
    imageops::replace(&mut frame, &img, i64::from(x), i64::from(y));
    let protect = RgbaImage::from_fn(frame.width(), frame.height(), |u, v| {
        let keep = (x..x + w).contains(&u) && (y..y + h).contains(&v);
        Rgba([0, 0, 0, if keep { 255 } else { 0 }])
    });
    (frame, protect)
}

fn prepare(root: &Path, req: &Value) -> Result<Value> {
    let (image, protect) = match req["mode"].as_str() {
        Some("reference") => {
            let path = req["path"].as_str().ok_or("Missing reference")?;
            let reader = ImageReader::open(path)?.with_guessed_format()?;
            (decode(reader.into_decoder()?, 1280)?, None)
        }
        Some("expand") => {
            let (frame, protect) = padded(canvas(root, req, LIMIT * 2 / 3)?);
            (frame, Some(protect))
        }
        Some("region" | "repair") => {
            let scene: Scene = serde_json::from_value(req["scene"].clone())?;
            let (w, h) = scene.dimensions(LIMIT)?;
            let selection = crate::render::brush::selection(&scene, &req["strokes"])?;
            if !selection.iter().any(|&value| value >= 128) {
                return Err("Paint an area in Brush before generating.".into());
            }
            let mut protect = RgbaImage::new(w, h);
            for (pixel, selected) in protect.pixels_mut().zip(selection) {
                pixel[3] = if selected >= 128 { 0 } else { 255 };
            }
            (scene.render(root, w, h, false)?, Some(protect))
        }
        Some("enhance") => (canvas(root, req, LIMIT)?, None),
        Some("edit" | "blend" | "redesign" | "cover" | "style" | "lettering") => {
            (canvas(root, req, 2048)?, None)
        }
        _ => return Err("Unknown image edit".into()),
    };
    let name = format!("ai-{}.png", id());
    let path = root.join(&name);
    let write = || -> Result<Value> {
        image.save(&path)?;
        if let Some(protect) = protect {
            let mask_name = format!("mask-{name}");
            protect.save(root.join(&mask_name))?;
            return Ok(json!({"image":name,"mask":mask_name}));
        }
        Ok(json!({"image":name}))
    };
    write().inspect_err(|_| {
        let _ = fs::remove_file(&path);
        let _ = fs::remove_file(root.join(format!("mask-{name}")));
    })
}

fn source_name(req: &Value) -> Result<&str> {
    req["source"]["image"]
        .as_str()
        .filter(|s| {
            s.strip_prefix("ai-")
                .and_then(|t| t.strip_suffix(".png"))
                .is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()))
        })
        .ok_or_else(|| "Missing temporary input".into())
}

fn save(root: &Path, img: RgbaImage) -> Result<Value> {
    Ok(json!({"file":store(root,&img)?,"width":img.width(),"height":img.height()}))
}

fn resized(img: RgbaImage, (w, h): (u32, u32)) -> RgbaImage {
    if img.dimensions() == (w, h) {
        img
    } else {
        imageops::resize(&img, w, h, imageops::FilterType::Lanczos3)
    }
}

fn enlarged((w, h): (u32, u32)) -> (u32, u32) {
    let edge = w.max(h);
    let scale = 2.0_f64.min(LIMIT as f64 / edge as f64);
    let side = |n| ((n as f64 * scale).round() as u32).max(1);
    (side(w), side(h))
}

fn result(root: &Path, req: &Value) -> Result<Value> {
    let data = req["image"].as_str().ok_or("Missing generated image")?;
    if data.len() > 24 * 1024 * 1024 {
        return Err("Result too large".into());
    }
    let decoder = ImageReader::new(Cursor::new(STANDARD.decode(data)?))
        .with_guessed_format()?
        .into_decoder()?;
    let mut img = decode(decoder, LIMIT)?;
    match req["mode"].as_str() {
        Some("region" | "repair" | "expand") => {
            let name = source_name(req)?;
            let path = file(root, name)?;
            img = resized(img, image::image_dimensions(&path)?);
            let source = image::open(path)?.into_rgba8();
            let protect = image::open(root.join(format!("mask-{name}")))?.into_rgba8();
            if protect.dimensions() != source.dimensions() {
                return Err("Mask does not match the source".into());
            }
            // Providers may redraw outside a mask. Enforce the boundary locally.
            for ((out, original), mask) in
                img.pixels_mut().zip(source.pixels()).zip(protect.pixels())
            {
                if mask[3] != 0 {
                    *out = *original;
                }
            }
        }
        Some("enhance") => {
            let size = enlarged(image::image_dimensions(file(root, source_name(req)?)?)?);
            img = resized(img, size);
        }
        _ => {}
    }
    save(root, img)
}

pub(super) fn command(root: &Path, req: &Value) -> Result<Value> {
    match req["op"].as_str() {
        Some("aiPrepare") => prepare(root, req),
        Some("aiResult") => result(root, req),
        Some("aiDiscard") => {
            let name = source_name(req)?;
            for filename in [name.to_owned(), format!("mask-{name}")] {
                if let Err(err) = fs::remove_file(file(root, &filename)?) {
                    if err.kind() != std::io::ErrorKind::NotFound {
                        return Err(err.into());
                    }
                }
            }
            Ok(json!(true))
        }
        Some("aiUpscale") => {
            let img = canvas(root, req, LIMIT)?;
            let size = enlarged(img.dimensions());
            if size == img.dimensions() {
                return Err("Canvas already at maximum resolution.".into());
            }
            let sharp = imageops::unsharpen(&img, 0.8, 6);
            drop(img);
            save(root, resized(sharp, size))
        }
        _ => Err("Unknown image command".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ORIGINAL: Rgba<u8> = Rgba([21, 65, 98, 255]);
    const REDRAWN: Rgba<u8> = Rgba([130, 12, 45, 255]);

    fn setup() -> Result<(std::path::PathBuf, Value, String)> {
        let root = std::env::temp_dir().join(id());
        fs::create_dir_all(&root)?;
        let img = RgbaImage::from_pixel(32, 24, ORIGINAL);
        let name = store(&root, &img)?;
        let scene = json!({"width":32,"height":24,"angle":[0,0],"style":"original","contrast":0,"lights":[],
            "layers":[{"file":name,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}]});
        let mut bytes = Cursor::new(Vec::new());
        RgbaImage::from_pixel(12, 9, REDRAWN).write_to(&mut bytes, image::ImageFormat::Png)?;
        Ok((root, scene, STANDARD.encode(bytes.into_inner())))
    }

    fn call(root: &Path, req: Value) -> Result<Value> {
        crate::command(root, &req.to_string())
    }

    fn read(root: &Path, name: &Value) -> Result<RgbaImage> {
        Ok(image::open(root.join(name.as_str().unwrap()))?.into_rgba8())
    }

    #[test]
    fn brush_protects_restored_and_unselected_pixels_against_full_redraw() -> Result<()> {
        let (root, scene, image) = setup()?;
        let mut req = json!({"op":"aiPrepare","mode":"region","scene":scene,"strokes":[]});
        assert!(call(&root, req.clone()).is_err());
        let paint = json!({"size":0.5,"points":[[0.5,0.5]],"restore":false});
        req["strokes"] = json!([paint,{"restore":true,"size":0.5,"points":[[0.5,0.5]]}]);
        assert!(call(&root, req.clone()).is_err());
        req["strokes"][1]["size"] = json!(0.125);
        let source = call(&root, req)?;
        let mask = read(&root, &source["mask"])?;
        assert_eq!(mask.get_pixel(16, 12)[3], 255);
        assert_eq!(mask.get_pixel(20, 12)[3], 0);
        let result = call(
            &root,
            json!({"op":"aiResult","mode":"region","source":source,"image":image}),
        )?;
        let img = read(&root, &result["file"])?;
        assert_eq!(img.dimensions(), (32, 24));
        for (pixel, m) in img.pixels().zip(mask.pixels()) {
            assert_eq!(*pixel, if m[3] == 0 { REDRAWN } else { ORIGINAL });
        }
        call(&root, json!({"op":"aiDiscard","source":source}))?;
        assert!(read(&root, &source["image"]).is_err());
        assert!(read(&root, &source["mask"]).is_err());
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn stylus_pressure_limits_the_editable_area() -> Result<()> {
        let (root, scene, _) = setup()?;
        let source = call(
            &root,
            json!({"op":"aiPrepare","mode":"repair","scene":scene,
            "strokes":[{"size":0.5,"points":[[0.5,0.5]],"pressures":[0.25],"restore":false}]}),
        )?;
        let mask = read(&root, &source["mask"])?;
        assert_eq!(mask.get_pixel(16, 12)[3], 0);
        assert_eq!(mask.get_pixel(20, 12)[3], 255);
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn expansion_changes_only_the_new_border() -> Result<()> {
        let (root, scene, image) = setup()?;
        let source = call(
            &root,
            json!({"op":"aiPrepare","mode":"expand","scene":scene}),
        )?;
        let input = read(&root, &source["image"])?;
        assert_eq!(input.dimensions(), (48, 36));
        assert_eq!(input.get_pixel(0, 0)[3], 0);
        let result = call(
            &root,
            json!({"op":"aiResult","mode":"expand","source":source,"image":image}),
        )?;
        let img = read(&root, &result["file"])?;
        assert_eq!(img.dimensions(), (48, 36));
        for (x, y, p) in img.enumerate_pixels() {
            let inside = (8..40).contains(&x) && (6..30).contains(&y);
            assert_eq!(*p, if inside { ORIGINAL } else { REDRAWN });
        }
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn enhancement_and_offline_upscaling_use_real_output_dimensions() -> Result<()> {
        let (root, scene, image) = setup()?;
        let source = call(
            &root,
            json!({"op":"aiPrepare","mode":"enhance","scene":scene}),
        )?;
        let ai = call(
            &root,
            json!({"op":"aiResult","mode":"enhance","source":source,"image":image}),
        )?;
        let local = call(&root, json!({"op":"aiUpscale","scene":scene}))?;
        for (result, expected) in [(ai, REDRAWN), (local, ORIGINAL)] {
            assert_eq!(result["width"], 64);
            assert_eq!(result["height"], 48);
            let img = read(&root, &result["file"])?;
            assert_eq!(img.dimensions(), (64, 48));
            assert_eq!(*img.get_pixel(0, 0), expected);
        }
        assert_eq!(enlarged((3000, 1500)), (4096, 2048));
        assert_eq!(enlarged((2048, 4096)), (2048, 4096));
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn reference_needs_no_project_and_cleanup_cannot_remove_project_files() -> Result<()> {
        let (root, scene, image) = setup()?;
        let original = &scene["layers"][0]["file"];
        let path = root.join(original.as_str().unwrap());
        let source = call(
            &root,
            json!({"op":"aiPrepare","mode":"reference","path":path}),
        )?;
        assert_eq!(read(&root, &source["image"])?, read(&root, original)?);
        for name in [original.as_str().unwrap(), "../ai-2.png", "studio.json"] {
            assert!(call(&root, json!({"op":"aiDiscard","source":{"image":name}})).is_err());
        }
        assert!(path.exists());
        assert!(call(
            &root,
            json!({"op":"aiResult","mode":"repair","image":image,"source":source})
        )
        .is_err());
        assert!(call(
            &root,
            json!({"op":"aiResult","mode":"reference","image":"~"})
        )
        .is_err());
        let result = call(
            &root,
            json!({"op":"aiResult","mode":"reference","image":image}),
        )?;
        assert_eq!(read(&root, &result["file"])?.dimensions(), (12, 9));
        fs::remove_dir_all(root)?;
        Ok(())
    }
}
