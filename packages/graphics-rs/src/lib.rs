mod blend;
mod body;
mod bridge;
mod color;
mod fit;
mod lettering;
mod library;
mod light;
#[cfg(any(target_os = "android", target_os = "ios"))]
mod nexo_panic;
mod portable;
mod print;
mod psd;
mod render;
mod stencil;
mod timelapse;
mod wrap;
use image::{DynamicImage, ImageDecoder, ImageReader, RgbaImage};
use render::Scene;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn file(root: &Path, name: &str) -> Result<PathBuf> {
    if name.is_empty()
        || !name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'.')
        || name.starts_with('.')
    {
        return Err("Invalid image name".into());
    }
    Ok(root.join(name))
}
fn id() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos()
        .to_string()
}
fn store(root: &Path, img: &RgbaImage) -> Result<String> {
    let name = format!("{}.png", id());
    let path = root.join(&name);
    img.save(&path)?;
    if img.width().max(img.height()) > 1080 {
        image::imageops::resize(
            img,
            fit(img, 1080).0,
            fit(img, 1080).1,
            image::imageops::FilterType::Triangle,
        )
        .save(path.with_extension("preview.png"))?;
    }
    Ok(name)
}
fn fit(img: &RgbaImage, limit: u32) -> (u32, u32) {
    let f = limit as f32 / img.width().max(img.height()) as f32;
    (
        ((img.width() as f32 * f).round() as u32).max(1),
        ((img.height() as f32 * f).round() as u32).max(1),
    )
}
fn import(root: &Path, path: &str) -> Result<Value> {
    decode(
        root,
        ImageReader::open(path)?
            .with_guessed_format()?
            .into_decoder()?,
    )
}
fn decode(root: &Path, mut decoder: impl ImageDecoder) -> Result<Value> {
    let (w, h) = decoder.dimensions();
    if w as u64 * h as u64 > 32_000_000 {
        return Err("Image exceeds 32 megapixels".into());
    }
    let orientation = decoder.orientation()?;
    let mut img = DynamicImage::from_decoder(decoder)?;
    img.apply_orientation(orientation);
    if img.width().max(img.height()) > 4096 {
        img = img.resize(4096, 4096, image::imageops::FilterType::Triangle)
    }
    let img = img.into_rgba8();
    Ok(json!({"file":store(root,&img)?,"width":img.width(),"height":img.height()}))
}

// Exclusive groups preserve the source exactly when all layers are visible.
fn split(img: &RgbaImage) -> Vec<(String, RgbaImage)> {
    let mut layers: Vec<_> = ["Shadows", "Ink", "Color"]
        .into_iter()
        .map(|s| (s.to_string(), RgbaImage::new(img.width(), img.height())))
        .collect();
    for (x, y, p) in img.enumerate_pixels() {
        let [r, g, b, _] = p.0;
        let index = if r.max(g).max(b) - r.min(g).min(b) > 28 {
            2
        } else if r.max(g).max(b) < 98 {
            1
        } else {
            0
        };
        layers[index].1.put_pixel(x, y, *p);
    }
    layers.retain(|(_, img)| img.pixels().any(|p| p[3] > 0));
    layers
}

