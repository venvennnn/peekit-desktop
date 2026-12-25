//! FFmpeg / FFprobe helper wrapper (LGPL build with system H.264 encoders).
//! Uses `h264_mf` (Media Foundation) on Windows and `h264_videotoolbox` on macOS.

use crate::config::{proxy_cache_dir, PROXY_CACHE_LIMIT_BYTES};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

pub fn ffmpeg_bin() -> PathBuf {
    sidecar("ffmpeg")
}

pub fn ffprobe_bin() -> PathBuf {
    sidecar("ffprobe")
}

fn sidecar(name: &str) -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidate = dir.join(if cfg!(windows) {
                format!("{name}.exe")
            } else {
                name.to_string()
            });
            if candidate.exists() {
                return candidate;
            }
        }
    }
    PathBuf::from(name)
}

#[derive(Debug, Clone)]
pub struct MediaProbeInfo {
    pub duration_ms: i64,
    pub video_codec: Option<String>,
    pub has_audio: bool,
    pub width: i64,
    pub height: i64,
}

pub fn probe_media(path: &Path) -> Result<MediaProbeInfo, String> {
    let output = Command::new(ffprobe_bin())
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            &path.to_string_lossy(),
        ])
        .output()
        .map_err(|e| format!("ffprobe failed: {e}"))?;

    if !output.status.success() {
        return Err("UNSUPPORTED_FORMAT".into());
    }

    let val: serde_json::Value =
        serde_json::from_slice(&output.stdout).map_err(|e| e.to_string())?;

    let duration_sec = val["format"]["duration"]
        .as_str()
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);

    let mut video_codec = None;
    let mut has_audio = false;
    let mut width = 0i64;
    let mut height = 0i64;
    if let Some(streams) = val["streams"].as_array() {
        for st in streams {
            match st["codec_type"].as_str() {
                Some("video") if video_codec.is_none() => {
                    video_codec = st["codec_name"].as_str().map(String::from);
                    width = st["width"].as_i64().unwrap_or(0);
                    height = st["height"].as_i64().unwrap_or(0);
                }
                Some("audio") => has_audio = true,
                _ => {}
            }
        }
    }

    Ok(MediaProbeInfo {
        duration_ms: (duration_sec * 1000.0).round() as i64,
        video_codec,
        has_audio,
        width,
        height,
    })
}

pub fn platform_h264_encoder() -> &'static str {
    if cfg!(target_os = "macos") {
        "h264_videotoolbox"
    } else if cfg!(target_os = "windows") {
        "h264_mf"
    } else {
        // Linux is not a version 1 target. Local development uses the system encoder.
        "libx264"
    }
}

pub fn create_thumbnail(input: &Path, output_jpg: &Path, at_ms: i64) -> Result<(), String> {
    if let Some(parent) = output_jpg.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let at_sec = format!("{:.2}", (at_ms.max(0) as f64) / 1000.0);
    let status = Command::new(ffmpeg_bin())
        .args([
            "-nostdin",
            "-y",
            "-ss",
            &at_sec,
            "-i",
            &input.to_string_lossy(),
            "-frames:v",
            "1",
            "-update",
            "1",
            "-vf",
            "scale=480:-2",
            &output_jpg.to_string_lossy(),
        ])
        .stderr(Stdio::null())
        .status()
        .map_err(|e| format!("ffmpeg thumbnail failed: {e}"))?;

    if status.success() {
        Ok(())
    } else {
        Err("Thumbnail extraction failed".into())
    }
}

/// Create a 15-second share clip centered around `center_ms` using the OS H.264 encoder.
pub fn create_share_clip_15s(input: &Path, center_ms: i64, output_mp4: &Path) -> Result<PathBuf, String> {
    let start_ms = (center_ms - 7_500).max(0);
    let start_sec = format!("{:.2}", (start_ms as f64) / 1000.0);
    let status = Command::new(ffmpeg_bin())
        .args([
            "-y",
            "-ss",
            &start_sec,
            "-t",
            "15",
            "-i",
            &input.to_string_lossy(),
            "-c:v",
            platform_h264_encoder(),
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            &output_mp4.to_string_lossy(),
        ])
        .status()
        .map_err(|e| format!("ffmpeg clip failed: {e}"))?;

    if status.success() {
        Ok(output_mp4.to_path_buf())
    } else {
        Err("Clip export failed".into())
    }
}

