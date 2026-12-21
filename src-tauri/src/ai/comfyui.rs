use crate::engines::{self, Engine, Urgency};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Duration;
use uuid::Uuid;

/// Maps a logical "kind" of generation onto an actual ComfyUI workflow graph
/// and the specific node IDs in that graph that need to be patched per-call.
/// Defaults here match the real Anima workflow exports this project was
/// built against (see comfyui/workflows/) - positive/negative prompt, LoRA
/// injection, and output node IDs turned out to be identical (24, 25, 26,
/// 35) across every exported variant, since they're all derived from the
/// same base template. Only the reference/input image node IDs differ
/// between kinds. If you re-export your own workflows with different node
/// IDs, update the matching config file - nothing here is hardcoded in Rust.
#[derive(Deserialize, Clone)]
pub struct WorkflowConfig {
    /// Filename of the workflow JSON (API format export from ComfyUI),
    /// relative to comfyui/workflows/ next to this config.
    pub workflow_file: String,
    /// Node ID (an ImpactWildcardProcessor) whose wildcard_text/populated_text should hold the positive prompt.
    pub positive_prompt_node_id: Option<String>,
    /// Node ID (an ImpactWildcardProcessor) whose wildcard_text/populated_text should hold the negative prompt.
    pub negative_prompt_node_id: Option<String>,
    /// Node IDs (LoadImage nodes) that should receive IPAdapter reference images, in order.
    /// Empty/absent for workflows with no IPAdapter (t2i_base, i2i).
    #[serde(default)]
    pub ipadapter_image_node_ids: Vec<String>,
    /// Node ID (a LoadImage) that should receive the I2I source image, if this is an I2I workflow.
    pub input_image_node_id: Option<String>,
    /// Node ID (a LoadImageMask reading the red channel) that should receive the area to redraw, if this is an inpaint workflow.
    pub mask_image_node_id: Option<String>,
    /// Node ID (an `easy int`) that feeds the latent image width. Only
    /// needed for workflows that should support a caller-chosen output size
    /// (banners/splash art are not the default 896x1152 portrait).
    pub width_node_id: Option<String>,
    /// Node ID (Input Parameters) whose `denoise` says how much of the image
    /// is redrawn; only for workflows that let the caller choose it.
    pub denoise_node_id: Option<String>,
    /// Node ID (an `easy int`) that feeds the latent image height.
    pub height_node_id: Option<String>,
    /// Node ID (the LoraManager loader) whose `loras` list the app replaces
    /// on every generation - cleared for base generations, or set to the
    /// trained character LoRA when one is requested. The node ignores its
    /// `text` widget at queue time (see patch_lora_list).
    pub lora_tag_node_id: Option<String>,
    /// The output node's field for the file name: `filename` for Image Saver,
    /// `filename_prefix` for ComfyUI's own SaveImage, which takes the folder too.
    #[serde(default)]
    pub output_filename_field: Option<String>,
    /// Node ID (a Save-Image-style node) whose output we should fetch. Only
    /// used to detect job completion via /history - the actual filename
    /// used to *locate* the file comes from output_filename_node_id, since
    /// custom save nodes don't reliably expose the same /history "images"
    /// schema as vanilla SaveImage.
    pub output_node_id: String,
    /// Node ID whose `inputs.filename` we overwrite with a unique value per
    /// call, so the resulting file can be found by name-glob afterward
    /// rather than trusting /history's output schema. Defaults to
    /// output_node_id if not set separately.
    pub output_filename_node_id: Option<String>,
    /// Node ID whose `inputs.path` we overwrite with a fixed subfolder
    /// (kotoba_app) for tidiness, if the save node supports a path input.
    pub output_path_node_id: Option<String>,
}

static BUNDLED_DIR: OnceLock<PathBuf> = OnceLock::new();

/// Called once at startup with Tauri's resource directory, where the
/// installer puts the files listed under `bundle.resources`.
pub fn set_resource_dir(dir: &Path) {
    let _ = BUNDLED_DIR.set(dir.join("comfyui"));
}

/// The folder holding configs/, workflows/ and the training script: the
/// source tree in development (so edits apply without a rebuild), the
/// bundled copy in an installed app.
pub fn comfyui_base_dir() -> PathBuf {
    if cfg!(debug_assertions) {
        return PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("comfyui");
    }
    BUNDLED_DIR.get().cloned().unwrap_or_else(|| PathBuf::from("comfyui"))
}

/// Where the app installs ComfyUI itself (engines::install).
static APP_COMFYUI: OnceLock<PathBuf> = OnceLock::new();

pub fn set_app_comfyui(root: &Path) {
    let _ = APP_COMFYUI.set(root.to_path_buf());
}

/// The app's own ComfyUI once installed, else where the setup script puts one.
pub fn default_comfyui_root() -> PathBuf {
    if let Some(root) = APP_COMFYUI.get().filter(|root| root.join("main.py").exists()) {
        return root.clone();
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join("comfy").join("ComfyUI");
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        return PathBuf::from(profile).join("comfy").join("ComfyUI");
    }
    PathBuf::from("ComfyUI")
}

pub fn default_loras_dir() -> PathBuf {
    default_comfyui_root().join("models").join("loras")
}

fn configs_dir() -> PathBuf {
    comfyui_base_dir().join("configs")
}

fn workflows_dir() -> PathBuf {
    comfyui_base_dir().join("workflows")
}

fn load_config(kind: &str) -> Result<WorkflowConfig, String> {
    let path = configs_dir().join(format!("{kind}.json"));
    let text = std::fs::read_to_string(&path).map_err(|e| {
        format!(
            "Couldn't read ComfyUI config at {}: {e}. See src-tauri/comfyui/README.md.",
            path.display()
        )
    })?;
    serde_json::from_str(&text).map_err(|e| format!("Invalid JSON in {}: {e}", path.display()))
}

fn load_workflow(config: &WorkflowConfig) -> Result<Value, String> {
    let path = workflows_dir().join(&config.workflow_file);
    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("Couldn't read workflow file at {}: {e}", path.display()))?;
    serde_json::from_str(&text).map_err(|e| format!("Invalid JSON in {}: {e}", path.display()))
}

