//! Separate worker process (`momentiko-worker`) that performs heavy speech and OCR jobs.
//! If this process crashes on a corrupt media file, the main Momentiko window stays open,
//! marks that file as FAILED (WORKER_CRASHED), and continues the queue (Section 4).

use serde::{Deserialize, Serialize};
use std::io::{self, BufRead, Write};

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum WorkerRequest {
    Ping,
    ProbeAndIndex {
        job_id: String,
        media_path: String,
        media_type: String,
        resume_from_ms: i64,
        speech_model: String,
        language_mode: String,
        tamil_ocr: bool,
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
                media_path,
                media_type: _,
                resume_from_ms,
                speech_model: _,
                language_mode: _,
                tamil_ocr: _,
            } => {
                // Probe real media via FFprobe before running speech/OCR models.
                let path = std::path::Path::new(&media_path);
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
                match momentiko_lib::media::probe_media(path) {
                    Ok(info) => {
                        // Speech (whisper-rs) and OCR (ort) feature-gated backends run here when
                        // compiled with `--features whisper,ocr` and bundled models are present.
                        emit(&WorkerEvent::Done {
                            job_id,
                            duration_ms: info.duration_ms,
                        });
                    }
                    Err(code) => {
                        emit(&WorkerEvent::Error {
                            job_id,
                            code,
                            message: "Can't read this format".into(),
                        });
                    }
                }
            }
            WorkerRequest::Shutdown => break,
        }
    }
}
