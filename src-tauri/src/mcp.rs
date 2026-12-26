//! MCP (Model Context Protocol) servers the player added in Settings >
//! Network: their tools are offered to the model next to the built-in ones.
//! Only the part of the protocol a tool user needs: initialize, tools/list
//! and tools/call, over Streamable HTTP (a web address) or stdio (a command
//! started on this computer). Off unless the player allows it.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::sync::Mutex;

const PROTOCOL_VERSION: &str = "2025-06-18";
const TIMEOUT: Duration = Duration::from_secs(60);
const MAX_BYTES: usize = 4 * 1024 * 1024;

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct ServerConfig {
    pub id: String,
    /// "http" or "stdio".
    pub transport: String,
    #[serde(default)]
    pub url: String,
    /// Extra HTTP headers, one "Name: value" per line (an API key, say).
    #[serde(default)]
    pub headers: String,
    /// The command line that starts a stdio server.
    #[serde(default)]
    pub command: String,
    /// Its environment, one "NAME=value" per line.
    #[serde(default)]
    pub env: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct McpTool {
    pub name: String,
    pub description: String,
    pub input_schema: Value,
}

enum Link {
    Http { client: reqwest::Client, session: Option<String> },
    Stdio { _child: Child, stdin: ChildStdin, stdout: Lines<BufReader<ChildStdout>> },
}

struct Connection {
    config: ServerConfig,
    link: Link,
}

static CONNECTIONS: Mutex<Option<HashMap<String, Connection>>> = Mutex::const_new(None);
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

fn allowed() -> Result<(), String> {
    crate::net::require(|p| p.mcp, "Tools from MCP servers").map(|_| ())
}

/// The tools a server offers. Connects first if needed.
pub async fn list_tools(config: ServerConfig) -> Result<Vec<McpTool>, String> {
    allowed()?;
    let mut tools = Vec::new();
    let mut cursor: Option<String> = None;
    // A server could page forever; 20 pages of tools is more than any model can use.
    for _ in 0..20 {
        let params = match &cursor {
            Some(cursor) => json!({ "cursor": cursor }),
            None => json!({}),
        };
        let page = request(&config, "tools/list", params).await?;
        tools.extend(parse_tools(&page));
        cursor = page.get("nextCursor").and_then(|c| c.as_str()).map(str::to_string);
        if cursor.is_none() {
            break;
        }
    }
    Ok(tools)
}

/// Runs a tool and returns what it said, as text.
pub async fn call_tool(config: ServerConfig, name: String, arguments: Value) -> Result<String, String> {
    allowed()?;
    let result = request(&config, "tools/call", json!({ "name": name, "arguments": arguments })).await?;
    Ok(result_text(&result))
}

/// Stops a server (its process, for stdio) and forgets the session.
pub async fn disconnect(id: &str) {
    if let Some(connections) = CONNECTIONS.lock().await.as_mut() {
        connections.remove(id);
    }
}

/// One request on the server's connection, connecting (or reconnecting, if
/// the settings changed or the connection broke) first.
async fn request(config: &ServerConfig, method: &str, params: Value) -> Result<Value, String> {
    let mut guard = CONNECTIONS.lock().await;
    let connections = guard.get_or_insert_with(HashMap::new);
    let fresh = !matches!(connections.get(&config.id), Some(c) if c.config == *config);
    if fresh {
        connections.remove(&config.id);
        let connection = tokio::time::timeout(TIMEOUT, connect(config))
            .await
            .map_err(|_| format!("The MCP server {} didn't answer in time", describe(config)))??;
        connections.insert(config.id.clone(), connection);
    }
    let connection = connections.get_mut(&config.id).expect("just inserted");
    match tokio::time::timeout(TIMEOUT, send(connection, method, params)).await {
        Ok(Ok(result)) => Ok(result),
        Ok(Err(err)) => {
            // Next time, start over: the session may have expired or the process died.
            connections.remove(&config.id);
            Err(err)
        }
        Err(_) => {
            connections.remove(&config.id);
            Err(format!("The MCP server {} didn't answer in time", describe(config)))
        }
    }
}

fn describe(config: &ServerConfig) -> String {
    if config.transport == "stdio" {
        config.command.split_whitespace().next().unwrap_or("(no command)").to_string()
    } else {
        config.url.clone()
    }
}

async fn connect(config: &ServerConfig) -> Result<Connection, String> {
    let link = match config.transport.as_str() {
        "stdio" => {
            let words = split_command(&config.command);
            let (program, args) = words.split_first().ok_or("The MCP server has no command")?;
            let mut command = Command::new(program);
            // Often a Python (uvx) or Node program of the computer's.
            crate::engines::child_env::clean(command.as_std_mut());
            command.args(args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
            for (name, value) in pairs(&config.env, '=') {
                command.env(name, value);
            }
            let mut child = command.spawn().map_err(|e| format!("Couldn't start {program}: {e}"))?;
            let stdin = child.stdin.take().ok_or("no stdin")?;
            let stdout = BufReader::new(child.stdout.take().ok_or("no stdout")?).lines();
            Link::Stdio { _child: child, stdin, stdout }
        }
        "http" => {
            if !config.url.starts_with("http://") && !config.url.starts_with("https://") {
                return Err(format!("{} is not a web address", config.url));
            }
            let client = reqwest::Client::builder().timeout(TIMEOUT).build().map_err(|e| e.to_string())?;
            Link::Http { client, session: None }
        }
        other => return Err(format!("Unknown MCP transport {other}")),
    };
    let mut connection = Connection { config: config.clone(), link };
    let init = json!({
        "protocolVersion": PROTOCOL_VERSION,
        "capabilities": {},
        "clientInfo": { "name": "kotoba-no-kizuna", "version": env!("CARGO_PKG_VERSION") },
    });
    send(&mut connection, "initialize", init).await?;
    notify(&mut connection, "notifications/initialized").await?;
    Ok(connection)
}

async fn send(connection: &mut Connection, method: &str, params: Value) -> Result<Value, String> {
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let message = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
    let config = connection.config.clone();
    let reply = match &mut connection.link {
        Link::Stdio { stdin, stdout, .. } => {
            write_line(stdin, &message).await?;
            loop {
                let line = stdout
                    .next_line()
                    .await
                    .map_err(|e| format!("Couldn't read from {}: {e}", describe(&config)))?
                    .ok_or_else(|| format!("The MCP server {} stopped", describe(&config)))?;
                // Logs, notifications and requests of its own are skipped.
                if let Ok(value) = serde_json::from_str::<Value>(&line) {
                    if value.get("id").and_then(|v| v.as_u64()) == Some(id) && value.get("method").is_none() {
                        break value;
                    }
                }
            }
        }
        Link::Http { client, session } => {
            let response = http_post(client, &config, session.as_deref(), &message).await?;
            if let Some(new) = response.headers().get("mcp-session-id").and_then(|v| v.to_str().ok()) {
                *session = Some(new.to_string());
            }
            let status = response.status();
            let kind = response.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_lowercase();
            let body = read_limited(response).await?;
            if !status.is_success() {
                let text = String::from_utf8_lossy(&body);
                return Err(format!("The MCP server {} answered {status}: {}", config.url, text.chars().take(200).collect::<String>()));
            }
            let text = String::from_utf8_lossy(&body);
            if kind.starts_with("text/event-stream") {
                reply_in_events(&text, id).ok_or_else(|| format!("No answer from {} in its event stream", config.url))?
            } else {
                serde_json::from_str(&text).map_err(|e| format!("Couldn't read the answer of {}: {e}", config.url))?
            }
        }
    };
    if let Some(error) = reply.get("error") {
        let message = error.get("message").and_then(|m| m.as_str()).unwrap_or("unknown error");
        return Err(format!("The MCP server said: {message}"));
    }
    Ok(reply.get("result").cloned().unwrap_or(Value::Null))
}

async fn notify(connection: &mut Connection, method: &str) -> Result<(), String> {
    let message = json!({ "jsonrpc": "2.0", "method": method });
    let config = connection.config.clone();
    match &mut connection.link {
        Link::Stdio { stdin, .. } => write_line(stdin, &message).await,
        Link::Http { client, session } => {
            let response = http_post(client, &config, session.as_deref(), &message).await?;
            if response.status().is_success() {
                Ok(())
            } else {
                Err(format!("The MCP server {} answered {}", config.url, response.status()))
            }
        }
    }
}

async fn write_line(stdin: &mut ChildStdin, message: &Value) -> Result<(), String> {
    let mut line = message.to_string();
    line.push('\n');
    stdin.write_all(line.as_bytes()).await.map_err(|e| format!("The MCP server stopped: {e}"))?;
    stdin.flush().await.map_err(|e| e.to_string())
}

async fn http_post(client: &reqwest::Client, config: &ServerConfig, session: Option<&str>, message: &Value) -> Result<reqwest::Response, String> {
    let mut request = client
        .post(&config.url)
        .header("Accept", "application/json, text/event-stream")
        .header("MCP-Protocol-Version", PROTOCOL_VERSION)
        .json(message);
    if let Some(session) = session {
        request = request.header("Mcp-Session-Id", session);
    }
    for (name, value) in pairs(&config.headers, ':') {
        request = request.header(name, value);
    }
    request.send().await.map_err(|e| format!("Couldn't reach the MCP server {}: {e}", config.url))
}

async fn read_limited(mut response: reqwest::Response) -> Result<Vec<u8>, String> {
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        body.extend_from_slice(&chunk);
        if body.len() > MAX_BYTES {
            return Err("The MCP server's answer is too large".into());
        }
    }
    Ok(body)
}

/// The answer to request `id` in a server-sent event stream. Pure.
fn reply_in_events(stream: &str, id: u64) -> Option<Value> {
    let normalized = stream.replace("\r\n", "\n");
    normalized.split("\n\n").find_map(|event| {
        let data: Vec<&str> = event.lines().filter_map(|line| line.strip_prefix("data:")).map(|d| d.strip_prefix(' ').unwrap_or(d)).collect();
        let value: Value = serde_json::from_str(&data.join("\n")).ok()?;
        (value.get("id").and_then(|v| v.as_u64()) == Some(id)).then_some(value)
    })
}

/// "Name: value" or "NAME=value" lines. Pure.
fn pairs(text: &str, separator: char) -> Vec<(String, String)> {
    text.lines()
        .filter_map(|line| {
            let (name, value) = line.split_once(separator)?;
            let name = name.trim();
            (!name.is_empty()).then(|| (name.to_string(), value.trim().to_string()))
        })
        .collect()
}

/// A command line in words, with quotes for words with spaces. Pure.
fn split_command(line: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word = String::new();
    let mut quote: Option<char> = None;
    let mut started = false;
    for c in line.chars() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), c) => word.push(c),
            (None, '"' | '\'') => {
                quote = Some(c);
                started = true;
            }
            (None, c) if c.is_whitespace() => {
                if started || !word.is_empty() {
                    words.push(std::mem::take(&mut word));
                    started = false;
                }
            }
            (None, c) => word.push(c),
        }
    }
    if started || !word.is_empty() {
        words.push(word);
    }
    words
}

