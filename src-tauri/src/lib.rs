pub mod config;
pub mod db;
pub mod engines;
pub mod licence;
pub mod media;
pub mod models;
pub mod platform;
pub mod processor;
pub mod queue;
pub mod scanner;
pub mod watch;

use crate::config::{app_data_dir, db_path, proxy_cache_dir, thumbs_dir, LicenceConfig, FREE_VIDEO_LIMIT, PROXY_CACHE_LIMIT_BYTES};
use crate::db::search::{execute_search, refresh_free_video_window};
use crate::db::Database;
use crate::licence::dodo::DodoPaymentsProvider;
use crate::licence::provider::LicenceProvider;
use crate::models::*;
use crate::engines::speech::SpeechEngine;
use crate::platform::power::{PowerStatus, SystemPowerStatus};
use crate::platform::shell::{NativeSystemShell, SystemShell};
use crate::queue::{evaluate_pause_reason, load_queue_summary};
use crate::scanner::{quick_fingerprint, scan_folder, suggested_folders};
use rusqlite::params;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

pub struct AppState {
    pub db: Database,
    pub licence: Arc<dyn LicenceProvider>,
    pub power: Arc<dyn PowerStatus>,
    pub shell: Arc<dyn SystemShell>,
    pub settings: Arc<Mutex<AppSettings>>,
    pub is_processing: Arc<Mutex<bool>>,
    pub worker_status: Arc<Mutex<String>>,
    pub override_battery: Arc<Mutex<bool>>,
    pub watch_enabled: Arc<Mutex<bool>>,
}

fn read_setting(db: &Database, key: &str) -> Option<String> {
    let conn = db.conn.lock().ok()?;
    conn.query_row("SELECT value FROM app_state WHERE key = ?1", params![key], |r| r.get(0)).ok()
}

