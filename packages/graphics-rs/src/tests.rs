use super::*;
use image::Rgba;
fn scene(name: &str, w: u32, h: u32) -> Value {
    json!({"width":w,"height":h,"angle":[0,0],"style":"original","contrast":0,"lights":[],
 "layers":[{"file":name,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}]})
}

#[test]
fn split_reassembles_exactly() {
    let original = RgbaImage::from_fn(3, 1, |x, _| {
        Rgba([[20, 20, 20, 255], [166, 166, 166, 255], [190, 12, 20, 255]][x as usize])
    });
    let parts = split(&original);
    assert_eq!(parts.len(), 3);
    let mut result = RgbaImage::new(3, 1);
    for (_, img) in parts {
        image::imageops::overlay(&mut result, &img, 0, 0)
    }
    assert_eq!(original, result);
}
#[test]
fn brush_interpolates_and_restores() {
    let values = mask(
        100,
        100,
        &[
            Stroke {
                size: 0.15,
                points: vec![[0., 0.5], [1., 0.5]],
                restore: false,
            },
            Stroke {
                size: 0.05,
                points: vec![[0.5, 0.5]],
                restore: true,
            },
        ],
    );
    assert_eq!(values[5010], 255);
    assert_eq!(values[5050], 0);
    assert_eq!(values[0], 0);
    assert_eq!(values[5099], 255);
}
#[test]
fn project_cut_move_erase_and_export() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let original = RgbaImage::from_pixel(100, 100, Rgba([0, 0, 0, 255]));
    let name = store(&dir, &original)?;
    let mut state = scene(&name, 100, 100);
    let mut req = json!({"op":"cut","scene":state,"strokes":[{"points":[[0.5,0.5]],"restore":false,"size":0.2}]});
    let parts = command(&dir, &req.to_string())?;
    assert_eq!(parts.as_array().unwrap().len(), 2);
    req["op"] = json!("erase");
    let erased = command(&dir, &req.to_string())?;
    assert_eq!(erased.as_array().unwrap().len(), 1);
    state["layers"][0]["file"] = parts[0]["file"].clone();
    let mut top = state["layers"][0].clone();
    top["file"] = parts[1]["file"].clone();
    state["layers"].as_array_mut().unwrap().push(top);
    let composite: Scene = serde_json::from_value(state.clone())?;
    assert_eq!(composite.render(&dir, 100, 100, false)?, original);
    state["layers"][1]["x"] = json!(0.3);
    let output = command(&dir, &json!({"op":"export","scene":state}).to_string())?;
    let img = image::open(output["path"].as_str().unwrap())?.into_rgba8();
    assert_eq!(img.get_pixel(50, 50).0, [255; 4]);
    assert_eq!(img.get_pixel(15, 10).0, [0, 0, 0, 255]);
    command(&dir, &json!({"op":"save","data":state}).to_string())?;
    assert_eq!(command(&dir, r#"{"op":"open"}"#)?["data"], state);
    fs::remove_dir_all(&dir)?;
    Ok(())
}
#[test]
fn rejects_path_escape_and_invalid_frame() {
    assert!(file(Path::new("."), "../outside.png").is_err());
    let scene: Scene = serde_json::from_value(scene("1.png", 4096, 2)).unwrap();
    assert!(scene.dimensions(1080).is_err());
    assert!(preview(Path::new("."), "{}", &mut []).is_err());
}
#[test]
fn render_illustration() -> Result<()> {
    let root = Path::new("../../apps/mobile/assets");
    let mut state = scene("aurora.png", 1024, 1536);
    let source: Scene = serde_json::from_value(state.clone())?;
    let before = source.render(root, 307, 460, true)?;
    state["lights"] = json!([{"x":-0.4,"y":0.2,"power":0.9,"color":[0.4,1.,0.8]}]);
    let mut scene: Scene = serde_json::from_value(state.clone())?;
    let after = scene.render(root, 307, 460, true)?;
    assert_ne!(before, after);
    let start = std::time::Instant::now();
    for _ in 0..25 {
        std::hint::black_box(scene.render(root, 307, 460, true)?);
    }
    eprintln!("25 renders, 307x460, desktop, warm: {:?}", start.elapsed());
    state["angle"] = json!([0.5, 0.5]);
    state["style"] = json!("stencil");
    scene = serde_json::from_value(state)?;
    assert_ne!(after, scene.render(root, 307, 460, false)?);
    Ok(())
}

#[test]
fn lighting_cache_matches_export_and_invalidates_geometry() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let source = RgbaImage::from_fn(80, 80, |x, y| Rgba([x as u8 * 3, y as u8, 120, 255]));
    let mut req = scene(&store(&dir, &source)?, 80, 80);
    let mut prior = None;
    for (x, dx) in [(0.3, 0.), (-0.5, 0.), (-0.5, 0.25)] {
        req["layers"][0]["x"] = json!(dx);
        req["lights"] = json!([{"x":x,"y":0.5,"power":0.75,"color":[0.4,1.,0.8]},{"x":-0.8,"y":0.1,"power":0.4,"color":[1.,0.3,0.6]}]);
        let scene: Scene = serde_json::from_value(req.clone())?;
        let draft = scene.render(&dir, 80, 80, true)?;
        assert_eq!(draft, scene.render(&dir, 80, 80, false)?);
        assert_ne!(prior.as_ref(), Some(&draft));
        prior = Some(draft);
    }
    fs::remove_dir_all(&dir)?;
    Ok(())
}

