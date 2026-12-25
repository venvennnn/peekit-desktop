//! Speech-to-text (`SpeechEngine`) with Whisper chunk joining and hallucination filtering.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpeechWord {
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpeechResultSegment {
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: String,
    pub language: Option<String>,
    pub no_speech_prob: f32,
    pub words: Vec<SpeechWord>,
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

pub fn filter_hallucinations(segments: Vec<SpeechResultSegment>) -> Vec<SpeechResultSegment> {
    segments
        .into_iter()
        .filter(|s| {
            let trimmed = s.text.trim();
            if trimmed.is_empty() || s.no_speech_prob > 0.72 {
                return false;
            }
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

pub fn join_overlapping_text(prev: &str, next: &str) -> String {
    let p_words: Vec<&str> = prev.split_whitespace().collect();
    let n_words: Vec<&str> = next.split_whitespace().collect();
    let max_overlap = p_words.len().min(n_words.len()).min(12);

    for k in (1..=max_overlap).rev() {
        let tail_matches = (0..k).all(|i| p_words[p_words.len() - k + i].eq_ignore_ascii_case(n_words[i]));
        if tail_matches {
            return format!("{} {}", p_words.join(" "), n_words[k..].join(" "))
                .trim()
                .to_string();
        }
    }

    format!("{} {}", prev.trim(), next.trim()).trim().to_string()
}

pub fn resolve_whisper_model_path(models_dir: &Path, model_size: &str) -> PathBuf {
    let filename = match model_size {
        "small" => "ggml-small-q5_1.bin",
        _ => "ggml-base-q5_1.bin",
    };
    models_dir.join(filename)
}

pub fn resolve_vad_model_path(models_dir: &Path) -> PathBuf {
    let a = models_dir.join("ggml-silero-v5.1.2.bin");
    if a.exists() {
        a
    } else {
        models_dir.join("ggml-silero-vad.bin")
    }
}

/// Root-mean-square of a 16 kHz mono chunk. Used with Whisper VAD to skip silence.
pub fn chunk_rms(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum: f32 = samples.iter().map(|s| s * s).sum();
    (sum / samples.len() as f32).sqrt()
}

pub fn is_silent(samples: &[f32]) -> bool {
    chunk_rms(samples) < 0.008
}

/// Move a word onto the nearest spoken audio when Whisper places it in silence.
pub fn snap_words_to_speech(segment: &mut SpeechResultSegment, samples: &[f32], offset_ms: i64) {
    if samples.is_empty() || segment.words.is_empty() {
        return;
    }
    let win = 320; // 20 ms at 16 kHz
    let mut energies = Vec::new();
    let mut i = 0;
    while i < samples.len() {
        let end = (i + win).min(samples.len());
        energies.push(chunk_rms(&samples[i..end]));
        i = end;
    }
    let peak = energies.iter().copied().fold(0.0_f32, f32::max);
    let gate = (peak * 0.18).max(0.008);
    let spoken = |ms: i64| {
        let local = ((ms - offset_ms).max(0) as usize) * 16;
        let idx = (local / win).min(energies.len().saturating_sub(1));
        energies.get(idx).copied().unwrap_or(0.0) >= gate
    };
    let onset_after = |ms: i64| {
        let start = ((ms - offset_ms).max(0) as usize) * 16;
        let limit = (start + 16_000 * 3).min(samples.len());
        let mut at = start;
        while at < limit {
            let end = (at + win).min(samples.len());
            if chunk_rms(&samples[at..end]) >= gate {
                return Some(offset_ms + (at as i64) * 1000 / 16_000);
            }
            at = end;
        }
        None
    };
    for word in &mut segment.words {
        if word.text.chars().all(|c| !c.is_alphanumeric()) {
            continue;
        }
        if !spoken(word.start_ms) {
            if let Some(onset) = onset_after(word.start_ms) {
                let shift = onset - word.start_ms;
                word.start_ms = onset;
                word.end_ms = (word.end_ms + shift).max(word.start_ms + 40);
            }
        }
    }
    if let Some(first) = segment.words.iter().find(|w| w.text.chars().any(|c| c.is_alphanumeric())) {
        segment.start_ms = first.start_ms;
    }
    if let Some(last) = segment.words.iter().rev().find(|w| w.text.chars().any(|c| c.is_alphanumeric())) {
        segment.end_ms = last.end_ms.max(segment.start_ms);
    }
}

/// Compact loudness bars for the sound wave, from real PCM.
pub fn loudness_bars(samples: &[f32], bars: usize) -> Vec<f32> {
    if samples.is_empty() || bars == 0 {
        return Vec::new();
    }
    let chunk = (samples.len() / bars).max(1);
    (0..bars)
        .map(|i| {
            let start = i * chunk;
            let end = ((i + 1) * chunk).min(samples.len());
            if start >= end {
                0.0
            } else {
                chunk_rms(&samples[start..end]).min(1.0)
            }
        })
        .collect()
}

#[cfg(feature = "whisper")]
pub struct WhisperEngine {
    ctx: whisper_rs::WhisperContext,
    model_name: String,
    used_gpu: bool,
    vad_path: Option<PathBuf>,
    threads: i32,
}

#[cfg(feature = "whisper")]
impl WhisperEngine {
    pub fn load(model_path: &Path, vad_path: Option<PathBuf>, threads: i32) -> Result<Self, String> {
        if !model_path.exists() {
            return Err(format!("Speech model missing: {}", model_path.display()));
        }
        let path = model_path.to_str().ok_or("model path is not utf-8")?;
        let want_gpu = cfg!(feature = "whisper-metal") || cfg!(feature = "whisper-vulkan");
        let mut params = whisper_rs::WhisperContextParameters::default();
        params.use_gpu(want_gpu);
        let (ctx, used_gpu) = match whisper_rs::WhisperContext::new_with_params(path, params) {
            Ok(ctx) => (ctx, want_gpu),
            Err(gpu_err) if want_gpu => {
                let mut cpu = whisper_rs::WhisperContextParameters::default();
                cpu.use_gpu(false);
                let ctx = whisper_rs::WhisperContext::new_with_params(path, cpu).map_err(|cpu_err| {
                    format!("Could not load Whisper on the graphics card ({gpu_err}) or the processor ({cpu_err})")
                })?;
                (ctx, false)
            }
            Err(e) => return Err(format!("Could not load Whisper: {e}")),
        };
        Ok(Self {
            ctx,
            model_name: model_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("whisper")
                .to_string(),
            used_gpu,
            vad_path,
            threads: threads.max(1),
        })
    }
}

#[cfg(feature = "whisper")]
impl SpeechEngine for WhisperEngine {
    fn engine_name(&self) -> &str {
        "whisper.cpp"
    }
    fn model_name(&self) -> &str {
        &self.model_name
    }
    fn used_gpu(&self) -> bool {
        self.used_gpu
    }
    fn transcribe_chunk(
        &self,
        samples_16khz_mono: &[f32],
        offset_ms: i64,
        language_hint: Option<&str>,
    ) -> Result<Vec<SpeechResultSegment>, String> {
        if samples_16khz_mono.is_empty() || is_silent(samples_16khz_mono) {
            return Ok(Vec::new());
        }
        let mut state = self.ctx.create_state().map_err(|e| e.to_string())?;
        let mut params = whisper_rs::FullParams::new(whisper_rs::SamplingStrategy::Greedy { best_of: 1 });
        params.set_n_threads(self.threads);
        params.set_print_progress(false);
        params.set_print_special(false);
        params.set_print_realtime(false);
        params.set_print_timestamps(false);
        params.set_token_timestamps(true);
        params.set_split_on_word(true);
        params.set_suppress_blank(true);
        params.set_no_speech_thold(0.6);
        match language_hint {
            Some("en") => params.set_language(Some("en")),
            Some("hi") => params.set_language(Some("hi")),
            _ => {
                // "auto" lets Whisper detect the language and keep transcribing.
                // detect_language(true) stops after detection and returns no words.
                params.set_language(Some("auto"));
            }
        }
        if let Some(vad) = &self.vad_path {
            if vad.exists() {
                if let Some(p) = vad.to_str() {
                    params.set_vad_model_path(Some(p));
                    params.enable_vad(true);
                }
            }
        }
        state
            .full(params, samples_16khz_mono)
            .map_err(|e| format!("Whisper failed: {e}"))?;

        let lang = whisper_rs::get_lang_str(state.full_lang_id_from_state()).map(|s| s.to_string());

        let mut out = Vec::new();
        for seg in state.as_iter() {
            let text = seg.to_str_lossy().unwrap_or_default().trim().to_string();
            if text.is_empty() {
                continue;
            }
            let start_ms = offset_ms + seg.start_timestamp() * 10;
            let end_ms = offset_ms + seg.end_timestamp() * 10;
            let mut words = Vec::new();
            let n_tokens = seg.n_tokens();
            for i in 0..n_tokens {
                if let Some(token) = seg.get_token(i) {
                    let w = token.to_str_lossy().unwrap_or_default().trim().to_string();
                    if w.is_empty() || w.starts_with('[') {
                        continue;
                    }
                    let td = token.token_data();
                    words.push(SpeechWord {
                        start_ms: offset_ms + td.t0 * 10,
                        end_ms: offset_ms + td.t1 * 10,
                        text: w,
                    });
                }
            }
            let mut segment = SpeechResultSegment {
                start_ms,
                end_ms,
                text,
                language: lang.clone(),
                no_speech_prob: 0.0,
                words,
            };
            snap_words_to_speech(&mut segment, samples_16khz_mono, offset_ms);
            out.push(segment);
        }
        Ok(filter_hallucinations(out))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joins_overlap_and_drops_loops() {
        assert_eq!(
            join_overlapping_text("the deposit is two", "deposit is two months"),
            "the deposit is two months"
        );
        let kept = filter_hallucinations(vec![SpeechResultSegment {
            start_ms: 0,
            end_ms: 1000,
            text: "you you you you you you".into(),
            language: None,
            no_speech_prob: 0.1,
            words: vec![],
        }]);
        assert!(kept.is_empty());
        assert!(is_silent(&[0.0; 1600]));
        assert!(!loudness_bars(&[0.2; 1600], 8).is_empty());
    }

    #[test]
    fn snaps_a_silent_word_onto_the_next_spoken_audio() {
        let mut samples = vec![0.0; 16_000];
        for s in samples.iter_mut().skip(8_000) {
            *s = 0.2;
        }
        let mut seg = SpeechResultSegment {
            start_ms: 100,
            end_ms: 400,
            text: "deposit".into(),
            language: Some("en".into()),
            no_speech_prob: 0.0,
            words: vec![SpeechWord {
                start_ms: 100,
                end_ms: 400,
                text: "deposit".into(),
            }],
        };
        snap_words_to_speech(&mut seg, &samples, 0);
        assert!(seg.words[0].start_ms >= 450 && seg.words[0].start_ms <= 560);
        assert_eq!(seg.start_ms, seg.words[0].start_ms);
    }
}
