use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderItem {
    pub id: String,
    pub path: String,
    pub name: String,
    pub enabled: bool,
    pub excluded_subfolders: Vec<String>,
    pub status: String,
    pub last_checked_at: Option<String>,
    pub video_count: usize,
    pub image_count: usize,
    pub cloud_skipped_count: usize,
    pub thumbnail_path: Option<String>,
    pub is_suggested: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoundingBox {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatchHit {
    pub id: String,
    pub kind: String,
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: String,
    pub bbox: Option<BoundingBox>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResultGroup {
    pub media_id: String,
    pub path: String,
    pub name: String,
    pub folder_name: string_alias::Str,
    pub r#type: String,
    pub duration_ms: i64,
    pub thumbnail_path: Option<String>,
    pub availability: String,
    pub hits: Vec<SearchMatchHit>,
    pub best_hit: SearchMatchHit,
    pub is_locked: bool,
    pub width: i64,
    pub height: i64,
}

mod string_alias {
    pub type Str = String;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResponse {
    pub query: String,
    pub filter: String,
    pub total_hits: usize,
    pub total_files: usize,
    pub groups: Vec<SearchResultGroup>,
    pub locked_match_count: usize,
    pub waiting_video_count: usize,
    pub used_typo_fallback: bool,
    pub elapsed_ms: u64,
    pub filter_counts: FilterCounts,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FilterCounts {
    pub all: usize,
    pub spoken: usize,
    pub screen: usize,
    pub image: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeechWord {
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: String,
    pub position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptSegment {
    pub id: String,
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: String,
    pub language: Option<String>,
    pub bbox: Option<BoundingBox>,
    pub words: Vec<SpeechWord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewFrame {
    pub at_ms: i64,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaDetail {
    pub id: String,
    pub path: String,
    pub name: String,
    pub folder_name: String,
    pub r#type: String,
    pub duration_ms: i64,
    pub size_bytes: u64,
    pub modified_at: String,
    pub thumbnail_path: Option<String>,
    pub playback_url: Option<String>,
    pub is_preparing_proxy: bool,
    pub availability: String,
    pub speech_segments: Vec<TranscriptSegment>,
    pub screen_texts: Vec<TranscriptSegment>,
    pub audio_levels: Vec<f32>,
    pub preview_frames: Vec<PreviewFrame>,
    pub width: i64,
    pub height: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentMoment {
    pub media_id: String,
    pub name: String,
    pub timestamp_ms: i64,
    pub snippet: String,
    pub kind: String,
    pub thumbnail_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentSearch {
    pub text: String,
    pub searched_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionCard {
    pub folder_id: String,
    pub name: String,
    pub video_count: usize,
    pub image_count: usize,
    pub thumbnail_path: Option<String>,
    pub tone: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeData {
    pub recent_searches: Vec<RecentSearch>,
    pub recent_moments: Vec<RecentMoment>,
    pub collections: Vec<CollectionCard>,
    pub jump_back: Vec<JumpCard>,
    pub indexed_video_count: usize,
    pub indexed_image_count: usize,
    pub waiting_video_count: usize,
    pub folder_count: usize,
    pub ready_latest: usize,
    pub latest_total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JumpCard {
    pub media_id: String,
    pub name: String,
    pub r#type: String,
    pub duration_ms: i64,
    pub thumbnail_path: Option<String>,
    pub at_ms: i64,
    pub snippet: String,
    pub kind: String,
    pub width: i64,
    pub height: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexJobRow {
    pub id: String,
    pub media_id: String,
    pub name: String,
    pub folder_name: String,
    pub r#type: String,
    pub duration_ms: i64,
    pub stage: String,
    pub status: String,
    pub position_ms: i64,
    pub progress_percent: f32,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
    pub attempts: u32,
    pub thumbnail_path: Option<String>,
    pub is_next: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueSummary {
    pub done_videos: usize,
    pub total_active_videos: usize,
    pub free_video_limit: usize,
    pub searchable_images: usize,
    pub waiting_videos: usize,
    pub is_running: bool,
    pub pause_reason: Option<String>,
    pub eta_seconds: Option<u64>,
    pub worker_status: String,
    pub jobs: Vec<IndexJobRow>,
    pub ready_latest: usize,
    pub latest_total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerInfo {
    pub has_battery: bool,
    pub is_plugged_in: bool,
    pub battery_percent: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub speech_model_bytes: u64,
    pub ocr_model_bytes: u64,
    pub index_db_bytes: u64,
    pub preview_bytes: u64,
    pub proxy_cache_bytes: u64,
    pub proxy_cache_limit_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LicenceState {
    pub is_unlocked: bool,
    pub free_video_limit: usize,
    pub price_label: String,
    pub checkout_configured: bool,
    pub max_computers: u32,
    pub activated_devices: u32,
    pub masked_key: Option<String>,
    pub status_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub process_only_when_plugged_in: bool,
    pub watch_folders_automatically: bool,
    pub start_at_login: bool,
    pub quick_search_enabled: bool,
    pub quick_search_shortcut: String,
    pub shortcut_conflict: Option<String>,
    pub speech_model: String,
    pub language_mode: String,
    pub tamil_ocr_enabled: bool,
    pub has_seen_close_to_tray_notice: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            process_only_when_plugged_in: true,
            watch_folders_automatically: true,
            start_at_login: false,
            quick_search_enabled: true,
            quick_search_shortcut: if cfg!(target_os = "macos") {
                "⌘ + Shift + Space".into()
            } else {
                "Ctrl + Shift + Space".into()
            },
            shortcut_conflict: None,
            speech_model: "base".into(),
            language_mode: "auto".into(),
            tamil_ocr_enabled: false,
            has_seen_close_to_tray_notice: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedCheckResult {
    pub file_path: String,
    pub model: String,
    pub elapsed_ms: u64,
    pub peak_memory_mb: f64,
    pub used_gpu: bool,
    pub gpu_backend: String,
    pub transcript: String,
}