/// Temporary H.264 copy used when the web view cannot play the original file.
pub fn create_playback_proxy(input: &Path, output_mp4: &Path) -> Result<PathBuf, String> {
    if let Some(parent) = output_mp4.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let status = Command::new(ffmpeg_bin())
        .args([
            "-y",
            "-i",
            &input.to_string_lossy(),
            "-c:v",
            platform_h264_encoder(),
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            &output_mp4.to_string_lossy(),
        ])
        .status()
        .map_err(|e| format!("ffmpeg proxy failed: {e}"))?;
    if status.success() {
        prune_proxy_cache();
        Ok(output_mp4.to_path_buf())
    } else {
        Err("Could not prepare a playable copy".into())
    }
}

/// Enforce the 2 GB LRU limit on temporary H.264 playback proxies (Section 10).
pub fn prune_proxy_cache() -> u64 {
    let dir = proxy_cache_dir();
    let Ok(read) = std::fs::read_dir(&dir) else {
        return 0;
    };

    let mut entries: Vec<(PathBuf, u64, std::time::SystemTime)> = Vec::new();
    let mut total: u64 = 0;

    for e in read.flatten() {
        let p = e.path();
        if let Ok(meta) = e.metadata() {
            if meta.is_file() {
                let len = meta.len();
                let modified = meta.modified().unwrap_or(std::time::UNIX_EPOCH);
                total += len;
                entries.push((p, len, modified));
            }
        }
    }

    if total <= PROXY_CACHE_LIMIT_BYTES {
        return total;
    }

    // Oldest first
    entries.sort_by_key(|(_, _, t)| *t);
    for (p, len, _) in entries {
        if total <= PROXY_CACHE_LIMIT_BYTES {
            break;
        }
        if std::fs::remove_file(&p).is_ok() {
            total = total.saturating_sub(len);
        }
    }
    total
}

pub fn extract_frame(input: &Path, output_jpg: &Path, at_ms: i64) -> Result<(), String> {
    create_thumbnail(input, output_jpg, at_ms)
}

/// Stream 16 kHz mono f32 PCM without holding the whole recording.
pub fn stream_audio_chunks<F>(input: &Path, chunk_samples: usize, mut on_chunk: F) -> Result<Vec<f32>, String>
where
    F: FnMut(i64, &[f32]) -> Result<(), String>,
{
    let mut child = Command::new(ffmpeg_bin())
        .args([
            "-nostdin",
            "-i",
            &input.to_string_lossy(),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "f32le",
            "-",
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("ffmpeg audio failed: {e}"))?;

    let mut stdout = child.stdout.take().ok_or("ffmpeg audio pipe missing")?;
    let mut buf = vec![0u8; chunk_samples * 4];
    let mut leftover = Vec::new();
    let mut offset_samples: i64 = 0;
    let mut loudness_src: Vec<f32> = Vec::new();

    loop {
        let n = stdout.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        leftover.extend_from_slice(&buf[..n]);
        while leftover.len() >= chunk_samples * 4 {
            let mut samples = Vec::with_capacity(chunk_samples);
            for i in 0..chunk_samples {
                let b = [
                    leftover[i * 4],
                    leftover[i * 4 + 1],
                    leftover[i * 4 + 2],
                    leftover[i * 4 + 3],
                ];
                samples.push(f32::from_le_bytes(b));
            }
            leftover.drain(..chunk_samples * 4);
            // Keep a thinned copy for the wave: one RMS window per ~second is built later from these peaks.
            loudness_src.extend(samples.iter().step_by(160).copied());
            let offset_ms = offset_samples * 1000 / 16_000;
            on_chunk(offset_ms, &samples)?;
            offset_samples += chunk_samples as i64;
        }
    }
    if leftover.len() >= 4 {
        let count = leftover.len() / 4;
        let mut samples = Vec::with_capacity(count);
        for i in 0..count {
            let b = [
                leftover[i * 4],
                leftover[i * 4 + 1],
                leftover[i * 4 + 2],
                leftover[i * 4 + 3],
            ];
            samples.push(f32::from_le_bytes(b));
        }
        loudness_src.extend(samples.iter().step_by(160).copied());
        let offset_ms = offset_samples * 1000 / 16_000;
        on_chunk(offset_ms, &samples)?;
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    if !status.success() && offset_samples == 0 {
        return Err("UNSUPPORTED_FORMAT".into());
    }
    Ok(loudness_src)
}

/// Kept for tests that need a short buffer. Production indexing uses `stream_audio_chunks`.
pub fn stream_audio_16k_mono(input: &Path) -> Result<Vec<f32>, String> {
    let mut all = Vec::new();
    stream_audio_chunks(input, 16_000, |_, chunk| {
        all.extend_from_slice(chunk);
        Ok(())
    })?;
    Ok(all)
}
