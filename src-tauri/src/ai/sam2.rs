//! SAM 2.1 (Segment Anything 2) inference: finds the character in a
//! generated image, whatever is behind them.
//!
//! Runs the ONNX export in-process on the CPU (~6s an image), so it needs
//! neither ComfyUI nor Python, and doesn't compete with llama-server for
//! VRAM. The weights come from `scripts/download-sam2.sh`; nothing is
//! downloaded at runtime.
//!
//! SAM2 is promptable: it segments whatever the prompt points at, so a
//! single naive prompt often returns just the jacket, or the wall. There's
//! nobody here to click, so:
//!   1. Encode the image once (the slow part), then decode a handful of
//!      prompts that suit a character standing mid-frame. Each gives 3 masks.
//!   2. Rank every mask by SAM2's own predicted IoU, how stable the mask is
//!      under a threshold shift, and whether it's laid out like a
//!      character (fills the centre, leaves the top corners empty).
//!   3. Re-prompt with the winner's own bounding box and interior points
//!      for as long as that keeps improving the score.

use image::{imageops::FilterType, RgbImage};
use ort::environment::Environment;
use ort::session::{Session, SessionInputValue};
use ort::value::Tensor;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// SAM2's fixed input resolution (square; the aspect ratio is not preserved).
const INPUT_SIZE: u32 = 1024;
/// Side length of the mask logits SAM2 returns.
pub const MASK_SIZE: usize = 256;
/// Below this the best mask is junk. Good character masks score 0.65-0.97. (Not a person
/// detector: a bed in the middle of an empty room can pass too.)
const MIN_SCORE: f32 = 0.5;
const MAX_REFINEMENTS: usize = 3;

const ENCODER_FILE: &str = "vision_encoder_fp16.onnx";
const DECODER_FILE: &str = "prompt_encoder_mask_decoder.onnx";
/// Everything that has to be present (the `.onnx_data` files hold the weights).
const MODEL_FILES: [&str; 4] = [
    ENCODER_FILE,
    "vision_encoder_fp16.onnx_data",
    DECODER_FILE,
    "prompt_encoder_mask_decoder.onnx_data",
];

/// Where the weights come from (the same as scripts/download-sam2.sh): SAM 2.1
/// hiera-large, Apache-2.0, the ONNX export by onnx-community, at a fixed revision.
pub const DOWNLOAD_BASE: &str =
    "https://huggingface.co/onnx-community/sam2.1-hiera-large-ONNX/resolve/f77aa0cb60f91ab60413af243026a393424ab069/onnx";

/// Each file, with its SHA-256.
pub const DOWNLOADS: [(&str, &str); 4] = [
    (ENCODER_FILE, "fd03090acb1ffff8e2dd8925602a67cb6523904417fceddb9811c67b487d2c37"),
    ("vision_encoder_fp16.onnx_data", "582e72fd400e4012cedeb9109b0e7cbe61100bd7b1fe2dcf35a42ff6381fd472"),
    (DECODER_FILE, "a21b3b09f6e5f5838d630d92a150914ca58f8f58b603b8f53fc32b03da982203"),
    ("prompt_encoder_mask_decoder.onnx_data", "bfdcd4f7ee04298a82fe1aaf1bd7b8edf544d36901e1a886f01892fb915bd63c"),
];

/// `SAM2_MODEL_DIR` if set, else `<app_data_dir>/models/sam2`.
pub fn model_dir(app_data_dir: &Path) -> PathBuf {
    std::env::var_os("SAM2_MODEL_DIR")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| app_data_dir.join("models").join("sam2"))
}

/// Cheap check to run before spending GPU time on a render that needs cutting out.
pub fn check_model(dir: &Path) -> Result<(), String> {
    match MODEL_FILES.iter().find(|f| !dir.join(f).is_file()) {
        None => Ok(()),
        Some(missing) => Err(format!(
            "SAM2 model not installed ({missing} not found in {}) - download it from the app, or run ./scripts/download-sam2.sh",
            dir.display()
        )),
    }
}

/// Mask logits, `MASK_SIZE` x `MASK_SIZE`, row-major; > 0 means character.
pub type MaskLogits = Vec<f32>;

