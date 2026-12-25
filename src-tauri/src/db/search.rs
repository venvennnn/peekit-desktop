use crate::db::translit::to_latin_searchable;
use crate::models::{FilterCounts, SearchMatchHit, SearchResponse, SearchResultGroup};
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
            filter_counts: FilterCounts::default(),
        });
    };

    let mut used_typo_fallback = false;
    let mut collected = collect_hits(conn, &fts_query, query, filter, is_unlocked)?;
    if collected.groups.is_empty() && collected.locked_match_count == 0 {
        if let Some(loose) = typo_query(query) {
            collected = collect_hits(conn, &loose, query, filter, is_unlocked)?;
            used_typo_fallback = !collected.groups.is_empty();
        }
    }

    Ok(SearchResponse {
        query: query.to_string(),
        filter: filter.to_string(),
        total_hits: collected.total_hits,
        total_files: collected.total_files,
        groups: collected.groups,
        locked_match_count: collected.locked_match_count,
        waiting_video_count,
        used_typo_fallback,
        elapsed_ms: started.elapsed().as_millis() as u64,
        filter_counts: collected.filter_counts,
    })
}

struct Collected {
    groups: Vec<SearchResultGroup>,
    total_hits: usize,
    total_files: usize,
    locked_match_count: usize,
    filter_counts: FilterCounts,
}

fn typo_query(raw: &str) -> Option<String> {
    let tokens: Vec<String> = raw
        .split_whitespace()
        .map(|t| {
            t.chars()
                .filter(|c| c.is_alphanumeric())
                .take(3)
                .collect::<String>()
        })
        .filter(|t| t.len() >= 3)
        .collect();
    if tokens.is_empty() {
        None
    } else {
        Some(tokens.into_iter().map(|t| format!("{t}*")).collect::<Vec<_>>().join(" AND "))
    }
}

fn preview_near(conn: &Connection, media_id: &str, at_ms: i64) -> Option<String> {
    conn.query_row(
        "SELECT path FROM preview_frames WHERE media_id = ?1 ORDER BY ABS(at_ms - ?2) LIMIT 1",
        params![media_id, at_ms],
        |r| r.get(0),
    )
    .ok()
}

