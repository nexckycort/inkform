#[path = "brush.rs"]
pub(crate) mod brush;
use super::{
    color::Grade,
    file,
    light::{Light, Shade, Surface},
    Result,
};
use image::{imageops, Rgba, RgbaImage};
use serde::Deserialize;
use std::{
    cell::RefCell,
    collections::VecDeque,
    path::{Path, PathBuf},
    rc::Rc,
};

#[derive(Deserialize, Clone, PartialEq)]
pub struct Layer {
    pub file: String,
    pub(crate) mask: Option<String>,
    #[serde(default, rename = "skinMask")]
    pub(crate) skin: Option<String>,
    #[serde(default)]
    pub(crate) reference: bool,
    #[serde(default)]
    pub(crate) correction: bool,
    #[serde(default)]
    blend: crate::blend::Mode,
    visible: bool,
    opacity: f32,
    x: f32,
    y: f32,
    scale: f32,
    rotation: f32,
    #[serde(default)]
    grade: Grade,
    #[serde(default)]
    ink: bool,
    #[serde(default)]
    flip: bool,
    #[serde(default)]
    wrap: crate::wrap::Wrap,
    #[serde(default)]
    lights: Vec<Light>,
}
#[derive(Deserialize)]
pub struct Scene {
    pub width: u32,
    pub height: u32,
    pub layers: Vec<Layer>,
    lights: Vec<Light>,
    angle: [f32; 2],
    contrast: f32,
    style: String,
    #[serde(default)]
    stencil: crate::stencil::Stencil,
}

#[derive(Default)]
struct Cache {
    images: VecDeque<(PathBuf, Rc<RgbaImage>)>,
    bytes: usize,
}
thread_local! { static CACHE:RefCell<Cache> = RefCell::default(); }
pub(crate) fn read(path: PathBuf) -> Result<Rc<RgbaImage>> {
    CACHE.with(|cache| {
        let mut c = cache.borrow_mut();
        if let Some(i) = c.images.iter().position(|entry| entry.0 == path) {
            let item = c.images.remove(i).unwrap();
            let result = item.1.clone();
            c.images.push_back(item);
            return Ok(result);
        }
        let img = Rc::new(image::open(&path)?.into_rgba8());
        c.bytes += img.len();
        c.images.push_back((path, img.clone()));
        while c.bytes > 80 * 1024 * 1024 && c.images.len() > 1 {
            c.bytes -= c.images.pop_front().unwrap().1.len();
        }
        Ok(img)
    })
}

fn preview(path: PathBuf) -> PathBuf {
    let preview = path.with_extension("preview.png");
    if preview.exists() {
        preview
    } else {
        path
    }
}

fn luma(p: &Rgba<u8>) -> f32 {
    p[0] as f32 * 0.299 + p[1] as f32 * 0.587 + p[2] as f32 * 0.114
}
fn revealed(mask: &RgbaImage, (u, v): (f32, f32)) -> u8 {
    let at = |n: f32, side: u32| {
        let side = side as f32;
        ((n + 0.5) * side - 0.5).clamp(0., side - 1.)
    };
    imageops::interpolate_bilinear(mask, at(u, mask.width()), at(v, mask.height())).unwrap()[0]
}
struct Draft {
    root: PathBuf,
    layers: Vec<Layer>,
    angle: [f32; 2],
    image: RgbaImage,
    surface: Surface,
}
thread_local! { static DRAFT: RefCell<Option<Draft>> = const {RefCell::new(None)}; }

