use serde::Deserialize;
#[derive(Clone, Copy, Default, Deserialize, PartialEq)]
pub enum Mode {
    #[default]
    Normal,
    Multiply,
    Screen,
    Overlay,
    #[serde(rename = "Soft light")]
    SoftLight,
    Darken,
    Lighten,
}
impl Mode {
    pub fn apply(self, b: f32, s: f32) -> f32 {
        match self {
            Self::Normal => s,
            Self::Multiply => s * b / 255.,
            Self::Screen => 255. - (255. - s) * (255. - b) / 255.,
            Self::Overlay if b <= 127.5 => 2. * s * b / 255.,
            Self::Overlay => 255. - 2. * (255. - b) * (255. - s) / 255.,
            Self::Darken => s.min(b),
            Self::Lighten => s.max(b),
            Self::SoftLight => {
                let x = b / 255.;
                let t = 2. * s / 255. - 1.;
                let d = if x <= 0.25 {
                    ((16. * x - 12.) * x + 4.) * x
                } else {
                    x.sqrt()
                };
                b + 255. * t * if t <= 0. { x * (1. - x) } else { d - x }
            }
        }
    }
}
#[test]
fn blend_endpoints() {
    assert_eq!(Mode::Screen.apply(13., 255.), 255.);
    assert_eq!(Mode::Multiply.apply(13., 255.), 13.);
    assert_eq!(Mode::Overlay.apply(255., 0.), 255.);
    assert_eq!(Mode::SoftLight.apply(127., 127.5), 127.);
}

#[test]
fn references_are_visible_only_on_the_canvas() -> crate::Result<()> {
    use crate::{command, id, store, Scene};
    use image::{Rgba, RgbaImage};
    use serde_json::json;
    let root = std::env::temp_dir().join(id());
    std::fs::create_dir_all(&root)?;
    let layer = |n| -> crate::Result<_> {
        Ok(
            json!({"file":store(&root,&RgbaImage::from_pixel(8,8,Rgba([n,n,n,255])))?,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}),
        )
    };
    let mut photo = layer(123)?;
    photo["reference"] = json!(true);
    let scene = json!({"width":8,"height":8,"angle":[0,0],"style":"original","contrast":0,"lights":[],"layers":[layer(31)?,photo]});
    let canvas = serde_json::from_value::<Scene>(scene.clone())?.render(&root, 8, 8, false)?;
    assert_eq!(canvas[(0, 0)][0], 123);
    let out = command(&root, &json!({"op":"export","scene":scene}).to_string())?;
    assert_eq!(
        image::open(out["path"].as_str().unwrap())?.to_rgba8()[(0, 0)][0],
        31
    );
    std::fs::remove_dir_all(root)?;
    Ok(())
}
