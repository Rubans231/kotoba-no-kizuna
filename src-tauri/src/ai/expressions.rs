//! A companion's expression frames: her sprite with another face, or with
//! her mouth open, for lip-sync. Only the face, or the mouth, is redrawn
//! (the inpaint workflow keeps every other pixel), and the sprite's own
//! transparency is put back, so frames line up exactly when they are swapped.

use crate::ai::comfyui::{self, LoraInjection};
use crate::engines::Urgency;
use image::{GrayImage, Luma, Rgb, RgbImage, RgbaImage};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use uuid::Uuid;

/// Where a face is in a sprite, in pixels.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct FaceBox {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Region {
    /// The whole face, for another expression.
    Face,
    /// The lower middle of the face, to open the mouth.
    Mouth,
}

/// Behind a transparent sprite while it is redrawn: a plain middle grey.
const BACKDROP: Rgb<u8> = Rgb([128, 128, 128]);
/// The inpaint workflow needs sides that are multiples of this.
const SIDE_MULTIPLE: u32 = 16;

fn rect(face: FaceBox, region: Region, width: u32, height: u32) -> (u32, u32, u32, u32) {
    let (fx, fy, fw, fh) = (face.x as f32, face.y as f32, face.width as f32, face.height as f32);
    let (x0, y0, x1, y1) = match region {
        // Brows, eyes and mouth; the hair and the outline of the face stay hers.
        Region::Face => (fx + fw * 0.18, fy + fh * 0.3, fx + fw * 0.82, fy + fh * 0.96),
        // Narrow: the workflow grows the mask by about 20 px, and hair often falls beside the jaw.
        Region::Mouth => (fx + fw * 0.3, fy + fh * 0.6, fx + fw * 0.7, fy + fh * 0.92),
    };
    let clamp = |v: f32, max: u32| (v.round().max(0.0) as u32).min(max);
    (clamp(x0, width), clamp(y0, height), clamp(x1, width), clamp(y1, height))
}

/// White where the region is redrawn, on black, the size of the padded image.
pub fn mask(face: FaceBox, region: Region, width: u32, height: u32) -> GrayImage {
    let (x0, y0, x1, y1) = rect(face, region, width, height);
    GrayImage::from_fn(width, height, |x, y| if (x0..x1).contains(&x) && (y0..y1).contains(&y) { Luma([255]) } else { Luma([0]) })
}

fn padded(side: u32) -> u32 {
    side.div_ceil(SIDE_MULTIPLE) * SIDE_MULTIPLE
}

/// The sprite on a grey backdrop, padded to the sides the workflow needs.
pub fn flatten(sprite: &RgbaImage) -> RgbImage {
    let (width, height) = sprite.dimensions();
    RgbImage::from_fn(padded(width), padded(height), |x, y| {
        if x >= width || y >= height {
            return BACKDROP;
        }
        let pixel = sprite.get_pixel(x, y);
        let alpha = pixel[3] as f32 / 255.0;
        Rgb(std::array::from_fn(|c| (pixel[c] as f32 * alpha + BACKDROP[c] as f32 * (1.0 - alpha)).round() as u8))
    })
}

/// A redrawn image back in the sprite's size and shape.
pub fn with_alpha_of(redrawn: &RgbImage, sprite: &RgbaImage) -> RgbaImage {
    RgbaImage::from_fn(sprite.width(), sprite.height(), |x, y| {
        let [r, g, b] = redrawn.get_pixel(x.min(redrawn.width() - 1), y.min(redrawn.height() - 1)).0;
        image::Rgba([r, g, b, sprite.get_pixel(x, y)[3]])
    })
}

/// The box around the white of a mask, if there is any.
pub fn bounds(mask: &GrayImage) -> Option<FaceBox> {
    let (mut x0, mut y0, mut x1, mut y1) = (u32::MAX, u32::MAX, 0, 0);
    for (x, y, pixel) in mask.enumerate_pixels() {
        if pixel[0] > 127 {
            (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x), y1.max(y));
        }
    }
    (x0 <= x1).then(|| FaceBox { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
}

fn load(path: &Path) -> Result<RgbaImage, String> {
    Ok(image::open(path).map_err(|e| format!("Couldn't read {}: {e}", path.display()))?.to_rgba8())
}

fn write(image: &image::DynamicImage, dir: &Path, prefix: &str) -> Result<PathBuf, String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    let path = dir.join(format!("{prefix}{}.png", Uuid::new_v4()));
    image.save(&path).map_err(|e| format!("Couldn't write {}: {e}", path.display()))?;
    Ok(path)
}

