#[path = "brush.rs"]
pub(crate) mod brush;
use super::{color::Grade, file, Result};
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
#[derive(Deserialize, Clone, PartialEq)]
struct Light {
    x: f32,
    y: f32,
    power: f32,
    color: [f32; 3],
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

fn luma(p: &Rgba<u8>) -> f32 {
    p[0] as f32 * 0.299 + p[1] as f32 * 0.587 + p[2] as f32 * 0.114
}
struct Draft {
    root: PathBuf,
    layers: Vec<Layer>,
    angle: [f32; 2],
    image: RgbaImage,
    relief: Vec<Relief>,
}
thread_local! { static DRAFT: RefCell<Option<Draft>> = const {RefCell::new(None)}; }

#[derive(Clone, Copy)]
struct Relief {
    dx: f32,
    dy: f32,
    strength: f32,
}
impl Relief {
    fn at(u: f32, v: f32, gx: f32, gy: f32, lum: f32) -> Self {
        let norm = 0.38 / (gx * gx + gy * gy + 1600.).sqrt();
        Self {
            dx: u * 0.68 - gx * norm,
            dy: v * 0.68 - gy * norm,
            strength: ((1. - lum / 255.) * 3.).min(1.) * (70. + lum * 0.38),
        }
    }
}

#[derive(Default)]
struct Lighting {
    x: [f32; 3],
    y: [f32; 3],
    ambient: [f32; 3],
}
impl Lighting {
    fn new(lights: &[Light]) -> Self {
        let mut factors = Self::default();
        for l in lights.iter().filter(|l| l.power > 0.) {
            let z = (1. - l.x * l.x - l.y * l.y).max(0.).sqrt();
            for i in 0..3 {
                factors.x[i] += l.power * l.x * l.color[i];
                factors.y[i] += l.power * l.y * l.color[i];
                factors.ambient[i] +=
                    l.power * ((z * 0.42 - 0.14) * l.color[i] + (l.color[i] - 1.) * 0.58);
            }
        }
        factors
    }
    #[inline]
    fn apply(&self, p: &mut Rgba<u8>, r: Relief, contrast: f32) {
        for i in 0..3 {
            let light = r.strength * (self.x[i] * r.dx + self.y[i] * r.dy + self.ambient[i]);
            p[i] = ((p[i] as f32 + light - 128.) * (1. + contrast) + 128.5) as u8;
        }
    }
}
struct LayerLights {
    lamps: Vec<([f32; 3], [f32; 3], f32)>,
    radius: u32,
}

impl LayerLights {
    fn new(lights: &[Light], src: &RgbaImage) -> Option<Self> {
        let lamps: Vec<_> = lights
            .iter()
            .take(2)
            .filter(|l| l.power > 0.)
            .map(|l| {
                let z = (1. - l.x * l.x - l.y * l.y).max(0.).sqrt();
                ([l.x, l.y, z], l.color, l.power)
            })
            .collect();
        if lamps.is_empty() {
            return None;
        }
        Some(Self {
            lamps,
            radius: (src.width().max(src.height()) / 160).max(1),
        })
    }

