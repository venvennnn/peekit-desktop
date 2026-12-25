use rusqlite::Connection;

const MIGRATION_V1: &str = r#"
CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    excluded_subfolders_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'READY',
    last_checked_at TEXT,
    cloud_skipped_count INTEGER NOT NULL DEFAULT 0,
    is_suggested INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS media_items (
    id TEXT PRIMARY KEY,
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    path TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    media_type TEXT NOT NULL CHECK(media_type IN ('video', 'image')),
    duration_ms INTEGER NOT NULL DEFAULT 0,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    modified_at INTEGER NOT NULL DEFAULT 0,
    quick_fingerprint TEXT NOT NULL,
    thumbnail_path TEXT,
    availability TEXT NOT NULL DEFAULT 'available',
    in_free_window INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_media_fingerprint ON media_items(quick_fingerprint);
CREATE INDEX IF NOT EXISTS idx_media_modified ON media_items(media_type, modified_at DESC);

CREATE TABLE IF NOT EXISTS index_jobs (
    id TEXT PRIMARY KEY,
    media_id TEXT NOT NULL UNIQUE REFERENCES media_items(id) ON DELETE CASCADE,
    stage TEXT NOT NULL DEFAULT 'PROBE',
    status TEXT NOT NULL DEFAULT 'WAITING',
    position_ms INTEGER NOT NULL DEFAULT 0,
    progress_percent REAL NOT NULL DEFAULT 0,
    error_code TEXT,
    error_message TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    engine_version TEXT NOT NULL DEFAULT '1.0'
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON index_jobs(status);

CREATE TABLE IF NOT EXISTS speech_segments (
    id TEXT PRIMARY KEY,
    media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
    start_ms INTEGER NOT NULL,
    end_ms INTEGER NOT NULL,
    text TEXT NOT NULL,
    text_latin TEXT NOT NULL,
    language TEXT
);
CREATE INDEX IF NOT EXISTS idx_speech_media ON speech_segments(media_id, start_ms);

CREATE TABLE IF NOT EXISTS screen_text (
    id TEXT PRIMARY KEY,
    media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
    start_ms INTEGER NOT NULL,
    end_ms INTEGER NOT NULL,
    text TEXT NOT NULL,
    text_latin TEXT NOT NULL,
    bbox_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_screen_media ON screen_text(media_id, start_ms);

CREATE TABLE IF NOT EXISTS audio_levels (
    media_id TEXT PRIMARY KEY REFERENCES media_items(id) ON DELETE CASCADE,
    levels_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recent_searches (
    text TEXT PRIMARY KEY,
    searched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recent_moments (
    id TEXT PRIMARY KEY,
    media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
    timestamp_ms INTEGER NOT NULL,
    snippet TEXT NOT NULL,
    kind TEXT NOT NULL,
    opened_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- FTS5 virtual table indexing speech, on-screen text, image text, and filenames
-- Includes text_latin column so English-letter searches match Hindi Devanagari speech.
CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
    segment_id UNINDEXED,
    media_id UNINDEXED,
    kind UNINDEXED,
    start_ms UNINDEXED,
    end_ms UNINDEXED,
    text,
    text_latin,
    tokenize = 'unicode61 remove_diacritics 2'
);
"#;

pub fn run_migrations(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        );",
    )?;

    let current: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    if current < 1 {
        conn.execute_batch(MIGRATION_V1)?;
        conn.execute("INSERT INTO schema_migrations (version) VALUES (1)", [])?;
    }

    if current < 2 {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS speech_words (
                segment_id TEXT NOT NULL REFERENCES speech_segments(id) ON DELETE CASCADE,
                start_ms INTEGER NOT NULL,
                end_ms INTEGER NOT NULL,
                position INTEGER NOT NULL,
                text TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS preview_frames (
                media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
                at_ms INTEGER NOT NULL,
                path TEXT NOT NULL,
                PRIMARY KEY (media_id, at_ms)
            );
            ALTER TABLE media_items ADD COLUMN width INTEGER NOT NULL DEFAULT 0;
            ALTER TABLE media_items ADD COLUMN height INTEGER NOT NULL DEFAULT 0;",
        )?;
        conn.execute("INSERT INTO schema_migrations (version) VALUES (2)", [])?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_are_idempotent() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();
        run_migrations(&conn).unwrap();
        let ver: i64 = conn
            .query_row("SELECT MAX(version) FROM schema_migrations", [], |r| r.get(0))
            .unwrap();
        assert_eq!(ver, 2);
    }
}