pub fn base_url() -> String {
    std::env::var("COMFYUI_BASE_URL").unwrap_or_else(|_| "http://127.0.0.1:8188".to_string())
}

/// Frees ComfyUI's GPU memory (it reloads models on its next job). Does
/// nothing while it's working or unreachable. Returns whether it was asked.
pub async fn unload_models_if_idle() -> bool {
    let client = reqwest::Client::new();
    let timeout = Duration::from_secs(5);
    let queue: Value = match client.get(format!("{}/queue", base_url())).timeout(timeout).send().await {
        Ok(res) => res.json().await.unwrap_or(Value::Null),
        Err(_) => return false,
    };
    let empty = |key: &str| queue[key].as_array().is_some_and(|jobs| jobs.is_empty());
    if !empty("queue_running") || !empty("queue_pending") {
        return false;
    }
    let asked = client
        .post(format!("{}/free", base_url()))
        .json(&json!({ "unload_models": true, "free_memory": true }))
        .timeout(timeout)
        .send()
        .await
        .is_ok();
    // It acts on the request from its worker loop, a moment later.
    tokio::time::sleep(Duration::from_secs(3)).await;
    asked
}

/// Uploads a local image file to ComfyUI's input directory so a LoadImage
/// node in the workflow can reference it by filename. Returns the filename
/// ComfyUI assigned (usually the same name, but it may rename on collision).
async fn upload_image(client: &reqwest::Client, local_path: &str) -> Result<String, String> {
    let bytes = tokio::fs::read(local_path)
        .await
        .map_err(|e| format!("Couldn't read image at {local_path}: {e}"))?;
    let filename = PathBuf::from(local_path)
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| format!("{}.png", Uuid::new_v4()));
    upload_image_bytes(client, bytes, filename).await
}

async fn upload_image_bytes(client: &reqwest::Client, bytes: Vec<u8>, filename: String) -> Result<String, String> {
    let part = reqwest::multipart::Part::bytes(bytes)
        .file_name(filename)
        .mime_str("image/png")
        .map_err(|e| e.to_string())?;
    let form = reqwest::multipart::Form::new().part("image", part);

    let url = format!("{}/upload/image", base_url());
    let res = client
        .post(&url)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("Couldn't reach ComfyUI at {url}: {e}. Is it running?"))?;

    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        return Err(format!("ComfyUI image upload failed ({status}): {text}"));
    }

    #[derive(Deserialize)]
    struct UploadResponse {
        name: String,
    }
    let parsed: UploadResponse = res
        .json()
        .await
        .map_err(|e| format!("Failed to parse ComfyUI upload response: {e}"))?;
    Ok(parsed.name)
}

/// Patches an ImpactWildcardProcessor node's text. Both wildcard_text and
/// populated_text are set (not just one) since it's ambiguous from the
/// exported JSON alone which one ComfyUI actually reads at queue time in
/// "populate" mode without a live instance to test against - setting both
/// is the safe choice.
fn patch_wildcard_node(workflow: &mut Value, node_id: &str, text: &str) {
    if let Some(inputs) = workflow.get_mut(node_id).and_then(|n| n.get_mut("inputs")) {
        inputs["wildcard_text"] = Value::String(text.to_string());
        inputs["populated_text"] = Value::String(text.to_string());
    }
}

fn patch_image_node(workflow: &mut Value, node_id: &str, filename: &str) {
    if let Some(inputs) = workflow.get_mut(node_id).and_then(|n| n.get_mut("inputs")) {
        inputs["image"] = Value::String(filename.to_string());
    }
}

fn patch_int_node(workflow: &mut Value, node_id: &str, value: u32) {
    if let Some(inputs) = workflow.get_mut(node_id).and_then(|n| n.get_mut("inputs")) {
        inputs["value"] = Value::from(value);
    }
}

fn patch_image_node_field(workflow: &mut Value, node_id: &str, field: &str, value: &str) {
    if let Some(inputs) = workflow.get_mut(node_id).and_then(|n| n.get_mut("inputs")) {
        inputs[field] = Value::String(value.to_string());
    }
}

/// Replaces the LoraManager node's `loras` widget list - the only input the
/// node actually honors at queue time. Its `load_loras` does `del text` and
/// loads just the `active: true` list entries, so patching the `text`
/// widget (as this function used to) was a silent no-op. The list is
/// replaced wholesale on every call: the app owns the LoRA set for its own
/// generations. Workflow exports carry whatever style stack the exporter
/// had active (ours shipped with one, and a baked-in stack would fight the
/// character LoRA and leak into base generations), so clearing it keeps
/// base runs pure Anima-Aesthetic and LoRA runs exactly
/// "base + character LoRA". The `text` widget is kept in sync so the UI
/// view matches what actually gets loaded.
fn patch_lora_list(workflow: &mut Value, node_id: &str, lora: Option<(&str, f32)>) {
    let Some(inputs) = workflow.get_mut(node_id).and_then(|n| n.get_mut("inputs")) else {
        return;
    };
    match lora {
        Some((name, weight)) => {
            inputs["loras"] = json!({
                "__value__": [{
                    "name": name,
                    "strength": format!("{weight:.2}"),
                    "clipStrength": format!("{weight:.2}"),
                    "active": true,
                    "expanded": false,
                    "selected": false,
                    "locked": false
                }]
            });
            inputs["text"] = Value::String(format!("<lora:{name}:{weight:.2}>"));
        }
        None => {
            inputs["loras"] = json!({ "__value__": [] });
            inputs["text"] = Value::String(String::new());
        }
    }
}

/// Removes the LoadImage nodes `unused` and everything that depends on them,
/// except the node that joins the references (KotobaCombineReferences): its
/// inputs are optional, so only the link is dropped.
fn remove_unused_references(workflow: &mut Value, unused: &[String]) {
    let Some(nodes) = workflow.as_object_mut() else { return };
    let mut removed: Vec<String> = unused.to_vec();
    let mut next = 0;
    while next < removed.len() {
        let source = removed[next].clone();
        nodes.shift_remove(&source);
        for (id, node) in nodes.iter_mut() {
            let joins = node["class_type"] == "KotobaCombineReferences";
            let Some(inputs) = node["inputs"].as_object_mut() else { continue };
            let links_to_source = |value: &Value| value.get(0).and_then(Value::as_str) == Some(source.as_str());
            if joins {
                inputs.retain(|_, value| !links_to_source(value));
            } else if inputs.values().any(links_to_source) && !removed.contains(id) {
                removed.push(id.clone());
            }
        }
        next += 1;
    }
}

