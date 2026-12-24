use super::{get, require};
use scraper::{Html, Selector};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use url::Url;

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct SearchResult {
    pub title: String,
    pub url: String,
    #[serde(default, alias = "content")]
    pub snippet: String,
}

pub async fn search(query: &str, count: usize) -> Result<Vec<SearchResult>, String> {
    let policy = require(|p| p.web, "Searching the web")?;
    let mut results = match provider(&policy) {
        Provider::Exa => match exa(policy.exa_api_key.trim(), query, count).await {
            Ok(results) => results,
            // Out of allowance, too many at once, or down: the search still happens.
            Err(ExaError::Unavailable(why)) => {
                eprintln!("[search] Exa: {why}; searching with DuckDuckGo instead");
                duckduckgo(query).await?
            }
            Err(ExaError::Refused(why)) => return Err(why),
        },
        Provider::SearXng => searxng(&policy.searxng_url, query).await?,
        Provider::DuckDuckGo => duckduckgo(query).await?,
    };
    results.truncate(count);
    Ok(results)
}

#[derive(Debug, PartialEq)]
enum Provider {
    Exa,
    SearXng,
    DuckDuckGo,
}

/// Exa unless another was chosen; without a key, DuckDuckGo. A SearXNG
/// address from before there was a choice still counts. Pure.
fn provider(policy: &super::Policy) -> Provider {
    let searxng = !policy.searxng_url.trim().is_empty();
    match policy.search_provider.as_str() {
        "duckduckgo" => Provider::DuckDuckGo,
        "searxng" if searxng => Provider::SearXng,
        "searxng" => Provider::DuckDuckGo,
        "" if searxng => Provider::SearXng,
        _ if policy.exa_api_key.trim().is_empty() => Provider::DuckDuckGo,
        _ => Provider::Exa,
    }
}

async fn duckduckgo(query: &str) -> Result<Vec<SearchResult>, String> {
    let url = Url::parse_with_params("https://html.duckduckgo.com/html/", [("q", query)]).map_err(|e| e.to_string())?;
    let (_, _, body) = get(url.as_str()).await?;
    parse_duckduckgo(&String::from_utf8_lossy(&body))
}

#[derive(Debug)]
enum ExaError {
    /// The key is wrong: the player has to fix it.
    Refused(String),
    /// Anything else: another engine can do it.
    Unavailable(String),
}

const EXA_URL: &str = "https://api.exa.ai/search";

/// Exa's search API, with the most relevant sentences of each page as the
/// extract, which saves a small model reading whole pages.
async fn exa(key: &str, query: &str, count: usize) -> Result<Vec<SearchResult>, ExaError> {
    let body = serde_json::json!({
        "query": query,
        "numResults": count.clamp(1, 10),
        "type": "auto",
        "contents": { "highlights": { "numSentences": 3, "highlightsPerUrl": 2 } },
    });
    let response = reqwest::Client::new()
        .post(EXA_URL)
        .header("x-api-key", key)
        .json(&body)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| ExaError::Unavailable(format!("couldn't reach it: {e}")))?;
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return Err(ExaError::Refused(format!("Exa refused the API key ({status}). Check it in Settings > Network.")));
    }
    if !status.is_success() {
        return Err(ExaError::Unavailable(format!("it answered {status}")));
    }
    let answer: serde_json::Value = response.json().await.map_err(|e| ExaError::Unavailable(format!("unreadable answer: {e}")))?;
    Ok(parse_exa(&answer))
}

/// Exa's answer as search results. Pure.
fn parse_exa(answer: &serde_json::Value) -> Vec<SearchResult> {
    let clean = |text: &str| text.split_whitespace().collect::<Vec<_>>().join(" ");
    let results = answer.get("results").and_then(|r| r.as_array()).cloned().unwrap_or_default();
    results
        .iter()
        .filter_map(|result| {
            let url = result.get("url")?.as_str()?.to_string();
            let title = result.get("title").and_then(|t| t.as_str()).map(clean).filter(|t| !t.is_empty()).unwrap_or_else(|| url.clone());
            let highlights: Vec<String> = result
                .get("highlights")
                .and_then(|h| h.as_array())
                .map(|h| h.iter().filter_map(|s| s.as_str()).map(clean).collect())
                .unwrap_or_default();
            let snippet = if highlights.is_empty() {
                ["summary", "text"].iter().find_map(|field| result.get(*field).and_then(|t| t.as_str())).map(clean).unwrap_or_default()
            } else {
                highlights.join(" … ")
            };
            Some(SearchResult { title, url, snippet })
        })
        .collect()
}

/// The player's own server, so it may be on the local network. Its settings
/// must allow the `json` format.
async fn searxng(base: &str, query: &str) -> Result<Vec<SearchResult>, String> {
    #[derive(Deserialize)]
    struct Answer {
        results: Vec<SearchResult>,
    }
    let url = format!("{}/search", base.trim().trim_end_matches('/'));
    let response = reqwest::Client::new()
        .get(&url)
        .query(&[("q", query), ("format", "json")])
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| format!("Couldn't reach SearXNG at {url}: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("SearXNG answered {}. Its settings must allow the json format.", response.status()));
    }
    Ok(response.json::<Answer>().await.map_err(|e| format!("Couldn't read SearXNG's answer: {e}"))?.results)
}

