use super::{file, id, store, Result, Scene};
use image::{ImageFormat, ImageReader};
use serde_json::{json, Value};
use std::{
    collections::{BTreeSet, HashMap},
    fs,
    io::{self, Read, Write},
    path::Path,
};

const MAGIC: &[u8; 8] = b"INKFORM1";
const LIMIT: u64 = 256 * 1024 * 1024;
const MANIFEST: usize = 4 * 1024 * 1024;
fn assets(data: &Value) -> Result<BTreeSet<String>> {
    let entries = data["entries"].as_array().ok_or("Missing history")?;
    if !(1..=60).contains(&entries.len())
        || !data["index"]
            .as_u64()
            .is_some_and(|v| v < entries.len() as u64)
    {
        return Err("Invalid project history".into());
    }
    let mut files = BTreeSet::new();
    for entry in entries {
        let scene: Scene = serde_json::from_value(entry["scene"].clone())?;
        scene.dimensions(4096)?;
        if scene.layers.is_empty() {
            return Err("Missing layers".into());
        }
        for layer in scene.layers {
            for name in std::iter::once(layer.file).chain(layer.mask) {
                let stem = name.strip_suffix(".png").ok_or("Invalid asset")?;
                if stem != "aurora"
                    && (stem.is_empty()
                        || stem.len() > 32
                        || !stem.bytes().all(|b| b.is_ascii_digit()))
                {
                    return Err("Invalid asset".into());
                }
                files.insert(name);
            }
        }
    }
    Ok(files)
}

