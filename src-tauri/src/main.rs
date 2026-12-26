#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod ambience;
mod audio;
mod city_sound;
mod engines;
mod mcp;
mod microphone;
mod models;
mod net;
mod nlp;
mod profile;
mod storage;

use nlp::analyzer::{NlpAnalyzer, TokenResult};
use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager, State};
use tauri_plugin_sql::{Migration, MigrationKind};

struct AppEngine {
    analyzer: NlpAnalyzer,
}

#[derive(Deserialize)]
struct ChatTurn {
    role: String,
    content: String,
}

#[tauri::command]
fn tokenize_japanese_text(
    text: String,
    engine: State<'_, AppEngine>,
) -> Result<Vec<TokenResult>, String> {
    Ok(engine.analyzer.analyze(&text))
}

/// Dictionary entries for each word, in the same order.
#[tauri::command]
async fn look_up_words(words: Vec<String>) -> Result<Vec<Vec<nlp::dictionary::DictionaryEntry>>, String> {
    // The first call unpacks the dictionary.
    tauri::async_runtime::spawn_blocking(move || words.iter().map(|word| nlp::dictionary::look_up(word)).collect())
        .await
        .map_err(|e| e.to_string())
}

/// Chat turns that can still be called off (cancel_chat_message), by the
/// id the frontend gave them. A handful at most, so a list.
static CANCELLABLE: std::sync::Mutex<Vec<(String, tokio::sync::oneshot::Sender<()>)>> = std::sync::Mutex::new(Vec::new());

/// Forwards a chat turn to the local model server (llama-server by default).
/// Nothing leaves the machine - this never calls out to a hosted API.
///
/// With a `request_id`, cancel_chat_message can call it off: the request is
/// dropped, which closes the connection, and llama-server stops writing.
#[tauri::command]
async fn send_chat_message(
    system_prompt: String,
    history: Vec<ChatTurn>,
    user_message: String,
    media: Option<Vec<ai::client::Media>>,
    request_id: Option<String>,
) -> Result<String, String> {
    let history_pairs = history.into_iter().map(|t| (t.role, t.content)).collect();
    let media = media.unwrap_or_default();
    let request = ai::client::send_message(&system_prompt, history_pairs, &user_message, &media);
    let Some(id) = request_id else {
        return request.await;
    };
    let (cancel, cancelled) = tokio::sync::oneshot::channel();
    CANCELLABLE.lock().unwrap_or_else(|e| e.into_inner()).push((id.clone(), cancel));
    let result = tokio::select! {
        result = request => result,
        _ = cancelled => Err("Cancelled.".to_string()),
    };
    CANCELLABLE.lock().unwrap_or_else(|e| e.into_inner()).retain(|(other, _)| *other != id);
    result
}

/// The graphics card's memory, for Settings > Engines: total and free, MB. Null
/// without NVIDIA's tools (the app then can't tell, and doesn't split models).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CardMemory {
    total_mb: u64,
    free_mb: u64,
}

#[tauri::command]
async fn graphics_memory() -> Option<CardMemory> {
    run_blocking_value(engines::specs::card_memory_mb).await.ok().flatten().map(|(total_mb, free_mb)| CardMemory { total_mb, free_mb })
}

/// Calls off a chat turn sent with this `request_id`. Nothing if it has
/// finished already.
#[tauri::command]
fn cancel_chat_message(request_id: String) {
    let mut pending = CANCELLABLE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(at) = pending.iter().position(|(id, _)| *id == request_id) {
        let (_, cancel) = pending.swap_remove(at);
        let _ = cancel.send(());
    }
}

/// Whether the loaded model can see pictures and hear sound; null if unknown.
#[tauri::command]
async fn model_modalities() -> Option<ai::client::Modalities> {
    ai::client::modalities().await
}

/// Generates a brand-new companion persona (Random banner / rotating shop).
/// Returns the raw JSON string; the frontend parses it and assigns rarity
/// (which is decided by the pull outcome, not the model).
#[tauri::command]
async fn generate_character_concept(system_prompt: String) -> Result<String, String> {
    ai::client::generate_character(&system_prompt).await
}

/// Writes only a character's looks: a new design, or the current one with a
/// requested change. Returns the raw JSON string; the frontend writes the
/// instructions and parses it.
#[tauri::command]
async fn generate_character_look(system_prompt: String, creative: bool) -> Result<String, String> {
    ai::client::generate_look(&system_prompt, creative).await
}

/// Writes flashcards from `material`, following the instructions in
/// `system_prompt`. Returns the raw JSON string; the frontend parses it.
#[tauri::command]
async fn generate_flashcards(system_prompt: String, material: String) -> Result<String, String> {
    ai::client::generate_flashcards(&system_prompt, &material).await
}

/// One step of a conversation in which the model can ask for tools. `messages`
/// and `tools` are in OpenAI's format, and so is the returned message. The
/// frontend runs the tools and calls again (src/lib/harness/).
#[tauri::command]
async fn chat_with_tools(messages: serde_json::Value, tools: serde_json::Value, max_tokens: u32) -> Result<serde_json::Value, String> {
    ai::client::chat_with_tools(messages, tools, max_tokens).await
}

/// How many tokens fit into one conversation with the loaded model.
#[tauri::command]
async fn model_context_size() -> Option<u32> {
    ai::client::context_size().await
}

/// What a word, sentence or passage means where it stands. Returns the raw
/// JSON string; the frontend writes the instructions and parses it.
#[tauri::command]
async fn explain_text(system_prompt: String, text: String) -> Result<String, String> {
    ai::client::explain(&system_prompt, &text).await
}

/// Passes on what the player allows in Settings. Nothing is allowed before.
#[tauri::command]
fn set_network_policy(policy: net::Policy) {
    net::set_policy(policy);
}

#[tauri::command]
async fn web_search(query: String, count: usize) -> Result<Vec<net::SearchResult>, String> {
    net::search(&query, count).await
}

#[tauri::command]
async fn read_web_page(url: String) -> Result<net::Page, String> {
    net::fetch_page(&url).await
}