    #[inline]
    fn apply(&self, src: &RgbaImage, sx: f32, sy: f32, p: &mut Rgba<u8>) {
        let (w, h) = src.dimensions();
        let x = (sx as u32).min(w - 1);
        let y = (sy as u32).min(h - 1);
        let at = |u, v| {
            let px = src.get_pixel(u, v);
            luma(px) * (px[3] as f32 / 255.)
        };
        let r = self.radius;
        let gx = at((x + r).min(w - 1), y) - at(x.saturating_sub(r), y);
        let gy = at(x, (y + r).min(h - 1)) - at(x, y.saturating_sub(r));
        let relief = Relief::at(
            2. * sx / w as f32 - 1.,
            2. * sy / h as f32 - 1.,
            gx,
            gy,
            luma(p),
        );
        let strength = 48. + 0.42 * luma(p);
        let mut channels = [p[0] as f32, p[1] as f32, p[2] as f32];
        for &([dx, dy, z], color, power) in &self.lamps {
            let incidence = (dx * relief.dx + dy * relief.dy + 0.46 * z + 0.16).clamp(-0.55, 1.);
            for i in 0..3 {
                channels[i] += power
                    * strength
                    * ((incidence - 0.19) * color[i]
                        - (1. - color[i]) * (0.32 + incidence.max(0.) * 0.85));
            }
        }
        for (out, v) in p.0.iter_mut().zip(channels) {
            *out = (v + 0.5) as u8;
        }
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
    fn photo_below(&mut self, root: &Path, index: usize, limit: u32) -> Result<(Layer, RgbaImage)> {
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
        let lighting = Lighting::new(&self.lights);
        if draft
            && w.max(h) <= 460
            && self.style == "original"
            && self.lights.iter().any(|l| l.power > 0.)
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
                    let mut relief = Vec::with_capacity((w * h) as usize);
                    let grays = image.pixels().map(luma).collect::<Vec<_>>();
                    self.scan_gray(w, h, &grays, |_, _, _, r| relief.push(r));
                    *slot = Some(Draft {
                        root: root.to_owned(),
                        layers: self.layers.clone(),
                        angle: self.angle,
                        image,
                        relief,
                    });
                }
                let cached = slot.as_ref().unwrap();
                let mut result = cached.image.clone();
                for (pixel, &r) in result.pixels_mut().zip(&cached.relief) {
                    lighting.apply(pixel, r, self.contrast);
                }
                Ok(result)
            });
        }
        let mut output = self.compose(root, w, h, draft, transparent)?;
        if self.lights.iter().all(|l| l.power == 0.)
            && self.contrast == 0.
            && matches!(self.style.as_str(), "original" | "transfer")
        {
            if self.style == "transfer" {
                self.stencil.apply(&mut output)?;
                self.paint(root, &mut output, draft, true)?;
            }
            return Ok(output);
        }
        let grays = output.pixels().map(luma).collect::<Vec<_>>();
        let mut pixels = output.pixels_mut();
        self.scan_gray(w, h, &grays, |lum, gx, gy, r| {
            let p = pixels.next().unwrap();
            let monochrome = match self.style.as_str() {
                "stencil" => Some(
                    255. - (((gx.abs() + gy.abs()) * 0.65 - 16.) * 4. + (60. - lum).max(0.) * 3.)
                        .clamp(0., 255.),
                ),
                "graphite" => Some(lum),
                "noir" => Some(((lum - 128.) * 1.45 + 120.).clamp(0., 255.)),
                _ => None,
            };
            if let Some(value) = monochrome {
                p.0[..3].fill((value + 0.5) as u8);
            }
            lighting.apply(p, r, self.contrast);
        });
        drop(grays);
        if self.style == "transfer" {
            self.stencil.apply(&mut output)?;
        }
        if matches!(self.style.as_str(), "stencil" | "transfer") {
            self.paint(root, &mut output, draft, true)?;
        }
        Ok(output)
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
        let [yaw, pitch] = self.angle;
        let flat = yaw == 0. && pitch == 0.;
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
                let preview = path.with_extension("preview.png");
                read(if reduced && w.max(h) <= 1080 && preview.exists() {
                    preview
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
            let (sn, cs) = layer.rotation.to_radians().sin_cos();
            let fit = layer.scale.max(0.01) * (wf / sw).min(hf / sh);
            let wrap = layer.wrap.projection(sw, sh);
            let skin = layer.wrap.surface(output, layer.x, layer.y);
            let identity = flat
                && skin.is_none()
                && bare.is_none()
                && wrap.is_none()
                && !layer.flip
                && layer.blend == crate::blend::Mode::Normal
                && !layer.ink
                && layer.scale == 1.
                && layer.rotation == 0.
                && layer.x == 0.
                && layer.y == 0.
                && src.dimensions() == (w, h);
            let grade = layer.grade.transform();
            let local = LayerLights::new(&layer.lights, &src);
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
                let mut u = (x as f32 + 0.5) / wf - 0.5;
                let mut v = (y as f32 + 0.5) / hf - 0.5;
                if !flat {
                    let depth = 1. - 0.52 * (yaw * u + pitch * v);
                    u /= depth * (1. - 0.25 * yaw.abs());
                    v /= depth * (1. - 0.25 * pitch.abs());
                }
                let reveal = match &bare {
                    Some(m) => {
                        let (mw, mh) = (m.width() as f32, m.height() as f32);
                        let at = |n: f32, side: f32| ((n + 0.5) * side - 0.5).clamp(0., side - 1.);
                        imageops::interpolate_bilinear(&**m, at(u, mw), at(v, mh)).unwrap()[0]
                    }
                    None => 255,
                };
                if reveal == 0 {
                    continue;
                }
                let (dx, dy) = ((u - layer.x) * wf, (v - layer.y) * hf);
                let local_x = (cs * dx + sn * dy) / fit;
                let local_y = (-sn * dx + cs * dy) / fit;
                let (local_x, local_y) = if let Some(projection) = &wrap {
                    let Some(source) = projection.source(local_x, local_y) else {
                        continue;
                    };
                    source
                } else {
                    (local_x, local_y)
                };
                let sx = (if layer.flip { -local_x } else { local_x }) + sw * 0.5;
                let sy = local_y + sh * 0.5;
                if sx < 0. || sy < 0. || sx >= sw || sy >= sh {
                    continue;
                }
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
                    lighting.apply(&src, sx, sy, &mut p);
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
    fn scan_gray(
        &self,
        w: u32,
        h: u32,
        gray: &[f32],
        mut visit: impl FnMut(f32, f32, f32, Relief),
    ) {
        let grad = |x: u32, y: u32| gray[(y * w + x) as usize];
        let r = if self.style == "stencil" {
            1
        } else {
            (w.max(h) / 150).max(1)
        };
        for y in 0..h {
            let v = (y as f32 / h as f32 - 0.5) * 2.;
            for x in 0..w {
                let u = (x as f32 / w as f32 - 0.5) * 2.;
                let lum = grad(x, y);
                let gx = grad((x + r).min(w - 1), y) - grad(x.saturating_sub(r), y);
                let gy = grad(x, (y + r).min(h - 1)) - grad(x, y.saturating_sub(r));
                visit(lum, gx, gy, Relief::at(u, v, gx, gy, lum))
            }
        }
    }
}
