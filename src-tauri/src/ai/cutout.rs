//! Turns a generated character image into a transparent sprite.
//!
//! SAM2 (`sam2.rs`) decides *what* the character is; this file turns its
//! coarse 256x256 mask into a clean full-resolution cutout:
//!   1. Upscale the mask, drop stray specks, fill pinholes.
//!   2. SAM2 sees a held prop (microphone, book) as a separate object and
//!      tends to leave it out. If the background is a flat colour - which
//!      the sprite prompt asks for - anything attached to the character that
//!      clearly isn't that colour is added back. Busy backgrounds skip this.
//!   3. Snap the edge to the artwork with a guided filter, which gives
//!      hair and line art a soft alpha that follows the actual drawing.
//!   4. Pull edge colours from the nearest solid pixel, so no halo of
//!      background is carried along.
//!   5. Trim to the character, so the sprite sits flush with the bottom of
//!      whatever it's layered into.

use super::sam2::{self, MASK_SIZE};
use image::{ImageFormat, Rgba, RgbImage, RgbaImage};
use std::collections::VecDeque;
use std::path::Path;

/// Prefix of errors that mean "this particular image didn't cut out", where
/// rendering another one may help. `generateSprite` in
/// `src/lib/characterArt.ts` matches on it - keep the two in sync.
pub const CUTOUT_FAILED: &str = "Couldn't isolate the character";

/// Detached pieces smaller than this fraction of the largest piece are noise.
const MIN_PIECE_FRACTION: f32 = 0.01;
/// Holes smaller than this fraction of the image are noise, not a gap under an arm.
const MIN_HOLE_FRACTION: f32 = 0.0006;

/// RGB distance (0-441) within which a pixel counts as the flat background colour.
const KEY_TOLERANCE: f32 = 25.0;
/// Share of the background that must match its median colour to count as flat.
const MIN_FLAT_FRACTION: f32 = 0.8;
/// Smallest prop worth adding back, as a fraction of the image.
const MIN_PROP_FRACTION: f32 = 0.0002;
/// Mask inaccuracy to allow for (px) when looking at what's outside it.
const MASK_SLACK: u32 = 8;

const GUIDE_RADIUS: usize = 5;
const GUIDE_EPSILON: f32 = 1e-4;
/// The guided filter may only change alpha this close (px) to the mask's edge.
const EDGE_BAND: u32 = 7;
/// Alpha at which a pixel's own colour can be trusted to be pure character.
const SOLID_ALPHA: f32 = 0.97;

/// Pixels of transparent margin kept around the trimmed sprite.
const TRIM_PADDING: u32 = 6;

/// Cuts the character out of `src` and writes a trimmed transparent PNG to `dst`.
pub fn cut_out_character(src: &Path, dst: &Path, model_dir: &Path) -> Result<(), String> {
    let img = image::open(src)
        .map_err(|e| format!("Couldn't open {} to cut out the character: {e}", src.display()))?
        .to_rgb8();
    let logits = sam2::segment_character(&img, model_dir)?;
    apply_mask(&img, &logits)?
        .save_with_format(dst, ImageFormat::Png)
        .map_err(|e| format!("Couldn't write cutout to {}: {e}", dst.display()))
}

fn apply_mask(img: &RgbImage, logits: &[f32]) -> Result<RgbaImage, String> {
    let (w, h) = (img.width() as usize, img.height() as usize);
    let mut mask = upscale_mask(logits, w, h);
    clean_mask(&mut mask, w, h);
    add_attached_props(img, &mut mask);
    clean_mask(&mut mask, w, h);
    let alpha = matte(img, &mask);
    trim(&compose(img, &alpha))
}

// ---------------------------------------------------------------------------
// Pixel-grid helpers (shared with sam2.rs)
// ---------------------------------------------------------------------------

fn neighbors4(i: usize, w: usize, h: usize) -> impl Iterator<Item = usize> {
    let (x, y) = (i % w, i / w);
    [
        (x > 0).then(|| i - 1),
        (x + 1 < w).then(|| i + 1),
        (y > 0).then(|| i.wrapping_sub(w)),
        (y + 1 < h).then(|| i + w),
    ]
    .into_iter()
    .flatten()
}