/// Segments the main character. The sessions are dropped afterwards: cutouts
/// are rare, and holding ~1 GB of weights between them isn't worth the
/// second it takes to load.
pub fn segment_character(img: &RgbImage, model_dir: &Path) -> Result<MaskLogits, String> {
    check_model(model_dir)?;
    let embeddings = encode(img, &model_dir.join(ENCODER_FILE))?;
    let mut decoder = Decoder { session: load(&model_dir.join(DECODER_FILE))?, embeddings };

    let mut best: Option<Candidate> = None;
    for prompt in initial_prompts() {
        keep_best(&mut best, decoder.decode(&prompt)?);
    }
    for _ in 0..MAX_REFINEMENTS {
        let Some(current) = &best else { break };
        let before = current.score;
        for prompt in refinement_prompts(&current.logits) {
            keep_best(&mut best, decoder.decode(&prompt)?);
        }
        if best.as_ref().map_or(0.0, |b| b.score) <= before + 1e-3 {
            break;
        }
    }

    match best {
        Some(b) if b.score >= MIN_SCORE => Ok(b.logits),
        other => Err(format!(
            "{}: no clear character found (best score {:.2})",
            super::cutout::CUTOUT_FAILED,
            other.map_or(0.0, |b| b.score)
        )),
    }
}

// ---------------------------------------------------------------------------
// Inference
// ---------------------------------------------------------------------------

fn ort_err(e: impl std::fmt::Display) -> String {
    format!("SAM2 inference error: {e}")
}

/// ONNX Runtime allows one environment per process.
fn environment() -> Result<&'static Environment, String> {
    static ENVIRONMENT: OnceLock<Result<Environment, String>> = OnceLock::new();
    ENVIRONMENT
        .get_or_init(|| ort::init().with_telemetry(false).build().map_err(ort_err))
        .as_ref()
        .map_err(Clone::clone)
}

fn load(path: &Path) -> Result<Session, String> {
    Session::builder(environment()?)
        .map_err(ort_err)?
        .commit_from_file(path)
        .map_err(|e| format!("Couldn't load SAM2 model {}: {e}", path.display()))
}

type Embedding = (Vec<i64>, Vec<f32>);

fn encode(img: &RgbImage, encoder: &Path) -> Result<Vec<Embedding>, String> {
    const MEAN: [f32; 3] = [0.485, 0.456, 0.406];
    const STD: [f32; 3] = [0.229, 0.224, 0.225];

    let resized = image::imageops::resize(img, INPUT_SIZE, INPUT_SIZE, FilterType::Triangle);
    let plane = (INPUT_SIZE * INPUT_SIZE) as usize;
    let mut pixels = vec![0f32; 3 * plane];
    for (i, p) in resized.pixels().enumerate() {
        for c in 0..3 {
            pixels[c * plane + i] = (p[c] as f32 / 255.0 - MEAN[c]) / STD[c];
        }
    }

    let mut session = load(encoder)?;
    let side = INPUT_SIZE as i64;
    let input = Tensor::from_array((vec![1i64, 3, side, side], pixels)).map_err(ort_err)?;
    let outputs = session.run(ort::inputs!["pixel_values" => input]).map_err(ort_err)?;
    (0..3)
        .map(|i| {
            let (shape, data) = outputs[format!("image_embeddings.{i}").as_str()]
                .try_extract_tensor::<f32>()
                .map_err(ort_err)?;
            Ok((shape.to_vec(), data.to_vec()))
        })
        .collect()
}

/// Coordinates are fractions of the image, 0-1.
#[derive(Clone, Default)]
struct Prompt {
    inside: Vec<[f32; 2]>,
    outside: Vec<[f32; 2]>,
    /// x0, y0, x1, y1
    bounds: Option<[f32; 4]>,
}

struct Candidate {
    score: f32,
    logits: MaskLogits,
}

struct Decoder {
    session: Session,
    embeddings: Vec<Embedding>,
}

