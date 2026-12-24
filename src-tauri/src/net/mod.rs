//! Everything that leaves this computer. Off until the player turns it on in
//! Settings; the frontend passes that choice on with `set_policy`, and every
//! function here checks it again. The exception is `download`, for models
//! and engines, which only runs when the player presses Download.

pub mod commons;
pub mod download;
mod page;
mod search;
mod youtube;

pub use page::{fetch_page, Page};
pub use search::{search, SearchResult};
pub use youtube::{search_videos, transcript};

use reqwest::header::LOCATION;
use serde::Deserialize;
use std::net::IpAddr;
use std::sync::RwLock;
use std::time::Duration;
use url::{Host, Url};

#[derive(Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Policy {
    pub web: bool,
    pub youtube: bool,
    /// Where searches go: "exa" (the default; DuckDuckGo until there is a
    /// key), "searxng" or "duckduckgo".
    #[serde(default)]
    pub search_provider: String,
    #[serde(default)]
    pub exa_api_key: String,
    /// Base URL of the player's own SearXNG server.
    pub searxng_url: String,
    /// Tools from MCP servers the player added.
    #[serde(default)]
    pub mcp: bool,
}

static POLICY: RwLock<Option<Policy>> = RwLock::new(None);

pub fn set_policy(policy: Policy) {
    *POLICY.write().unwrap_or_else(|e| e.into_inner()) = Some(policy);
}

fn policy() -> Policy {
    POLICY.read().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_default()
}

pub(crate) fn require(allowed: impl Fn(&Policy) -> bool, what: &str) -> Result<Policy, String> {
    let policy = policy();
    if allowed(&policy) {
        Ok(policy)
    } else {
        Err(format!("{what} is turned off. It can be allowed in Settings > Network."))
    }
}

const USER_AGENT: &str = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
const MAX_BYTES: usize = 4 * 1024 * 1024;
const MAX_REDIRECTS: usize = 5;

/// Not this computer, not the local network. A web page could otherwise talk
/// the model into reading the router, ComfyUI or the model server.
fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [a, b, ..] = ip.octets();
            !(ip.is_private()
                || ip.is_loopback()
                || ip.is_link_local()
                || ip.is_broadcast()
                || ip.is_documentation()
                || ip.is_unspecified()
                || ip.is_multicast()
                || a == 0
                || a >= 240
                || (a == 100 && (64..128).contains(&b))
                || (a == 198 && (18..20).contains(&b)))
        }
        IpAddr::V6(ip) => match ip.to_ipv4_mapped() {
            Some(mapped) => is_public(IpAddr::V4(mapped)),
            None => {
                let first = ip.segments()[0];
                !(ip.is_loopback()
                    || ip.is_unspecified()
                    || ip.is_multicast()
                    || (first & 0xfe00) == 0xfc00
                    || (first & 0xffc0) == 0xfe80
                    // NAT64 and 6to4 can carry a private IPv4 address.
                    || first == 0x64
                    || first == 0x2002)
            }
        },
    }
}

/// Resolves the host once and connects to exactly what was checked.
async fn public_client(url: &Url) -> Result<reqwest::Client, String> {
    if !matches!(url.scheme(), "http" | "https") {
        return Err(format!("Only web addresses can be opened, not {}", url.scheme()));
    }
    let port = url.port_or_known_default().unwrap_or(443);
    let (name, addresses) = match url.host() {
        Some(Host::Domain(name)) => {
            let found = tokio::net::lookup_host((name, port)).await.map_err(|e| format!("Couldn't find {name}: {e}"))?;
            (name.to_string(), found.collect::<Vec<_>>())
        }
        Some(Host::Ipv4(ip)) => (ip.to_string(), vec![(IpAddr::V4(ip), port).into()]),
        Some(Host::Ipv6(ip)) => (ip.to_string(), vec![(IpAddr::V6(ip), port).into()]),
        None => return Err(format!("{url} has no host")),
    };
    if addresses.is_empty() || !addresses.iter().all(|address| is_public(address.ip())) {
        return Err(format!("{name} is on this computer or the local network, which is not allowed"));
    }
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(25))
        .no_proxy()
        .resolve_to_addrs(&name, &addresses)
        .build()
        .map_err(|e| e.to_string())
}

/// GETs a public address, checking every redirect. Returns the final address,
/// content type and body.
async fn get(address: &str) -> Result<(Url, String, Vec<u8>), String> {
    let mut url = Url::parse(address).map_err(|e| format!("{address} is not a web address: {e}"))?;
    for _ in 0..=MAX_REDIRECTS {
        let mut response = public_client(&url)
            .await?
            .get(url.clone())
            .header("Accept-Language", "en;q=0.9,ja;q=0.8")
            .send()
            .await
            .map_err(|e| format!("Couldn't open {url}: {e}"))?;
        if response.status().is_redirection() {
            let target = response.headers().get(LOCATION).and_then(|v| v.to_str().ok()).unwrap_or("");
            url = url.join(target).map_err(|e| format!("{url} redirects to nowhere: {e}"))?;
            continue;
        }
        if !response.status().is_success() {
            return Err(format!("{url} answered {}", response.status()));
        }
        let header = response.headers().get("content-type").and_then(|v| v.to_str().ok());
        let content_type = header.unwrap_or("text/html").to_lowercase();
        let mut body = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|e| format!("Couldn't read {url}: {e}"))? {
            body.extend_from_slice(&chunk);
            if body.len() > MAX_BYTES {
                return Err(format!("{url} is too large"));
            }
        }
        return Ok((url, content_type, body));
    }
    Err(format!("{address} redirects too often"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_private_addresses() {
        for ip in ["127.0.0.1", "192.168.1.1", "10.1.2.3", "172.20.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"] {
            assert!(!is_public(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["1.1.1.1", "172.32.0.1", "2606:4700::1111"] {
            assert!(is_public(ip.parse().unwrap()), "{ip}");
        }
    }

    #[tokio::test]
    async fn refuses_local_addresses_and_other_schemes() {
        for address in ["http://127.0.0.1:8188/", "http://localhost:8080/", "http://[::1]/", "http://2130706433/", "file:///etc/passwd", "nonsense"] {
            assert!(get(address).await.is_err(), "{address}");
        }
    }

    #[test]
    fn is_off_by_default() {
        assert!(!Policy::default().web && !Policy::default().youtube && !Policy::default().mcp);
    }
}