/// ComfyUI's seed widgets cap at 2^50 (1125899906842624); a seed above that
/// fails prompt validation ("bigger than max ... : seed"). Mask generated
/// seeds down to [0, 2^50) so they always pass.
fn random_seed_value() -> Value {
    const SEED_MASK: u64 = 0x3_FFFF_FFFF_FFFF; // 2^50 - 1
    Value::from(Uuid::new_v4().as_u128() as u64 & SEED_MASK)
}

fn is_negative_seed(value: &Value) -> bool {
    matches!(value.as_i64(), Some(n) if n < 0)
}

/// ComfyUI's Impact Pack wildcard hook reads the *raw* seed value from the
/// linked seed node before execution. A `Seed (rgthree)` node set to `-1`
/// (its "randomize" sentinel) therefore crashes the wildcard processor with
/// `ValueError: expected non-negative integer`. Replace negative sentinels
/// with a real non-negative seed so wildcard population and sampling both
/// get a valid value.
fn sanitize_seed_nodes(workflow: &mut Value) {
    let Some(object) = workflow.as_object_mut() else {
        return;
    };

    for (_, node) in object.iter_mut() {
        let class_type = node
            .get("class_type")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let Some(inputs) = node.get_mut("inputs").and_then(Value::as_object_mut) else {
            continue;
        };

        match class_type.as_str() {
            "Seed (rgthree)" => {
                if let Some(seed) = inputs.get_mut("seed") {
                    if is_negative_seed(seed) {
                        *seed = random_seed_value();
                    }
                }
            }
            "ImpactInt" => {
                if let Some(value) = inputs.get_mut("value") {
                    if is_negative_seed(value) {
                        *value = random_seed_value();
                    }
                }
            }
            "ImpactWildcardProcessor" | "ImpactWildcardEncode" => {
                if let Some(seed) = inputs.get_mut("seed") {
                    if is_negative_seed(seed) {
                        *seed = random_seed_value();
                    }
                }
            }
            _ => {}
        }
    }
}

/// Looks for an execution error in a /history entry's status messages.
/// ComfyUI's history schema nests this as
/// `status.messages: [["execution_error", {node_type, exception_message, ...}], ...]`
/// - written defensively (lots of `.get()`/`.and_then()`) since we're not
/// able to verify this against a live instance here; if the shape doesn't
/// match, this just returns None and the caller falls back to its
/// previous "no output file found" message rather than panicking.
fn find_execution_error(history_entry: &Value) -> Option<String> {
    let messages = history_entry.get("status")?.get("messages")?.as_array()?;

    for message in messages {
        let pair = message.as_array()?;
        let message_type = pair.first()?.as_str()?;
        if message_type != "execution_error" {
            continue;
        }
        let details = pair.get(1)?;
        let node_type = details.get("node_type").and_then(|v| v.as_str()).unwrap_or("unknown node");
        let exception_message = details
            .get("exception_message")
            .and_then(|v| v.as_str())
            .unwrap_or("no details provided");
        return Some(format!("{node_type}: {exception_message}"));
    }
    None
}

#[derive(Serialize)]
struct PromptRequest<'a> {
    prompt: &'a Value,
    client_id: String,
    extra_data: ExtraData,
}

#[derive(Serialize)]
struct ExtraData {
    extra_pnginfo: ExtraPngInfo,
}

#[derive(Serialize)]
struct ExtraPngInfo {
    // ComfyUI's own web UI always attaches the full graph here for
    // metadata embedding, and some nodes read it directly - e.g. KJNodes'
    // widget-value lookup crashes on `None` if this is absent entirely,
    // and separately, comfyui-easy-use's log_input node and rgthree's Seed
    // node both do `workflow["nodes"]` expecting a UI-format node LIST.
    // The API-format workflow we actually have is a flat {node_id: {...}}
    // map with no "nodes" key at all, so passing it directly crashed with
    // KeyError: 'nodes'. This is a synthesized minimal UI-format-shaped
    // stand-in (see synthesize_ui_workflow) - not a byte-for-byte
    // reconstruction of the real visual graph (no widget-value ordering,
    // positions, or links), just enough structure for "find a node by id"
    // lookups like these to succeed instead of crashing.
    workflow: Value,
}

/// Converts the API-format workflow ({node_id: {class_type, inputs, ...}})
/// into a minimal UI-format-shaped stand-in ({"nodes": [{"id", "type", ...}], "links": []})
/// so code that expects the real frontend's graph shape (nodes as a list,
/// findable by id) doesn't hard-crash. Deliberately minimal - we don't have
/// the real widget-value ordering or link graph, only what the API export
/// preserves.
fn synthesize_ui_workflow(api_workflow: &Value) -> Value {
    let mut nodes = Vec::new();
    if let Some(obj) = api_workflow.as_object() {
        for (node_id, node_data) in obj {
            let id: i64 = node_id.parse().unwrap_or(0);
            let node_type = node_data
                .get("class_type")
                .and_then(|v| v.as_str())
                .unwrap_or("Unknown");

            // Impact Pack's onprompt hook writes `widgets_values[1]` and
            // `widgets_values[2]` for wildcard nodes, so those need at
            // least three writable slots. Other nodes only need the key to
            // exist.
            let mut widgets_values: Vec<Value> = vec![Value::Null; 8];
            if node_type == "ImpactWildcardProcessor" || node_type == "ImpactWildcardEncode" {
                if let Some(inputs) = node_data.get("inputs") {
                    widgets_values[0] = inputs.get("wildcard_text").cloned().unwrap_or(Value::Null);
                    widgets_values[1] = inputs.get("populated_text").cloned().unwrap_or(Value::Null);
                    widgets_values[2] = inputs.get("mode").cloned().unwrap_or_else(|| Value::String("populate".to_string()));
                    if let Some(seed) = inputs.get("seed") {
                        widgets_values[3] = seed.clone();
                    }
                }
            }

            // `inputs` must be present (Impact Pack's ImpactSwitch reads
            // `node['inputs']` directly), but an empty list is enough for
            // label lookups - the hidden input is only used to find a
            // human-readable slot label, not for execution.
            nodes.push(serde_json::json!({
                "id": id,
                "type": node_type,
                "title": node_type,
                "properties": {},
                "widgets_values": widgets_values,
                "inputs": [],
                "outputs": [],
            }));
        }
    }
    let node_count = nodes.len();
    serde_json::json!({
        "nodes": nodes,
        "links": [],
        "last_node_id": node_count,
        "last_link_id": 0,
    })
}

