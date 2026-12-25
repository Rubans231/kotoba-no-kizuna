use crate::engines::{self, Engine, Urgency};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

// GBNF grammar constraining the model's output to the exact JSON shape the
// frontend expects. Local models are much less reliable than hosted ones at
// "just follow the format instruction," so this constrains sampling itself
// rather than hoping the prompt is obeyed.
const REPLY_GRAMMAR: &str = r#"
root ::= "{" ws "\"player_tone\":" ws player-tone "," ws "\"corrections\":" ws corrections "," ws "\"fixed\":" ws fixed "," ws "\"expression\":" ws expression "," ws "\"speech\":" ws string "," ws "\"delivery\":" ws english-string "," ws "\"translation\":" ws english-string "," ws "\"vocab_introduced\":" ws vocab-array "," ws "\"relationship_delta\":" ws relationship-delta "," ws "\"player_state\":" ws player-state "," ws "\"answer_check\":" ws answer-check ws "}"
relationship-delta ::= "{" ws "\"affection\":" ws integer "," ws "\"trust\":" ws integer "," ws "\"respect\":" ws integer "," ws "\"comfort\":" ws integer "," ws "\"friendship\":" ws integer "," ws "\"study_compatibility\":" ws integer "," ws "\"shared_memories\":" ws integer ws "}"
player-tone ::= "\"kind\"" | "\"neutral\"" | "\"playful\"" | "\"rude\"" | "\"hostile\"" | "\"lewd\"" | "\"apologetic\""
player-state ::= "\"unclear\"" | "\"engaged\"" | "\"pleased\"" | "\"confused\"" | "\"frustrated\"" | "\"bored\""
answer-check ::= "\"none\"" | "\"correct\"" | "\"partly\"" | "\"wrong\""
corrections ::= "[" ws "]" | "[" ws correction (ws "," ws correction)? ws "]"
fixed ::= "[" ws "]" | "[" ws integer (ws "," ws integer)* ws "]"
correction ::= "{" ws "\"said\":" ws string "," ws "\"better\":" ws string "," ws "\"why\":" ws english-string ws "}"
expression ::= "\"neutral\"" | "\"happy\"" | "\"sad\"" | "\"surprised\"" | "\"thinking\"" | "\"embarrassed\"" | "\"annoyed\""
vocab-array ::= "[" ws "]" | "[" ws vocab-item (ws "," ws vocab-item)* ws "]"
vocab-item ::= "{" ws "\"word\":" ws string "," ws "\"reading\":" ws string "," ws "\"meaning\":" ws english-string "," ws "\"nuance\":" ws string "," ws "\"mnemonic\":" ws string "," ws "\"related_words\":" ws string-array ws "}"
string-array ::= "[" ws "]" | "[" ws string (ws "," ws string)* ws "]"
string ::= "\"" string-char* "\""
string-char ::= [^"\\\x00-\x1F] | "\\" (["\\/bfnrt] | "u" hex hex hex hex)
english-string ::= "\"" english-char* "\""
english-char ::= [^"\\\x00-\x1F\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF00-\uFFEF] | "\\" ["\\/bfnrt]
hex ::= [0-9a-fA-F]
integer ::= "-"? digit digit?
digit ::= [0-9]
ws ::= [ \t\n]*
"#;

