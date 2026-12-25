//! Separate worker process (`peekit-worker`) for speech and OCR.
//! If this process crashes, the main window stays open, marks the file FAILED, and continues.

use peekit_lib::db::translit::to_latin_searchable;
use peekit_lib::engines::speech::{
    is_silent, loudness_bars, resolve_vad_model_path, resolve_whisper_model_path, SpeechEngine,
};
use peekit_lib::engines::text::{image_ahash, hamming_distance, is_same_screen_text, TextEngine};
use peekit_lib::media::{extract_frame, probe_media, stream_audio_chunks};
use serde::{Deserialize, Serialize};
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum WorkerRequest {
    Ping,
    ProbeAndIndex {
        job_id: String,
        media_id: String,
        media_path: String,
        media_type: String,
        resume_from_ms: i64,
        speech_model: String,
        language_mode: String,
        tamil_ocr: bool,
        models_dir: String,
        thumbs_dir: String,
        db_path: String,
    },
    Shutdown,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum WorkerEvent {
    Pong { threads: usize },
    Progress { job_id: String, stage: String, position_ms: i64, percent: f32 },
    Done { job_id: String, duration_ms: i64 },
    Error { job_id: String, code: String, message: String },
}

fn emit(ev: &WorkerEvent) {
    if let Ok(line) = serde_json::to_string(ev) {
        let mut out = io::stdout().lock();
        let _ = writeln!(out, "{line}");
        let _ = out.flush();
    }
}

fn language_hint(mode: &str) -> Option<&str> {
    match mode {
        "en" => Some("en"),
        "hi" => Some("hi"),
        _ => None,
    }
}

fn open_db(path: &str) -> Result<rusqlite::Connection, String> {
    let conn = rusqlite::Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;")
        .map_err(|e| e.to_string())?;
    Ok(conn)
}

fn index_fts(
    conn: &rusqlite::Connection,
    segment_id: &str,
    media_id: &str,
    kind: &str,
    start_ms: i64,
    end_ms: i64,
    text: &str,
) {
    let latin = to_latin_searchable(text);
    let _ = conn.execute(
        "INSERT INTO search_fts (segment_id, media_id, kind, start_ms, end_ms, text, text_latin)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        rusqlite::params![segment_id, media_id, kind, start_ms, end_ms, text, latin],
    );
}

fn process_image(
    conn: &rusqlite::Connection,
    media_id: &str,
    path: &Path,
    models_dir: &Path,
    thumbs_dir: &Path,
    tamil: bool,
) -> Result<i64, String> {
    #[cfg(feature = "ocr")]
    {
        let engine = peekit_lib::engines::text::PpOcrEngine::load(models_dir, tamil)?;
        let detections = engine.recognize_image(path)?;
        for d in detections {
            let id = uuid::Uuid::new_v4().to_string();
            let latin = to_latin_searchable(&d.text);
            let bbox = d.bbox.as_ref().and_then(|b| serde_json::to_string(b).ok());
            let _ = conn.execute(
                "INSERT INTO screen_text (id, media_id, start_ms, end_ms, text, text_latin, bbox_json)
                 VALUES (?1, ?2, 0, 0, ?3, ?4, ?5)",
                rusqlite::params![id, media_id, d.text, latin, bbox],
            );
            index_fts(conn, &id, media_id, "image", 0, 0, &d.text);
        }
    }
    #[cfg(not(feature = "ocr"))]
    {
        let _ = (conn, media_id, path, models_dir, tamil);
        return Err("OCR engine was not compiled into this build".into());
    }
    let thumb = thumbs_dir.join(format!("{media_id}.jpg"));
    let _ = peekit_lib::media::create_thumbnail(path, &thumb, 0);
    if let Ok(info) = probe_media(path) {
        let _ = conn.execute(
            "UPDATE media_items SET thumbnail_path = ?1, width = ?2, height = ?3 WHERE id = ?4",
            rusqlite::params![thumb.to_string_lossy().to_string(), info.width, info.height, media_id],
        );
    } else {
        let _ = conn.execute(
            "UPDATE media_items SET thumbnail_path = ?1 WHERE id = ?2",
            rusqlite::params![thumb.to_string_lossy().to_string(), media_id],
        );
    }
    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
        let _ = conn.execute(
            "DELETE FROM search_fts WHERE media_id = ?1 AND kind = 'file'",
            rusqlite::params![media_id],
        );
        index_fts(conn, media_id, media_id, "file", 0, 0, name);
    }
    Ok(0)
}

