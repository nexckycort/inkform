use super::holes::shrink;
use crate::Result;
use image::{imageops, GrayImage, Luma, Rgba, RgbaImage};

const EDGE: u32 = 384;
const R: i32 = 3;
const HUE: f32 = 8.;
const FADE: f32 = 0.8;
const FAR: f32 = f32::MAX;

struct Random(u32);
impl Random {
    fn below(&mut self, limit: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0 as usize % limit.max(1)
    }
    fn within(&mut self, radius: i32) -> i32 {
        self.below(2 * radius as usize + 1) as i32 - radius
    }
}

struct Level {
    image: RgbaImage,
    hole: GrayImage,
    sources: Vec<(i32, i32)>,
    valid: Vec<bool>,
    trust: Vec<f32>,
}

impl Level {
    fn new(image: RgbaImage, hole: GrayImage) -> Self {
        let (w, h) = (image.width() as i32, image.height() as i32);
        let mut valid = vec![false; (w * h) as usize];
        let mut sources = Vec::new();
        for y in R..h - R {
            for x in R..w - R {
                let clear = (-R..=R)
                    .all(|v| (-R..=R).all(|u| hole[((x + u) as u32, (y + v) as u32)][0] == 0));
                if clear {
                    valid[(y * w + x) as usize] = true;
                    sources.push((x, y));
                }
            }
        }
        let trust = trust(&hole);
        Self {
            trust,
            image,
            hole,
            sources,
            valid,
        }
    }
    fn usable(&self, (x, y): (i32, i32)) -> bool {
        let (w, h) = (self.image.width() as i32, self.image.height() as i32);
        x >= 0 && y >= 0 && x < w && y < h && self.valid[(y * w + x) as usize]
    }
    fn cost(&self, at: (i32, i32), from: (i32, i32), limit: f32) -> f32 {
        let (w, h) = (self.image.width() as i32, self.image.height() as i32);
        let mut sum = 0.;
        for v in -R..=R {
            for u in -R..=R {
                let (x, y) = (at.0 + u, at.1 + v);
                if x < 0 || y < 0 || x >= w || y >= h {
                    continue;
                }
                let a = self.image[(x as u32, y as u32)];
                let b = self.image[((from.0 + u) as u32, (from.1 + v) as u32)];
                let weight = if self.hole[(x as u32, y as u32)][0] == 0 {
                    4.
                } else {
                    1.
                };
                let d = [0, 1, 2, 3].map(|c| f32::from(a[c]) - f32::from(b[c]));
                let hue = (d[0] - d[1]).powi(2) + (d[1] - d[2]).powi(2);
                sum += weight * (d.iter().map(|d| d * d).sum::<f32>() + HUE * hue);
            }
            if sum >= limit {
                return FAR;
            }
        }
        sum
    }
    /// Alternates patch matching and weighted voting, leaving pixels outside the hole intact.
    fn synthesize(&mut self, field: &mut [(i32, i32)], rounds: usize, random: &mut Random) {
        let (w, h) = (self.image.width() as i32, self.image.height() as i32);
        let targets = (0..w * h)
            .map(|i| (i % w, i / w))
            .filter(|&(x, y)| {
                (-R..=R).any(|v| {
                    (-R..=R).any(|u| {
                        let (x, y) = (x + u, y + v);
                        x >= 0 && y >= 0 && x < w && y < h && self.hole[(x as u32, y as u32)][0] > 0
                    })
                })
            })
            .collect::<Vec<_>>();
        let mut costs = vec![FAR; field.len()];
        for round in 0..rounds {
            for &(x, y) in &targets {
                let i = (y * w + x) as usize;
                if !self.usable(field[i]) {
                    field[i] = self.sources[random.below(self.sources.len())];
                }
                costs[i] = self.cost((x, y), field[i], FAR);
            }
            for pass in 0..2 {
                let step = if (round + pass) % 2 == 0 { 1 } else { -1 };
                for n in 0..targets.len() {
                    let (x, y) = targets[if step > 0 { n } else { targets.len() - 1 - n }];
                    let i = (y * w + x) as usize;
                    let mut candidates = Vec::with_capacity(12);
                    for (dx, dy) in [(step, 0), (0, step)] {
                        let (px, py) = (x - dx, y - dy);
                        if px >= 0 && py >= 0 && px < w && py < h {
                            let from = field[(py * w + px) as usize];
                            candidates.push((from.0 + dx, from.1 + dy));
                        }
                    }
                    let mut reach = w.max(h);
                    while reach > 0 {
                        let from = field[i];
                        candidates
                            .push((from.0 + random.within(reach), from.1 + random.within(reach)));
                        reach /= 2;
                    }
                    for candidate in candidates {
                        if self.usable(candidate) {
                            let cost = self.cost((x, y), candidate, costs[i]);
                            if cost < costs[i] {
                                costs[i] = cost;
                                field[i] = candidate;
                            }
                        }
                    }
                }
            }
            self.vote(&targets, field, &costs);
        }
    }
    fn vote(&mut self, targets: &[(i32, i32)], field: &[(i32, i32)], costs: &[f32]) {
        let (w, h) = (self.image.width() as i32, self.image.height() as i32);
        let mut order = targets
            .iter()
            .map(|&(x, y)| costs[(y * w + x) as usize])
            .collect::<Vec<_>>();
        order.sort_unstable_by(f32::total_cmp);
        let sigma = order[order.len() * 3 / 4].max(200.);
        let mut sums = vec![[0f32; 5]; field.len()];
        for &(x, y) in targets {
            let i = (y * w + x) as usize;
            let weight = self.trust[i] * (-costs[i] / (2. * sigma)).exp().max(1e-6);
            for v in -R..=R {
                for u in -R..=R {
                    let (px, py) = (x + u, y + v);
                    if px < 0 || py < 0 || px >= w || py >= h {
                        continue;
                    }
                    let p = self.image[((field[i].0 + u) as u32, (field[i].1 + v) as u32)];
                    let sum = &mut sums[(py * w + px) as usize];
                    for c in 0..4 {
                        sum[c] += weight * f32::from(p[c]);
                    }
                    sum[4] += weight;
                }
            }
        }
        for ((pixel, mark), sum) in self.image.pixels_mut().zip(self.hole.pixels()).zip(sums) {
            if sum[4] > 0. && mark[0] > 0 {
                for c in 0..4 {
                    pixel[c] = (sum[c] / sum[4] + 0.5) as u8;
                }
            }
        }
    }
    /// Measures the color step at the rim and eases it across the hole. The correction is
    /// harmonic, so it never exceeds the steps it was measured from.
    fn membrane(&self, field: &[(i32, i32)]) -> Vec<[f32; 4]> {
        let (w, h) = (self.image.width() as i32, self.image.height() as i32);
        let at = |x: i32, y: i32| self.image[(x as u32, y as u32)].0.map(f32::from);
        let mut rim = vec![[0f32; 5]; field.len()];
        let mut open = Vec::new();
        for (i, mark) in self.hole.pixels().enumerate() {
            let from = field[i];
            if mark[0] == 0 || !self.usable(from) {
                continue;
            }
            let (x, y) = (i as i32 % w, i as i32 / w);
            let own = at(from.0, from.1);
            let blended = at(x, y);
            let mut near = Vec::with_capacity(4);
            for (dx, dy) in [(-1, 0), (1, 0), (0, -1), (0, 1)] {
                let (u, v) = (x + dx, y + dy);
                if u < 0 || v < 0 || u >= w || v >= h {
                    continue;
                }
                let j = (v * w + u) as usize;
                near.push(j);
                if self.hole.as_raw()[j] == 0 {
                    let next = at(from.0 + dx, from.1 + dy);
                    let known = at(u, v);
                    for c in 0..4 {
                        rim[j][c] += known[c] - (blended[c] + next[c] - own[c]);
                    }
                    rim[j][4] += 1.;
                }
            }
            open.push((i, [0, 1, 2, 3].map(|c| blended[c] - own[c]), near));
        }
        let strokes = strokes(&rim, w as usize);
        for (_, _, near) in &mut open {
            near.retain(|&j| !strokes[j]);
        }
        let mut shift = rim
            .into_iter()
            .map(|r| [0, 1, 2, 3].map(|c| if r[4] > 0. { r[c] / r[4] } else { 0. }))
            .collect::<Vec<[f32; 4]>>();
        for _ in 0..w.max(h) {
            for (i, _, near) in open.iter().filter(|(_, _, near)| !near.is_empty()) {
                for c in 0..4 {
                    let goal = near.iter().map(|&j| shift[j][c]).sum::<f32>() / near.len() as f32;
                    shift[*i][c] += 1.85 * (goal - shift[*i][c]);
                }
            }
        }
        for (i, blend, _) in open {
            for c in 0..4 {
                shift[i][c] += blend[c];
            }
        }
        shift
    }
}