/// Connected regions of `true`, each as a list of pixel indices.
pub fn components(mask: &[bool], w: usize, h: usize) -> Vec<Vec<usize>> {
    let mut seen = vec![false; mask.len()];
    let mut out = Vec::new();
    for start in 0..mask.len() {
        if !mask[start] || seen[start] {
            continue;
        }
        seen[start] = true;
        let mut region = vec![start];
        let mut next = 0;
        while next < region.len() {
            for j in neighbors4(region[next], w, h) {
                if mask[j] && !seen[j] {
                    seen[j] = true;
                    region.push(j);
                }
            }
            next += 1;
        }
        out.push(region);
    }
    out
}

/// For every pixel, the (Manhattan) distance to and index of the nearest
/// `true` pixel. Distance is `u32::MAX` if there are none.
pub fn distance_to(targets: &[bool], w: usize, h: usize) -> (Vec<u32>, Vec<usize>) {
    let mut dist = vec![u32::MAX; targets.len()];
    let mut nearest: Vec<usize> = (0..targets.len()).collect();
    let mut queue: VecDeque<usize> = (0..targets.len()).filter(|&i| targets[i]).collect();
    for &i in &queue {
        dist[i] = 0;
    }
    while let Some(i) = queue.pop_front() {
        for j in neighbors4(i, w, h) {
            if dist[j] == u32::MAX {
                dist[j] = dist[i] + 1;
                nearest[j] = nearest[i];
                queue.push_back(j);
            }
        }
    }
    (dist, nearest)
}