struct Placement<'a> {
    layer: &'a Layer,
    angle: [f32; 2],
    canvas: (f32, f32),
    size: (f32, f32),
    turn: (f32, f32),
    fit: f32,
    wrap: Option<crate::wrap::Projection>,
}
impl<'a> Placement<'a> {
    fn new(layer: &'a Layer, angle: [f32; 2], canvas: (f32, f32), size: (f32, f32)) -> Self {
        Self {
            layer,
            angle,
            canvas,
            size,
            turn: layer.rotation.to_radians().sin_cos(),
            fit: layer.scale.max(0.01) * (canvas.0 / size.0).min(canvas.1 / size.1),
            wrap: layer.wrap.projection(size.0, size.1),
        }
    }
    #[inline]
    fn point(&self, x: u32, y: u32) -> (f32, f32) {
        let [yaw, pitch] = self.angle;
        let (wf, hf) = self.canvas;
        let mut u = (x as f32 + 0.5) / wf - 0.5;
        let mut v = (y as f32 + 0.5) / hf - 0.5;
        if yaw != 0. || pitch != 0. {
            let depth = 1. - 0.52 * (yaw * u + pitch * v);
            u /= depth * (1. - 0.25 * yaw.abs());
            v /= depth * (1. - 0.25 * pitch.abs());
        }
        (u, v)
    }
    #[inline]
    fn source(&self, (u, v): (f32, f32)) -> Option<(f32, f32)> {
        let ((wf, hf), (sw, sh), (sn, cs)) = (self.canvas, self.size, self.turn);
        let (dx, dy) = ((u - self.layer.x) * wf, (v - self.layer.y) * hf);
        let local = (
            (cs * dx + sn * dy) / self.fit,
            (-sn * dx + cs * dy) / self.fit,
        );
        let (lx, ly) = match &self.wrap {
            Some(projection) => projection.source(local.0, local.1)?,
            None => local,
        };
        let sx = (if self.layer.flip { -lx } else { lx }) + sw * 0.5;
        let sy = ly + sh * 0.5;
        (sx >= 0. && sy >= 0. && sx < sw && sy < sh).then_some((sx, sy))
    }
}

impl Scene {
    pub fn dimensions(&self, limit: u32) -> Result<(u32, u32)> {
        if self.width.min(self.height) == 0
            || self.width.max(self.height) > 4096
            || self.layers.len() > 12
            || self.lights.len() > 2
        {
            return Err("Project exceeds supported limits".into());
        }
        for layer in &self.layers {
            layer.wrap.validate()?;
        }
        let f = (limit as f32 / self.width.max(self.height) as f32).min(1.);
        Ok((
            ((self.width as f32 * f).round() as u32).max(1),
            ((self.height as f32 * f).round() as u32).max(1),
        ))
    }
    pub(crate) fn photo_below(
        &mut self,
        root: &Path,
        index: usize,
        limit: u32,
    ) -> Result<(Layer, RgbaImage)> {
        if index == 0
            || index >= self.layers.len()
            || !self.layers[index].visible
            || !self.layers[..index]
                .iter()
                .any(|l| l.visible && l.opacity > 0.)
        {
            return Err("Place a visible design over a photo first.".into());
        }
        if self.angle != [0., 0.] {
            return Err("Reset the canvas angle to use a flat photo.".into());
        }
        let (w, h) = self.dimensions(limit)?;
        let design = self.layers.remove(index);
        self.layers.truncate(index);
        // Colored or dim lamps would hide the skin and shading that the estimators look for.
        for layer in &mut self.layers {
            layer.lights.clear();
        }
        let photo = self.compose(root, w, h, false, false)?;
        Ok((design, photo))
    }
    pub fn skin_mask(mut self, root: &Path, index: usize) -> Result<serde_json::Value> {
        let (_, photo) = self.photo_below(root, index, 1024)?;
        brush::skin(root, &photo)
    }
    pub fn fit_wrap(mut self, root: &Path, index: usize) -> Result<serde_json::Value> {
        let (design, photo) = self.photo_below(root, index, 420)?;
        let size = image::image_dimensions(file(root, &design.file)?)?;
        crate::fit::estimate(
            &photo,
            size,
            [design.x, design.y],
            design.rotation,
            design.wrap,
        )
    }
    pub fn render(&self, root: &Path, w: u32, h: u32, draft: bool) -> Result<RgbaImage> {
        self.render_surface(root, w, h, draft, false)
    }