// Grammar for procedurally generating a brand-new companion persona (used by
// the Random banner / rotating shop). Rarity is NOT part of the model's
// output - our own code decides rarity before calling this (it has real
// game-mechanical weight via teaching depth), and only passes it into the
// prompt as a flavor hint. display_name and archetype get the permissive
// `string`/fixed-enum treatment; everything else the player would read as
// an explanation is restricted to the same Japanese-script-free
// english-string rule used above, for the same reason (local models drift
// into Japanese in fields that should be plain English).
const CHARACTER_GRAMMAR: &str = r#"
root ::= "{" ws "\"display_name\":" ws string "," ws "\"archetype\":" ws archetype "," ws "\"specialty\":" ws english-string "," ws "\"personality\":" ws english-string "," ws "\"teaching_philosophy\":" ws english-string "," ws "\"speech_style\":" ws english-string "," ws "\"daily_routine_morning\":" ws english-string "," ws "\"daily_routine_afternoon\":" ws english-string "," ws "\"daily_routine_evening\":" ws english-string "," ws "\"daily_routine_late_night\":" ws english-string "," ws "\"visual_design_prompt\":" ws english-string "," ws "\"visual_tags\":" ws english-string "," ws "\"background_style\":" ws background-style "," ws "\"background_scene_prompt\":" ws english-string ws "}"
archetype ::= "\"professor\"" | "\"big_sister\"" | "\"detective\"" | "\"idol\"" | "\"historian\""
background-style ::= "\"splash\"" | "\"regular\""
string ::= "\"" string-char* "\""
string-char ::= [^"\\\x00-\x1F] | "\\" (["\\/bfnrt] | "u" hex hex hex hex)
english-string ::= "\"" english-char* "\""
english-char ::= [^"\\\x00-\x1F\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF00-\uFFEF] | "\\" ["\\/bfnrt]
hex ::= [0-9a-fA-F]
ws ::= [ \t\n]*
"#;

// Only a character's looks: a new design, or an existing one after an edit.
const LOOK_GRAMMAR: &str = r#"
root ::= "{" ws "\"visual_design_prompt\":" ws english-string "," ws "\"visual_tags\":" ws english-string ws "}"
english-string ::= "\"" english-char* "\""
english-char ::= [^"\\\x00-\x1F\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF00-\uFFEF] | "\\" ["\\/bfnrt]
ws ::= [ \t\n]*
"#;

// Flashcards on any topic. `back` is the answer in English; the front may be in
// any script, and notes may quote it. At most 20, so that a model that doesn't
// know when to stop still finishes.
const FLASHCARDS_GRAMMAR: &str = r#"
root ::= "{" ws "\"cards\":" ws "[" ws card (ws "," ws card){0,19} ws "]" ws "}"
card ::= "{" ws "\"front\":" ws string "," ws "\"reading\":" ws string "," ws "\"back\":" ws english-string "," ws "\"notes\":" ws string ws "}"
string ::= "\"" string-char* "\""
string-char ::= [^"\\\x00-\x1F] | "\\" (["\\/bfnrt] | "u" hex hex hex hex)
english-string ::= "\"" english-char* "\""
english-char ::= [^"\\\x00-\x1F\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF00-\uFFEF] | "\\" ["\\/bfnrt]
hex ::= [0-9a-fA-F]
ws ::= [ \t\n]*
"#;

// A passage explained where it stands. The context may quote the passage.
const EXPLANATION_GRAMMAR: &str = r#"
root ::= "{" ws "\"meaning\":" ws english-string "," ws "\"context\":" ws string ws "}"
string ::= "\"" string-char* "\""
string-char ::= [^"\\\x00-\x1F] | "\\" (["\\/bfnrt] | "u" hex hex hex hex)
english-string ::= "\"" english-char* "\""
english-char ::= [^"\\\x00-\x1F\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF00-\uFFEF] | "\\" ["\\/bfnrt]
hex ::= [0-9a-fA-F]
ws ::= [ \t\n]*
"#;

// The same shapes as JSON schemas, for servers without GBNF support
// (Ollama). Keep them in step with the grammars above. Field order matters:
// the model writes fields in this order, so a word must precede its meaning.
// (serde_json's preserve_order feature keeps it.)

fn object_schema(fields: Vec<(&str, Value)>) -> Value {
    let required: Vec<&str> = fields.iter().map(|(name, _)| *name).collect();
    let properties: Map<String, Value> =
        fields.iter().map(|(name, schema)| (name.to_string(), schema.clone())).collect();
    json!({ "type": "object", "properties": properties, "required": required, "additionalProperties": false })
}

/// Mirrors `english-string`: no Japanese script.
fn english_schema() -> Value {
    json!({
        "type": "string",
        "pattern": "^[^\"\\\\\\x00-\\x1F\u{3000}-\u{303F}\u{3040}-\u{309F}\u{30A0}-\u{30FF}\u{3400}-\u{4DBF}\u{4E00}-\u{9FFF}\u{FF00}-\u{FFEF}]*$"
    })
}