/// Marks rim pixels whose step is a line cut by the hole. Their color is ink, and spreading it
/// would smudge the fill.
fn strokes(rim: &[[f32; 5]], width: usize) -> Vec<bool> {
    let size = |r: &[f32; 5]| r[..3].iter().fold(0f32, |m, v| m.max(v.abs())) / r[4];
    let mut steps = rim
        .iter()
        .filter(|r| r[4] > 0.)
        .map(size)
        .collect::<Vec<_>>();
    steps.sort_unstable_by(f32::total_cmp);
    let limit = steps.get(steps.len() / 2).map_or(0., |m| m * 4.).max(40.);
    let mut marks = vec![false; rim.len()];
    for (i, r) in rim.iter().enumerate() {
        if r[4] > 0. && size(r) > limit {
            for y in [-2isize, -1, 0, 1, 2] {
                for x in [-2, -1, 0, 1, 2] {
                    let j = i as isize + y * width as isize + x;
                    if let Some(mark) = usize::try_from(j).ok().and_then(|j| marks.get_mut(j)) {
                        *mark = rim[j as usize][4] > 0.;
                    }
                }
            }
        }
    }
    marks
}

/// Weighs patches by how close they are to real pixels.
fn trust(hole: &GrayImage) -> Vec<f32> {
    let (w, h) = (hole.width() as usize, hole.height() as usize);
    let mut trust = hole
        .pixels()
        .map(|p| if p[0] == 0 { 1. } else { 0f32 })
        .collect::<Vec<_>>();
    for y in 0..h {
        for x in 0..w {
            let left = if x > 0 { trust[y * w + x - 1] } else { 0. };
            let above = if y > 0 { trust[(y - 1) * w + x] } else { 0. };
            trust[y * w + x] = trust[y * w + x].max(left.max(above) * FADE);
        }
    }
    for y in (0..h).rev() {
        for x in (0..w).rev() {
            let right = if x + 1 < w { trust[y * w + x + 1] } else { 0. };
            let below = if y + 1 < h {
                trust[(y + 1) * w + x]
            } else {
                0.
            };
            trust[y * w + x] = trust[y * w + x].max(right.max(below) * FADE);
        }
    }
    trust
}

