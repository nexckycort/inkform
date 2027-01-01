use super::*;
use crate::store;
use image::{Rgba, RgbaImage};

#[test]
fn layered_round_trip_preserves_hidden_art_and_excludes_references() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir(&root)?;
    let base = RgbaImage::from_pixel(4, 3, Rgba([220, 10, 20, 255]));
    let top = RgbaImage::from_pixel(4, 3, Rgba([0, 13, 255, 128]));
    let layer = |file: &str, name: &str| json!({"name":name,"file":file,"visible":true,"opacity":1,"x":0,"y":0,"scale":1,"rotation":0});
    let mut hidden = layer(&store(&root, &top)?, "Árbol 🌲");
    hidden["visible"] = json!(false);
    hidden["opacity"] = json!(0.4);
    let mut reference = layer("absent.png", "Private reference");
    reference["reference"] = json!(true);
    let scene = json!({"width":4,"height":3,"angle":[0,0],"style":"original","lights":[],"contrast":0,
        "layers":[layer(&store(&root,&base)?,"Base"),reference,hidden]});
    let result = command(&root, &json!({"op":"exportPsd","scene":scene}))?;
    let output = result["path"].as_str().unwrap();
    let data = fs::read(output)?;
    assert_eq!(&data[..6], b"8BPS\0\x01");
    assert_eq!(&data[data.len() - 48..data.len() - 36], &[220; 12]);
    fs::rename(output, root.join("incoming.inkform"))?;
    let imported = command(&root, &json!({"op":"importPsd"}))?;
    let layers = imported["layers"].as_array().unwrap();
    assert_eq!(layers.len(), 2);
    assert_eq!(layers[0]["name"], "Base");
    assert_eq!(layers[1]["name"], "Árbol 🌲");
    assert_eq!(layers[1]["opacity"], 0.4);
    assert_eq!(layers[1]["visible"], false);
    for (entry, expected) in layers.iter().zip([base, top]) {
        assert_eq!(
            image::open(root.join(entry["file"].as_str().unwrap()))?.into_rgba8(),
            expected
        );
    }
    for cut in [0, 12, 26, 40, 82, data.len() - 57] {
        assert!(read::document(&root, std::io::Cursor::new(&data[..cut]), cut as u64).is_err());
    }
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn rejects_reference_only_export_without_leaving_a_file() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir(&root)?;
    assert!(command(
        &root,
        &json!({"op":"exportPsd","scene":{"layers":[{"reference":true}]}})
    )
    .is_err());
    assert_eq!(fs::read_dir(&root)?.count(), 0);
    fs::remove_dir(root)?;
    Ok(())
}