fn write_setting(db: &Database, key: &str, value: &str) {
    if let Ok(conn) = db.conn.lock() {
        let _ = conn.execute(
            "INSERT INTO app_state (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        );
    }
}

fn dir_size_bytes(path: &Path) -> u64 {
    walkdir::WalkDir::new(path)
        .into_iter()
        .flatten()
        .filter_map(|e| e.metadata().ok())
        .filter(|m| m.is_file())
        .map(|m| m.len())
        .sum()
}

#[tauri::command]
fn has_completed_onboarding(state: State<AppState>) -> bool {
    read_setting(&state.db, "onboarding_done").as_deref() == Some("1")
}

#[tauri::command]
fn complete_onboarding(state: State<AppState>) {
    write_setting(&state.db, "onboarding_done", "1");
}

#[tauri::command]
fn list_folders(state: State<AppState>) -> Result<Vec<FolderItem>, String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, path, name, enabled, excluded_subfolders_json, status,
                    last_checked_at, cloud_skipped_count, is_suggested
             FROM folders
             ORDER BY is_suggested DESC, name ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows: Vec<FolderItem> = stmt
        .query_map([], |r| {
            let id: String = r.get(0)?;
            let excluded_json: String = r.get(4)?;
            let excluded: Vec<String> = serde_json::from_str(&excluded_json).unwrap_or_default();
            Ok(FolderItem {
                id,
                path: r.get(1)?,
                name: r.get(2)?,
                enabled: r.get::<_, i64>(3)? != 0,
                excluded_subfolders: excluded,
                status: r.get(5)?,
                last_checked_at: r.get(6)?,
                video_count: 0,
                image_count: 0,
                cloud_skipped_count: r.get::<_, usize>(7)?,
                thumbnail_path: None,
                is_suggested: r.get::<_, i64>(8)? != 0,
            })
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    // Populate real counts & first available thumbnail per folder
    let mut enriched = Vec::with_capacity(rows.len());
    for mut f in rows {
        f.video_count = conn
            .query_row(
                "SELECT COUNT(*) FROM media_items WHERE folder_id = ?1 AND media_type = 'video'",
                params![&f.id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        f.image_count = conn
            .query_row(
                "SELECT COUNT(*) FROM media_items WHERE folder_id = ?1 AND media_type = 'image'",
                params![&f.id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        f.thumbnail_path = conn
            .query_row(
                "SELECT thumbnail_path FROM media_items
                 WHERE folder_id = ?1 AND thumbnail_path IS NOT NULL
                 ORDER BY modified_at DESC LIMIT 1",
                params![&f.id],
                |r| r.get(0),
            )
            .ok();
        enriched.push(f);
    }

    Ok(enriched)
}

#[tauri::command]
fn add_folder(path: String, state: State<AppState>) -> Result<FolderItem, String> {
    let pb = PathBuf::from(path.trim());
    if !pb.exists() || !pb.is_dir() {
        return Err("Folder does not exist or cannot be read.".into());
    }
    let name = pb
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Folder")
        .to_string();
    let id = Uuid::new_v4().to_string();
    let path_str = pb.to_string_lossy().to_string();
    let scan = scan_folder(&pb, &[], state.shell.as_ref());

    {
        let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO folders (id, path, name, enabled, status, last_checked_at, cloud_skipped_count, is_suggested)
             VALUES (?1, ?2, ?3, 1, 'READY', datetime('now'), ?4, 0)
             ON CONFLICT(path) DO UPDATE SET enabled = 1, status = 'READY', cloud_skipped_count = excluded.cloud_skipped_count, last_checked_at = datetime('now')",
            params![id, path_str, name, scan.cloud_skipped as i64],
        )
        .map_err(|e| e.to_string())?;

        let folder_id: String = conn
            .query_row("SELECT id FROM folders WHERE path = ?1", params![path_str], |r| r.get(0))
            .map_err(|e| e.to_string())?;

        for (file_path, kind) in scan.files {
            let f_str = file_path.to_string_lossy().to_string();
            let f_name = file_path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
            let meta = std::fs::metadata(&file_path).ok();
            let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let mtime = meta
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            let fp = quick_fingerprint(&file_path).unwrap_or_default();

            // Check if this file was renamed/moved by matching fingerprint — preserve existing index!
            let moved_id: Option<String> = if !fp.is_empty() {
                conn.query_row(
                    "SELECT id FROM media_items WHERE quick_fingerprint = ?1 AND path != ?2 LIMIT 1",
                    params![fp, f_str],
                    |r| r.get(0),
                )
                .ok()
            } else {
                None
            };

            if let Some(existing_id) = moved_id {
                let _ = conn.execute(
                    "UPDATE media_items SET path = ?1, name = ?2, folder_id = ?3, availability = 'available' WHERE id = ?4",
                    params![f_str, f_name, folder_id, existing_id],
                );
                continue;
            }

            let media_id = Uuid::new_v4().to_string();
            let _ = conn.execute(
                "INSERT OR IGNORE INTO media_items (id, folder_id, path, name, media_type, size_bytes, modified_at, quick_fingerprint)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![media_id, folder_id, f_str, f_name, kind, size as i64, mtime, fp],
            );
            let actual_id: String = conn
                .query_row("SELECT id FROM media_items WHERE path = ?1", params![f_str], |r| r.get(0))
                .unwrap_or(media_id);
            let job_id = Uuid::new_v4().to_string();
            let _ = conn.execute(
                "INSERT OR IGNORE INTO index_jobs (id, media_id, stage, status) VALUES (?1, ?2, 'PROBE', 'WAITING')",
                params![job_id, actual_id],
            );
        }

        let _ = refresh_free_video_window(&conn, FREE_VIDEO_LIMIT);
    }

    let _ = start_processing(true, state.clone());
    let folders = list_folders(state)?;
    folders
        .into_iter()
        .find(|f| f.path == path_str)
        .ok_or_else(|| "Folder was added but could not be loaded.".into())
}

#[tauri::command]
fn toggle_folder(id: String, enabled: bool, state: State<AppState>) -> Result<(), String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE folders SET enabled = ?1 WHERE id = ?2",
        params![if enabled { 1 } else { 0 }, id],
    )
    .map_err(|e| e.to_string())?;
    drop(conn);
    if enabled {
        crate::watch::rescan_enabled_folders(&state.db);
        let _ = start_processing(false, state);
    }
    Ok(())
}

#[tauri::command]
fn remove_folder(id: String, state: State<AppState>) -> Result<(), String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM folders WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    let _ = refresh_free_video_window(&conn, FREE_VIDEO_LIMIT);
    Ok(())
}

#[tauri::command]
fn exclude_subfolder(folder_id: String, subfolder_path: String, state: State<AppState>) -> Result<(), String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    let raw: String = conn
        .query_row(
            "SELECT excluded_subfolders_json FROM folders WHERE id = ?1",
            params![folder_id],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "[]".into());
    let mut list: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
    if !list.contains(&subfolder_path) {
        list.push(subfolder_path);
    }
    conn.execute(
        "UPDATE folders SET excluded_subfolders_json = ?1 WHERE id = ?2",
        params![serde_json::to_string(&list).unwrap_or_else(|_| "[]".into()), folder_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn search_media(query: String, filter: String, state: State<AppState>) -> Result<SearchResponse, String> {
    let is_unlocked = state.licence.load_cached_state().is_unlocked;
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    if !query.trim().is_empty() {
        let _ = conn.execute(
            "INSERT INTO recent_searches (text, searched_at) VALUES (?1, datetime('now'))
             ON CONFLICT(text) DO UPDATE SET searched_at = datetime('now')",
            params![query.trim()],
        );
    }
    execute_search(&conn, &query, &filter, is_unlocked).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_home_data(state: State<AppState>) -> Result<HomeData, String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    let recent_searches = conn
        .prepare("SELECT text, searched_at FROM recent_searches ORDER BY searched_at DESC LIMIT 6")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok(RecentSearch { text: r.get(0)?, searched_at: r.get(1)? }))
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    let recent_moments: Vec<RecentMoment> = conn
        .prepare(
            "SELECT rm.media_id, m.name, rm.timestamp_ms, rm.snippet, rm.kind, m.thumbnail_path
             FROM recent_moments rm
             JOIN media_items m ON m.id = rm.media_id
             ORDER BY rm.opened_at DESC LIMIT 3",
        )
        .map_err(|e| e.to_string())?
        .query_map([], |r| {
            Ok(RecentMoment {
                media_id: r.get(0)?,
                name: r.get(1)?,
                timestamp_ms: r.get(2)?,
                snippet: r.get(3)?,
                kind: r.get(4)?,
                thumbnail_path: r.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    let tones = ["coral", "mint", "cobalt", "blue"];
    let collections: Vec<CollectionCard> = conn
        .prepare(
            "SELECT f.id, f.name,
                    SUM(CASE WHEN m.media_type = 'video' THEN 1 ELSE 0 END) AS vc,
                    SUM(CASE WHEN m.media_type = 'image' THEN 1 ELSE 0 END) AS ic
             FROM folders f
             JOIN media_items m ON m.folder_id = f.id
             WHERE f.enabled = 1
             GROUP BY f.id, f.name
             HAVING (vc + ic) > 0
             ORDER BY (vc + ic) DESC
             LIMIT 4",
        )
        .map_err(|e| e.to_string())?
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, usize>(2)?,
                r.get::<_, usize>(3)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .enumerate()
        .map(|(i, (fid, name, vc, ic))| CollectionCard {
            folder_id: fid,
            name,
            video_count: vc,
            image_count: ic,
            thumbnail_path: None,
            tone: tones[i % tones.len()].to_string(),
        })
        .collect();

    let indexed_video_count = conn
        .query_row("SELECT COUNT(*) FROM media_items m JOIN index_jobs j ON j.media_id = m.id WHERE m.media_type = 'video' AND j.status = 'DONE'", [], |r| r.get(0))
        .unwrap_or(0);
    let indexed_image_count = conn
        .query_row("SELECT COUNT(*) FROM media_items m JOIN index_jobs j ON j.media_id = m.id WHERE m.media_type = 'image' AND j.status = 'DONE'", [], |r| r.get(0))
        .unwrap_or(0);
    let waiting_video_count = conn
        .query_row("SELECT COUNT(*) FROM media_items m JOIN index_jobs j ON j.media_id = m.id WHERE m.media_type = 'video' AND j.status IN ('WAITING', 'PAUSED', 'RUNNING')", [], |r| r.get(0))
        .unwrap_or(0);
    let folder_count = conn
        .query_row("SELECT COUNT(*) FROM folders WHERE enabled = 1", [], |r| r.get(0))
        .unwrap_or(0);

    let jump_back = if !recent_moments.is_empty() {
        recent_moments
            .iter()
            .map(|m| JumpCard {
                media_id: m.media_id.clone(),
                name: m.name.clone(),
                r#type: "video".into(),
                duration_ms: 0,
                    thumbnail_path: m.thumbnail_path.clone(),
                at_ms: m.timestamp_ms,
                snippet: m.snippet.clone(),
                kind: m.kind.clone(),
                width: 0,
                height: 0,
            })
            .collect()
    } else {
        conn.prepare(
            "SELECT m.id, m.name, m.media_type, m.duration_ms, m.thumbnail_path, m.width, m.height
             FROM media_items m
             JOIN index_jobs j ON j.media_id = m.id
             WHERE j.status = 'DONE'
             ORDER BY m.modified_at DESC LIMIT 12",
        )
        .ok()
        .and_then(|mut stmt| {
            stmt.query_map([], |r| {
                Ok(JumpCard {
                    media_id: r.get(0)?,
                    name: r.get(1)?,
                    r#type: r.get(2)?,
                    duration_ms: r.get(3)?,
                    thumbnail_path: r.get(4)?,
                    at_ms: 0,
                    snippet: r.get::<_, String>(1)?,
                    kind: "spoken".into(),
                    width: r.get::<_, i64>(5).unwrap_or(0),
                    height: r.get::<_, i64>(6).unwrap_or(0),
                })
            })
            .ok()
            .map(|rows| rows.flatten().collect())
        })
        .unwrap_or_default()
    };

    let ready_latest: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM media_items m JOIN index_jobs j ON j.media_id = m.id
             WHERE m.media_type = 'video' AND m.in_free_window = 1 AND j.status = 'DONE'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let latest_total: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM media_items WHERE media_type = 'video' AND in_free_window = 1",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    Ok(HomeData {
        recent_searches,
        recent_moments,
        collections,
        jump_back,
        indexed_video_count,
        indexed_image_count,
        waiting_video_count,
        folder_count,
        ready_latest,
        latest_total,
    })
}

#[tauri::command]
fn get_media_detail(media_id: String, state: State<AppState>) -> Result<MediaDetail, String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    let (id, path, name, folder_name, media_type, duration_ms, size_bytes, modified_at, thumb, availability, width, height) = conn
        .query_row(
            "SELECT m.id, m.path, m.name, f.name, m.media_type, m.duration_ms, m.size_bytes, m.modified_at, m.thumbnail_path, m.availability, COALESCE(m.width,0), COALESCE(m.height,0)
             FROM media_items m JOIN folders f ON f.id = m.folder_id WHERE m.id = ?1",
            params![media_id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, i64>(5)?,
                    r.get::<_, i64>(6)? as u64,
                    r.get::<_, i64>(7)?.to_string(),
                    r.get::<_, Option<String>>(8)?,
                    r.get::<_, String>(9)?,
                    r.get::<_, i64>(10)?,
                    r.get::<_, i64>(11)?,
                ))
            },
        )
        .map_err(|e| e.to_string())?;

    let mut speech_segments: Vec<TranscriptSegment> = conn
        .prepare("SELECT id, start_ms, end_ms, text, language FROM speech_segments WHERE media_id = ?1 ORDER BY start_ms ASC")
        .map_err(|e| e.to_string())?
        .query_map(params![&id], |r| {
            Ok(TranscriptSegment {
                id: r.get(0)?,
                start_ms: r.get(1)?,
                end_ms: r.get(2)?,
                text: r.get(3)?,
                language: r.get(4)?,
                bbox: None,
                words: Vec::new(),
            })
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    for seg in &mut speech_segments {
        if let Ok(mut stmt) = conn.prepare(
            "SELECT start_ms, end_ms, text, position FROM speech_words WHERE segment_id = ?1 ORDER BY position ASC",
        ) {
            if let Ok(rows) = stmt.query_map(params![&seg.id], |r| {
                Ok(SpeechWord {
                    start_ms: r.get(0)?,
                    end_ms: r.get(1)?,
                    text: r.get(2)?,
                    position: r.get(3)?,
                })
            }) {
                seg.words = rows.flatten().collect();
            }
        }
    }

    let screen_texts = conn
        .prepare("SELECT id, start_ms, end_ms, text, bbox_json FROM screen_text WHERE media_id = ?1 ORDER BY start_ms ASC")
        .map_err(|e| e.to_string())?
        .query_map(params![&id], |r| {
            let bbox_json: Option<String> = r.get(4)?;
            let bbox = bbox_json.and_then(|s| serde_json::from_str(&s).ok());
            Ok(TranscriptSegment {
                id: r.get(0)?,
                start_ms: r.get(1)?,
                end_ms: r.get(2)?,
                text: r.get(3)?,
                language: None,
                bbox,
                words: Vec::new(),
            })
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    let audio_levels: Vec<f32> = conn
        .query_row("SELECT levels_json FROM audio_levels WHERE media_id = ?1", params![&id], |r| r.get::<_, String>(0))
        .ok()
        .and_then(|j| serde_json::from_str(&j).ok())
        .unwrap_or_default();

    Ok(MediaDetail {
        id: id.clone(),
        playback_url: Some(path.clone()),
        path,
        name,
        folder_name,
        r#type: media_type,
        duration_ms,
        size_bytes,
        modified_at,
        thumbnail_path: thumb,
        is_preparing_proxy: false,
        availability,
        speech_segments,
        screen_texts,
        audio_levels,
        preview_frames: conn
            .prepare("SELECT at_ms, path FROM preview_frames WHERE media_id = ?1 ORDER BY at_ms ASC")
            .ok()
            .and_then(|mut stmt| {
                stmt.query_map(params![&id], |r| {
                    Ok(PreviewFrame {
                        at_ms: r.get(0)?,
                        path: r.get(1)?,
                    })
                })
                .ok()
                .map(|rows| rows.flatten().collect())
            })
            .unwrap_or_default(),
        width,
        height,
    })
}

#[tauri::command]
fn record_recent_moment(media_id: String, timestamp_ms: i64, snippet: String, kind: String, state: State<AppState>) {
    if let Ok(conn) = state.db.conn.lock() {
        let id = Uuid::new_v4().to_string();
        let _ = conn.execute(
            "INSERT INTO recent_moments (id, media_id, timestamp_ms, snippet, kind, opened_at)
             VALUES (?1, ?2, ?3, ?4, ?5, datetime('now'))",
            params![id, media_id, timestamp_ms, snippet, kind],
        );
    }
}

#[tauri::command]
fn get_queue_summary(state: State<AppState>) -> Result<QueueSummary, String> {
    let settings = state.settings.lock().map_err(|e| e.to_string())?.clone();
    let power = state.power.query();
    let is_running = *state.is_processing.lock().map_err(|e| e.to_string())?;
    let worker_status = state.worker_status.lock().map_err(|e| e.to_string())?.clone();
    let pause_reason = if !is_running {
        evaluate_pause_reason(&settings, &power, false).map(String::from)
    } else {
        None
    };
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    load_queue_summary(&conn, is_running, pause_reason, &worker_status).map_err(|e| e.to_string())
}

#[tauri::command]
fn start_processing(override_battery: bool, state: State<AppState>) -> Result<(), String> {
    let settings = state.settings.lock().map_err(|e| e.to_string())?.clone();
    let power = state.power.query();
    if evaluate_pause_reason(&settings, &power, override_battery).is_some() {
        return Ok(());
    }
    *state.override_battery.lock().map_err(|e| e.to_string())? = override_battery;
    *state.is_processing.lock().map_err(|e| e.to_string())? = true;
    *state.worker_status.lock().map_err(|e| e.to_string())? = "OK".into();
    Ok(())
}

#[tauri::command]
fn pause_processing(state: State<AppState>) -> Result<(), String> {
    *state.is_processing.lock().map_err(|e| e.to_string())? = false;
    Ok(())
}

#[tauri::command]
fn skip_job(job_id: String, state: State<AppState>) -> Result<(), String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("UPDATE index_jobs SET status = 'SKIPPED' WHERE id = ?1", params![job_id])
        .map_err(|e| e.to_string())?;
    let _ = refresh_free_video_window(&conn, FREE_VIDEO_LIMIT);
    Ok(())
}

#[tauri::command]
fn retry_job(job_id: String, state: State<AppState>) -> Result<(), String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE index_jobs SET status = 'WAITING', error_code = NULL, error_message = NULL WHERE id = ?1",
        params![job_id],
    )
    .map_err(|e| e.to_string())?;
    let _ = refresh_free_video_window(&conn, FREE_VIDEO_LIMIT);
    Ok(())
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> Result<AppSettings, String> {
    Ok(state.settings.lock().map_err(|e| e.to_string())?.clone())
}

#[tauri::command]
fn update_settings(patch: serde_json::Value, state: State<AppState>) -> Result<AppSettings, String> {
    let mut s = state.settings.lock().map_err(|e| e.to_string())?;
    if let Some(v) = patch["processOnlyWhenPluggedIn"].as_bool() {
        s.process_only_when_plugged_in = v;
    }
    if let Some(v) = patch["watchFoldersAutomatically"].as_bool() {
        s.watch_folders_automatically = v;
        if let Ok(mut w) = state.watch_enabled.lock() {
            *w = v;
        }
    }
    if let Some(v) = patch["startAtLogin"].as_bool() {
        s.start_at_login = v;
    }
    if let Some(v) = patch["quickSearchEnabled"].as_bool() {
        s.quick_search_enabled = v;
    }
    if let Some(v) = patch["quickSearchShortcut"].as_str() {
        s.quick_search_shortcut = v.to_string();
        s.shortcut_conflict = None;
    }
    if let Some(v) = patch["speechModel"].as_str() {
        s.speech_model = v.to_string();
    }
    if let Some(v) = patch["languageMode"].as_str() {
        s.language_mode = v.to_string();
    }
    if let Some(v) = patch["tamilOcrEnabled"].as_bool() {
        s.tamil_ocr_enabled = v;
    }
    if let Ok(json) = serde_json::to_string(&*s) {
        write_setting(&state.db, "settings_json", &json);
    }
    Ok(s.clone())
}

#[tauri::command]
fn get_power_info(state: State<AppState>) -> PowerInfo {
    state.power.query()
}

#[tauri::command]
fn get_storage_info() -> StorageInfo {
    let db_bytes = std::fs::metadata(db_path()).map(|m| m.len()).unwrap_or(0);
    let proxy_bytes = dir_size_bytes(&proxy_cache_dir());
    let models_dir = crate::config::models_dir();
    let speech_bytes = dir_size_bytes(&models_dir);
    let ocr_bytes = 0;
    StorageInfo {
        speech_model_bytes: speech_bytes,
        ocr_model_bytes: ocr_bytes,
        index_db_bytes: db_bytes,
        preview_bytes: dir_size_bytes(&thumbs_dir()),
        proxy_cache_bytes: proxy_bytes,
        proxy_cache_limit_bytes: PROXY_CACHE_LIMIT_BYTES,
        total_bytes: speech_bytes + ocr_bytes + db_bytes + proxy_bytes + dir_size_bytes(&thumbs_dir()),
    }
}

#[tauri::command]
fn clear_search_index(state: State<AppState>) -> Result<(), String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute_batch(
        "DELETE FROM search_fts;
         DELETE FROM speech_words;
         DELETE FROM speech_segments;
         DELETE FROM screen_text;
         DELETE FROM preview_frames;
         DELETE FROM audio_levels;
         DELETE FROM recent_moments;
         UPDATE index_jobs SET status = 'WAITING', position_ms = 0, progress_percent = 0;",
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_all_data(state: State<AppState>) -> Result<(), String> {
    let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute_batch(
        "DELETE FROM search_fts;
         DELETE FROM speech_words;
         DELETE FROM speech_segments;
         DELETE FROM screen_text;
         DELETE FROM preview_frames;
         DELETE FROM audio_levels;
         DELETE FROM recent_moments;
         DELETE FROM recent_searches;
         DELETE FROM index_jobs;
         DELETE FROM media_items;
         DELETE FROM folders;
         DELETE FROM app_state;",
    )
    .map_err(|e| e.to_string())?;
    let _ = std::fs::remove_dir_all(thumbs_dir());
    let _ = std::fs::remove_dir_all(proxy_cache_dir());
    Ok(())
}

/// Generate a privacy-safe problem report (no transcripts, OCR text, search terms, or filenames).
#[tauri::command]
fn save_problem_report(state: State<AppState>) -> Result<Option<String>, String> {
    let report_path = app_data_dir().join("peekit-problem-report.txt");
    let power = state.power.query();
    let storage = get_storage_info();
    let content = format!(
        "Peekit Problem Report\n\
         Version: 1.0.0\n\
         OS: {}\n\
         Has battery: {}\n\
         Plugged in: {}\n\
         DB size bytes: {}\n\
         Proxy cache bytes: {}\n\
         Privacy: No transcripts, on-screen text, search terms, or file names are included.\n",
        std::env::consts::OS,
        power.has_battery,
        power.is_plugged_in,
        storage.index_db_bytes,
        storage.proxy_cache_bytes,
    );
    let _ = std::fs::create_dir_all(app_data_dir());
    std::fs::write(&report_path, content).map_err(|e| e.to_string())?;
    Ok(Some(report_path.to_string_lossy().to_string()))
}

#[tauri::command]
fn reveal_in_file_manager(path: String, state: State<AppState>) -> Result<(), String> {
    state.shell.reveal_file(Path::new(&path))
}

#[tauri::command]
fn share_clip_15s(media_id: String, center_ms: i64, state: State<AppState>) -> Result<String, String> {
    let path: String = {
        let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row("SELECT path FROM media_items WHERE id = ?1", params![media_id], |r| r.get(0))
            .map_err(|e| e.to_string())?
    };
    let out_dir = dirs::download_dir().unwrap_or_else(app_data_dir);
    let out_path = out_dir.join(format!("peekit-clip-{}.mp4", Uuid::new_v4()));
    let saved = media::create_share_clip_15s(Path::new(&path), center_ms, &out_path)?;
    let _ = state.shell.reveal_file(&saved);
    Ok(saved.to_string_lossy().to_string())
}

#[tauri::command]
fn get_licence_state(state: State<AppState>) -> LicenceState {
    state.licence.load_cached_state()
}

#[tauri::command]
fn activate_licence(key: String, state: State<AppState>) -> Result<LicenceState, String> {
    let host = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "My computer".into());
    state.licence.activate(&key, &host)
}

#[tauri::command]
fn deactivate_licence(state: State<AppState>) -> Result<LicenceState, String> {
    state.licence.deactivate()
}

#[tauri::command]
fn open_from_quick_search(app: AppHandle, media_id: String, start_ms: i64) {
    if let Some(q) = app.get_webview_window("quick") {
        let _ = q.hide();
    }
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.set_focus();
        let _ = main.emit(
            "quick-open",
            serde_json::json!({ "mediaId": media_id, "startMs": start_ms }),
        );
    }
}

#[tauri::command]
fn hide_quick_search(app: AppHandle) {
    if let Some(q) = app.get_webview_window("quick") {
        let _ = q.hide();
    }
}

#[tauri::command]
async fn pick_folder_dialog(app: AppHandle) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_dialog::DialogExt;
        app.dialog().file().blocking_pick_folder().map(|p| p.to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
async fn pick_video_dialog(app: AppHandle) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_dialog::DialogExt;
        app.dialog()
            .file()
            .add_filter("Video", &["mp4", "mov", "mkv", "webm", "m4v", "avi"])
            .blocking_pick_file()
            .map(|p| p.to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
fn copy_text(app: AppHandle, text: String) -> Result<(), String> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    app.clipboard().write_text(text).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    if url.starts_with("https://") {
        app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
    } else {
        Err("Only https links can be opened.".into())
    }
}

#[tauri::command]
fn ensure_playable_source(media_id: String, start_ms: i64, state: State<AppState>) -> Result<serde_json::Value, String> {
    let path: String = {
        let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row("SELECT path FROM media_items WHERE id = ?1", params![media_id], |r| r.get(0))
            .map_err(|e| e.to_string())?
    };
    let _ = start_ms;
    Ok(serde_json::json!({
        "url": path,
        "isPreparingProxy": false
    }))
}

#[tauri::command]
fn prepare_playback_proxy(media_id: String, state: State<AppState>) -> Result<String, String> {
    let path: String = {
        let conn = state.db.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row("SELECT path FROM media_items WHERE id = ?1", params![media_id], |r| r.get(0))
            .map_err(|e| e.to_string())?
    };
    let out = crate::config::proxy_cache_dir().join(format!("{media_id}.mp4"));
    if out.exists() {
        return Ok(out.to_string_lossy().to_string());
    }
    let saved = media::create_playback_proxy(Path::new(&path), &out)?;
    Ok(saved.to_string_lossy().to_string())
}

#[tauri::command]
fn run_speed_check(file_path: String) -> Result<Vec<SpeedCheckResult>, String> {
    let path = PathBuf::from(&file_path);
    if !path.exists() {
        return Err("File moved or missing".into());
    }
    let mut out = Vec::new();
    for model in ["base", "small"] {
        let started = std::time::Instant::now();
        let samples = media::stream_audio_16k_mono(&path).unwrap_or_default();
        let mut peak_memory_mb = process_memory_mb();
        let transcript;
        let used_gpu;
        #[cfg(feature = "whisper")]
        {
            let model_path = engines::speech::resolve_whisper_model_path(&crate::config::models_dir(), model);
            let engine = engines::speech::WhisperEngine::load(&model_path, None, 2)?;
            used_gpu = engine.used_gpu();
            let segs = engine.transcribe_chunk(&samples[..samples.len().min(16_000 * 30)], 0, None)?;
            transcript = segs.into_iter().map(|s| s.text).collect::<Vec<_>>().join(" ");
        }
        #[cfg(not(feature = "whisper"))]
        {
            used_gpu = false;
            transcript = "Speech engine was not compiled into this build.".into();
        }
        peak_memory_mb = peak_memory_mb.max(process_memory_mb());
        out.push(SpeedCheckResult {
            file_path: file_path.clone(),
            model: model.into(),
            elapsed_ms: started.elapsed().as_millis() as u64,
            peak_memory_mb,
            used_gpu,
            gpu_backend: if used_gpu { "gpu".into() } else { "cpu".into() },
            transcript,
        });
    }
    Ok(out)
}

#[tauri::command]
fn window_minimize(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
    }
}

#[tauri::command]
fn window_toggle_maximize(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_maximized().unwrap_or(false) {
            let _ = w.unmaximize();
        } else {
            let _ = w.maximize();
        }
    }
}

#[tauri::command]
fn window_close(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let db = Database::open(&db_path()).expect("Failed to open Peekit SQLite database");

    // Keep suggested folders listed, switched off until the user turns them on.
    if let Ok(conn) = db.conn.lock() {
        for sf in suggested_folders() {
            let id = Uuid::new_v4().to_string();
            let _ = conn.execute(
                "INSERT OR IGNORE INTO folders (id, path, name, enabled, status, is_suggested)
                 VALUES (?1, ?2, ?3, 0, 'READY', 1)",
                params![id, sf.path.to_string_lossy().to_string(), sf.name],
            );
        }
    }

    let settings: AppSettings = read_setting(&db, "settings_json")
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();

    let licence_cfg = LicenceConfig::load_embedded();
    let watch_enabled = Arc::new(Mutex::new(settings.watch_folders_automatically));
    let app_state = AppState {
        db,
        licence: Arc::new(DodoPaymentsProvider::new(licence_cfg)),
        power: Arc::new(SystemPowerStatus),
        shell: Arc::new(NativeSystemShell),
        settings: Arc::new(Mutex::new(settings)),
        is_processing: Arc::new(Mutex::new(false)),
        worker_status: Arc::new(Mutex::new("OK".into())),
        override_battery: Arc::new(Mutex::new(false)),
        watch_enabled: watch_enabled.clone(),
    };

    crate::processor::spawn_queue_loop(
        app_state.db.clone(),
        app_state.is_processing.clone(),
        app_state.worker_status.clone(),
        app_state.settings.clone(),
        app_state.override_battery.clone(),
    );
    crate::watch::spawn_folder_watch(
        app_state.db.clone(),
        watch_enabled,
        app_state.is_processing.clone(),
    );

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            has_completed_onboarding,
            complete_onboarding,
            list_folders,
            add_folder,
            toggle_folder,
            remove_folder,
            exclude_subfolder,
            search_media,
            get_home_data,
            get_media_detail,
            record_recent_moment,
            get_queue_summary,
            start_processing,
            pause_processing,
            skip_job,
            retry_job,
            get_settings,
            update_settings,
            get_power_info,
            get_storage_info,
            clear_search_index,
            remove_all_data,
            save_problem_report,
            reveal_in_file_manager,
            share_clip_15s,
            get_licence_state,
            activate_licence,
            deactivate_licence,
            open_from_quick_search,
            hide_quick_search,
            window_minimize,
            window_toggle_maximize,
            window_close,
            pick_folder_dialog,
            pick_video_dialog,
            copy_text,
            open_external_url,
            run_speed_check,
            ensure_playable_source,
            prepare_playback_proxy,
        ])
        .setup(|app| {
            setup_desktop(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
                if let tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Moved(_) = event {
                    if let (Ok(size), Ok(pos)) = (window.inner_size(), window.outer_position()) {
                        if let Some(state) = window.try_state::<AppState>() {
                            write_setting(
                                &state.db,
                                "window_geom",
                                &format!("{},{},{},{}", pos.x, pos.y, size.width, size.height),
                            );
                        }
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Peekit");
}

fn setup_desktop(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

    let show = MenuItem::with_id(app, "show", "Open Peekit", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Peekit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &quit])?;
    let _tray = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Peekit")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
        })
        .build(app)?;

    let shortcut = if cfg!(target_os = "macos") {
        "Command+Shift+Space"
    } else {
        "Control+Shift+Space"
    };
    let _ = app.global_shortcut().on_shortcut(shortcut, |app, _sc, event| {
        if event.state != ShortcutState::Pressed {
            return;
        }
        if let Some(q) = app.get_webview_window("quick") {
            if q.is_visible().unwrap_or(false) {
                let _ = q.hide();
            } else {
                let _ = q.show();
                let _ = q.set_focus();
            }
        }
    });

    if let Some(main) = app.get_webview_window("main") {
        if let Some(state) = app.try_state::<AppState>() {
            if let Some(raw) = read_setting(&state.db, "window_geom") {
                let parts: Vec<i32> = raw.split(',').filter_map(|s| s.parse().ok()).collect();
                if parts.len() == 4 {
                    let _ = main.set_position(tauri::PhysicalPosition::new(parts[0], parts[1]));
                    let _ = main.set_size(tauri::PhysicalSize::new(parts[2] as u32, parts[3] as u32));
                }
            }
        }
    }
    Ok(())
}

fn process_memory_mb() -> f64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(status) = std::fs::read_to_string("/proc/self/status") {
            for line in status.lines() {
                if let Some(rest) = line.strip_prefix("VmHWM:") {
                    if let Some(kb) = rest.split_whitespace().next().and_then(|v| v.parse::<f64>().ok()) {
                        return kb / 1024.0;
                    }
                }
            }
        }
    }
    let mut sys = sysinfo::System::new();
    if let Ok(pid) = sysinfo::get_current_pid() {
        sys.refresh_processes(sysinfo::ProcessesToUpdate::Some(&[pid]), true);
        if let Some(process) = sys.process(pid) {
            return process.memory() as f64 / (1024.0 * 1024.0);
        }
    }
    0.0
}
