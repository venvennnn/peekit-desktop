use std::path::Path;
#[cfg(any(target_os = "windows", target_os = "macos"))]
use std::process::Command;

pub trait SystemShell: Send + Sync {
    fn reveal_file(&self, path: &Path) -> Result<(), String>;
    fn is_cloud_only_placeholder(&self, path: &Path) -> bool;
}

pub struct NativeSystemShell;

impl SystemShell for NativeSystemShell {
    fn reveal_file(&self, path: &Path) -> Result<(), String> {
        #[cfg(target_os = "windows")]
        {
            Command::new("explorer")
                .args(["/select,", &path.to_string_lossy()])
                .spawn()
                .map_err(|e| e.to_string())?;
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        {
            Command::new("open")
                .args(["-R", &path.to_string_lossy()])
                .spawn()
                .map_err(|e| e.to_string())?;
            return Ok(());
        }
        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        {
            let _ = path;
            Err("Unsupported OS".into())
        }
    }

    /// Detect OneDrive / iCloud cloud-only placeholder files without triggering downloads (Section 6).
    fn is_cloud_only_placeholder(&self, path: &Path) -> bool {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::fs::MetadataExt;
            const FILE_ATTRIBUTE_OFFLINE: u32 = 0x00001000;
            const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x00400000;
            const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x00040000;
            if let Ok(meta) = std::fs::symlink_metadata(path) {
                let attrs = meta.file_attributes();
                return (attrs & (FILE_ATTRIBUTE_OFFLINE | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS | FILE_ATTRIBUTE_RECALL_ON_OPEN)) != 0;
            }
            false
        }
        #[cfg(not(target_os = "windows"))]
        {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                return name.ends_with(".icloud");
            }
            false
        }
    }
}
