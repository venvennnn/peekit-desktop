//! On-screen text (`TextEngine`) using PP-OCR mobile models via ONNX Runtime.

use crate::models::BoundingBox;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize,Deserialize)]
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

pub fn is_same_screen_text(prev: &str, curr: &str) -> bool {
    prev.trim().eq_ignore_ascii_case(curr.trim())
}

pub fn image_ahash(path: &Path) -> Result<u64, String> {
    let img = image::open(path).map_err(|e| e.to_string())?.to_luma8();
    let small = image::imageops::resize(&img, 8, 8, image::imageops::FilterType::Triangle);
    let mut luma = [0u8; 64];
    for (i, p) in small.pixels().enumerate() {
        luma[i] = p.0[0];
    }
    Ok(average_hash_from_bytes(&luma))
}

#[cfg(feature = "ocr")]
pub struct PpOcrEngine {
    latin: oar_ocr::oarocr::OAROCR,
    devanagari: Option<oar_ocr::oarocr::OAROCR>,
    tamil: Option<oar_ocr::oarocr::OAROCR>,
    tamil_enabled: bool,
}

#[cfg(feature = "ocr")]
impl PpOcrEngine {
    pub fn load(models_dir: &Path, tamil_enabled: bool) -> Result<Self, String> {
        let det = models_dir.join("ch_PP-OCRv4_det_infer.onnx");
        let latin_rec = first_existing(&[
            models_dir.join("latin_PP-OCRv3_rec_mobile.onnx"),
            models_dir.join("ch_PP-OCRv4_rec_infer.onnx"),
        ])?;
        let latin_dict = first_existing(&[
            models_dir.join("latin_dict.txt"),
            models_dir.join("en_dict.txt"),
            models_dir.join("ppocr_keys_v1.txt"),
        ])?;
        let latin = build(&det, &latin_rec, &latin_dict)?;

        let dev_rec = models_dir.join("devanagari_PP-OCRv4_rec_infer.onnx");
        let dev_dict = models_dir.join("devanagari_dict.txt");
        let devanagari = if dev_rec.exists() && dev_dict.exists() {
            Some(build(&det, &dev_rec, &dev_dict)?)
        } else {
            None
        };

        let ta_rec = models_dir.join("ta_PP-OCRv4_rec_mobile.onnx");
        let ta_dict = models_dir.join("ta_dict.txt");
        let tamil = if ta_rec.exists() && ta_dict.exists() {
            Some(build(&det, &ta_rec, &ta_dict)?)
        } else {
            None
        };

        Ok(Self {
            latin,
            devanagari,
            tamil,
            tamil_enabled,
        })
    }
}

#[cfg(feature = "ocr")]
fn first_existing(paths: &[PathBuf]) -> Result<PathBuf, String> {
    paths
        .iter()
        .find(|p| p.exists())
        .cloned()
        .ok_or_else(|| format!("OCR file missing: {}", paths[0].display()))
}

#[cfg(feature = "ocr")]
fn build(det: &Path, rec: &Path, dict: &Path) -> Result<oar_ocr::oarocr::OAROCR, String> {
    oar_ocr::oarocr::OAROCRBuilder::new(det.to_path_buf(), rec.to_path_buf(), dict.to_path_buf())
        .build()
        .map_err(|e| format!("Could not load OCR: {e}"))
}

#[cfg(feature = "ocr")]
fn run_one(engine: &oar_ocr::oarocr::OAROCR, image_path: &Path) -> Result<Vec<ScreenTextDetection>, String> {
    let img = oar_ocr::utils::load_image(image_path).map_err(|e| e.to_string())?;
    let pages = engine.predict(&[img]).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    if let Some(page) = pages.first() {
        for region in &page.text_regions {
            let text = region
                .text
                .as_ref()
                .map(|t| t.to_string())
                .unwrap_or_default();
            if text.trim().is_empty() {
                continue;
            }
            let b = &region.bounding_box;
            let bbox = Some(BoundingBox {
                x: b.x_min(),
                y: b.y_min(),
                w: (b.x_max() - b.x_min()).max(0.0),
                h: (b.y_max() - b.y_min()).max(0.0),
            });
            out.push(ScreenTextDetection {
                text,
                confidence: region.confidence.unwrap_or(1.0),
                bbox,
            });
        }
    }
    Ok(out)
}

#[cfg(feature = "ocr")]
impl TextEngine for PpOcrEngine {
    fn engine_name(&self) -> &str {
        "PP-OCR"
    }
    fn supported_scripts(&self) -> Vec<&'static str> {
        let mut s = vec!["latin", "devanagari"];
        if self.tamil_enabled {
            s.push("tamil");
        }
        s
    }
    fn recognize_image(&self, image_path: &Path) -> Result<Vec<ScreenTextDetection>, String> {
        let mut latin = run_one(&self.latin, image_path)?;
        if let Some(dev) = &self.devanagari {
            let extra = run_one(dev, image_path)?;
            for d in extra {
                if d.text.chars().any(|c| ('\u{0900}'..='\u{097F}').contains(&c)) {
                    latin.push(d);
                }
            }
        }
        if self.tamil_enabled {
            if let Some(ta) = &self.tamil {
                let extra = run_one(ta, image_path)?;
                for d in extra {
                    if d.text.chars().any(|c| ('\u{0B80}'..='\u{0BFF}').contains(&c)) {
                        latin.push(d);
                    }
                }
            }
        }
        Ok(latin)
    }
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
        assert!(is_same_screen_text("Deposit", "deposit"));
    }
}
