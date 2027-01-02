use super::*;
use crate::light::Surface;

const WHITE: [f32; 3] = [1.; 3];

fn aurora(lights: Value) -> Result<RgbaImage> {
    flash(lights, false)?.render(Path::new("../../apps/mobile/assets"), 400, 600, false)
}

fn flash(lights: Value, backdrop: bool) -> Result<Scene> {
    let mut state = scene("aurora.png", 1024, 1536);
    state["lights"] = lights;
    state["backdrop"] = json!(backdrop);
    Ok(serde_json::from_value(state)?)
}

fn lamp(x: f32, y: f32, z: f32, color: [f32; 3]) -> Value {
    json!([{"x":x,"y":y,"z":z,"power":0.95,"color":color}])
}

fn brightness(image: &RgbaImage, [x, y, w, h]: [u32; 4]) -> f32 {
    let area = (x..x + w).flat_map(|x| (y..y + h).map(move |y| (x, y)));
    area.map(|p| image[p].0[..3].iter().map(|&c| c as f32).sum::<f32>())
        .sum::<f32>()
        / (w * h * 3) as f32
}

#[test]
fn depth_separates_the_subject_without_a_frame_at_the_border() -> Result<()> {
    let surface = Surface::load(Path::new("../../apps/mobile/assets/aurora.png"))?;
    assert!(surface.at(0.5, 0.67) > surface.at(0.5, 0.3) + 0.2);
    assert!(surface.at(0.45, 0.3) > surface.at(0.04, 0.04) + 0.2);
    for i in 1..20 {
        let t = i as f32 / 20.;
        for (edge, inside) in [
            ((t, 0.), (t, 0.03)),
            ((t, 1.), (t, 0.97)),
            ((0., t), (0.03, t)),
            ((1., t), (0.97, t)),
        ] {
            let gap = surface.at(edge.0, edge.1) - surface.at(inside.0, inside.1);
            assert!(gap.abs() < 0.12, "frame at {edge:?}: {gap}");
        }
    }
    Ok(())
}

#[test]
fn lamps_follow_their_position_and_leave_paper_white() -> Result<()> {
    let left_cheek = [165, 185, 30, 40];
    let right_rose = [275, 385, 25, 30];
    let left = aurora(lamp(-0.8, -0.1, 0.1, WHITE))?;
    let right = aurora(lamp(0.8, -0.1, 0.1, WHITE))?;
    let front = aurora(lamp(0., -0.1, 1., WHITE))?;
    let behind = aurora(lamp(0., -0.1, -1., WHITE))?;
    assert!(brightness(&left, left_cheek) > brightness(&right, left_cheek) * 1.1);
    assert!(brightness(&right, right_rose) > brightness(&left, right_rose) * 1.1);
    assert!(brightness(&front, left_cheek) > brightness(&behind, left_cheek) * 1.2);
    for image in [&left, &right, &front, &behind] {
        assert!(brightness(image, [5, 5, 20, 20]) > 250.);
        assert!(brightness(image, [360, 570, 20, 20]) > 250.);
    }
    Ok(())
}

#[test]
fn fine_marks_do_not_gain_colored_edges() -> Result<()> {
    let root = Path::new("../../apps/mobile/assets");
    let lights = json!([
        {"x":-0.87,"y":-0.33,"z":0.36,"power":0.94,"color":[0.2,0.9,0.83]},
        {"x":0.91,"y":0.16,"z":0.38,"power":0.92,"color":[1.,0.7,0.33]}
    ]);
    let source = aurora(json!([]))?;
    for target in ["scene", "layer"] {
        let mut state = scene("aurora.png", 1024, 1536);
        if target == "scene" {
            state["lights"] = lights.clone();
        } else {
            state["layers"][0]["lights"] = lights.clone();
        }
        let scene: Scene = serde_json::from_value(state)?;
        let lit = scene.render(root, 400, 600, false)?;
        assert_ne!(lit[(165, 200)], source[(165, 200)]);
        let tint = |x: u32, y: u32| {
            let gain =
                |c: usize| (f32::from(lit[(x, y)][c]) + 1.) / (f32::from(source[(x, y)][c]) + 1.);
            (gain(0) / gain(1)).ln()
        };
        // The cracks on this cheek gained opposite colors on each side in the old renderer.
        for y in 140..215 {
            for x in 140..211 {
                if source[(x, y)][0].min(source[(x + 4, y)][0]) > 60 {
                    let jump = (tint(x, y) - tint(x + 4, y)).abs();
                    assert!(jump < 0.6, "{target} at {x},{y}: {jump}");
                }
            }
        }
    }
    Ok(())
}

#[test]
fn skin_and_fit_read_the_photo_without_its_lamps() -> Result<()> {
    let root = Path::new("../../apps/mobile/assets");
    let mut state = scene("aurora.png", 1024, 1536);
    let design = state["layers"][0].clone();
    state["layers"].as_array_mut().unwrap().push(design);
    let plain: Scene = serde_json::from_value(state.clone())?;
    state["layers"][0]["lights"] = lamp(0., 0., -1., [1., 0.2, 0.2]);
    let lit: Scene = serde_json::from_value(state)?;
    let photo = |mut scene: Scene| scene.photo_below(root, 1, 256).map(|(_, photo)| photo);
    assert_eq!(photo(lit)?, photo(plain)?);
    Ok(())
}

