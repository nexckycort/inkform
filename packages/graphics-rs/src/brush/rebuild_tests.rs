use super::{elements, fill, people};
use crate::{command, id, store, Result};
use image::{GrayImage, Luma, Rgba, RgbaImage};
use serde_json::json;
use std::fs;

fn stripes(w: u32, h: u32) -> RgbaImage {
    RgbaImage::from_fn(w, h, |x, _| {
        if x / 6 % 2 == 0 {
            Rgba([210, 160, 130, 255])
        } else {
            Rgba([120, 80, 60, 255])
        }
    })
}

#[test]
fn fill_continues_texture_and_leaves_other_pixels_untouched() -> Result<()> {
    let original = stripes(240, 180);
    let mut damaged = original.clone();
    let hole = GrayImage::from_fn(240, 180, |x, y| {
        Luma([if (90..130).contains(&x) && (70..110).contains(&y) {
            255
        } else {
            0
        }])
    });
    for (pixel, mark) in damaged.pixels_mut().zip(hole.pixels()) {
        if mark[0] > 0 {
            *pixel = Rgba([0, 255, 0, 255]);
        }
    }
    fill::fill(&mut damaged, &hole)?;
    let mut error = 0u32;
    for ((a, b), mark) in damaged.pixels().zip(original.pixels()).zip(hole.pixels()) {
        if mark[0] == 0 {
            assert_eq!(a, b);
        } else {
            error += u32::from(a[0].abs_diff(b[0]));
        }
    }
    assert!(error / 1600 < 12, "mean error {}", error / 1600);
    let full = GrayImage::from_pixel(240, 180, Luma([255]));
    assert!(fill::fill(&mut damaged, &full).is_err());
    assert!(fill::fill(&mut damaged, &GrayImage::new(240, 180)).is_err());
    Ok(())
}

#[test]
fn elements_follow_reading_order_and_respect_existing_masks() -> Result<()> {
    let boxes = [(10, 10), (70, 14), (12, 70), (72, 72)];
    let sheet = RgbaImage::from_fn(120, 120, |x, y| {
        let inside =
            |&(bx, by): &(u32, u32)| (bx..bx + 24).contains(&x) && (by..by + 24).contains(&y);
        if boxes.iter().any(inside) {
            Rgba([20, 20, 20, 255])
        } else {
            Rgba([255; 4])
        }
    });
    let mut mask = GrayImage::from_pixel(120, 120, Luma([255]));
    let parts = elements::separate(&sheet, &mask, 8)?;
    assert_eq!(parts.len(), 4);
    for (i, &(x, y)) in boxes.iter().enumerate() {
        for (j, part) in parts.iter().enumerate() {
            assert_eq!(part[(x + 12, y + 12)][0], if i == j { 255 } else { 0 });
        }
    }
    assert!(parts.iter().all(|part| part[(50, 50)][0] == 0));
    let merged = elements::separate(&sheet, &mask, 2)?;
    assert_eq!(merged.len(), 2);
    for (x, y) in boxes {
        assert_eq!(
            merged
                .iter()
                .filter(|p| p[(x + 12, y + 12)][0] == 255)
                .count(),
            1
        );
    }
    for (x, y, p) in mask.enumerate_pixels_mut() {
        if x < 60 || y < 60 {
            p[0] = 0;
        }
    }
    assert!(elements::separate(&sheet, &mask, 8).is_err());
    Ok(())
}

#[test]
fn skin_model_loads_and_rejects_photos_without_people() {
    let error = people::skin(&stripes(64, 64)).unwrap_err().to_string();
    assert!(error.starts_with("No bare skin found"), "{error}");
}

