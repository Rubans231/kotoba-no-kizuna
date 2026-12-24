//! Models the app can download, and presets of them for each kind of
//! computer, like the graphics settings of a game. Each file is pinned to a
//! commit and checked against its SHA-256 (net::download).

use super::hardware::Hardware;
use crate::engines::Engine;
use serde::Serialize;

#[derive(Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CatalogModel {
    pub id: &'static str,
    pub engine: Engine,
    pub name: &'static str,
    /// Hugging Face repository and the commit it is pinned to.
    pub repo: &'static str,
    pub commit: &'static str,
    pub file: &'static str,
    pub bytes: u64,
    pub sha256: &'static str,
}

impl CatalogModel {
    pub fn url(&self) -> String {
        format!("https://huggingface.co/{}/resolve/{}/{}", self.repo, self.commit, self.file)
    }
}

pub const MODELS: &[CatalogModel] = &[
    // Language models: Gemma 4, whose chat template and JSON grammar the app is built around.
    CatalogModel {
        id: "gemma-4-e2b",
        engine: Engine::Llm,
        name: "Gemma 4 E2B, 4-bit",
        repo: "ggml-org/gemma-4-E2B-it-GGUF",
        commit: "2a8538c2e2d4687953a86c422c7c623cfd022880",
        file: "gemma-4-E2B-it-Q4_0.gguf",
        bytes: 2_841_481_184,
        sha256: "8e30dff3ac4c8434c49a7036fa15564bdbb6044e42bf04550bf1a096ad7e6a52",
    },
    CatalogModel {
        id: "gemma-4-e4b",
        engine: Engine::Llm,
        name: "Gemma 4 E4B, 4-bit",
        repo: "ggml-org/gemma-4-E4B-it-GGUF",
        commit: "8903cb408c7df39cde2ed15fac397e6d7be92951",
        file: "gemma-4-E4B-it-Q4_0.gguf",
        bytes: 4_590_807_392,
        sha256: "a555b900214b477d8880e7832e0b8925e139b0159640036b09fe472b6f2097f2",
    },
    CatalogModel {
        id: "gemma-4-12b",
        engine: Engine::Llm,
        name: "Gemma 4 12B, 4-bit (QAT)",
        repo: "google/gemma-4-12B-it-qat-q4_0-gguf",
        commit: "29d097773436b69ff9feafd636ab4cf873786537",
        file: "gemma-4-12b-it-qat-q4_0.gguf",
        bytes: 6_975_879_296,
        sha256: "93567e57a8fe10b23569b9d9ec38cd005deedf71e29477c421a4b83f418a538b",
    },
    CatalogModel {
        id: "gemma-4-26b-a4b",
        engine: Engine::Llm,
        name: "Gemma 4 26B-A4B, 4-bit (QAT)",
        repo: "google/gemma-4-26B-A4B-it-qat-q4_0-gguf",
        commit: "d1c082be9cf3c8a514acf63b8761f4b41935842e",
        file: "gemma-4-26B_q4_0-it.gguf",
        bytes: 14_439_363_584,
        sha256: "3eca3b8f6d7baf218a7dd6bba5fb59a56ee25fe2d567b6f5f589b4f697eca51d",
    },
    // Voices. The 0.6B has the same nine speakers, but ignores how a line is to be said.
    CatalogModel {
        id: "qwen3-tts-0.6b",
        engine: Engine::Voice,
        name: "Qwen3-TTS 0.6B, 6-bit",
        repo: "sakasegawa/Qwen3-TTS-12Hz-0.6B-CustomVoice-GGUF",
        commit: "fd9df9364613a92a86b4137074bc281204823033",
        file: "Qwen3-TTS-12Hz-0.6B-CustomVoice-Q6_K.gguf",
        bytes: 994_183_424,
        sha256: "417a2e42aaa992cc1d3eb8aad48fe5bafa78af0c3eaeccc0d8c068a20d4045c5",
    },
    CatalogModel {
        id: "qwen3-tts-1.7b-q4",
        engine: Engine::Voice,
        name: "Qwen3-TTS 1.7B, 4-bit",
        repo: "sakasegawa/Qwen3-TTS-12Hz-1.7B-CustomVoice-GGUF",
        commit: "a72e6c6575d67652488cdffc1c863215a9899978",
        file: "Qwen3-TTS-12Hz-1.7B-CustomVoice-Q4_K.gguf",
        bytes: 1_329_512_960,
        sha256: "d643b25ffa11e7c9687aae50d21b5a47076c4f5642c5e6b957f101a98024cc74",
    },
    CatalogModel {
        id: "qwen3-tts-1.7b",
        engine: Engine::Voice,
        name: "Qwen3-TTS 1.7B, 6-bit",
        repo: "sakasegawa/Qwen3-TTS-12Hz-1.7B-CustomVoice-GGUF",
        commit: "a72e6c6575d67652488cdffc1c863215a9899978",
        file: "Qwen3-TTS-12Hz-1.7B-CustomVoice-Q6_K.gguf",
        bytes: 1_823_619_584,
        sha256: "c4f49f4a1d2e15f5649a1e2f6af95e359f97088313a0c832a9d894f9aac44c51",
    },
    CatalogModel {
        id: "qwen3-tts-1.7b-q8",
        engine: Engine::Voice,
        name: "Qwen3-TTS 1.7B, 8-bit",
        repo: "sakasegawa/Qwen3-TTS-12Hz-1.7B-CustomVoice-GGUF",
        commit: "a72e6c6575d67652488cdffc1c863215a9899978",
        file: "Qwen3-TTS-12Hz-1.7B-CustomVoice-Q8_0.gguf",
        bytes: 2_287_780_352,
        sha256: "1bc0ef69547c003507b6536639a6080c8856382f4d0963b15d4475528330592d",
    },
    // Speech recognition, always on the processor. Cohere Transcribe understands learners'
    // Japanese best and never mistakes it for Chinese; Qwen3-ASR knows 30 languages to its 14.
    CatalogModel {
        id: "cohere-transcribe-nano",
        engine: Engine::Hearing,
        name: "Cohere Transcribe 2.0 nano, 6-bit",
        repo: "sakasegawa/cohere-transcribe-2.0-nano-GGUF",
        commit: "4155e4a616703c5ca9c62e75b3fb73c12abaaecf",
        file: "cohere-transcribe-456M-v2.0-Q6_K.gguf",
        bytes: 383_467_008,
        sha256: "c1e78a7e01e811501870e8290df9eea3ab6c7de59826e6e3bb7399cab995bd63",
    },
    CatalogModel {
        id: "cohere-transcribe",
        engine: Engine::Hearing,
        name: "Cohere Transcribe 2.0, 4-bit",
        repo: "sakasegawa/cohere-transcribe-2.0-GGUF",
        commit: "2216e3e003943341daeebb0bdcd82cf9f749c188",
        file: "cohere-transcribe-2.1B-v2.0-Q4_K.gguf",
        bytes: 1_223_161_888,
        sha256: "f211ccfaa8babe6765906848b49d4e348d40f7132cae4634ba68664f440615c2",
    },
    CatalogModel {
        id: "qwen3-asr-0.6b",
        engine: Engine::Hearing,
        name: "Qwen3-ASR 0.6B, 8-bit (30 languages)",
        repo: "sakasegawa/Qwen3-ASR-0.6B-GGUF",
        commit: "e6744a19008a6296a361d58868077101e85d210b",
        file: "Qwen3-ASR-0.6B-Q8_0.gguf",
        bytes: 841_502_336,
        sha256: "416e10c15b4a3d9002bd337d18fc450233fdf68502b6e10d1379d2789838afd0",
    },
    CatalogModel {
        id: "qwen3-asr-1.7b",
        engine: Engine::Hearing,
        name: "Qwen3-ASR 1.7B, 6-bit (30 languages)",
        repo: "sakasegawa/Qwen3-ASR-1.7B-GGUF",
        commit: "0403ffb5f8dd48f1e8b8dfc21544a9f4ae98dee5",
        file: "Qwen3-ASR-1.7B-Q6_K.gguf",
        bytes: 1_683_632_800,
        sha256: "2a05df6866d3e033ca3ca2bc8f9573abf57b431328e85ccc40eb367e93bdc987",
    },
];

