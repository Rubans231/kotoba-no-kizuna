//! What the app needs from a model file's header (GGUF): how many layers it
//! has, to put as many on the graphics card as fit and the rest on the
//! processor (engines::Placement::Partial). Reads only the header.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::SystemTime;

/// Bigger than any real one: a broken file is given up on, not read for ever.
const MAX_ENTRIES: u64 = 100_000;
const MAX_STRING: u64 = 1 << 20;
/// Lists in lists deeper than this are no real model's, and would exhaust the stack.
const MAX_DEPTH: u32 = 4;

fn u32_of(r: &mut impl Read) -> Option<u32> {
    let mut b = [0; 4];
    r.read_exact(&mut b).ok()?;
    Some(u32::from_le_bytes(b))
}

fn u64_of(r: &mut impl Read) -> Option<u64> {
    let mut b = [0; 8];
    r.read_exact(&mut b).ok()?;
    Some(u64::from_le_bytes(b))
}

fn string_of(r: &mut impl Read) -> Option<String> {
    let len = u64_of(r)?;
    if len > MAX_STRING {
        return None;
    }
    let mut b = vec![0; len as usize];
    r.read_exact(&mut b).ok()?;
    Some(String::from_utf8_lossy(&b).into_owned())
}

fn skip(r: &mut impl Read, bytes: u64) -> Option<()> {
    std::io::copy(&mut r.take(bytes), &mut std::io::sink()).ok().filter(|n| *n == bytes).map(drop)
}

/// Reads past a value of type `kind`, or returns it if it is a whole number.
fn value(r: &mut impl Read, kind: u32, depth: u32) -> Option<Option<u64>> {
    Some(match kind {
        0 | 1 | 7 => {
            skip(r, 1)?;
            None
        }
        2 | 3 => {
            skip(r, 2)?;
            None
        }
        4 | 5 => Some(u32_of(r)? as u64),
        6 => {
            skip(r, 4)?;
            None
        }
        10 | 11 => Some(u64_of(r)?),
        12 => {
            skip(r, 8)?;
            None
        }
        8 => {
            string_of(r)?;
            None
        }
        9 => {
            if depth >= MAX_DEPTH {
                return None;
            }
            let item = u32_of(r)?;
            let count = u64_of(r)?;
            if count > 10_000_000 {
                return None;
            }
            for _ in 0..count {
                value(r, item, depth + 1)?;
            }
            None
        }
        _ => return None,
    })
}

/// By file, as it was when read: size and time of change.
type Known = HashMap<(PathBuf, u64, SystemTime), Option<u32>>;
static KNOWN: Mutex<Option<Known>> = Mutex::new(None);

/// The number of layers (`<architecture>.block_count`), or None if it can't be
/// told. Read once per file: this is asked with every status of the engines.
pub fn block_count(path: &Path) -> Option<u32> {
    let meta = std::fs::metadata(path).ok()?;
    let key = (path.to_path_buf(), meta.len(), meta.modified().ok()?);
    let lock = || KNOWN.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(known) = lock().get_or_insert_with(HashMap::new).get(&key) {
        return *known;
    }
    let layers = read_block_count(&mut BufReader::new(File::open(path).ok()?));
    lock().get_or_insert_with(HashMap::new).insert(key, layers);
    layers
}

fn read_block_count(r: &mut impl Read) -> Option<u32> {
    let mut magic = [0; 4];
    r.read_exact(&mut magic).ok()?;
    if &magic != b"GGUF" || u32_of(r)? < 2 {
        return None;
    }
    let _tensors = u64_of(r)?;
    let entries = u64_of(r)?;
    for _ in 0..entries.min(MAX_ENTRIES) {
        let key = string_of(r)?;
        let kind = u32_of(r)?;
        let number = value(r, kind, 0)?;
        if key.ends_with(".block_count") {
            return number.and_then(|n| u32::try_from(n).ok());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn string(s: &str) -> Vec<u8> {
        [(s.len() as u64).to_le_bytes().to_vec(), s.as_bytes().to_vec()].concat()
    }

    /// A header as llama.cpp writes it: a name, a list of tokens, then the layers.
    fn header(layers: u32) -> Vec<u8> {
        let mut b = b"GGUF".to_vec();
        b.extend(3u32.to_le_bytes());
        b.extend(0u64.to_le_bytes());
        b.extend(3u64.to_le_bytes());
        b.extend(string("general.architecture"));
        b.extend(8u32.to_le_bytes());
        b.extend(string("gemma3"));
        b.extend(string("tokenizer.ggml.tokens"));
        b.extend(9u32.to_le_bytes());
        b.extend(8u32.to_le_bytes());
        b.extend(2u64.to_le_bytes());
        b.extend(string("<s>"));
        b.extend(string("猫"));
        b.extend(string("gemma3.block_count"));
        b.extend(4u32.to_le_bytes());
        b.extend(layers.to_le_bytes());
        b
    }

    #[test]
    fn reads_how_many_layers() {
        assert_eq!(read_block_count(&mut header(48).as_slice()), Some(48));
    }

    #[test]
    fn gives_up_on_lists_nested_in_lists_instead_of_crashing() {
        let mut b = b"GGUF".to_vec();
        b.extend(3u32.to_le_bytes());
        b.extend(0u64.to_le_bytes());
        b.extend(1u64.to_le_bytes());
        b.extend(string("general.bad"));
        b.extend(9u32.to_le_bytes());
        for _ in 0..200_000 {
            b.extend(9u32.to_le_bytes());
            b.extend(1u64.to_le_bytes());
        }
        assert_eq!(read_block_count(&mut b.as_slice()), None);
    }

    #[test]
    fn says_nothing_for_what_isnt_a_model() {
        assert_eq!(read_block_count(&mut b"not a model".as_slice()), None);
        assert_eq!(read_block_count(&mut header(48)[..40].to_vec().as_slice()), None);
    }
}