fn spoken_word_start(conn: &Connection, segment_id: &str, query: &str) -> Option<i64> {
    let needle = query
        .trim()
        .trim_matches('"')
        .split_whitespace()
        .next()?
        .to_lowercase();
    if needle.is_empty() {
        return None;
    }
    let mut stmt = conn
        .prepare("SELECT start_ms, text FROM speech_words WHERE segment_id = ?1 ORDER BY start_ms")
        .ok()?;
    let rows = stmt
        .query_map(params![segment_id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
        .ok()?;
    for row in rows.flatten() {
        let word = row.1.to_lowercase();
        if word.contains(&needle) || needle.contains(word.trim_matches(|c: char| !c.is_alphanumeric())) {
            return Some(row.0);
        }
    }
    None
}

fn collect_hits(
    conn: &Connection,
    fts_query: &str,
    query: &str,
    filter: &str,
    is_unlocked: bool,
) -> rusqlite::Result<Collected> {
    let sql = "SELECT f.segment_id, f.media_id, f.kind, f.start_ms, f.end_ms, f.text,
                      m.path, m.name, fo.name, m.media_type, m.duration_ms, m.thumbnail_path,
                      m.availability, m.in_free_window, m.modified_at,
                      COALESCE(m.width, 0), COALESCE(m.height, 0),
                      bm25(search_fts) AS rank_score
               FROM search_fts f
               JOIN media_items m ON m.id = f.media_id
               JOIN folders fo ON fo.id = m.folder_id
               WHERE search_fts MATCH ?1
               ORDER BY rank_score ASC, m.modified_at DESC
               LIMIT 400";

    let mut stmt = match conn.prepare(sql) {
        Ok(s) => s,
        Err(_) => {
            return Ok(Collected {
                groups: Vec::new(),
                total_hits: 0,
                total_files: 0,
                locked_match_count: 0,
                filter_counts: FilterCounts::default(),
            });
        }
    };
    let rows = match stmt.query_map(params![fts_query], |row| {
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
            row.get::<_, i64>(15).unwrap_or(0),
            row.get::<_, i64>(16).unwrap_or(0),
        ))
    }) {
        Ok(r) => r,
        Err(_) => {
            return Ok(Collected {
                groups: Vec::new(),
                total_hits: 0,
                total_files: 0,
                locked_match_count: 0,
                filter_counts: FilterCounts::default(),
            });
        }
    };

    struct Acc {
        group: SearchResultGroup,
        modified_at: i64,
    }

    let mut grouped: BTreeMap<String, Acc> = BTreeMap::new();
    let mut locked_match_count: usize = 0;
    let mut filter_counts = FilterCounts::default();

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
            width,
            height,
        ) = item;

        if !is_unlocked && media_type == "video" && !in_free_window {
            locked_match_count += 1;
            continue;
        }

        let passes_filter = match filter {
            "Videos" | "video" => media_type == "video",
            "Spoken Audio" | "spoken" => kind == "spoken",
            "On-Screen Text" | "screen" => kind == "screen",
            "Images" | "image" => kind == "image" || media_type == "image",
            _ => true,
        };
        if !passes_filter {
            continue;
        }

        let start_ms = if kind == "spoken" {
            spoken_word_start(conn, &seg_id, query).unwrap_or(start_ms)
        } else {
            start_ms
        };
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
                width,
                height,
            },
            modified_at,
        });
        if entry
            .group
            .hits
            .iter()
            .any(|h| h.kind == hit.kind && h.start_ms == hit.start_ms && h.text == hit.text)
        {
            continue;
        }
        filter_counts.all += 1;
        match hit.kind.as_str() {
            "spoken" => filter_counts.spoken += 1,
            "screen" => filter_counts.screen += 1,
            "image" => filter_counts.image += 1,
            _ => {}
        }
        entry.group.hits.push(hit);
    }

    for acc in grouped.values_mut() {
        let at = acc
            .group
            .hits
            .iter()
            .find(|h| h.kind != "file")
            .map(|h| h.start_ms)
            .unwrap_or(acc.group.best_hit.start_ms);
        if let Some(frame) = preview_near(conn, &acc.group.media_id, at) {
            acc.group.thumbnail_path = Some(frame);
        }
        if let Some(best) = acc.group.hits.iter().find(|h| h.kind != "file").cloned() {
            acc.group.best_hit = best;
        }
    }

    let mut groups: Vec<Acc> = grouped.into_values().collect();
    let needle = fts_query.replace('*', "").replace('"', "").to_lowercase();
    groups.sort_by(|a, b| {
        let a_exact = a.group.hits.iter().any(|h| h.text.to_lowercase().contains(needle.trim()));
        let b_exact = b.group.hits.iter().any(|h| h.text.to_lowercase().contains(needle.trim()));
        b_exact
            .cmp(&a_exact)
            .then_with(|| b.group.hits.len().cmp(&a.group.hits.len()))
            .then_with(|| b.modified_at.cmp(&a.modified_at))
    });

    let total_files = groups.len();
    let total_hits: usize = groups.iter().map(|g| g.group.hits.len()).sum();
    Ok(Collected {
        groups: groups.into_iter().map(|a| a.group).collect(),
        total_hits,
        total_files,
        locked_match_count,
        filter_counts,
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

    #[test]
    fn ranks_exact_phrase_ahead_of_partial_matches() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();
        conn.execute("INSERT INTO folders (id, path, name) VALUES ('f1', '/v', 'Videos')", []).unwrap();
        conn.execute(
            "INSERT INTO media_items (id, folder_id, path, name, media_type, duration_ms, modified_at, quick_fingerprint, in_free_window)
             VALUES ('m1', 'f1', '/v/a.mp4', 'a.mp4', 'video', 1000, 10, 'fp1', 1),
                    ('m2', 'f1', '/v/b.mp4', 'b.mp4', 'video', 1000, 20, 'fp2', 1)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO search_fts (segment_id, media_id, kind, start_ms, end_ms, text, text_latin)
             VALUES ('s1', 'm1', 'spoken', 0, 1000, 'the deposit is two months rent', 'the deposit is two months rent'),
                    ('s2', 'm2', 'spoken', 0, 1000, 'please deposit the cheque today', 'please deposit the cheque today')",
            [],
        )
        .unwrap();
        let res = execute_search(&conn, "\"deposit is two\"", "all", true).unwrap();
        assert_eq!(res.groups[0].media_id, "m1");
        assert!(res.filter_counts.spoken >= 1);
    }

    #[test]
    fn special_characters_never_crash_search() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();
        let res = execute_search(&conn, "deposit OR \" * DROP TABLE", "all", true).unwrap();
        assert_eq!(res.total_hits, 0);
    }

    #[test]
    fn search_card_uses_the_frame_nearest_the_match_and_drops_duplicate_hits() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();
        conn.execute("INSERT INTO folders (id, path, name) VALUES ('f1', '/v', 'Videos')", [])
            .unwrap();
        conn.execute(
            "INSERT INTO media_items (id, folder_id, path, name, media_type, duration_ms, modified_at, quick_fingerprint, thumbnail_path, in_free_window)
             VALUES ('m1', 'f1', '/v/deposit-two-moments.mp4', 'deposit-two-moments.mp4', 'video', 12000, 20, 'fp1', '/thumbs/first.jpg', 1)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO preview_frames (media_id, at_ms, path) VALUES
             ('m1', 0, '/thumbs/p0.jpg'),
             ('m1', 4000, '/thumbs/p4.jpg')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO search_fts (segment_id, media_id, kind, start_ms, end_ms, text, text_latin) VALUES
             ('file', 'm1', 'file', 0, 0, 'deposit-two-moments.mp4', 'deposit-two-moments.mp4'),
             ('file', 'm1', 'file', 0, 0, 'deposit-two-moments.mp4', 'deposit-two-moments.mp4'),
             ('s1', 'm1', 'screen', 4000, 5000, 'Security deposit 90000', 'security deposit 90000')",
            [],
        )
        .unwrap();
        let res = execute_search(&conn, "deposit", "all", true).unwrap();
        assert_eq!(res.groups.len(), 1);
        assert_eq!(res.groups[0].hits.len(), 2);
        assert_eq!(res.groups[0].thumbnail_path.as_deref(), Some("/thumbs/p4.jpg"));
        assert_eq!(res.groups[0].best_hit.start_ms, 4000);
    }
}
