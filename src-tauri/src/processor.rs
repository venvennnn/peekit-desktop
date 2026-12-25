//! Background queue runner. Spawns `peekit-worker` for one job at a time.

use crate::config::{db_path, models_dir, thumbs_dir, FREE_VIDEO_LIMIT};
use crate::db::search::refresh_free_video_window;
use crate::db::Database;
use crate::models::AppSettings;
use crate::platform::power::{PowerStatus, SystemPowerStatus};
use crate::queue::evaluate_pause_reason;
use serde::Deserialize;
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum WorkerEvent {
    Pong { threads: usize },
    Progress { job_id: String, stage: String, position_ms: i64, percent: f32 },
    Done { job_id: String, duration_ms: i64 },
    Error { job_id: String, code: String, message: String },
}

fn worker_bin() -> std::path::PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let name = if cfg!(windows) { "peekit-worker.exe" } else { "peekit-worker" };
            let p = dir.join(name);
            if p.exists() {
                return p;
            }
            let triple = if cfg!(windows) {
                "peekit-worker-x86_64-pc-windows-msvc.exe"
            } else if cfg!(target_os = "macos") {
                "peekit-worker-aarch64-apple-darwin"
            } else {
                "peekit-worker-x86_64-unknown-linux-gnu"
            };
            let p = dir.join(triple);
            if p.exists() {
                return p;
            }
        }
    }
    std::path::PathBuf::from(if cfg!(windows) { "peekit-worker.exe" } else { "peekit-worker" })
}

pub fn spawn_queue_loop(
    db: Database,
    running: Arc<Mutex<bool>>,
    worker_status: Arc<Mutex<String>>,
    settings: Arc<Mutex<AppSettings>>,
    override_battery: Arc<Mutex<bool>>,
) {
    std::thread::Builder::new()
        .name("peekit-queue".into())
        .spawn(move || loop {
            let is_running = running.lock().map(|g| *g).unwrap_or(false);
            if !is_running {
                std::thread::sleep(Duration::from_millis(400));
                continue;
            }

            let current = settings.lock().map(|g| g.clone()).unwrap_or_default();
            let power = SystemPowerStatus.query();
            let forced = override_battery.lock().map(|g| *g).unwrap_or(false);
            if evaluate_pause_reason(&current, &power, forced).is_some() {
                std::thread::sleep(Duration::from_millis(800));
                continue;
            }

            let next = {
                let conn = match db.conn.lock() {
                    Ok(c) => c,
                    Err(_) => {
                        std::thread::sleep(Duration::from_millis(400));
                        continue;
                    }
                };
                let _ = refresh_free_video_window(&conn, FREE_VIDEO_LIMIT);
                conn.query_row(
                    "SELECT j.id, m.id, m.path, m.media_type, j.position_ms
                     FROM index_jobs j
                     JOIN media_items m ON m.id = j.media_id
                     JOIN folders f ON f.id = m.folder_id
                     WHERE j.status IN ('WAITING', 'PAUSED')
                       AND f.enabled = 1
                       AND (m.media_type = 'image' OR m.in_free_window = 1)
                     ORDER BY CASE m.media_type WHEN 'image' THEN 0 ELSE 1 END, m.modified_at DESC
                     LIMIT 1",
                    [],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                            r.get::<_, String>(3)?,
                            r.get::<_, i64>(4)?,
                        ))
                    },
                )
                .ok()
            };

            let Some((job_id, media_id, path, media_type, resume)) = next else {
                if let Ok(mut g) = running.lock() {
                    *g = false;
                }
                continue;
            };

            {
                if let Ok(conn) = db.conn.lock() {
                    let _ = conn.execute(
                        "UPDATE index_jobs SET status = 'RUNNING', attempts = attempts + 1 WHERE id = ?1",
                        rusqlite::params![job_id],
                    );
                }
            }

            let req = serde_json::json!({
                "type": "probe_and_index",
                "job_id": job_id,
                "media_id": media_id,
                "media_path": path,
                "media_type": media_type,
                "resume_from_ms": resume,
                "speech_model": current.speech_model,
                "language_mode": current.language_mode,
                "tamil_ocr": current.tamil_ocr_enabled,
                "models_dir": models_dir().to_string_lossy(),
                "thumbs_dir": thumbs_dir().to_string_lossy(),
                "db_path": db_path().to_string_lossy(),
            });

            let mut child = match Command::new(worker_bin())
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
            {
                Ok(c) => c,
                Err(_) => {
                    if let Ok(conn) = db.conn.lock() {
                        let _ = conn.execute(
                            "UPDATE index_jobs SET status = 'FAILED', error_code = 'WORKER_CRASHED', error_message = 'Helper stopped' WHERE id = ?1",
                            rusqlite::params![job_id],
                        );
                    }
                    if let Ok(mut s) = worker_status.lock() {
                        *s = "WORKER_CRASHED".into();
                    }
                    continue;
                }
            };

            if let Some(mut stdin) = child.stdin.take() {
                let _ = writeln!(stdin, "{req}");
                let _ = writeln!(stdin, "{{\"type\":\"shutdown\"}}");
            }

            let mut finished = false;
            if let Some(stdout) = child.stdout.take() {
                for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                    if let Ok(ev) = serde_json::from_str::<WorkerEvent>(&line) {
                        match ev {
                            WorkerEvent::Progress { job_id, stage, position_ms, percent } => {
                                if let Ok(conn) = db.conn.lock() {
                                    let _ = conn.execute(
                                        "UPDATE index_jobs SET stage = ?1, position_ms = ?2, progress_percent = ?3 WHERE id = ?4",
                                        rusqlite::params![stage, position_ms, percent, job_id],
                                    );
                                }
                            }
                            WorkerEvent::Done { job_id, duration_ms } => {
                                if let Ok(conn) = db.conn.lock() {
                                    let _ = conn.execute(
                                        "UPDATE index_jobs SET status = 'DONE', progress_percent = 100, position_ms = ?1, error_code = NULL WHERE id = ?2",
                                        rusqlite::params![duration_ms, job_id],
                                    );
                                    let _ = refresh_free_video_window(&conn, FREE_VIDEO_LIMIT);
                                }
                                finished = true;
                            }
                            WorkerEvent::Error { job_id, code, message } => {
                                if let Ok(conn) = db.conn.lock() {
                                    let _ = conn.execute(
                                        "UPDATE index_jobs SET status = 'FAILED', error_code = ?1, error_message = ?2 WHERE id = ?3",
                                        rusqlite::params![code, message, job_id],
                                    );
                                }
                                finished = true;
                            }
                            WorkerEvent::Pong { .. } => {}
                        }
                    }
                }
            }
            let status = child.wait();
            if !finished {
                if let Ok(conn) = db.conn.lock() {
                    let _ = conn.execute(
                        "UPDATE index_jobs SET status = 'FAILED', error_code = 'WORKER_CRASHED', error_message = 'Helper stopped' WHERE id = ?1",
                        rusqlite::params![job_id],
                    );
                }
                if let Ok(mut s) = worker_status.lock() {
                    *s = "WORKER_CRASHED".into();
                }
            } else if let Ok(mut s) = worker_status.lock() {
                *s = "OK".into();
            }
            let _ = status;
        })
        .ok();
}
