use super::{file, id, Result, Scene};
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    fs,
    io::Write,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn valid_id(s: &str) -> bool {
    (1..=32).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_digit())
}

fn identifier(value: &Value) -> Result<&str> {
    value
        .as_str()
        .filter(|s| valid_id(s))
        .ok_or_else(|| "Invalid version ID".into())
}

fn text<'a>(value: &'a Value, key: &str) -> Result<&'a str> {
    let limit = if key == "notes" { 2000 } else { 120 };
    let s = value[key].as_str().ok_or("Invalid project details")?;
    if s.encode_utf16().count() > limit || (matches!(key, "name" | "signer") && s.trim().is_empty())
    {
        return Err("Invalid project details".into());
    }
    Ok(s)
}

fn details(value: &Value) -> Result<Value> {
    let mut fields = json!({});
    for key in [
        "name",
        "client",
        "contact",
        "placement",
        "notes",
        "flash",
        "appointment",
        "currency",
        "budget",
        "quote",
        "deposit",
    ] {
        let s = text(value, key)?;
        if key == "currency" && (s.len() != 3 || !s.bytes().all(|c| c.is_ascii_uppercase())) {
            return Err("Invalid currency".into());
        }
        fields[key] = json!(s);
    }
    for key in ["category", "tags"] {
        if value.get(key).is_some() {
            fields[key] = json!(text(value, key)?);
        }
    }
    Ok(fields)
}

fn read(dir: &Path, name: &str) -> Result<Value> {
    let path = dir.join(name);
    if !path.symlink_metadata()?.is_dir() {
        return Err("Invalid version folder".into());
    }
    let item: Value = serde_json::from_slice(&fs::read(path.join("record.json"))?)?;
    if item["format"] != 1
        || identifier(&item["id"])? != name
        || !matches!(item["revision"].as_u64(), Some(1..=4294967295))
        || !matches!(item["created"].as_u64(), Some(0..=8640000000000000))
    {
        return Err("Unsupported library record".into());
    }
    identifier(&item["series"])?;
    details(&item["details"])?;
    let approval = item.get("approval").ok_or("Missing approval state")?;
    if !approval.is_null() {
        text(approval, "signer")?;
        if !matches!(approval["at"].as_u64(), Some(0..=8640000000000000)) {
            return Err("Invalid approval date".into());
        }
    }
    Ok(item)
}

fn catalog(dir: &Path) -> Result<(Vec<Value>, usize)> {
    let mut items = vec![];
    let mut skipped = 0;
    for entry in fs::read_dir(dir)? {
        let name = entry?.file_name();
        if let Some(key) = name.to_str().filter(|s| valid_id(s)) {
            match read(dir, key) {
                Ok(item) => items.push(item),
                Err(_) => skipped += 1,
            }
        }
    }
    items.sort_unstable_by_key(|v| {
        std::cmp::Reverse((v["created"].as_u64(), v["revision"].as_u64()))
    });
    Ok((items, skipped))
}

fn validate(root: &Path, data: &Value) -> Result<Scene> {
    if !matches!(data["version"].as_u64(), Some(1..=5)) {
        return Err("Update Inkform to open this project.".into());
    }
    let entries = data["entries"]
        .as_array()
        .filter(|e| (1..=60).contains(&e.len()))
        .ok_or("Invalid project history")?;
    let index = data["index"].as_u64().ok_or("Invalid history index")?;
    let mut current = None;
    let mut seen = HashSet::new();
    for (i, entry) in entries.iter().enumerate() {
        let scene: Scene = serde_json::from_value(entry["scene"].clone())?;
        scene.dimensions(4096)?;
        if scene.layers.is_empty() {
            return Err("Missing project layers".into());
        }
        for source in scene.layers.iter().flat_map(|layer| {
            std::iter::once(&layer.file)
                .chain(layer.mask.iter())
                .chain(layer.skin.iter())
        }) {
            if seen.insert(source.clone()) {
                let stem = source
                    .strip_suffix(".png")
                    .ok_or("Invalid project source")?;
                if (stem != "aurora" && !valid_id(stem)) || !file(root, source)?.is_file() {
                    return Err("A source image is missing from this project.".into());
                }
            }
        }
        if i as u64 == index {
            current = Some(scene)
        }
    }
    current.ok_or_else(|| "Invalid history index".into())
}

fn write(path: &Path, data: &[u8]) -> Result<()> {
    let mut out = fs::File::create_new(path)?;
    out.write_all(data)?;
    out.sync_all()?;
    Ok(())
}