#[derive(Deserialize)]
struct PromptResponse {
    prompt_id: String,
}

/// Optional per-call LoRA injection - used once a character has a trained
/// LoRA, to lock in her identity without needing IPAdapter reference images
/// anymore (e.g. for consistent-background generation: LoRA carries "who",
/// IPAdapter on a background reference image carries "where").
pub struct LoraInjection<'a> {
    pub name: &'a str,
    pub weight: f32,
}

/// How strongly the reference images decide the picture: the pose and props too, not only who she is.
/// Lower lets the prompt change the pose. Applies to every IP-Adapter node.
fn set_reference_strength(workflow: &mut Value, strength: f32) {
    let Some(nodes) = workflow.as_object_mut() else { return };
    for node in nodes.values_mut() {
        if node["class_type"] == "AnimaIPAdapterApply" {
            node["inputs"]["strength"] = json!((strength.clamp(0.0, 1.5) * 100.0).round() / 100.0);
        }
    }
}

/// Generates one image using the named workflow config (see comfyui/configs/
/// and comfyui/README.md for what exists). Returns the local file path of
/// the saved PNG.
///
/// `reference_image_paths` are IPAdapter identity/background references, in
/// the same order as the config's `ipadapter_image_node_ids`; extras beyond
/// the configured node count are ignored, and unfilled slots are removed from
/// the workflow. A workflow with references needs at least one.
/// `input_image_path` is the I2I source image. `mask_png` (same size, white =
/// redraw) is required by inpaint workflows and refused by others. `lora` is optional and only
/// meaningful once a character has a trained LoRA. `size` is an optional
/// (width, height) override and requires the config to declare
/// `width_node_id`/`height_node_id`; without it the workflow's own default
/// size is used.
pub async fn generate_image(
    kind: &str,
    positive_prompt: &str,
    negative_prompt: &str,
    reference_image_paths: &[String],
    input_image_path: Option<&str>,
    mask_png: Option<Vec<u8>>,
    lora: Option<LoraInjection<'_>>,
    size: Option<(u32, u32)>,
    denoise: Option<f32>,
    reference_strength: Option<f32>,
    output_dir: &str,
    urgency: Urgency,
) -> Result<String, String> {
    let _lease = engines::acquire(Engine::Comfy, urgency).await?;
    let config = load_config(kind)?;
    let mut workflow = load_workflow(&config)?;
    let client = reqwest::Client::new();

    if let Some(node_id) = &config.positive_prompt_node_id {
        patch_wildcard_node(&mut workflow, node_id, positive_prompt);
    }
    if let Some(node_id) = &config.negative_prompt_node_id {
        patch_wildcard_node(&mut workflow, node_id, negative_prompt);
    }
    let reference_slots = &config.ipadapter_image_node_ids;
    if !reference_slots.is_empty() && reference_image_paths.is_empty() {
        return Err(format!("The {kind} workflow needs at least one reference image"));
    }
    remove_unused_references(&mut workflow, reference_slots.get(reference_image_paths.len()..).unwrap_or_default());
    for (node_id, path) in reference_slots.iter().zip(reference_image_paths) {
        let filename = upload_image(&client, path).await?;
        patch_image_node(&mut workflow, node_id, &filename);
    }
    if let (Some(node_id), Some(path)) = (&config.input_image_node_id, input_image_path) {
        let filename = upload_image(&client, path).await?;
        patch_image_node(&mut workflow, node_id, &filename);
    }
    match (&config.mask_image_node_id, mask_png) {
        (Some(node_id), Some(mask)) => {
            let filename = upload_image_bytes(&client, mask, format!("kotoba_mask_{}.png", Uuid::new_v4())).await?;
            patch_image_node(&mut workflow, node_id, &filename);
        }
        (None, None) => {}
        (Some(_), None) => return Err(format!("The {kind} workflow needs a mask")),
        (None, Some(_)) => return Err(format!("comfyui/configs/{kind}.json doesn't declare mask_image_node_id")),
    }
    if let Some(node_id) = &config.lora_tag_node_id {
        patch_lora_list(&mut workflow, node_id, lora.map(|l| (l.name, l.weight)));
    }

    if let Some((width, height)) = size {
        match (&config.width_node_id, &config.height_node_id) {
            (Some(width_id), Some(height_id)) => {
                patch_int_node(&mut workflow, width_id, width);
                patch_int_node(&mut workflow, height_id, height);
            }
            _ => {
                return Err(format!(
                    "A custom {width}x{height} size was requested, but comfyui/configs/{kind}.json \
                     doesn't declare width_node_id/height_node_id"
                ));
            }
        }
    }

    if let Some(denoise) = denoise {
        let node_id = config.denoise_node_id.as_ref().ok_or_else(|| format!("comfyui/configs/{kind}.json doesn't declare denoise_node_id"))?;
        if let Some(inputs) = workflow.get_mut(node_id).and_then(|n| n.get_mut("inputs")) {
            inputs["denoise"] = json!((denoise.clamp(0.0, 1.0) * 100.0).round() / 100.0);
        }
    }

    if let Some(strength) = reference_strength {
        set_reference_strength(&mut workflow, strength);
    }

    sanitize_seed_nodes(&mut workflow);

    // Give the output a unique, findable name rather than trusting the
    // custom Image Saver node's default %time_%basemodelname_%seed
    // pattern or its /history output schema (unverified for this node).
    let unique_marker = format!("kotoba_{}", Uuid::new_v4());
    let filename_node_id = config
        .output_filename_node_id
        .clone()
        .unwrap_or_else(|| config.output_node_id.clone());
    match config.output_filename_field.as_deref() {
        Some("filename_prefix") => patch_image_node_field(&mut workflow, &filename_node_id, "filename_prefix", &format!("kotoba_app/{unique_marker}")),
        Some(field) => patch_image_node_field(&mut workflow, &filename_node_id, field, &unique_marker),
        None => patch_image_node_field(&mut workflow, &filename_node_id, "filename", &unique_marker),
    }
    if let Some(path_node_id) = &config.output_path_node_id {
        patch_image_node_field(&mut workflow, path_node_id, "path", "kotoba_app");
    }

    let client_id = Uuid::new_v4().to_string();
    let body = PromptRequest {
        prompt: &workflow,
        client_id,
        extra_data: ExtraData {
            extra_pnginfo: ExtraPngInfo { workflow: synthesize_ui_workflow(&workflow) },
        },
    };

    let submit_url = format!("{}/prompt", base_url());
    let res = client
        .post(&submit_url)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Couldn't reach ComfyUI at {submit_url}: {e}. Is it running?"))?;

    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        let hint = if text.contains("KotobaCombineReferences") {
            " - to install this node, run `python setup_comfyui.py` from src-tauri/comfyui and restart ComfyUI"
        } else {
            ""
        };
        return Err(format!("ComfyUI rejected the workflow ({status}): {text}{hint}"));
    }

    let PromptResponse { prompt_id } = res
        .json()
        .await
        .map_err(|e| format!("Failed to parse ComfyUI /prompt response: {e}"))?;

    // Poll /history to detect completion AND check whether the job
    // actually succeeded - a history entry existing means ComfyUI
    // finished the job, but that includes finishing with an error. Not
    // checking for that used to produce a misleading "no output file
    // found" message when the real problem was a node crashing mid-run;
    // now we surface the actual ComfyUI exception instead.
    let history_url = format!("{}/history/{}", base_url(), prompt_id);
    let max_attempts = 150; // 5 minutes at 2s intervals
    let mut completed = false;
    for _ in 0..max_attempts {
        tokio::time::sleep(Duration::from_secs(2)).await;
        let res = client.get(&history_url).send().await.map_err(|e| format!("Couldn't poll ComfyUI history: {e}"))?;
        if !res.status().is_success() {
            continue;
        }
        let history: Value = res.json().await.map_err(|e| format!("Failed to parse ComfyUI history response: {e}"))?;
        let Some(entry) = history.get(&prompt_id) else { continue };

        if let Some(error_message) = find_execution_error(entry) {
            return Err(format!("ComfyUI execution failed: {error_message}"));
        }

        completed = true;
        break;
    }
    if !completed {
        return Err(format!("Timed out waiting for ComfyUI to finish generating (prompt_id {prompt_id})"));
    }

    // Locate the file by our unique marker rather than trusting a
    // specific /history output schema. ComfyUI's real output directory
    // must be reachable on the local filesystem (COMFYUI_OUTPUT_DIR),
    // since we're reading the file directly rather than via /view -
    // avoids needing to guess this custom node's exact filename/counter
    // suffix convention.
    let comfyui_output_dir = std::env::var("COMFYUI_OUTPUT_DIR")
        .unwrap_or_else(|_| default_comfyui_root().join("output").to_string_lossy().to_string());
    let search_dir = PathBuf::from(&comfyui_output_dir).join("kotoba_app");
    let search_dir = if search_dir.exists() { search_dir } else { PathBuf::from(&comfyui_output_dir) };

    let mut found: Option<PathBuf> = None;
    // Give the filesystem a moment in case /history reports completion
    // fractionally before the file write is flushed to disk.
    for _ in 0..10 {
        if let Ok(mut entries) = tokio::fs::read_dir(&search_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.contains(&unique_marker) {
                    found = Some(entry.path());
                    break;
                }
            }
        }
        if found.is_some() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }

    let source_path = found.ok_or_else(|| {
        format!(
            "ComfyUI finished but no output file containing '{unique_marker}' was found in {}. \
             Check COMFYUI_OUTPUT_DIR is set correctly (currently '{comfyui_output_dir}').",
            search_dir.display()
        )
    })?;

    tokio::fs::create_dir_all(output_dir).await.map_err(|e| format!("Couldn't create output directory {output_dir}: {e}"))?;
    let extension = source_path.extension().and_then(|e| e.to_str()).unwrap_or("png");
    let saved_path = PathBuf::from(output_dir).join(format!("{}.{extension}", Uuid::new_v4()));
    tokio::fs::copy(&source_path, &saved_path).await.map_err(|e| format!("Couldn't copy generated image: {e}"))?;

    Ok(saved_path.to_string_lossy().to_string())
}