/// The faces a companion can make, as in src/core/types/expression.ts.
const EXPRESSIONS: [&str; 7] = ["neutral", "happy", "sad", "surprised", "thinking", "embarrassed", "annoyed"];
/// How the player's last message showed them to be, as in src/lib/learner/observations.ts. Unclear unless it clearly showed.
const PLAYER_STATES: [&str; 6] = ["unclear", "engaged", "pleased", "confused", "frustrated", "bored"];
/// How the player's last message treats her. Judged first, so the line she says, and her face, follow from it.
const PLAYER_TONES: [&str; 7] = ["kind", "neutral", "playful", "rude", "hostile", "lewd", "apologetic"];
/// Whether the player's last message answered a question the companion had asked, and how well.
const ANSWER_CHECKS: [&str; 4] = ["none", "correct", "partly", "wrong"];

fn reply_schema() -> Value {
    let text = || json!({ "type": "string" });
    let delta = || json!({ "type": "integer", "minimum": -99, "maximum": 99 });
    let vocab_item = object_schema(vec![
        ("word", text()),
        ("reading", text()),
        ("meaning", english_schema()),
        ("nuance", text()),
        ("mnemonic", text()),
        ("related_words", json!({ "type": "array", "items": text() })),
    ]);
    // The player's mistakes in the language they learn, at most two: what they wrote, the natural way, and why in English.
    let correction = object_schema(vec![("said", text()), ("better", text()), ("why", english_schema())]);
    object_schema(vec![
        ("player_tone", json!({ "type": "string", "enum": PLAYER_TONES })),
        ("corrections", json!({ "type": "array", "items": correction, "maxItems": 2 })),
        // Which of the mistakes being practised (numbered in the prompt) the player's last message got right.
        ("fixed", json!({ "type": "array", "items": { "type": "integer", "minimum": 1, "maximum": 99 } })),
        ("expression", json!({ "type": "string", "enum": EXPRESSIONS })),
        ("speech", text()),
        ("delivery", english_schema()),
        ("translation", english_schema()),
        ("vocab_introduced", json!({ "type": "array", "items": vocab_item })),
        (
            "relationship_delta",
            object_schema(vec![
                ("affection", delta()),
                ("trust", delta()),
                ("respect", delta()),
                ("comfort", delta()),
                ("friendship", delta()),
                ("study_compatibility", delta()),
                ("shared_memories", delta()),
            ]),
        ),
        ("player_state", json!({ "type": "string", "enum": PLAYER_STATES })),
        ("answer_check", json!({ "type": "string", "enum": ANSWER_CHECKS })),
    ])
}

fn character_schema() -> Value {
    object_schema(vec![
        ("display_name", json!({ "type": "string" })),
        ("archetype", json!({ "enum": ["professor", "big_sister", "detective", "idol", "historian"] })),
        ("specialty", english_schema()),
        ("personality", english_schema()),
        ("teaching_philosophy", english_schema()),
        ("speech_style", english_schema()),
        ("daily_routine_morning", english_schema()),
        ("daily_routine_afternoon", english_schema()),
        ("daily_routine_evening", english_schema()),
        ("daily_routine_late_night", english_schema()),
        ("visual_design_prompt", english_schema()),
        ("visual_tags", english_schema()),
        ("background_style", json!({ "enum": ["splash", "regular"] })),
        ("background_scene_prompt", english_schema()),
    ])
}

fn look_schema() -> Value {
    object_schema(vec![("visual_design_prompt", english_schema()), ("visual_tags", english_schema())])
}

fn explanation_schema() -> Value {
    object_schema(vec![("meaning", english_schema()), ("context", json!({ "type": "string" }))])
}

fn flashcards_schema() -> Value {
    let text = || json!({ "type": "string" });
    let card = object_schema(vec![("front", text()), ("reading", text()), ("back", english_schema()), ("notes", text())]);
    object_schema(vec![("cards", json!({ "type": "array", "items": card, "minItems": 1, "maxItems": 20 }))])
}

/// One output shape, in both forms a server might understand.
struct OutputShape {
    grammar: &'static str,
    schema: fn() -> Value,
}

