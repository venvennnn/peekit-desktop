//! Folder watching plus a full check at launch (Section 4 and 6).

use crate::config::FREE_VIDEO_LIMIT;
use crate::db::search::refresh_free_video_window;
use crate::db::Database;
use crate::platform::shell::NativeSystemShell;
use crate::scanner::{quick_fingerprint, scan_folder};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use rusqlite::params;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use uuid::Uuid;

pub fn ingest_path(db: &Database, folder_id: &str, folder_path: &Path, excluded: &[String]) {
    let scan = scan_folder(folder_path, excluded, &NativeSystemShell);
    let Ok(conn) = db.conn.lock() else { return };
    let _ = conn.execute(
        "UPDATE folders SET last_checked_at = datetime('now'), cloud_skipped_count = ?1, status = 'READY' WHERE id = ?2",
        params![scan.cloud_skipped as i64, folder_id],
    );
    for (file_path, kind) in scan.files {
        let f_str = file_path.to_string_lossy().to_string();
        let f_name = file_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        let meta = std::fs::metadata(&file_path).ok();
        let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let mtime = meta
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        let fp = quick_fingerprint(&file_path).unwrap_or_default();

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

        let existing: Option<(String, i64, i64)> = conn
            .query_row(
                "SELECT id, size_bytes, modified_at FROM media_items WHERE path = ?1",
                params![f_str],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .ok();
        if let Some((id, old_size, old_mtime)) = existing {
            if old_size != size as i64 || old_mtime != mtime {
                let _ = conn.execute(
                    "UPDATE media_items SET size_bytes = ?1, modified_at = ?2, quick_fingerprint = ?3 WHERE id = ?4",
                    params![size as i64, mtime, fp, id],
                );
                let _ = conn.execute("DELETE FROM speech_segments WHERE media_id = ?1", params![id]);
                let _ = conn.execute("DELETE FROM screen_text WHERE media_id = ?1", params![id]);
                let _ = conn.execute("DELETE FROM search_fts WHERE media_id = ?1", params![id]);
                let _ = conn.execute(
                    "UPDATE index_jobs SET status = 'WAITING', position_ms = 0, progress_percent = 0, error_code = NULL WHERE media_id = ?1",
                    params![id],
                );
            }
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

    // Drop text for files that disappeared.
    if let Ok(mut stmt) = conn.prepare("SELECT id, path FROM media_items WHERE folder_id = ?1") {
        let rows: Vec<(String, String)> = stmt
            .query_map(params![folder_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .ok()
            .map(|it| it.flatten().collect())
            .unwrap_or_default();
        for (id, path) in rows {
            if !Path::new(&path).exists() {
                let _ = conn.execute(
                    "UPDATE media_items SET availability = 'missing' WHERE id = ?1",
                    params![id],
                );
            }
        }
    }
    let _ = refresh_free_video_window(&conn, FREE_VIDEO_LIMIT);
}

pub fn rescan_enabled_folders(db: &Database) {
    let folders: Vec<(String, String, String)> = {
        let Ok(conn) = db.conn.lock() else { return };
        let Ok(mut stmt) = conn.prepare(
            "SELECT id, path, excluded_subfolders_json FROM folders WHERE enabled = 1",
        ) else {
            return;
        };
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .ok()
            .map(|rows| rows.flatten().collect())
            .unwrap_or_default()
    };
    for (id, path, excluded_json) in folders {
        let pb = PathBuf::from(&path);
        if !pb.exists() {
            if let Ok(conn) = db.conn.lock() {
                let _ = conn.execute(
                    "UPDATE folders SET status = 'MISSING' WHERE id = ?1",
                    params![id],
                );
            }
            continue;
        }
        let excluded: Vec<String> = serde_json::from_str(&excluded_json).unwrap_or_default();
        ingest_path(db, &id, &pb, &excluded);
    }
}

pub fn spawn_folder_watch(db: Database, watch_enabled: Arc<Mutex<bool>>, running: Arc<Mutex<bool>>) {
    std::thread::Builder::new()
        .name("peekit-watch".into())
        .spawn(move || {
            rescan_enabled_folders(&db);
            let (tx, rx) = std::sync::mpsc::channel();
            let mut watcher = match RecommendedWatcher::new(
                move |res| {
                    let _ = tx.send(res);
                },
                notify::Config::default(),
            ) {
                Ok(w) => w,
                Err(_) => return,
            };

            loop {
                let enabled = watch_enabled.lock().map(|g| *g).unwrap_or(true);
                if enabled {
                    if let Ok(conn) = db.conn.lock() {
                        if let Ok(mut stmt) = conn.prepare("SELECT path FROM folders WHERE enabled = 1") {
                            if let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(0)) {
                                for path in rows.flatten() {
                                    let _ = watcher.watch(Path::new(&path), RecursiveMode::Recursive);
                                }
                            }
                        }
                    }
                }
                match rx.recv_timeout(Duration::from_secs(8)) {
                    Ok(_) | Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                        if enabled {
                            rescan_enabled_folders(&db);
                            let waiting = db.conn.lock().ok().and_then(|conn| {
                                conn.query_row(
                                    "SELECT COUNT(*) FROM index_jobs WHERE status IN ('WAITING', 'PAUSED', 'RUNNING')",
                                    [],
                                    |r| r.get::<_, i64>(0),
                                ).ok()
                            }).unwrap_or(0);
                            if waiting > 0 {
                                if let Ok(mut g) = running.lock() {
                                    *g = true;
                                }
                            }
                        }
                    }
                    Err(_) => break,
                }
            }
        })
        .ok();
}