/// One input of one node: where a value of a video job goes.
#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct NodeField {
    pub node: String,
    pub field: String,
}

/// Which nodes of a video workflow (API format, in comfyui/workflows/) take what.
/// Video models and their nodes change often, so the app ships no workflow of its own:
/// export yours from ComfyUI with "Export (API)" and name its nodes here
/// (comfyui/configs/video.json; see comfyui/README.md and docs/art-and-lora.md).
#[derive(Deserialize, Clone, Debug)]
pub struct VideoConfig {
    pub workflow_file: String,
    pub prompt: NodeField,
    pub negative_prompt: Option<NodeField>,
    /// A LoadImage node: the still the video starts from.
    pub image_node_id: String,
    pub width: Option<NodeField>,
    pub height: Option<NodeField>,
    /// The length in frames.
    pub frames: Option<NodeField>,
    pub fps: Option<NodeField>,
    /// A noise seed, set to a random one each time.
    pub seed: Option<NodeField>,
    /// A LoadAudio node, for a video that is made to fit a spoken line (lips and timing follow it).
    pub audio_node_id: Option<String>,
    /// A LoadImage node for the last frame, when the video should end on a picture.
    pub end_image_node_id: Option<String>,
    /// LoadImage nodes for pictures in between, in order.
    #[serde(default)]
    pub keyframe_node_ids: Vec<String>,
    #[serde(default = "default_fps")]
    pub default_fps: u32,
    /// LTX wants 8n+1 frames, Wan 4n+1: the frame count is rounded to a multiple of this, plus one. 0: as it is.
    #[serde(default)]
    pub frames_step: u32,
    /// The save node, whose `filename_prefix` gets a unique name. A SaveVideo.
    pub output_node_id: String,
}