const REPLY: OutputShape = OutputShape { grammar: REPLY_GRAMMAR, schema: reply_schema };
const CHARACTER: OutputShape = OutputShape { grammar: CHARACTER_GRAMMAR, schema: character_schema };
const EXPLANATION: OutputShape = OutputShape { grammar: EXPLANATION_GRAMMAR, schema: explanation_schema };
const FLASHCARDS: OutputShape = OutputShape { grammar: FLASHCARDS_GRAMMAR, schema: flashcards_schema };
const LOOK: OutputShape = OutputShape { grammar: LOOK_GRAMMAR, schema: look_schema };

impl OutputShape {
    /// The request fields that enforce this shape. Only one form may be
    /// sent: llama-server rejects requests that contain both.
    fn constraint(&self, mode: &str) -> Result<Map<String, Value>, String> {
        let fields = match mode {
            "" | "grammar" => json!({ "grammar": self.grammar }),
            "json_schema" => json!({
                "response_format": {
                    "type": "json_schema",
                    "json_schema": { "name": "output", "strict": true, "schema": (self.schema)() }
                },
                // A schema doesn't stop a reasoning model from thinking
                // first, which can use up max_tokens before any JSON.
                "reasoning_effort": "none"
            }),
            other => {
                return Err(format!(
                    "LOCAL_LLM_STRUCTURED_OUTPUT is '{other}' - expected 'grammar' (llama-server) or 'json_schema' (Ollama)"
                ))
            }
        };
        match fields {
            Value::Object(map) => Ok(map),
            _ => unreachable!("both arms build an object"),
        }
    }
}

/// Accepts the base URL with or without the `/v1` that OpenAI-style docs include.
fn completions_url(base_url: &str) -> String {
    let base = base_url.trim().trim_end_matches('/');
    let base = base.strip_suffix("/v1").unwrap_or(base);
    format!("{base}/v1/chat/completions")
}

/// Text, or text with pictures and sound, as OpenAI's API takes it.
#[derive(Serialize)]
#[serde(untagged)]
enum Content {
    Text(String),
    Parts(Vec<Value>),
}

impl From<String> for Content {
    fn from(text: String) -> Self {
        Content::Text(text)
    }
}

#[derive(Serialize)]
struct ChatMessage {
    role: String,
    content: Content,
}

/// A picture or a sound that goes with a message.
#[derive(Deserialize, Debug)]
pub struct Media {
    /// "image" or "audio".
    pub kind: String,
    /// "image/jpeg", "audio/wav", ...
    pub mime: String,
    /// Base64, without the `data:` prefix.
    pub data: String,
}

impl Media {
    fn part(&self) -> Value {
        if self.kind == "audio" {
            // llama-server takes "wav" or "mp3".
            let format = if self.mime.contains("mpeg") || self.mime.contains("mp3") { "mp3" } else { "wav" };
            json!({ "type": "input_audio", "input_audio": { "data": self.data, "format": format } })
        } else {
            json!({ "type": "image_url", "image_url": { "url": format!("data:{};base64,{}", self.mime, self.data) } })
        }
    }
}

/// What the loaded model can take in besides text, if the server tells.
#[derive(Serialize, Debug, PartialEq)]
pub struct Modalities {
    pub vision: bool,
    pub audio: bool,
}

#[derive(Serialize)]
struct ChatRequest {
    model: String,
    messages: Vec<ChatMessage>,
    temperature: f32,
    max_tokens: u32,
    #[serde(flatten)]
    constraint: Map<String, Value>,
}

#[derive(Deserialize, Debug)]
struct ChatChoice {
    message: ChoiceMessage,
}

#[derive(Deserialize, Debug)]
struct ChoiceMessage {
    content: String,
}

#[derive(Deserialize, Debug)]
struct ChatCompletionResponse {
    choices: Vec<ChatChoice>,
}