/// A sprite from any image file or bytes, kept as PNG in `dir` (for the shipped WebP sprites).
pub fn store_sprite(bytes: &[u8], dir: &Path) -> Result<PathBuf, String> {
    let image = image::load_from_memory(bytes).map_err(|e| format!("Not an image: {e}"))?;
    write(&image::DynamicImage::ImageRgba8(image.to_rgba8()), dir, "sprite_")
}

/// ComfyUI's face detector over a picture: white boxes on black, cropped to the picture (not its padding).
async fn face_mask(sprite: &Path, work_dir: &Path) -> Result<GrayImage, String> {
    let original = load(sprite)?;
    let flat = write(&image::DynamicImage::ImageRgb8(flatten(&original)), work_dir, "flat_")?;
    let found = comfyui::generate_image("face_mask", "", "", &[], Some(&flat.to_string_lossy()), None, None, None, None, None, &work_dir.to_string_lossy(), Urgency::Background).await;
    let _ = std::fs::remove_file(&flat);
    let mask_path = PathBuf::from(found?);
    let mask = image::open(&mask_path).map_err(|e| format!("Couldn't read the face mask: {e}"))?.to_luma8();
    let _ = std::fs::remove_file(&mask_path);
    Ok(image::imageops::crop_imm(&mask, 0, 0, original.width().min(mask.width()), original.height().min(mask.height())).to_image())
}

/// Where the face is in a sprite, or None if ComfyUI's detector finds none.
pub async fn find_face(sprite: &Path, work_dir: &Path) -> Result<Option<FaceBox>, String> {
    Ok(bounds(&face_mask(sprite, work_dir).await?))
}

/// How many faces ComfyUI's detector finds in a picture: a chibi with two heads has two.
pub async fn count_faces(picture: &Path, work_dir: &Path) -> Result<usize, String> {
    Ok(faces_in(&face_mask(picture, work_dir).await?))
}

/// How many face boxes a face mask holds. Each face is a filled rectangle; boxes
/// that overlap make one region that no longer fills its own bounds, and count as two.
pub fn faces_in(mask: &GrayImage) -> usize {
    let (w, h) = (mask.width() as usize, mask.height() as usize);
    let white: Vec<bool> = mask.pixels().map(|p| p[0] > 127).collect();
    crate::ai::cutout::components(&white, w, h)
        .iter()
        // Specks are not faces (the detector drops boxes under 16 px).
        .filter(|region| region.len() >= 64)
        .map(|region| {
            let (x0, x1) = region.iter().map(|i| i % w).fold((usize::MAX, 0), |(lo, hi), x| (lo.min(x), hi.max(x)));
            let (y0, y1) = region.iter().map(|i| i / w).fold((usize::MAX, 0), |(lo, hi), y| (lo.min(y), hi.max(y)));
            let area = (x1 - x0 + 1) * (y1 - y0 + 1);
            if region.len() * 100 >= area * 97 { 1 } else { 2 }
        })
        .sum()
}

pub struct Frame<'a> {
    pub sprite: &'a Path,
    pub face: FaceBox,
    pub region: Region,
    /// How much of the region is redrawn: low keeps her looks, high follows the prompt.
    pub denoise: f32,
    pub prompt: &'a str,
    pub negative: &'a str,
    pub lora: Option<LoraInjection<'a>>,
}

/// The model draws details best near a megapixel.
const DRAW_AREA: f32 = 1024.0 * 1024.0;
/// Sprites this big or bigger are redrawn at their own size (the companions' are).
const UPSCALE_BELOW: f32 = 0.75 * DRAW_AREA;
/// How far past the region the workflow can change pixels (its mask grows 12 px, then is blurred 8),
/// with some to spare, in the sprite's own pixels.
const CHANGED_MARGIN: u32 = 24;

/// How much bigger a sprite is redrawn. A small one (the headmaster's, 574x950) had a mouth of a
/// few dozen pixels, drawn as a smudge that looked pasted on; it is drawn bigger and made small again.
pub fn upscale_for(width: u32, height: u32) -> f32 {
    let area = (width * height) as f32;
    if area >= UPSCALE_BELOW { 1.0 } else { (DRAW_AREA / area).sqrt().min(2.0) }
}

fn scaled(face: FaceBox, sx: f32, sy: f32) -> FaceBox {
    let s = |v: u32, by: f32| (v as f32 * by).round() as u32;
    FaceBox { x: s(face.x, sx), y: s(face.y, sy), width: s(face.width, sx), height: s(face.height, sy) }
}

