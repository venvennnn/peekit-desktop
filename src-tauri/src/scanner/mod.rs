//! Safe local folder discovery, scanning, cloud placeholder skipping, and quick fingerprinting.

use crate::platform::shell::SystemShell;
use std::collections::HashSet;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

const VIDEO_EXTS: &[&str] = &["mp4", "mov", "mkv", "webm", "m4v", "avi"];
const IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "bmp", "heic"];

#[derive(Debug, Clone)]
pub struct SuggestedFolder {
    pub name: String,
    pub path: PathBuf,
}

/// Suggest default OS folders that actually exist (Section 6).
pub fn suggested_folders() -> Vec<SuggestedFolder> {
    let mut out = Vec::new();
    let home = dirs::home_dir();
    let videos = dirs::video_dir();
    let pictures = dirs::picture_dir();
    let downloads = dirs::download_dir();
    let documents = dirs::document_dir();

    #[cfg(target_os = "windows")]
    {
        if let Some(v) = &videos {
            out.push(SuggestedFolder { name: "Videos".into(), path: v.clone() });
            let sr = v.join("Screen Recordings");
            if sr.exists() {
                out.push(SuggestedFolder { name: "Screen Recordings".into(), path: sr });
            }
        }
        if let Some(p) = &pictures {
            out.push(SuggestedFolder { name: "Pictures".into(), path: p.clone() });
            let ss = p.join("Screenshots");
            if ss.exists() {
                out.push(SuggestedFolder { name: "Screenshots".into(), path: ss });
            }
        }
        if let Some(d) = &downloads {
            out.push(SuggestedFolder { name: "Downloads".into(), path: d.clone() });
        }
        if let Some(doc) = &documents {
            let z = doc.join("Zoom");
            if z.exists() {
                out.push(SuggestedFolder { name: "Zoom".into(), path: z });
            }
        }
        let _ = home;
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(v) = &videos {
            out.push(SuggestedFolder { name: "Movies".into(), path: v.clone() });
        }
        if let Some(desk) = dirs::desktop_dir() {
            out.push(SuggestedFolder { name: "Desktop".into(), path: desk });
        }
        if let Some(p) = &pictures {
            out.push(SuggestedFolder { name: "Pictures".into(), path: p.clone() });
        }
        if let Some(d) = &downloads {
            out.push(SuggestedFolder { name: "Downloads".into(), path: d.clone() });
        }
        if let Some(doc) = &documents {
            let z = doc.join("Zoom");
            if z.exists() {
                out.push(SuggestedFolder { name: "Zoom".into(), path: z });
            }
        }
        let _ = home;
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        // Linux is only a development host. Suggest the same kinds of folders when they exist.
        let home_path = home.clone();
        let push_existing = |out: &mut Vec<SuggestedFolder>, name: &str, preferred: Option<PathBuf>, fallback: Option<PathBuf>| {
            if let Some(p) = preferred.filter(|p| p.exists()) {
                out.push(SuggestedFolder { name: name.into(), path: p });
            } else if let Some(p) = fallback.filter(|p| p.exists()) {
                out.push(SuggestedFolder { name: name.into(), path: p });
            }
        };
        push_existing(&mut out, "Videos", videos.clone(), home_path.as_ref().map(|h| h.join("Videos")));
        push_existing(&mut out, "Pictures", pictures.clone(), home_path.as_ref().map(|h| h.join("Pictures")));
        push_existing(&mut out, "Downloads", downloads.clone(), home_path.as_ref().map(|h| h.join("Downloads")));
        push_existing(&mut out, "Documents", documents.clone(), home_path.as_ref().map(|h| h.join("Documents")));
    }

    out.into_iter().filter(|f| f.path.exists()).collect()
}

pub fn classify_media(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if VIDEO_EXTS.contains(&ext.as_str()) {
        Some("video")
    } else if IMAGE_EXTS.contains(&ext.as_str()) {
        Some("image")
    } else {
        None
    }
}