pub fn model(id: &str) -> Option<&'static CatalogModel> {
    MODELS.iter().find(|model| model.id == id)
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, PartialOrd)]
#[serde(rename_all = "lowercase")]
pub enum Tier {
    Low,
    Medium,
    High,
    Ultra,
}

#[derive(Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub tier: Tier,
    /// Memory for models, in MiB, from which it fits: see Hardware::model_memory_mb.
    pub from_mb: u64,
    pub llm: &'static str,
    /// Tokens of conversation the language model keeps.
    pub context: u32,
    pub voice: &'static str,
    pub hearing: &'static str,
    /// Whether ComfyUI is installed for character art.
    pub art: bool,
}

impl Preset {
    pub fn download_bytes(&self) -> u64 {
        [self.llm, self.voice, self.hearing].iter().filter_map(|id| model(id)).map(|m| m.bytes).sum()
    }
}

/// Least first.
pub const PRESETS: [Preset; 4] = [
    Preset { tier: Tier::Low, from_mb: 0, llm: "gemma-4-e2b", context: 8192, voice: "qwen3-tts-0.6b", hearing: "cohere-transcribe-nano", art: false },
    Preset { tier: Tier::Medium, from_mb: 5_500, llm: "gemma-4-e4b", context: 16_384, voice: "qwen3-tts-1.7b-q4", hearing: "cohere-transcribe", art: false },
    Preset { tier: Tier::High, from_mb: 10_000, llm: "gemma-4-12b", context: 16_384, voice: "qwen3-tts-1.7b", hearing: "cohere-transcribe", art: true },
    Preset { tier: Tier::Ultra, from_mb: 15_000, llm: "gemma-4-26b-a4b", context: 32_768, voice: "qwen3-tts-1.7b-q8", hearing: "cohere-transcribe", art: true },
];