/// The tools an MCP server offers (Settings > Network > MCP).
#[tauri::command]
async fn mcp_list_tools(server: mcp::ServerConfig) -> Result<Vec<mcp::McpTool>, String> {
    mcp::list_tools(server).await
}

#[tauri::command]
async fn mcp_call_tool(server: mcp::ServerConfig, name: String, arguments: serde_json::Value) -> Result<String, String> {
    mcp::call_tool(server, name, arguments).await
}

#[tauri::command]
async fn mcp_disconnect(id: String) {
    mcp::disconnect(&id).await
}

#[tauri::command]
async fn youtube_search(query: String, count: usize) -> Result<Vec<net::SearchResult>, String> {
    net::search_videos(&query, count).await
}

#[tauri::command]
async fn youtube_transcript(url: String, language: String) -> Result<net::Page, String> {
    net::transcript(&url, &language).await
}

/// Has a line ready for `play_speech`, so that there is no gap between lines.
#[tauri::command]
async fn prepare_speech(line: ai::voice::Line) -> Result<(), String> {
    ai::voice::speak(&line).await.map(drop)
}

/// A line as WAV bytes, for the page to play itself (the city's Web Audio
/// fallback, src/features/world/city/sound.ts). The same line is made once
/// (ai::voice keeps the last ones).
#[tauri::command]
async fn speech_audio(line: ai::voice::Line) -> Result<tauri::ipc::Response, String> {
    ai::voice::speak(&line).await.map(tauri::ipc::Response::new)
}

/// Says a line in the city (src/features/world/city/sound.ts) where `at` is,
/// following voice `id` as `city_sound_update` moves it. Returns when it has
/// been heard: false if it wasn't played (too many voices, hushed, left).
#[tauri::command]
async fn city_say(id: u64, lines: Vec<ai::voice::Line>, at: city_sound::Point) -> Result<bool, String> {
    city_sound::say(id, lines, at).await
}

/// Where the city's listener (the camera) and the voices are now: a few times a second.
#[tauri::command]
async fn city_sound_update(ear: city_sound::Point, forward: city_sound::Point, voices: Vec<(u64, city_sound::Point)>) {
    city_sound::update(city_sound::Ear { at: ear, forward }, voices);
}

#[tauri::command]
async fn city_footstep(at: city_sound::Point, loud: f32) -> Result<(), String> {
    run_blocking(move || city_sound::footstep(at, loud)).await
}

#[tauri::command]
async fn city_effect(kind: String, at: city_sound::Point) -> Result<(), String> {
    run_blocking(move || city_sound::effect(&kind, at)).await
}

#[tauri::command]
fn city_sound_volume(volume: f32) {
    city_sound::set_volume(volume);
}

/// Stops the city's voices: someone was interrupted.
#[tauri::command]
fn city_sound_hush() {
    city_sound::hush();
}

/// Stops all the city's sound and closes its device: the page was left.
#[tauri::command]
async fn city_sound_stop() {
    city_sound::stop();
}

/// Returns when the line has been spoken, or `stop_speech` was called.
/// While it plays, `voice-level` events say how loud it is, for the lips.
#[tauri::command]
async fn play_speech(app: tauri::AppHandle, line: ai::voice::Line, volume: f32) -> Result<(), String> {
    let stops = audio::stop_count();
    let sound = ai::voice::speak(&line).await?;
    run_blocking(move || audio::play_voice(sound, volume, stops, &|level| drop(app.emit("voice-level", level)))).await
}

/// The sound of a place behind a story (cafe, train, park...), instead of what
/// plays now; an unknown or empty kind is silence. Returns at once.
#[tauri::command]
fn play_ambience(kind: String, volume: f32) {
    match ambience::Kind::parse(&kind) {
        Some(kind) => ambience::play(kind, volume),
        None => ambience::stop(),
    }
}

#[tauri::command]
fn set_ambience_volume(volume: f32) {
    ambience::set_volume(volume);
}

#[tauri::command]
fn stop_ambience() {
    ambience::stop();
}

/// A sound effect of the summons. Returns at once; the sound plays on its own.
#[tauri::command]
fn play_sfx(name: String, volume: f32) -> Result<(), String> {
    let wav = audio::effect(&name).ok_or_else(|| format!("There is no sound called {name}."))?;
    std::thread::spawn(move || drop(audio::play_effect(wav, volume)));
    Ok(())
}

/// Speaks a text's parts without a pause between them: each part is made
/// while the one before plays, and all play on one device, trimmed of the
/// silence the voice model pads them with. Returns when done or stopped.
#[tauri::command]
async fn speak_lines(app: tauri::AppHandle, lines: Vec<ai::voice::Line>, volume: f32, speed: Option<f32>) -> Result<(), String> {
    let speed = speed.unwrap_or(1.0).clamp(0.5, 2.0);
    let stops = audio::stop_count();
    let (parts, arriving) = std::sync::mpsc::channel::<Vec<u8>>();
    let making = tauri::async_runtime::spawn(async move {
        for line in lines {
            if audio::stop_count() != stops {
                break;
            }
            let wav = ai::voice::speak(&line).await?;
            if parts.send(wav).is_err() {
                break;
            }
        }
        Ok::<(), String>(())
    });
    let played = run_blocking(move || audio::play_voice_parts(arriving, volume, speed, stops, &|level| drop(app.emit("voice-level", level)))).await;
    let made = making.await.map_err(|e| e.to_string())?;
    played.and(made)
}

/// A voice the app made ahead, read from its file. Only files in the app's
/// generated_images: the path comes from the frontend.
fn own_voice_file(app: &tauri::AppHandle, path: &str) -> Result<Vec<u8>, String> {
    let root = data_dir(app)?.join("generated_images").canonicalize().map_err(|e| e.to_string())?;
    let file = std::path::Path::new(path).canonicalize().map_err(|e| format!("There is no voice at {path}: {e}"))?;
    if !file.starts_with(&root) {
        return Err("Only the app's own voices can be played.".into());
    }
    std::fs::read(&file).map_err(|e| e.to_string())
}

