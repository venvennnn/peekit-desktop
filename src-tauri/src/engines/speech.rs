//! Speech-to-text interface (`SpeechEngine`) plus Whisper chunk deduplication & hallucination filtering.

use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpeechResultSegment {
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: String,
    pub language: Option<String>,
    pub no_speech_prob: f32,
}

pub trait SpeechEngine: Send + Sync {
    fn engine_name(&self) -> &str;
    fn model_name(&self) -> &str;
    fn used_gpu(&self) -> bool;
    fn transcribe_chunk(
        &self,
        samples_16khz_mono: &[f32],
        offset_ms: i64,
        language_hint: Option<&str>,
    ) -> Result<Vec<SpeechResultSegment>, String>;
}

/// Remove Whisper hallucinations during silence/music using no-speech score and repetition checks (Section 8).
pub fn filter_hallucinations(segments: Vec<SpeechResultSegment>) -> Vec<SpeechResultSegment> {
    segments
        .into_iter()
        .filter(|s| {
            let trimmed = s.text.trim();
            if trimmed.is_empty() || s.no_speech_prob > 0.72 {
                return false;
            }
            // Reject obvious single-word or phrase loops (e.g. "you you you you")
            let words: Vec<&str> = trimmed.split_whitespace().collect();
            if words.len() >= 6 {
                let first = words[0].to_lowercase();
                let repeats = words.iter().filter(|w| w.to_lowercase() == first).count();
                if repeats as f32 / words.len() as f32 >= 0.75 {
                    return false;
                }
            }
            true
        })
        .collect()
}

/// Remove duplicated trailing/leading words when joining overlapping 30-second audio chunks (Section 8).
pub fn join_overlapping_text(prev: &str, next: &str) -> String {
    let p_words: Vec<&str> = prev.split_whitespace().collect();
    let n_words: Vec<&str> = next.split_whitespace().collect();
    let max_overlap = p_words.len().min(n_words.len()).min(12);

    for k in (1..=max_overlap).rev() {
        let tail_matches = (0..k).all(|i| {
            p_words[p_words.len() - k + i].eq_ignore_ascii_case(n_words[i])
        });
        if tail_matches {
            return format!("{} {}", p_words.join(" "), n_words[k..].join(" "))
                .trim()
                .to_string();
        }
    }

    format!("{} {}", prev.trim(), next.trim()).trim().to_string()
}

/// Default loader locating the bundled quantized whisper.cpp model file.
pub fn resolve_whisper_model_path(models_dir: &Path, model_size: &str) -> std::path::PathBuf {
    let filename = match model_size {
        "small" => "ggml-small-q5_1.bin",
        _ => "ggml-base-q5_1.bin",
    };
    models_dir.join(filename)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joins_overlapping_chunk_words_without_duplication() {
        let joined = join_overlapping_text(
            "you get the deposit back within",
            "deposit back within 30 days of moving out",
        );
        assert_eq!(joined, "you get the deposit back within 30 days of moving out");
    }

    #[test]
    fn filters_silence_hallucinations_and_loops() {
        let out = filter_hallucinations(vec![
            SpeechResultSegment {
                start_ms: 0,
                end_ms: 2000,
                text: "Real spoken line".into(),
                language: Some("en".into()),
                no_speech_prob: 0.1,
            },
            SpeechResultSegment {
                start_ms: 2000,
                end_ms: 4000,
                text: "Thank you.".into(),
                language: Some("en".into()),
                no_speech_prob: 0.92,
            },
            SpeechResultSegment {
                start_ms: 4000,
                end_ms: 6000,
                text: "no no no no no no no".into(),
                language: Some("en".into()),
                no_speech_prob: 0.2,
            },
        ]);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].text, "Real spoken line");
    }
}
