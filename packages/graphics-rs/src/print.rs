mod output;
#[cfg(test)]
mod tests;
mod vector;
use crate::Result;
use image::RgbaImage;
pub use output::export;
use pdf_writer::{Content, Name, Str};
use serde::{Deserialize, Serialize};
use serde_json::Value;

const MARGIN: f32 = 12.;
const OVERLAP: f32 = 8.;
const PT: f32 = 72. / 25.4;

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Side {
    Width,
    Height,
}
#[derive(Deserialize)]
enum Paper {
    A4,
    Letter,
    A3,
    Tabloid,
    Legal,
}
#[derive(Default, Clone, Copy, PartialEq, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
enum Format {
    #[default]
    Pdf,
    Svg,
}
fn ink(img: &RgbaImage, x: u32, y: u32) -> bool {
    let [r, g, b, _] = img[(x, y)].0.map(u32::from);
    77 * r + 150 * g + 29 * b < 128 * 256
}
#[derive(Clone, Copy, Serialize, Deserialize, Debug)]
struct Crop {
    x: u32,
    y: u32,
    width: u32,
    height: u32,
}

pub fn bounds(img: &RgbaImage) -> Result<Value> {
    let (mut x, mut y) = img.dimensions();
    let (mut right, mut bottom) = (0, 0);
    for (u, v, p) in img.enumerate_pixels() {
        if p[0].min(p[1]).min(p[2]) < 248 {
            x = x.min(u);
            y = y.min(v);
            right = right.max(u + 1);
            bottom = bottom.max(v + 1);
        }
    }
    if right <= x || bottom <= y {
        return Err("No ink detected. Use the full canvas.".into());
    }
    Ok(serde_json::to_value(Crop {
        x,
        y,
        width: right - x,
        height: bottom - y,
    })?)
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Spec {
    #[serde(default)]
    format: Format,
    thermal: Option<u32>,
    stroke_mm: Option<f32>,
    #[serde(default)]
    separate: bool,
    #[serde(default)]
    proofs: bool,
    crop: Option<Crop>,
    paper: Paper,
    axis: Side,
    millimeters: f64,
    mirror: bool,
}
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    #[serde(skip)]
    format: Format,
    #[serde(skip)]
    thermal: Option<u32>,
    #[serde(skip)]
    stroke_mm: Option<f32>,
    #[serde(skip)]
    separate: bool,
    #[serde(skip)]
    proof_axis: Option<bool>,
    crop: Crop,
    width: f32,
    height: f32,
    paper_width: f32,
    paper_height: f32,
    cols: u32,
    rows: u32,
    ppi: u32,
    mirror: bool,
    step_x: f32,
    step_y: f32,
}

pub fn plan(value: &Value, w: u32, h: u32) -> Result<Plan> {
    let spec: Spec = serde_json::from_value(value.clone())?;
    if !(10.0..=1500.).contains(&spec.millimeters) {
        return Err("Choose a size between 1 and 150 cm.".into());
    }
    let crop = spec.crop.unwrap_or(Crop {
        x: 0,
        y: 0,
        width: w,
        height: h,
    });
    if crop.width == 0
        || crop.height == 0
        || crop.x >= w
        || crop.y >= h
        || crop.width > w - crop.x
        || crop.height > h - crop.y
    {
        return Err("Invalid print area".into());
    }
    let (w, h) = (crop.width, crop.height);
    let scale = spec.millimeters
        / match spec.axis {
            Side::Width => w,
            Side::Height => h,
        } as f64;
    let (width, height) = (w as f64 * scale, h as f64 * scale);
    let (short, long) = match spec.paper {
        Paper::A4 => (210., 297.),
        Paper::Letter => (215.9, 279.4),
        Paper::Legal => (215.9, 355.6),
        Paper::A3 => (297., 420.),
        Paper::Tabloid => (279.4, 431.8),
    };
    let grid = |a: f64, b: f64| {
        let step = |length: f64| length - (2. * MARGIN + OVERLAP) as f64;
        let count = |size: f64, length: f64| {
            (((size - OVERLAP as f64) / step(length) - 1e-9)
                .ceil()
                .max(1.)) as u32
        };
        Plan {
            format: spec.format,
            thermal: spec.thermal,
            stroke_mm: spec.stroke_mm,
            separate: spec.separate,
            proof_axis: None,
            crop,
            width: width as f32,
            height: height as f32,
            paper_width: a as f32,
            paper_height: b as f32,
            cols: count(width, a),
            rows: count(height, b),
            ppi: (25.4 / scale).round() as u32,
            mirror: spec.mirror,
            step_x: step(a) as f32,
            step_y: step(b) as f32,
        }
    };
    if spec.thermal.is_some_and(|dpi| !matches!(dpi, 203 | 300)) {
        return Err("Choose a 203 or 300 dpi printer.".into());
    }
    if let Some(mm) = spec.stroke_mm {
        let diameter = mm as f64 / scale;
        if !(0.1..=1.).contains(&mm) || !(0.99..=32.).contains(&diameter) {
            return Err("Line width outside the 1 to 32 pixel range at this size.".into());
        }
    }
    if spec.format == Format::Svg && (spec.separate || spec.thermal.is_some() || spec.proofs) {
        return Err("Choose PDF for thermal, proof or separated pages.".into());
    }
    if spec.format == Format::Svg {
        if width.max(height) > 1500. {
            return Err("Keep both SVG dimensions within 150 cm.".into());
        }
        let mut svg = grid(short, long);
        svg.cols = 1;
        svg.rows = 1;
        return Ok(svg);
    }
    if spec.proofs {
        if spec.thermal.is_some() || spec.stroke_mm.is_some() || spec.separate {
            return Err(
                "Size proofs require the original line weight and combined artwork.".into(),
            );
        }
        for mut plan in [grid(short, long), grid(long, short)] {
            let a = plan.paper_width - 2. * MARGIN;
            let b = plan.paper_height - 2. * MARGIN;
            if plan.width * 2.55 + 12. <= a && plan.height <= b {
                plan.proof_axis = Some(true);
                return Ok(plan);
            }
            if plan.height * 2.55 + 12. <= b && plan.width <= a {
                plan.proof_axis = Some(false);
                return Ok(plan);
            }
        }
        return Err("Reduce the size or choose larger paper for all three proofs.".into());
    }
    let portrait = grid(short, long);
    let landscape = grid(long, short);
    let best = if portrait.cols * portrait.rows <= landscape.cols * landscape.rows {
        portrait
    } else {
        landscape
    };
    if best.cols * best.rows > (if spec.separate { 12 } else { 36 }) {
        return Err("Reduce the size to use at most 36 sheets.".into());
    }
    if let Some(dpi) = spec.thermal {
        let (w, h) = best.raster(dpi);
        if w as u64 * h as u64 > 60_000_000 {
            return Err("Reduce thermal print size or switch to standard PDF.".into());
        }
    }
    Ok(best)
}

