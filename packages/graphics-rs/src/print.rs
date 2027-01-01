use crate::Result;
use flate2::{write::ZlibEncoder, Compression};
use image::RgbaImage;
use pdf_writer::{Content, Filter, Finish, Name, Pdf, Rect, Ref, Str};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{io::Write, path::Path};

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
struct Spec {
    crop: Option<Crop>,
    paper: Paper,
    axis: Side,
    millimeters: f64,
    mirror: bool,
}
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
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
    };
    let grid = |a: f64, b: f64| {
        let step = |length: f64| length - (2. * MARGIN + OVERLAP) as f64;
        let count = |size: f64, length: f64| {
            (((size - OVERLAP as f64) / step(length) - 1e-9)
                .ceil()
                .max(1.)) as u32
        };
        Plan {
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
    let portrait = grid(short, long);
    let landscape = grid(long, short);
    let best = if portrait.cols * portrait.rows <= landscape.cols * landscape.rows {
        portrait
    } else {
        landscape
    };
    if best.cols * best.rows > 36 {
        return Err("Reduce the size to use at most 36 sheets.".into());
    }
    Ok(best)
}

impl Plan {
    fn sheet(&self, col: u32, row: u32) -> Vec<u8> {
        let mut c = Content::new();
        let (w, h) = (self.paper_width, self.paper_height);
        let x = (self.cols as f32 * self.step_x + OVERLAP - self.width) * 0.5 + MARGIN
            - col as f32 * self.step_x;
        let top = (self.rows as f32 * self.step_y + OVERLAP - self.height) * 0.5 + MARGIN
            - row as f32 * self.step_y;
        let (dx, left) = if self.mirror {
            (-self.width, x + self.width)
        } else {
            (self.width, x)
        };
        c.transform([PT, 0., 0., PT, 0., 0.])
            .save_state()
            .rect(MARGIN, MARGIN, w - 2. * MARGIN, h - 2. * MARGIN)
            .clip_nonzero()
            .end_path()
            .transform([dx, 0., 0., self.height, left, h - top - self.height])
            .x_object(Name(b"Art"))
            .restore_state();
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
        let label = format!(
            "Inkform    Row {} of {}    Column {} of {}{}{}   /   Actual size 100%",
            row + 1,
            self.rows,
            col + 1,
            self.cols,
            overlap,
            flip
        );
        for (text, at) in [(label.as_str(), MARGIN), ("50 mm", w - 73.)] {
            c.begin_text()
                .set_font(Name(b"F"), 2.65)
                .set_text_matrix([1., 0., 0., 1., at, 6.])
                .show(Str(text.as_bytes()))
                .end_text();
        }
        c.finish().to_vec()
    }
    pub fn write(&self, path: &Path, img: &RgbaImage) -> Result<()> {
        let mut pdf = Pdf::new();
        let mut encoder = ZlibEncoder::new(Vec::new(), Compression::fast());
        let mut bytes = Vec::with_capacity(img.width() as usize * 3);
        for row in img
            .rows()
            .skip(self.crop.y as usize)
            .take(self.crop.height as usize)
        {
            bytes.clear();
            for pixel in row
                .skip(self.crop.x as usize)
                .take(self.crop.width as usize)
            {
                bytes.extend_from_slice(&pixel.0[..3]);
            }
            encoder.write_all(&bytes)?;
        }
        let data = encoder.finish()?;
        let (tree, art, font) = (Ref::new(2), Ref::new(3), Ref::new(4));
        pdf.catalog(Ref::new(1)).pages(tree);
        let mut image = pdf.image_xobject(art, &data);
        image.filter(Filter::FlateDecode);
        image
            .width(self.crop.width as i32)
            .height(self.crop.height as i32)
            .bits_per_component(8);
        image.color_space().device_rgb();
        image.finish();
        drop(data);
        pdf.type1_font(font).base_font(Name(b"Helvetica"));
        let count = (self.cols * self.rows) as i32;
        let ids = (0..count).map(|i| Ref::new(5 + i * 2));
        pdf.pages(tree).kids(ids.clone()).count(count);
        for (i, page_id) in ids.enumerate() {
            let content = Ref::new(6 + 2 * i as i32);
            let mut page = pdf.page(page_id);
            page.parent(tree)
                .media_box(Rect::new(
                    0.,
                    0.,
                    self.paper_width * PT,
                    self.paper_height * PT,
                ))
                .contents(content);
            let mut resources = page.resources();
            resources.fonts().pair(Name(b"F"), font);
            resources.x_objects().pair(Name(b"Art"), art);
            resources.finish();
            page.finish();
            pdf.stream(
                content,
                &self.sheet(i as u32 % self.cols, i as u32 / self.cols),
            );
        }
        std::fs::write(path, pdf.finish())?;
        Ok(())
    }
}
