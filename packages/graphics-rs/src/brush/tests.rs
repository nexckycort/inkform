use super::*;
use std::fs;

fn scene(file: &str) -> Scene {
    serde_json::from_value(json!({
        "width":100,"height":100,"angle":[0,0],"style":"original","contrast":0,"lights":[],
        "layers":[{"file":file,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}]
    }))
    .unwrap()
}

#[test]
fn mask_stays_on_original_after_rotation_and_reveal() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let original = RgbaImage::from_pixel(100, 100, Rgba([0, 0, 0, 255]));
    let mut base = scene(&store(&root, &original)?);
    let active = &mut base.layers[0];
    active.rotation = 90.;
    active.flip = true;
    active.scale = 0.8;
    active.x = 0.1;
    let mut req = json!({"action":"mask","index":0,"strokes":[{"points":[[0.6,0.3]],"restore":false,"size":0.14}]});
    let output = command(&root, &base, &req)?;
    let name = output["file"].as_str().unwrap();
    let mask = image::open(root.join(name))?.into_luma8();
    assert_eq!(mask[(75, 50)][0], 0);
    assert_eq!(mask[(60, 30)][0], 255);
    base.layers[0].mask = Some(name.into());
    let composite = base.render(&root, 100, 100, false)?;
    assert_eq!(composite[(60, 30)][0], 255);
    assert_eq!(composite[(60, 50)][0], 0);
    req["strokes"][0]["restore"] = json!(true);
    req["strokes"][0]["size"] = json!(0.2);
    let output = command(&root, &base, &req)?;
    let restored = image::open(root.join(output["file"].as_str().unwrap()))?.into_luma8();
    assert!(restored.iter().all(|&v| v == 255));
    assert_eq!(image::open(root.join(name))?.into_luma8(), mask);
    assert_eq!(
        image::open(root.join(&base.layers[0].file))?.into_rgba8(),
        original
    );
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn painted_mask_tracks_anatomical_wrap_and_perspective() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let original = RgbaImage::from_pixel(180, 240, Rgba([0, 0, 0, 255]));
    let mut base = scene(&store(&root, &original)?);
    base.angle = [0.3, -0.35];
    let active = &mut base.layers[0];
    active.rotation = 18.;
    active.flip = true;
    active.wrap.curve = 0.8;
    active.wrap.bend = 0.65;
    active.wrap.taper = 0.3;
    active.wrap.dome = 0.32;
    let req = json!({"action":"mask","index":0,"strokes":[{"points":[[0.42,0.65]],"restore":false,"size":0.1}]});
    let before = base.render(&root, 100, 100, false)?;
    assert_eq!(before[(42, 65)][0], 0);
    let output = command(&root, &base, &req)?;
    base.layers[0].mask = Some(output["file"].as_str().unwrap().into());
    let composite = base.render(&root, 100, 100, false)?;
    assert_eq!(composite[(42, 65)][0], 255);
    assert_eq!(composite[(50, 50)][0], 0);
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn pressure_paint_interpolates_erases_and_rejects_invalid_inputs() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let base = scene("1.png");
    let mut req = json!({"action":"paint","color":"#c8120A","tip":"Pen","strokes":[
        {"points":[[0.1,0.5],[0.9,0.5]],"restore":false,"size":0.2,"pressures":[0.2,1.]},
        {"points":[[0.5,0.5]],"restore":true,"size":0.07}
    ]});
    let output = command(&root, &base, &req)?;
    let drawing = image::open(root.join(output["file"].as_str().unwrap()))?.into_rgba8();
    assert_eq!(drawing[(10, 54)][3], 0);
    assert_eq!(drawing[(80, 54)].0, [200, 18, 10, 255]);
    assert_eq!(drawing[(50, 50)][3], 0);
    assert_eq!(drawing[(45, 50)][3], 255);
    req["opacity"] = json!(0.5);
    let output = command(&root, &base, &req)?;
    let faded = image::open(root.join(output["file"].as_str().unwrap()))?.into_rgba8();
    assert_eq!(faded[(80, 54)][3], 128);
    assert_eq!(faded[(50, 50)][3], 0);
    req["opacity"] = json!(1.5);
    assert!(command(&root, &base, &req).is_err());
    req["opacity"] = json!(1.0);
    for tip in ["Pencil", "Shade"] {
        req["tip"] = json!(tip);
        let output = command(&root, &base, &req)?;
        let drawing = image::open(root.join(output["file"].as_str().unwrap()))?.into_rgba8();
        assert!((1..255).contains(&drawing[(80, 54)][3]));
    }
    req["strokes"][0]["pressures"] = json!([1.2]);
    assert!(command(&root, &base, &req).is_err());
    req["strokes"] = json!([]);
    assert!(command(&root, &base, &req).is_err());
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn region_growing_preserves_enclosed_background_and_disconnected_twins() -> Result<()> {
    let image = RgbaImage::from_fn(100, 100, |x, y| {
        let inner = (25..35).contains(&x) && (25..35).contains(&y);
        if ((10..50).contains(&x) || (60..90).contains(&x)) && (10..90).contains(&y) && !inner {
            Rgba([x as u8, 45, 20, 255])
        } else {
            Rgba([245, 248, 254, 255])
        }
    });
    let mask = regions::select(&image, None, 0.4)?;
    assert_eq!(mask[(12, 20)][0], 255);
    assert_eq!(mask[(0, 7)][0], 0);
    assert_eq!(mask[(30, 30)][0], 255);
    let mut marks = GrayImage::new(100, 100);
    marks[(12, 20)] = Luma([255]);
    let mask = regions::select(&image, Some(marks), 0.4)?;
    assert_eq!(mask[(35, 40)][0], 255);
    assert_eq!(mask[(30, 30)][0], 0);
    assert_eq!(mask[(75, 50)][0], 0);
    Ok(())
}