fn default_fps() -> u32 {
    24
}

/// How many frames make `seconds` of video: rounded to what the model accepts (`step` frames, plus one).
pub fn frame_count(seconds: f32, fps: u32, step: u32) -> u32 {
    let wanted = (seconds.max(0.5) * fps as f32).round() as u32;
    if step == 0 {
        return wanted.max(1);
    }
    ((wanted as f32 / step as f32).round() as u32).max(1) * step + 1
}

fn set_field(workflow: &mut Value, at: &NodeField, value: Value) -> Result<(), String> {
    let inputs = workflow
        .get_mut(&at.node)
        .and_then(|n| n.get_mut("inputs"))
        .ok_or_else(|| format!("The video workflow has no node {}", at.node))?;
    inputs[&at.field] = value;
    Ok(())
}

/// Puts a job into the workflow. Everything the config doesn't name is left as exported.
pub fn patch_video_workflow(
    workflow: &mut Value,
    config: &VideoConfig,
    images: &[String],
    audio: Option<&str>,
    prompt: &str,
    negative_prompt: &str,
    seconds: f32,
    size: Option<(u32, u32)>,
    prefix: &str,
) -> Result<(), String> {
    set_field(workflow, &config.prompt, Value::String(prompt.to_string()))?;
    if let Some(at) = &config.negative_prompt {
        set_field(workflow, at, Value::String(negative_prompt.to_string()))?;
    }
    let first = images.first().ok_or("A video needs a picture to start from")?;
    set_field(workflow, &NodeField { node: config.image_node_id.clone(), field: "image".into() }, Value::String(first.clone()))?;
    // The picture it ends on, then the ones in between.
    let mut later = images[1..].iter();
    if let Some(last) = images.get(1) {
        let node = config.end_image_node_id.clone().ok_or("A last picture was given, but comfyui/configs/video.json has no end_image_node_id")?;
        set_field(workflow, &NodeField { node, field: "image".into() }, Value::String(last.clone()))?;
        later.next();
    }
    for (node, picture) in config.keyframe_node_ids.iter().zip(later.by_ref()) {
        set_field(workflow, &NodeField { node: node.clone(), field: "image".into() }, Value::String(picture.clone()))?;
    }
    if later.next().is_some() {
        return Err("There are more pictures than keyframe_node_ids in comfyui/configs/video.json".to_string());
    }
    if let Some(file) = audio {
        let node = config.audio_node_id.clone().ok_or("A voice line was given, but comfyui/configs/video.json has no audio_node_id: use a workflow that takes sound, or turn the voice off")?;
        set_field(workflow, &NodeField { node, field: "audio".into() }, Value::String(file.to_string()))?;
    }
    if let Some((width, height)) = size {
        let (Some(w), Some(h)) = (&config.width, &config.height) else {
            return Err("A size was asked for, but comfyui/configs/video.json has no width and height".to_string());
        };
        set_field(workflow, w, Value::from(width))?;
        set_field(workflow, h, Value::from(height))?;
    }
    if let Some(at) = &config.frames {
        set_field(workflow, at, Value::from(frame_count(seconds, config.default_fps, config.frames_step)))?;
    }
    if let Some(at) = &config.fps {
        set_field(workflow, at, Value::from(config.default_fps))?;
    }
    if let Some(at) = &config.seed {
        set_field(workflow, at, random_seed_value())?;
    }
    set_field(workflow, &NodeField { node: config.output_node_id.clone(), field: "filename_prefix".into() }, Value::String(prefix.to_string()))?;
    sanitize_seed_nodes(workflow);
    Ok(())
}

fn load_video_config() -> Result<VideoConfig, String> {
    let path = configs_dir().join("video.json");
    let text = std::fs::read_to_string(&path).map_err(|_| {
        format!("Video isn't set up: there is no {}. Export a video workflow from ComfyUI (API format) and describe it there; see docs/art-and-lora.md.", path.display())
    })?;
    serde_json::from_str(&text).map_err(|e| format!("Invalid JSON in {}: {e}", path.display()))
}

/// A clip, an hour at the most: a video takes minutes on a card that also holds the other models.
const VIDEO_POLLS: u32 = 1800;

