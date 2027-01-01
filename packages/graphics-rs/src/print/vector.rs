use super::{ink, Plan};
use crate::Result;
use image::RgbaImage;
use std::fmt::Write;

// Each pixel contributes only its exposed sides. Shared edges disappear,
// leaving closed paths with opposite winding around unprinted islands.
pub(super) fn trace(plan: &Plan, img: &RgbaImage) -> Result<String> {
    let crop = plan.crop;
    let (w, h) = (crop.width as usize, crop.height as usize);
    let stride = w + 1;
    let mut edges = vec![0_u8; stride * (h + 1)];
    let black = |x: usize, y: usize| ink(img, crop.x + x as u32, crop.y + y as u32);
    for y in 0..h {
        for x in 0..w {
            if !black(x, y) {
                continue;
            }
            let i = y * stride + x;
            if y == 0 || !black(x, y - 1) {
                edges[i] |= 1;
            }
            if x + 1 == w || !black(x + 1, y) {
                edges[i + 1] |= 2;
            }
            if y + 1 == h || !black(x, y + 1) {
                edges[i + stride + 1] |= 4;
            }
            if x == 0 || !black(x - 1, y) {
                edges[i + stride] |= 8;
            }
        }
    }
    let mut svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="{:.4}mm" height="{:.4}mm" viewBox="0 0 {w} {h}"><path fill-rule="evenodd" "#,
        plan.width, plan.height
    );
    if plan.mirror {
        write!(svg, r#"transform="translate({w} 0) scale(-1 1)" "#)?;
    }
    svg.push_str("d=\"");
    let mut found = false;
    for start in 0..edges.len() {
        while edges[start] != 0 {
            found = true;
            let mut i = start;
            let mut dir = edges[i].trailing_zeros();
            write!(svg, "M{} {}", i % stride, i / stride)?;
            loop {
                edges[i] &= !(1 << dir);
                i = match dir {
                    0 => i + 1,
                    1 => i + stride,
                    2 => i - 1,
                    _ => i - stride,
                };
                if i == start {
                    svg.push('Z');
                    break;
                }
                let next = [(dir + 1) % 4, dir, (dir + 3) % 4]
                    .into_iter()
                    .find(|d| edges[i] & (1 << d) != 0)
                    .ok_or("Broken stencil contour")?;
                if dir != next {
                    if dir % 2 == 0 {
                        write!(svg, "H{}", i % stride)?;
                    } else {
                        write!(svg, "V{}", i / stride)?;
                    }
                    if svg.len() > 16 * 1024 * 1024 {
                        return Err("Too many paths. Reduce detail or remove shadow dots.".into());
                    }
                }
                dir = next;
            }
        }
    }
    if !found {
        return Err("No dark shapes found. Increase the stencil contrast.".into());
    }
    svg.push_str("\"/></svg>");
    Ok(svg)
}