/// Plays a voice made ahead (a story's line, from render_speech_file), with
/// `voice-level` events for the lips. Only files in the app's generated_images.
#[tauri::command]
async fn play_voice_file(app: tauri::AppHandle, path: String, volume: f32, speed: Option<f32>) -> Result<(), String> {
    let speed = speed.unwrap_or(1.0).clamp(0.5, 2.0);
    let sound = own_voice_file(&app, &path)?;
    let stops = audio::stop_count();
    // One part, played as a text's parts are: trimmed, at the player's speed.
    let (part, arriving) = std::sync::mpsc::channel();
    let _ = part.send(sound);
    drop(part);
    run_blocking(move || audio::play_voice_parts(arriving, volume, speed, stops, &|level| drop(app.emit("voice-level", level)))).await
}

/// Plays her "mhm", "うん" or "I see" while the player talks or has just
/// finished (src/lib/voice/murmurs.ts): like play_voice_file, but talking over
/// it doesn't count as interrupting her. Stopped by her next line.
#[tauri::command]
async fn play_murmur(app: tauri::AppHandle, path: String, volume: f32, speed: Option<f32>) -> Result<(), String> {
    let speed = speed.unwrap_or(1.0).clamp(0.5, 2.0);
    let sound = own_voice_file(&app, &path)?;
    let stops = audio::stop_count();
    let murmur = audio::Murmur::start();
    let (part, arriving) = std::sync::mpsc::channel();
    let _ = part.send(sound);
    drop(part);
    run_blocking(move || {
        let _murmur = murmur;
        audio::play_voice_parts(arriving, volume, speed, stops, &|level| drop(app.emit("voice-level", level)))
    })
    .await
}

#[tauri::command]
fn stop_speech() {
    audio::stop_voice();
}

#[tauri::command]
async fn play_chime() -> Result<(), String> {
    run_blocking(audio::chime).await
}

/// What the microphone heard, for the frontend (src/core/types/hearing.ts).
#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum HearingEvent {
    Level { level: f32 },
    Speaking,
    /// A pause between phrases, after `spokenMs` of speech (microphone::Event::Pause).
    Pause {
        #[serde(rename = "spokenMs")]
        spoken_ms: u32,
    },
    /// The player talked over the companion, who was stopped.
    Interrupted,
    /// What was said is being written down: `spokenMs` long.
    Transcribing {
        #[serde(rename = "spokenMs")]
        spoken_ms: u32,
    },
    Heard { text: String },
    Nothing,
    Error { message: String },
    Ended { problem: Option<String> },
}

/// Listens until `finish_listening` or `cancel_listening`, and reports what is
/// said as `hearing` events. `language`: what the player speaks, like "ja", or
/// empty to recognize it each time. `lesson_language`: the subject's, or empty.
/// `headphones`: listen while the companion speaks, and stop her when talked over.
#[tauri::command]
async fn start_listening(
    app: tauri::AppHandle,
    mode: microphone::Mode,
    language: String,
    lesson_language: String,
    headphones: bool,
) -> Result<(), String> {
    // Loads the model while the player speaks.
    tauri::async_runtime::spawn(engines::acquire(engines::Engine::Hearing, engines::Urgency::Now));
    let emit = move |event: HearingEvent| {
        let _ = app.emit("hearing", event);
    };
    let on_event = move |event: microphone::Event| match event {
        microphone::Event::Level(level) => emit(HearingEvent::Level { level }),
        microphone::Event::Speaking => emit(HearingEvent::Speaking),
        microphone::Event::Pause(spoken_ms) => emit(HearingEvent::Pause { spoken_ms }),
        microphone::Event::Interrupt => {
            // Here rather than in the frontend, so that she stops at once.
            audio::stop_voice();
            emit(HearingEvent::Interrupted);
        }
        microphone::Event::Nothing => emit(HearingEvent::Nothing),
        microphone::Event::Ended(problem) => emit(HearingEvent::Ended { problem }),
        microphone::Event::Utterance(samples) => {
            let spoken_ms = (samples.len() as u64 * 1000 / microphone::RATE as u64) as u32;
            emit(HearingEvent::Transcribing { spoken_ms });
            let (emit, language, lesson) = (emit.clone(), language.clone(), lesson_language.clone());
            tauri::async_runtime::spawn(async move {
                let languages = ai::hearing::Languages { spoken: &language, lesson: &lesson };
                emit(match ai::hearing::transcribe(&samples, languages).await {
                    Ok(text) if text.is_empty() => HearingEvent::Nothing,
                    Ok(text) => HearingEvent::Heard { text },
                    Err(message) => HearingEvent::Error { message },
                });
            });
        }
    };
    run_blocking(move || microphone::start(mode, headphones, on_event)).await
}

/// Hold to talk: writes down what was said. Conversation: stops.
#[tauri::command]
fn finish_listening() {
    microphone::finish();
}

#[tauri::command]
fn cancel_listening() {
    microphone::cancel();
}

async fn run_blocking(job: impl FnOnce() -> Result<(), String> + Send + 'static) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(job).await.map_err(|e| e.to_string())?
}

async fn run_blocking_value<T: Send + 'static>(job: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(job).await.map_err(|e| e.to_string())
}

/// What the app may start and when it stops it, from Settings. Nothing is started before.
#[tauri::command]
fn configure_engines(config: engines::Config) {
    if let Some(manager) = engines::manager() {
        manager.configure(config);
    }
}

#[tauri::command]
async fn engine_status() -> Vec<engines::Status> {
    let Some(manager) = engines::manager() else { return vec![] };
    manager.refresh().await;
    manager.status()
}

/// Starts an engine that is likely to be needed soon.
#[tauri::command]
async fn warm_up_engine(engine: engines::Engine) -> Result<(), String> {
    engines::acquire(engine, engines::Urgency::Now).await.map(drop)
}