fn parse_duckduckgo(html: &str) -> Result<Vec<SearchResult>, String> {
    let document = Html::parse_document(html);
    let select = |selector: &str| Selector::parse(selector).expect("valid selector");
    let clean = |text: String| text.split_whitespace().collect::<Vec<_>>().join(" ");
    let results: Vec<SearchResult> = document
        .select(&select(".result:not(.result--ad)"))
        .filter_map(|result| {
            let link = result.select(&select("a.result__a")).next()?;
            let snippet = result.select(&select(".result__snippet")).next();
            Some(SearchResult {
                title: clean(link.text().collect()),
                url: target(link.value().attr("href")?)?,
                snippet: snippet.map(|s| clean(s.text().collect())).unwrap_or_default(),
            })
        })
        .collect();
    if results.is_empty() && document.select(&select(".no-results")).next().is_none() {
        return Err("DuckDuckGo didn't answer the search, probably because there were too many. Try again in a few minutes, or set up a SearXNG server in Settings > Network.".to_string());
    }
    Ok(results)
}

/// DuckDuckGo links go through its own redirect.
fn target(href: &str) -> Option<String> {
    let url = Url::parse("https://duckduckgo.com").ok()?.join(href).ok()?;
    match url.query_pairs().find(|(name, _)| name == "uddg") {
        Some((_, address)) => Some(address.to_string()),
        None => (url.host_str() != Some("duckduckgo.com")).then(|| url.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_duckduckgo_results() {
        let html = r#"<div class="result result--ad"><a class="result__a" href="https://ad.example/">Ad</a></div>
            <div class="result"><h2><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FCat&amp;rut=1">The  <b>Cat</b></a></h2>
            <a class="result__snippet">A small <b>cat</b>.</a></div>"#;
        let expected = SearchResult { title: "The Cat".into(), url: "https://en.wikipedia.org/wiki/Cat".into(), snippet: "A small cat.".into() };
        assert_eq!(parse_duckduckgo(html).unwrap(), [expected]);
        assert!(parse_duckduckgo("<p>challenge</p>").is_err());
        assert_eq!(parse_duckduckgo("<div class='no-results'></div>").unwrap(), []);
    }

    #[test]
    fn chooses_where_to_search() {
        let with = |provider: &str, key: &str, searxng: &str| {
            provider_of(super::super::Policy { search_provider: provider.into(), exa_api_key: key.into(), searxng_url: searxng.into(), ..Default::default() })
        };
        fn provider_of(policy: super::super::Policy) -> Provider {
            provider(&policy)
        }
        assert_eq!(with("exa", "k", ""), Provider::Exa);
        assert_eq!(with("exa", " ", ""), Provider::DuckDuckGo);
        assert_eq!(with("exa", "k", "http://localhost:8888"), Provider::Exa);
        assert_eq!(with("searxng", "k", "http://localhost:8888"), Provider::SearXng);
        assert_eq!(with("searxng", "", ""), Provider::DuckDuckGo);
        assert_eq!(with("duckduckgo", "k", ""), Provider::DuckDuckGo);
        // Saved before there was a choice.
        assert_eq!(with("", "", "http://localhost:8888"), Provider::SearXng);
        assert_eq!(with("", "", ""), Provider::DuckDuckGo);
    }

    #[test]
    fn reads_exa_results() {
        let answer = serde_json::json!({ "results": [
            { "title": "Amoeba -  Wikipedia", "url": "https://en.wikipedia.org/wiki/Amoeba", "highlights": ["An amoeba is a  single cell.", "It moves with pseudopods."] },
            { "title": null, "url": "https://example.org/a", "text": "Plain text." },
            { "title": "No address" }
        ]});
        let results = parse_exa(&answer);
        assert_eq!(results.len(), 2);
        assert_eq!(results[0].title, "Amoeba - Wikipedia");
        assert_eq!(results[0].snippet, "An amoeba is a single cell. … It moves with pseudopods.");
        assert_eq!(results[1], SearchResult { title: "https://example.org/a".into(), url: "https://example.org/a".into(), snippet: "Plain text.".into() });
        assert!(parse_exa(&serde_json::json!({ "error": "x" })).is_empty());
    }

    ///   EXA_API_KEY=... cargo test live_exa -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "goes online, needs a key"]
    async fn live_exa() {
        let key = std::env::var("EXA_API_KEY").expect("EXA_API_KEY");
        let results = exa(&key, "Bayes theorem", 3).await.unwrap();
        println!("{results:#?}");
        assert!(!results.is_empty());
    }

    ///   cargo test live_web -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "goes online"]
    async fn live_web() {
        super::super::set_policy(super::super::Policy { web: true, youtube: true, ..Default::default() });
        let results = search("Bayes theorem", 3).await.unwrap();
        println!("{results:#?}");
        let page = crate::net::fetch_page("https://en.wikipedia.org/wiki/Bayes%27_theorem").await.unwrap();
        println!("{}: {} characters\n{}", page.title, page.text.len(), page.text.chars().take(600).collect::<String>());
        assert!(page.text.contains("conditional probability"));
        let videos = crate::net::search_videos("bayes theorem explained", 2).await.unwrap();
        println!("{videos:#?}");
        let transcript = crate::net::transcript(&videos[0].url, "en").await.unwrap();
        println!("{}: {}", transcript.title, transcript.text.chars().take(400).collect::<String>());
        assert!(transcript.text.len() > 500);
    }
}