    pub fn transparent(&self, root: &Path, w: u32, h: u32, ink: bool) -> Result<RgbaImage> {
        let remove_paper = ink || matches!(self.style.as_str(), "transfer" | "stencil");
        let mut pixels = self.render_surface(root, w, h, false, !remove_paper)?;
        if remove_paper {
            for px in pixels.pixels_mut() {
                let white = px[0].min(px[1]).min(px[2]);
                let alpha = 255 - white;
                if alpha != 0 {
                    for c in &mut px.0[..3] {
                        *c = (((*c - white) as u16 * 255 + alpha as u16 / 2) / alpha as u16) as u8;
                    }
                }
                px[3] = alpha;
            }
        }
        Ok(pixels)
    }
    fn render_surface(
        &self,
        root: &Path,
        w: u32,
        h: u32,
        draft: bool,
        transparent: bool,
    ) -> Result<RgbaImage> {
        if draft && w.max(h) <= 460 && self.style == "original" && self.lights.iter().any(Light::on)
        {
            return DRAFT.with(|slot| {
                let mut slot = slot.borrow_mut();
                if !slot.as_ref().is_some_and(|c| {
                    c.root == root
                        && c.layers == self.layers
                        && c.angle == self.angle
                        && c.image.dimensions() == (w, h)
                }) {
                    let image = self.compose(root, w, h, true, false)?;
                    *slot = Some(Draft {
                        root: root.to_owned(),
                        layers: self.layers.clone(),
                        angle: self.angle,
                        surface: self.surface(root, w, h)?,
                        image,
                    });
                }
                let cached = slot.as_ref().unwrap();
                let mut result = cached.image.clone();
                let shade = Shade::new(
                    cached.surface.relief(w.max(h)),
                    &self.lights,
                    cached.surface.paper(&cached.image),
                );
                self.finish(&mut result, shade.as_ref());
                Ok(result)
            });
        }
        let mut output = self.compose(root, w, h, draft, transparent)?;
        if !self.lights.iter().any(Light::on)
            && self.contrast == 0.
            && matches!(self.style.as_str(), "original" | "transfer")
        {
            if self.style == "transfer" {
                self.stencil.apply(&mut output)?;
                self.paint(root, &mut output, draft, true)?;
            }
            return Ok(output);
        }
        let lit = self.lights.iter().any(Light::on);
        let surface = lit.then(|| self.surface(root, w, h)).transpose()?;
        let shade = surface.as_ref().and_then(|surface| {
            Shade::new(
                surface.relief(w.max(h)),
                &self.lights,
                surface.paper(&output),
            )
        });
        if self.style == "stencil" {
            self.outline(&mut output);
        } else if matches!(self.style.as_str(), "graphite" | "noir") {
            for p in output.pixels_mut() {
                let lum = luma(p);
                let value = if self.style == "noir" {
                    ((lum - 128.) * 1.45 + 120.).clamp(0., 255.)
                } else {
                    lum
                };
                p.0[..3].fill((value + 0.5) as u8);
            }
        }
        self.finish(&mut output, shade.as_ref());
        if self.style == "transfer" {
            self.stencil.apply(&mut output)?;
        }
        if matches!(self.style.as_str(), "stencil" | "transfer") {
            self.paint(root, &mut output, draft, true)?;
        }
        Ok(output)
    }
    fn finish(&self, output: &mut RgbaImage, shade: Option<&Shade>) {
        let (w, h) = (output.width() as f32, output.height() as f32);
        for (x, y, p) in output.enumerate_pixels_mut() {
            if let Some(shade) = shade {
                shade.apply((x as f32 + 0.5) / w, (y as f32 + 0.5) / h, p);
            }
            if self.contrast != 0. {
                for c in &mut p.0[..3] {
                    *c = ((*c as f32 - 128.) * (1. + self.contrast) + 128.5) as u8;
                }
            }
        }
    }
    fn surface(&self, root: &Path, w: u32, h: u32) -> Result<Surface> {
        let mut result = Surface::flat(w, h);
        let canvas = (result.width as f32, result.height as f32);
        let mut covered = false;
        for layer in self.layers.iter().filter(|l| {
            l.visible
                && l.opacity > 0.
                && !l.ink
                && !l.correction
                && l.blend == crate::blend::Mode::Normal
        }) {
            let path = file(root, &layer.file)?;
            let source = Surface::load(&path)?;
            let image = read(preview(path))?;
            let mask = match &layer.mask {
                Some(name) => Some(read(preview(file(root, name)?))?),
                None => None,
            };
            let bare = match &layer.skin {
                Some(name) if covered => Some(read(file(root, name)?)?),
                _ => None,
            };
            covered = true;
            let (sw, sh) = (image.width() as f32, image.height() as f32);
            let placement = Placement::new(layer, self.angle, canvas, (sw, sh));
            for (i, depth) in result.depth.iter_mut().enumerate() {
                let (x, y) = (i as u32 % result.width, i as u32 / result.width);
                let point = placement.point(x, y);
                let Some((sx, sy)) = placement.source(point) else {
                    continue;
                };
                let (u, v) = (sx / sw, sy / sh);
                let mut alpha = image.get_pixel(sx as u32, sy as u32)[3] as f32 / 255.;
                if let Some(m) = &mask {
                    let at = |f: f32, n: u32| ((f * n as f32) as u32).min(n - 1);
                    alpha *= m.get_pixel(at(u, m.width()), at(v, m.height()))[0] as f32 / 255.;
                }
                if let Some(m) = &bare {
                    alpha *= revealed(m, point) as f32 / 255.;
                }
                *depth += (source.at(u, v) - *depth) * alpha * layer.opacity.clamp(0., 1.);
            }
        }
        Ok(result)
    }
    fn compose(
        &self,
        root: &Path,
        w: u32,
        h: u32,
        draft: bool,
        transparent: bool,
    ) -> Result<RgbaImage> {
        let mut output = RgbaImage::from_pixel(
            w,
            h,
            Rgba([255, 255, 255, if transparent { 0 } else { 255 }]),
        );
        self.paint(root, &mut output, draft, false)?;
        Ok(output)
    }
    pub(crate) fn paint(
        &self,
        root: &Path,
        output: &mut RgbaImage,
        draft: bool,
        corrections: bool,
    ) -> Result<()> {
        let (w, h) = output.dimensions();
        let (wf, hf) = (w as f32, h as f32);
        let flat = self.angle == [0., 0.];
        let reduced = draft || w < self.width || h < self.height;
        let mut covered = false;
        for layer in self.layers.iter().filter(|l| {
            l.visible
                && l.opacity > 0.
                && (l.correction && matches!(self.style.as_str(), "stencil" | "transfer"))
                    == corrections
        }) {
            let load = |name: &str| -> Result<Rc<RgbaImage>> {
                let path = file(root, name)?;
                read(if reduced && w.max(h) <= 1080 {
                    preview(path)
                } else {
                    path
                })
            };
            let src = load(&layer.file)?;
            let mask = layer.mask.as_deref().map(load).transpose()?;
            // Without a photo underneath, the same layer is a flat design for print or 3D.
            let bare = match &layer.skin {
                Some(name) if covered => Some(read(file(root, name)?)?),
                _ => None,
            };
            covered = true;
            let (sw, sh) = (src.width() as f32, src.height() as f32);
            let placement = Placement::new(layer, self.angle, (wf, hf), (sw, sh));
            let skin = layer.wrap.surface(output, layer.x, layer.y);
            let identity = flat
                && skin.is_none()
                && bare.is_none()
                && placement.wrap.is_none()
                && !layer.flip
                && layer.blend == crate::blend::Mode::Normal
                && !layer.ink
                && layer.scale == 1.
                && layer.rotation == 0.
                && layer.x == 0.
                && layer.y == 0.
                && src.dimensions() == (w, h);
            let grade = layer.grade.transform();
            let lit = layer.lights.iter().any(Light::on);
            let surface = if lit {
                Some(Surface::load(&file(root, &layer.file)?)?)
            } else {
                None
            };
            let local = surface.as_ref().and_then(|surface| {
                Shade::new(surface.relief(w.max(h)), &layer.lights, surface.paper(&src))
            });
            if identity
                && mask.is_none()
                && layer.opacity == 1.
                && grade.is_none()
                && local.is_none()
            {
                imageops::overlay(output, &*src, 0, 0);
                continue;
            }
            let opacity = layer.opacity.clamp(0., 1.) / 255.;
            for (x, y, dst) in output.enumerate_pixels_mut() {
                let point = placement.point(x, y);
                let reveal = bare.as_ref().map_or(255, |m| revealed(m, point));
                if reveal == 0 {
                    continue;
                }
                let Some((sx, sy)) = placement.source(point) else {
                    continue;
                };
                let mut p = if draft || identity {
                    *src.get_pixel(sx as u32, sy as u32)
                } else {
                    imageops::interpolate_bilinear(
                        &*src,
                        (sx - 0.5).clamp(0., sw - 1.),
                        (sy - 0.5).clamp(0., sh - 1.),
                    )
                    .unwrap()
                };
                if let Some(m) = &mask {
                    let (mw, mh) = (m.width() as f32, m.height() as f32);
                    let alpha = imageops::interpolate_bilinear(
                        &**m,
                        (sx * mw / sw - 0.5).clamp(0., mw - 1.),
                        (sy * mh / sh - 0.5).clamp(0., mh - 1.),
                    )
                    .unwrap()[0];
                    p[3] = ((p[3] as u16 * alpha as u16 + 127) / 255) as u8;
                }
                if p[3] == 0 {
                    continue;
                }
                if let Some(transform) = &grade {
                    transform.apply(&mut p);
                }
                if let Some(lighting) = &local {
                    lighting.apply(sx / sw, sy / sh, &mut p);
                }
                let substrate = skin
                    .as_ref()
                    .map_or(*dst, |s| s.apply_at(&mut p, dst, x, y));
                let a = p[3] as f32 * opacity * reveal as f32 / 255.;
                if a == 0. {
                    continue;
                }
                let below = dst[3] as f32 / 255.;
                let coverage = a + (1. - a) * below;
                let mix = if dst[3] == 255 { a } else { a / coverage };
                for i in 0..3 {
                    let base = dst[i] as f32;
                    let src = p[i] as f32;
                    let mode = if layer.ink {
                        crate::blend::Mode::Multiply
                    } else {
                        layer.blend
                    };
                    let blended = mode.apply(substrate[i] as f32, src);
                    dst[i] =
                        (base * (1. - mix) + (src + below * (blended - src)) * mix + 0.5) as u8;
                }
                dst[3] = (coverage * 255. + 0.5) as u8;
            }
        }
        Ok(())
    }
    fn outline(&self, output: &mut RgbaImage) {
        let (w, h) = output.dimensions();
        let gray = output.pixels().map(luma).collect::<Vec<_>>();
        let at = |x: u32, y: u32| gray[(y * w + x) as usize];
        for (x, y, p) in output.enumerate_pixels_mut() {
            let gx = at((x + 1).min(w - 1), y) - at(x.saturating_sub(1), y);
            let gy = at(x, (y + 1).min(h - 1)) - at(x, y.saturating_sub(1));
            let ink = ((gx.abs() + gy.abs()) * 0.65 - 16.) * 4. + (60. - at(x, y)).max(0.) * 3.;
            p.0[..3].fill((255.5 - ink.clamp(0., 255.)) as u8);
        }
    }
}