#[test]
fn automated_mask_does_not_remove_an_entire_layer() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let original = RgbaImage::from_pixel(100, 100, Rgba([255; 4]));
    let base = scene(&store(&root, &original)?);
    let req = json!({"action":"background","tolerance":0.5,"index":0,"strokes":[]});
    assert!(command(&root, &base, &req).is_err());
    assert_eq!(fs::read_dir(&root)?.count(), 1);
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn selection_tracks_pen_pressure_and_restored_regions() -> Result<()> {
    let base = scene("1.png");
    let strokes = json!([
         {"points":[[0.1,0.5],[0.9,0.5]],"restore":false,"size":0.2,"pressures":[0.2,1.]},
         {"points":[[0.5,0.5]],"restore":true,"size":0.07}
    ]);
    let alpha = selection(&base, &strokes)?;
    assert_eq!(alpha[5450], 255);
    assert_eq!(alpha[5050], 0);
    assert_eq!(alpha[5480], 255);
    assert_eq!(alpha[5410], 0);
    assert!(alpha.into_iter().all(|a| a == 0 || a == 255));
    Ok(())
}

#[test]
fn transfer_retouch_overwrites_only_the_requested_line_without_tracing_it_twice() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let original = RgbaImage::from_fn(100, 100, |x, _| {
        if x < 50 {
            Rgba([255; 4])
        } else {
            Rgba([0, 0, 0, 255])
        }
    });
    let source = store(&root, &original)?;
    let req = json!({"op":"snapshot","scene":{
        "width":100,"height":100,"angle":[0,0],"style":"transfer","contrast":0,"lights":[],
        "layers":[{"file":source,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}]
    }});
    let snapshot = crate::command(&root, &req.to_string())?;
    let mut output = scene(snapshot["file"].as_str().unwrap());
    let first = output.render(&root, 100, 100, false)?;
    assert_eq!(first[(20, 50)][0], 255);
    assert!(first[(49, 50)][0] < 255 || first[(50, 50)][0] < 255);
    for (ink, x) in [("#000000", 0.2), ("#ffffff", 0.5)] {
        let brush = json!({"action":"paint","color":ink,"tip":"Pen","strokes":[
            {"points":[[x,0.3],[x,0.7]],"size":0.08,"restore":false}
        ]});
        let draw = command(&root, &output, &brush)?;
        output
            .layers
            .push(scene(draw["file"].as_str().unwrap()).layers.remove(0));
    }
    let corrected = output.render(&root, 100, 100, false)?;
    for x in 17..23 {
        assert_eq!(corrected[(x, 50)].0, [0, 0, 0, 255]);
    }
    for x in 47..53 {
        assert_eq!(corrected[(x, 50)].0, [255; 4]);
    }
    for x in 0..100 {
        assert_eq!(first[(x, 10)], corrected[(x, 10)]);
    }
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn a_transparent_hole_cannot_stand_in_for_a_selected_subject() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let mut original = RgbaImage::from_pixel(100, 100, Rgba([255; 4]));
    original[(50, 50)] = Rgba([0; 4]);
    let base = scene(&store(&root, &original)?);
    let req = json!({"action":"background","tolerance":0.5,"index":0,"strokes":[]});
    assert!(command(&root, &base, &req).is_err());
    assert_eq!(fs::read_dir(&root)?.count(), 1);
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn unchanged_and_mismatched_masks_leave_existing_files_untouched() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let mut base = scene(&store(
        &root,
        &RgbaImage::from_pixel(100, 100, Rgba([255; 4])),
    )?);
    let req = json!({"action":"mask", "index":0, "strokes":[
        {"points":[[0.5,0.5]],"size":0.15,"restore":true}
    ]});
    assert!(command(&root, &base, &req).is_err());
    base.layers[0].mask = Some(save_mask(&root, &GrayImage::new(100, 90))?);
    assert!(command(&root, &base, &req).is_err());
    assert_eq!(fs::read_dir(&root)?.count(), 2);
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn subject_cutout_uses_the_bundled_model_and_preserves_a_manual_mask() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let source = Path::new("../../apps/mobile/assets/aurora.png");
    fs::copy(source, root.join("aurora.png"))?;
    let mut base = scene("aurora.png");
    let mut prior = GrayImage::from_pixel(1024, 1536, Luma([255]));
    prior[(512, 768)] = Luma([0]);
    prior[(516, 768)] = Luma([104]);
    let original_mask = save_mask(&root, &prior)?;
    base.layers[0].mask = Some(original_mask.clone());
    let req = json!({"action":"subject","index":0,"strokes":[]});
    let output = command(&root, &base, &req)?;
    let path = root.join(output["file"].as_str().unwrap());
    let result = image::open(&path)?.into_luma8();
    assert_eq!(result.dimensions(), prior.dimensions());
    assert_eq!(
        image::image_dimensions(path.with_extension("preview.png"))?,
        (720, 1080)
    );
    assert_eq!(result[(512, 768)][0], 0);
    assert_eq!(result[(516, 768)][0], 104);
    assert!(result[(520, 768)][0] > 240);
    assert!(result[(5, 5)][0] < 15);
    assert_eq!(fs::read(source)?, fs::read(root.join("aurora.png"))?);
    assert_eq!(prior, image::open(root.join(original_mask))?.into_luma8());
    let masks = command(
        &root,
        &base,
        &json!({"action":"isolate","index":0,"strokes":[]}),
    )?;
    let load = |key: &str| -> Result<_> {
        Ok(image::open(root.join(masks[key].as_str().unwrap()))?.into_luma8())
    };
    let (fg, bg) = (load("foreground")?, load("background")?);
    assert!(fg
        .iter()
        .zip(bg.iter())
        .zip(prior.iter())
        .all(|((&a, &b), &p)| a.max(b) == p && a.min(b) == 0));
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn local_cutout_rejects_blank_and_hidden_layers_without_saving() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let blank = RgbaImage::from_pixel(19, 11, Rgba([100, 100, 100, 255]));
    let mut base = scene(&store(&root, &blank)?);
    let req = json!({"action":"subject","index":0,"strokes":[]});
    assert!(command(&root, &base, &req).is_err());
    base.layers[0].visible = false;
    assert!(command(&root, &base, &req).is_err());
    assert_eq!(fs::read_dir(&root)?.count(), 1);
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn brush_preferences_are_bounded_and_independent_of_project_history() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    assert_eq!(presets(&root, &json!({}))?, json!([]));
    let codes = json!(["Inkform/brush/1/{}"]);
    assert_eq!(presets(&root, &json!({"codes":codes}))?, codes);
    for invalid in [json!(["other"]), json!(vec!["Inkform/brush/1/{}"; 25])] {
        assert!(presets(&root, &json!({"codes":invalid})).is_err());
    }
    assert_eq!(presets(&root, &json!({}))?, codes);
    assert!(!root.join("studio.json").exists());
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn correction_ink_stays_editable_above_both_stencil_filters() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let art = RgbaImage::from_pixel(100, 100, Rgba([255; 4]));
    let mut base = scene(&store(&root, &art)?);
    let req = json!({"action":"paint","color":"#3f277b","tip":"Pen",
        "strokes":[{"points":[[0.5,0.5]],"restore":false,"size":0.2}]});
    let correction = command(&root, &base, &req)?;
    let mut overlay = base.layers[0].clone();
    overlay.file = correction["file"].as_str().unwrap().into();
    overlay.correction = true;
    base.layers.push(overlay);
    for style in ["transfer", "stencil"] {
        base.style = style.into();
        base.layers[1].visible = true;
        assert_eq!(
            base.render(&root, 100, 100, false)?[(50, 50)].0,
            [63, 39, 123, 255]
        );
        assert_eq!(
            base.render(&root, 50, 50, true)?[(25, 25)].0,
            [63, 39, 123, 255]
        );
        base.layers[1].visible = false;
        assert_eq!(base.render(&root, 100, 100, false)?[(50, 50)].0, [255; 4]);
    }
    assert_eq!(
        image::open(root.join(&base.layers[0].file))?.into_rgba8(),
        art
    );
    fs::remove_dir_all(root)?;
    Ok(())
}
