//! Single source of truth for application constants and licence config.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// Free plan moving window size — keep this number in ONE constant (Section 12).
pub const FREE_VIDEO_LIMIT: usize = 20;

/// Maximum temporary H.264 playback proxy cache size (2 GB, Section 10).
pub const PROXY_CACHE_LIMIT_BYTES: u64 = 2 * 1024 * 1024 * 1024;

/// Default minimum free CPU cores left for the user's foreground apps (Section 8).
pub const RESERVED_CPU_CORES: usize = 2;

/// Minimum battery percentage allowed before automatic pause (Section 8).
pub const LOW_BATTERY_PERCENT: f32 = 20.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiBaseUrls {
    pub test: String,
    pub live: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LicenceConfig {
    pub provider: String,
    pub mode: String,
    pub price_label: String,
    pub checkout_url: String,
    pub product_id: String,
    pub max_computers: u32,
    pub free_video_limit: usize,
    pub api_base_url: ApiBaseUrls,
    pub updates_url: String,
}

impl LicenceConfig {
    pub fn load_embedded() -> Self {
        let raw = include_str!("../../config/licence.json");
        serde_json::from_str(raw).unwrap_or_else(|_| Self {
            provider: "dodo_payments".into(),
            mode: "test".into(),
            price_label: "[YOUR PRICE]".into(),
            checkout_url: String::new(),
            product_id: String::new(),
            max_computers: 3,
            free_video_limit: FREE_VIDEO_LIMIT,
            api_base_url: ApiBaseUrls {
                test: "https://test.dodopayments.com".into(),
                live: "https://live.dodopayments.com".into(),
            },
            updates_url: "https://peekit.app/updates".into(),
        })
    }

    pub fn is_checkout_configured(&self) -> bool {
        !self.checkout_url.trim().is_empty()
            && !self.price_label.trim().is_empty()
            && self.price_label != "[YOUR PRICE]"
    }

    pub fn active_api_base(&self) -> &str {
        if self.mode == "live" {
            &self.api_base_url.live
        } else {
            &self.api_base_url.test
        }
    }
}

pub fn app_data_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Peekit")
}

pub fn db_path() -> PathBuf {
    app_data_dir().join("peekit.db")
}

pub fn models_dir() -> PathBuf {
    let bundled = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.join("models")));
    if let Some(p) = bundled {
        if p.exists() {
            return p;
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("models")
}

pub fn thumbs_dir() -> PathBuf {
    app_data_dir().join("thumbs")
}

pub fn proxy_cache_dir() -> PathBuf {
    app_data_dir().join("proxy-cache")
}
