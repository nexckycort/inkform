mod ai;
mod bridge;
mod color;
mod fit;
mod library;
mod portable;
mod print;
mod render;
mod stencil;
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
    let req: Value = serde_json::from_str(request)?;
    let op = req["op"].as_str().ok_or("Missing operation")?;
    let journal = root.join("studio.json");
    match op {
        "pack" | "unpack" | "inspect" | "discard" => return portable::command(root, &req),
        "library" => return library::command(root, &req),
        "aiPrepare" | "aiResult" | "aiDiscard" | "aiUpscale" => return ai::command(root, &req),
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
        "variant" => {
            use base64::{engine::general_purpose::STANDARD, Engine};
            let content = req["image"].as_str().ok_or("Missing generated image")?;
            if content.len() > 24 * 1024 * 1024 {
                return Err("Result too large".into());
            }
            let bytes = STANDARD.decode(content)?;
            let decoder = ImageReader::new(std::io::Cursor::new(bytes))
                .with_guessed_format()?
                .into_decoder()?;
            return decode(root, decoder);
        }
        "import" => return import(root, req["path"].as_str().ok_or("Missing path")?),
        _ => (),
    }
    let scene: Scene = serde_json::from_value(req["scene"].clone())?;
    let (w, h) = scene.dimensions(4096)?;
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
    let mut img = if op == "export" && req["transparent"] == true {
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
    #[derive(Deserialize)]
    struct Frame {
        scene: Scene,
        w: u32,
        h: u32,
        draft: bool,
    }
    let Frame { scene, w, h, draft } = serde_json::from_str(json)?;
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
