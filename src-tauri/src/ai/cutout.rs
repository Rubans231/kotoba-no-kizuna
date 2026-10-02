//! Background removal for generated character sprites.
//!
//! The sprite is generated on a flat, single-colour background (see
//! `SPRITE_BACKGROUND_PROMPT` in `src/lib/characterArt.ts`) and cut out
//! here, so no extra ComfyUI custom node is needed. The key colour is
//! sampled from the image border rather than hard-coded, so it keeps
//! working if the model drifts to a slightly different shade.
//!
//! Algorithm:
//!   1. Key colour = per-channel median of the border pixels. If the border
//!      isn't mostly that colour, the background wasn't flat and we bail
//!      out instead of producing a mangled cutout.
//!   2. Seeds = connected regions of near-exact key colour that touch the
//!      border, or are large enough to be an enclosed gap (between an arm
//!      and the torso, say) rather than a stray flat patch of the character.
//!   3. Grow the seeds through anything within the wider edge tolerance, so
//!      anti-aliased fringe pixels are included.
//!   4. Fringe pixels get a soft alpha and their colour is un-mixed from the
//!      key colour, so the outline doesn't carry a halo of background.
//!   5. Trim to the character's bounding box, so the sprite sits flush with
//!      the bottom of whatever it's layered into.

use image::{ImageFormat, Rgba, RgbaImage};
use std::collections::VecDeque;
use std::path::Path;

/// Colour distance (0-441, Euclidean RGB) below which a pixel is definitely background.
const CORE_TOLERANCE: f32 = 26.0;
/// Colour distance above which a pixel is definitely foreground; in between is soft edge.
const EDGE_TOLERANCE: f32 = 74.0;
/// An enclosed key-coloured region must cover at least this fraction of the image to count as a gap.
const MIN_POCKET_FRACTION: f32 = 0.002;
/// Share of border pixels that must match the key colour for the background to count as "flat".
const MIN_FLAT_BORDER_FRACTION: f32 = 0.9;
/// Pixels of transparent margin kept around the trimmed sprite.
const TRIM_PADDING: u32 = 6;

pub fn remove_flat_background(src: &Path, dst: &Path) -> Result<(), String> {
    let img = image::open(src)
        .map_err(|e| format!("Couldn't open {} for background removal: {e}", src.display()))?
        .to_rgba8();
    let cut = cut_out(img)?;
    cut.save_with_format(dst, ImageFormat::Png)
        .map_err(|e| format!("Couldn't write cutout to {}: {e}", dst.display()))
}

fn color_distance(p: &Rgba<u8>, key: [f32; 3]) -> f32 {
    let dr = p[0] as f32 - key[0];
    let dg = p[1] as f32 - key[1];
    let db = p[2] as f32 - key[2];
    (dr * dr + dg * dg + db * db).sqrt()
}

fn median(values: &mut [u8]) -> f32 {
    values.sort_unstable();
    values[values.len() / 2] as f32
}

fn border_key_color(img: &RgbaImage) -> [f32; 3] {
    let (w, h) = img.dimensions();
    let mut r = Vec::new();
    let mut g = Vec::new();
    let mut b = Vec::new();
    let mut push = |x: u32, y: u32| {
        let p = img.get_pixel(x, y);
        r.push(p[0]);
        g.push(p[1]);
        b.push(p[2]);
    };
    for x in 0..w {
        push(x, 0);
        push(x, h - 1);
    }
    for y in 1..h - 1 {
        push(0, y);
        push(w - 1, y);
    }
    [median(&mut r), median(&mut g), median(&mut b)]
}

fn neighbors4(i: usize, w: usize, h: usize) -> impl Iterator<Item = usize> {
    let x = i % w;
    let y = i / w;
    let mut out = [usize::MAX; 4];
    if x > 0 {
        out[0] = i - 1;
    }
    if x + 1 < w {
        out[1] = i + 1;
    }
    if y > 0 {
        out[2] = i - w;
    }
    if y + 1 < h {
        out[3] = i + w;
    }
    out.into_iter().filter(|&n| n != usize::MAX)
}

fn on_border(i: usize, w: usize, h: usize) -> bool {
    let x = i % w;
    let y = i / w;
    x == 0 || y == 0 || x == w - 1 || y == h - 1
}

