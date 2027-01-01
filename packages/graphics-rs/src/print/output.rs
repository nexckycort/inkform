use super::{plan, Format, Plan, PT};
use crate::{
    id,
    stencil::{Pass, Stencil},
    Result, Scene,
};
use flate2::{write::ZlibEncoder, Compression};
use image::RgbaImage;
use pdf_writer::{Filter, Finish, Name, Pdf, Rect, Ref};
use serde_json::{json, Value};
use std::{io::Write, path::Path};

pub fn export(root: &Path, req: &Value, w: u32, h: u32) -> Result<Value> {
    let plan = plan(&req["print"], w, h)?;
    let mut source = req["scene"].clone();
    let transfer = source["style"] == "transfer";
    if !transfer && (plan.separate || plan.stroke_mm.is_some()) {
        return Err("Select Stencil to adjust printed lines or separate passes.".into());
    }
    let settings = if transfer {
        if plan.separate && source["stencil"]["shade"].as_f64().unwrap_or_default() == 0. {
            return Err("Increase Shadow dots before separating passes.".into());
        }
        source["style"] = json!("original");
        Some(serde_json::from_value::<Stencil>(
            source["stencil"].clone(),
        )?)
    } else {
        None
    };
    let corrections: Scene = serde_json::from_value(req["scene"].clone())?;
    if transfer {
        source["layers"]
            .as_array_mut()
            .ok_or("Invalid layers")?
            .retain(|l| l["correction"] != true);
    }
    let scene: Scene = serde_json::from_value(source)?;
    let mut artwork = scene.render(root, w, h, false)?;
    let draw = |image: &mut RgbaImage, pass| -> Result<()> {
        if let Some(ref stencil) = settings {
            let stroke = plan
                .stroke_mm
                .map(|mm| mm * plan.crop.width as f32 / plan.width);
            stencil.draw(image, pass, stroke)?;
            if pass != Pass::Shadows {
                corrections.paint(root, image, false, true)?;
            } else if corrections.layers.iter().any(|layer| layer.correction) {
                let prior = image.pixels().map(|p| p[0]).collect::<Vec<_>>();
                corrections.paint(root, image, false, true)?;
                for (pixel, old) in image.pixels_mut().zip(prior) {
                    let value = pixel[0].max(old);
                    pixel.0[..3].fill(value);
                }
            }
        }
        Ok(())
    };
    let path = if plan.format == Format::Svg {
        draw(&mut artwork, Pass::Complete)?;
        let path = root.join(format!("Inkform-{}.svg", id()));
        let svg = super::vector::trace(&plan, &artwork)?;
        std::fs::write(&path, svg)?;
        path
    } else {
        let path = root.join(format!("Inkform-{}.pdf", id()));
        let mut pdf = Pdf::new();
        if plan.separate {
            let mut lines = artwork.clone();
            draw(&mut lines, Pass::Major)?;
            let mut details = lines.pixels().map(|p| p[0]).collect::<Vec<_>>();
            lines.copy_from_slice(&artwork);
            draw(&mut lines, Pass::Outline)?;
            split_details(&mut lines, &mut details);
            plan.embed(&mut pdf, &lines, Ref::new(3))?;
            for (pixel, detail) in lines.pixels_mut().zip(details) {
                pixel.0[..3].fill(detail);
            }
            plan.embed(&mut pdf, &lines, Ref::new(4))?;
            drop(lines);
            draw(&mut artwork, Pass::Shadows)?;
            plan.embed(&mut pdf, &artwork, Ref::new(5))?;
        } else {
            draw(&mut artwork, Pass::Complete)?;
            plan.embed(&mut pdf, &artwork, Ref::new(3))?;
        }
        drop(artwork);
        plan.write(pdf, &path)?;
        path
    };
    Ok(json!({"path":path}))
}

pub(super) fn split_details(lines: &mut RgbaImage, guide: &mut [u8]) {
    for (pixel, mask) in lines.pixels_mut().zip(guide) {
        if *mask >= 128 {
            *mask = pixel[0];
            pixel.0[..3].fill(255);
        } else {
            *mask = 255;
        }
    }
}

impl Plan {
    fn embed(&self, pdf: &mut Pdf, img: &RgbaImage, art: Ref) -> Result<()> {
        let mut encoder = ZlibEncoder::new(Vec::new(), Compression::fast());
        let crop = self.crop;
        let (width, height) = if let Some(dpi) = self.thermal {
            let (width, height) = self.raster(dpi);
            let mut bytes = vec![0; width.div_ceil(8) as usize];
            let range = |i: u32, src: u32, dst: u32| {
                let start = i * src / dst;
                start..((i + 1) * src / dst).max(start + 1)
            };
            for y in 0..height {
                bytes.fill(255);
                let rows = range(y, crop.height, height);
                for x in 0..width {
                    let cols = range(x, crop.width, width);
                    if rows.clone().any(|dy| {
                        cols.clone()
                            .any(|dx| super::ink(img, crop.x + dx, crop.y + dy))
                    }) {
                        bytes[x as usize / 8] &= !(128 >> (x % 8));
                    }
                }
                encoder.write_all(&bytes)?;
            }
            (width, height)
        } else {
            let mut bytes = Vec::with_capacity(crop.width as usize * 3);
            for row in img.rows().skip(crop.y as usize).take(crop.height as usize) {
                bytes.clear();
                for pixel in row.skip(crop.x as usize).take(crop.width as usize) {
                    bytes.extend_from_slice(&pixel.0[..3]);
                }
                encoder.write_all(&bytes)?;
            }
            (crop.width, crop.height)
        };
        let data = encoder.finish()?;
        let mut image = pdf.image_xobject(art, &data);
        image.filter(Filter::FlateDecode);
        image.width(width as i32).height(height as i32);
        if self.thermal.is_some() {
            image.bits_per_component(1);
            image.color_space().device_gray();
        } else {
            image.bits_per_component(8);
            image.color_space().device_rgb();
        }
        image.finish();
        Ok(())
    }
    fn write(&self, mut pdf: Pdf, path: &Path) -> Result<()> {
        let (tree, font) = (Ref::new(2), Ref::new(6));
        pdf.catalog(Ref::new(1)).pages(tree);
        pdf.type1_font(font).base_font(Name(b"Helvetica"));
        let batch = self.cols * self.rows;
        let count = if self.separate { batch * 3 } else { batch } as i32;
        let ids = (0..count).map(|i| Ref::new(7 + i * 2));
        pdf.pages(tree).kids(ids.clone()).count(count);
        for (i, page_id) in ids.enumerate() {
            let i = i as u32;
            let pass = if !self.separate {
                ""
            } else {
                ["Outline", "Details", "Shadows"][(i / batch) as usize]
            };
            let content = Ref::new(8 + 2 * i as i32);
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
            resources
                .x_objects()
                .pair(Name(b"Art"), Ref::new(3 + (i / batch) as i32));
            resources.finish();
            page.finish();
            pdf.stream(
                content,
                &self.sheet(i % self.cols, (i % batch) / self.cols, pass),
            );
        }
        std::fs::write(path, pdf.finish())?;
        Ok(())
    }
}