fn save(root: &Path, data: &Value) -> Result<Value> {
    let files = assets(data)?;
    let manifest = serde_json::to_vec(data)?;
    if manifest.len() > MANIFEST {
        return Err("History too large".into());
    }
    let name = format!("Inkform-{}.inkform", id());
    let path = root.join(&name);
    let mut out = fs::File::create_new(&path)?;
    let result = (|| -> Result<()> {
        out.write_all(MAGIC)?;
        out.write_all(&(manifest.len() as u32).to_le_bytes())?;
        out.write_all(&manifest)?;
        let mut total = 12 + manifest.len() as u64;
        let mut pixels = 0u64;
        for src in files {
            let path = file(root, &src)?;
            let (width, height) = image::image_dimensions(&path)?;
            pixels += u64::from(width) * u64::from(height);
            if pixels > 256_000_000 || width.max(height) > 4096 {
                return Err("Project images too large".into());
            }
            let mut input = fs::File::open(path)?;
            let len = input.metadata()?.len();
            total += len + 4;
            if total > LIMIT {
                return Err("Project exceeds 256 MiB".into());
            }
            out.write_all(&(len as u32).to_le_bytes())?;
            if io::copy(&mut input, &mut out)? != len {
                return Err("Project image changed".into());
            }
        }
        out.sync_all()?;
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(path);
        return Err(e);
    }
    Ok(json!({"name":name}))
}

fn length(input: &mut impl Read) -> Result<usize> {
    let mut bytes = [0; 4];
    input.read_exact(&mut bytes)?;
    Ok(u32::from_le_bytes(bytes) as usize)
}

fn read(input: &mut fs::File) -> Result<Value> {
    let mut magic = [0; 8];
    input.read_exact(&mut magic)?;
    if &magic != MAGIC || input.metadata()?.len() > LIMIT {
        return Err("Invalid Inkform file".into());
    }
    let size = length(input)?;
    if size > MANIFEST {
        return Err("History too large".into());
    }
    let mut bytes = vec![0; size];
    input.read_exact(&mut bytes)?;
    Ok(serde_json::from_slice(&bytes)?)
}

// File names on the wire only identify references. Decoded assets always receive fresh local IDs.
fn restore(root: &Path, mut data: Value, input: &mut fs::File) -> Result<Value> {
    let mut mapping = HashMap::new();
    let mut pixels = 0u64;
    let result = (|| -> Result<Value> {
        for name in assets(&data)? {
            let size = length(input)?;
            if size == 0 || size > 80 * 1024 * 1024 {
                return Err("Invalid project image length".into());
            }
            let mut bytes = vec![0; size];
            input.read_exact(&mut bytes)?;
            let decoder = ImageReader::with_format(io::Cursor::new(&bytes), ImageFormat::Png);
            let (w, h) = decoder.into_dimensions()?;
            pixels += u64::from(w) * u64::from(h);
            if w.min(h) == 0 || w.max(h) > 4096 || pixels > 256_000_000 {
                return Err("Project images too large".into());
            }
            let img = image::load_from_memory_with_format(&bytes, ImageFormat::Png)?.into_rgba8();
            mapping.insert(name, store(root, &img)?);
        }
        if input.read(&mut [0])? != 0 {
            return Err("Unexpected project data".into());
        }
        for entry in data["entries"].as_array_mut().unwrap() {
            for layer in entry["scene"]["layers"].as_array_mut().unwrap() {
                for field in ["file", "mask"] {
                    if let Some(old) = layer[field].as_str() {
                        layer[field] = json!(mapping.get(old).ok_or("Missing image")?);
                    }
                }
            }
        }
        Ok(data)
    })();
    if result.is_err() {
        for img in mapping.values() {
            let path = root.join(img);
            let _ = fs::remove_file(path.with_extension("preview.png"));
            let _ = fs::remove_file(path);
        }
    }
    result
}

pub fn command(root: &Path, req: &Value) -> Result<Value> {
    let path = root.join("incoming.inkform");
    match req["op"].as_str() {
        Some("pack") => save(root, &req["data"]),
        Some("inspect") => read(&mut fs::File::open(path)?),
        Some("unpack") => {
            let mut input = fs::File::open(&path)?;
            let manifest = read(&mut input)?;
            if manifest != req["manifest"] {
                return Err("Project changed. Open the file again.".into());
            }
            restore(root, manifest, &mut input)
        }
        Some("discard") => {
            if path.try_exists()? {
                fs::remove_file(path)?;
            }
            Ok(json!(true))
        }
        _ => Err("Unknown file action".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};
    #[test]
    fn history_with_masks_round_trips_to_a_different_device() -> Result<()> {
        let a = std::env::temp_dir().join(id());
        let b = a.join("other");
        fs::create_dir_all(&b)?;
        let ink = store(&a, &RgbaImage::from_pixel(4, 3, Rgba([0, 12, 20, 70])))?;
        let mask = store(&a, &RgbaImage::from_pixel(4, 3, Rgba([97; 4])))?;
        let scene = json!({"width":4,"height":3,"angle":[0,0],"style":"original","contrast":0,"lights":[],"layers":[{"file":ink,"mask":mask,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}]});
        let project = json!({"index":0,"version":5,"entries":[{"scene":scene},{"scene":scene}]});
        let name = save(&a, &project)?;
        let path = b.join("incoming.inkform");
        fs::rename(a.join(name["name"].as_str().unwrap()), &path)?;
        let manifest = command(&b, &json!({"op":"inspect"}))?;
        assert_eq!(manifest, project);
        let req = json!({"op":"unpack","manifest":manifest});
        let copy = command(&b, &req)?;
        let first = &copy["entries"][0]["scene"]["layers"][0];
        assert_ne!(first["file"], ink);
        assert_eq!(first, &copy["entries"][1]["scene"]["layers"][0]);
        for (key, src) in [("file", ink), ("mask", mask)] {
            assert_eq!(
                fs::read(a.join(src))?,
                fs::read(b.join(first[key].as_str().unwrap()))?
            );
        }
        let count = fs::read_dir(&b)?.count();
        fs::OpenOptions::new()
            .append(true)
            .open(path)?
            .write_all(b"bad")?;
        assert!(command(&b, &req).is_err());
        assert_eq!(count, fs::read_dir(&b)?.count());
        fs::remove_dir_all(a)?;
        Ok(())
    }
}
