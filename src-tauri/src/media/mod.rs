//! FFmpeg / FFprobe helper wrapper (LGPL build with system H.264 encoders).
//! Uses `h264_mf` (Media Foundation) on Windows and `h264_videotoolbox` on macOS.

use crate::config::{proxy_cache_dir, PROXY_CACHE_LIMIT_BYTES};
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone)]
pub struct MediaProbeInfo {
    pub duration_ms: i64,
    pub video_codec: Option<String>,
    pub has_audio: bool,
}

pub fn probe_media(path: &Path) -> Result<MediaProbeInfo, String> {
    let output = Command::new("ffprobe")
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
    if let Some(streams) = val["streams"].as_array() {
        for st in streams {
            match st["codec_type"].as_str() {
                Some("video") if video_codec.is_none() => {
                    video_codec = st["codec_name"].as_str().map(String::from);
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
    })
}

pub fn platform_h264_encoder() -> &'static str {
    if cfg!(target_os = "macos") {
        "h264_videotoolbox"
    } else {
        "h264_mf"
    }
}

pub fn create_thumbnail(input: &Path, output_jpg: &Path, at_ms: i64) -> Result<(), String> {
    if let Some(parent) = output_jpg.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let at_sec = format!("{:.2}", (at_ms.max(0) as f64) / 1000.0);
    let status = Command::new("ffmpeg")
        .args([
            "-y",
            "-ss",
            &at_sec,
            "-i",
            &input.to_string_lossy(),
            "-frames:v",
            "1",
            "-vf",
            "scale=480:-2",
            &output_jpg.to_string_lossy(),
        ])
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
    let status = Command::new("ffmpeg")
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
