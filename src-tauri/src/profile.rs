//! The player's own profile picture: any image they pick, cropped to a square
//! and kept small, in the folder the webview may read from.

use image::{imageops::FilterType, DynamicImage};
use std::path::{Path, PathBuf};
use uuid::Uuid;

/// Side of the stored picture, in pixels.
const SIDE: u32 = 512;
/// Larger than this is not a picture someone chose to use here.
const MAX_BYTES: usize = 25 * 1024 * 1024;

/// The middle square of an image.
fn square(image: DynamicImage) -> DynamicImage {
    let side = image.width().min(image.height());
    let (x, y) = ((image.width() - side) / 2, (image.height() - side) / 2);
    image.crop_imm(x, y, side, side)
}

/// Keeps `bytes` (any common image format) as a square PNG in `dir`. Returns its path.
pub fn store_picture(bytes: &[u8], dir: &Path) -> Result<PathBuf, String> {
    if bytes.len() > MAX_BYTES {
        return Err("That image is too big (over 25 MB).".into());
    }
    let image = image::load_from_memory(bytes).map_err(|e| format!("Not an image this app can read: {e}"))?;
    let picture = square(image).resize_exact(SIDE, SIDE, FilterType::Lanczos3);
    std::fs::create_dir_all(dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    let path = dir.join(format!("picture_{}.png", Uuid::new_v4()));
    picture.save(&path).map_err(|e| format!("Couldn't write {}: {e}", path.display()))?;
    Ok(path)
}

/// Deletes a stored picture, if it is one of ours (inside `dir`).
pub fn remove_picture(path: &Path, dir: &Path) {
    if path.parent() == Some(dir) {
        let _ = std::fs::remove_file(path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageFormat, RgbImage};
    use std::io::Cursor;

    fn png(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = Vec::new();
        DynamicImage::ImageRgb8(RgbImage::new(width, height)).write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png).unwrap();
        bytes
    }

    #[test]
    fn keeps_a_wide_image_as_a_square() {
        let dir = std::env::temp_dir().join(format!("kotoba-profile-{}", Uuid::new_v4()));
        let path = store_picture(&png(900, 300), &dir).unwrap();
        let stored = image::open(&path).unwrap();
        assert_eq!((stored.width(), stored.height()), (SIDE, SIDE));
        remove_picture(&path, &dir);
        assert!(!path.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuses_what_is_not_an_image() {
        let dir = std::env::temp_dir().join("kotoba-profile-none");
        assert!(store_picture(b"hello", &dir).is_err());
    }

    #[test]
    fn leaves_other_folders_alone() {
        let dir = std::env::temp_dir().join(format!("kotoba-profile-{}", Uuid::new_v4()));
        let elsewhere = std::env::temp_dir().join(format!("kotoba-elsewhere-{}.txt", Uuid::new_v4()));
        std::fs::write(&elsewhere, "x").unwrap();
        remove_picture(&elsewhere, &dir);
        assert!(elsewhere.exists());
        let _ = std::fs::remove_file(&elsewhere);
    }
}
