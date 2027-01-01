use crate::{id, Result, Scene};
use flate2::{write::ZlibEncoder, Compression, Crc};
use image::{imageops, Rgba, RgbaImage};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    fs,
    io::{BufWriter, Write},
    path::Path,
};

const EDGE: u32 = 1280;

pub fn export(root: &Path, req: &Value) -> Result<Value> {
    let frames = req["frames"]
        .as_array()
        .filter(|a| (2..=60).contains(&a.len()))
        .ok_or("Choose between 2 and 60 history steps")?;
    let mut scenes = frames
        .iter()
        .map(Scene::deserialize)
        .collect::<std::result::Result<Vec<_>, _>>()?;
    let sizes = scenes
        .iter()
        .map(|scene| scene.dimensions(EDGE))
        .collect::<Result<Vec<_>>>()?;
    let size = *sizes.last().unwrap();
    let references = scenes
        .iter()
        .flat_map(|scene| &scene.layers)
        .filter(|layer| layer.reference)
        .map(|layer| layer.file.clone())
        .collect::<std::collections::HashSet<_>>();
    for scene in &mut scenes {
        scene
            .layers
            .retain(|layer| !references.contains(&layer.file));
    }
    let path = root.join(format!("Inkform-timelapse-{}.png", id()));
    let output = BufWriter::new(fs::File::create_new(&path)?);
    if let Err(error) = encode(output, root, size, &scenes, &sizes) {
        let _ = fs::remove_file(&path);
        return Err(error);
    }
    Ok(json!({"path":path}))
}

fn chunk(out: &mut impl Write, kind: &[u8; 4], data: &[u8]) -> Result<()> {
    let mut crc = Crc::new();
    crc.update(kind);
    crc.update(data);
    out.write_all(&(data.len() as u32).to_be_bytes())?;
    out.write_all(kind)?;
    out.write_all(data)?;
    out.write_all(&crc.sum().to_be_bytes())?;
    Ok(())
}