fn process_video(
    job_id: &str,
    conn: &rusqlite::Connection,
    media_id: &str,
    path: &Path,
    resume_from_ms: i64,
    speech_model: &str,
    language_mode: &str,
    tamil: bool,
    models_dir: &Path,
    thumbs_dir: &Path,
) -> Result<i64, String> {
    let info = probe_media(path)?;
    let duration = info.duration_ms.max(1);
    let _ = conn.execute(
        "UPDATE media_items SET duration_ms = ?1, width = ?2, height = ?3 WHERE id = ?4",
        rusqlite::params![duration, info.width, info.height, media_id],
    );

    let thumb = thumbs_dir.join(format!("{media_id}.jpg"));
    let _ = peekit_lib::media::create_thumbnail(path, &thumb, (duration / 10).min(3000));
    let _ = conn.execute(
        "UPDATE media_items SET thumbnail_path = ?1 WHERE id = ?2",
        rusqlite::params![thumb.to_string_lossy().to_string(), media_id],
    );

    emit(&WorkerEvent::Progress {
        job_id: job_id.into(),
        stage: "SPEECH".into(),
        position_ms: resume_from_ms,
        percent: 8.0,
    });

    if info.has_audio {
        #[cfg(feature = "whisper")]
        {
            let model = resolve_whisper_model_path(models_dir, speech_model);
            let vad = resolve_vad_model_path(models_dir);
            let threads = std::thread::available_parallelism()
                .map(|n| n.get().saturating_sub(2).max(1) as i32)
                .unwrap_or(1);
            let engine = peekit_lib::engines::speech::WhisperEngine::load(
                &model,
                if vad.exists() { Some(vad) } else { None },
                threads,
            )?;
            let chunk = 16_000 * 30;
            let overlap_samples = 16_000usize;
            let mut prev_text = String::new();
            let mut carry: Vec<f32> = Vec::new();
            if resume_from_ms <= 0 {
                let _ = conn.execute(
                    "DELETE FROM speech_words WHERE segment_id IN (SELECT id FROM speech_segments WHERE media_id = ?1)",
                    rusqlite::params![media_id],
                );
                let _ = conn.execute("DELETE FROM speech_segments WHERE media_id = ?1", rusqlite::params![media_id]);
                let _ = conn.execute(
                    "DELETE FROM search_fts WHERE media_id = ?1 AND kind = 'spoken'",
                    rusqlite::params![media_id],
                );
            } else {
                let _ = conn.execute(
                    "DELETE FROM speech_words WHERE segment_id IN (SELECT id FROM speech_segments WHERE media_id = ?1 AND start_ms >= ?2)",
                    rusqlite::params![media_id, resume_from_ms],
                );
                let _ = conn.execute(
                    "DELETE FROM speech_segments WHERE media_id = ?1 AND start_ms >= ?2",
                    rusqlite::params![media_id, resume_from_ms],
                );
                let _ = conn.execute(
                    "DELETE FROM search_fts WHERE media_id = ?1 AND kind = 'spoken' AND start_ms >= ?2",
                    rusqlite::params![media_id, resume_from_ms],
                );
            }
            let loudness_src = stream_audio_chunks(path, chunk, |offset_ms, slice| {
                if offset_ms + ((slice.len() as i64) * 1000 / 16_000) < resume_from_ms {
                    return Ok(());
                }
                let mut window = carry.clone();
                window.extend_from_slice(slice);
                let window_offset = (offset_ms - ((carry.len() as i64) * 1000 / 16_000)).max(0);
                if !is_silent(&window) {
                    let segs = engine.transcribe_chunk(&window, window_offset, language_hint(language_mode))?;
                    for seg in segs {
                        let text = seg.text.clone();
                        if !prev_text.is_empty() && text.eq_ignore_ascii_case(&prev_text) {
                            continue;
                        }
                        prev_text = text.clone();
                        let id = uuid::Uuid::new_v4().to_string();
                        let latin = to_latin_searchable(&text);
                        let _ = conn.execute(
                            "INSERT INTO speech_segments (id, media_id, start_ms, end_ms, text, text_latin, language)
                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                            rusqlite::params![id, media_id, seg.start_ms, seg.end_ms, text, latin, seg.language],
                        );
                        for (pos, w) in seg.words.iter().enumerate() {
                            let _ = conn.execute(
                                "INSERT INTO speech_words (segment_id, start_ms, end_ms, position, text)
                                 VALUES (?1, ?2, ?3, ?4, ?5)",
                                rusqlite::params![id, w.start_ms, w.end_ms, pos as i64, w.text],
                            );
                        }
                        index_fts(conn, &id, media_id, "spoken", seg.start_ms, seg.end_ms, &text);
                    }
                }
                carry = if slice.len() > overlap_samples {
                    slice[slice.len() - overlap_samples..].to_vec()
                } else {
                    slice.to_vec()
                };
                let pos_ms = offset_ms + (slice.len() as i64) * 1000 / 16_000;
                let pct = 8.0 + 52.0 * (pos_ms as f32 / duration as f32);
                emit(&WorkerEvent::Progress {
                    job_id: job_id.into(),
                    stage: "SPEECH".into(),
                    position_ms: pos_ms,
                    percent: pct.min(60.0),
                });
                let _ = conn.execute(
                    "UPDATE index_jobs SET position_ms = ?1, progress_percent = ?2, stage = 'SPEECH' WHERE media_id = ?3",
                    rusqlite::params![pos_ms, pct.min(60.0), media_id],
                );
                Ok(())
            })?;
            let bars = loudness_bars(&loudness_src, 120);
            let _ = conn.execute(
                "INSERT INTO audio_levels (media_id, levels_json) VALUES (?1, ?2)
                 ON CONFLICT(media_id) DO UPDATE SET levels_json = excluded.levels_json",
                rusqlite::params![media_id, serde_json::to_string(&bars).unwrap_or_else(|_| "[]".into())],
            );
        }
        #[cfg(not(feature = "whisper"))]
        {
            let _ = (speech_model, language_mode, models_dir);
            return Err("Speech engine was not compiled into this build".into());
        }
    }

    emit(&WorkerEvent::Progress {
        job_id: job_id.into(),
        stage: "SCREEN".into(),
        position_ms: 0,
        percent: 62.0,
    });

    #[cfg(feature = "ocr")]
    {
        let engine = peekit_lib::engines::text::PpOcrEngine::load(models_dir, tamil)?;
        if resume_from_ms <= 0 {
            let _ = conn.execute("DELETE FROM screen_text WHERE media_id = ?1", rusqlite::params![media_id]);
            let _ = conn.execute(
                "DELETE FROM search_fts WHERE media_id = ?1 AND kind = 'screen'",
                rusqlite::params![media_id],
            );
            let _ = conn.execute("DELETE FROM preview_frames WHERE media_id = ?1", rusqlite::params![media_id]);
        }
        let mut last_hash: Option<u64> = None;
        let mut open: Option<(String, i64, String)> = None; // text, start, id
        let step = 1000i64;
        let mut t = resume_from_ms.max(0);
        let frames_dir = thumbs_dir.join(media_id);
        let _ = std::fs::create_dir_all(&frames_dir);
        let mut preview_n = 0usize;
        while t <= duration {
            let frame_path = frames_dir.join(format!("{t}.jpg"));
            if extract_frame(path, &frame_path, t).is_ok() {
                if preview_n < 60 && t % ((duration / 60).max(1000)) < step {
                    let preview = frames_dir.join(format!("p{preview_n}.jpg"));
                    let _ = std::fs::copy(&frame_path, &preview);
                    let _ = conn.execute(
                        "INSERT INTO preview_frames (media_id, at_ms, path) VALUES (?1, ?2, ?3)",
                        rusqlite::params![media_id, t, preview.to_string_lossy().to_string()],
                    );
                    preview_n += 1;
                }
                if let Ok(hash) = image_ahash(&frame_path) {
                    let skip = last_hash.map(|h| hamming_distance(h, hash) <= 4).unwrap_or(false);
                    last_hash = Some(hash);
                    if !skip {
                        if let Ok(dets) = engine.recognize_image(&frame_path) {
                            let joined = dets.iter().map(|d| d.text.as_str()).collect::<Vec<_>>().join(" ");
                            if let Some((prev, _start, id)) = open.clone() {
                                if is_same_screen_text(&prev, &joined) {
                                    let _ = conn.execute(
                                        "UPDATE screen_text SET end_ms = ?1 WHERE id = ?2",
                                        rusqlite::params![t, id],
                                    );
                                } else {
                                    open = None;
                                    if !joined.trim().is_empty() {
                                        let nid = uuid::Uuid::new_v4().to_string();
                                        let latin = to_latin_searchable(&joined);
                                        let bbox = dets.first().and_then(|d| d.bbox.as_ref()).and_then(|b| serde_json::to_string(b).ok());
                                        let _ = conn.execute(
                                            "INSERT INTO screen_text (id, media_id, start_ms, end_ms, text, text_latin, bbox_json)
                                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                                            rusqlite::params![nid, media_id, t, t + step, joined, latin, bbox],
                                        );
                                        index_fts(conn, &nid, media_id, "screen", t, t + step, &joined);
                                        open = Some((joined, t, nid));
                                    }
                                }
                            } else if !joined.trim().is_empty() {
                                let nid = uuid::Uuid::new_v4().to_string();
                                let latin = to_latin_searchable(&joined);
                                let bbox = dets.first().and_then(|d| d.bbox.as_ref()).and_then(|b| serde_json::to_string(b).ok());
                                let _ = conn.execute(
                                    "INSERT INTO screen_text (id, media_id, start_ms, end_ms, text, text_latin, bbox_json)
                                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                                    rusqlite::params![nid, media_id, t, t + step, joined, latin, bbox],
                                );
                                index_fts(conn, &nid, media_id, "screen", t, t + step, &joined);
                                open = Some((joined, t, nid));
                            }
                        }
                    }
                }
            }
            let pct = 62.0 + 36.0 * (t as f32 / duration as f32);
            emit(&WorkerEvent::Progress {
                job_id: job_id.into(),
                stage: "SCREEN".into(),
                position_ms: t,
                percent: pct.min(98.0),
            });
            let _ = conn.execute(
                "UPDATE index_jobs SET position_ms = ?1, progress_percent = ?2, stage = 'SCREEN' WHERE media_id = ?3",
                rusqlite::params![t, pct.min(98.0), media_id],
            );
            t += step;
        }
        let _ = open;
    }
    #[cfg(not(feature = "ocr"))]
    {
        let _ = tamil;
    }

    // Index the filename once, replacing any earlier copy.
    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
        let _ = conn.execute(
            "DELETE FROM search_fts WHERE media_id = ?1 AND kind = 'file'",
            rusqlite::params![media_id],
        );
        index_fts(conn, media_id, media_id, "file", 0, 0, name);
    }

    Ok(duration)
}

