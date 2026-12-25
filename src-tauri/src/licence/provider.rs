use crate::models::LicenceState;

/// Abstraction over the payment/licence provider (Section 12).
/// Never embeds a secret API key in the client binary.
pub trait LicenceProvider: Send + Sync {
    fn load_cached_state(&self) -> LicenceState;
    fn activate(&self, license_key: &str, device_name: &str) -> Result<LicenceState, String>;
    fn deactivate(&self) -> Result<LicenceState, String>;
}