fn encode(
    mut out: impl Write,
    root: &Path,
    (width, height): (u32, u32),
    scenes: &[Scene],
    sizes: &[(u32, u32)],
) -> Result<()> {
    out.write_all(b"\x89PNG\r\n\x1a\n")?;
    let mut header = [0; 13];
    header[..4].copy_from_slice(&width.to_be_bytes());
    header[4..8].copy_from_slice(&height.to_be_bytes());
    header[8..10].copy_from_slice(&[8, 2]);
    chunk(&mut out, b"IHDR", &header)?;
    let mut animation = [0; 8];
    animation[..4].copy_from_slice(&(scenes.len() as u32).to_be_bytes());
    chunk(&mut out, b"acTL", &animation)?;
    let mut sequence = 0u32..;
    for (i, (scene, &(w, h))) in scenes.iter().zip(sizes).enumerate() {
        let mut control = [0; 26];
        control[..4].copy_from_slice(&sequence.next().unwrap().to_be_bytes());
        control[4..12].copy_from_slice(&header[..8]);
        let delay: u16 = if i + 1 == scenes.len() { 1500 } else { 350 };
        control[20..22].copy_from_slice(&delay.to_be_bytes());
        control[22..24].copy_from_slice(&1000u16.to_be_bytes());
        chunk(&mut out, b"fcTL", &control)?;
        let mut frame = scene.render(root, w, h, false)?;
        if (w, h) != (width, height) {
            let ratio = (width as f64 / w as f64).min(height as f64 / h as f64);
            let scaled = imageops::resize(
                &frame,
                ((w as f64 * ratio).round() as u32).max(1),
                ((h as f64 * ratio).round() as u32).max(1),
                imageops::FilterType::Triangle,
            );
            frame = RgbaImage::from_pixel(width, height, Rgba([255; 4]));
            imageops::replace(
                &mut frame,
                &scaled,
                ((width - scaled.width()) / 2).into(),
                ((height - scaled.height()) / 2).into(),
            );
        }
        // Only fdAT carries a sequence number, outside its zlib stream.
        let mut data = Vec::new();
        if i > 0 {
            data.extend_from_slice(&sequence.next().unwrap().to_be_bytes());
        }
        let mut z = ZlibEncoder::new(data, Compression::fast());
        let mut row = Vec::with_capacity(1 + width as usize * 3);
        for pixels in frame.rows() {
            row.clear();
            row.push(1); // PNG Sub filter on opaque RGB.
            let mut left = [0; 3];
            for pixel in pixels {
                for c in 0..3 {
                    row.push(pixel[c].wrapping_sub(left[c]));
                    left[c] = pixel[c];
                }
            }
            z.write_all(&row)?;
        }
        chunk(
            &mut out,
            if i == 0 { b"IDAT" } else { b"fdAT" },
            &z.finish()?,
        )?;
    }
    chunk(&mut out, b"IEND", &[])?;
    out.flush()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{codecs::png::PngDecoder, AnimationDecoder};
    use std::io::BufReader;
    fn scene(file: &str, width: u32, height: u32) -> Value {
        json!({"width":width,"height":height,"angle":[0,0],"style":"original","contrast":0,"lights":[],
        "layers":[{"file":file,"x":0,"y":0,"scale":1,"rotation":0,"opacity":1,"visible":true}]})
    }
    #[test]
    fn replay_round_trips_order_timing_and_resized_canvas() -> Result<()> {
        let root = std::env::temp_dir().join(id());
        fs::create_dir_all(&root)?;
        let red = Rgba([255, 0, 0, 255]);
        let blue = Rgba([0, 0, 255, 255]);
        let a = crate::store(&root, &RgbaImage::from_pixel(4, 2, red))?;
        let b = crate::store(&root, &RgbaImage::from_pixel(4, 4, blue))?;
        let mut frames = [scene(&a, 4, 2), scene(&b, 4, 4), scene(&a, 4, 4)];
        let mut photo = scene("private.png", 4, 4)["layers"][0].take();
        frames[0]["layers"]
            .as_array_mut()
            .unwrap()
            .push(photo.clone());
        photo["reference"] = json!(true);
        frames[2]["layers"].as_array_mut().unwrap().push(photo);
        let response = crate::command(
            &root,
            &json!({"op":"timelapse","frames":frames}).to_string(),
        )?;
        let png = PngDecoder::new(BufReader::new(fs::File::open(
            response["path"].as_str().unwrap(),
        )?))?;
        let decoded = png.apng()?.into_frames().collect_frames()?;
        assert_eq!(decoded.len(), 3);
        for (i, frame) in decoded.iter().enumerate() {
            assert_eq!(frame.buffer().dimensions(), (4, 4));
            assert_eq!(
                *frame.buffer().get_pixel(2, 2),
                if i == 1 { blue } else { red }
            );
            let (num, den) = frame.delay().numer_denom_ms();
            assert_eq!(num, den * if i == 2 { 1500 } else { 350 });
        }
        assert_eq!(decoded[0].buffer().get_pixel(0, 0).0, [255; 4]);
        fs::remove_dir_all(root)?;
        Ok(())
    }
    #[test]
    fn invalid_history_and_missing_sources_leave_no_partial_export() -> Result<()> {
        let root = std::env::temp_dir().join(id());
        fs::create_dir_all(&root)?;
        let a = crate::store(&root, &RgbaImage::from_pixel(4, 4, Rgba([0; 4])))?;
        let first = scene(&a, 4, 4);
        for count in [0, 1, 61] {
            assert!(export(&root, &json!({"frames":vec![first.clone();count]})).is_err());
        }
        assert!(export(&root, &json!({"frames":[first,scene("missing.png",4,4)]})).is_err());
        assert_eq!(fs::read_dir(&root)?.count(), 1);
        fs::remove_dir_all(root)?;
        Ok(())
    }
}