impl Decoder {
    fn decode(&mut self, prompt: &Prompt) -> Result<Vec<Candidate>, String> {
        let side = INPUT_SIZE as f32;
        let points: Vec<f32> = prompt.inside.iter().chain(&prompt.outside).flatten().map(|v| v * side).collect();
        let mut labels = vec![1i64; prompt.inside.len()];
        labels.resize(prompt.inside.len() + prompt.outside.len(), 0);
        let n = labels.len() as i64;

        let mut inputs: Vec<(String, SessionInputValue)> = vec![
            ("input_points".into(), Tensor::from_array((vec![1i64, 1, n, 2], points)).map_err(ort_err)?.into()),
            ("input_labels".into(), Tensor::from_array((vec![1i64, 1, n], labels)).map_err(ort_err)?.into()),
        ];
        let boxes = match prompt.bounds {
            Some(b) => Tensor::from_array((vec![1i64, 1, 4], b.map(|v| v * side).to_vec())),
            // "No box" is a zero-length dimension, which from_array refuses.
            None => Tensor::<f32>::new(self.session.allocator(), [1i64, 0, 4]),
        };
        inputs.push(("input_boxes".into(), boxes.map_err(ort_err)?.into()));
        for (i, (shape, data)) in self.embeddings.iter().enumerate() {
            let view = ort::value::TensorRef::from_array_view((shape.clone(), data.as_slice())).map_err(ort_err)?;
            inputs.push((format!("image_embeddings.{i}"), view.into()));
        }

        let outputs = self.session.run(inputs).map_err(ort_err)?;
        let (_, ious) = outputs["iou_scores"].try_extract_tensor::<f32>().map_err(ort_err)?;
        let (_, masks) = outputs["pred_masks"].try_extract_tensor::<f32>().map_err(ort_err)?;
        if masks.len() != ious.len() * MASK_SIZE * MASK_SIZE {
            return Err(format!("SAM2 inference error: unexpected mask size ({} values)", masks.len()));
        }
        Ok(ious
            .iter()
            .zip(masks.chunks_exact(MASK_SIZE * MASK_SIZE))
            .map(|(&iou, logits)| Candidate { score: score_mask(iou, logits), logits: logits.to_vec() })
            .collect())
    }
}

// ---------------------------------------------------------------------------
// Prompting and ranking
// ---------------------------------------------------------------------------

/// The top corners: background in practically any single-character framing.
const TOP_CORNERS: [[f32; 2]; 2] = [[0.03, 0.03], [0.97, 0.03]];

fn initial_prompts() -> Vec<Prompt> {
    let spine = vec![[0.5, 0.2], [0.5, 0.5], [0.5, 0.8]];
    let corners = TOP_CORNERS.to_vec();
    let frame = Some([0.02, 0.02, 0.98, 0.995]);
    vec![
        Prompt { inside: spine.clone(), outside: corners.clone(), bounds: None },
        Prompt { inside: spine.clone(), outside: corners.clone(), bounds: frame },
        Prompt { inside: spine.clone(), outside: vec![], bounds: frame },
        Prompt { inside: spine, outside: vec![], bounds: None },
        Prompt { inside: vec![[0.5, 0.5]], outside: corners.clone(), bounds: None },
        Prompt { inside: vec![[0.5, 0.35], [0.5, 0.6]], outside: corners.clone(), bounds: frame },
        Prompt { inside: vec![[0.5, 0.5]], outside: corners.clone(), bounds: Some([0.1, 0.05, 0.9, 0.995]) },
        Prompt { inside: vec![[0.5, 0.28]], outside: corners, bounds: frame },
    ]
}

/// Prompts describing a mask we already have: its bounding box plus up to
/// four well-separated points deep inside it.
fn refinement_prompts(logits: &[f32]) -> Vec<Prompt> {
    const MAX_POINTS: usize = 4;
    const MIN_DEPTH: u32 = 3;
    const SPACING: i64 = 45;

    let side = MASK_SIZE;
    let mask: Vec<bool> = logits.iter().map(|&v| v > 0.0).collect();
    let Some(main) = super::cutout::components(&mask, side, side).into_iter().max_by_key(|c| c.len()) else {
        return vec![];
    };

    let (mut x0, mut y0, mut x1, mut y1) = (side, side, 0, 0);
    let mut outside_main = vec![true; side * side];
    for &i in &main {
        outside_main[i] = false;
        x0 = x0.min(i % side);
        x1 = x1.max(i % side + 1);
        y0 = y0.min(i / side);
        y1 = y1.max(i / side + 1);
    }
    let scale = |v: usize| v as f32 / side as f32;
    let bounds = Some([scale(x0), scale(y0), scale(x1), scale(y1)]);

    let (depth, _) = super::cutout::distance_to(&outside_main, side, side);
    let mut inside: Vec<[f32; 2]> = Vec::new();
    let mut open = main;
    while inside.len() < MAX_POINTS {
        let Some(&deepest) = open.iter().max_by_key(|&&i| depth[i]) else { break };
        if depth[deepest] < MIN_DEPTH {
            break;
        }
        let (px, py) = ((deepest % side) as i64, (deepest / side) as i64);
        inside.push([(px as f32 + 0.5) / side as f32, (py as f32 + 0.5) / side as f32]);
        open.retain(|&i| {
            let (dx, dy) = ((i % side) as i64 - px, (i / side) as i64 - py);
            dx * dx + dy * dy >= SPACING * SPACING
        });
    }
    if inside.is_empty() {
        return vec![];
    }

    let corners = TOP_CORNERS.to_vec();
    vec![
        Prompt { inside: inside.clone(), outside: vec![], bounds },
        Prompt { inside: inside.clone(), outside: corners.clone(), bounds },
        Prompt { inside, outside: corners, bounds: None },
    ]
}

