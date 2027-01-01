use crate::{store, Result};
use flate2::read::ZlibDecoder;
use image::{Rgba, RgbaImage};
use serde_json::{json, Value};
use std::{
    fs,
    io::{Read, Seek, SeekFrom},
    path::Path,
};

trait Bytes: Read {
    fn bytes_n<const N: usize>(&mut self) -> Result<[u8; N]> {
        let mut bytes = [0; N];
        self.read_exact(&mut bytes)?;
        Ok(bytes)
    }
    fn short(&mut self) -> Result<u16> {
        Ok(u16::from_be_bytes(self.bytes_n()?))
    }
    fn long(&mut self) -> Result<u32> {
        Ok(u32::from_be_bytes(self.bytes_n()?))
    }
}
impl<T: Read> Bytes for T {}

fn section(input: &mut (impl Read + Seek), limit: u64) -> Result<u64> {
    let len = input.long()?;
    let end = input.stream_position()? + u64::from(len);
    if end > limit {
        return Err("Truncated PSD section.".into());
    }
    Ok(end)
}

struct Record {
    top: i32,
    left: i32,
    width: usize,
    height: usize,
    channels: Vec<(usize, u32)>,
    opacity: u8,
    visible: bool,
    name: String,
}

fn record(input: &mut (impl Read + Seek), end: u64) -> Result<Record> {
    let top = input.long()? as i32;
    let left = input.long()? as i32;
    let side = |start: i32, stop: u32| -> Result<usize> {
        let size = (stop as i32)
            .checked_sub(start)
            .filter(|v| (1..=4096).contains(v))
            .ok_or("PSD requires raster layers up to 4096 px.")?;
        Ok(size as usize)
    };
    let height = side(top, input.long()?)?;
    let width = side(left, input.long()?)?;
    let count = input.short()?;
    if !(3..=4).contains(&count) {
        return Err("PSD requires RGB layers without masks.".into());
    }
    let mut channels = Vec::new();
    for _ in 0..count {
        let id = match input.short()? {
            65535 => 3,
            n @ 0..=2 => n as usize,
            _ => return Err("Unsupported PSD channel.".into()),
        };
        let size = input.long()?;
        if size < 2 || channels.iter().any(|&(c, _)| c == id) {
            return Err("Invalid PSD channel.".into());
        }
        channels.push((id, size));
    }
    if !(0..3).all(|c| channels.iter().any(|&(id, _)| id == c))
        || !matches!(&input.bytes_n::<8>()?, b"8BIMnorm" | b"8BIMmron")
    {
        return Err("PSD requires RGB layers with normal blending.".into());
    }
    let [opacity, clip, flags, _] = input.bytes_n()?;
    if clip != 0 {
        return Err("PSD clipping groups are unsupported.".into());
    }
    let extra = section(input, end)?;
    if input.long()? != 0 {
        return Err("Apply PSD masks before importing.".into());
    }
    let ranges = section(input, extra)?;
    input.seek(SeekFrom::Start(ranges))?;
    let [length] = input.bytes_n()?;
    let mut text = vec![0; length as usize];
    input.read_exact(&mut text)?;
    let mut name = String::from_utf8_lossy(&text).into_owned();
    let padded = ranges + (1 + u64::from(length)).next_multiple_of(4);
    if padded > extra {
        return Err("Invalid PSD layer name.".into());
    }
    input.seek(SeekFrom::Start(padded))?;
    while input.stream_position()? + 12 <= extra {
        let tag = input.bytes_n::<8>()?;
        let next = section(input, extra)?;
        if &tag == b"8BIMluni" {
            let n = input.long()?;
            if input.stream_position()? + 2 * u64::from(n) > next {
                return Err("Invalid Unicode layer name.".into());
            }
            let units = (0..n.min(255))
                .map(|_| input.short())
                .collect::<Result<Vec<_>>>()?;
            name = String::from_utf16_lossy(&units);
        }
        input.seek(SeekFrom::Start(next))?;
    }
    input.seek(SeekFrom::Start(extra))?;
    let name = name.trim_matches(['\0', ' ']);
    Ok(Record {
        top,
        left,
        width,
        height,
        channels,
        opacity,
        visible: flags & 2 == 0,
        name: if name.is_empty() {
            "Layer".into()
        } else {
            name.to_owned()
        },
    })
}

fn unpack(mut bytes: &[u8], mut row: &mut [u8]) -> Result<()> {
    while !bytes.is_empty() {
        let [code] = bytes.bytes_n()?;
        if code == 128 {
            continue;
        }
        let n = if code < 128 {
            1 + code as usize
        } else {
            257 - code as usize
        };
        let (run, rest) = row
            .split_at_mut_checked(n)
            .ok_or("Invalid PSD run length.")?;
        if code < 128 {
            bytes.read_exact(run)?;
        } else {
            run.fill(bytes.bytes_n::<1>()?[0]);
        }
        row = rest;
    }
    if !row.is_empty() {
        return Err("Incomplete PSD row.".into());
    }
    Ok(())
}

