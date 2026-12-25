import { useEffect, useState } from 'react';
import { api, resolveLocalFileSrc } from '../lib/ipc';
import { highlightHtml } from '../lib/highlight';
import type { SearchResponse } from '../lib/types';
import { clamp, fmtMs } from '../motion/spring';
import { Icons } from '../ui/Icons';

export function QuickSearchWindow() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<SearchResponse | null>(null);
  const [i, setI] = useState(0);

  useEffect(() => {
    document.body.style.background = 'transparent';
    const t = window.setTimeout(() => {
      if (!q.trim()) {
        setRows(null);
        return;
      }
      api.search(q, 'all', Date.now()).then(setRows);
    }, 80);
    return () => clearTimeout(t);
  }, [q]);

  const hits = rows?.groups.flatMap((g) => g.hits.map((h) => ({ g, h }))).slice(0, 8) ?? [];

  return (
    <div id="stage">
      <main id="app">
        <Icons />
        <section id="quick" role="dialog" aria-label="Quick search" style={{ position: 'relative', left: 0, top: 0, margin: 0, width: '100%' }}>
          <label htmlFor="qq">
            <input
              id="qq"
              autoFocus
              autoComplete="off"
              placeholder="What did you see or hear?"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setI(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setI((v) => clamp(v + 1, 0, Math.max(0, hits.length - 1)));
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setI((v) => clamp(v - 1, 0, Math.max(0, hits.length - 1)));
                }
                if (e.key === 'Enter' && hits[i]) {
                  api.openFromQuickSearch(hits[i].g.mediaId, hits[i].h.startMs);
                }
                if (e.key === 'Escape') api.hideQuickSearch();
              }}
            />
          </label>
          <div id="ql" role="listbox">
            {hits.length ? (
              hits.map((r, idx) => (
                <button
                  key={r.h.id}
                  role="option"
                  aria-selected={idx === i}
                  onClick={() => api.openFromQuickSearch(r.g.mediaId, r.h.startMs)}
                >
                  {resolveLocalFileSrc(r.g.thumbnailPath) ? <img src={resolveLocalFileSrc(r.g.thumbnailPath)!} alt="" /> : <span />}
                  <span>
                    <span dangerouslySetInnerHTML={{ __html: highlightHtml(r.h.text, q) }} />
                    <small>{r.g.name}</small>
                  </span>
                  <em>{r.g.durationMs ? fmtMs(r.h.startMs) : 'Image'}</em>
                </button>
              ))
            ) : (
              <p>{q ? 'No matches yet. Try another word.' : 'Type a word. Press Enter to open that second.'}</p>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