/// Seeds the hole from its rim inward so the coarsest match starts from nearby colors.
fn diffuse(image: &mut RgbaImage, hole: &GrayImage) {
    let (w, h) = image.dimensions();
    let mut open = hole.clone();
    loop {
        let mut next = Vec::new();
        for (x, y, _) in open.enumerate_pixels().filter(|(_, _, p)| p[0] > 0) {
            let mut sum = [0u32; 5];
            for v in y.saturating_sub(1)..(y + 2).min(h) {
                for u in x.saturating_sub(1)..(x + 2).min(w) {
                    if open[(u, v)][0] == 0 {
                        for c in 0..4 {
                            sum[c] += u32::from(image[(u, v)][c]);
                        }
                        sum[4] += 1;
                    }
                }
            }
            if sum[4] > 0 {
                let color = [0, 1, 2, 3].map(|c| (sum[c] / sum[4]) as u8);
                next.push((x, y, Rgba(color)));
            }
        }
        if next.is_empty() {
            break;
        }
        for (x, y, color) in next {
            image[(x, y)] = color;
            open[(x, y)] = Luma([0]);
        }
    }
    let at = |x: u32, y: u32| (y * w + x) as usize;
    let mut tone = image
        .pixels()
        .map(|p| p.0.map(f32::from))
        .collect::<Vec<_>>();
    for _ in 0..w.max(h) * 2 {
        for (x, y, _) in hole.enumerate_pixels().filter(|(_, _, p)| p[0] > 0) {
            let near = [
                at(x.saturating_sub(1), y),
                at((x + 1).min(w - 1), y),
                at(x, y.saturating_sub(1)),
                at(x, (y + 1).min(h - 1)),
            ];
            let i = at(x, y);
            for c in 0..4 {
                let goal = near.iter().map(|&j| tone[j][c]).sum::<f32>() / 4.;
                tone[i][c] += 1.7 * (goal - tone[i][c]);
            }
        }
    }
    for ((pixel, mark), tone) in image.pixels_mut().zip(hole.pixels()).zip(tone) {
        if mark[0] > 0 {
            *pixel = Rgba(tone.map(|v| (v + 0.5) as u8));
        }
    }
}

