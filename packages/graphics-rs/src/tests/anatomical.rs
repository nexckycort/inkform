use super::*;
use crate::wrap::Wrap;

#[test]
fn cylinder_preserves_center_and_foreshortens_edges() {
    assert!(Wrap::default().projection(200., 200.).is_none());
    let shape = Wrap {
        curve: 1.,
        ..Wrap::default()
    };
    let map = shape.projection(200., 200.).unwrap();
    assert_eq!(map.source(0., 0.), Some((0., 0.)));
    assert!(map.source(70., 0.).is_none());
    let center = map.source(10., 0.).unwrap().0;
    let edge = map.source(66., 0.).unwrap().0 - map.source(56., 0.).unwrap().0;
    assert!(edge > center * 1.8);
    let mut prior = -101.;
    for i in -100..=100 {
        let x = i as f32 * 0.995;
        let projected = (x * 1.46 / 100.).sin() / 1.46 * 100.;
        let (u, v) = map.source(projected, 20.).unwrap();
        assert!((u - x).abs() < 0.01 && u > prior);
        assert!((v - 20.).abs() < 0.001);
        prior = u;
    }
}

#[test]
fn taper_bend_and_dome_are_independent() {
    let project = |shape: Wrap| shape.projection(200., 200.).unwrap();
    let taper = project(Wrap {
        taper: 1.,
        ..Wrap::default()
    });
    assert!(taper.source(80., -80.).is_some());
    assert!(taper.source(80., 80.).is_none());
    let bend = project(Wrap {
        bend: -1.,
        ..Wrap::default()
    });
    assert_eq!(bend.source(0., 0.), Some((0., 0.)));
    assert!(bend.source(-110., 70.).is_some());
    assert!(bend.source(90., 70.).is_none());
    let dome = project(Wrap {
        dome: 1.,
        ..Wrap::default()
    });
    assert!(dome.source(0., 95.).is_some());
    assert!(dome.source(95., 0.).is_some());
    assert!(dome.source(85., 85.).is_none());
    for invalid in [
        Wrap {
            curve: 1.1,
            ..Wrap::default()
        },
        Wrap {
            bend: -1.1,
            ..Wrap::default()
        },
        Wrap {
            dome: -1.,
            ..Wrap::default()
        },
    ] {
        assert!(invalid.validate().is_err());
    }
}

fn limb(angle: f32, offset: f32, bend: f32) -> RgbaImage {
    let (sin, cos) = angle.to_radians().sin_cos();
    RgbaImage::from_fn(420, 420, |x, y| {
        let (dx, dy) = (x as f32 - 210., y as f32 - 210.);
        let u = dx * cos + dy * sin - offset;
        let v = -dx * sin + dy * cos;
        let across = (u - bend * v * v / 22500.) / (76. - 0.17 * v);
        if across.abs() > 1. {
            return Rgba([29, 32, 38, 255]);
        }
        let l = 0.62 + 0.38 * (1. - across * across).sqrt();
        Rgba([(222. * l) as u8, (167. * l) as u8, (132. * l) as u8, 255])
    })
}

#[test]
fn fit_recovers_rotated_tapered_contours_and_rejects_blank_photos() -> Result<()> {
    for (angle, offset, bend) in [
        (0., 0., 0.),
        (20., 8., 12.),
        (-36., -10., 8.),
        (65., 16., 18.),
        (-87., 0., 0.),
        (12., 0., 0.),
        (28., 18., -10.),
    ] {
        let fit = fit::estimate(
            &limb(angle, offset, bend),
            (200, 300),
            [0., 0.],
            0.,
            Wrap::default(),
        )?;
        let actual = fit["rotation"].as_f64().unwrap();
        assert!((actual - angle as f64).abs() < 1.0, "{angle} -> {actual}");
        let shape: Wrap = serde_json::from_value(fit["wrap"].clone())?;
        assert!(shape.taper > 0.45 && shape.taper < 0.75);
        if bend != 0. {
            assert_eq!(bend.signum(), shape.bend.signum());
        }
        shape.validate()?;
    }
    let blank = RgbaImage::from_pixel(160, 160, Rgba([120, 76, 60, 255]));
    assert!(fit::estimate(&blank, (100, 200), [0., 0.], 0., Wrap::default()).is_err());
    Ok(())
}

#[test]
fn auto_fit_ignores_foreground_and_wrap_survives_preview_and_export() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let skin = limb(20., 8., 12.);
    let mut state = scene(&store(&dir, &skin)?, 420, 420);
    let design = RgbaImage::from_fn(200, 300, |x, y| {
        Rgba([x as u8, 0, 0, if y < 40 { 0 } else { 215 }])
    });
    let mut top = state["layers"][0].clone();
    top["file"] = json!(store(&dir, &design)?);
    top["ink"] = json!(true);
    top["flip"] = json!(true);
    state["layers"].as_array_mut().unwrap().push(top);
    let request = |index| json!({"op":"fitWrap","scene":state,"index":index}).to_string();
    assert!(command(&dir, &request(0)).is_err());
    assert!(command(&dir, &request(2)).is_err());
    let fit = command(&dir, &request(1))?;
    assert!((fit["rotation"].as_f64().unwrap() - 20.).abs() < 1.);
    state["layers"][1]
        .as_object_mut()
        .unwrap()
        .extend(fit.as_object().unwrap().clone());
    let mut buffer = vec![0; 420 * 420 * 4];
    preview(
        &dir,
        &json!({"scene":state,"w":420,"h":420,"draft":false}).to_string(),
        &mut buffer,
    )?;
    let export = command(&dir, &json!({"op":"export","scene":state}).to_string())?;
    let image = image::open(export["path"].as_str().unwrap())?.into_rgba8();
    assert_eq!(image.as_raw(), &buffer);
    assert_ne!(image[(210, 210)], skin[(210, 210)]);
    for (x, y, px) in skin.enumerate_pixels() {
        if px[0] == 29 {
            assert_eq!(image[(x, y)], *px);
        }
    }
    let paper = json!({"paper":"A4","axis":"width","millimeters":120,"mirror":false});
    let pdf = command(
        &dir,
        &json!({"op":"export","scene":state,"print":paper}).to_string(),
    )?;
    assert!(fs::read(pdf["path"].as_str().unwrap())?.starts_with(b"%PDF-"));
    state["layers"][1]["wrap"]["curve"] = json!(2.);
    assert!(command(&dir, &json!({"op":"export","scene":state}).to_string()).is_err());
    fs::remove_dir_all(dir)?;
    Ok(())
}

#[test]
fn small_photo_exports_sample_the_full_design_even_if_a_preview_exists() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let design = store(
        &dir,
        &RgbaImage::from_pixel(1200, 80, Rgba([60, 30, 20, 255])),
    )?;
    RgbaImage::from_pixel(1080, 72, Rgba([255; 4]))
        .save(dir.join(&design).with_extension("preview.png"))?;
    let mut state = scene(&design, 100, 100);
    state["layers"][0]["wrap"] = json!({"curve":1,"dome":0,"bend":0,"taper":0});
    let export = command(&dir, &json!({"op":"export","scene":state}).to_string())?;
    let image = image::open(export["path"].as_str().unwrap())?.into_rgba8();
    assert_eq!(image[(50, 50)].0, [60, 30, 20, 255]);
    fs::remove_dir_all(dir)?;
    Ok(())
}