/// Shared HTTP call to a local, OpenAI-compatible chat completions endpoint
/// (llama-server, Ollama, LM Studio, etc). `messages` is the full message
/// list (including any system message) - callers build it however suits
/// them. `shape` is the JSON this particular call's output must match.
///
/// Configured via env vars, all optional:
///   LOCAL_LLM_BASE_URL - default "http://localhost:8080" (llama-server default)
///   LOCAL_LLM_MODEL     - default "local-model" (llama-server ignores this
///                         and just uses whatever's loaded; some other
///                         servers, e.g. Ollama, require the real model name)
///   LOCAL_LLM_API_KEY   - only needed if you started llama-server with --api-key
///   LOCAL_LLM_STRUCTURED_OUTPUT - "grammar" (default, llama-server) or
///                         "json_schema" (Ollama, which ignores grammars)
async fn call_local_llm(
    messages: Vec<ChatMessage>,
    shape: &OutputShape,
    temperature: f32,
    max_tokens: u32,
) -> Result<String, String> {
    let mode = std::env::var("LOCAL_LLM_STRUCTURED_OUTPUT").unwrap_or_default();
    let constraint = shape.constraint(mode.trim())?;

    let body = ChatRequest {
        model: model_name(),
        messages,
        temperature,
        max_tokens,
        constraint,
    };

    let parsed: ChatCompletionResponse = serde_json::from_value(post_completion(&body).await?)
        .map_err(|e| format!("Failed to parse local model server response: {e}"))?;

    parsed
        .choices
        .into_iter()
        .next()
        .map(|c| c.message.content)
        .ok_or_else(|| "Local model server returned no choices".to_string())
}

pub fn base_url() -> String {
    std::env::var("LOCAL_LLM_BASE_URL").unwrap_or_else(|_| "http://localhost:8080".to_string())
}

fn model_name() -> String {
    std::env::var("LOCAL_LLM_MODEL").unwrap_or_else(|_| "local-model".to_string())
}

async fn post_completion(body: &impl Serialize) -> Result<Value, String> {
    let _lease = engines::acquire(Engine::Llm, Urgency::Now).await?;
    let url = completions_url(&base_url());
    let mut req = reqwest::Client::new().post(&url).json(body);
    if let Ok(key) = std::env::var("LOCAL_LLM_API_KEY") {
        req = req.bearer_auth(key);
    }

    let res = req.send().await.map_err(|e| {
        format!("Couldn't reach the local model server at {url}: {e}. Is llama-server or Ollama running?")
    })?;

    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        return Err(format!("Local model server returned an error ({status}): {text}"));
    }

    res.json().await.map_err(|e| format!("Failed to parse local model server response: {e}"))
}

/// One step of a conversation with tools: the model either answers or asks for
/// tools to be run.
pub async fn chat_with_tools(messages: Value, tools: Value, max_tokens: u32) -> Result<Value, String> {
    let mut body = json!({
        "model": model_name(),
        "messages": messages,
        "temperature": 0.6,
        "max_tokens": max_tokens,
        // Thinking first makes small models slow without choosing better tools.
        "chat_template_kwargs": { "enable_thinking": false },
        "reasoning_effort": "none",
    });
    if tools.as_array().is_some_and(|list| !list.is_empty()) {
        body["tools"] = tools;
    }
    let mut response = post_completion(&body).await?;
    match response["choices"][0]["message"].take() {
        Value::Null => Err("Local model server returned no choices".to_string()),
        message => Ok(message),
    }
}

/// Only llama-server tells; None for others.
pub async fn context_size() -> Option<u32> {
    let _lease = engines::acquire(Engine::Llm, Urgency::Now).await.ok()?;
    let base = base_url();
    let base = base.trim().trim_end_matches('/').trim_end_matches("/v1");
    let request = reqwest::Client::new().get(format!("{base}/props")).timeout(std::time::Duration::from_secs(5));
    let props: Value = request.send().await.ok()?.json().await.ok()?;
    props["default_generation_settings"]["n_ctx"].as_u64().map(|n| n as u32)
}

/// Whether the model that is loaded can see pictures and hear sound. None if
/// the server isn't running (this does not start it) or doesn't tell: only
/// llama-server does, in /props.
pub async fn modalities() -> Option<Modalities> {
    let base = base_url();
    let base = base.trim().trim_end_matches('/').trim_end_matches("/v1");
    let request = reqwest::Client::new().get(format!("{base}/props")).timeout(std::time::Duration::from_secs(3));
    let props: Value = request.send().await.ok()?.json().await.ok()?;
    modalities_in(&props)
}

fn modalities_in(props: &Value) -> Option<Modalities> {
    let found = props.get("modalities")?;
    Some(Modalities { vision: found["vision"].as_bool().unwrap_or(false), audio: found["audio"].as_bool().unwrap_or(false) })
}