fn main() {
    let stdin = io::stdin();
    for line in stdin.lock().lines().map_while(Result::ok) {
        let Ok(req) = serde_json::from_str::<WorkerRequest>(&line) else {
            continue;
        };
        match req {
            WorkerRequest::Ping => {
                let threads = std::thread::available_parallelism()
                    .map(|n| n.get().saturating_sub(2).max(1))
                    .unwrap_or(1);
                emit(&WorkerEvent::Pong { threads });
            }
            WorkerRequest::ProbeAndIndex {
                job_id,
                media_id,
                media_path,
                media_type,
                resume_from_ms,
                speech_model,
                language_mode,
                tamil_ocr,
                models_dir,
                thumbs_dir,
                db_path,
            } => {
                let path = PathBuf::from(&media_path);
                if !path.exists() {
                    emit(&WorkerEvent::Error {
                        job_id,
                        code: "FILE_MISSING".into(),
                        message: "File moved or missing".into(),
                    });
                    continue;
                }
                emit(&WorkerEvent::Progress {
                    job_id: job_id.clone(),
                    stage: "PROBE".into(),
                    position_ms: resume_from_ms,
                    percent: 5.0,
                });
                let result = (|| {
                    let conn = open_db(&db_path)?;
                    let models = PathBuf::from(models_dir);
                    let thumbs = PathBuf::from(thumbs_dir);
                    let _ = std::fs::create_dir_all(&thumbs);
                    if media_type == "image" {
                        process_image(&conn, &media_id, &path, &models, &thumbs, tamil_ocr)
                    } else {
                        process_video(
                            &job_id,
                            &conn,
                            &media_id,
                            &path,
                            resume_from_ms,
                            &speech_model,
                            &language_mode,
                            tamil_ocr,
                            &models,
                            &thumbs,
                        )
                    }
                })();
                match result {
                    Ok(duration_ms) => emit(&WorkerEvent::Done { job_id, duration_ms }),
                    Err(code) => emit(&WorkerEvent::Error {
                        job_id,
                        code: if code.contains("missing") { "FILE_MISSING".into() } else { "PROCESS_FAILED".into() },
                        message: "Could not read this file".into(),
                    }),
                }
            }
            WorkerRequest::Shutdown => break,
        }
    }
}