impl Plan {
    fn raster(&self, dpi: u32) -> (u32, u32) {
        let dots = |v: f32| (v * dpi as f32 / 25.4).round().max(1.) as u32;
        (dots(self.width), dots(self.height))
    }
    fn sheet(&self, col: u32, row: u32, pass: &str) -> Vec<u8> {
        let mut c = Content::new();
        let (w, h) = (self.paper_width, self.paper_height);
        let x = (self.cols as f32 * self.step_x + OVERLAP - self.width) * 0.5 + MARGIN
            - col as f32 * self.step_x;
        let top = (self.rows as f32 * self.step_y + OVERLAP - self.height) * 0.5 + MARGIN
            - row as f32 * self.step_y;
        c.transform([PT, 0., 0., PT, 0., 0.])
            .save_state()
            .rect(MARGIN, MARGIN, w - 2. * MARGIN, h - 2. * MARGIN)
            .clip_nonzero()
            .end_path();
        let mut place = |x: f32, y: f32, scale: f32| {
            let width = self.width * scale;
            let (dx, left) = if self.mirror {
                (-width, x + width)
            } else {
                (width, x)
            };
            c.save_state()
                .transform([dx, 0., 0., self.height * scale, left, y])
                .x_object(Name(b"Art"))
                .restore_state();
        };
        if let Some(horizontal) = self.proof_axis {
            let (length, span) = if horizontal {
                (w, self.width)
            } else {
                (h, self.height)
            };
            let mut offset = (length - 2.55 * span - 12.) / 2.;
            for scale in [1., 0.85, 0.7] {
                if horizontal {
                    place(offset, (h - self.height * scale) / 2., scale);
                } else {
                    place(
                        (w - self.width * scale) / 2.,
                        h - offset - self.height * scale,
                        scale,
                    );
                }
                offset += span * scale + 6.;
            }
        } else {
            place(x, h - top - self.height, 1.);
        }
        c.restore_state();
        c.set_line_width(0.18);
        for (a, neighbor) in [(MARGIN, col > 0), (w - MARGIN, col + 1 < self.cols)] {
            let u = if !neighbor {
                a
            } else if a == MARGIN {
                a + OVERLAP * 0.5
            } else {
                a - OVERLAP * 0.5
            };
            c.move_to(u, MARGIN - 3.)
                .line_to(u, MARGIN)
                .move_to(u, h - MARGIN)
                .line_to(u, h - MARGIN + 3.);
        }
        for (a, neighbor) in [(MARGIN, row + 1 < self.rows), (h - MARGIN, row > 0)] {
            let v = if !neighbor {
                a
            } else if a == MARGIN {
                a + OVERLAP * 0.5
            } else {
                a - OVERLAP * 0.5
            };
            c.move_to(MARGIN - 3., v)
                .line_to(MARGIN, v)
                .move_to(w - MARGIN, v)
                .line_to(w - MARGIN + 3., v);
        }
        c.move_to(w - 62., 6.)
            .line_to(w - 62., 8.)
            .move_to(w - 62., 7.)
            .line_to(w - 12., 7.)
            .move_to(w - 12., 6.)
            .line_to(w - 12., 8.)
            .stroke();
        let overlap = if self.cols * self.rows > 1 {
            "   /   8 mm overlap"
        } else {
            ""
        };
        let flip = if self.mirror { "   /   Mirrored" } else { "" };
        let label = if self.proof_axis.is_some() {
            format!("Inkform   Sizes 100%, 85%, 70%{flip}   /   Actual size 100%")
        } else {
            format!(
                "Inkform {pass}   Row {} of {}    Column {} of {}{}{}   /   Actual size 100%",
                row + 1,
                self.rows,
                col + 1,
                self.cols,
                overlap,
                flip
            )
        };
        for (text, at) in [(label.as_str(), MARGIN), ("50 mm", w - 73.)] {
            c.begin_text()
                .set_font(Name(b"F"), 2.65)
                .set_text_matrix([1., 0., 0., 1., at, 6.])
                .show(Str(text.as_bytes()))
                .end_text();
        }
        c.finish().to_vec()
    }
}
