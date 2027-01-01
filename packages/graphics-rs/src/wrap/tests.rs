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
    skin.apply(&mut light, &Rgba([192, 137, 119, 255]));
    skin.apply(&mut dark, &Rgba([121, 68, 41, 255]));
    assert!(light[3] < dark[3]);
    let age = Wrap {
        age: 1.,
        ..Default::default()
    }
    .surface(&photo, 0., 0.)
    .unwrap();
    let mut ink = Rgba([0, 0, 0, 255]);
    age.apply(&mut ink, &photo[(0, 0)]);
    assert!(ink[0] > 0 && ink[0] < ink[2] && ink[3] < 160);
    let mut white = Rgba([255; 4]);
    age.apply(&mut white, &photo[(0, 0)]);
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
        skin.apply(&mut ink, &photo[(0, 0)]);
        assert_eq!(ink[3], 245);
        skin.apply(&mut ink, &Rgba([42, 79, 162, 255]));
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
