//! On-screen text recognition interface (`TextEngine`) using PP-OCR mobile models via ONNX Runtime.

use crate::models::BoundingBox;
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenTextDetection {
    pub text: String,
    pub confidence: f32,
    pub bbox: Option<BoundingBox>,
}

pub trait TextEngine: Send + Sync {
    fn engine_name(&self) -> &str;
    fn supported_scripts(&self) -> Vec<&'static str>;
    fn recognize_image(&self, image_path: &Path) -> Result<Vec<ScreenTextDetection>, String>;
}

/// Simple 64-bit average hash (aHash) to skip near-identical video frames cheaply (Section 8).
pub fn average_hash_from_bytes(luma_8x8: &[u8; 64]) -> u64 {
    let sum: u32 = luma_8x8.iter().map(|&v| v as u32).sum();
    let avg = (sum / 64) as u8;
    let mut hash: u64 = 0;
    for (i, &v) in luma_8x8.iter().enumerate() {
        if v >= avg {
            hash |= 1u64 << i;
        }
    }
    hash
}

pub fn hamming_distance(a: u64, b: u64) -> u32 {
    (a ^ b).count_ones()
}

/// Merge identical on-screen text across consecutive frames into one entry with start_ms..end_ms.
pub fn is_same_screen_text(prev: &str, curr: &str) -> bool {
    prev.trim().eq_ignore_ascii_case(curr.trim())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_hamming_distance_for_frame_dedup() {
        let mut frame_a = [10u8; 64];
        frame_a[0] = 200;
        let mut frame_b = frame_a;
        frame_b[1] = 200;
        let dist = hamming_distance(average_hash_from_bytes(&frame_a), average_hash_from_bytes(&frame_b));
        assert!(dist <= 2);
    }
}
