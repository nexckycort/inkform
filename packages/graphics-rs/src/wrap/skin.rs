use image::{Rgba, RgbaImage};

pub(crate) fn is_skin(pixel: &Rgba<u8>) -> bool {
    let [r, g, b, a] = pixel.0.map(f32::from);
    let warmth = (r - b) / (r + g + b + 32.);
    a >= 128. && (0.012..0.52).contains(&warmth) && r + 2. >= g && g + 14. >= b && r < g * 2.2 + 16.
}

pub(crate) struct SkinMap {
    width: usize,
    step: u32,
    mask: Vec<u8>,
    pub seed: [f32; 2],
    pub color: Rgba<u8>,
}

impl SkinMap {
    pub fn detect(photo: &RgbaImage, origin: [f32; 2]) -> Option<Self> {
        let (w, h) = photo.dimensions();
        let step = w.max(h).div_ceil(256).max(1);
        let width = w.div_ceil(step) as usize;
        let height = h.div_ceil(step) as usize;
        let point = |i: usize| {
            let x = (i % width) as u32 * step + step / 2;
            let y = (i / width) as u32 * step + step / 2;
            (x.min(w - 1), y.min(h - 1))
        };
        let mut mask: Vec<_> = (0..width * height)
            .map(|i| u8::from(is_skin(&photo[point(i)])))
            .collect();
        let mut queue = Vec::new();
        let mut selected = Vec::new();
        let mut best = 0.;
        for start in 0..mask.len() {
            if mask[start] != 1 {
                continue;
            }
            queue.clear();
            queue.push(start);
            mask[start] = 0;

            let mut nearest = f32::MAX;
            let mut cursor = 0;
            while cursor < queue.len() {
                let i = queue[cursor];
                cursor += 1;
                let (x, y) = point(i);

                nearest =
                    nearest.min((x as f32 - origin[0]).powi(2) + (y as f32 - origin[1]).powi(2));
                let mut visit = |j: usize| {
                    if mask[j] == 1 {
                        mask[j] = 0;
                        queue.push(j);
                    }
                };
                if i % width > 0 {
                    visit(i - 1);
                }
                if i % width + 1 < width {
                    visit(i + 1);
                }
                if i >= width {
                    visit(i - width);
                }
                if i + width < width * height {
                    visit(i + width);
                }
            }
            if queue.len() < 12 {
                continue;
            }
            let radius = w.max(h) as f32 * 0.08;
            let score = (queue.len() as f32).sqrt() / (radius * radius + nearest);
            if score > best {
                best = score;
                selected.clone_from(&queue);
            }
        }
        if selected.is_empty() {
            return None;
        }
        let mut center = [0., 0.];
        for &i in &selected {
            mask[i] = 255;
            let (x, y) = point(i);
            center[0] += x as f32;
            center[1] += y as f32;
        }
        let [cx, cy] = center.map(|v| v / selected.len() as f32);
        let mut color = [0u64; 3];
        let mut distance = f32::MAX;
        let mut seed = [cx, cy];
        for &i in &selected {
            let (x, y) = point(i);
            for (c, v) in color.iter_mut().zip(photo[(x, y)].0) {
                *c += v as u64;
            }
            let d = (x as f32 - cx).powi(2) + (y as f32 - cy).powi(2);
            if d < distance {
                distance = d;
                seed = [x as f32, y as f32];
            }
        }
        let [r, g, b] = color.map(|v| (v / selected.len() as u64) as u8);
        // Fill only enclosed gaps so dark ink can be covered without painting beyond the limb.
        queue.clear();
        for i in 0..mask.len() {
            if mask[i] == 0
                && (i < width
                    || i >= mask.len() - width
                    || i % width == 0
                    || i % width == width - 1)
            {
                queue.push(i);
                mask[i] = 1;
            }
        }
        while let Some(i) = queue.pop() {
            for j in [i.wrapping_sub(width), i + width, i.wrapping_sub(1), i + 1] {
                if mask.get(j) == Some(&0) {
                    mask[j] = 1;
                    queue.push(j);
                }
            }
        }
        for v in &mut mask {
            if *v == 1 {
                *v = 0;
            } else if *v == 0 {
                *v = 128;
            }
        }
        Some(Self {
            width,
            step,
            mask,
            seed,
            color: Rgba([r, g, b, 255]),
        })
    }

    pub fn classify(&self, x: u32, y: u32) -> u8 {
        self.mask[(y / self.step) as usize * self.width + (x / self.step) as usize]
    }
}
