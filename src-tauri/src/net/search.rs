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
    let mut results = if policy.searxng_url.trim().is_empty() {
        let url = Url::parse_with_params("https://html.duckduckgo.com/html/", [("q", query)]).map_err(|e| e.to_string())?;
        let (_, _, body) = get(url.as_str()).await?;
        parse_duckduckgo(&String::from_utf8_lossy(&body))?
    } else {
        searxng(&policy.searxng_url, query).await?
    };
    results.truncate(count);
    Ok(results)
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

    ///   cargo test live_web -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "goes online"]
    async fn live_web() {
        super::super::set_policy(super::super::Policy { web: true, youtube: true, searxng_url: String::new() });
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
