use super::regions;
use crate::Result;
use image::{GrayImage, RgbaImage};

const EDGE: u32 = 512;

struct Element {
    cells: usize,
    center: [f32; 2],
    label: usize,
}

fn spread(cells: &[bool], width: usize, radius: usize) -> Vec<bool> {
    let height = cells.len() / width;
    let pass = |source: &[bool], step: usize, count: usize, line: usize, lines: usize| {
        let mut result = vec![false; source.len()];
        for l in 0..lines {
            for i in 0..count {
                if source[l * line + i * step] {
                    for j in i.saturating_sub(radius)..(i + radius + 1).min(count) {
                        result[l * line + j * step] = true;
                    }
                }
            }
        }
        result
    };
    let rows = pass(cells, 1, width, width, height);
    pass(&rows, width, height, 1, width)
}

/// Splits visible marks that do not touch into one mask each, in reading order.
pub(super) fn separate(
    source: &RgbaImage,
    mask: &GrayImage,
    limit: usize,
) -> Result<Vec<GrayImage>> {
    let (w, h) = source.dimensions();
    let paper = regions::select(source, None, 0.32).ok();
    let visible = |x: u32, y: u32| {
        let cut = paper.as_ref().map_or(255, |p| p[(x, y)][0]);
        if source[(x, y)][3] < 8 {
            0
        } else {
            mask[(x, y)][0].min(cut)
        }
    };
    let step = w.max(h).div_ceil(EDGE).max(1);
    let width = w.div_ceil(step) as usize;
    let mut cells = vec![false; width * h.div_ceil(step) as usize];
    for y in 0..h {
        for x in 0..w {
            if visible(x, y) >= 64 {
                cells[(y / step) as usize * width + (x / step) as usize] = true;
            }
        }
    }
    let radius = (width.max(cells.len() / width) / 128).max(1);
    let joined = spread(&cells, width, radius);
    let mut labels = vec![usize::MAX; cells.len()];
    let mut elements = Vec::new();
    let mut queue = Vec::new();
    for start in 0..cells.len() {
        if !joined[start] || labels[start] != usize::MAX {
            continue;
        }
        let label = elements.len();
        labels[start] = label;
        queue.push(start);
        let mut count = 0;
        let mut total = [0., 0.];
        while let Some(i) = queue.pop() {
            let (x, y) = (i % width, i / width);
            if cells[i] {
                count += 1;
                total[0] += x as f32;
                total[1] += y as f32;
            }
            let mut visit = |j: usize| {
                if joined[j] && labels[j] == usize::MAX {
                    labels[j] = label;
                    queue.push(j);
                }
            };
            if x > 0 {
                visit(i - 1);
            }
            if x + 1 < width {
                visit(i + 1);
            }
            if y > 0 {
                visit(i - width);
            }
            if i + width < cells.len() {
                visit(i + width);
            }
        }
        elements.push(Element {
            cells: count,
            center: total.map(|v| v / count.max(1) as f32),
            label,
        });
    }
    let mut ranked = (0..elements.len()).collect::<Vec<_>>();
    ranked.sort_by_key(|&i| std::cmp::Reverse(elements[i].cells));
    let speck = (cells.len() / 2000).max(4);
    let mut kept = ranked
        .into_iter()
        .take(limit)
        .filter(|&i| elements[i].cells >= speck)
        .collect::<Vec<_>>();
    if kept.len() < 2 {
        return Err("The marks are connected. Paint an area in Select to extract it.".into());
    }
    let band = (cells.len() / width) as f32 / 4.;
    kept.sort_by(|&a, &b| {
        let key = |i: usize| (elements[i].center[1] / band).floor();
        key(a)
            .total_cmp(&key(b))
            .then(elements[a].center[0].total_cmp(&elements[b].center[0]))
    });
    let owner = elements
        .iter()
        .map(|item| {
            kept.iter()
                .position(|&k| elements[k].label == item.label)
                .unwrap_or_else(|| {
                    let distance = |k: usize| {
                        let center = elements[kept[k]].center;
                        (center[0] - item.center[0]).powi(2) + (center[1] - item.center[1]).powi(2)
                    };
                    (0..kept.len())
                        .min_by(|&a, &b| distance(a).total_cmp(&distance(b)))
                        .unwrap_or(0)
                })
        })
        .collect::<Vec<_>>();
    let mut masks = vec![GrayImage::new(w, h); kept.len()];
    for y in 0..h {
        for x in 0..w {
            let label = labels[(y / step) as usize * width + (x / step) as usize];
            if label != usize::MAX {
                masks[owner[label]][(x, y)][0] = visible(x, y);
            }
        }
    }
    Ok(masks)
}