fn channel(input: &mut impl Read, layer: &Record, pixels: &mut RgbaImage, id: usize) -> Result<()> {
    let compression = input.short()?;
    let lengths = if compression == 1 {
        (0..layer.height)
            .map(|_| input.short())
            .collect::<Result<Vec<_>>>()?
    } else {
        Vec::new()
    };
    let mut reader: Box<dyn Read + '_> = match compression {
        0 | 1 => Box::new(input),
        2 | 3 => Box::new(ZlibDecoder::new(input)),
        _ => return Err("Unsupported PSD compression.".into()),
    };
    let mut row = vec![0; layer.width];
    let mut encoded = Vec::new();
    for y in 0..layer.height {
        if compression == 1 {
            encoded.resize(lengths[y] as usize, 0);
            reader.read_exact(&mut encoded)?;
            unpack(&encoded, &mut row)?;
        } else {
            reader.read_exact(&mut row)?;
            if compression == 3 {
                for x in 1..row.len() {
                    row[x] = row[x].wrapping_add(row[x - 1]);
                }
            }
        }
        let py = (layer.top + y as i32) as u32;
        if py >= pixels.height() {
            continue;
        }
        for (x, &v) in row.iter().enumerate() {
            let px = (layer.left + x as i32) as u32;
            if let Some(p) = pixels.get_pixel_mut_checked(px, py) {
                p[id] = v;
            }
        }
    }
    if reader.read(&mut [0])? != 0 {
        return Err("Excess PSD channel data.".into());
    }
    Ok(())
}

pub(super) fn document(root: &Path, mut input: impl Read + Seek, size: u64) -> Result<Value> {
    if input.bytes_n::<6>()? != *b"8BPS\0\x01" {
        return Err("Choose a Photoshop PSD file.".into());
    }
    input.bytes_n::<6>()?;
    let channels = input.short()?;
    let height = input.long()?;
    let width = input.long()?;
    if width.min(height) == 0
        || width.max(height) > 4096
        || !(3..=4).contains(&channels)
        || input.short()? != 8
        || input.short()? != 3
    {
        return Err("Choose an 8-bit RGB PSD up to 4096 px.".into());
    }
    for _ in 0..2 {
        let next = section(&mut input, size)?;
        input.seek(SeekFrom::Start(next))?;
    }
    let masks = section(&mut input, size)?;
    let info = section(&mut input, masks)?;
    let count = (input.short()? as i16).unsigned_abs();
    if !(1..=12).contains(&count) {
        return Err("Choose a PSD with 1 to 12 raster layers.".into());
    }
    let records = (0..count)
        .map(|_| record(&mut input, info))
        .collect::<Result<Vec<_>>>()?;
    let mut layers = Vec::new();
    let mut files = Vec::new();
    let result = (|| {
        for layer in records {
            let mut pixels = RgbaImage::new(width, height);
            if layer.channels.len() == 3 {
                for y in 0..layer.height {
                    for x in 0..layer.width {
                        if let Some(p) = pixels.get_pixel_mut_checked(
                            (layer.left + x as i32) as u32,
                            (layer.top + y as i32) as u32,
                        ) {
                            *p = Rgba([0, 0, 0, 255]);
                        }
                    }
                }
            }
            for &(id, len) in &layer.channels {
                if input.stream_position()? + u64::from(len) > info {
                    return Err("Truncated PSD channel.".into());
                }
                let mut part = (&mut input).take(u64::from(len));
                channel(&mut part, &layer, &mut pixels, id)?;
                if part.limit() != 0 {
                    return Err("Invalid PSD channel size.".into());
                }
            }
            let file = store(root, &pixels)?;
            files.push(root.join(&file));
            layers.push(json!({"name":layer.name,"file":file,"opacity":f64::from(layer.opacity)/255.,"visible":layer.visible}));
        }
        Ok(json!({"width":width,"height":height,"layers":layers}))
    })();
    if result.is_err() {
        for path in files {
            let _ = fs::remove_file(path.with_extension("preview.png"));
            let _ = fs::remove_file(path);
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn cropped_channels_decode_packbits_and_zip_prediction() -> Result<()> {
        let layer = Record {
            top: 1,
            left: -1,
            width: 5,
            height: 1,
            channels: vec![],
            opacity: 255,
            visible: true,
            name: String::new(),
        };
        let mut pixels = RgbaImage::new(4, 2);
        channel(
            &mut &[0, 1, 0, 6, 1, 12, 24, 254, 36, 128][..],
            &layer,
            &mut pixels,
            0,
        )?;
        let mut zip = flate2::write::ZlibEncoder::new(vec![0, 3], flate2::Compression::fast());
        zip.write_all(&[12, 12, 12, 0, 0])?;
        channel(&mut &zip.finish()?[..], &layer, &mut pixels, 1)?;
        assert_eq!(pixels.get_pixel(0, 0).0, [0; 4]);
        assert_eq!(pixels.get_pixel(0, 1).0, [24, 24, 0, 0]);
        assert_eq!(pixels.get_pixel(3, 1).0, [36, 36, 0, 0]);
        assert!(unpack(&[240, 0], &mut [0; 5]).is_err());
        assert!(unpack(&[1, 0], &mut [0; 5]).is_err());
        Ok(())
    }
}