/// Explains `text` as instructed. Low temperature: there is a right answer.
pub async fn explain(system_prompt: &str, text: &str) -> Result<String, String> {
    let message = |role: &str, content: &str| ChatMessage { role: role.to_string(), content: content.to_string().into() };
    call_local_llm(vec![message("system", system_prompt), message("user", text)], &EXPLANATION, 0.3, 700).await
}

/// Sends one turn of conversation and returns the model's text reply.
/// `history` is a list of (role, content) pairs where role is "user" or
/// "assistant".
pub async fn send_message(
    system_prompt: &str,
    history: Vec<(String, String)>,
    user_message: &str,
    media: &[Media],
) -> Result<String, String> {
    let mut messages = vec![ChatMessage {
        role: "system".to_string(),
        content: system_prompt.to_string().into(),
    }];
    messages.extend(
        history
            .into_iter()
            .map(|(role, content)| ChatMessage { role, content: content.into() }),
    );
    let content = if media.is_empty() {
        Content::Text(user_message.to_string())
    } else {
        let mut parts: Vec<Value> = media.iter().map(Media::part).collect();
        parts.push(json!({ "type": "text", "text": user_message }));
        Content::Parts(parts)
    };
    messages.push(ChatMessage { role: "user".to_string(), content });

    call_local_llm(messages, &REPLY, 0.8, 1024).await
}

/// Generates a brand-new companion persona (for the Random banner / rotating
/// shop). Returns the raw JSON string matching CHARACTER_GRAMMAR's shape;
/// the caller (TS side) parses it and assigns the rarity that was already
/// decided before this was called. Higher temperature than chat replies -
/// we want variety across generations, not consistency with a character.
pub async fn generate_character(system_prompt: &str) -> Result<String, String> {
    let messages = vec![
        ChatMessage {
            role: "system".to_string(),
            content: system_prompt.to_string().into(),
        },
        ChatMessage {
            role: "user".to_string(),
            content: "Generate the character now.".to_string().into(),
        },
    ];

    call_local_llm(messages, &CHARACTER, 1.05, 1024).await
}

/// Writes a character's visual design. Returns the raw JSON string matching
/// LOOK_GRAMMAR's shape. `creative` is for inventing a new look; applying a
/// requested change should keep everything else as it is.
pub async fn generate_look(system_prompt: &str, creative: bool) -> Result<String, String> {
    let message = |role: &str, content: &str| ChatMessage { role: role.to_string(), content: content.to_string().into() };
    let messages = vec![message("system", system_prompt), message("user", "Write the design now.")];
    call_local_llm(messages, &LOOK, if creative { 1.05 } else { 0.3 }, 1024).await
}

