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

const WORK_FACTOR: u8 = 16;

fn passphrase(req: &Value) -> Result<Option<&str>> {
    match req.get("passphrase") {
        None => Ok(None),
        Some(Value::String(key)) if key.trim().chars().count() >= 12 && key.len() <= 1024 => {
            Ok(Some(key))
        }
        _ => Err("Use a passphrase of at least 12 characters.".into()),
    }
}

fn save(root: &Path, data: &Value, key: Option<&str>) -> Result<Value> {
    let files = assets(data)?;
    let manifest = serde_json::to_vec(data)?;
    if manifest.len() > MANIFEST {
        return Err("History too large".into());
    }
    let name = format!("Inkform-{}.inkform", id());
    let path = root.join(&name);
    let mut out = fs::File::create_new(&path)?;
    let write = |out: &mut dyn Write| -> Result<()> {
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
            if io::copy(&mut input, out)? != len {
                return Err("Project image changed".into());
            }
        }
        Ok(())
    };
    let result = (|| -> Result<()> {
        if let Some(key) = key {
            let mut recipient = age::scrypt::Recipient::new(key.to_owned().into());
            recipient.set_work_factor(WORK_FACTOR);
            let encryptor = age::Encryptor::with_recipients(std::iter::once(&recipient as _))?;
            let mut stream = encryptor.wrap_output(&mut out)?;
            write(&mut stream)?;
            stream.finish()?;
            if out.metadata()?.len() > LIMIT {
                return Err("Project exceeds 256 MiB".into());
            }
        } else {
            write(&mut out)?;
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

fn open(path: &Path, req: &Value) -> Result<Box<dyn Read>> {
    let file = fs::File::open(path)?;
    if file.metadata()?.len() > LIMIT {
        return Err("Project exceeds 256 MiB".into());
    }
    let Some(key) = passphrase(req)? else {
        return Ok(Box::new(file));
    };
    let mut identity = age::scrypt::Identity::new(key.to_owned().into());
    identity.set_max_work_factor(WORK_FACTOR);
    let stream = age::Decryptor::new_buffered(io::BufReader::new(file))
        .and_then(|d| d.decrypt(std::iter::once(&identity as _)))
        .map_err(|_| "Incorrect passphrase or invalid encrypted backup.")?;
    Ok(Box::new(stream))
}

fn read(input: &mut impl Read) -> Result<Value> {
    let mut magic = [0; 8];
    input.read_exact(&mut magic)?;
    if &magic == b"age-encr" {
        return Err("Enter the backup passphrase in Sync folder.".into());
    }
    if &magic != MAGIC {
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
fn restore(root: &Path, mut data: Value, input: &mut impl Read) -> Result<Value> {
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
        Some("pack") => save(root, &req["data"], passphrase(req)?),
        Some("inspect") => read(&mut open(&path, req)?),
        Some("unpack") => {
            let mut input = open(&path, req)?;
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
    fn interrupted_transfers_preserve_the_open_project_and_remove_partial_imports() -> Result<()> {
        let root = std::env::temp_dir().join(id());
        let receiving = root.join("receiving");
        fs::create_dir_all(&receiving)?;
        let source = store(&root, &RgbaImage::from_pixel(1200, 3, Rgba([0, 0, 0, 100])))?;
        let mask = store(&root, &RgbaImage::from_pixel(1200, 3, Rgba([128; 4])))?;
        let layer = json!({
            "file":source,"mask":mask,"x":0,"y":0,"scale":1,"rotation":0,
            "opacity":1,"visible":false,"lettering":{"text":"Aurora","font":"Serif"}
        });
        let scene = json!({
            "width":1200,"height":3,"angle":[0,0],"style":"original",
            "contrast":0,"lights":[],"layers":[layer]
        });
        let project = json!({"index":0,"version":5,"entries":[{"scene":scene}]});
        let archive = save(&root, &project, None)?;
        let bytes = fs::read(root.join(archive["name"].as_str().unwrap()))?;
        let journal = receiving.join("studio.json");
        fs::write(&journal, b"original")?;
        let incoming = receiving.join("incoming.inkform");
        let req = json!({"op":"unpack","manifest":project});
        let header = 12 + serde_json::to_vec(&project)?.len();
        let second = header + 4 + fs::metadata(root.join(source))?.len() as usize;
        for cut in [
            0,
            7,
            10,
            header - 1,
            header,
            second - 4,
            second,
            second + 3,
            bytes.len() - 16,
        ] {
            fs::write(&incoming, &bytes[..cut])?;
            assert!(command(&receiving, &req).is_err(), "accepted {cut} bytes");
            assert_eq!(fs::read(&journal)?, b"original");
            assert_eq!(fs::read_dir(&receiving)?.count(), 2);
        }
        fs::write(&incoming, &bytes)?;
        let recovered = command(&receiving, &req)?;
        let restored = &recovered["entries"][0]["scene"]["layers"][0];
        assert_eq!(restored["lettering"], layer["lettering"]);
        assert_eq!(restored["visible"], false);
        assert_eq!(fs::read(&journal)?, b"original");
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn encrypted_backup_preserves_history_and_rejects_damaged_data() -> Result<()> {
        let root = std::env::temp_dir().join(id());
        fs::create_dir_all(&root)?;
        let ink = store(&root, &RgbaImage::from_pixel(4, 3, Rgba([55; 4])))?;
        let scene = json!({"width":4,"height":3,"angle":[0,0],"style":"original","contrast":0,"lights":[],"layers":[{"file":ink,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}]});
        let data = json!({"index":0,"version":5,"entries":[{"scene":scene},{"scene":scene}]});
        let key = "a long unique passphrase";
        for bad in [json!(""), json!(false), json!(null)] {
            assert!(command(&root, &json!({"op":"pack","data":data,"passphrase":bad})).is_err());
        }
        let packed = command(&root, &json!({"op":"pack","data":data,"passphrase":key}))?;
        let path = root.join("incoming.inkform");
        fs::rename(root.join(packed["name"].as_str().unwrap()), &path)?;
        let mut bytes = fs::read(&path)?;
        assert!(bytes.starts_with(b"age-encryption.org/v1"));
        assert!(!bytes.windows(8).any(|w| w == MAGIC));
        assert!(command(&root, &json!({"op":"inspect"})).is_err());
        assert!(command(
            &root,
            &json!({"op":"inspect","passphrase":"the wrong passphrase"})
        )
        .is_err());
        let manifest = command(&root, &json!({"op":"inspect","passphrase":key}))?;
        assert_eq!(data, manifest);
        let req = json!({"op":"unpack","manifest":manifest,"passphrase":key});
        let restored = command(&root, &req)?;
        assert_eq!(restored["entries"].as_array().unwrap().len(), 2);
        let count = fs::read_dir(&root)?.count();
        *bytes.last_mut().unwrap() ^= 1;
        fs::write(&path, bytes)?;
        assert!(command(&root, &req).is_err());
        assert_eq!(fs::read_dir(&root)?.count(), count);
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn history_with_masks_round_trips_to_a_different_device() -> Result<()> {
        let a = std::env::temp_dir().join(id());
        let b = a.join("other");
        fs::create_dir_all(&b)?;
        let ink = store(&a, &RgbaImage::from_pixel(4, 3, Rgba([0, 12, 20, 70])))?;
        let mask = store(&a, &RgbaImage::from_pixel(4, 3, Rgba([97; 4])))?;
        let scene = json!({"width":4,"height":3,"angle":[0,0],"style":"original","contrast":0,"lights":[],"layers":[{"file":ink,"mask":mask,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}]});
        let project = json!({"index":0,"version":5,"entries":[{"scene":scene},{"scene":scene}]});
        let name = save(&a, &project, None)?;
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