fn command(root: &Path, request: &str) -> Result<Value> {
    let mut req: Value = serde_json::from_str(request)?;
    if matches!(
        req["op"].as_str(),
        Some(
            "export"
                | "bounds"
                | "snapshot"
                | "split"
                | "cut"
                | "erase"
                | "upscale"
                | "texture"
                | "turntable"
        )
    ) {
        if let Some(layers) = req["scene"]["layers"].as_array_mut() {
            let original_count = layers.len();
            layers.retain(|l| l["reference"] != true);
            if layers.len() != original_count && !layers.iter().any(|l| l["visible"] == true) {
                return Err("Show a non-reference layer first.".into());
            }
        }
    }
    let op = req["op"].as_str().ok_or("Missing operation")?;
    let journal = root.join("studio.json");
    match op {
        "pack" | "unpack" | "inspect" | "discard" => return portable::command(root, &req),
        "lettering" => return lettering::command(root, &req),
        "importPsd" | "exportPsd" => return psd::command(root, &req),
        "timelapse" => return timelapse::export(root, &req),
        "brushPresets" => return render::brush::presets(root, &req),
        "library" => return library::command(root, &req),
        "open" => {
            fs::create_dir_all(root)?;
            let data = if journal.exists() {
                serde_json::from_slice(&fs::read(journal)?)?
            } else {
                Value::Null
            };
            let language = fs::read_to_string(root.join("language"))
                .ok()
                .filter(|v| matches!(v.as_str(), "en" | "es"));
            return Ok(json!({"root":root,"data":data,"language":language}));
        }
        "language" => {
            let value = req["language"]
                .as_str()
                .filter(|v| matches!(*v, "en" | "es"))
                .ok_or("Unsupported language")?;
            fs::write(root.join("language"), value)?;
            return Ok(json!(true));
        }
        "save" => {
            let tmp = root.join("studio.tmp");
            fs::write(&tmp, serde_json::to_vec(&req["data"])?)?;
            fs::rename(tmp, journal)?;
            return Ok(json!(true));
        }
        "import" => return import(root, req["path"].as_str().ok_or("Missing path")?),
        _ => (),
    }
    let mut scene: Scene = serde_json::from_value(req["scene"].clone())?;
    let (w, h) = scene.dimensions(4096)?;
    if op == "upscale" {
        use image::imageops::{resize, unsharpen, FilterType};
        let edge = w.max(h);
        if edge == 4096 {
            return Err("Canvas already at maximum resolution.".into());
        }
        let scale = 2.0_f64.min(4096. / edge as f64);
        let side = |n: u32| (n as f64 * scale).round() as u32;
        let (width, height) = (side(w), side(h));
        let sharp = unsharpen(&scene.render(root, w, h, false)?, 0.8, 6);
        let image = resize(&sharp, width, height, FilterType::Lanczos3);
        return Ok(json!({"file":store(root,&image)?,"width":width,"height":height}));
    }
    if op == "isolate" || op == "elements" {
        req["action"] = req["op"].take();
        req["strokes"] = json!([]);
        return render::brush::command(root, &scene, &req);
    }
    if op == "skinMask" {
        let index = req["index"].as_u64().ok_or("Choose a design layer")?;
        return scene.skin_mask(root, index as usize);
    }
    if op == "brush" {
        return render::brush::command(root, &scene, &req);
    }
    if op == "fitWrap" {
        let index = req["index"].as_u64().ok_or("Choose a design layer")?;
        return scene.fit_wrap(root, index as usize);
    }
    if op == "layout" {
        return Ok(serde_json::to_value(print::plan(&req["print"], w, h)?)?);
    }
    if op == "export" && req.get("print").is_some() {
        return print::export(root, &req, w, h);
    }
    let turntable = op == "turntable";
    let mut img = if turntable || op == "export" && req["bodyPreview"] == true {
        let (width, height) = scene.dimensions(1080)?;
        let ink = scene.transparent(root, width, height, true)?;
        if !ink.pixels().any(|pixel| pixel[3] != 0) {
            return Err("No visible ink".into());
        }
        if turntable {
            return body::texture(root, &ink);
        }
        ink
    } else if op == "export" && req["transparent"] == true {
        scene.transparent(root, w, h, req["inkOnly"] == true)?
    } else {
        scene.render(root, w, h, false)?
    };
    match op {
        "export" => {
            let path = root.join(format!("Inkform-{}.png", id()));
            img.save(&path)?;
            Ok(json!({"path":path}))
        }
        "bounds" => print::bounds(&img),
        "snapshot" => Ok(json!({"file":store(root,&img)?,"width":w,"height":h})),
        "split" => {
            let mut output = vec![];
            for (name, part) in split(&img) {
                output.push(json!({"name":name,"file":store(root,&part)?}))
            }
            Ok(json!(output))
        }
        "cut" | "erase" => {
            let selection = render::brush::selection(&scene, &req["strokes"])?;
            if !selection.contains(&255) {
                return Err("Paint the area to edit".into());
            }
            let mut part = RgbaImage::new(w, h);
            for ((dst, src), alpha) in part.pixels_mut().zip(img.pixels_mut()).zip(selection) {
                if alpha > 0 {
                    *dst = *src;
                    src[3] = 0;
                }
            }
            let mut output = vec![json!({"name":"Base","file":store(root,&img)?})];
            if op == "cut" {
                output.push(json!({"name":"Cutout","file":store(root,&part)?}))
            }
            Ok(json!(output))
        }
        _ => Err("Unknown operation".into()),
    }
}

fn preview(root: &Path, json: &str, pixels: &mut [u8]) -> Result<()> {
    let request: Value = serde_json::from_str(json)?;
    if request.get("body").is_some() {
        return body::draw(root, serde_json::from_value(request)?, pixels);
    }
    #[derive(Deserialize)]
    struct Frame {
        scene: Scene,
        w: u32,
        h: u32,
        draft: bool,
    }
    let Frame { scene, w, h, draft } = serde_json::from_value(request)?;
    scene.dimensions(4096)?;
    if w == 0 || h == 0 || w.max(h) > 2048 || pixels.len() != (w * h * 4) as usize {
        return Err("Invalid preview size".into());
    }
    let result = scene.render(root, w, h, draft)?;
    pixels.copy_from_slice(result.as_raw());
    Ok(())
}

#[cfg(test)]
mod tests;
