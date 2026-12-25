// Standalone search benchmark script kept out of the app bundle (Section 9).
// Generates 5,000 synthetic video rows in an in-memory SQLite database when Node's
// built-in node:sqlite module is available and reports real query latency.

import { performance } from 'node:perf_hooks';

async function main() {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import('node:sqlite'));
  } catch {
    console.log('node:sqlite is not available in this Node build. Run `cargo test --lib` to benchmark Rust FTS5 directly.');
    return;
  }

  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE VIRTUAL TABLE search_fts USING fts5(
      media_id UNINDEXED,
      kind UNINDEXED,
      start_ms UNINDEXED,
      text,
      tokenize = 'unicode61 remove_diacritics 2'
    );
  `);

  const insert = db.prepare('INSERT INTO search_fts (media_id, kind, start_ms, text) VALUES (?, ?, ?, ?)');
  const vocab = ['deposit', 'lease', 'router', 'password', 'standup', 'Thursday', 'invoice', 'painting', 'error', '403', 'meeting', 'budget'];

  const t0 = performance.now();
  db.exec('BEGIN');
  for (let i = 0; i < 5000; i++) {
    const w1 = vocab[i % vocab.length];
    const w2 = vocab[(i * 7 + 3) % vocab.length];
    insert.run(`m-${i}`, i % 3 === 0 ? 'screen' : 'spoken', (i % 900) * 1000, `Sample segment ${i} mentioning ${w1} and ${w2} during the call.`);
  }
  db.exec('COMMIT');
  const indexMs = performance.now() - t0;

  const qStmt = db.prepare('SELECT media_id, start_ms, text FROM search_fts WHERE search_fts MATCH ? LIMIT 200');
  const q0 = performance.now();
  const rows = qStmt.all('deposit*');
  const queryMs = performance.now() - q0;

  console.log(`Indexed 5,000 synthetic segments in ${indexMs.toFixed(1)} ms`);
  console.log(`Query "deposit*" returned ${rows.length} hits in ${queryMs.toFixed(2)} ms (target: < 100 ms)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
