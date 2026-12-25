use crate::db::translit::to_latin_searchable;
use crate::models::{SearchMatchHit, SearchResponse, SearchResultGroup};
use rusqlite::{params, Connection};
use std::collections::BTreeMap;
use std::time::Instant;

/// Build a safe FTS5 MATCH query that never crashes on user input (Section 9).
/// Supports exact "quoted phrases", multiple words, and prefix matching.
pub fn build_fts_query(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }

    let mut parts: Vec<String> = Vec::new();
    let mut chars = trimmed.chars().peekable();

    while let Some(&c) = chars.peek() {
        if c.is_whitespace() {
            chars.next();
            continue;
        }
        if c == '"' {
            chars.next();
            let mut phrase = String::new();
            for pc in chars.by_ref() {
                if pc == '"' {
                    break;
                }
                if pc.is_alphanumeric() || pc.is_whitespace() || ('\u{0900}'..='\u{097F}').contains(&pc) {
                    phrase.push(pc);
                } else {
                    phrase.push(' ');
                }
            }
            let clean = phrase.split_whitespace().collect::<Vec<_>>().join(" ");
            if !clean.is_empty() {
                parts.push(format!("\"{clean}\""));
            }
        } else {
            let mut token = String::new();
            while let Some(&tc) = chars.peek() {
                if tc.is_whitespace() || tc == '"' {
                    break;
                }
                chars.next();
                if tc.is_alphanumeric() || ('\u{0900}'..='\u{097F}').contains(&tc) {
                    token.push(tc);
                }
            }
            if !token.is_empty() {
                let latin = to_latin_searchable(&token);
                if latin != token.to_lowercase() && !latin.is_empty() {
                    parts.push(format!("({token}* OR {latin}*)"));
                } else {
                    parts.push(format!("{token}*"));
                }
            }
        }
    }

    if parts.is_empty() {
        None
    } else {
        Some(parts.join(" AND "))
    }
}