/// The tools in a tools/list result. Pure.
fn parse_tools(result: &Value) -> Vec<McpTool> {
    result
        .get("tools")
        .and_then(|t| t.as_array())
        .map(|tools| {
            tools
                .iter()
                .filter_map(|tool| {
                    Some(McpTool {
                        name: tool.get("name")?.as_str()?.to_string(),
                        description: tool.get("description").and_then(|d| d.as_str()).unwrap_or("").to_string(),
                        input_schema: tool.get("inputSchema").cloned().unwrap_or_else(|| json!({ "type": "object", "properties": {} })),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// What a tool said, as text for the model. Pure.
fn result_text(result: &Value) -> String {
    let parts: Vec<String> = result
        .get("content")
        .and_then(|c| c.as_array())
        .map(|content| {
            content
                .iter()
                .map(|part| match part.get("type").and_then(|t| t.as_str()) {
                    Some("text") => part.get("text").and_then(|t| t.as_str()).unwrap_or("").to_string(),
                    Some("resource") => part.pointer("/resource/text").and_then(|t| t.as_str()).unwrap_or("(a file)").to_string(),
                    Some(other) => format!("({other} left out)"),
                    None => String::new(),
                })
                .filter(|text| !text.is_empty())
                .collect()
        })
        .unwrap_or_default();
    let text = if parts.is_empty() {
        result.get("structuredContent").map(|s| s.to_string()).unwrap_or_else(|| "(no result)".into())
    } else {
        parts.join("\n\n")
    };
    if result.get("isError").and_then(|e| e.as_bool()) == Some(true) {
        format!("The tool failed: {text}")
    } else {
        text
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::AsyncReadExt;
    use tokio::net::TcpListener;

    #[test]
    fn splits_command_lines() {
        assert_eq!(split_command("npx -y  exa-mcp-server"), ["npx", "-y", "exa-mcp-server"]);
        assert_eq!(split_command(r#"python3 "/my files/server.py" '' x"#), ["python3", "/my files/server.py", "", "x"]);
        assert!(split_command("   ").is_empty());
    }

    #[test]
    fn reads_pairs() {
        assert_eq!(pairs("Authorization: Bearer a:b\n\nbad\n: x", ':'), [("Authorization".to_string(), "Bearer a:b".to_string())]);
        assert_eq!(pairs("EXA_API_KEY=k=1", '='), [("EXA_API_KEY".to_string(), "k=1".to_string())]);
    }

    #[test]
    fn finds_the_reply_in_an_event_stream() {
        let stream = "event: message\r\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/progress\"}\r\n\r\nevent: message\r\ndata: {\"jsonrpc\":\"2.0\",\"id\":7,\"result\":{\"ok\":true}}\r\n\r\n";
        assert_eq!(reply_in_events(stream, 7).unwrap()["result"]["ok"], true);
        assert!(reply_in_events(stream, 8).is_none());
    }

    #[test]
    fn reads_tools_and_results() {
        let tools = parse_tools(&json!({ "tools": [{ "name": "search", "description": "Finds", "inputSchema": { "type": "object", "properties": { "q": { "type": "string" } } } }, { "description": "nameless" }] }));
        assert_eq!(tools.len(), 1);
        assert_eq!(tools[0].input_schema["properties"]["q"]["type"], "string");
        assert_eq!(result_text(&json!({ "content": [{ "type": "text", "text": "a" }, { "type": "image", "data": "…" }, { "type": "text", "text": "b" }] })), "a\n\n(image left out)\n\nb");
        assert_eq!(result_text(&json!({ "content": [{ "type": "text", "text": "no key" }], "isError": true })), "The tool failed: no key");
        assert_eq!(result_text(&json!({ "structuredContent": { "n": 1 } })), "{\"n\":1}");
    }

    #[tokio::test]
    async fn refuses_unless_allowed() {
        let _turn = POLICY_LOCK.lock().await;
        crate::net::set_policy(crate::net::Policy::default());
        let config = ServerConfig { id: "off".into(), transport: "stdio".into(), command: "true".into(), ..Default::default() };
        assert!(list_tools(config).await.unwrap_err().contains("turned off"));
    }

    /// The policy is global: these tests take turns.
    static POLICY_LOCK: Mutex<()> = Mutex::const_new(());

    fn allow() {
        crate::net::set_policy(crate::net::Policy { mcp: true, ..Default::default() });
    }

    /// A stdio server in a few lines of shell: answers initialize, tools/list and tools/call.
    #[tokio::test]
    async fn talks_to_a_stdio_server() {
        let _turn = POLICY_LOCK.lock().await;
        allow();
        let script = r#"while IFS= read -r line; do
  id=$(printf '%s' "$line" | sed -n 's/.*"id":\([0-9]*\).*/\1/p')
  [ -z "$id" ] && continue
  echo 'a log line, not JSON'
  case "$line" in
    *'"initialize"'*) echo "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":{\"protocolVersion\":\"2025-06-18\",\"capabilities\":{\"tools\":{}},\"serverInfo\":{\"name\":\"t\",\"version\":\"1\"}}}" ;;
    *'"tools/list"'*) echo "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":{\"tools\":[{\"name\":\"echo\",\"description\":\"Says it back\",\"inputSchema\":{\"type\":\"object\"}}]}}" ;;
    *'"tools/call"'*) echo "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":{\"content\":[{\"type\":\"text\",\"text\":\"hello from stdio\"}]}}" ;;
  esac
done"#;
        let path = std::env::temp_dir().join(format!("kotoba-mcp-test-{}.sh", std::process::id()));
        std::fs::write(&path, script).unwrap();
        let config = ServerConfig { id: "stdio-test".into(), transport: "stdio".into(), command: format!("sh '{}'", path.display()), ..Default::default() };
        let tools = list_tools(config.clone()).await.unwrap();
        assert_eq!(tools.iter().map(|t| t.name.as_str()).collect::<Vec<_>>(), ["echo"]);
        assert_eq!(call_tool(config.clone(), "echo".into(), json!({})).await.unwrap(), "hello from stdio");
        disconnect(&config.id).await;
        let _ = std::fs::remove_file(path);
    }

    /// A Streamable HTTP server that answers with JSON, or with an event stream, and keeps a session.
    #[tokio::test]
    async fn talks_to_an_http_server() {
        let _turn = POLICY_LOCK.lock().await;
        allow();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let mut seen_session = false;
            loop {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut buffer = vec![0u8; 65536];
                let mut read = 0;
                // Headers, then the body by Content-Length.
                let request = loop {
                    read += socket.read(&mut buffer[read..]).await.unwrap();
                    let text = String::from_utf8_lossy(&buffer[..read]).to_string();
                    if let Some(end) = text.find("\r\n\r\n") {
                        let length: usize = text.lines().find_map(|l| l.to_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse().unwrap())).unwrap_or(0);
                        if read >= end + 4 + length {
                            break text;
                        }
                    }
                };
                let lower = request.to_lowercase();
                if lower.contains("mcp-session-id: s1") {
                    seen_session = true;
                }
                let body_start = request.find("\r\n\r\n").unwrap() + 4;
                let message: Value = serde_json::from_str(&request[body_start..]).unwrap();
                let id = message["id"].clone();
                let (kind, body, extra) = match message["method"].as_str().unwrap() {
                    "initialize" => ("application/json", json!({ "jsonrpc": "2.0", "id": id, "result": { "protocolVersion": PROTOCOL_VERSION } }).to_string(), "Mcp-Session-Id: s1\r\n"),
                    "notifications/initialized" => ("application/json", String::new(), ""),
                    "tools/list" => ("text/event-stream", format!("event: message\ndata: {}\n\n", json!({ "jsonrpc": "2.0", "id": id, "result": { "tools": [{ "name": "web_search_exa", "inputSchema": { "type": "object" } }] } })), ""),
                    _ => ("application/json", json!({ "jsonrpc": "2.0", "id": id, "result": { "content": [{ "type": "text", "text": format!("session kept: {seen_session}") }] } }).to_string(), ""),
                };
                let status = if body.is_empty() { "202 Accepted" } else { "200 OK" };
                let response = format!("HTTP/1.1 {status}\r\nContent-Type: {kind}\r\n{extra}Content-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                socket.write_all(response.as_bytes()).await.unwrap();
            }
        });
        let config = ServerConfig { id: "http-test".into(), transport: "http".into(), url: format!("http://{address}/mcp"), headers: "x-api-key: k".into(), ..Default::default() };
        let tools = list_tools(config.clone()).await.unwrap();
        assert_eq!(tools[0].name, "web_search_exa");
        assert_eq!(call_tool(config.clone(), "web_search_exa".into(), json!({ "query": "x" })).await.unwrap(), "session kept: true");
        disconnect(&config.id).await;
        server.abort();
    }
}