#[test]
fn skin_mask_hides_ink_on_a_photo_and_keeps_the_flat_design_complete() -> Result<()> {
    let root = std::env::temp_dir().join(id());
    fs::create_dir_all(&root)?;
    let photo = store(
        &root,
        &RgbaImage::from_pixel(40, 40, Rgba([200, 150, 120, 255])),
    )?;
    let design = store(
        &root,
        &RgbaImage::from_pixel(40, 40, Rgba([10, 10, 10, 255])),
    )?;
    let mask = store(
        &root,
        &RgbaImage::from_fn(20, 20, |x, _| {
            let v = if x < 10 { 255 } else { 0 };
            Rgba([v, v, v, 255])
        }),
    )?;
    let layer = |file: &str| json!({"file":file,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true});
    let mut ink = layer(&design);
    ink["skinMask"] = json!(mask);
    let export = |layers| -> Result<RgbaImage> {
        let scene = json!({"width":40,"height":40,"angle":[0,0],"style":"original",
            "contrast":0,"lights":[],"layers":layers});
        let result = command(&root, &json!({"op":"export","scene":scene}).to_string())?;
        Ok(image::open(result["path"].as_str().unwrap())?.into_rgba8())
    };
    let placed = export(json!([layer(&photo), ink]))?;
    assert_eq!(placed[(5, 20)], Rgba([10, 10, 10, 255]));
    assert_eq!(placed[(35, 20)], Rgba([200, 150, 120, 255]));
    let mut reference = layer(&photo);
    reference["reference"] = json!(true);
    for layers in [json!([ink]), json!([reference, ink])] {
        assert_eq!(export(layers)?[(35, 20)], Rgba([10, 10, 10, 255]));
    }
    fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn fill_keeps_lit_skin_apart_from_a_similar_wall() -> Result<()> {
    let truth = RgbaImage::from_fn(240, 200, |x, y| {
        let grain = ((x * 7 + y * 13) % 11) as f32 - 5.;
        let light = 1.2 - 0.5 * y as f32 / 200.;
        let tone = if x < 70 {
            [112., 70., 66.]
        } else {
            [104., 82., 58.]
        };
        let [r, g, b] = tone.map(|c: f32| (c * light + grain) as u8);
        Rgba([r, g, b, 255])
    });
    let hole = GrayImage::from_fn(240, 200, |x, y| {
        let (dx, dy) = (x as f32 - 150., y as f32 - 100.);
        Luma([if dx * dx + dy * dy < 1600. { 255 } else { 0 }])
    });
    let mut image = truth.clone();
    for (p, m) in image.pixels_mut().zip(hole.pixels()) {
        if m[0] > 0 {
            *p = Rgba([0, 0, 0, 255]);
        }
    }
    fill::fill(&mut image, &hole)?;
    let mut worst = 0f32;
    for y in (64..136).step_by(8) {
        for x in (114..186).step_by(8) {
            for c in 0..3 {
                let mean = |image: &RgbaImage| {
                    (0..64)
                        .map(|i| f32::from(image[(x + i % 8, y + i / 8)][c]))
                        .sum::<f32>()
                        / 64.
                };
                worst = worst.max((mean(&image) - mean(&truth)).abs());
            }
        }
    }
    assert!(worst < 14., "tone drifted by {worst}");
    Ok(())
}

#[test]
fn fill_does_not_smudge_a_line_cut_by_the_selection() -> Result<()> {
    let mut image = RgbaImage::from_fn(300, 240, |x, y| {
        let (dx, dy) = (x as f32 - 150., y as f32 - 100.);
        let ring = ((dx * dx + dy * dy).sqrt() - 40.).abs() < 3.;
        Rgba(if ring { [0, 0, 0, 255] } else { [255; 4] })
    });
    let hole = GrayImage::from_fn(300, 240, |x, y| {
        let inside = (95..205).contains(&x) && (90..170).contains(&y);
        Luma([if inside { 255 } else { 0 }])
    });
    fill::fill(&mut image, &hole)?;
    let gray = (110..190)
        .flat_map(|x| (115..165).map(move |y| (x, y)))
        .filter(|&p| image[p][0] < 235)
        .count();
    assert!(gray < 40, "{gray} smudged pixels");
    Ok(())
}

/// Writes results for local photos. `INKFORM_PROBE=dir cargo test --release probe -- --ignored`
#[test]
#[ignore]
fn probe() -> Result<()> {
    let dir = std::env::var("INKFORM_PROBE")?;
    for entry in fs::read_dir(&dir)? {
        let path = entry?.path();
        let name = path.file_stem().unwrap().to_string_lossy().into_owned();
        if name.starts_with("out-") {
            continue;
        }
        let photo = image::open(&path)?.into_rgba8();
        let (w, h) = photo.dimensions();
        let start = std::time::Instant::now();
        let mut view = photo.clone();
        if let Ok(mask) = people::skin(&photo) {
            for (p, m) in view.pixels_mut().zip(mask.pixels()) {
                p[1] = p[1].max(255 - m[0]);
            }
        }
        let skin = start.elapsed();
        let hole = GrayImage::from_fn(w, h, |x, y| {
            let dx = x as f32 / w as f32 - 0.5;
            let dy = y as f32 / h as f32 - 0.5;
            Luma([if dx * dx + dy * dy < 0.012 { 255 } else { 0 }])
        });
        let start = std::time::Instant::now();
        let mut filled = photo.clone();
        fill::fill(&mut filled, &hole)?;
        println!("{name} {w}x{h} skin {skin:?} fill {:?}", start.elapsed());
        view.save(format!("{dir}/out-{name}-skin.png"))?;
        filled.save(format!("{dir}/out-{name}-fill.png"))?;
    }
    Ok(())
}