fn save(root: &Path, dir: &Path, req: &Value) -> Result<Value> {
    let data = &req["data"];
    let scene = validate(root, data)?;
    let fields = details(&req["details"])?;
    let bytes = serde_json::to_vec(data)?;
    let key = id();
    let mut series = key.clone();
    let mut revision = 1;
    if let Some(parent) = req.get("parent") {
        let previous = read(dir, identifier(parent)?)?;
        series = identifier(&previous["series"])?.to_owned();
        let (items, _) = catalog(dir)?;
        revision = items
            .iter()
            .filter(|v| v["series"] == series)
            .filter_map(|v| v["revision"].as_u64())
            .max()
            .unwrap_or(0)
            + 1;
        if revision > u32::MAX as u64 {
            return Err("Version limit reached".into());
        }
    } else if req["recover"] == true {
        for item in catalog(dir)?.0 {
            let path = dir.join(identifier(&item["id"])?).join("studio.json");
            if fs::metadata(&path).is_ok_and(|m| m.len() == bytes.len() as u64)
                && fs::read(path).is_ok_and(|other| other == bytes)
            {
                return Ok(item);
            }
        }
    }
    let item = json!({"format":1,"id":key,"series":series,"revision":revision,"created":now(),"details":fields,"approval":null});
    let tmp = dir.join(format!(".save-{key}"));
    let path = dir.join(&key);
    if path.try_exists()? {
        return Err("Please save again.".into());
    }
    fs::create_dir(&tmp)?;
    let result = (|| -> Result<()> {
        let (w, h) = scene.dimensions(640)?;
        let preview = tmp.join("preview.png");
        scene.render(root, w, h, false)?.save(&preview)?;
        fs::File::open(preview)?.sync_all()?;
        write(&tmp.join("studio.json"), &bytes)?;
        write(&tmp.join("record.json"), &serde_json::to_vec(&item)?)?;
        fs::rename(&tmp, path)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(tmp);
    }
    result?;
    Ok(item)
}

pub(super) fn command(root: &Path, req: &Value) -> Result<Value> {
    let dir = root.join("library");
    fs::create_dir_all(&dir)?;
    let action = req["action"].as_str().ok_or("Missing library action")?;
    match action {
        "list" => {
            let (items, skipped) = catalog(&dir)?;
            return Ok(json!({"action":action,"items":items,"skipped":skipped}));
        }
        "save" => return Ok(json!({"action":action,"item":save(root,&dir,req)?})),
        "open" | "delete" | "approve" => (),
        _ => return Err("Unknown library action".into()),
    }
    let key = identifier(&req["id"])?;
    let mut item = read(&dir, key)?;
    let path = dir.join(key);
    let data: Value = serde_json::from_slice(&fs::read(path.join("studio.json"))?)?;
    if action == "delete" {
        if !matches!(data["version"].as_u64(), Some(1..=5)) {
            return Err("Unsupported project version".into());
        }
        fs::remove_dir_all(path)?;
        return Ok(json!({"action":action}));
    }
    validate(root, &data)?;
    if action == "open" {
        return Ok(json!({"action":action,"item":item,"data":data}));
    }
    if !item["approval"].is_null() {
        return Err("Approval already recorded.".into());
    }
    item["approval"] = json!({"signer":text(req,"signer")?.trim(),"at":now()});
    let tmp = path.join(format!(".approval-{}", id()));
    write(&tmp, &serde_json::to_vec(&item)?)?;
    fs::rename(tmp, path.join("record.json"))?;
    Ok(json!({"action":action,"item":item}))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> Result<(std::path::PathBuf, Value)> {
        let root = std::env::temp_dir().join(id());
        fs::create_dir_all(&root)?;
        let mut entries = vec![];
        for name in ["1.png", "2.png"] {
            image::RgbaImage::from_pixel(2, 3, image::Rgba([10, 20, 30, 255]))
                .save(root.join(name))?;
            entries.push(json!({"title":"Edit","scene":{"width":2,"height":3,"lights":[],
                "angle":[0,0],"style":"original","contrast":0,
                "layers":[{"file":name,"visible":true,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1}]}}));
        }
        let data = json!({"version":1,"index":0,"entries":entries});
        fs::write(root.join("studio.json"), serde_json::to_vec(&data)?)?;
        let req = json!({"action":"save","data":data,"details":{"name":"Rose","client":"Kai",
            "contact":"","notes":"","placement":"Back","flash":"","appointment":"",
            "currency":"USD","budget":"","quote":"20.25","deposit":"10"}});
        Ok((root, req))
    }

    #[test]
    fn flash_fields_round_trip_alongside_legacy_records() -> Result<()> {
        let (root, mut req) = fixture()?;
        let old = command(&root, &req)?;
        req["parent"] = old["item"]["id"].clone();
        req["details"]["category"] = json!("Flowers");
        req["details"]["tags"] = json!("rose,blackwork");
        let saved = command(&root, &req)?;
        let open = json!({"action":"open","id":saved["item"]["id"]});
        assert_eq!(command(&root, &open)?["item"]["details"], req["details"]);
        req["details"]["tags"] = json!("x".repeat(121));
        assert!(command(&root, &req).is_err());
        req["details"]["tags"] = json!(42);
        assert!(command(&root, &req).is_err());
        let list = command(&root, &json!({"action":"list"}))?;
        assert_eq!(list["items"].as_array().unwrap().len(), 2);
        assert_eq!(list["skipped"], 0);
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn save_version_approve_duplicate_and_delete() -> Result<()> {
        let (root, mut req) = fixture()?;
        let first = command(&root, &req)?["item"].clone();
        let key = &first["id"];
        let dir = root.join("library").join(identifier(key)?);
        assert_eq!(image::image_dimensions(dir.join("preview.png"))?, (2, 3));
        req["recover"] = json!(true);
        assert_eq!(command(&root, &req)?["item"], first);
        req["recover"] = json!(false);
        let approval = json!({"action":"approve","id":key,"signer":"Kai"});
        assert_eq!(
            command(&root, &approval)?["item"]["approval"]["signer"],
            "Kai"
        );
        assert!(command(&root, &approval).is_err());
        let copy = command(&root, &req)?["item"].clone();
        assert_ne!(copy["series"], first["series"]);
        assert_eq!(copy["approval"], Value::Null);
        req["parent"] = key.clone();
        req["data"]["index"] = json!(1);
        let next = command(&root, &req)?["item"].clone();
        assert_eq!(next["series"], first["series"]);
        assert_eq!(next["revision"], 2);
        assert_eq!(next["approval"], Value::Null);
        let listed = command(&root, &json!({"action":"list"}))?;
        assert_eq!(listed["items"].as_array().unwrap().len(), 3);
        let open = json!({"action":"open","id":key});
        let autosave: Value = serde_json::from_slice(&fs::read(root.join("studio.json"))?)?;
        assert_eq!(autosave["index"], 0);
        assert_eq!(command(&root, &open)?["data"], autosave);
        command(&root, &json!({"action":"delete","id":key}))?;
        assert!(!dir.exists());
        assert!(command(&root, &open).is_err());
        assert_eq!(
            command(&root, &json!({"action":"open","id":next["id"]}))?["data"],
            req["data"]
        );
        assert!(root.join("1.png").exists() && root.join("2.png").exists());
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn masked_redo_sources_are_required_and_preserved() -> Result<()> {
        let (root, mut req) = fixture()?;
        req["data"]["version"] = json!(5);
        req["data"]["entries"][1]["scene"]["width"] = json!(4096);
        req["data"]["entries"][1]["scene"]["layers"][0]["mask"] = json!("3.png");
        assert!(command(&root, &req).is_err());
        fs::copy(root.join("1.png"), root.join("3.png"))?;
        let saved = command(&root, &req)?;
        let key = &saved["item"]["id"];
        let opened = command(&root, &json!({"action":"open","id":key}))?;
        assert_eq!(opened["data"], req["data"]);
        command(&root, &json!({"action":"delete","id":key}))?;
        assert!(root.join("3.png").exists());
        fs::remove_dir_all(root)?;
        Ok(())
    }

    #[test]
    fn failures_preserve_autosave_and_unknown_records() -> Result<()> {
        let (root, mut req) = fixture()?;
        let dir = root.join("library");
        fs::create_dir_all(dir.join("20"))?;
        fs::create_dir(dir.join(".save-10"))?;
        let unknown = dir.join("20/record.json");
        fs::write(&unknown, r#"{"format":2}"#)?;
        assert!(command(&root, &json!({"action":"delete","id":"20"})).is_err());
        assert!(unknown.exists());
        for bad in ["../", "", "1/2", "..", "1.json"] {
            assert!(command(&root, &json!({"action":"delete","id":bad})).is_err());
        }
        req["data"]["version"] = json!(999);
        assert!(command(&root, &req).is_err());
        req["data"]["version"] = json!(1);
        fs::remove_file(root.join("2.png"))?;
        assert!(command(&root, &req).is_err());
        fs::rename(root.join("1.png"), root.join("2.png"))?;
        fs::write(root.join("1.png"), "corrupt")?;
        assert!(command(&root, &req).is_err());
        assert_eq!(fs::read_dir(&dir)?.count(), 2);
        assert_eq!(
            command(&root, &json!({"action":"list"}))?,
            json!({"action":"list","items":[],"skipped":1})
        );
        assert!(root.join("studio.json").exists());
        fs::remove_dir_all(root)?;
        Ok(())
    }
}