#[test]
fn layer_lighting_and_color_stay_inside_the_mask_and_export() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let background = RgbaImage::from_pixel(16, 16, Rgba([30, 80, 120, 255]));
    let feather = RgbaImage::from_fn(16, 16, |x, _| {
        Rgba([
            150,
            150,
            150,
            if x < 4 {
                0
            } else if x < 8 {
                128
            } else {
                255
            },
        ])
    });
    let mut state = scene(&store(&dir, &background)?, 16, 16);
    let mut top = state["layers"][0].clone();
    top["file"] = json!(store(&dir, &feather)?);
    state["layers"].as_array_mut().unwrap().push(top);
    let render = |v: &Value| -> Result<RgbaImage> {
        let scene: Scene = serde_json::from_value(v.clone())?;
        scene.render(&dir, 16, 16, false)
    };
    let plain = render(&state)?;
    state["layers"][1]["grade"] = json!({
        "temperature":0.9,"tint":0.1,"saturation":0.4,"hue":0,"exposure":0,"contrast":0,
        "master":[0.25,0.5,0.75],"red":[0.25,0.7,0.75],
        "green":[0.25,0.5,0.75],"blue":[0.25,0.5,0.75]
    });
    let warm = render(&state)?;
    assert_eq!(warm.get_pixel(1, 1), background.get_pixel(1, 1));
    assert!(warm.get_pixel(12, 10)[0] > plain.get_pixel(12, 10)[0]);
    let mid = warm.get_pixel(6, 8)[0];
    assert!(mid > 30 && mid < warm.get_pixel(12, 8)[0]);
    state["layers"][1]["lights"] = json!([{"x":0.8,"y":0.2,"color":[0.1,0.7,1.],"power":0.94},{"x":-0.6,"y":-0.2,"power":0.5,"color":[1.,0.6,0.2]}]);
    let lit = render(&state)?;
    assert_eq!(lit.get_pixel(2, 11), background.get_pixel(2, 11));
    assert_ne!(lit.get_pixel(12, 8), warm.get_pixel(12, 8));
    assert_ne!(lit.get_pixel(9, 8), lit.get_pixel(14, 8));
    let mut buffer = vec![0; 16 * 16 * 4];
    preview(
        &dir,
        &json!({"scene":state,"w":16,"h":16,"draft":true}).to_string(),
        &mut buffer,
    )?;
    let export = command(&dir, &json!({"op":"export","scene":state}).to_string())?;
    assert_eq!(
        image::open(export["path"].as_str().unwrap())?.into_rgba8(),
        lit
    );
    assert_eq!(buffer, lit.into_raw());
    state["layers"][1]["visible"] = json!(false);
    assert_eq!(render(&state)?, background);
    fs::remove_dir_all(dir)?;
    Ok(())
}

#[test]
fn global_lighting_cache_tracks_local_edits() -> Result<()> {
    let root = Path::new("../../apps/mobile/assets");
    let mut state = scene("aurora.png", 1024, 1536);
    state["lights"] = json!([{"x":-0.3,"y":0.4,"color":[1.,0.8,0.7],"power":0.3}]);
    let mut last = None;
    for x in [-0.9, 0.9] {
        state["layers"][0]["lights"] = json!([{"x":x,"y":0.1,"color":[0.5,0.9,1.],"power":0.9}]);
        let scene: Scene = serde_json::from_value(state.clone())?;
        let frame = scene.render(root, 196, 294, true)?;
        assert_ne!(last.as_ref(), Some(&frame));
        last = Some(frame);
    }
    Ok(())
}

#[test]
fn opposite_lights_swap_highlights_and_shadows_without_moving_edges() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let src = RgbaImage::from_fn(100, 100, |x, y| {
        if (9..89).contains(&x) && (15..78).contains(&y) {
            Rgba([128, 128, 128, 255])
        } else {
            Rgba([0; 4])
        }
    });
    let mut state = scene(&store(&dir, &src)?, 100, 100);
    for target in ["/lights", "/layers/0/lights"] {
        state["lights"] = json!([]);
        let mut render = |x: i32| -> Result<RgbaImage> {
            let lights = json!([{"x":x,"y":0,"power":0.9,"color":[1,1,1]}]);
            if target == "/lights" {
                state["lights"] = lights;
            } else {
                state["layers"][0]["lights"] = lights;
            }
            let scene: Scene = serde_json::from_value(state.clone())?;
            scene.render(&dir, 100, 100, false)
        };
        let left = render(-1)?;
        let right = render(1)?;
        assert!(left[(20, 45)][0] > 128 && left[(80, 45)][0] < 128);
        assert!(right[(20, 45)][0] < 128 && right[(80, 45)][0] > 128);
        for (x, y, p) in src.enumerate_pixels() {
            for out in [&left, &right] {
                assert_eq!(p[3] == 0, out[(x, y)] == Rgba([255; 4]));
            }
        }
    }
    fs::remove_dir_all(dir)?;
    Ok(())
}
