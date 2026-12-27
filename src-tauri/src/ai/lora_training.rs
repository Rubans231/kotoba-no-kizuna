use serde::Serialize;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, Instant};
use tokio::io::AsyncReadExt;
use tokio::process::Command;

/// One training image plus which framing category it represents. Framing
/// matters for two reasons: it drives the recommended dataset composition
/// (~40% close-up, ~40% upper-body, ~20% full-body) and it feeds the third
/// caption segment (environment/framing), keeping that separate from the
/// character's own physical-trait tags so framing doesn't get baked into
/// her identity.
pub struct TrainingImage<'a> {
    pub path: &'a str,
    pub framing: Framing,
}

#[derive(Clone, Copy)]
pub enum Framing {
    CloseUp,
    UpperBody,
    FullBody,
}

impl Framing {
    fn caption_tags(self) -> &'static str {
        match self {
            Framing::CloseUp => "close-up, face focus, looking at viewer, simple background",
            Framing::UpperBody => "upper body, standing, simple background",
            Framing::FullBody => "full body, standing, simple background",
        }
    }
}

/// Builds a kohya-ss-style training dataset for Anima character LoRAs:
/// each image gets a sequentially numbered filename and a matching .txt
/// caption using the three-segment `|||` format Anima/kohya expects:
///
///   {quality prefix if targeting Anima-Base}, 1girl or 1boy, {trigger_word} ||| {visual_tags} ||| {framing tags}
///
/// The first segment is the locked prefix (trigger word survives caption
/// shuffling/dropout); the second is physical traits/outfit (allowed to
/// shuffle/drop so outfit isn't hardcoded into identity); the third is
/// framing/environment (kept separate so it doesn't bleed into the
/// character's identity either). Quality tags (masterpiece, best quality,
/// score_7, safe) are only included for Anima-Base - the Aesthetic variant
/// was fine-tuned with those strings stripped from its own training data,
/// so including them here would work against it. This project defaults to
/// the Aesthetic checkpoint (anima-aesthetic-v1.1.safetensors), so
/// `use_quality_tags` should normally be false.
///
/// Also writes dataset_config.toml alongside the images, with num_repeats
/// scaled to the image count so OPTIMIZER updates (at the default script's
/// 4x gradient accumulation) land in the documented safe range for
/// character LoRAs (~1500-2000 updates at 10 epochs, batch size 1) -
/// training Anima much beyond that is documented to cause overfitting and
/// degraded prompt adherence.
///
/// Does nothing when the dataset is already there, so a paused training can
/// continue on it. When the images or captions changed, the old files and any
/// training checkpoint made from them are removed first.
pub async fn assemble_dataset(
    images: &[TrainingImage<'_>],
    trigger_word: &str,
    visual_tags: &str,
    use_quality_tags: bool,
    dataset_dir: &str,
) -> Result<(), String> {
    tokio::fs::create_dir_all(dataset_dir)
        .await
        .map_err(|e| format!("Couldn't create dataset directory {dataset_dir}: {e}"))?;

    // Who it is stays in the locked segment. A man's tags begin with it (src/lib/gender.ts).
    let (subject, visual_tags) = match visual_tags.strip_prefix("1boy") {
        Some(rest) => ("1boy", rest.trim_start_matches([',', ' '])),
        None => ("1girl", visual_tags),
    };
    let segment_one = if use_quality_tags {
        format!("masterpiece, best quality, score_7, safe, {subject}, {trigger_word}")
    } else {
        format!("{subject}, {trigger_word}")
    };

    let caption = |image: &TrainingImage| format!("{segment_one} ||| {visual_tags} ||| {}", image.framing.caption_tags());
    let sources: String = images.iter().map(|image| format!("{}\t{}\n", image.path, caption(image))).collect();
    let sources_path = Path::new(dataset_dir).join(SOURCES_FILE);
    if tokio::fs::read_to_string(&sources_path).await.is_ok_and(|previous| previous == sources) {
        return Ok(());
    }
    clear_dataset(Path::new(dataset_dir)).await?;

    for (i, image) in images.iter().enumerate() {
        let source = PathBuf::from(image.path);
        let extension = source.extension().and_then(|e| e.to_str()).unwrap_or("png");
        let base_name = format!("{:03}", i + 1);

        let dest_image = PathBuf::from(dataset_dir).join(format!("{base_name}.{extension}"));
        tokio::fs::copy(&source, &dest_image)
            .await
            .map_err(|e| format!("Couldn't copy training image {}: {e}", image.path))?;

        let dest_caption = PathBuf::from(dataset_dir).join(format!("{base_name}.txt"));
        tokio::fs::write(&dest_caption, caption(image))
            .await
            .map_err(|e| format!("Couldn't write caption file for {base_name}: {e}"))?;
    }

    write_dataset_config(dataset_dir, images.len()).await?;

    // Last, so that an interrupted copy is redone.
    tokio::fs::write(&sources_path, sources)
        .await
        .map_err(|e| format!("Couldn't write {}: {e}", sources_path.display()))
}

/// Lists what the dataset was built from: one `source path<TAB>caption` per image.
const SOURCES_FILE: &str = "sources.tsv";

/// Removes the numbered images and captions, and the checkpoints made from them.
async fn clear_dataset(dir: &Path) -> Result<(), String> {
    let failed = |e: std::io::Error| format!("Couldn't clear the old dataset in {}: {e}", dir.display());
    let _ = tokio::fs::remove_file(dir.join(SOURCES_FILE)).await;
    let mut entries = tokio::fs::read_dir(dir).await.map_err(failed)?;
    while let Some(entry) = entries.next_entry().await.map_err(failed)? {
        let path = entry.path();
        let numbered = path.file_stem().is_some_and(|stem| stem.to_string_lossy().chars().all(|c| c.is_ascii_digit()));
        if numbered && path.is_file() {
            tokio::fs::remove_file(&path).await.map_err(failed)?;
        }
    }
    let checkpoints = dir.join("checkpoints");
    if checkpoints.exists() {
        tokio::fs::remove_dir_all(&checkpoints).await.map_err(failed)?;
    }
    Ok(())
}

/// num_repeats scaled so OPTIMIZER updates land around 1500 (the low end
/// of the documented 1500-2000 range for character LoRAs) at 10 epochs,
/// batch size 1, and the default script's --gradient_accumulation_steps 4.
/// The earlier formula targeted ~1800 *sample* steps, which at 4x
/// accumulation is only ~450 optimizer updates - far too few to bind the
/// trigger to the character's identity (observed: a trained LoRA that
/// didn't reproduce the character's palette/appearance).
///
/// num_repeats = 1500 * 4 / (image_count * 10) = 600 / image_count
/// (12 images -> 50, 24 -> 25, 40 -> 15), rounding down to stay at or
/// under the target rather than over it. If the script's
/// KOTOB_GRADIENT_ACCUM_STEPS is overridden, effective updates scale
/// proportionally.
fn recommended_num_repeats(image_count: usize) -> usize {
    if image_count == 0 {
        return 1;
    }
    (600 / image_count).max(1)
}

async fn write_dataset_config(dataset_dir: &str, image_count: usize) -> Result<(), String> {
    let num_repeats = recommended_num_repeats(image_count);
    let toml = format!(
        r#"[general]
shuffle_caption = true
caption_extension = ".txt"
keep_tokens_separator = "|||"
keep_tokens = 1
flip_aug = false
enable_bucket = true
bucket_no_upscale = true
bucket_reso_steps = 32
min_bucket_reso = 288
max_bucket_reso = 2048

[[datasets]]
resolution = 1024
batch_size = 1

[[datasets.subsets]]
image_dir = "{dataset_dir}"
num_repeats = {num_repeats}
caption_tag_dropout_rate = 0.05
"#
    );

    let config_path = PathBuf::from(dataset_dir).join("dataset_config.toml");
    tokio::fs::write(&config_path, toml)
        .await
        .map_err(|e| format!("Couldn't write dataset_config.toml: {e}"))?;

    Ok(())
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TrainingProgress {
    pub step: u32,
    pub total: u32,
    /// As printed by the trainer, e.g. "1:52:07".
    pub remaining: String,
}

/// Reads sd-scripts' progress bar:
/// `steps:  12%|#3        | 180/1500 [05:00<36:40,  1.67s/it, avr_loss=0.1]`
fn parse_progress(line: &str) -> Option<TrainingProgress> {
    let (_, counts) = line.trim_start().strip_prefix("steps:")?.rsplit_once("| ")?;
    let (done, timing) = counts.split_once(" [")?;
    let (step, total) = done.split_once('/')?;
    let (_, remaining) = timing.split_once('<')?;
    Some(TrainingProgress {
        step: step.trim().parse().ok()?,
        total: total.trim().parse().ok()?,
        remaining: remaining.split([',', ']']).next()?.trim().to_string(),
    })
}

/// Free and required GPU memory in MB. None if there's nothing to wait for:
/// no NVIDIA tools, or the user turned the check off. Same variables and
/// default as the check in train_anima_lora.sh.
pub async fn gpu_memory() -> Option<(u64, u64)> {
    if std::env::var("KOTOB_IGNORE_GPU").is_ok_and(|v| v == "1") {
        return None;
    }
    let needed = std::env::var("KOTOB_GPU_MIN_FREE_MB").ok().and_then(|v| v.parse().ok()).unwrap_or(6000);
    let output = Command::new("nvidia-smi")
        .args(["--query-gpu=memory.free", "--format=csv,noheader,nounits"])
        .output()
        .await
        .ok()?;
    let free = String::from_utf8_lossy(&output.stdout).lines().next()?.trim().parse().ok()?;
    Some((free, needed))
}

/// Reads the trainer's output as it is written to the log file.
#[derive(Default)]
struct OutputParser {
    pending: Vec<u8>,
    /// The last lines that aren't progress, for error messages.
    tail: VecDeque<String>,
    /// Steps done by earlier runs: the trainer counts from 0 each time.
    offset: u32,
}

impl OutputParser {
    const TAIL_LINES: usize = 30;

    fn feed(&mut self, bytes: &[u8], on_progress: &impl Fn(TrainingProgress)) {
        self.pending.extend_from_slice(bytes);
        // The progress bar redraws itself with \r, so that ends a line too.
        while let Some(end) = self.pending.iter().position(|b| matches!(b, b'\n' | b'\r')) {
            let line: Vec<u8> = self.pending.drain(..=end).collect();
            let line = String::from_utf8_lossy(&line[..end]).trim_end().to_string();
            if line.is_empty() {
                continue;
            }
            if let Some(progress) = parse_progress(&line) {
                on_progress(TrainingProgress {
                    step: progress.step + self.offset,
                    total: progress.total + self.offset,
                    ..progress
                });
                continue;
            }
            if let Some(offset) = line.strip_prefix("[train] resume-offset ").and_then(|n| n.parse().ok()) {
                self.offset = offset;
                continue;
            }
            self.tail.push_back(line);
            if self.tail.len() > Self::TAIL_LINES {
                self.tail.pop_front();
            }
        }
    }

    fn into_errors(mut self) -> String {
        self.feed(b"\n", &|_| {});
        Vec::from(self.tail).join("\n")
    }
}

/// Held while the training script runs.
static RUNNING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

pub fn is_training() -> bool {
    RUNNING.try_lock().is_err()
}

/// The script saves its state and exits when this file appears.
fn pause_file(dataset_dir: &str) -> PathBuf {
    Path::new(dataset_dir).join("pause")
}

/// Asks the running script to save and stop. It finishes its current step
/// first, so `train_lora` returns some seconds later.
pub fn request_pause(dataset_dir: &str) -> Result<(), String> {
    let path = pause_file(dataset_dir);
    std::fs::write(&path, "").map_err(|e| format!("Couldn't write {}: {e}", path.display()))
}

/// The script's exit status for "state saved, run me again to continue".
const EXIT_PAUSED: i32 = 75;
/// For scripts that ignore the pause file. Longer than the 5 minutes
/// train_anima_lora.sh allows itself for saving.
const PAUSE_TIMEOUT: Duration = Duration::from_secs(360);
const POLL_INTERVAL: Duration = Duration::from_millis(500);

#[derive(Debug, PartialEq)]
pub enum TrainingOutcome {
    Finished(String),
    Paused,
}

/// Invokes a user-supplied training script (path configured via the
/// KOHYA_TRAIN_SCRIPT env var) with (dataset_dir, output_dir, trigger_word)
/// as positional arguments, waits for it to exit, then looks for the
/// resulting .safetensors file in output_dir.
///
/// The script must survive this process long enough to save its state, so it
/// gets its own process group (Ctrl+C in a terminal doesn't reach it) and
/// writes to files rather than pipes (which would break with the app).
pub async fn train_lora(
    dataset_dir: &str,
    output_dir: &str,
    character_name: &str,
    trigger_word: &str,
    on_progress: impl Fn(TrainingProgress),
) -> Result<TrainingOutcome, String> {
    // Reloading the window loses the caller of a run that is still going; the
    // new page calls again. Let it take over that run instead of adding one.
    let joined = is_training();
    let _running = RUNNING.lock().await;
    if joined {
        let finished = Path::new(output_dir).join(format!("{trigger_word}.safetensors"));
        if finished.is_file() {
            return Ok(TrainingOutcome::Finished(finished.to_string_lossy().to_string()));
        }
        if pause_file(dataset_dir).exists() {
            return Ok(TrainingOutcome::Paused);
        }
    }
    let _ = tokio::fs::remove_file(pause_file(dataset_dir)).await;

    let script_path = std::env::var("KOHYA_TRAIN_SCRIPT")
        .unwrap_or_else(|_| crate::ai::comfyui::comfyui_base_dir().join("train_anima_lora.sh").to_string_lossy().to_string());

    if !PathBuf::from(&script_path).exists() {
        return Err(format!(
            "Training script not found at '{script_path}'. Set KOHYA_TRAIN_SCRIPT or create it - \
              see comfyui/train_anima_lora.sh.example for the expected contract."
        ));
    }

    tokio::fs::create_dir_all(output_dir)
        .await
        .map_err(|e| format!("Couldn't create LoRA output directory {output_dir}: {e}"))?;

    let mut command = Command::new(if cfg!(unix) { "bash" } else { script_path.as_str() });
    // It runs ComfyUI's Python.
    crate::engines::child_env::clean(command.as_std_mut());
    if cfg!(unix) {
        command.arg(&script_path);
    }

    #[cfg(unix)]
    command.process_group(0);

    // The script reads the base models from the ComfyUI the app runs. Without
    // this it would look in ~/comfy/ComfyUI, not in the one the app installed.
    // A COMFYUI_ROOT the player set is inherited as it is.
    if std::env::var_os("COMFYUI_ROOT").is_none() {
        command.env("COMFYUI_ROOT", crate::ai::comfyui::default_comfyui_root());
    }

    // Replaced rather than truncated: a run that outlived a crash may still be writing to it.
    let log_path = Path::new(dataset_dir).join("training.log");
    let stdout_path = Path::new(dataset_dir).join("training.stdout");
    let new_file = |path: &Path| {
        let _ = std::fs::remove_file(path);
        std::fs::File::create(path).map_err(|e| format!("Couldn't create {}: {e}", path.display()))
    };

    let mut child = command
        .arg(dataset_dir)
        .arg(output_dir)
        .arg(trigger_word)
        .env("KOTOBA_APP_PID", std::process::id().to_string())
        .stdin(Stdio::null())
        .stdout(new_file(&stdout_path)?)
        .stderr(new_file(&log_path)?)
        .spawn()
        .map_err(|e| format!("Failed to launch training script '{script_path}': {e}"))?;

    let mut log = tokio::fs::File::open(&log_path)
        .await
        .map_err(|e| format!("Couldn't read {}: {e}", log_path.display()))?;
    let mut output = OutputParser::default();
    let mut pause_requested: Option<Instant> = None;
    let status = loop {
        let exited = tokio::time::timeout(POLL_INTERVAL, child.wait()).await;
        let mut written = Vec::new();
        let _ = log.read_to_end(&mut written).await;
        output.feed(&written, &on_progress);
        if let Ok(status) = exited {
            break status.map_err(|e| format!("Lost track of the training script: {e}"))?;
        }
        if pause_requested.is_none() && pause_file(dataset_dir).exists() {
            pause_requested = Some(Instant::now());
        }
        if pause_requested.is_some_and(|since| since.elapsed() > PAUSE_TIMEOUT) {
            let _ = child.kill().await;
        }
    };

    if status.code() == Some(EXIT_PAUSED) || (!status.success() && pause_requested.is_some()) {
        return Ok(TrainingOutcome::Paused);
    }

    if !status.success() {
        return Err(format!(
            "Training script exited with an error (status {:?}). Full log: {}\n{}",
            status.code(),
            log_path.display(),
            output.into_errors()
        ));
    }

    let stdout = tokio::fs::read(&stdout_path).await.unwrap_or_default();
    let stdout = String::from_utf8_lossy(&stdout);
    if let Some(last_line) = stdout.lines().rev().find(|l| !l.trim().is_empty()) {
        let candidate = PathBuf::from(last_line.trim());
        if candidate.extension().and_then(|e| e.to_str()) == Some("safetensors") && candidate.exists() {
            return Ok(TrainingOutcome::Finished(candidate.to_string_lossy().to_string()));
        }
    }

    let character_lower = character_name.to_lowercase();
    let trigger_lower = trigger_word.to_lowercase();

    let mut entries = tokio::fs::read_dir(output_dir)
        .await
        .map_err(|e| format!("Couldn't read LoRA output directory {output_dir}: {e}"))?;
    while let Ok(Some(entry)) = entries.next_entry().await {
        let name = entry.file_name().to_string_lossy().to_string();
        let lower = name.to_lowercase();
        if lower.ends_with(".safetensors") && (lower.contains(&character_lower) || lower.contains(&trigger_lower)) {
            return Ok(TrainingOutcome::Finished(entry.path().to_string_lossy().to_string()));
        }
    }

    Err(format!(
        "Training script finished successfully but no .safetensors file matching '{character_name}' or '{trigger_word}' \
          was found in {output_dir}, and the script didn't print a valid output path as its last line."
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[test]
    fn reads_the_progress_bar() {
        let line = "steps:  12%|\u{2588}\u{258e}        | 180/1500 [05:00<1:36:40,  1.67s/it, avr_loss=0.167]";
        let expected = TrainingProgress { step: 180, total: 1500, remaining: "1:36:40".into() };
        assert_eq!(parse_progress(line), Some(expected));
        assert_eq!(parse_progress("steps:   0%|          | 0/8 [00:00<?, ?it/s]").unwrap().remaining, "?");
        assert_eq!(parse_progress("loading model: 50%|##| 1/2 [00:01<00:01]"), None);
        assert_eq!(parse_progress("steps: something else"), None);
    }

    #[test]
    fn separates_progress_from_errors() {
        let steps = RefCell::new(Vec::new());
        let on_progress = |p: TrainingProgress| steps.borrow_mut().push((p.step, p.total));
        let mut output = OutputParser::default();
        // Split in the middle of a line, as reads from a growing file are.
        output.feed(b"loading\n[train] resume-offset 10\nsteps:   0%|  | 0/8 [00:00<?, ?it/s]\rsteps:  50%|# | 4/", &on_progress);
        output.feed(b"8 [00:04<00:04, 1s/it]\nboom", &on_progress);
        assert_eq!(output.into_errors(), "loading\nboom");
        assert_eq!(*steps.borrow(), [(10, 18), (14, 18)]);
    }

    fn temp_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("kotoba-training-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    async fn assemble(dir: &Path, images: &[&Path]) {
        let paths: Vec<String> = images.iter().map(|p| p.to_string_lossy().to_string()).collect();
        let images: Vec<TrainingImage> =
            paths.iter().map(|path| TrainingImage { path, framing: Framing::CloseUp }).collect();
        assemble_dataset(&images, "aoi", "blue hair", false, &dir.to_string_lossy()).await.unwrap();
    }

    #[tokio::test]
    async fn captions_a_man_as_one() {
        let dir = temp_dir();
        let image = dir.join("source.png");
        std::fs::write(&image, b"x").unwrap();
        let out = dir.join("dataset");
        let path = image.to_string_lossy().to_string();
        let images = [TrainingImage { path: &path, framing: Framing::CloseUp }];
        assemble_dataset(&images, "kai", "1boy, male focus, black hair", false, &out.to_string_lossy()).await.unwrap();
        let caption = std::fs::read_to_string(out.join("001.txt")).unwrap();
        assert!(caption.starts_with("1boy, kai ||| male focus, black hair ||| "), "{caption}");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn keeps_checkpoints_only_while_the_dataset_is_the_same() {
        let root = temp_dir();
        let dataset = root.join("dataset");
        let (a, b) = (root.join("a.png"), root.join("b.png"));
        std::fs::write(&a, "a").unwrap();
        std::fs::write(&b, "b").unwrap();

        assemble(&dataset, &[&a, &b]).await;
        std::fs::create_dir_all(dataset.join("checkpoints/from-0")).unwrap();
        assemble(&dataset, &[&a, &b]).await;
        assert!(dataset.join("checkpoints/from-0").exists());

        assemble(&dataset, &[&b]).await;
        assert!(!dataset.join("checkpoints").exists());
        assert_eq!(std::fs::read_to_string(dataset.join("001.png")).unwrap(), "b");
        assert!(!dataset.join("002.png").exists() && !dataset.join("002.txt").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    /// Stands in for `python anima_train_network.py`: 0.2 s per step, obeys
    /// run control's `stop`, and writes states the way sd-scripts names them.
    #[cfg(target_os = "linux")]
    const FAKE_TRAINER: &str = r#"#!/usr/bin/env bash
echo "$@" >> "$FAKE_TRAINER_LOG"
while (( $# )); do
  case "$1" in
    --output_dir) out="$2" ;;
    --output_name) name="$2" ;;
    --max_train_steps) total="$2" ;;
  esac
  shift
done
mkdir -p "$out/${name}_run"
echo '{}' > "$out/${name}_run/status.json"
for (( step = 1; step <= total; step++ )); do
  sleep 0.2
  printf 'steps: 1%%|# | %d/%d [00:01<00:01, 1s/it]\r' "$step" "$total" >&2
  if [[ -f "$out/${name}_run/commands/pause.json" ]]; then
    state="$out/$(printf '%s-step%08d-state' "$name" "$step")"
    mkdir -p "$state"
    echo state > "$state/random_states_0.pkl"
    exit 0
  fi
done
echo lora > "$out/$name.safetensors"
"#;

    /// The real train_anima_lora.sh around a fake trainer: pause, continue, finish.
    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn continues_a_paused_training() {
        use std::os::unix::fs::PermissionsExt;
        let root = temp_dir();
        let path = |name: &str| root.join(name).to_string_lossy().to_string();
        let trainer_log = path("trainer.log");
        std::fs::write(path("python"), FAKE_TRAINER).unwrap();
        std::fs::set_permissions(path("python"), std::fs::Permissions::from_mode(0o755)).unwrap();
        for file in ["anima_train_network.py", "model", "image.png"] {
            std::fs::write(path(file), "").unwrap();
        }
        for (name, value) in [
            ("KOTOB_PYTHON", path("python")),
            ("KOTOB_SD_SCRIPTS", path("")),
            ("KOTOB_ANIMA_DIT", path("model")),
            ("KOTOB_QWEN3", path("model")),
            ("KOTOB_VAE", path("model")),
            ("KOTOB_IGNORE_GPU", "1".into()),
            ("KOTOB_MAX_TRAIN_EPOCHS", "1".into()),
            ("KOTOB_GRADIENT_ACCUM_STEPS", "20".into()), // 600 repeats / 20 = 30 steps
            ("FAKE_TRAINER_LOG", trainer_log.clone()),
        ] {
            std::env::set_var(name, value);
        }
        let (dataset, loras) = (path("dataset"), path("loras"));
        assemble(Path::new(&dataset), &[&root.join("image.png")]).await;

        let last = RefCell::new((0, 0));
        let outcome = train_lora(&dataset, &loras, "aoi", "aoi", |p| {
            *last.borrow_mut() = (p.step, p.total);
            if p.step >= 5 {
                request_pause(&dataset).unwrap();
            }
        })
        .await
        .unwrap();
        assert_eq!(outcome, TrainingOutcome::Paused);
        let (paused_at, total) = *last.borrow();
        assert!((5..30).contains(&paused_at) && total == 30, "{paused_at}/{total}");
        assert!(!Path::new(&loras).join("aoi.safetensors").exists());

        let outcome = train_lora(&dataset, &loras, "aoi", "aoi", |p| *last.borrow_mut() = (p.step, p.total)).await.unwrap();
        assert_eq!(outcome, TrainingOutcome::Finished(format!("{loras}/aoi.safetensors")));
        assert_eq!(*last.borrow(), (30, 30));
        assert!(!Path::new(&dataset).join("checkpoints").exists());
        let runs = std::fs::read_to_string(trainer_log).unwrap();
        let second = runs.lines().nth(1).unwrap();
        assert!(second.contains(&format!("--max_train_steps {} ", 30 - paused_at)), "{second}");
        assert!(second.contains("--resume ") && second.contains("--initial_step 0"), "{second}");
        std::fs::remove_dir_all(root).unwrap();
    }
}
