use flate2::read::GzDecoder;
use serde::Serialize;
use std::io::Read;
use std::sync::OnceLock;

/// JMdict, built by scripts/build-dictionary.py: one line per way of writing a
/// word, sorted by it as bytes.
static COMPRESSED: &[u8] = include_bytes!("../../resources/jmdict.tsv.gz");

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DictionaryEntry {
    /// How the word is usually written.
    pub form: String,
    pub reading: String,
    pub word_class: String,
    pub senses: Vec<String>,
}

struct Dictionary {
    text: String,
    /// Where each line starts.
    lines: Vec<u32>,
}

impl Dictionary {
    fn line(&self, index: usize) -> &str {
        let start = self.lines[index] as usize;
        let end = self.lines.get(index + 1).map_or(self.text.len(), |&next| next as usize);
        self.text[start..end].trim_end_matches('\n')
    }

    fn key(&self, index: usize) -> &str {
        self.line(index).split('\t').next().unwrap_or("")
    }
}

/// Unpacked on first use.
fn dictionary() -> &'static Dictionary {
    static DICTIONARY: OnceLock<Dictionary> = OnceLock::new();
    DICTIONARY.get_or_init(|| {
        let mut text = String::new();
        GzDecoder::new(COMPRESSED).read_to_string(&mut text).expect("the bundled dictionary is readable");
        let starts = text.match_indices('\n').map(|(i, _)| i as u32 + 1).filter(|&i| (i as usize) < text.len());
        let lines = std::iter::once(0).chain(starts).collect();
        Dictionary { text, lines }
    })
}

/// Every entry written or read like `word`, most likely first.
pub fn look_up(word: &str) -> Vec<DictionaryEntry> {
    let dictionary = dictionary();
    let (mut low, mut high) = (0, dictionary.lines.len());
    while low < high {
        let middle = (low + high) / 2;
        if dictionary.key(middle) < word {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    (low..dictionary.lines.len())
        .take_while(|&i| dictionary.key(i) == word)
        .filter_map(|i| {
            let mut fields = dictionary.line(i).split('\t').skip(1);
            Some(DictionaryEntry {
                form: fields.next()?.to_string(),
                reading: fields.next()?.to_string(),
                word_class: fields.next()?.to_string(),
                senses: fields.next()?.split(" | ").map(str::to_string).collect(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_words_by_kanji_and_kana() {
        let cat = look_up("猫");
        assert_eq!((cat[0].reading.as_str(), cat[0].word_class.as_str()), ("ねこ", "noun"));
        assert!(cat[0].senses[0].starts_with("cat"));
        assert!(look_up("ねこ").iter().any(|e| e.form == "猫"));
        assert!(look_up("は")[0].word_class.contains("particle"), "the particle comes before 'tooth'");
        assert_eq!(look_up("ほげほげほげ"), vec![]);
        assert_eq!(look_up(""), vec![]);
    }

    #[test]
    fn is_sorted_for_the_search() {
        let dictionary = dictionary();
        assert!((1..dictionary.lines.len()).all(|i| dictionary.key(i - 1) <= dictionary.key(i)));
    }
}
