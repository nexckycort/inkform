use super::Wrap;
use image::{Rgba, RgbaImage};

#[test]
fn mesh_and_joint_round_trip_and_move_the_selected_knot() {
    let mut pins = [[0.; 2]; 9];
    pins[4] = [0.5, -1.];
    let shape = Wrap {
        mesh: Some(pins),
        ..Default::default()
    };
    let map = shape.projection(200., 400.).unwrap();
    let (x, y) = map.destination(0., 0.).unwrap();
    assert!((x - 11.).abs() < 0.0001 && (y + 44.).abs() < 0.0001);
    assert_eq!(map.destination(100., 200.), Some((100., 200.)));
    assert!(map.destination(110., 0.).is_none());
    let joint = Wrap {
        joint: 0.8,
        pivot: 0.4,
        ..Default::default()
    }
    .projection(200., 400.)
    .unwrap();
    let (x, y) = joint.destination(0., 52.).unwrap();
    assert!(x.abs() < 0.0001 && (y - 52.).abs() < 0.0001);
    assert!(joint.destination(0., 130.).unwrap().0 > 20.);
    let mesh = std::array::from_fn(|i| {
        [
            if i % 2 == 0 { 1. } else { -1. },
            if i % 3 == 0 { -1. } else { 1. },
        ]
    });
    let extreme = Wrap {
        mesh: Some(mesh),
        curve: 1.,
        joint: -0.7,
        pivot: 0.1,
        bend: 0.6,
        dome: 1.,
        taper: 1.,
        ..Default::default()
    };
    extreme.validate().unwrap();
    let combined = extreme.projection(200., 400.).unwrap();
    for ix in -15..=15 {
        for iy in -15..=15 {
            let (sx, sy) = (ix as f32 * 6.6, iy as f32 * 13.2);
            let (x, y) = combined.destination(sx, sy).unwrap();
            let (rx, ry) = combined.source(x, y).unwrap();
            assert!(
                (rx - sx).abs() < 0.06 && (ry - sy).abs() < 0.08,
                "{sx},{sy} -> {rx},{ry}"
            );
        }
    }
}

#[test]
fn rejects_invalid_mesh_and_surface_parameters() {
    for wrap in [
        Wrap {
            mesh: Some([[1.1, 0.]; 9]),
            ..Default::default()
        },
        Wrap {
            texture: f32::NAN,
            ..Default::default()
        },
        Wrap {
            age: -0.01,
            ..Default::default()
        },
        Wrap {
            occlusion: 1.1,
            ..Default::default()
        },
        Wrap {
            skin: -0.01,
            ..Default::default()
        },
        Wrap {
            cover: 1.01,
            ..Default::default()
        },
        Wrap {
            joint: 2.,
            ..Default::default()
        },
        Wrap {
            pivot: f32::INFINITY,
            ..Default::default()
        },
    ] {
        assert!(wrap.validate().is_err());
    }
}

#[test]
fn texture_uses_local_luminance_and_fading_preserves_paper() {
    let photo = RgbaImage::from_pixel(21, 21, Rgba([154, 96, 68, 255]));
    assert!(Wrap::default().surface(&photo, 0., 0.).is_none());
    let skin = Wrap {
        texture: 1.,
        ..Default::default()
    }
    .surface(&photo, 0., 0.)
    .unwrap();
    let mut dark = Rgba([0, 0, 0, 255]);
    let mut light = dark;
    skin.apply_at(&mut light, &Rgba([192, 137, 119, 255]), 0, 0);
    skin.apply_at(&mut dark, &Rgba([121, 68, 41, 255]), 0, 0);
    assert!(light[3] < dark[3]);
    let age = Wrap {
        age: 1.,
        ..Default::default()
    }
    .surface(&photo, 0., 0.)
    .unwrap();
    let mut ink = Rgba([0, 0, 0, 255]);
    age.apply_at(&mut ink, &photo[(0, 0)], 0, 0);
    assert!(ink[0] > 0 && ink[0] < ink[2] && ink[3] < 160);
    let mut white = Rgba([255; 4]);
    age.apply_at(&mut white, &photo[(0, 0)], 0, 0);
    assert_eq!(&white.0[..3], &[255; 3]);
}

#[test]
fn occlusion_protects_fabric_and_keeps_different_skin_tones() {
    for tone in [
        [76, 44, 29, 255],
        [216, 153, 136, 255],
        [248, 215, 201, 255],
    ] {
        let photo = RgbaImage::from_pixel(17, 17, Rgba(tone));
        let skin = Wrap {
            occlusion: 1.,
            ..Default::default()
        }
        .surface(&photo, 0., 0.)
        .unwrap();
        let mut ink = Rgba([28, 28, 28, 245]);
        skin.apply_at(&mut ink, &photo[(0, 0)], 0, 0);
        assert_eq!(ink[3], 245);
        skin.apply_at(&mut ink, &Rgba([42, 79, 162, 255]), 0, 0);
        assert_eq!(ink[3], 0);
    }
}

#[test]
fn fit_uses_skin_and_contour_continuity_and_preserves_manual_adjustments() {
    let fit = |color, height: i32| {
        let photo = RgbaImage::from_fn(260, 260, |x, y| {
            if (x as i32 - 130).abs() < 45 && (y as i32 - 130).abs() < height {
                Rgba(color)
            } else {
                Rgba([22, 26, 28, 255])
            }
        });
        let wrap = Wrap {
            age: 0.4,
            texture: 0.45,
            pivot: 0.24,
            mesh: Some([[0.08, 0.2]; 9]),
            ..Default::default()
        };
        crate::fit::estimate(&photo, (100, 180), [0., 0.], 0., wrap)
    };
    assert!(fit([39, 95, 199, 255], 119).is_err());
    assert!(fit([191, 152, 118, 255], 43).is_err());
    for color in [[76, 42, 29, 255], [221, 172, 156, 255]] {
        let result = fit(color, 119).unwrap();
        let wrap: Wrap = serde_json::from_value(result["wrap"].clone()).unwrap();
        assert_eq!(wrap.texture, 0.45);
        assert_eq!(wrap.mesh.unwrap()[4], [0.08, 0.2]);
        assert_eq!(wrap.curve, 0.82);
    }
}

