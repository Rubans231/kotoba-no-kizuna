use serde::Serialize;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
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
///   {quality prefix if targeting Anima-Base}, 1girl, {trigger_word} ||| {visual_tags} ||| {framing tags}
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

    let segment_one = if use_quality_tags {
        format!("masterpiece, best quality, score_7, safe, 1girl, {trigger_word}")
    } else {
        format!("1girl, {trigger_word}")
    };

    for (i, image) in images.iter().enumerate() {
        let source = PathBuf::from(image.path);
        let extension = source.extension().and_then(|e| e.to_str()).unwrap_or("png");
        let base_name = format!("{:03}", i + 1);

        let dest_image = PathBuf::from(dataset_dir).join(format!("{base_name}.{extension}"));
        tokio::fs::copy(&source, &dest_image)
            .await
            .map_err(|e| format!("Couldn't copy training image {}: {e}", image.path))?;

        let caption = format!("{segment_one} ||| {visual_tags} ||| {}", image.framing.caption_tags());
        let dest_caption = PathBuf::from(dataset_dir).join(format!("{base_name}.txt"));
        tokio::fs::write(&dest_caption, &caption)
            .await
            .map_err(|e| format!("Couldn't write caption file for {base_name}: {e}"))?;
    }

    write_dataset_config(dataset_dir, images.len()).await?;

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

/// Forwards the trainer's output to `training.log` and its progress bar to
/// `on_progress`; returns the last lines of everything else, for errors.
async fn follow_output(
    mut stderr: impl tokio::io::AsyncRead + Unpin,
    log_path: &Path,
    on_progress: impl Fn(TrainingProgress),
) -> String {
    const TAIL_LINES: usize = 30;
    let mut log = tokio::fs::File::create(log_path).await.ok();
    let mut tail: VecDeque<String> = VecDeque::new();
    let mut pending: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 4096];
    loop {
        let n = stderr.read(&mut chunk).await.unwrap_or(0);
        if n == 0 {
            pending.push(b'\n');
        }
        pending.extend_from_slice(&chunk[..n]);
        // The progress bar redraws itself with \r, so that ends a line too.
        while let Some(end) = pending.iter().position(|b| matches!(b, b'\n' | b'\r')) {
            let line: Vec<u8> = pending.drain(..=end).collect();
            let line = String::from_utf8_lossy(&line[..end]).trim_end().to_string();
            if line.is_empty() {
                continue;
            }
            if let Some(file) = &mut log {
                let _ = file.write_all(format!("{line}\n").as_bytes()).await;
            }
            match parse_progress(&line) {
                Some(progress) => on_progress(progress),
                None => {
                    tail.push_back(line);
                    if tail.len() > TAIL_LINES {
                        tail.pop_front();
                    }
                }
            }
        }
        if n == 0 {
            return Vec::from(tail).join("\n");
        }
    }
}

/// Invokes a user-supplied training script (path configured via the
/// KOHYA_TRAIN_SCRIPT env var) with (dataset_dir, output_dir, trigger_word)
/// as positional arguments, waits for it to exit, then looks for the
/// resulting .safetensors file in output_dir.
pub async fn train_lora(
    dataset_dir: &str,
    output_dir: &str,
    character_name: &str,
    trigger_word: &str,
    on_progress: impl Fn(TrainingProgress),
) -> Result<String, String> {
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
    if cfg!(unix) {
        command.arg(&script_path);
    }

    let mut child = command
        .arg(dataset_dir)
        .arg(output_dir)
        .arg(trigger_word)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to launch training script '{script_path}': {e}"))?;

    let (Some(mut child_stdout), Some(child_stderr)) = (child.stdout.take(), child.stderr.take()) else {
        return Err("Couldn't read the training script's output".to_string());
    };
    let log_path = PathBuf::from(dataset_dir).join("training.log");
    let mut stdout = Vec::new();
    let (_, errors) = tokio::join!(
        child_stdout.read_to_end(&mut stdout),
        follow_output(child_stderr, &log_path, on_progress)
    );
    let status = child.wait().await.map_err(|e| format!("Lost track of the training script: {e}"))?;

    if !status.success() {
        return Err(format!(
            "Training script exited with an error (status {:?}). Full log: {}\n{errors}",
            status.code(),
            log_path.display()
        ));
    }

    let stdout = String::from_utf8_lossy(&stdout);
    if let Some(last_line) = stdout.lines().rev().find(|l| !l.trim().is_empty()) {
        let candidate = PathBuf::from(last_line.trim());
        if candidate.extension().and_then(|e| e.to_str()) == Some("safetensors") && candidate.exists() {
            return Ok(candidate.to_string_lossy().to_string());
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
            return Ok(entry.path().to_string_lossy().to_string());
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

    #[tokio::test]
    async fn separates_progress_from_errors() {
        let output = "loading\nsteps:   0%|  | 0/8 [00:00<?, ?it/s]\rsteps:  50%|# | 4/8 [00:04<00:04, 1s/it]\nboom".as_bytes();
        let log = std::env::temp_dir().join(format!("kotoba-training-{}.log", uuid::Uuid::new_v4()));
        let steps = RefCell::new(Vec::new());
        let errors = follow_output(output, &log, |p| steps.borrow_mut().push(p.step)).await;
        assert_eq!(errors, "loading\nboom");
        assert_eq!(*steps.borrow(), [0, 4]);
        let _ = std::fs::remove_file(log);
    }
}
