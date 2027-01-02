mod anatomical;
mod light;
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
    let limit: Scene = serde_json::from_value(scene("1.png", 4096, 2)).unwrap();
    assert_eq!(limit.dimensions(4096).unwrap(), (4096, 2));
    let scene: Scene = serde_json::from_value(scene("1.png", 4097, 2)).unwrap();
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
    state["backdrop"] = json!(false);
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

#[test]
fn placement_preserves_skin_under_white_and_transparent_ink() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let skin = Rgba([200, 140, 100, 255]);
    let name = store(&dir, &RgbaImage::from_pixel(4, 1, skin))?;
    let ink = store(
        &dir,
        &RgbaImage::from_fn(4, 1, |x, _| {
            Rgba([[255; 4], [0, 0, 0, 255], [0, 0, 0, 0], [128, 255, 0, 255]][x as usize])
        }),
    )?;
    let mut state = scene(&name, 4, 1);
    let mut top = state["layers"][0].clone();
    top["file"] = json!(ink);
    top["ink"] = json!(true);
    top["flip"] = json!(true);
    top["opacity"] = json!(0.5);
    state["layers"].as_array_mut().unwrap().push(top);
    let snapshot = command(&dir, &json!({"op":"snapshot","scene":state}).to_string())?;
    let output = image::open(dir.join(snapshot["file"].as_str().unwrap()))?.to_rgba8();
    assert_eq!(output[(0, 0)].0, [150, 140, 50, 255]);
    assert_eq!(output[(1, 0)], skin);
    assert_eq!(output[(2, 0)].0, [100, 70, 50, 255]);
    assert_eq!(output[(3, 0)], skin);
    let scene: Scene = serde_json::from_value(state)?;
    assert_eq!(scene.render(&dir, 4, 1, true)?, output);
    fs::remove_dir_all(dir)?;
    Ok(())
}

#[test]
fn transfer_separates_contours_weight_and_shading() -> Result<()> {
    let art = RgbaImage::from_fn(48, 48, |x, _| {
        let y = match x {
            0..=6 => 255,
            7..=16 => 224,
            17..=28 => 255,
            _ => 20,
        };
        Rgba([y, y, y, 255])
    });
    let render = |detail, weight, shade| -> Result<RgbaImage> {
        let mut result = art.clone();
        let settings: stencil::Stencil =
            serde_json::from_value(json!({"detail":detail,"weight":weight,"shade":shade}))?;
        settings.apply(&mut result)?;
        Ok(result)
    };
    let fine = render(1., 0., 0.)?;
    let bold = render(0., 1., 0.)?;
    let dots = render(1., 0., 0.8)?;
    assert_eq!(fine[(7, 0)][0], 0);
    assert_eq!(bold[(7, 0)][0], 255);
    assert_eq!(fine[(29, 0)][0], 0);
    assert_eq!(fine[(30, 0)][0], 255);
    assert_eq!(bold[(30, 0)][0], 0);
    assert_eq!(dots[(1, 1)].0, [255; 4]);
    assert_eq!(fine[(40, 1)][0], 255);
    assert_eq!(dots[(40, 1)][0], 0);
    assert!(render(1.1, 0., 0.).is_err());
    Ok(())
}

#[test]
fn print_planning_and_mirrored_pdf_share_sheet_geometry() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    let spec = json!({"axis":"width","paper":"A4","millimeters":350,"mirror":true});
    let mut request = json!({"op":"layout","scene":scene("1.png",100,150),"print":spec});
    let grid = command(&dir, &request.to_string())?;
    assert_eq!(grid["cols"], 2);
    assert_eq!(grid["rows"], 2);
    assert_eq!(grid["stepX"], 178.0);
    assert_eq!(grid["stepY"], 265.0);
    assert_eq!(grid["height"], 525.0);
    fs::create_dir_all(&dir)?;
    request["scene"]["layers"][0]["file"] = json!(store(
        &dir,
        &RgbaImage::from_pixel(100, 150, Rgba([1, 2, 3, 255]))
    )?);
    request["op"] = json!("export");
    let export = command(&dir, &request.to_string())?;
    let bytes = fs::read(export["path"].as_str().unwrap())?;
    let pdf = String::from_utf8_lossy(&bytes);
    assert!(pdf.starts_with("%PDF-"));
    assert_eq!(pdf.matches("/Art Do").count(), 4);
    assert_eq!(pdf.matches("/Subtype /Image").count(), 1);
    assert_eq!(pdf.matches("-350 0 0 525").count(), 4);
    assert_eq!(pdf.matches("50 mm").count(), 4);
    assert!(pdf.contains("Row 2 of 2    Column 2 of 2"));
    fs::remove_dir_all(dir)?;
    Ok(())
}

