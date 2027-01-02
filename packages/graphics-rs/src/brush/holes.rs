use image::{imageops, GrayImage, Luma, RgbaImage};

pub(super) fn shrink(
    image: &RgbaImage,
    hole: &GrayImage,
    w: u32,
    h: u32,
) -> (RgbaImage, GrayImage) {
    let small = imageops::resize(image, w, h, imageops::FilterType::Triangle);
    let mut marks = GrayImage::new(w, h);
    for (x, y, p) in hole.enumerate_pixels() {
        if p[0] > 0 {
            let u = (u64::from(x) * u64::from(w) / u64::from(hole.width())) as u32;
            let v = (u64::from(y) * u64::from(h) / u64::from(hole.height())) as u32;
            marks[(u, v)] = Luma([255]);
        }
    }
    (small, grow(&marks))
}

fn grow(marks: &GrayImage) -> GrayImage {
    let (w, h) = marks.dimensions();
    GrayImage::from_fn(w, h, |x, y| {
        let near = (y.saturating_sub(1)..(y + 2).min(h))
            .any(|v| (x.saturating_sub(1)..(x + 2).min(w)).any(|u| marks[(u, v)][0] > 0));
        Luma([if near { 255 } else { 0 }])
    })
}

/// Widens a cutout so its soft rim is rebuilt too.
pub(super) fn around(subject: &GrayImage, radius: u32) -> GrayImage {
    let (w, h) = subject.dimensions();
    let mut rows = GrayImage::new(w, h);
    for (x, y, p) in subject.enumerate_pixels() {
        if p[0] > 0
            && (x == 0 || x + 1 == w || subject[(x - 1, y)][0] == 0 || subject[(x + 1, y)][0] == 0)
        {
            for u in x.saturating_sub(radius)..(x + radius + 1).min(w) {
                rows[(u, y)] = Luma([255]);
            }
        } else if p[0] > 0 {
            rows[(x, y)] = Luma([255]);
        }
    }
    let mut result = rows.clone();
    for (x, y, p) in rows.enumerate_pixels() {
        if p[0] > 0
            && (y == 0 || y + 1 == h || rows[(x, y - 1)][0] == 0 || rows[(x, y + 1)][0] == 0)
        {
            for v in y.saturating_sub(radius)..(y + radius + 1).min(h) {
                result[(x, v)] = Luma([255]);
            }
        }
    }
    result
}