fn keep_best(best: &mut Option<Candidate>, candidates: Vec<Candidate>) {
    for c in candidates {
        if best.as_ref().is_none_or(|b| c.score > b.score) {
            *best = Some(c);
        }
    }
}

/// How much a mask looks like "the whole character", 0-1.
fn score_mask(predicted_iou: f32, logits: &[f32]) -> f32 {
    let count = |t: f32| logits.iter().filter(|&&v| v > t).count() as f32;
    // Fraction of a rectangle (in mask pixels) that the mask covers.
    let coverage = |x0: usize, y0: usize, x1: usize, y1: usize| {
        let hits: usize = (y0..y1).map(|y| logits[y * MASK_SIZE + x0..y * MASK_SIZE + x1].iter().filter(|&&v| v > 0.0).count()).sum();
        hits as f32 / ((x1 - x0) * (y1 - y0)) as f32
    };
    let s = MASK_SIZE;

    // A mask that flips wholesale when the threshold moves is speckled or
    // undecided. Standard SAM stability score.
    let stability = count(1.0) / count(-1.0).max(1.0);
    let centre = coverage(s * 2 / 5, s / 10, s * 3 / 5, s * 9 / 10);
    let corner = s / 12;
    let top_corners = (coverage(0, 0, corner, corner) + coverage(s - corner, 0, s, corner)) / 2.0;
    let upper_sides = (coverage(0, 0, 4, s / 2) + coverage(s - 4, 0, s, s / 2)) / 2.0;

    let mut score =
        predicted_iou * stability * (0.35 + 0.65 * centre) * (1.0 - 0.8 * top_corners) * (1.0 - 0.5 * upper_sides);
    let area = coverage(0, 0, s, s);
    if !(0.06..=0.92).contains(&area) {
        score *= 0.2;
    }
    score
}

#[cfg(test)]
mod tests {
    use super::*;

    fn logits(inside: impl Fn(usize, usize) -> bool) -> MaskLogits {
        (0..MASK_SIZE * MASK_SIZE)
            .map(|i| if inside(i % MASK_SIZE, i / MASK_SIZE) { 8.0 } else { -8.0 })
            .collect()
    }

    #[test]
    fn prefers_the_character_over_its_background_or_a_part_of_it() {
        let person = |x: usize, y: usize| (70..186).contains(&x) && y > 20;
        let whole = score_mask(0.9, &logits(person));
        let backdrop = score_mask(0.9, &logits(|x, y| !person(x, y)));
        let tie = score_mask(0.9, &logits(|x, y| (120..136).contains(&x) && (100..160).contains(&y)));
        assert!(whole > MIN_SCORE, "{whole}");
        assert!(backdrop < MIN_SCORE && tie < MIN_SCORE, "{backdrop} {tie}");
    }

    #[test]
    fn refinement_points_lie_inside_the_mask() {
        let person = |x: usize, y: usize| (100..156).contains(&x) && y > 20;
        let prompts = refinement_prompts(&logits(person));
        assert_eq!(prompts.len(), 3);
        assert!(prompts[0].inside.len() > 1);
        for [x, y] in &prompts[0].inside {
            assert!(person((x * MASK_SIZE as f32) as usize, (y * MASK_SIZE as f32) as usize));
        }
        assert!(refinement_prompts(&logits(|_, _| false)).is_empty());
    }

    #[test]
    fn missing_model_says_how_to_install_it() {
        let err = check_model(Path::new("/nonexistent")).unwrap_err();
        assert!(err.contains("download-sam2.sh"), "{err}");
        assert!(err.starts_with("SAM2 model not installed"), "the frontend offers the download on this: {err}");
    }
}