/// A picture redrawn bigger, back at the size of `flat`: only around the region (x0, y0, x1, y1),
/// grown by `margin`, are its pixels taken; every other pixel is `flat`'s own, not resampled.
pub fn back_to_size(redrawn: &RgbImage, flat: &RgbImage, region: (u32, u32, u32, u32), margin: u32) -> RgbImage {
    let small = image::imageops::resize(redrawn, flat.width(), flat.height(), image::imageops::FilterType::Lanczos3);
    let (x0, y0, x1, y1) = (region.0.saturating_sub(margin), region.1.saturating_sub(margin), region.2 + margin, region.3 + margin);
    RgbImage::from_fn(flat.width(), flat.height(), |x, y| {
        if (x0..x1).contains(&x) && (y0..y1).contains(&y) { *small.get_pixel(x, y) } else { *flat.get_pixel(x, y) }
    })
}

/// The sprite with its face, or mouth, redrawn as the prompt says. Returns the new PNG in `out_dir`.
pub async fn draw_frame(frame: Frame<'_>, work_dir: &Path, out_dir: &Path) -> Result<PathBuf, String> {
    let original = load(frame.sprite)?;
    let flat = flatten(&original);
    let scale = upscale_for(flat.width(), flat.height());
    let (to_draw, face) = if scale > 1.0 {
        let (w, h) = (padded((flat.width() as f32 * scale).round() as u32), padded((flat.height() as f32 * scale).round() as u32));
        let big = image::imageops::resize(&flat, w, h, image::imageops::FilterType::Lanczos3);
        (big, scaled(frame.face, w as f32 / flat.width() as f32, h as f32 / flat.height() as f32))
    } else {
        (flat.clone(), frame.face)
    };
    let flat_path = write(&image::DynamicImage::ImageRgb8(to_draw.clone()), work_dir, "flat_")?;
    let mut mask_png = Vec::new();
    image::DynamicImage::ImageLuma8(mask(face, frame.region, to_draw.width(), to_draw.height()))
        .write_to(&mut std::io::Cursor::new(&mut mask_png), image::ImageFormat::Png)
        .map_err(|e| e.to_string())?;
    let drawn = comfyui::generate_image(
        "inpaint",
        frame.prompt,
        frame.negative,
        &[],
        Some(&flat_path.to_string_lossy()),
        Some(mask_png),
        frame.lora,
        None,
        Some(frame.denoise),
        None,
        &work_dir.to_string_lossy(),
        Urgency::Background,
    )
    .await;
    let _ = std::fs::remove_file(&flat_path);
    let drawn_path = PathBuf::from(drawn?);
    let mut redrawn = image::open(&drawn_path).map_err(|e| format!("Couldn't read the drawn frame: {e}"))?.to_rgb8();
    let _ = std::fs::remove_file(&drawn_path);
    if scale > 1.0 {
        redrawn = back_to_size(&redrawn, &flat, rect(frame.face, frame.region, flat.width(), flat.height()), CHANGED_MARGIN);
    }
    write(&image::DynamicImage::ImageRgba8(with_alpha_of(&redrawn, &original)), out_dir, "frame_")
}

#[cfg(test)]
mod tests {
    use super::*;

    const FACE: FaceBox = FaceBox { x: 100, y: 50, width: 100, height: 120 };

    #[test]
    fn the_mouth_is_the_lower_middle_of_the_face() {
        let mouth = bounds(&mask(FACE, Region::Mouth, 400, 600)).unwrap();
        assert_eq!(mouth, FaceBox { x: 130, y: 122, width: 40, height: 38 });
        let face = bounds(&mask(FACE, Region::Face, 400, 600)).unwrap();
        assert!(face.x > FACE.x && face.y > FACE.y + FACE.height / 4, "not the hair: {face:?}");
        assert!(face.x + face.width <= FACE.x + FACE.width && face.y + face.height <= FACE.y + FACE.height);
        // Clamped at the edges.
        let edge = bounds(&mask(FaceBox { x: 0, y: 0, width: 100, height: 120 }, Region::Mouth, 50, 80)).unwrap();
        assert_eq!((edge.x + edge.width, edge.y + edge.height), (50, 80));
    }

    #[test]
    fn flattening_pads_and_alpha_comes_back() {
        let mut sprite = RgbaImage::from_pixel(30, 20, image::Rgba([255, 0, 0, 0]));
        sprite.put_pixel(5, 5, image::Rgba([255, 0, 0, 255]));
        let flat = flatten(&sprite);
        assert_eq!(flat.dimensions(), (32, 32));
        assert_eq!(flat.get_pixel(5, 5).0, [255, 0, 0]);
        assert_eq!(flat.get_pixel(0, 0).0, BACKDROP.0, "transparent is the backdrop");
        let redrawn = RgbImage::from_pixel(32, 32, Rgb([0, 0, 255]));
        let frame = with_alpha_of(&redrawn, &sprite);
        assert_eq!(frame.dimensions(), (30, 20));
        assert_eq!(frame.get_pixel(5, 5).0, [0, 0, 255, 255]);
        assert_eq!(frame.get_pixel(0, 0)[3], 0);
    }

