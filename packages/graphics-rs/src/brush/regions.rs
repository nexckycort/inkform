use crate::Result;
use image::{GrayImage, Luma, Rgba, RgbaImage};
use std::collections::VecDeque;

fn distance(a: Rgba<u8>, b: Rgba<u8>) -> u16 {
    a[0].abs_diff(b[0])
        .max(a[1].abs_diff(b[1]))
        .max(a[2].abs_diff(b[2])) as u16
}

fn backdrop(image: &RgbaImage) -> Result<Rgba<u8>> {
    let (w, h) = image.dimensions();
    let mut bins = vec![[0u32; 4]; 4096];
    let mut add = |x, y| {
        let [r, g, b, a] = image.get_pixel(x, y).0;
        if a < 32 {
            return;
        }
        let i = ((r as usize >> 4) << 8) | ((g as usize >> 4) << 4) | (b as usize >> 4);
        let bin = &mut bins[i];
        bin[0] += r as u32;
        bin[1] += g as u32;
        bin[2] += b as u32;
        bin[3] += 1;
    };
    for y in 0..h {
        add(0, y);
        add(w - 1, y);
    }
    for x in 0..w {
        add(x, 0);
        add(x, h - 1);
    }
    let [r, g, b, n] = bins.into_iter().max_by_key(|bin| bin[3]).unwrap();
    if n == 0 {
        return Err("Transparent edges. Mark the object to keep.".into());
    }
    Ok(Rgba([(r / n) as u8, (g / n) as u8, (b / n) as u8, 255]))
}

pub(super) fn select(
    image: &RgbaImage,
    seeds: Option<GrayImage>,
    tolerance: f32,
) -> Result<GrayImage> {
    let (w, h) = image.dimensions();
    let background = seeds.is_none();
    let limit = (tolerance * 136.) as u16 + 4;
    let gradient = (limit / 2).max(8);
    let mut queue = VecDeque::new();
    let mut selected = GrayImage::new(w, h);
    if let Some(marked) = seeds {
        for (x, y, alpha) in marked.enumerate_pixels() {
            if alpha[0] < 64 || image.get_pixel(x, y)[3] < 8 {
                continue;
            }
            selected.put_pixel(x, y, Luma([255]));
        }
        for (x, y, pixel) in selected.enumerate_pixels() {
            if pixel[0] > 0 && neighbours(x, y, w, h).any(|(x, y)| selected.get_pixel(x, y)[0] == 0)
            {
                queue.push_back((x, y, *image.get_pixel(x, y)));
            }
        }
        if queue.is_empty() {
            return Err("Mark a smaller area on the selected layer.".into());
        }
    } else {
        let reference = backdrop(image)?;
        let mut add = |x, y| {
            let pixel = *image.get_pixel(x, y);
            if distance(reference, pixel) <= limit && selected.get_pixel(x, y)[0] == 0 {
                selected.put_pixel(x, y, Luma([255]));
                queue.push_back((x, y, reference));
            }
        };
        for y in 0..h {
            add(0, y);
            add(w - 1, y);
        }
        for x in 0..w {
            add(x, 0);
            add(x, h - 1);
        }
    }
    while let Some((x, y, reference)) = queue.pop_front() {
        let current = *image.get_pixel(x, y);
        for (nx, ny) in neighbours(x, y, w, h) {
            let opacity = &mut selected.get_pixel_mut(nx, ny)[0];
            if *opacity == 255 {
                continue;
            }
            let pixel = *image.get_pixel(nx, ny);
            if pixel[3] < 8 {
                continue;
            }
            let difference = distance(reference, pixel);
            let edge = distance(current, pixel);
            if difference <= limit && edge <= gradient {
                *opacity = 255;
                queue.push_back((nx, ny, reference));
            } else if difference <= limit + 12 && edge <= gradient + 12 {
                *opacity = (*opacity).max(
                    (255 - 20
                        * (difference
                            .saturating_sub(limit)
                            .max(edge.saturating_sub(gradient)))) as u8,
                );
            }
        }
    }
    if background {
        for value in selected.iter_mut() {
            *value = 255 - *value;
        }
    }
    Ok(selected)
}

fn neighbours(x: u32, y: u32, w: u32, h: u32) -> impl Iterator<Item = (u32, u32)> {
    [
        (x.wrapping_sub(1), y),
        (x + 1, y),
        (x, y.wrapping_sub(1)),
        (x, y + 1),
    ]
    .into_iter()
    .filter(move |&(u, v)| u < w && v < h)
}
