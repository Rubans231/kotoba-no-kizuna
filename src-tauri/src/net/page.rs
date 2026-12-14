use super::{get, require};
use scraper::{ElementRef, Html, Selector};
use serde::Serialize;

#[derive(Serialize, Debug)]
pub struct Page {
    pub title: String,
    pub url: String,
    pub text: String,
}

/// Reads a web page as plain text.
pub async fn fetch_page(address: &str) -> Result<Page, String> {
    require(|p| p.web, "Opening web pages")?;
    let (url, content_type, body) = get(address).await?;
    let body = String::from_utf8_lossy(&body);
    let (title, text) = if content_type.contains("html") {
        readable(&body)
    } else if content_type.starts_with("text/") || content_type.contains("json") {
        (String::new(), body.trim().to_string())
    } else {
        return Err(format!("{url} is not a page with text ({content_type})"));
    };
    if text.is_empty() {
        return Err(format!("{url} has no text that can be read without running its scripts"));
    }
    let title = if title.is_empty() { url.to_string() } else { title };
    Ok(Page { title, url: url.to_string(), text })
}

/// Around the content, not part of it.
const CLUTTER: &[&str] = &[
    "nav", "header", "footer", "aside", "form", "script", "style", "noscript", "template", "button", "svg", "iframe", "figure",
];
const CLUTTER_CLASSES: &[&str] = &["reference", "mw-editsection", "navbox", "infobox", "sidebar", "toc", "reflist", "cookie", "comments"];
const BLOCKS: &[&str] = &["h1", "h2", "h3", "h4", "p", "li", "pre", "blockquote", "dt", "dd", "tr"];

fn is_clutter(element: &ElementRef) -> bool {
    let value = element.value();
    CLUTTER.contains(&value.name()) || value.classes().any(|class| CLUTTER_CLASSES.contains(&class)) || value.attr("hidden").is_some()
}

/// Text of an element without the clutter inside it.
fn text_of(element: ElementRef, out: &mut String) {
    for child in element.children() {
        if let Some(text) = child.value().as_text() {
            out.push_str(text);
        } else if let Some(inner) = ElementRef::wrap(child) {
            if !is_clutter(&inner) {
                text_of(inner, out);
            }
        }
    }
}

fn collect(element: ElementRef, blocks: &mut Vec<String>) {
    for child in element.children().filter_map(ElementRef::wrap) {
        if is_clutter(&child) {
            continue;
        }
        let name = child.value().name();
        if !BLOCKS.contains(&name) {
            collect(child, blocks);
            continue;
        }
        let mut text = String::new();
        text_of(child, &mut text);
        let text = if name == "pre" { text.trim().to_string() } else { text.split_whitespace().collect::<Vec<_>>().join(" ") };
        if !text.is_empty() {
            blocks.push(if name.starts_with('h') { format!("\n## {text}") } else { text });
        }
    }
}

/// The title and the main text of a page.
fn readable(html: &str) -> (String, String) {
    let document = Html::parse_document(html);
    let first = |selector: &str| document.select(&Selector::parse(selector).expect("valid selector")).next();
    let title = first("title").map(|t| t.text().collect::<String>().split_whitespace().collect::<Vec<_>>().join(" "));

    let text_in = |selector: &str| {
        let mut blocks = Vec::new();
        if let Some(element) = first(selector) {
            collect(element, &mut blocks);
        }
        blocks.join("\n").trim().to_string()
    };
    // Many pages have an <article> that is only a teaser.
    const ENOUGH: usize = 400;
    let text = ["main", "article", "[role=main]"].iter().map(|s| text_in(s)).find(|text| text.len() >= ENOUGH);
    (title.unwrap_or_default(), text.unwrap_or_else(|| text_in("body")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_text_and_drops_the_rest() {
        let html = r#"<html><head><title>On  Cats</title><style>p{}</style></head><body><nav><p>Home</p></nav>
            <article><p>Teaser</p></article>
            <div><h2>Cats<span class="mw-editsection">[edit]</span></h2><p>Cats <b>are</b>
            small<sup class="reference">[1]</sup>.</p><script>alert(1)</script><ul><li>One</li></ul></div>
            <footer><p>Contact</p></footer></body></html>"#;
        assert_eq!(readable(html), ("On Cats".to_string(), "Teaser\n\n## Cats\nCats are small.\nOne".to_string()));
    }
}