/// Makes a video from a still, with the workflow of comfyui/configs/video.json, and copies it into
/// `output_dir`. Returns its path. Holds the graphics card the whole time, so the language model is
/// stopped for it (engines::acquire).
pub async fn generate_video(
    image_paths: &[String],
    audio_path: Option<&str>,
    prompt: &str,
    negative_prompt: &str,
    seconds: f32,
    size: Option<(u32, u32)>,
    output_dir: &str,
    urgency: Urgency,
) -> Result<String, String> {
    let _lease = engines::acquire(Engine::Comfy, urgency).await?;
    let config = load_video_config()?;
    let workflow_path = workflows_dir().join(&config.workflow_file);
    let text = std::fs::read_to_string(&workflow_path).map_err(|e| format!("Couldn't read the video workflow at {}: {e}", workflow_path.display()))?;
    let mut workflow: Value = serde_json::from_str(&text).map_err(|e| format!("Invalid JSON in {}: {e}", workflow_path.display()))?;
    let client = reqwest::Client::new();
    let mut uploaded = Vec::new();
    for path in image_paths {
        uploaded.push(upload_image(&client, path).await?);
    }
    let uploaded_audio = match audio_path {
        Some(path) => Some(upload_image(&client, path).await?),
        None => None,
    };
    let marker = format!("kotoba_{}", Uuid::new_v4());
    patch_video_workflow(&mut workflow, &config, &uploaded, uploaded_audio.as_deref(), prompt, negative_prompt, seconds, size, &format!("kotoba_app/{marker}"))?;

    let body = PromptRequest {
        prompt: &workflow,
        client_id: Uuid::new_v4().to_string(),
        extra_data: ExtraData { extra_pnginfo: ExtraPngInfo { workflow: synthesize_ui_workflow(&workflow) } },
    };
    let submit_url = format!("{}/prompt", base_url());
    let res = client.post(&submit_url).json(&body).send().await.map_err(|e| format!("Couldn't reach ComfyUI at {submit_url}: {e}. Is it running?"))?;
    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        return Err(format!("ComfyUI rejected the video workflow ({status}): {text}"));
    }
    let PromptResponse { prompt_id } = res.json().await.map_err(|e| format!("Failed to parse ComfyUI /prompt response: {e}"))?;

    let history_url = format!("{}/history/{}", base_url(), prompt_id);
    let mut finished = false;
    for _ in 0..VIDEO_POLLS {
        tokio::time::sleep(Duration::from_secs(2)).await;
        let Ok(res) = client.get(&history_url).send().await else { continue };
        if !res.status().is_success() {
            continue;
        }
        let history: Value = res.json().await.map_err(|e| format!("Failed to parse ComfyUI history response: {e}"))?;
        let Some(entry) = history.get(&prompt_id) else { continue };
        if let Some(error) = find_execution_error(entry) {
            return Err(format!("ComfyUI execution failed: {error}"));
        }
        finished = true;
        break;
    }
    if !finished {
        return Err(format!("Timed out waiting for the video (prompt_id {prompt_id})"));
    }

    let root = std::env::var("COMFYUI_OUTPUT_DIR").unwrap_or_else(|_| default_comfyui_root().join("output").to_string_lossy().to_string());
    let search = PathBuf::from(&root).join("kotoba_app");
    let search = if search.exists() { search } else { PathBuf::from(&root) };
    let mut found: Option<PathBuf> = None;
    for _ in 0..20 {
        if let Ok(mut entries) = tokio::fs::read_dir(&search).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                if entry.file_name().to_string_lossy().contains(&marker) {
                    found = Some(entry.path());
                    break;
                }
            }
        }
        if found.is_some() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    let source = found.ok_or_else(|| format!("ComfyUI finished but no video containing '{marker}' was found in {}. Is the output node a SaveVideo, and COMFYUI_OUTPUT_DIR right?", search.display()))?;
    tokio::fs::create_dir_all(output_dir).await.map_err(|e| format!("Couldn't create {output_dir}: {e}"))?;
    let extension = source.extension().and_then(|e| e.to_str()).unwrap_or("mp4");
    let saved = PathBuf::from(output_dir).join(format!("{}.{extension}", Uuid::new_v4()));
    tokio::fs::copy(&source, &saved).await.map_err(|e| format!("Couldn't copy the video: {e}"))?;
    Ok(saved.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Every link in the workflow must point to a node that exists.
    fn dangling_links(workflow: &Value) -> Vec<String> {
        let nodes = workflow.as_object().unwrap();
        nodes
            .iter()
            .flat_map(|(id, node)| {
                let inputs = node["inputs"].as_object().unwrap();
                inputs.iter().map(move |(name, value)| (id, name, value))
            })
            .filter(|(_, _, value)| value.as_array().is_some_and(|link| link.len() == 2 && link[0].is_string()))
            .filter(|(_, _, value)| !nodes.contains_key(value[0].as_str().unwrap()))
            .map(|(id, name, _)| format!("{id}.{name}"))
            .collect()
    }

    #[test]
    fn workflows_have_every_node_their_config_names() {
        for kind in ["t2i_base", "single_ipa", "double_ipa", "four_ipa", "i2i", "inpaint"] {
            let config = load_config(kind).unwrap();
            let workflow = load_workflow(&config).unwrap();
            assert_eq!(dangling_links(&workflow), Vec::<String>::new(), "{kind}");
            let ids = [
                &config.positive_prompt_node_id,
                &config.negative_prompt_node_id,
                &config.input_image_node_id,
                &config.mask_image_node_id,
                &config.width_node_id,
                &config.height_node_id,
                &config.lora_tag_node_id,
            ];
            for id in ids.into_iter().flatten().chain(&config.ipadapter_image_node_ids).chain([&config.output_node_id]) {
                assert!(workflow.get(id).is_some(), "{kind}: no node {id}");
            }
        }
    }

    fn video_config() -> VideoConfig {
        serde_json::from_value(json!({
            "workflow_file": "video.json",
            "prompt": {"node": "6", "field": "text"},
            "negative_prompt": {"node": "7", "field": "text"},
            "image_node_id": "10",
            "width": {"node": "20", "field": "width"},
            "height": {"node": "20", "field": "height"},
            "frames": {"node": "20", "field": "length"},
            "fps": {"node": "30", "field": "frame_rate"},
            "seed": {"node": "40", "field": "noise_seed"},
            "audio_node_id": "11",
            "end_image_node_id": "12",
            "keyframe_node_ids": ["13"],
            "default_fps": 24,
            "frames_step": 8,
            "output_node_id": "50"
        }))
        .unwrap()
    }

    fn video_workflow() -> Value {
        json!({
            "6": {"class_type": "CLIPTextEncode", "inputs": {"text": "", "clip": ["1", 0]}},
            "7": {"class_type": "CLIPTextEncode", "inputs": {"text": "", "clip": ["1", 0]}},
            "10": {"class_type": "LoadImage", "inputs": {"image": "example.png"}},
            "11": {"class_type": "LoadAudio", "inputs": {"audio": "example.wav"}},
            "12": {"class_type": "LoadImage", "inputs": {"image": "example.png"}},
            "13": {"class_type": "LoadImage", "inputs": {"image": "example.png"}},
            "20": {"class_type": "EmptyVideoLatent", "inputs": {"width": 512, "height": 512, "length": 25}},
            "30": {"class_type": "Rate", "inputs": {"frame_rate": 25}},
            "40": {"class_type": "RandomNoise", "inputs": {"noise_seed": -1}},
            "50": {"class_type": "SaveVideo", "inputs": {"filename_prefix": "video/ComfyUI"}}
        })
    }

    #[test]
    fn frames_are_what_the_model_accepts() {
        assert_eq!(frame_count(5.0, 24, 8), 121);
        assert_eq!(frame_count(5.0, 16, 4), 81);
        assert_eq!(frame_count(0.0, 24, 8), 17);
        assert_eq!(frame_count(2.0, 24, 0), 48);
    }

    #[test]
    fn a_video_job_goes_into_the_workflow() {
        let mut workflow = video_workflow();
        patch_video_workflow(&mut workflow, &video_config(), &["kotoba_in.png".to_string()], None, "she turns and smiles", "blur", 5.0, Some((832, 480)), "kotoba_app/kotoba_x").unwrap();
        assert_eq!(workflow["6"]["inputs"]["text"], "she turns and smiles");
        assert_eq!(workflow["7"]["inputs"]["text"], "blur");
        assert_eq!(workflow["10"]["inputs"]["image"], "kotoba_in.png");
        assert_eq!(workflow["20"]["inputs"]["width"], 832);
        assert_eq!(workflow["20"]["inputs"]["length"], 121);
        assert_eq!(workflow["30"]["inputs"]["frame_rate"], 24);
        assert!(workflow["40"]["inputs"]["noise_seed"].as_i64().unwrap() >= 0);
        assert_eq!(workflow["50"]["inputs"]["filename_prefix"], "kotoba_app/kotoba_x");
        assert_eq!(workflow["6"]["inputs"]["clip"], json!(["1", 0]), "links stay");
    }

    #[test]
    fn keyframes_and_a_voice_line_go_where_the_config_says() {
        let mut workflow = video_workflow();
        let pictures: Vec<String> = ["a.png", "b.png", "c.png"].iter().map(|s| s.to_string()).collect();
        patch_video_workflow(&mut workflow, &video_config(), &pictures, Some("line.wav"), "p", "n", 5.0, None, "x").unwrap();
        assert_eq!(workflow["10"]["inputs"]["image"], "a.png");
        assert_eq!(workflow["12"]["inputs"]["image"], "b.png", "the last picture");
        assert_eq!(workflow["13"]["inputs"]["image"], "c.png", "one in between");
        assert_eq!(workflow["11"]["inputs"]["audio"], "line.wav");
        let four: Vec<String> = ["a", "b", "c", "d"].iter().map(|s| s.to_string()).collect();
        let error = patch_video_workflow(&mut video_workflow(), &video_config(), &four, None, "p", "n", 5.0, None, "x").unwrap_err();
        assert!(error.contains("more pictures"), "{error}");
        let mut config = video_config();
        config.audio_node_id = None;
        let error = patch_video_workflow(&mut video_workflow(), &config, &pictures[..1], Some("l.wav"), "p", "n", 5.0, None, "x").unwrap_err();
        assert!(error.contains("audio_node_id"), "{error}");
    }

    #[test]
    fn a_video_job_says_what_is_missing() {
        let mut workflow = video_workflow();
        workflow.as_object_mut().unwrap().remove("20");
        let error = patch_video_workflow(&mut workflow, &video_config(), &["a.png".to_string()], None, "p", "n", 5.0, None, "x").unwrap_err();
        assert!(error.contains("no node 20"), "{error}");
        let mut config = video_config();
        config.width = None;
        let error = patch_video_workflow(&mut video_workflow(), &config, &["a.png".to_string()], None, "p", "n", 5.0, Some((1, 1)), "x").unwrap_err();
        assert!(error.contains("width and height"), "{error}");
    }

    #[test]
    fn removes_unfilled_reference_slots() {
        let config = load_config("four_ipa").unwrap();
        for used in 1..=4 {
            let mut workflow = load_workflow(&config).unwrap();
            remove_unused_references(&mut workflow, &config.ipadapter_image_node_ids[used..]);
            assert_eq!(dangling_links(&workflow), Vec::<String>::new());
            let nodes = workflow.as_object().unwrap().values();
            let joined = nodes.clone().find(|n| n["class_type"] == "KotobaCombineReferences").unwrap();
            assert_eq!(joined["inputs"].as_object().unwrap().len(), used);
            assert_eq!(nodes.filter(|n| n["class_type"] == "AnimaIPAdapterApply").count(), used);
        }
    }

    /// Renders a sprite through the running ComfyUI and cuts it out:
    ///   SAM2_MODEL_DIR=... LIVE_OUT=dir cargo test live_comfyui -- --ignored --nocapture
    /// Set LIVE_REFERENCE to an image to go through the IP-Adapter workflow.
    #[tokio::test]
    #[ignore = "needs a running ComfyUI and the SAM2 weights"]
    async fn live_comfyui() {
        let out = std::env::var("LIVE_OUT").expect("set LIVE_OUT");
        let model_dir = PathBuf::from(std::env::var("SAM2_MODEL_DIR").expect("set SAM2_MODEL_DIR"));
        let references: Vec<String> = std::env::var("LIVE_REFERENCE").into_iter().collect();
        let kind = if references.is_empty() { "t2i_base" } else { "single_ipa" };
        let prompt = "1girl, solo, short brown hair, school uniform, upper body, standing, looking at viewer, \
                      simple background, green background, flat color";
        let image = generate_image(kind, prompt, "lowres, text", &references, None, None, None, Some((896, 1152)), None, None, &out, Urgency::Now)
            .await
            .unwrap();
        println!("rendered {image}");
        let sprite = format!("{image}.sprite.png");
        crate::ai::cutout::cut_out_character(Path::new(&image), Path::new(&sprite), &model_dir).unwrap();
        println!("cut out {sprite}");
    }

    #[test]
    fn sets_how_strongly_the_references_decide() {
        let mut workflow = json!({
            "1": { "class_type": "AnimaIPAdapterApply", "inputs": { "strength": 0.75 } },
            "2": { "class_type": "KSampler", "inputs": { "strength": 1.0 } },
            "3": { "class_type": "AnimaIPAdapterApply", "inputs": { "strength": 0.75 } },
        });
        set_reference_strength(&mut workflow, 0.5);
        assert_eq!(workflow["1"]["inputs"]["strength"], 0.5);
        assert_eq!(workflow["3"]["inputs"]["strength"], 0.5);
        assert_eq!(workflow["2"]["inputs"]["strength"], 1.0);
    }
}