/// Writes flashcards about `material` as instructed. Low temperature: the cards
/// should say what the material says.
pub async fn generate_flashcards(system_prompt: &str, material: &str) -> Result<String, String> {
    let message = |role: &str, content: &str| ChatMessage { role: role.to_string(), content: content.to_string().into() };
    let messages = vec![message("system", system_prompt), message("user", material)];
    call_local_llm(messages, &FLASHCARDS, 0.3, 3072).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_url_works_with_and_without_v1() {
        let expected = "http://localhost:11434/v1/chat/completions";
        for base in ["http://localhost:11434", "http://localhost:11434/", "http://localhost:11434/v1", "http://localhost:11434/v1/"] {
            assert_eq!(completions_url(base), expected);
        }
    }

    #[test]
    fn grammar_and_schema_allow_the_same_values() {
        for (rule, values) in [("player-tone", &PLAYER_TONES[..]), ("expression", &EXPRESSIONS[..]), ("player-state", &PLAYER_STATES[..]), ("answer-check", &ANSWER_CHECKS[..])] {
            let line = REPLY_GRAMMAR.lines().find(|l| l.starts_with(&format!("{rule} ::="))).unwrap();
            let in_grammar: Vec<&str> = line.split("\\\"").skip(1).step_by(2).collect();
            assert_eq!(in_grammar, values);
        }
    }

    #[test]
    fn sends_exactly_one_kind_of_constraint() {
        let grammar = REPLY.constraint("").unwrap();
        assert!(grammar.contains_key("grammar") && !grammar.contains_key("response_format"));
        let schema = REPLY.constraint("json_schema").unwrap();
        assert!(schema.contains_key("response_format") && !schema.contains_key("grammar"));
        assert!(REPLY.constraint("yaml").is_err());
    }

    #[test]
    fn schemas_have_the_grammars_fields_in_the_same_order() {
        for shape in [REPLY, CHARACTER, LOOK, FLASHCARDS, EXPLANATION] {
            let schema = (shape.schema)();
            let root = shape.grammar.lines().find(|l| l.starts_with("root")).unwrap();
            let in_grammar: Vec<&str> = root.split("\\\"").skip(1).step_by(2).collect();
            let in_schema: Vec<&String> = schema["properties"].as_object().unwrap().keys().collect();
            assert_eq!(in_schema, in_grammar);
        }
    }

    /// Both modes against whatever is on LOCAL_LLM_BASE_URL:
    ///   cargo test live_server -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "needs a running local model server"]
    async fn live_server() {
        let has_japanese = |v: &Value| v.as_str().unwrap().chars().any(|c| ('\u{3040}'..='\u{9FFF}').contains(&c));
        for mode in ["grammar", "json_schema"] {
            std::env::set_var("LOCAL_LLM_STRUCTURED_OUTPUT", mode);
            let prompt = "You are a Japanese teacher. Reply in JSON: speech in Japanese, translation in English, teach one word.";
            let reply = send_message(prompt, vec![], "Teach me the word for cat.", &[]).await.unwrap();
            println!("{mode}: {reply}");
            let reply: Value = serde_json::from_str(&reply).unwrap();
            assert!(!has_japanese(&reply["translation"]));
            assert!(reply["relationship_delta"]["shared_memories"].is_i64());
            assert!(EXPRESSIONS.contains(&reply["expression"].as_str().unwrap()));
            assert!(PLAYER_STATES.contains(&reply["player_state"].as_str().unwrap()));

            let concept = generate_character("Invent an original Japanese-teacher character as JSON. One short sentence per field.").await.unwrap();
            println!("{mode}: {concept}");
            let concept: Value = serde_json::from_str(&concept).unwrap();
            assert!(!has_japanese(&concept["personality"]));

            let cards = generate_flashcards("Write 3 flashcards as JSON: front, reading, back, notes.", "Water boils at 100 C. Ice melts at 0 C. Steam is a gas.").await.unwrap();
            println!("{mode}: {cards}");
            let cards: Value = serde_json::from_str(&cards).unwrap();
            assert!(!cards["cards"].as_array().unwrap().is_empty());

            let prompt = "A character has long blue hair and a white dress. Change the hair to short and red. \
                          Write visual_design_prompt (a sentence) and visual_tags (comma-separated) as JSON.";
            let look = generate_look(prompt, false).await.unwrap();
            println!("{mode}: {look}");
            let look: Value = serde_json::from_str(&look).unwrap();
            assert!(look["visual_tags"].as_str().unwrap().to_lowercase().contains("red"));
        }
    }
}

#[cfg(test)]
mod media_tests {
    use super::*;

    #[test]
    fn reads_what_the_server_can_take_in() {
        assert_eq!(modalities_in(&json!({ "modalities": { "vision": true, "audio": false } })), Some(Modalities { vision: true, audio: false }));
        assert_eq!(modalities_in(&json!({ "n_ctx": 4096 })), None);
    }

    #[test]
    fn sends_pictures_and_sound_as_the_api_documents() {
        let picture = Media { kind: "image".into(), mime: "image/jpeg".into(), data: "AAAA".into() };
        assert_eq!(picture.part()["image_url"]["url"], "data:image/jpeg;base64,AAAA");
        let sound = Media { kind: "audio".into(), mime: "audio/mpeg".into(), data: "BBBB".into() };
        assert_eq!(sound.part()["input_audio"]["format"], "mp3");
        let message = ChatMessage { role: "user".into(), content: Content::Parts(vec![picture.part(), json!({ "type": "text", "text": "hi" })]) };
        let value = serde_json::to_value(message).unwrap();
        assert_eq!(value["content"][1]["text"], "hi");
        assert_eq!(serde_json::to_value(ChatMessage { role: "user".into(), content: "x".to_string().into() }).unwrap()["content"], "x");
    }
}