#[test]
fn layer_lamps_stay_on_the_canvas_when_the_layer_changes() -> Result<()> {
    let dir = std::env::temp_dir().join(id());
    fs::create_dir_all(&dir)?;
    let source = RgbaImage::from_pixel(120, 120, Rgba([128, 128, 128, 255]));
    let mut state = scene(&store(&dir, &source)?, 120, 120);
    state["layers"][0]["lights"] = lamp(-0.8, 0., 0.2, WHITE);
    let sides = |state: &Value| -> Result<(f32, f32)> {
        let scene: Scene = serde_json::from_value(state.clone())?;
        let image = scene.render(&dir, 120, 120, false)?;
        Ok((
            brightness(&image, [35, 50, 10, 20]),
            brightness(&image, [75, 50, 10, 20]),
        ))
    };
    let (left, right) = sides(&state)?;
    assert!(left > right + 15.);
    for (field, value) in [
        ("flip", json!(true)),
        ("rotation", json!(180)),
        ("scale", json!(0.6)),
    ] {
        let mut changed = state.clone();
        changed["layers"][0][field] = value;
        let (left, right) = sides(&changed)?;
        assert!(left > right + 15., "{field}: {left} {right}");
    }
    let mut near = state.clone();
    near["layers"][0]["x"] = json!(-0.2);
    assert!(sides(&near)?.1 - right < 2.);
    fs::remove_dir_all(dir)?;
    Ok(())
}

#[test]
fn paper_receives_light_and_shadow_unless_it_must_stay_blank() -> Result<()> {
    let root = Path::new("../../apps/mobile/assets");
    let render = |lights, draft| flash(lights, true)?.render(root, 300, 450, draft);
    let (beside, corner) = ([262, 150, 20, 20], [5, 425, 15, 15]);
    for draft in [false, true] {
        let front = render(lamp(0., -0.1, 1., WHITE), draft)?;
        assert!(brightness(&front, beside) > 235.);
        let left = render(lamp(-0.8, -0.1, 0.1, WHITE), draft)?;
        let right = render(lamp(0.8, -0.1, 0.1, WHITE), draft)?;
        assert!(brightness(&right, beside) > brightness(&left, beside) + 40.);
        let behind = render(lamp(0.5, -0.3, -1., WHITE), draft)?;
        assert!(brightness(&behind, beside) > brightness(&behind, corner) + 80.);
        assert!(brightness(&behind, corner) < 140.);
    }
    let lights = lamp(0.5, -0.3, -1., WHITE);
    let ink = flash(lights.clone(), true)?.transparent(root, 300, 450, true)?;
    let plain = flash(json!([]), true)?.transparent(root, 300, 450, true)?;
    assert_eq!(ink[(12, 430)], plain[(12, 430)]);
    let mut state = scene("aurora.png", 1024, 1536);
    state["lights"] = lights;
    state["style"] = json!("stencil");
    let stencil = serde_json::from_value::<Scene>(state)?.render(root, 300, 450, false)?;
    assert!(brightness(&stencil, corner) > 250.);
    Ok(())
}

#[test]
fn rows_get_the_same_light_as_single_pixels() -> Result<()> {
    let root = Path::new("../../apps/mobile/assets");
    let surface = Surface::load(&root.join("aurora.png"))?;
    let image = flash(json!([]), true)?.render(root, 200, 300, true)?;
    let lights = [
        lamp(-0.8, -0.1, 0.1, [0.2, 0.9, 0.8]),
        lamp(0.5, -0.3, -1., WHITE),
    ];
    for (lights, backdrop) in lights.iter().flat_map(|l| [(l, true), (l, false)]) {
        let lights: Vec<_> = serde_json::from_value(lights.clone())?;
        let shade = surface.shade(&image, 300, &lights, backdrop).unwrap();
        let mut rows = image.clone();
        shade.cover(&mut rows);
        let mut single = image.clone();
        for (x, y, p) in single.enumerate_pixels_mut() {
            shade.apply((x as f32 + 0.5) / 200., (y as f32 + 0.5) / 300., p);
        }
        assert_ne!(rows, image);
        assert!(rows == single);
    }
    Ok(())
}

#[test]
fn layers_get_the_same_light_when_rows_cannot_share_work() -> Result<()> {
    let root = Path::new("../../apps/mobile/assets");
    for flip in [false, true] {
        let mut state = scene("aurora.png", 1024, 1536);
        let layer = &mut state["layers"][0];
        layer["lights"] = lamp(-0.6, -0.2, 0.3, [0.2, 0.9, 0.8]);
        layer["flip"] = json!(flip);
        layer["scale"] = json!(0.7);
        layer["x"] = json!(0.2);
        layer["y"] = json!(-0.3);
        let upright = serde_json::from_value::<Scene>(state.clone())?;
        // A turn too small to move a pixel still disables sharing between rows.
        state["layers"][0]["rotation"] = json!(1e-6);
        let turned = serde_json::from_value::<Scene>(state)?;
        let render = |scene: Scene| scene.render(root, 300, 450, false);
        let (upright, turned) = (render(upright)?, render(turned)?);
        let gap = upright
            .iter()
            .zip(turned.iter())
            .map(|(a, b)| a.abs_diff(*b));
        assert!(gap.max() <= Some(1));
    }
    Ok(())
}
