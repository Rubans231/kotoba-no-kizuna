//! Real photographs for things that are hard to draw (an amoeba, a volcano's
//! cross-section, a famous building), from Wikimedia Commons: freely licensed,
//! with the author and licence to credit. Only with the web allowed in
//! Settings > Network, like everything in `net`.

use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Photo {
    /// Where the picture was saved.
    pub path: String,
    /// "Photo: <author>, <licence>, Wikimedia Commons": shown with it.
    pub credit: String,
    /// Its page on Commons.
    pub source: String,
}

/// What a search found, before it is downloaded.
#[derive(Debug, PartialEq)]
pub struct Found {
    pub image_url: String,
    pub credit: String,
    pub source: String,
}

const API: &str = "https://commons.wikimedia.org/w/api.php";
/// Only pictures from Wikimedia's own servers are downloaded.
const IMAGE_HOST: &str = "upload.wikimedia.org";

pub fn search_url(query: &str) -> String {
    let mut url = url::Url::parse(API).expect("a fixed address");
    url.query_pairs_mut()
        .append_pair("action", "query")
        .append_pair("format", "json")
        .append_pair("generator", "search")
        .append_pair("gsrnamespace", "6")
        .append_pair("gsrsearch", &format!("{query} filetype:bitmap"))
        .append_pair("gsrlimit", "8")
        .append_pair("prop", "imageinfo")
        .append_pair("iiprop", "url|mime|extmetadata")
        .append_pair("iiurlwidth", "1024");
    url.into()
}

fn without_tags(html: &str) -> String {
    let mut out = String::new();
    let mut inside = false;
    for c in html.chars() {
        match c {
            '<' => inside = true,
            '>' => inside = false,
            c if !inside => out.push(c),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The best picture in a Commons search answer: a JPEG or PNG from Wikimedia's
/// servers, with a licence, in the order Commons ranked them.
pub fn best(answer: &serde_json::Value) -> Option<Found> {
    let pages = answer.get("query")?.get("pages")?.as_object()?;
    let mut ranked: Vec<&serde_json::Value> = pages.values().collect();
    ranked.sort_by_key(|page| page.get("index").and_then(|i| i.as_i64()).unwrap_or(i64::MAX));
    ranked.into_iter().find_map(|page| {
        let info = page.get("imageinfo")?.get(0)?;
        let mime = info.get("mime")?.as_str()?;
        if mime != "image/jpeg" && mime != "image/png" {
            return None;
        }
        let image_url = info.get("thumburl").or_else(|| info.get("url"))?.as_str()?.to_string();
        if url::Url::parse(&image_url).ok()?.host_str()? != IMAGE_HOST {
            return None;
        }
        let meta = info.get("extmetadata");
        let field = |name: &str| meta.and_then(|m| m.get(name)).and_then(|f| f.get("value")).and_then(|v| v.as_str()).map(without_tags).filter(|v| !v.is_empty());
        let licence = field("LicenseShortName")?;
        let author = field("Artist").unwrap_or_else(|| "unknown".into());
        let source = info.get("descriptionurl").and_then(|v| v.as_str()).unwrap_or(API).to_string();
        Some(Found { image_url, credit: format!("Photo: {author}, {licence}, Wikimedia Commons"), source })
    })
}

/// Searches Commons and saves the best picture into `dir`. None if nothing fits.
pub async fn find_photo(query: &str, dir: &std::path::Path) -> Result<Option<Photo>, String> {
    super::require(|p| p.web, "Finding pictures on the web")?;
    let (_, _, body) = super::get(&search_url(query)).await?;
    let answer: serde_json::Value = serde_json::from_slice(&body).map_err(|e| format!("Wikimedia Commons answered something unreadable: {e}"))?;
    let Some(found) = best(&answer) else { return Ok(None) };
    let (url, content_type, bytes) = super::get(&found.image_url).await?;
    if url.host_str() != Some(IMAGE_HOST) || !content_type.starts_with("image/") {
        return Ok(None);
    }
    std::fs::create_dir_all(dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    let extension = if content_type.contains("png") { "png" } else { "jpg" };
    let path = dir.join(format!("{}.{extension}", uuid::Uuid::new_v4()));
    std::fs::write(&path, bytes).map_err(|e| format!("Couldn't save the picture: {e}"))?;
    Ok(Some(Photo { path: path.to_string_lossy().into_owned(), credit: found.credit, source: found.source }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn asks_commons_for_pictures_only() {
        let url = search_url("amoeba proteus");
        assert!(url.starts_with("https://commons.wikimedia.org/w/api.php?"));
        assert!(url.contains("gsrnamespace=6"));
        assert!(url.contains("amoeba+proteus+filetype%3Abitmap"));
    }

    #[test]
    fn picks_the_best_licensed_photo_from_wikimedia() {
        let answer = json!({"query": {"pages": {
            "3": {"index": 3, "imageinfo": [{"mime": "image/jpeg", "thumburl": "https://upload.wikimedia.org/c.jpg", "descriptionurl": "https://commons.wikimedia.org/wiki/File:C.jpg",
                  "extmetadata": {"LicenseShortName": {"value": "CC BY-SA 4.0"}, "Artist": {"value": "<a href=\"x\">Someone</a>"}}}]},
            "1": {"index": 1, "imageinfo": [{"mime": "image/svg+xml", "url": "https://upload.wikimedia.org/a.svg", "extmetadata": {"LicenseShortName": {"value": "CC0"}}}]},
            "2": {"index": 2, "imageinfo": [{"mime": "image/jpeg", "thumburl": "https://evil.example/b.jpg", "extmetadata": {"LicenseShortName": {"value": "CC0"}}}]},
            "4": {"index": 4, "imageinfo": [{"mime": "image/png", "thumburl": "https://upload.wikimedia.org/d.png"}]}
        }}});
        let found = best(&answer).unwrap();
        assert_eq!(found.image_url, "https://upload.wikimedia.org/c.jpg");
        assert_eq!(found.credit, "Photo: Someone, CC BY-SA 4.0, Wikimedia Commons");
        assert_eq!(found.source, "https://commons.wikimedia.org/wiki/File:C.jpg");
        assert!(best(&json!({"batchcomplete": ""})).is_none());
    }
}