#[test]
fn automatic_mask_isolates_the_nearest_skin_region_and_excludes_transparency() {
    for color in [
        [76, 42, 29, 255],
        [222, 172, 156, 255],
        [248, 215, 201, 255],
    ] {
        let photo = RgbaImage::from_fn(600, 300, |x, _| match x {
            0..=139 | 200..=400 => Rgba(color),
            401..=460 => Rgba([color[0], color[1], color[2], 0]),
            _ => Rgba([40, 70, 170, 255]),
        });
        let surface = Wrap {
            skin: 1.,
            ..Default::default()
        }
        .surface(&photo, 0., 0.)
        .unwrap();
        for (x, expected) in [(30, 0), (165, 0), (300, 255), (430, 0), (590, 0)] {
            let mut ink = Rgba([20, 20, 20, 255]);
            surface.apply_at(&mut ink, &photo[(x, 150)], x, 150);
            assert_eq!(ink[3], expected);
        }
    }
}

#[test]
fn cover_up_targets_enclosed_ink_and_preserves_light_artwork_show_through() {
    let old = Rgba([25, 23, 29, 255]);
    let skin = Rgba([188, 125, 99, 255]);
    let photo = RgbaImage::from_fn(60, 60, |x, y| {
        if !(10..50).contains(&x) || (25..35).contains(&x) && (25..35).contains(&y) {
            old
        } else {
            skin
        }
    });
    let apply = |cover, x, value| {
        let surface = Wrap {
            skin: 1.,
            cover,
            ..Default::default()
        }
        .surface(&photo, 0., 0.)
        .unwrap();
        let mut p = Rgba([value, value, value, 255]);
        let substrate = surface.apply_at(&mut p, &photo[(x, 30)], x, 30);
        (p[3], substrate)
    };
    assert_eq!(apply(0., 30, 32), (0, old));
    assert_eq!(apply(1., 5, 32), (0, old));
    assert_eq!(apply(1., 20, 32), (255, skin));
    let (dark, lifted) = apply(1., 30, 32);
    let (light, original) = apply(1., 30, 255);
    assert!(dark > light && lifted[0] > old[0] && lifted[0] < skin[0]);
    assert_eq!(original, old);
    assert!((100..130).contains(&apply(0.5, 30, 32).0));
}

#[test]
fn auto_fit_finds_off_center_skin_and_infers_curvature_from_relative_shading() {
    let fit = |shadow: f32, curve| {
        let photo = RgbaImage::from_fn(320, 320, |x, _| {
            let u = (x as f32 - 78.) / 46.;
            if u.abs() > 1. {
                return Rgba([22, 26, 28, 255]);
            }
            let exposure = 1. - shadow * u * u;
            Rgba([
                (200. * exposure) as u8,
                (160. * exposure) as u8,
                (130. * exposure) as u8,
                255,
            ])
        });
        let result = crate::fit::estimate(
            &photo,
            (100, 180),
            [0., 0.],
            0.,
            Wrap {
                curve,
                ..Default::default()
            },
        )
        .unwrap();
        assert!((result["x"].as_f64().unwrap() + 0.256).abs() < 0.015);
        let wrap: Wrap = serde_json::from_value(result["wrap"].clone()).unwrap();
        wrap.curve
    };
    assert_eq!(fit(0., 0.), 0.82);
    assert!(fit(0.4, 0.) > fit(0.1, 0.) + 0.15);
    assert_eq!(fit(0.4, 0.35), 0.35);
}

#[test]
fn cover_up_matches_export_and_leaves_unprinted_areas_untouched() -> crate::Result<()> {
    use crate::{command, id, preview, store};
    use serde_json::json;
    use std::fs;
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let photo = RgbaImage::from_fn(80, 80, |x, y| {
        if (30..50).contains(&x) && (30..50).contains(&y) {
            Rgba([28, 30, 34, 255])
        } else {
            Rgba([203, 151, 118, 255])
        }
    });
    let design = RgbaImage::from_fn(80, 80, |x, _| match x {
        0..=37 => Rgba([68, 68, 68, 0]),
        38..=42 => Rgba([68, 68, 68, 255]),
        _ => Rgba([255; 4]),
    });
    let scene = json!({
        "width":80,"height":80,"angle":[0,0],"style":"original","contrast":0,"lights":[],
        "layers":[
            {"file":store(&dir,&photo)?,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true},
            {"file":store(&dir,&design)?,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true,
            "ink":true,"wrap":Wrap{skin:1.,cover:1.,..Default::default()}}
        ]
    });
    let mut buffer = vec![0; 80 * 80 * 4];
    preview(
        &dir,
        &json!({"scene":scene,"w":80,"h":80,"draft":false}).to_string(),
        &mut buffer,
    )?;
    let result = command(&dir, &json!({"op":"export","scene":scene}).to_string())?;
    let export = image::open(result["path"].as_str().unwrap())?.into_rgba8();
    assert_eq!(export.as_raw(), &buffer);
    assert_eq!(export[(34, 40)], photo[(34, 40)]);
    assert_eq!(export[(45, 40)], photo[(45, 40)]);
    assert!(export[(40, 40)][0] > photo[(40, 40)][0]);
    fs::remove_dir_all(dir)?;
    Ok(())
}