fn should_skip_dir(path: &Path) -> bool {
    let name = match path.file_name().and_then(|n| n.to_str()) {
        Some(n) => n,
        None => return false,
    };
    if name.starts_with('.') {
        return true;
    }
    let lower = name.to_ascii_lowercase();
    // Skip macOS app bundles and photo library package interiors
    lower.ends_with(".app")
        || lower.ends_with(".photoslibrary")
        || lower.ends_with(".photolibrary")
        || lower == "$recycle.bin"
        || lower == "system volume information"
}

/// Compute a fast stable fingerprint (size + first/middle/last 64 KB chunks via BLAKE3)
/// so renamed/moved files keep their transcript and OCR text (Section 7).
pub fn quick_fingerprint(path: &Path) -> std::io::Result<String> {
    const CHUNK: usize = 64 * 1024;
    let mut file = File::open(path)?;
    let size = file.metadata()?.len();
    let mut hasher = blake3::Hasher::new();
    hasher.update(&size.to_le_bytes());

    let mut buf = vec![0u8; CHUNK];
    let n = file.read(&mut buf)?;
    hasher.update(&buf[..n]);

    if size > (CHUNK as u64) * 2 {
        file.seek(SeekFrom::Start(size / 2))?;
        let n = file.read(&mut buf)?;
        hasher.update(&buf[..n]);
    }
    if size > CHUNK as u64 {
        let start = size.saturating_sub(CHUNK as u64);
        file.seek(SeekFrom::Start(start))?;
        let n = file.read(&mut buf)?;
        hasher.update(&buf[..n]);
    }

    Ok(hasher.finalize().to_hex().to_string())
}

pub struct ScanResult {
    pub files: Vec<(PathBuf, &'static str)>,
    pub cloud_skipped: usize,
}

pub fn scan_folder(root: &Path, excluded: &[String], shell: &dyn SystemShell) -> ScanResult {
    let excluded_set: HashSet<PathBuf> = excluded.iter().map(PathBuf::from).collect();
    let mut files = Vec::new();
    let mut cloud_skipped = 0usize;

    let walker = WalkDir::new(root)
        .follow_links(false) // avoid symlink loops
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            if excluded_set.contains(e.path()) {
                return false;
            }
            if e.file_type().is_dir() && should_skip_dir(e.path()) {
                return false;
            }
            true
        });

    for entry in walker.flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if let Some(kind) = classify_media(path) {
            if shell.is_cloud_only_placeholder(path) {
                cloud_skipped += 1;
                continue;
            }
            files.push((path.to_path_buf(), kind));
        }
    }

    ScanResult {
        files,
        cloud_skipped,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::platform::shell::NativeSystemShell;
    use std::fs;

    #[test]
    fn scans_paths_with_spaces_emoji_hindi_and_tamil() {
        let dir = tempfile::tempdir().unwrap();
        let names = [
            "clip with spaces.mp4",
            "emoji 🎬.mp4",
            "किराया.mp4",
            "வாடகை.png",
        ];
        for name in names {
            fs::write(dir.path().join(name), b"sample-bytes-for-fingerprint").unwrap();
        }
        let scan = scan_folder(dir.path(), &[], &NativeSystemShell);
        assert_eq!(scan.files.len(), 4);
        for (path, _) in &scan.files {
            let fp = quick_fingerprint(path).unwrap();
            assert!(!fp.is_empty());
        }
    }

    #[test]
    fn skips_hidden_folders_and_keeps_fingerprint_stable() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join(".secret")).unwrap();
        fs::write(dir.path().join(".secret").join("hidden.mp4"), b"nope").unwrap();
        fs::write(dir.path().join("visible.mp4"), b"hello-fingerprint").unwrap();
        let scan = scan_folder(dir.path(), &[], &NativeSystemShell);
        assert_eq!(scan.files.len(), 1);
        let a = quick_fingerprint(&dir.path().join("visible.mp4")).unwrap();
        let b = quick_fingerprint(&dir.path().join("visible.mp4")).unwrap();
        assert_eq!(a, b);
    }
}