#[test]
fn print_limits_orientation_and_exact_paper_edges() -> Result<()> {
    let mut spec = json!({"axis":"height","paper":"Letter","millimeters":127,"mirror":false});
    let plan = serde_json::to_value(print::plan(&spec, 1000, 500)?)?;
    assert_eq!(plan["width"], 254.);
    assert_eq!(plan["ppi"], 100);
    assert_eq!(plan["cols"], 1);
    assert_eq!(plan["rows"], 1);
    assert!((plan["paperWidth"].as_f64().unwrap() - 279.4).abs() < 0.001);
    spec["paper"] = json!("A4");
    spec["millimeters"] = json!(273);
    let plan = serde_json::to_value(print::plan(&spec, 186, 273)?)?;
    assert_eq!(plan["cols"], 1);
    assert_eq!(plan["rows"], 1);
    for invalid in [0, 9, 1500, 1501] {
        spec["millimeters"] = json!(invalid);
        assert!(print::plan(&spec, 100, 100).is_err());
    }
    Ok(())
}
#[test]
fn trim_uses_ink_dimensions_and_does_not_change_the_canvas() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let mut img = RgbaImage::from_pixel(200, 300, Rgba([255; 4]));
    assert!(print::bounds(&img).is_err());
    for y in 50..250 {
        for x in 30..130 {
            img[(x, y)] = Rgba([0, 0, 0, 255]);
        }
    }
    let file = store(&dir, &img)?;
    let state = scene(&file, 200, 300);
    let crop = command(&dir, &json!({"op":"bounds","scene":state}).to_string())?;
    assert_eq!(crop, json!({"x":30,"y":50,"width":100,"height":200}));
    let mut spec =
        json!({"axis":"width","paper":"A4","millimeters":120,"mirror":false,"crop":crop});
    let plan = serde_json::to_value(print::plan(&spec, 200, 300)?)?;
    assert_eq!(plan["height"], 240.);
    let export = command(
        &dir,
        &json!({"op":"export","scene":state,"print":spec}).to_string(),
    )?;
    let bytes = fs::read(export["path"].as_str().unwrap())?;
    let pdf = String::from_utf8_lossy(&bytes);
    assert!(pdf.contains("/Width 100") && pdf.contains("/Height 200"));
    assert_eq!(image::open(dir.join(file))?.to_rgba8(), img);
    spec["crop"]["x"] = json!(101);
    assert!(print::plan(&spec, 200, 300).is_err());
    fs::remove_dir_all(dir)?;
    Ok(())
}

#[test]
fn transparent_export_preserves_alpha_and_masks_before_flattening() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let src = RgbaImage::from_pixel(2, 1, Rgba([16, 80, 240, 128]));
    let name = store(&root, &src)?;
    let mask = store(
        &root,
        &RgbaImage::from_fn(2, 1, |x, _| Rgba([if x == 0 { 0 } else { 128 }; 4])),
    )?;
    let mut data = scene(&name, 2, 1);
    data["layers"][0]["mask"] = json!(mask);
    data["layers"][0]["flip"] = json!(true);
    let export = |data: &Value, ink: bool| -> Result<RgbaImage> {
        let out = command(
            &root,
            &json!({"op":"export","scene":data,"transparent":true,"inkOnly":ink}).to_string(),
        )?;
        Ok(image::open(out["path"].as_str().unwrap())?.into_rgba8())
    };
    let result = export(&data, false)?;
    assert_eq!(result.get_pixel(0, 0).0, [16, 80, 240, 64]);
    assert_eq!(result.get_pixel(1, 0)[3], 0);
    let normal: Scene = serde_json::from_value(data.clone())?;
    let white = normal.render(&root, 2, 1, false)?;
    let mut recomposed = RgbaImage::from_pixel(2, 1, Rgba([255; 4]));
    image::imageops::overlay(&mut recomposed, &export(&data, true)?, 0, 0);
    assert!(white
        .iter()
        .zip(recomposed.iter())
        .all(|(a, b)| a.abs_diff(*b) <= 1));
    data["layers"][0]["mask"] = Value::Null;
    assert_eq!(export(&data, false)?, src);
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn upscale_uses_local_artwork_and_leaves_the_source_unchanged() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let original = RgbaImage::from_pixel(32, 24, Rgba([21, 65, 98, 255]));
    let name = store(&dir, &original)?;
    for (w, h, expected) in [(32, 24, (64, 48)), (3, 3072, (4, 4096))] {
        let request = json!({"op":"upscale","scene":scene(&name,w,h)});
        let result = command(&dir, &request.to_string())?;
        assert_eq!(result["width"], expected.0);
        assert_eq!(result["height"], expected.1);
        let path = dir.join(result["file"].as_str().unwrap());
        let resized = image::open(path)?.into_rgba8();
        assert_eq!(resized.dimensions(), expected);
        if w == 32 {
            assert_eq!(resized[(32, 24)], original[(16, 12)]);
        }
    }
    let request = json!({"op":"upscale","scene":scene(&name,4096,4)});
    assert!(command(&dir, &request.to_string()).is_err());
    assert_eq!(image::open(dir.join(name))?.into_rgba8(), original);
    fs::remove_dir_all(dir)?;
    Ok(())
}

#[test]
fn body_preview_uses_visible_ink_and_leaves_exports_full_size() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let src = RgbaImage::from_fn(2160, 64, |x, _| {
        if x < 1080 {
            Rgba([0, 0, 0, 255])
        } else {
            Rgba([255; 4])
        }
    });
    let mut request =
        json!({"op":"export","scene":scene(&store(&root, &src)?,2160,64),"bodyPreview":true});
    let render = |req: &Value| -> Result<RgbaImage> {
        let out = command(&root, &req.to_string())?;
        Ok(image::open(out["path"].as_str().unwrap())?.into_rgba8())
    };
    let texture = render(&request)?;
    assert_eq!(texture.dimensions(), (1080, 32));
    assert_eq!(texture[(100, 16)][3], 255);
    assert_eq!(texture[(900, 16)][3], 0);
    request["scene"]["layers"][0]["visible"] = json!(false);
    assert!(render(&request).is_err());
    request["bodyPreview"] = json!(false);
    assert_eq!(render(&request)?.dimensions(), (2160, 64));
    fs::remove_dir_all(root)?;
    Ok(())
}