    fn boxes(side: u32, rects: &[(u32, u32, u32, u32)]) -> GrayImage {
        GrayImage::from_fn(side, side, |x, y| {
            if rects.iter().any(|&(x0, y0, w, h)| (x0..x0 + w).contains(&x) && (y0..y0 + h).contains(&y)) { Luma([255]) } else { Luma([0]) }
        })
    }

    #[test]
    fn faces_are_counted_by_their_boxes() {
        assert_eq!(faces_in(&GrayImage::new(64, 64)), 0);
        assert_eq!(faces_in(&boxes(200, &[(40, 30, 60, 70)])), 1);
        // Two heads side by side, apart or overlapping.
        assert_eq!(faces_in(&boxes(200, &[(10, 30, 60, 70), (120, 35, 60, 65)])), 2);
        assert_eq!(faces_in(&boxes(200, &[(10, 30, 60, 70), (60, 50, 60, 70)])), 2);
        // A speck is not a face.
        assert_eq!(faces_in(&boxes(200, &[(40, 30, 60, 70), (150, 150, 4, 4)])), 1);
    }

    #[test]
    fn only_small_sprites_are_drawn_bigger() {
        assert_eq!(upscale_for(896, 1152), 1.0, "a generated companion sprite");
        assert_eq!(upscale_for(768, 1120), 1.0, "a shipped companion sprite");
        let headmaster = upscale_for(576, 960);
        assert!(headmaster > 1.3 && headmaster < 1.5, "{headmaster}");
        assert_eq!(upscale_for(100, 100), 2.0, "at most twice");
    }

    #[test]
    fn drawn_bigger_only_the_region_changes() {
        let flat = RgbImage::from_fn(64, 64, |x, y| Rgb([(x * 4) as u8, (y * 4) as u8, 7]));
        let redrawn = RgbImage::from_pixel(128, 128, Rgb([255, 0, 255]));
        let back = back_to_size(&redrawn, &flat, (20, 20, 30, 30), 4);
        assert_eq!(back.dimensions(), (64, 64));
        assert_eq!(back.get_pixel(25, 25).0, [255, 0, 255], "inside: redrawn");
        assert_eq!(back.get_pixel(17, 17).0, [255, 0, 255], "the margin: redrawn");
        assert_eq!(back.get_pixel(15, 25), flat.get_pixel(15, 25), "outside: the sprite's own");
        assert_eq!(back.get_pixel(50, 50), flat.get_pixel(50, 50));
    }

    #[test]
    fn bounds_of_an_empty_mask_is_none() {
        assert_eq!(bounds(&GrayImage::new(8, 8)), None);
    }

    /// Rin's shipped sprite through the running ComfyUI: her face found, a
    /// happy face, and that with her mouth open. Writes them to LIVE_OUT:
    ///   LIVE_OUT=/path/to/dir cargo test live_expression -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "needs ComfyUI"]
    async fn live_expression() {
        let _ = dotenvy::from_path(Path::new(env!("CARGO_MANIFEST_DIR")).join(".env"));
        let out = PathBuf::from(std::env::var("LIVE_OUT").expect("LIVE_OUT"));
        let shipped = std::fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("../public/characters/rin_slang/sprite.webp")).unwrap();
        let sprite = store_sprite(&shipped, &out).unwrap();
        let face = find_face(&sprite, &out).await.unwrap().expect("a face");
        println!("face: {face:?}");
        let tags = "1girl, solo, short hair, orange hair, messy hair, hair streak, oversized hoodie";
        let happy = Frame { sprite: &sprite, face, region: Region::Face, denoise: 0.45, prompt: &format!("{tags}, smile, happy, bright eyes, closed mouth"), negative: "lowres, blurry", lora: None };
        let happy = draw_frame(happy, &out, &out).await.unwrap();
        let open = Frame { sprite: &happy, face, region: Region::Mouth, denoise: 0.7, prompt: &format!("{tags}, smile, open mouth, talking"), negative: "lowres, blurry", lora: None };
        let open = draw_frame(open, &out, &out).await.unwrap();
        println!("{}\n{}\n{}", sprite.display(), happy.display(), open.display());
        let (a, b) = (load(&sprite).unwrap(), load(&open).unwrap());
        assert_eq!(a.dimensions(), b.dimensions());
        assert!(a.pixels().zip(b.pixels()).all(|(p, q)| p[3] == q[3]), "the same outline");
    }
}
