//! Dodo Payments licence key provider using public activation/deactivation endpoints.
//! No secret API key is ever bundled inside the app (Section 12).

use crate::config::LicenceConfig;
use crate::licence::provider::LicenceProvider;
use crate::models::LicenceState;
use keyring::Entry;
use serde::{Deserialize, Serialize};

const KEYRING_SERVICE: &str = "com.example.peekit";
const KEYRING_USER: &str = "licence_activation";

#[derive(Debug, Serialize, Deserialize)]
struct StoredActivation {
    license_key: String,
    instance_id: String,
    masked_key: String,
    activated_devices: u32,
}

#[derive(Debug, Serialize)]
struct ActivatePayload<'a> {
    license_key: &'a str,
    name: &'a str,
}

#[derive(Debug, Deserialize)]
struct ActivateResponse {
    id: Option<String>,
    license_key_instance_id: Option<String>,
    #[serde(default)]
    error: Option<String>,
}

pub struct DodoPaymentsProvider {
    config: LicenceConfig,
}

impl DodoPaymentsProvider {
    pub fn new(config: LicenceConfig) -> Self {
        Self { config }
    }

    fn keyring_entry(&self) -> Result<Entry, String> {
        Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())
    }

    fn mask_key(key: &str) -> String {
        let chars: Vec<char> = key.trim().chars().collect();
        if chars.len() <= 8 {
            return "••••".into();
        }
        let head: String = chars[..4].iter().collect();
        let tail: String = chars[chars.len() - 4..].iter().collect();
        format!("{head}-••••-{tail}")
    }

    fn base_state(&self, unlocked: bool, masked: Option<String>, devices: u32, msg: Option<String>) -> LicenceState {
        LicenceState {
            is_unlocked: unlocked,
            free_video_limit: self.config.free_video_limit,
            price_label: self.config.price_label.clone(),
            checkout_configured: self.config.is_checkout_configured(),
            max_computers: self.config.max_computers,
            activated_devices: devices,
            masked_key: masked,
            status_message: msg,
        }
    }
}

impl LicenceProvider for DodoPaymentsProvider {
    fn load_cached_state(&self) -> LicenceState {
        if let Ok(entry) = self.keyring_entry() {
            if let Ok(raw) = entry.get_password() {
                if let Ok(stored) = serde_json::from_str::<StoredActivation>(&raw) {
                    return self.base_state(true, Some(stored.masked_key), stored.activated_devices, None);
                }
            }
        }
        self.base_state(false, None, 0, None)
    }

    fn activate(&self, license_key: &str, device_name: &str) -> Result<LicenceState, String> {
        let cleaned = license_key.trim();
        if cleaned.is_empty() {
            return Err("Please paste your licence key first.".into());
        }

        let url = format!("{}/licenses/activate", self.config.active_api_base().trim_end_matches('/'));
        let client = reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(12))
            .build()
            .map_err(|e| e.to_string())?;

        let resp = client
            .post(&url)
            .json(&ActivatePayload {
                license_key: cleaned,
                name: device_name,
            })
            .send()
            .map_err(|_| "No internet connection. Connect once to activate your licence, then Peekit works offline.".to_string())?;

        if !resp.status().is_success() {
            let status = resp.status().as_u16();
            let msg = match status {
                404 => "That licence key was not found. Double-check it and try again.",
                403 | 409 => "This licence key has already reached its 3-computer limit or was refunded.",
                _ => "Could not verify this licence key right now. Please try again in a moment.",
            };
            return Err(msg.into());
        }

        let body: ActivateResponse = resp.json().map_err(|e| e.to_string())?;
        let instance_id = body
            .id
            .or(body.license_key_instance_id)
            .filter(|s| !s.is_empty());
        if instance_id.is_none() {
            return Err(body.error.unwrap_or_else(|| "This licence key is not active.".into()));
        }

        let stored = StoredActivation {
            license_key: cleaned.to_string(),
            instance_id: instance_id.unwrap_or_default(),
            masked_key: Self::mask_key(cleaned),
            activated_devices: 1,
        };
        if let Ok(entry) = self.keyring_entry() {
            let _ = entry.set_password(&serde_json::to_string(&stored).unwrap_or_default());
        }

        Ok(self.base_state(true, Some(stored.masked_key), stored.activated_devices, Some("All videos unlocked.".into())))
    }

    fn deactivate(&self) -> Result<LicenceState, String> {
        let stored = self.keyring_entry().ok().and_then(|e| e.get_password().ok()).and_then(|raw| {
            serde_json::from_str::<StoredActivation>(&raw).ok()
        });
        if let Some(stored) = stored {
            let url = format!("{}/licenses/deactivate", self.config.active_api_base().trim_end_matches('/'));
            let client = reqwest::blocking::Client::builder()
                .timeout(std::time::Duration::from_secs(12))
                .build()
                .map_err(|e| e.to_string())?;
            let resp = client
                .post(&url)
                .json(&serde_json::json!({
                    "license_key": stored.license_key,
                    "license_key_instance_id": stored.instance_id,
                }))
                .send()
                .map_err(|_| "No internet connection. Connect once to release this computer.".to_string())?;
            if !resp.status().is_success() {
                return Err("Could not release this computer right now. Please try again.".into());
            }
        }
        if let Ok(entry) = self.keyring_entry() {
            let _ = entry.delete_credential();
        }
        Ok(self.base_state(false, None, 0, Some("This computer has been released.".into())))
    }
}
