use super::*;
use crate::{
    command, id,
    stencil::{Pass, Stencil},
    store,
};
use image::Rgba;
use serde_json::json;
use std::fs;

fn spec() -> Value {
    json!({"paper":"A4","axis":"width","millimeters":25.4,"mirror":true})
}
fn drawing() -> RgbaImage {
    RgbaImage::from_fn(254, 127, |x, y| {
        if x == 44 || (x > 120 && x < 240 && y > 30 && y < 80) {
            Rgba([0, 0, 0, 255])
        } else {
            Rgba([255; 4])
        }
    })
}

#[test]
fn a_single_centerline_calibrates_even_and_odd_source_pixel_widths() -> Result<()> {
    let art = drawing();
    let settings: Stencil =
        serde_json::from_value(json!({"detail":0.6,"weight":0.8,"shade":0.6,"subject":"Drawing"}))?;
    for diameter in [1, 2, 3, 4, 7, 12] {
        let mut image = art.clone();
        settings.draw(&mut image, Pass::Outline, Some(diameter as f32))?;
        assert_eq!((0..80).filter(|&x| ink(&image, x, 50)).count(), diameter);
    }
    Ok(())
}

#[test]
fn patterns_follow_centerlines_and_separated_passes_recombine() -> Result<()> {
    let art = drawing();
    let mut counts = Vec::new();
    for kind in ["Solid", "Dash", "Dot"] {
        let settings: Stencil = serde_json::from_value(
            json!({"detail":0.6,"weight":0.,"shade":0.8,"pattern":kind,"subject":"Drawing"}),
        )?;
        let render = |pass| -> Result<RgbaImage> {
            let mut img = art.clone();
            settings.draw(&mut img, pass, None)?;
            Ok(img)
        };
        let lines = render(Pass::Outline)?;
        let shadows = render(Pass::Shadows)?;
        let combined = render(Pass::Complete)?;
        counts.push((0..127).filter(|&y| ink(&lines, 44, y)).count());
        assert!(shadows.pixels().any(|p| p[0] < 100));
        for (x, y, pixel) in combined.enumerate_pixels() {
            assert_eq!(pixel[0], lines[(x, y)][0].min(shadows[(x, y)][0]));
        }
    }
    assert_eq!(counts[0], 127);
    assert!(counts[0] > counts[1] && counts[1] > counts[2] && counts[2] > 0);
    Ok(())
}

#[test]
fn svg_has_closed_rings_isolated_marks_mirroring_and_mm_dimensions() -> Result<()> {
    let mut spec = spec();
    spec["format"] = json!("svg");
    spec["crop"] = json!({"x":1,"y":1,"width":5,"height":5});
    let layout = plan(&spec, 7, 7)?;
    let mut art = RgbaImage::from_pixel(7, 7, Rgba([255; 4]));
    assert!(vector::trace(&layout, &art).is_err());
    for y in 1..4 {
        for x in 1..4 {
            if (x, y) != (2, 2) {
                art[(x, y)] = Rgba([0, 0, 0, 255]);
            }
        }
    }
    art[(4, 4)] = Rgba([0, 0, 0, 255]);
    art[(0, 6)] = Rgba([0, 0, 0, 255]);
    let svg = vector::trace(&layout, &art)?;
    assert!(svg.contains("25.4000mm") && svg.contains("translate(5 0) scale(-1 1)"));
    assert!(svg.contains("M0 0H3V3H0Z"));
    assert_eq!(svg.matches('Z').count(), 3);
    assert!(!svg.contains("<image"));
    Ok(())
}

#[test]
fn paper_profiles_and_incompatible_layout_options_are_validated() -> Result<()> {
    for (paper, width, height) in [
        ("A3", 297., 420.),
        ("Legal", 215.9, 355.6),
        ("Tabloid", 279.4, 431.8),
    ] {
        let mut options = spec();
        options["paper"] = json!(paper);
        let layout = plan(&options, 1000, 500)?;
        assert_eq!((layout.paper_width, layout.paper_height), (width, height));
    }
    for key in ["thermal", "strokeMm"] {
        let mut options = spec();
        options[key] = json!(500);
        assert!(plan(&options, 1000, 500).is_err());
    }
    let mut options = spec();
    options["proofs"] = json!(true);
    options["millimeters"] = json!(177);
    assert!(plan(&options, 500, 500).is_err());
    options["millimeters"] = json!(80);
    assert!(plan(&options, 500, 500)?.proof_axis.is_some());
    options["thermal"] = json!(203);
    assert!(plan(&options, 500, 500).is_err());
    Ok(())
}

#[test]
fn native_export_thermal_separations_size_proof_and_vector_file() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let file = store(&root, &drawing())?;
    let state = json!({"width":254,"height":127,"angle":[0,0],"style":"transfer","contrast":0,"lights":[],
        "stencil":{"subject":"Drawing","detail":0.5,"weight":0.2,"shade":0.6},
        "layers":[{"file":file,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}]});
    let export = |options: Value| -> Result<String> {
        let req = json!({"scene":state,"op":"export","print":options});
        let path = command(&root, &req.to_string())?;
        let bytes = fs::read(path["path"].as_str().unwrap())?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    };
    for dpi in [203, 300] {
        let mut options = spec();
        options["thermal"] = json!(dpi);
        options["separate"] = json!(true);
        options["strokeMm"] = json!(0.35);
        let pdf = export(options)?;
        assert_eq!(pdf.matches("/BitsPerComponent 1").count(), 3);
        assert_eq!(pdf.matches(&format!("/Width {dpi}")).count(), 3);
        assert_eq!(pdf.matches("/Art Do").count(), 3);
        assert!(pdf.contains("Outline") && pdf.contains("Details") && pdf.contains("Shadows"));
    }
    let mut options = spec();
    options["proofs"] = json!(true);
    let proof = export(options)?;
    assert_eq!(proof.matches("/Art Do").count(), 3);
    assert_eq!(proof.matches("/Subtype /Image").count(), 1);
    assert!(proof.contains("100%, 85%, 70%"));
    let mut options = spec();
    options["format"] = json!("svg");
    assert!(export(options)?.starts_with("<svg"));
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn separate_details_retain_low_contrast_strokes_without_duplicates() -> Result<()> {
    let art = RgbaImage::from_fn(31, 31, |x, _| {
        if x == 7 {
            Rgba([120, 120, 120, 255])
        } else if x == 15 {
            Rgba([0, 0, 0, 255])
        } else {
            Rgba([255; 4])
        }
    });
    let settings: Stencil =
        serde_json::from_value(json!({"detail":0.75,"weight":0.,"shade":0.4,"subject":"Drawing"}))?;
    let mut major = art.clone();
    let mut lines = art;
    settings.draw(&mut major, Pass::Major, None)?;
    settings.draw(&mut lines, Pass::Outline, None)?;
    let mut details = major.pixels().map(|p| p[0]).collect::<Vec<_>>();
    let original = lines.clone();
    output::split_details(&mut lines, &mut details);
    assert_eq!(details[7], 0);
    assert_eq!(details[15], 255);
    assert!(ink(&lines, 15, 0) && !ink(&lines, 7, 0));
    for ((line, detail), full) in lines.pixels().zip(details).zip(original.pixels()) {
        assert!(line[0] == 255 || detail == 255);
        assert_eq!(line[0].min(detail), full[0]);
    }
    Ok(())
}