pub fn cut_out(mut img: RgbaImage) -> Result<RgbaImage, String> {
    let (wu, hu) = img.dimensions();
    if wu < 16 || hu < 16 {
        return Err("Image too small for background removal".to_string());
    }
    let (w, h) = (wu as usize, hu as usize);
    let n = w * h;

    let key = border_key_color(&img);
    let dist: Vec<f32> = img.pixels().map(|p| color_distance(p, key)).collect();

    let border_total = 2 * (w + h) - 4;
    let border_flat = (0..n)
        .filter(|&i| on_border(i, w, h) && dist[i] < EDGE_TOLERANCE)
        .count();
    if (border_flat as f32) / (border_total as f32) < MIN_FLAT_BORDER_FRACTION {
        return Err(
            "Background isn't a flat colour (border varies too much) - can't cut the character out cleanly"
                .to_string(),
        );
    }

    // Step 2: seed regions.
    let min_pocket = ((n as f32) * MIN_POCKET_FRACTION) as usize;
    let mut visited = vec![false; n];
    let mut is_bg = vec![false; n];
    let mut grow: VecDeque<usize> = VecDeque::new();
    for start in 0..n {
        if visited[start] || dist[start] > CORE_TOLERANCE {
            continue;
        }
        let mut component = vec![start];
        let mut queue = VecDeque::from([start]);
        visited[start] = true;
        let mut touches_border = false;
        while let Some(i) = queue.pop_front() {
            if on_border(i, w, h) {
                touches_border = true;
            }
            for j in neighbors4(i, w, h) {
                if !visited[j] && dist[j] <= CORE_TOLERANCE {
                    visited[j] = true;
                    component.push(j);
                    queue.push_back(j);
                }
            }
        }
        if touches_border || component.len() >= min_pocket {
            for &i in &component {
                is_bg[i] = true;
                grow.push_back(i);
            }
        }
    }

    // Step 3: grow through the soft edge band.
    while let Some(i) = grow.pop_front() {
        for j in neighbors4(i, w, h) {
            if !is_bg[j] && dist[j] < EDGE_TOLERANCE {
                is_bg[j] = true;
                grow.push_back(j);
            }
        }
    }

    // Step 4: alpha + colour un-mixing.
    for i in 0..n {
        if !is_bg[i] {
            continue;
        }
        let x = (i % w) as u32;
        let y = (i / w) as u32;
        let d = dist[i];
        let alpha = ((d - CORE_TOLERANCE) / (EDGE_TOLERANCE - CORE_TOLERANCE)).clamp(0.0, 1.0);
        let p = img.get_pixel_mut(x, y);
        if alpha <= 0.0 {
            *p = Rgba([0, 0, 0, 0]);
            continue;
        }
        for c in 0..3 {
            let unmixed = (p[c] as f32 - (1.0 - alpha) * key[c]) / alpha;
            p[c] = unmixed.clamp(0.0, 255.0) as u8;
        }
        p[3] = (alpha * 255.0).round() as u8;
    }

    // Step 5: trim.
    let (mut min_x, mut min_y, mut max_x, mut max_y) = (wu, hu, 0u32, 0u32);
    for (x, y, p) in img.enumerate_pixels() {
        if p[3] > 8 {
            min_x = min_x.min(x);
            min_y = min_y.min(y);
            max_x = max_x.max(x);
            max_y = max_y.max(y);
        }
    }
    if max_x < min_x || max_y < min_y {
        return Err("Background removal left nothing behind - the character matched the background colour".to_string());
    }
    let x0 = min_x.saturating_sub(TRIM_PADDING);
    let y0 = min_y.saturating_sub(TRIM_PADDING);
    let x1 = (max_x + TRIM_PADDING).min(wu - 1);
    let y1 = (max_y + TRIM_PADDING).min(hu - 1);
    Ok(image::imageops::crop_imm(&img, x0, y0, x1 - x0 + 1, y1 - y0 + 1).to_image())
}

#[cfg(test)]
mod tests {
    use super::*;

    const GREEN: Rgba<u8> = Rgba([40, 200, 60, 255]);
    const RED: Rgba<u8> = Rgba([200, 30, 30, 255]);

    fn canvas(w: u32, h: u32) -> RgbaImage {
        RgbaImage::from_pixel(w, h, GREEN)
    }

    fn disc(img: &mut RgbaImage, cx: i32, cy: i32, r: i32, color: Rgba<u8>) {
        for y in 0..img.height() as i32 {
            for x in 0..img.width() as i32 {
                if (x - cx).pow(2) + (y - cy).pow(2) <= r * r {
                    img.put_pixel(x as u32, y as u32, color);
                }
            }
        }
    }

    #[test]
    fn removes_flat_background_and_trims() {
        let mut img = canvas(200, 200);
        disc(&mut img, 100, 100, 40, RED);
        let out = cut_out(img).unwrap();
        // Trimmed to roughly the disc (80px) plus padding, not the full canvas.
        assert!(out.width() < 120 && out.height() < 120, "{}x{}", out.width(), out.height());
        let centre = out.get_pixel(out.width() / 2, out.height() / 2);
        assert_eq!(centre[3], 255);
        assert_eq!(centre[0], 200);
        assert_eq!(out.get_pixel(0, 0)[3], 0);
    }

    #[test]
    fn removes_enclosed_gaps() {
        // A red ring: the green hole in the middle doesn't touch the border.
        let mut img = canvas(200, 200);
        disc(&mut img, 100, 100, 70, RED);
        disc(&mut img, 100, 100, 40, GREEN);
        let out = cut_out(img).unwrap();
        let centre = out.get_pixel(out.width() / 2, out.height() / 2);
        assert_eq!(centre[3], 0, "enclosed gap should be transparent");
    }

    #[test]
    fn keeps_small_key_coloured_details_on_the_character() {
        // A small green fleck inside a big red disc must survive.
        let mut img = canvas(300, 300);
        disc(&mut img, 150, 150, 100, RED);
        disc(&mut img, 150, 150, 3, GREEN);
        let out = cut_out(img).unwrap();
        let centre = out.get_pixel(out.width() / 2, out.height() / 2);
        assert_eq!(centre[3], 255);
    }

    #[test]
    fn rejects_non_flat_backgrounds() {
        let mut img = canvas(100, 100);
        for x in 0..100 {
            for y in 0..100 {
                img.put_pixel(x, y, Rgba([(x * 2) as u8, (y * 2) as u8, 128, 255]));
            }
        }
        assert!(cut_out(img).is_err());
    }

    #[test]
    fn fails_when_nothing_is_left() {
        assert!(cut_out(canvas(64, 64)).is_err());
    }
}
