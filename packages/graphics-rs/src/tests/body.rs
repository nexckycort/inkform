use crate::{body::texture, id, preview, store, Result};
use image::{Rgba, RgbaImage};
use serde_json::{json, Value};
use std::{fs, path::Path};

const SIDE: u32 = 200;

fn frame(root: &Path, image: &str, rotation: f32, around: f32, coverage: f32) -> Result<RgbaImage> {
    let request = json!({"w":SIDE,"h":SIDE,"body":{
        "rings":[[0.,0.2,0.1,0.],[1.,0.2,0.1,0.]],"image":image,"rotation":rotation,
        "around":around,"coverage":coverage,"height":0.5,"vertical":0.5,"opacity":1.,
        "skin":[200.,150.,120.],"backdrop":[9,9,9]
    }});
    let mut pixels = vec![0; (SIDE * SIDE * 4) as usize];
    preview(root, &request.to_string(), &mut pixels)?;
    Ok(RgbaImage::from_raw(SIDE, SIDE, pixels).unwrap())
}

#[test]
fn turntable_wraps_ink_around_the_body_and_hides_the_far_side() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let art = store(&root, &RgbaImage::from_pixel(40, 40, Rgba([0, 0, 0, 255])))?;
    let middle = (SIDE / 2, SIDE / 2);
    let front = frame(&root, &art, 0., 0., 0.2)?;
    assert_eq!(front[middle], Rgba([0, 0, 0, 255]));
    assert_eq!(front[(5, 100)], Rgba([9, 9, 9, 255]));
    assert!(front[(100, 20)][0] > 100);
    assert!(frame(&root, &art, 180., 0., 0.2)?[middle][0] > 100);
    assert_eq!(frame(&root, &art, 180., 180., 0.2)?[middle][0], 0);
    assert_eq!(frame(&root, &art, 137., 0., 1.)?[middle][0], 0);
    let wide = front.rows().nth(20).unwrap().filter(|p| p[0] > 9).count();
    let side = frame(&root, &art, 90., 0., 0.2)?;
    let narrow = side.rows().nth(20).unwrap().filter(|p| p[0] > 9).count();
    assert!((wide as f32 / narrow as f32 - 2.).abs() < 0.1);
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn shading_changes_gradually_between_rings() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let art = store(&root, &RgbaImage::new(4, 4))?;
    let request = json!({"w":SIDE,"h":SIDE,"body":{
        "rings":[[0,0.12,0.12,0],[0.25,0.16,0.14,0],[0.5,0.3,0.2,0],[0.75,0.26,0.2,0],[1,0.3,0.2,0]],
        "image":art,"rotation":0,"around":0,"coverage":1,"height":1,"vertical":0.5,"opacity":1,
        "skin":[200,150,120],"backdrop":[0,0,0]
    }});
    let mut pixels = vec![0; (SIDE * SIDE * 4) as usize];
    preview(&root, &request.to_string(), &mut pixels)?;
    let image = RgbaImage::from_raw(SIDE, SIDE, pixels).unwrap();
    let column = (20..180).map(|y| i32::from(image[(SIDE / 2, y)][0]));
    let jump = column
        .clone()
        .zip(column.skip(1))
        .map(|(a, b)| (a - b).abs())
        .max();
    assert!(jump.unwrap() <= 5, "{jump:?}");
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn turntable_rejects_invalid_shapes() {
    let root = std::env::temp_dir();
    let request = |rings: Value| {
        json!({"w":8,"h":8,"body":{"rings":rings,"image":"1.png","rotation":0,"around":0,
        "coverage":1,"height":1,"vertical":0.5,"opacity":1,"skin":[1,1,1],"backdrop":[0,0,0]}})
        .to_string()
    };
    for rings in [
        json!([]),
        json!([[1, 1, 1, 0], [0, 1, 1, 0]]),
        json!([[0, 0, 1, 0], [1, 1, 1, 0]]),
    ] {
        assert!(preview(&root, &request(rings), &mut [0; 256]).is_err());
    }
}

#[test]
fn a_new_texture_replaces_the_previous_one_and_nothing_else() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let ink = RgbaImage::from_pixel(8, 8, Rgba([0, 0, 0, 255]));
    let kept = store(&root, &ink)?;
    let first = texture(&root, &ink)?["file"].as_str().unwrap().to_owned();
    let second = texture(&root, &ink)?["file"].as_str().unwrap().to_owned();
    assert!(!root.join(first).exists());
    assert!(root.join(second).exists() && root.join(kept).exists());
    fs::remove_dir_all(root)?;
    Ok(())
}