pub fn execute_search(
    conn: &Connection,
    query: &str,
    filter: &str,
    is_unlocked: bool,
) -> rusqlite::Result<SearchResponse> {
    let started = Instant::now();
    let waiting_video_count: usize = conn
        .query_row(
            "SELECT COUNT(*) FROM index_jobs j
             JOIN media_items m ON m.id = j.media_id
             WHERE m.media_type = 'video' AND j.status IN ('WAITING', 'PAUSED', 'RUNNING')",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let Some(fts_query) = build_fts_query(query) else {
        return Ok(SearchResponse {
            query: query.to_string(),
            filter: filter.to_string(),
            total_hits: 0,
            total_files: 0,
            groups: Vec::new(),
            locked_match_count: 0,
            waiting_video_count,
            used_typo_fallback: false,
            elapsed_ms: started.elapsed().as_millis() as u64,
        });
    };

    let sql = "SELECT f.segment_id, f.media_id, f.kind, f.start_ms, f.end_ms, f.text,
                      m.path, m.name, fo.name, m.media_type, m.duration_ms, m.thumbnail_path,
                      m.availability, m.in_free_window, m.modified_at,
                      bm25(search_fts) AS rank_score
               FROM search_fts f
               JOIN media_items m ON m.id = f.media_id
               JOIN folders fo ON fo.id = m.folder_id
               WHERE search_fts MATCH ?1
               ORDER BY rank_score ASC, m.modified_at DESC
               LIMIT 400";

    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map(params![fts_query], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, i64>(3)?,
            row.get::<_, i64>(4)?,
            row.get::<_, String>(5)?,
            row.get::<_, String>(6)?,
            row.get::<_, String>(7)?,
            row.get::<_, String>(8)?,
            row.get::<_, String>(9)?,
            row.get::<_, i64>(10)?,
            row.get::<_, Option<String>>(11)?,
            row.get::<_, String>(12)?,
            row.get::<_, i64>(13)? != 0,
            row.get::<_, i64>(14)?,
        ))
    })?;

    struct Acc {
        group: SearchResultGroup,
        modified_at: i64,
    }

    let mut grouped: BTreeMap<String, Acc> = BTreeMap::new();
    let mut locked_match_count: usize = 0;

    for item in rows.flatten() {
        let (
            seg_id,
            media_id,
            kind,
            start_ms,
            end_ms,
            text,
            path,
            name,
            folder_name,
            media_type,
            duration_ms,
            thumb,
            availability,
            in_free_window,
            modified_at,
        ) = item;

        // Filter check
        let passes_filter = match filter {
            "Videos" => media_type == "video",
            "Spoken Audio" => kind == "spoken",
            "On-Screen Text" => kind == "screen",
            "Images" => kind == "image" || media_type == "image",
            _ => true,
        };
        if !passes_filter {
            continue;
        }

        // Enforce free 20-video moving window: never reveal locked match text!
        if !is_unlocked && media_type == "video" && !in_free_window {
            locked_match_count += 1;
            continue;
        }

        let hit = SearchMatchHit {
            id: seg_id,
            kind,
            start_ms,
            end_ms,
            text,
            bbox: None,
        };

        let entry = grouped.entry(media_id.clone()).or_insert_with(|| Acc {
            group: SearchResultGroup {
                media_id,
                path,
                name,
                folder_name,
                r#type: media_type,
                duration_ms,
                thumbnail_path: thumb,
                availability,
                hits: Vec::new(),
                best_hit: hit.clone(),
                is_locked: false,
            },
            modified_at,
        });
        entry.group.hits.push(hit);
    }

    let mut groups: Vec<Acc> = grouped.into_values().collect();
    // Rank: more matches first, then newer files
    groups.sort_by(|a, b| {
        b.group
            .hits
            .len()
            .cmp(&a.group.hits.len())
            .then_with(|| b.modified_at.cmp(&a.modified_at))
    });

    let total_files = groups.len();
    let total_hits = groups.iter().map(|g| g.group.hits.len()).sum();

    Ok(SearchResponse {
        query: query.to_string(),
        filter: filter.to_string(),
        total_hits,
        total_files,
        groups: groups.into_iter().map(|a| a.group).collect(),
        locked_match_count,
        waiting_video_count,
        used_typo_fallback: false,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Recompute the free-plan 20-video moving window based on modified_at DESC.
/// Failed, skipped, and deleted videos don't consume a slot (Section 12).
pub fn refresh_free_video_window(conn: &Connection, limit: usize) -> rusqlite::Result<()> {
    conn.execute("UPDATE media_items SET in_free_window = 1 WHERE media_type = 'image'", [])?;
    conn.execute("UPDATE media_items SET in_free_window = 0 WHERE media_type = 'video'", [])?;

    let mut stmt = conn.prepare(
        "SELECT m.id FROM media_items m
         LEFT JOIN index_jobs j ON j.media_id = m.id
         WHERE m.media_type = 'video'
           AND COALESCE(j.status, 'WAITING') NOT IN ('FAILED', 'SKIPPED')
         ORDER BY m.modified_at DESC
         LIMIT ?1",
    )?;
    let ids: Vec<String> = stmt
        .query_map(params![limit as i64], |r| r.get(0))?
        .flatten()
        .collect();

    for id in ids {
        conn.execute(
            "UPDATE media_items SET in_free_window = 1 WHERE id = ?1",
            params![id],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrations::run_migrations;

    #[test]
    fn fts_query_handles_special_chars_safely() {
        assert!(build_fts_query("").is_none());
        assert!(build_fts_query("   *** () [] \"\"").is_none());
        assert_eq!(
            build_fts_query("\"security deposit\" 403").unwrap(),
            "\"security deposit\" AND 403*"
        );
    }

    #[test]
    fn searches_hindi_with_latin_letters_and_counts_locked_matches() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();

        conn.execute(
            "INSERT INTO folders (id, path, name) VALUES ('f1', '/v', 'Videos')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO media_items (id, folder_id, path, name, media_type, duration_ms, modified_at, quick_fingerprint, in_free_window)
             VALUES ('m1', 'f1', '/v/call.mp4', 'call.mp4', 'video', 60000, 200, 'fp1', 1),
                    ('m2', 'f1', '/v/old.mp4', 'old.mp4', 'video', 60000, 100, 'fp2', 0)",
            [],
        )
        .unwrap();

        let hi_latin = to_latin_searchable("पैसे वापस मिलेंगे");
        conn.execute(
            "INSERT INTO search_fts (segment_id, media_id, kind, start_ms, end_ms, text, text_latin)
             VALUES ('s1', 'm1', 'spoken', 1000, 4000, 'पैसे वापस मिलेंगे', ?1),
                    ('s2', 'm2', 'spoken', 5000, 8000, 'पैसे जमा करो', 'paise jama karo')",
            params![hi_latin],
        )
        .unwrap();

        let free_res = execute_search(&conn, "paise", "All", false).unwrap();
        assert_eq!(free_res.total_hits, 1);
        assert_eq!(free_res.locked_match_count, 1);

        let unlocked_res = execute_search(&conn, "paise", "All", true).unwrap();
        assert_eq!(unlocked_res.total_hits, 2);
        assert_eq!(unlocked_res.locked_match_count, 0);
    }

    #[test]
    fn free_window_excludes_failed_and_skipped_videos() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();
        conn.execute("INSERT INTO folders (id, path, name) VALUES ('f1', '/v', 'Videos')", []).unwrap();
        for i in 1..=22 {
            conn.execute(
                "INSERT INTO media_items (id, folder_id, path, name, media_type, modified_at, quick_fingerprint)
                 VALUES (?1, 'f1', ?2, ?3, 'video', ?4, ?5)",
                params![format!("m{i}"), format!("/v/{i}.mp4"), format!("{i}.mp4"), i * 10, format!("fp{i}")],
            )
            .unwrap();
        }
        // Mark the two newest as FAILED / SKIPPED — they must NOT consume free slots
        conn.execute("INSERT INTO index_jobs (id, media_id, status) VALUES ('j22', 'm22', 'FAILED')", []).unwrap();
        conn.execute("INSERT INTO index_jobs (id, media_id, status) VALUES ('j21', 'm21', 'SKIPPED')", []).unwrap();

        refresh_free_video_window(&conn, 20).unwrap();

        let active_in_window: usize = conn
            .query_row("SELECT COUNT(*) FROM media_items WHERE in_free_window = 1", [], |r| r.get(0))
            .unwrap();
        assert_eq!(active_in_window, 20);
    }
}