/// Rebuilds marked pixels with texture sampled from the rest of the image.
pub(super) fn fill(image: &mut RgbaImage, hole: &GrayImage) -> Result<()> {
    let (w, h) = image.dimensions();
    let (mut left, mut top, mut right, mut bottom) = (w, h, 0, 0);
    for (x, y, p) in hole.enumerate_pixels() {
        if p[0] > 0 {
            left = left.min(x);
            top = top.min(y);
            right = right.max(x + 1);
            bottom = bottom.max(y + 1);
        }
    }
    if right <= left {
        return Err("Paint the area to fill.".into());
    }
    let pad = (right - left).max(bottom - top).max(64);
    let (x0, y0) = (left.saturating_sub(pad), top.saturating_sub(pad));
    let (x1, y1) = ((right + pad).min(w), (bottom + pad).min(h));
    let crop = imageops::crop_imm(image, x0, y0, x1 - x0, y1 - y0).to_image();
    let marks = imageops::crop_imm(hole, x0, y0, x1 - x0, y1 - y0).to_image();
    let (cw, ch) = crop.dimensions();
    let edge = cw.max(ch);
    let mut sizes = Vec::new();
    let mut size = edge.min(EDGE);
    loop {
        let side = |v: u32| (v * size).div_ceil(edge).max(1);
        sizes.push((side(cw), side(ch)));
        if size <= 64 {
            break;
        }
        size /= 2;
    }
    let mut random = Random(0x9e37_79b9);
    let mut previous: Option<(Level, Vec<(i32, i32)>)> = None;
    for (index, &(lw, lh)) in sizes.iter().enumerate().rev() {
        let (small, small_hole) = shrink(&crop, &marks, lw, lh);
        let mut level = Level::new(small, small_hole);
        if level.sources.len() < 40 {
            if index > 0 {
                continue;
            }
            return Err("Leave more of the image around the area to fill.".into());
        }
        let mut field = vec![(-1, -1); (lw * lh) as usize];
        if let Some((coarse, offsets)) = &previous {
            let (pw, ph) = coarse.image.dimensions();
            for y in 0..lh {
                for x in 0..lw {
                    let (px, py) = (x * pw / lw, y * ph / lh);
                    let from = offsets[(py * pw + px) as usize];
                    if from.0 >= 0 {
                        let scaled =
                            |v: i32, p: u32, a: u32, b: u32| (v - p as i32) * a as i32 / b as i32;
                        field[(y * lw + x) as usize] = (
                            x as i32 + scaled(from.0, px, lw, pw),
                            y as i32 + scaled(from.1, py, lh, ph),
                        );
                    }
                }
            }
            let larger = imageops::resize(&coarse.image, lw, lh, imageops::FilterType::Triangle);
            for (x, y, p) in level.hole.enumerate_pixels() {
                if p[0] > 0 {
                    level.image[(x, y)] = larger[(x, y)];
                }
            }
        } else {
            diffuse(&mut level.image, &level.hole);
        }
        level.synthesize(&mut field, if index == 0 { 3 } else { 6 }, &mut random);
        previous = Some((level, field));
    }
    let (level, field) = previous.ok_or("Leave more of the image around the area to fill.")?;
    let (lw, lh) = level.image.dimensions();
    let light = level.membrane(&field);
    let (sx, sy) = (cw as f32 / lw as f32, ch as f32 / lh as f32);
    for (x, y, p) in marks.enumerate_pixels() {
        if p[0] == 0 {
            continue;
        }
        let u = (x as f32 + 0.5) / sx - 0.5;
        let v = (y as f32 + 0.5) / sy - 0.5;
        let mut sum = [0f32; 5];
        let mut shift = [0f32; 5];
        for (cx, cy) in [(0., 0.), (1., 0.), (0., 1.), (1., 1.)] {
            let gx = (u.floor() + cx).clamp(0., lw as f32 - 1.);
            let gy = (v.floor() + cy).clamp(0., lh as f32 - 1.);
            let cell = gy as usize * lw as usize + gx as usize;
            let from = field[cell];
            let weight = (1. - (u - gx).abs()).max(0.) * (1. - (v - gy).abs()).max(0.) + 0.001;
            for c in 0..4 {
                shift[c] += weight * light[cell][c];
            }
            shift[4] += weight;
            if from.0 < 0 {
                continue;
            }
            let px = x as f32 + (from.0 as f32 - gx) * sx;
            let py = y as f32 + (from.1 as f32 - gy) * sy;
            let px = px.round().clamp(0., cw as f32 - 1.) as u32;
            let py = py.round().clamp(0., ch as f32 - 1.) as u32;
            if marks[(px, py)][0] > 0 {
                continue;
            }
            for c in 0..4 {
                sum[c] += weight * f32::from(crop[(px, py)][c]);
            }
            sum[4] += weight;
        }
        let color = if sum[4] > 0. {
            [0, 1, 2, 3].map(|c| sum[c] / sum[4])
        } else {
            let near = ((x * lw / cw).min(lw - 1), (y * lh / ch).min(lh - 1));
            level.image[near].0.map(f32::from)
        };
        let pixel = Rgba([0, 1, 2, 3].map(|c| (color[c] + shift[c] / shift[4] + 0.5) as u8));
        image[(x + x0, y + y0)] = pixel;
    }
    Ok(())
}