/// About what ComfyUI, its Python and the Anima models take on disk.
pub const ART_BYTES: u64 = 15_000_000_000;

/// The best preset that fits the memory, and the disk with some room to spare.
pub fn recommend(hardware: &Hardware) -> Tier {
    let memory = hardware.model_memory_mb();
    let fits_disk = |preset: &Preset| {
        let needed = preset.download_bytes() + if preset.art { ART_BYTES } else { 0 } + 2_000_000_000;
        hardware.disk_free_mb.is_none_or(|free| free * 1_048_576 >= needed)
    };
    PRESETS.iter().rev().find(|preset| memory >= preset.from_mb && fits_disk(preset)).map_or(Tier::Low, |preset| preset.tier)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::hardware::Gpu;

    fn computer(gpu_mb: Option<u64>, disk_free_mb: u64) -> Hardware {
        let gpus = gpu_mb.map(|memory_mb| Gpu { name: "card".into(), memory_mb, unified: false }).into_iter().collect();
        Hardware { gpus, memory_mb: 32_000, threads: 8, disk_free_mb: Some(disk_free_mb) }
    }

    #[test]
    fn every_preset_names_models_of_the_right_kind() {
        for preset in PRESETS {
            for (id, engine) in [(preset.llm, Engine::Llm), (preset.voice, Engine::Voice), (preset.hearing, Engine::Hearing)] {
                assert_eq!(model(id).map(|m| m.engine), Some(engine), "{id}");
            }
        }
        let ids: std::collections::HashSet<_> = MODELS.iter().map(|m| m.id).collect();
        assert_eq!(ids.len(), MODELS.len(), "IDs are unique");
        assert!(MODELS.iter().all(|m| m.sha256.len() == 64 && m.commit.len() == 40));
    }

    #[test]
    fn recommends_by_memory_and_disk() {
        assert_eq!(recommend(&computer(None, 100_000)), Tier::Low);
        assert_eq!(recommend(&computer(Some(8_192), 100_000)), Tier::Medium);
        assert_eq!(recommend(&computer(Some(11_933), 100_000)), Tier::High);
        assert_eq!(recommend(&computer(Some(24_576), 100_000)), Tier::Ultra);
        // High needs room for the art, too.
        assert_eq!(recommend(&computer(Some(11_933), 20_000)), Tier::Medium);
    }
}
