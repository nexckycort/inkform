mod read;
#[cfg(test)]
mod tests;
mod write;

use crate::{id, Result};
use serde_json::{json, Value};
use std::{
    fs,
    io::{BufReader, BufWriter, Write},
    path::Path,
};

const LIMIT: u64 = 256 << 20;

pub fn command(root: &Path, request: &Value) -> Result<Value> {
    match request["op"].as_str() {
        Some("importPsd") => {
            let file = fs::File::open(root.join("incoming.inkform"))?;
            let size = file.metadata()?.len();
            if size > LIMIT {
                return Err("PSD exceeds 256 MiB.".into());
            }
            read::document(root, BufReader::new(file), size)
        }
        Some("exportPsd") => {
            let path = root.join(format!("Inkform-{}.psd", id()));
            let mut out = BufWriter::new(fs::File::create_new(&path)?);
            if let Err(error) =
                write::document(root, &request["scene"], &mut out).and_then(|_| Ok(out.flush()?))
            {
                drop(out);
                let _ = fs::remove_file(path);
                return Err(error);
            }
            Ok(json!({"path":path}))
        }
        _ => Err("Unknown PSD action".into()),
    }
}