/// The player wants the memory back. Work in progress fails.
#[tauri::command]
async fn stop_engine(engine: engines::Engine) {
    if let Some(manager) = engines::manager() {
        manager.stop(engine).await;
    }
}

fn data_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().app_data_dir().map_err(|e| format!("Couldn't resolve app data directory: {e}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SetupInfo {
    /// The edition with the engines inside.
    complete: bool,
    /// Where models can be put to be found.
    models_dir: std::path::PathBuf,
    /// Whether the app has installed ComfyUI itself.
    comfyui_installed: bool,
}

#[tauri::command]
async fn setup_info(app: tauri::AppHandle) -> Result<SetupInfo, String> {
    let data_dir = data_dir(&app)?;
    run_blocking_value(move || SetupInfo {
        complete: engines::bundled::program("llama", "llama-server").is_some(),
        models_dir: data_dir.join("models"),
        comfyui_installed: engines::install::comfyui_root(&data_dir).join("main.py").exists(),
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Scan {
    hardware: models::hardware::Hardware,
    recommended: models::catalog::Tier,
    /// For install_comfyui: the kind of the largest graphics card.
    comfyui_gpu: &'static str,
}

/// What this computer has, and the preset that suits it.
#[tauri::command]
async fn scan_hardware(app: tauri::AppHandle) -> Result<Scan, String> {
    let data_dir = data_dir(&app)?;
    run_blocking_value(move || {
        let hardware = models::hardware::scan(&engines::specs::llama_server(), &data_dir);
        let largest = hardware.gpus.iter().max_by_key(|gpu| gpu.memory_mb);
        let comfyui_gpu = largest.map_or("cpu", |gpu| engines::install::gpu_kind(&gpu.name, gpu.unified));
        Scan { recommended: models::catalog::recommend(&hardware), comfyui_gpu, hardware }
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Catalog {
    models: &'static [models::catalog::CatalogModel],
    presets: [models::catalog::Preset; 4],
    art_bytes: u64,
}

#[tauri::command]
fn model_catalog() -> Catalog {
    Catalog { models: models::catalog::MODELS, presets: models::catalog::PRESETS, art_bytes: models::catalog::ART_BYTES }
}

/// The models in the models folders and the folders chosen in Settings.
#[tauri::command]
async fn find_models(app: tauri::AppHandle) -> Result<Vec<models::library::FoundModel>, String> {
    let folders = engines::specs::model_folders(&data_dir(&app)?);
    run_blocking_value(move || models::library::find(&folders)).await
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress {
    id: String,
    done: u64,
    total: u64,
}

/// Downloads a model of the catalog into the models folder. Returns its path.
#[tauri::command]
async fn download_model(app: tauri::AppHandle, id: String) -> Result<std::path::PathBuf, String> {
    let model = models::catalog::model(&id).ok_or_else(|| format!("There is no model {id}."))?;
    let folder = format!("{:?}", model.engine).to_lowercase();
    let dest = data_dir(&app)?.join("models").join(folder).join(model.file);
    let url = model.url();
    let last_percent = std::sync::atomic::AtomicU64::new(u64::MAX);
    let file = net::download::File { id: &id, url: &url, sha256: model.sha256, size: model.bytes, dest: &dest };
    net::download::download(file, |done, total| {
        // About a hundred events for the whole file.
        let percent = done * 100 / total.max(1);
        if last_percent.swap(percent, std::sync::atomic::Ordering::Relaxed) != percent {
            let _ = app.emit("download-progress", DownloadProgress { id: id.clone(), done, total });
        }
    })
    .await?;
    Ok(dest)
}

/// Downloads the SAM2 weights that cut characters out of their background
/// (~470 MB, checked against their SHA-256), reporting progress as
/// `download-progress` events with the ID `sam2`. Files already there intact
/// are kept.
#[tauri::command]
async fn download_sam2(app: tauri::AppHandle) -> Result<(), String> {
    let dir = ai::sam2::model_dir(&data_dir(&app)?);
    let count = ai::sam2::DOWNLOADS.len() as u64;
    for (index, (name, sha256)) in ai::sam2::DOWNLOADS.iter().enumerate() {
        let url = format!("{}/{name}", ai::sam2::DOWNLOAD_BASE);
        let dest = dir.join(name);
        let last_percent = std::sync::atomic::AtomicU64::new(u64::MAX);
        let file = net::download::File { id: "sam2", url: &url, sha256, size: 0, dest: &dest };
        net::download::download(file, |done, total| {
            // The files one after another, as one bar: each is a quarter of it.
            let percent = (index as u64 * 100 + done * 100 / total.max(1)) / count;
            if last_percent.swap(percent, std::sync::atomic::Ordering::Relaxed) != percent {
                let _ = app.emit("download-progress", DownloadProgress { id: "sam2".into(), done: percent, total: 100 });
            }
        })
        .await?;
    }
    ai::sam2::check_model(&dir)
}

/// Cuts the character out of a picture (her splash art, say) with SAM2, for
/// the summon reel's silhouettes. Writes a transparent PNG under
/// generated_images/cutouts and returns its path; the picture is only read.
#[tauri::command]
async fn cut_out_image(app: tauri::AppHandle, path: String) -> Result<String, String> {
    let data = data_dir(&app)?;
    let sam2_dir = ai::sam2::model_dir(&data);
    ai::sam2::check_model(&sam2_dir)?;
    let dir = data.join("generated_images").join("cutouts");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    let source = std::path::PathBuf::from(&path);
    if !source.is_file() {
        return Err(format!("There is no picture at {path}"));
    }
    let stem = source.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "image".into());
    let dest = dir.join(format!("{stem}_{}_silhouette.png", &uuid::Uuid::new_v4().simple().to_string()[..8]));
    let out = dest.clone();
    tokio::task::spawn_blocking(move || ai::cutout::cut_out_character(&source, &out, &sam2_dir))
        .await
        .map_err(|e| format!("The cutout stopped: {e}"))??;
    Ok(dest.to_string_lossy().into_owned())
}

/// A real photograph for something hard to draw, from Wikimedia Commons, for
/// a story's props: saved under generated_images/story/photos, with its credit.
/// Only with the web allowed in Settings > Network.
#[tauri::command]
async fn find_photo(app: tauri::AppHandle, query: String) -> Result<Option<net::commons::Photo>, String> {
    let dir = data_dir(&app)?.join("generated_images").join("story").join("photos");
    net::commons::find_photo(&query, &dir).await
}

/// ComfyUI's output and input folders: COMFYUI_OUTPUT_DIR (and the input beside
/// it) if set, else those of the ComfyUI the app runs.
fn comfy_dirs() -> (std::path::PathBuf, std::path::PathBuf) {
    match std::env::var("COMFYUI_OUTPUT_DIR").ok().filter(|v| !v.is_empty()) {
        Some(output) => {
            let output = std::path::PathBuf::from(output);
            let input = output.parent().map(|p| p.join("input")).unwrap_or_else(|| output.join("..").join("input"));
            (output, input)
        }
        None => {
            let root = ai::comfyui::default_comfyui_root();
            (root.join("output"), root.join("input"))
        }
    }
}

/// The app's pictures and videos on disk, and its files in ComfyUI's folders (Settings > Storage).
#[tauri::command]
async fn scan_media(app: tauri::AppHandle) -> Result<storage::MediaScan, String> {
    let images_dir = data_dir(&app)?.join("generated_images");
    run_blocking_value(move || {
        let (output, input) = comfy_dirs();
        storage::MediaScan {
            images: storage::files_under(&images_dir),
            comfy: storage::comfy_files(&output, &input),
            comfy_dir: output.is_dir().then(|| output.to_string_lossy().into_owned()),
        }
    })
    .await
}

/// Deletes media the player chose to remove. Only inside generated_images and
/// ComfyUI's output/kotoba_app, and the app's own uploads in ComfyUI's input;
/// any other path is skipped.
#[tauri::command]
async fn delete_media(app: tauri::AppHandle, paths: Vec<String>) -> Result<storage::Freed, String> {
    let images_dir = data_dir(&app)?.join("generated_images");
    run_blocking_value(move || {
        let (output, input) = comfy_dirs();
        storage::delete(&paths, &[images_dir, output.join("kotoba_app")], Some(&input))
    })
    .await
}

/// Of these paths, the ones with no file: pictures deleted by hand, say,
/// which the app then offers to make again (src/lib/artCheck.ts).
#[tauri::command]
async fn missing_files(paths: Vec<String>) -> Result<Vec<String>, String> {
    run_blocking_value(move || paths.into_iter().filter(|path| !std::path::Path::new(path).is_file()).collect()).await
}

#[tauri::command]
fn cancel_download(id: String) {
    net::download::cancel(&id);
}

/// Installs ComfyUI, its nodes and models into the data folder, reporting
/// each line as a `comfyui-install` event. `gpu`: nvidia, amd, m-series or cpu.
#[tauri::command]
async fn install_comfyui(app: tauri::AppHandle, gpu: String) -> Result<(), String> {
    let data_dir = data_dir(&app)?;
    let scripts = ai::comfyui::comfyui_base_dir();
    engines::install::install_comfyui(&data_dir, &scripts, &gpu, |line| {
        let _ = app.emit("comfyui-install", line);
    })
    .await
}

#[tauri::command]
fn cancel_comfyui_install() {
    engines::install::cancel();
}

/// Installs the Python packages that ComfyUI, as the app starts it, needs and
/// its venv lacks (ComfyUI updated without them), into that venv only. The
/// player asked for it (src/lib/recover.ts).
#[tauri::command]
async fn repair_comfyui(app: tauri::AppHandle) -> Result<(), String> {
    let spec = engines::specs::spec(engines::Engine::Comfy, &data_dir(&app)?)?;
    // What the nodes still lack is said by ComfyUI when they fail to load; ComfyUI itself starts.
    run_blocking(move || engines::repair_comfyui(&spec).map(drop)).await
}

/// Asks ComfyUI to give back its graphics memory, if it isn't drawing.
/// Returns whether it was asked.
#[tauri::command]
async fn free_comfyui_memory() -> bool {
    ai::comfyui::unload_models_if_idle().await
}

/// Keeps a sprite given as bytes (the shipped WebP ones) as a PNG file, for
/// expression frames to be drawn from. Returns its path.
#[tauri::command]
async fn store_sprite(app: tauri::AppHandle, bytes: Vec<u8>) -> Result<String, String> {
    let dir = data_dir(&app)?.join("generated_images").join("sprites");
    run_blocking_value(move || ai::expressions::store_sprite(&bytes, &dir).map(|path| path.to_string_lossy().into_owned())).await?
}

/// Keeps a picture the player chose as their profile picture: cropped to a
/// square, as a PNG where the webview may read it. Returns its path.
#[tauri::command]
async fn store_profile_picture(app: tauri::AppHandle, bytes: Vec<u8>) -> Result<String, String> {
    let dir = data_dir(&app)?.join("generated_images").join("profile");
    run_blocking_value(move || profile::store_picture(&bytes, &dir).map(|path| path.to_string_lossy().into_owned())).await?
}

/// Deletes a picture stored by `store_profile_picture`, once it is not used.
#[tauri::command]
fn remove_profile_picture(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let dir = data_dir(&app)?.join("generated_images").join("profile");
    profile::remove_picture(std::path::Path::new(&path), &dir);
    Ok(())
}

/// Where the face is in a sprite, or null if none is found.
#[tauri::command]
async fn find_face(app: tauri::AppHandle, sprite_path: String) -> Result<Option<ai::expressions::FaceBox>, String> {
    let work = data_dir(&app)?.join("generated_images").join("work");
    ai::expressions::find_face(std::path::Path::new(&sprite_path), &work).await
}

/// How many faces are in a picture (a generated chibi, say), by ComfyUI's face detector.
#[tauri::command]
async fn count_faces(app: tauri::AppHandle, path: String) -> Result<usize, String> {
    let work = data_dir(&app)?.join("generated_images").join("work");
    ai::expressions::count_faces(std::path::Path::new(&path), &work).await
}

/// The sprite with its face (another expression) or mouth (open, for
/// lip-sync) redrawn. Every other pixel, and the transparency, stay.
#[tauri::command]
async fn draw_expression_frame(
    app: tauri::AppHandle,
    sprite_path: String,
    face: ai::expressions::FaceBox,
    region: ai::expressions::Region,
    denoise: f32,
    positive_prompt: String,
    negative_prompt: String,
    lora_name: Option<String>,
    lora_weight: Option<f32>,
) -> Result<String, String> {
    let images = data_dir(&app)?.join("generated_images");
    let frame = ai::expressions::Frame {
        sprite: std::path::Path::new(&sprite_path),
        face,
        region,
        denoise,
        prompt: &positive_prompt,
        negative: &negative_prompt,
        lora: lora_name.as_deref().map(|name| ai::comfyui::LoraInjection { name, weight: lora_weight.unwrap_or(1.0) }),
    };
    let path = ai::expressions::draw_frame(frame, &images.join("work"), &images.join("expressions")).await?;
    Ok(path.to_string_lossy().into_owned())
}

/// Generates one image via ComfyUI using the named workflow config. Returns
/// the local file path of the saved PNG. `kind` selects which config in
/// src-tauri/comfyui/configs/ to use - see src-tauri/comfyui/README.md.
/// Images are saved under the app's own data directory rather than a path
/// supplied by the frontend, so the location is correct and consistent
/// across platforms.
///
/// `width`/`height` (both or neither) override the workflow's default
/// output size - used for wide chat scenes and portrait splash art.
/// `cutout` segments the character with SAM2 and returns a trimmed
/// transparent PNG instead (for character sprites that get layered over a
/// scene). Any background works. It fails before rendering if the SAM2
/// weights aren't installed, and after if no character could be found.
/// `mask_png` is for the inpaint workflow: white where `input_image_path`
/// should be redrawn. `background` work leaves the graphics card to a
/// conversation that is going on.
#[tauri::command]
async fn generate_character_image(
    app_handle: tauri::AppHandle,
    kind: String,
    positive_prompt: String,
    negative_prompt: String,
    reference_image_paths: Vec<String>,
    input_image_path: Option<String>,
    mask_png: Option<Vec<u8>>,
    lora_name: Option<String>,
    lora_weight: Option<f32>,
    width: Option<u32>,
    height: Option<u32>,
    cutout: Option<bool>,
    reference_strength: Option<f32>,
    background: bool,
) -> Result<String, String> {
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| format!("Couldn't resolve app data directory: {e}"))?;
    let output_dir = app_data_dir.join("generated_images");

    let cutout = cutout.unwrap_or(false);
    let sam2_dir = ai::sam2::model_dir(&app_data_dir);
    if cutout {
        ai::sam2::check_model(&sam2_dir)?;
    }

    let lora = lora_name
        .as_deref()
        .map(|name| ai::comfyui::LoraInjection { name, weight: lora_weight.unwrap_or(1.0) });

    let size = match (width, height) {
        (Some(w), Some(h)) => Some((w, h)),
        (None, None) => None,
        _ => return Err("Pass both width and height, or neither".to_string()),
    };

    let saved = ai::comfyui::generate_image(
        &kind,
        &positive_prompt,
        &negative_prompt,
        &reference_image_paths,
        input_image_path.as_deref(),
        mask_png,
        lora,
        size,
        None,
        reference_strength,
        &output_dir.to_string_lossy(),
        if background { engines::Urgency::Background } else { engines::Urgency::Now },
    )
    .await?;

    if !cutout {
        return Ok(saved);
    }

    let raw = std::path::PathBuf::from(&saved);
    let stem = raw
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "sprite".to_string());
    let cut = raw.with_file_name(format!("{stem}_cutout.png"));
    let (raw_for_task, cut_for_task) = (raw.clone(), cut.clone());
    tokio::task::spawn_blocking(move || ai::cutout::cut_out_character(&raw_for_task, &cut_for_task, &sam2_dir))
        .await
        .map_err(|e| format!("Character cutout task failed: {e}"))??;
    // The raw render (with its background) has no further use.
    let _ = tokio::fs::remove_file(&raw).await;
    Ok(cut.to_string_lossy().to_string())
}

/// Speaks lines and keeps them as one sound file, for a video to follow. Returns its path and
/// its length in seconds. Kept under `generated_images/videos/audio/` (never a path from the frontend).
#[tauri::command]
async fn render_speech_file(app_handle: tauri::AppHandle, lines: Vec<ai::voice::Line>) -> Result<(String, f32), String> {
    let dir = data_dir(&app_handle)?.join("generated_images").join("videos").join("audio");
    ai::voice::render_to_file(&lines, &dir).await
}

/// Makes a short video from pictures of a character (the first it starts from, the second it ends
/// on, more in between if the workflow takes them) and optionally a spoken line it is made to fit, with the video workflow of
/// comfyui/configs/video.json. The file is kept under `generated_images/videos/` (the asset scope),
/// resolved here, never passed in. It takes minutes and holds the graphics card, so call it with
/// `background` true and only when nothing else needs the card.
#[tauri::command]
async fn generate_character_video(
    app_handle: tauri::AppHandle,
    image_paths: Vec<String>,
    audio_path: Option<String>,
    prompt: String,
    negative_prompt: String,
    seconds: f32,
    width: Option<u32>,
    height: Option<u32>,
    background: bool,
) -> Result<String, String> {
    let output_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| format!("Couldn't resolve app data directory: {e}"))?
        .join("generated_images")
        .join("videos");
    let size = match (width, height) {
        (Some(w), Some(h)) => Some((w, h)),
        (None, None) => None,
        _ => return Err("Pass both width and height, or neither".to_string()),
    };
    ai::comfyui::generate_video(
        &image_paths,
        audio_path.as_deref(),
        &prompt,
        &negative_prompt,
        seconds,
        size,
        &output_dir.to_string_lossy(),
        if background { engines::Urgency::Background } else { engines::Urgency::Now },
    )
    .await
}

/// Assembles a kohya-ss-style training dataset (numbered images + matching
/// three-segment `|||` caption files, plus a dataset_config.toml) from a
/// set of already-generated images. `images` is a list of (path, framing)
/// pairs where framing is "close_up" | "upper_body" | "full_body".
/// `use_quality_tags` should be false when training against the Aesthetic
/// checkpoint (this project's training target) and true only if pointed at
/// Anima-Base instead. The dataset directory is resolved internally from
/// character_id (app_data_dir/lora_datasets/{character_id}), same pattern
/// as generate_character_image, so the frontend doesn't need to guess a
/// writable path.
#[tauri::command]
async fn assemble_lora_dataset(
    app_handle: tauri::AppHandle,
    images: Vec<(String, String)>,
    trigger_word: String,
    visual_tags: String,
    use_quality_tags: bool,
    character_id: String,
) -> Result<String, String> {
    let framing_images: Result<Vec<ai::lora_training::TrainingImage>, String> = images
        .iter()
        .map(|(path, framing_str)| {
            let framing = match framing_str.as_str() {
                "close_up" => ai::lora_training::Framing::CloseUp,
                "upper_body" => ai::lora_training::Framing::UpperBody,
                "full_body" => ai::lora_training::Framing::FullBody,
                other => return Err(format!("Unknown framing category '{other}' - expected close_up, upper_body, or full_body")),
            };
            Ok(ai::lora_training::TrainingImage { path: path.as_str(), framing })
        })
        .collect();
    let framing_images = framing_images?;

    let dataset_dir = lora_dataset_dir(&app_handle, &character_id)?;
    ai::lora_training::assemble_dataset(&framing_images, &trigger_word, &visual_tags, use_quality_tags, &dataset_dir).await?;
    Ok(dataset_dir)
}

/// Invokes the user-supplied training script (KOHYA_TRAIN_SCRIPT env var)
/// against a dataset already assembled by assemble_lora_dataset for this
/// character_id, and returns the resulting LoRA's path, or null if it was
/// paused; calling again continues. output_dir defaults to ComfyUI's own models/loras directory when not overridden -
/// intentionally NOT under app_data_dir, since that's a genuinely
/// different location (the ComfyUI installation itself).
#[tauri::command]
async fn train_character_lora(
    app_handle: tauri::AppHandle,
    character_id: String,
    character_name: String,
    trigger_word: String,
    output_dir: Option<String>,
) -> Result<Option<String>, String> {
    let dataset_dir = lora_dataset_dir(&app_handle, &character_id)?;
    let resolved_output_dir = output_dir.unwrap_or_else(loras_dir);
    // The trainer redraws its progress bar constantly; only pass on new steps.
    let last_step = std::sync::atomic::AtomicU32::new(u32::MAX);
    let outcome = ai::lora_training::train_lora(&dataset_dir, &resolved_output_dir, &character_name, &trigger_word, |progress| {
        if last_step.swap(progress.step, std::sync::atomic::Ordering::Relaxed) != progress.step {
            let _ = app_handle.emit("lora-training-progress", progress);
        }
    })
    .await?;
    Ok(match outcome {
        ai::lora_training::TrainingOutcome::Finished(path) => Some(path),
        ai::lora_training::TrainingOutcome::Paused => None,
    })
}

/// Saves the running training and stops it, freeing the GPU.
/// `train_character_lora` then returns null. Does nothing if none is running.
#[tauri::command]
fn pause_lora_training(app_handle: tauri::AppHandle, character_id: String) -> Result<(), String> {
    if !ai::lora_training::is_training() {
        return Ok(());
    }
    ai::lora_training::request_pause(&lora_dataset_dir(&app_handle, &character_id)?)
}

fn loras_dir() -> String {
    std::env::var("COMFYUI_LORAS_DIR").unwrap_or_else(|_| ai::comfyui::default_loras_dir().to_string_lossy().to_string())
}

/// The LoRA file training would produce for this trigger word, if it's
/// already there: restored from a backup, or finished after the app closed.
#[tauri::command]
fn find_trained_lora(trigger_word: String) -> Option<String> {
    let path = std::path::Path::new(&loras_dir()).join(format!("{trigger_word}.safetensors"));
    path.is_file().then(|| path.to_string_lossy().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TrainingGpuStatus {
    free_mb: u64,
    needed_mb: u64,
}

/// Whether the GPU has room to train. Stops idle engines for it first, and asks
/// a ComfyUI that isn't the app's own to unload its models. None means there's nothing to wait for.
#[tauri::command]
async fn training_gpu_status() -> Option<TrainingGpuStatus> {
    if ai::lora_training::is_training() {
        return None; // the memory is in use by the training itself
    }
    let (mut free_mb, needed_mb) = ai::lora_training::gpu_memory().await?;
    if let (true, Some(manager)) = (free_mb < needed_mb, engines::manager()) {
        manager.make_room_for_training().await;
        free_mb = ai::lora_training::gpu_memory().await?.0;
    }
    if free_mb < needed_mb && ai::comfyui::unload_models_if_idle().await {
        free_mb = ai::lora_training::gpu_memory().await?.0;
    }
    Some(TrainingGpuStatus { free_mb, needed_mb })
}

/// Fails fast when the LoRA training script is missing, so the frontend can
/// avoid spending GPU time generating a training set that can never be
/// trained. Returns the resolved script path on success.
#[tauri::command]
async fn lora_training_preflight() -> Result<String, String> {
    let script_path = std::env::var("KOHYA_TRAIN_SCRIPT")
        .unwrap_or_else(|_| ai::comfyui::comfyui_base_dir().join("train_anima_lora.sh").to_string_lossy().to_string());

    if !std::path::Path::new(&script_path).exists() {
        return Err(format!(
            "LoRA training script not found at '{script_path}'. Set KOHYA_TRAIN_SCRIPT or create it - \
             see comfyui/train_anima_lora.sh.example for the expected contract."
        ));
    }

    Ok(script_path)
}

/// Whether a trained LoRA recorded in the database is still on disk. It
/// lives in ComfyUI's folder, so reinstalling ComfyUI removes it.
#[tauri::command]
fn lora_file_exists(path: String) -> bool {
    std::path::Path::new(&path).is_file()
}

fn lora_dataset_dir(app_handle: &tauri::AppHandle, character_id: &str) -> Result<String, String> {
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| format!("Couldn't resolve app data directory: {e}"))?;
    Ok(app_data_dir
        .join("lora_datasets")
        .join(character_id)
        .to_string_lossy()
        .to_string())
}

/// Loads settings from `src-tauri/.env` (development builds only), then from
/// `.env` in the app's config folder - the same folder as kotoba.db, and the
/// only one an installed app reads. Values already set win, so the order is
/// real environment > src-tauri/.env > config folder. Missing files are fine.
fn load_env(config_dir: Option<&std::path::Path>) {
    if cfg!(debug_assertions) {
        let _ = dotenvy::from_path(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(".env"));
    }
    if let Some(dir) = config_dir {
        let path = dir.join(".env");
        if let Err(e) = dotenvy::from_path(&path) {
            if !e.not_found() {
                eprintln!("Ignoring the rest of {}: {e}", path.display());
            }
        }
    }
}

fn main() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "init_schema",
            sql: include_str!("../migrations/001_init_schema.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "gacha_economy",
            sql: include_str!("../migrations/002_gacha_economy.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "relationship_depth",
            sql: include_str!("../migrations/003_relationship_depth.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "vocab_dictionary",
            sql: include_str!("../migrations/004_vocab_dictionary.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "abilities",
            sql: include_str!("../migrations/005_abilities.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "random_characters",
            sql: include_str!("../migrations/006_random_characters.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "character_art",
            sql: include_str!("../migrations/007_character_art.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "procedural_character_art_fields",
            sql: include_str!("../migrations/008_procedural_character_art_fields.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "visual_tags",
            sql: include_str!("../migrations/009_visual_tags.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "lora_pipeline",
            sql: include_str!("../migrations/010_lora_pipeline.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 11,
            description: "character_art_sprites",
            sql: include_str!("../migrations/011_character_art_sprites.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 12,
            description: "app_settings",
            sql: include_str!("../migrations/012_app_settings.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 13,
            description: "character_images",
            sql: include_str!("../migrations/013_character_images.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 14,
            description: "character_studio",
            sql: include_str!("../migrations/014_character_studio.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 15,
            description: "study",
            sql: include_str!("../migrations/015_study.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 16,
            description: "subjects",
            sql: include_str!("../migrations/016_subjects.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 17,
            description: "shop",
            sql: include_str!("../migrations/017_shop.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 18,
            description: "generated_assets",
            sql: include_str!("../migrations/018_generated_assets.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 19,
            description: "learning_observations",
            sql: include_str!("../migrations/019_learning_observations.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 20,
            description: "lectures",
            sql: include_str!("../migrations/020_lectures.sql"),
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:kotoba.db", migrations)
                .build(),
        )
        .setup(|app| {
            load_env(app.path().app_config_dir().ok().as_deref());
            let data_dir = app.path().app_data_dir()?;
            if let Ok(dir) = app.path().resource_dir() {
                ai::comfyui::set_resource_dir(&dir);
                engines::bundled::set_dirs(&dir, &data_dir);
            }
            ai::comfyui::set_app_comfyui(&engines::install::comfyui_root(&data_dir));
            let handle = app.handle().clone();
            engines::init(engines::Manager::new(
                move |engine| engines::specs::spec(engine, &data_dir),
                engines::specs::health_url,
                engines::specs::free_memory_mb,
                ai::lora_training::is_training,
                move |status| {
                    let _ = handle.emit("engine-status", status);
                },
            ));
            Ok(())
        })
        .manage(AppEngine {
            analyzer: NlpAnalyzer::new(),
        })
        .invoke_handler(tauri::generate_handler![
            tokenize_japanese_text,
            look_up_words,
            send_chat_message,
            cancel_chat_message,
            graphics_memory,
            model_modalities,
            generate_character_concept,
            generate_character_look,
            generate_flashcards,
            chat_with_tools,
            model_context_size,
            explain_text,
            set_network_policy,
            prepare_speech,
            speech_audio,
            city_say,
            city_sound_update,
            city_footstep,
            city_effect,
            city_sound_volume,
            city_sound_hush,
            city_sound_stop,
            play_speech,
            stop_speech,
            play_murmur,
            play_sfx,
            speak_lines,
            play_voice_file,
            play_chime,
            start_listening,
            finish_listening,
            cancel_listening,
            setup_info,
            scan_hardware,
            model_catalog,
            find_models,
            download_model,
            download_sam2,
            missing_files,
            find_photo,
            cut_out_image,
            scan_media,
            delete_media,
            cancel_download,
            install_comfyui,
            cancel_comfyui_install,
            repair_comfyui,
            store_sprite,
            store_profile_picture,
            remove_profile_picture,
            free_comfyui_memory,
            find_face,
            count_faces,
            draw_expression_frame,
            configure_engines,
            engine_status,
            warm_up_engine,
            stop_engine,
            web_search,
            play_ambience,
            set_ambience_volume,
            stop_ambience,
            mcp_list_tools,
            mcp_call_tool,
            mcp_disconnect,
            read_web_page,
            youtube_search,
            youtube_transcript,
            generate_character_image,
            generate_character_video,
            render_speech_file,
            assemble_lora_dataset,
            train_character_lora,
            pause_lora_training,
            lora_training_preflight,
            lora_file_exists,
            find_trained_lora,
            training_gpu_status
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|_, event| {
            if let (tauri::RunEvent::Exit, Some(manager)) = (event, engines::manager()) {
                manager.stop_all();
            }
        });
}