fn inverted(mask: &[bool]) -> Vec<bool> {
    mask.iter().map(|&m| !m).collect()
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

/// Bilinear upscale of the logits (smoother than scaling a yes/no mask), then threshold.
fn upscale_mask(logits: &[f32], w: usize, h: usize) -> Vec<bool> {
    let locate = |i: usize, size: usize| {
        let v = ((i as f32 + 0.5) * MASK_SIZE as f32 / size as f32 - 0.5).clamp(0.0, (MASK_SIZE - 1) as f32);
        let lo = v as usize;
        (lo, (lo + 1).min(MASK_SIZE - 1), v - lo as f32)
    };
    let mut mask = Vec::with_capacity(w * h);
    for y in 0..h {
        let (y0, y1, fy) = locate(y, h);
        for x in 0..w {
            let (x0, x1, fx) = locate(x, w);
            let row = |r: usize| logits[r * MASK_SIZE + x0] * (1.0 - fx) + logits[r * MASK_SIZE + x1] * fx;
            mask.push(row(y0) * (1.0 - fy) + row(y1) * fy > 0.0);
        }
    }
    mask
}

fn clean_mask(mask: &mut [bool], w: usize, h: usize) {
    let pieces = components(mask, w, h);
    let largest = pieces.iter().map(Vec::len).max().unwrap_or(0) as f32;
    for piece in pieces.iter().filter(|p| (p.len() as f32) < largest * MIN_PIECE_FRACTION) {
        piece.iter().for_each(|&i| mask[i] = false);
    }
    let max_hole = mask.len() as f32 * MIN_HOLE_FRACTION;
    for hole in components(&inverted(mask), w, h).iter().filter(|c| (c.len() as f32) < max_hole) {
        hole.iter().for_each(|&i| mask[i] = true);
    }
}

/// RGB distance from `p` to the key colour, allowing for the key being
/// shaded - a drop shadow on the backdrop is still backdrop.
fn distance_from_key(p: [f32; 3], key: [f32; 3]) -> f32 {
    let dot = |a: [f32; 3], b: [f32; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let shade = (dot(p, key) / dot(key, key).max(1.0)).clamp(0.65, 1.15);
    let d = [0, 1, 2].map(|c| p[c] - key[c] * shade);
    dot(d, d).sqrt()
}

fn add_attached_props(img: &RgbImage, mask: &mut [bool]) {
    let (w, h) = (img.width() as usize, img.height() as usize);
    let rgb: Vec<[f32; 3]> = img.pixels().map(|p| p.0.map(f32::from)).collect();
    let (from_mask, _) = distance_to(mask, w, h);
    let backdrop: Vec<usize> = (0..mask.len()).filter(|&i| from_mask[i] > MASK_SLACK).collect();
    if backdrop.is_empty() {
        return;
    }

    let key = [0, 1, 2].map(|c| {
        let mut values: Vec<u8> = backdrop.iter().map(|&i| rgb[i][c] as u8).collect();
        let mid = values.len() / 2;
        *values.select_nth_unstable(mid).1 as f32
    });
    let is_key = |i: usize| distance_from_key(rgb[i], key) <= KEY_TOLERANCE;
    let flat = backdrop.iter().filter(|&&i| is_key(i)).count() as f32 / backdrop.len() as f32;
    if flat < MIN_FLAT_FRACTION {
        return;
    }

    let leftover: Vec<bool> = (0..mask.len()).map(|i| !mask[i] && !is_key(i)).collect();
    let min_size = mask.len() as f32 * MIN_PROP_FRACTION;
    for prop in components(&leftover, w, h) {
        // Merely being a thin rim along an imprecise mask edge is the matting step's job.
        let attached = prop.iter().any(|&i| from_mask[i] <= 2);
        let sticks_out = prop.iter().any(|&i| from_mask[i] > MASK_SLACK);
        if attached && sticks_out && prop.len() as f32 >= min_size {
            prop.iter().for_each(|&i| mask[i] = true);
        }
    }
}

/// Mean over a (2r+1)^2 window, clipped at the image borders.
fn box_mean(src: &[f32], w: usize, h: usize, r: usize) -> Vec<f32> {
    let mut rows = vec![0f32; src.len()];
    for y in 0..h {
        let row = &src[y * w..(y + 1) * w];
        let mut sum: f64 = row[..r.min(w)].iter().map(|&v| v as f64).sum();
        for x in 0..w {
            if x + r < w {
                sum += row[x + r] as f64;
            }
            if x > r {
                sum -= row[x - r - 1] as f64;
            }
            rows[y * w + x] = (sum / ((x + r).min(w - 1) - x.saturating_sub(r) + 1) as f64) as f32;
        }
    }
    let mut out = vec![0f32; src.len()];
    let mut sums = vec![0f64; w];
    for y in 0..r.min(h) {
        for x in 0..w {
            sums[x] += rows[y * w + x] as f64;
        }
    }
    for y in 0..h {
        let n = ((y + r).min(h - 1) - y.saturating_sub(r) + 1) as f64;
        for x in 0..w {
            if y + r < h {
                sums[x] += rows[(y + r) * w + x] as f64;
            }
            if y > r {
                sums[x] -= rows[(y - r - 1) * w + x] as f64;
            }
            out[y * w + x] = (sums[x] / n) as f32;
        }
    }
    out
}

/// Solves the symmetric 3x3 system `m * x = v`; `m` = [rr, rg, rb, gg, gb, bb].
fn solve_symmetric(m: [f32; 6], v: [f32; 3]) -> [f32; 3] {
    let [a, b, c, d, e, f] = m.map(f64::from);
    let v = v.map(f64::from);
    let (c00, c01, c02) = (d * f - e * e, c * e - b * f, b * e - c * d);
    let (c11, c12, c22) = (a * f - c * c, b * c - a * e, a * d - b * b);
    let det = a * c00 + b * c01 + c * c02;
    if det.abs() < 1e-18 {
        return [0.0; 3];
    }
    [
        ((c00 * v[0] + c01 * v[1] + c02 * v[2]) / det) as f32,
        ((c01 * v[0] + c11 * v[1] + c12 * v[2]) / det) as f32,
        ((c02 * v[0] + c12 * v[1] + c22 * v[2]) / det) as f32,
    ]
}

/// Colour guided filter (He et al.): fits alpha as a local linear function
/// of the image's colours, so the mask's edge moves onto the drawing's edge.
fn matte(img: &RgbImage, mask: &[bool]) -> Vec<f32> {
    let (w, h) = (img.width() as usize, img.height() as usize);
    let n = w * h;
    let mean = |v: &[f32]| box_mean(v, w, h, GUIDE_RADIUS);
    let product = |a: &[f32], b: &[f32]| -> Vec<f32> { a.iter().zip(b).map(|(x, y)| x * y).collect() };

    let guide = [0, 1, 2].map(|c| img.pixels().map(|p| p[c] as f32 / 255.0).collect::<Vec<f32>>());
    let target: Vec<f32> = mask.iter().map(|&m| f32::from(u8::from(m))).collect();
    let guide_mean = [0, 1, 2].map(|c| mean(&guide[c]));
    let target_mean = mean(&target);
    let cross = [0, 1, 2].map(|c| mean(&product(&guide[c], &target)));
    const PAIRS: [(usize, usize); 6] = [(0, 0), (0, 1), (0, 2), (1, 1), (1, 2), (2, 2)];
    let squares = PAIRS.map(|(a, b)| mean(&product(&guide[a], &guide[b])));

    let mut slope = [vec![0f32; n], vec![0f32; n], vec![0f32; n]];
    let mut offset = vec![0f32; n];
    for i in 0..n {
        let mut variance = [0f32; 6];
        for (k, &(a, b)) in PAIRS.iter().enumerate() {
            variance[k] = squares[k][i] - guide_mean[a][i] * guide_mean[b][i] + if a == b { GUIDE_EPSILON } else { 0.0 };
        }
        let fit = solve_symmetric(variance, [0, 1, 2].map(|c| cross[c][i] - guide_mean[c][i] * target_mean[i]));
        offset[i] = target_mean[i];
        for c in 0..3 {
            slope[c][i] = fit[c];
            offset[i] -= fit[c] * guide_mean[c][i];
        }
    }
    let slope = slope.map(|s| mean(&s));
    let offset = mean(&offset);

    let (depth_inside, _) = distance_to(&inverted(mask), w, h);
    let (depth_outside, _) = distance_to(mask, w, h);
    (0..n)
        .map(|i| {
            if depth_inside[i] > EDGE_BAND {
                return 1.0;
            }
            if depth_outside[i] > EDGE_BAND {
                return 0.0;
            }
            let a = offset[i] + (0..3).map(|c| slope[c][i] * guide[c][i]).sum::<f32>();
            // Contrast stretch: the filter never quite reaches 0 or 1.
            ((a - 0.15) / 0.7).clamp(0.0, 1.0)
        })
        .collect()
}

fn compose(img: &RgbImage, alpha: &[f32]) -> RgbaImage {
    let (w, h) = (img.width() as usize, img.height() as usize);
    let solid: Vec<bool> = alpha.iter().map(|&a| a >= SOLID_ALPHA).collect();
    let (_, nearest) = distance_to(&solid, w, h);
    let at = |i: usize| img.get_pixel((i % w) as u32, (i / w) as u32);
    RgbaImage::from_fn(img.width(), img.height(), |x, y| {
        let i = y as usize * w + x as usize;
        let a = alpha[i];
        if a <= 0.0 {
            return Rgba([0, 0, 0, 0]);
        }
        let (own, core) = (at(i), at(nearest[i]));
        let blend = |c: usize| (a * own[c] as f32 + (1.0 - a) * core[c] as f32).round() as u8;
        Rgba([blend(0), blend(1), blend(2), (a * 255.0).round() as u8])
    })
}

fn trim(img: &RgbaImage) -> Result<RgbaImage, String> {
    let (mut x0, mut y0, mut x1, mut y1) = (u32::MAX, u32::MAX, 0, 0);
    for (x, y, _) in img.enumerate_pixels().filter(|(_, _, p)| p[3] > 8) {
        x0 = x0.min(x);
        y0 = y0.min(y);
        x1 = x1.max(x);
        y1 = y1.max(y);
    }
    if x0 == u32::MAX {
        return Err(format!("{CUTOUT_FAILED}: nothing was left after removing the background"));
    }
    let x0 = x0.saturating_sub(TRIM_PADDING);
    let y0 = y0.saturating_sub(TRIM_PADDING);
    let x1 = (x1 + TRIM_PADDING).min(img.width() - 1);
    let y1 = (y1 + TRIM_PADDING).min(img.height() - 1);
    Ok(image::imageops::crop_imm(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1).to_image())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgb;

    const GREEN: Rgb<u8> = Rgb([40, 200, 60]);
    const RED: Rgb<u8> = Rgb([200, 30, 30]);
    const GREY: Rgb<u8> = Rgb([90, 90, 95]);
    const SIDE: u32 = 256; // = MASK_SIZE, so mask and image coordinates coincide

    fn disc(x: u32, y: u32, r: i32) -> bool {
        (x as i32 - 128).pow(2) + (y as i32 - 128).pow(2) <= r * r
    }

    fn logits(inside: impl Fn(u32, u32) -> bool) -> Vec<f32> {
        (0..SIDE * SIDE).map(|i| if inside(i % SIDE, i / SIDE) { 8.0 } else { -8.0 }).collect()
    }

    /// Undo the trim by looking pixels up relative to a known top-left corner.
    fn alpha_at(out: &RgbaImage, origin: (u32, u32), x: u32, y: u32) -> u8 {
        out.get_pixel(x - origin.0, y - origin.1)[3]
    }

    #[test]
    fn cuts_out_and_trims() {
        let img = RgbImage::from_fn(SIDE, SIDE, |x, y| if disc(x, y, 60) { RED } else { GREEN });
        let out = apply_mask(&img, &logits(|x, y| disc(x, y, 60))).unwrap();
        assert!(out.width() < 140 && out.height() < 140, "{}x{}", out.width(), out.height());
        assert_eq!(*out.get_pixel(out.width() / 2, out.height() / 2), Rgba([200, 30, 30, 255]));
        assert_eq!(out.get_pixel(0, 0)[3], 0);
    }

    #[test]
    fn keeps_clothing_that_matches_the_background_colour() {
        // The old colour-key cutout punched holes here.
        let img = RgbImage::from_fn(SIDE, SIDE, |x, y| if disc(x, y, 60) && !disc(x, y, 35) { RED } else { GREEN });
        let out = apply_mask(&img, &logits(|x, y| disc(x, y, 60))).unwrap();
        assert_eq!(*out.get_pixel(out.width() / 2, out.height() / 2), Rgba([40, 200, 60, 255]));
    }

    #[test]
    fn edge_snaps_to_the_drawing_when_the_mask_is_slightly_off() {
        let img = RgbImage::from_fn(SIDE, SIDE, |x, y| if disc(x, y, 60) { RED } else { GREEN });
        let out = apply_mask(&img, &logits(|x, y| disc(x, y, 62))).unwrap();
        for p in out.pixels().filter(|p| p[3] > 128) {
            assert!(p[0] > p[1], "background colour left on the edge: {p:?}");
        }
    }

    #[test]
    fn recovers_a_held_prop_on_a_flat_background_only() {
        let prop = |x: u32, y: u32| (180..215).contains(&x) && (120..136).contains(&y);
        let mask = logits(|x, y| disc(x, y, 60));
        let origin = (128 - 60 - TRIM_PADDING, 128 - 60 - TRIM_PADDING);

        let draw = |x: u32, y: u32, backdrop: Rgb<u8>| match (disc(x, y, 60), prop(x, y)) {
            (true, _) => RED,
            (_, true) => GREY,
            _ => backdrop,
        };
        let flat = RgbImage::from_fn(SIDE, SIDE, |x, y| draw(x, y, GREEN));
        let out = apply_mask(&flat, &mask).unwrap();
        assert_eq!(alpha_at(&out, origin, 205, 128), 255);

        let busy = RgbImage::from_fn(SIDE, SIDE, |x, y| draw(x, y, Rgb([x as u8, y as u8, (x * 7 % 256) as u8])));
        let out = apply_mask(&busy, &mask).unwrap();
        assert!(out.width() < 140, "busy backdrop leaked into the sprite: {}px wide", out.width());
    }

    #[test]
    fn a_shadow_on_the_backdrop_is_not_a_prop() {
        let shadow = |x: u32, y: u32| (150..225).contains(&x) && (110..150).contains(&y);
        let img = RgbImage::from_fn(SIDE, SIDE, |x, y| match (disc(x, y, 60), shadow(x, y)) {
            (true, _) => RED,
            (_, true) => Rgb([26, 130, 39]),
            _ => GREEN,
        });
        let out = apply_mask(&img, &logits(|x, y| disc(x, y, 60))).unwrap();
        assert!(out.width() < 140, "{}px wide", out.width());
    }

    #[test]
    fn an_empty_mask_is_an_error() {
        let img = RgbImage::from_pixel(SIDE, SIDE, GREEN);
        assert!(apply_mask(&img, &logits(|_, _| false)).unwrap_err().starts_with(CUTOUT_FAILED));
    }

    /// Runs the real model over real images - for eyeballing the result after a change:
    ///   SAM2_MODEL_DIR=... SAM2_TEST_IN=dir SAM2_TEST_OUT=dir cargo test real_images -- --ignored --nocapture
    #[test]
    #[ignore = "needs the SAM2 weights and a folder of images"]
    fn real_images() {
        let dir = |name: &str| std::path::PathBuf::from(std::env::var(name).unwrap_or_else(|_| panic!("set {name}")));
        let (model, input, output) = (dir("SAM2_MODEL_DIR"), dir("SAM2_TEST_IN"), dir("SAM2_TEST_OUT"));
        for entry in std::fs::read_dir(input).unwrap() {
            let src = entry.unwrap().path();
            let started = std::time::Instant::now();
            let result = cut_out_character(&src, &output.join(src.file_name().unwrap()), &model);
            println!("{} {result:?} {:.1?}", src.display(), started.elapsed());
        }
    }
}
