use super::Pattern;

// Preserve junctions and endpoints while stripping one boundary at a time.
fn thin(ink: &mut [u8], w: usize, h: usize) {
    if w < 3 || h < 3 {
        return;
    }
    for _ in 0..12 {
        let mut changed = false;
        for pass in 0..2 {
            for y in 1..h - 1 {
                for i in y * w + 1..(y + 1) * w - 1 {
                    if ink[i] == 0 {
                        continue;
                    }
                    let p = [
                        i - w,
                        i - w + 1,
                        i + 1,
                        i + w + 1,
                        i + w,
                        i + w - 1,
                        i - 1,
                        i - w - 1,
                    ]
                    .map(|k| ink[k] != 0);
                    let count = p.iter().filter(|&&x| x).count();
                    if !(2..=6).contains(&count) {
                        continue;
                    }
                    let transitions = (0..8).filter(|&k| !p[k] && p[(k + 1) % 8]).count();
                    let [n, _, e, _, s, _, w, _] = p;
                    let preserve = if pass == 0 {
                        e && s && (n || w)
                    } else {
                        w && n && (e || s)
                    };
                    if transitions == 1 && !preserve {
                        ink[i] = 1;
                        changed = true;
                    }
                }
            }
            for v in ink.iter_mut() {
                if *v == 1 {
                    *v = 0;
                }
            }
        }
        if !changed {
            break;
        }
    }
}

pub(super) fn trace(
    ink: &mut [u8],
    w: usize,
    h: usize,
    pattern: Pattern,
    spacing: f32,
    spread: f32,
) {
    for p in ink.iter_mut() {
        *p = if *p >= 128 { 255 } else { 0 };
    }
    thin(ink, w, h);
    if pattern == Pattern::Solid {
        return;
    }
    let gap = 2. * spread + (w.max(h) as f32 * (0.002 + spacing * 0.009)).max(2.);
    let mark = match pattern {
        Pattern::Dot => 1.,
        _ => 1.6 * gap,
    };
    for start in 0..ink.len() {
        if ink[start] != 255 {
            continue;
        }
        let mut i = start;
        let mut distance = 0.;
        let mut heading = (0, 0);
        loop {
            ink[i] = if distance < mark { 128 } else { 0 };
            let (x, y) = ((i % w) as i32, (i / w) as i32);
            let mut next = None;
            let mut best = i32::MIN;
            for (dx, dy) in [
                (1, 0),
                (0, 1),
                (-1, 0),
                (0, -1),
                (1, 1),
                (-1, 1),
                (1, -1),
                (-1, -1),
            ] {
                let (a, b) = ((x + dx) as usize, (y + dy) as usize);
                if a >= w || b >= h || ink[b * w + a] != 255 {
                    continue;
                }
                let score = 4 * (dx * heading.0 + dy * heading.1) - dx * dx - dy * dy;
                if score > best {
                    next = Some((b * w + a, (dx, dy)));
                    best = score;
                }
            }
            let Some((j, dir)) = next else {
                break;
            };
            i = j;
            heading = dir;
            distance += if dir.0 != 0 && dir.1 != 0 {
                std::f32::consts::SQRT_2
            } else {
                1.
            };
            if distance >= mark + gap {
                distance = 0.;
            }
        }
    }
    for v in ink {
        if *v != 0 {
            *v = 255;
        }
    }
}

pub(super) fn calibrate(ink: &mut [u8], w: usize, h: usize, diameter: usize) {
    if diameter <= 1 {
        return;
    }
    let before = (diameter - 1) / 2;
    let after = diameter / 2;
    let mut sum = vec![0u32; w.max(h) + 1];
    let mut expand = |start: usize, length: usize, stride: usize| {
        for i in 0..length {
            sum[i + 1] = sum[i] + u32::from(ink[start + i * stride] > 0);
        }
        for i in 0..length {
            let filled = sum[(i + after + 1).min(length)] > sum[i.saturating_sub(before)];
            ink[start + i * stride] = if filled { 255 } else { 0 };
        }
    };
    for y in 0..h {
        expand(y * w, w, 1);
    }
    for x in 0..w {
        expand(x, h, w);
    }
}
