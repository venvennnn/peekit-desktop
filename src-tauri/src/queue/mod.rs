//! Queue summary, power policy evaluation, and worker process management.
//! Runs one heavy job at a time at low priority, leaving at least 2 CPU cores free (Section 8).

use crate::config::{FREE_VIDEO_LIMIT, LOW_BATTERY_PERCENT, RESERVED_CPU_CORES};
use crate::models::{AppSettings, IndexJobRow, PowerInfo, QueueSummary};
use rusqlite::Connection;

pub fn recommended_worker_threads() -> usize {
    let logical = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(2);
    logical.saturating_sub(RESERVED_CPU_CORES).max(1)
}

pub fn evaluate_pause_reason(
    settings: &AppSettings,
    power: &PowerInfo,
    override_battery: bool,
) -> Option<&'static str> {
    if power.has_battery {
        if let Some(pct) = power.battery_percent {
            if !power.is_plugged_in && pct < LOW_BATTERY_PERCENT {
                return Some("LOW_BATTERY");
            }
        }
        if settings.process_only_when_plugged_in && !power.is_plugged_in && !override_battery {
            return Some("BATTERY");
        }
    }
    None
}

pub fn load_queue_summary(
    conn: &Connection,
    is_running: bool,
    pause_reason: Option<String>,
    worker_status: &str,
) -> rusqlite::Result<QueueSummary> {
    let searchable_images: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM media_items m
             JOIN index_jobs j ON j.media_id = m.id
             WHERE m.media_type = 'image' AND j.status = 'DONE'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let done_videos: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM media_items m
             JOIN index_jobs j ON j.media_id = m.id
             WHERE m.media_type = 'video' AND j.status = 'DONE'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let total_active_videos: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM media_items m
             LEFT JOIN index_jobs j ON j.media_id = m.id
             WHERE m.media_type = 'video' AND COALESCE(j.status, 'WAITING') != 'SKIPPED'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let waiting_videos: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM media_items m
             JOIN index_jobs j ON j.media_id = m.id
             WHERE m.media_type = 'video' AND j.status IN ('WAITING', 'PAUSED', 'RUNNING')",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    // Images first, then videos, newest first (Section 8)
    let mut stmt = conn.prepare(
        "SELECT j.id, j.media_id, m.name, f.name, m.media_type, m.duration_ms,
                j.stage, j.status, j.position_ms, j.progress_percent,
                j.error_code, j.error_message, j.attempts, m.thumbnail_path
         FROM index_jobs j
         JOIN media_items m ON m.id = j.media_id
         JOIN folders f ON f.id = m.folder_id
         ORDER BY
           CASE j.status
             WHEN 'RUNNING' THEN 0
             WHEN 'PAUSED' THEN 1
             WHEN 'WAITING' THEN 2
             WHEN 'FAILED' THEN 3
             WHEN 'DONE' THEN 4
             ELSE 5
           END,
           CASE m.media_type WHEN 'image' THEN 0 ELSE 1 END,
           m.modified_at DESC
         LIMIT 500",
    )?;

    let mut marked_next = false;
    let jobs: Vec<IndexJobRow> = stmt
        .query_map([], |r| {
            let status: String = r.get(7)?;
            let is_next = if !marked_next && status == "WAITING" {
                marked_next = true;
                true
            } else {
                false
            };
            Ok(IndexJobRow {
                id: r.get(0)?,
                media_id: r.get(1)?,
                name: r.get(2)?,
                folder_name: r.get(3)?,
                r#type: r.get(4)?,
                duration_ms: r.get(5)?,
                stage: r.get(6)?,
                status,
                position_ms: r.get(8)?,
                progress_percent: r.get(9)?,
                error_code: r.get(10)?,
                error_message: r.get(11)?,
                attempts: r.get(12)?,
                thumbnail_path: r.get(13)?,
                is_next,
            })
        })?
        .flatten()
        .collect();

    Ok(QueueSummary {
        done_videos,
        total_active_videos,
        free_video_limit: FREE_VIDEO_LIMIT,
        searchable_images,
        waiting_videos,
        is_running,
        pause_reason,
        eta_seconds: None, // Only show ETA once real throughput has been measured (Section 8)
        worker_status: worker_status.to_string(),
        jobs,
        ready_latest: done_videos.min(FREE_VIDEO_LIMIT),
        latest_total: total_active_videos.min(FREE_VIDEO_LIMIT).max(done_videos.min(FREE_VIDEO_LIMIT)),
    })
}
