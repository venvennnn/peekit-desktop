import React, { useEffect, useRef, useState } from 'react';
import { ImageIcon, SearchIcon, VideoIcon } from '../components/Icons';
import { api, resolveLocalFileSrc } from '../lib/ipc';
import { defaultQuickShortcut, formatTimeMs, splitHighlight } from '../lib/platform';
import type { MatchKind, SearchResultGroup } from '../lib/types';

const BADGE_STYLE: Record<MatchKind, { bg: string; fg: string }> = {
  spoken: { bg: '#1F4BFF', fg: '#FFFFFF' },
  screen: { bg: '#FF7A59', fg: '#0C1B4D' },
  image: { bg: '#8FE0C0', fg: '#0C1B4D' },
};

interface FlatQuickRow {
  mediaId: string;
  name: string;
  text: string;
  startMs: number;
  kind: MatchKind;
  thumbnailPath: string | null;
}

function flatten(groups: SearchResultGroup[]): FlatQuickRow[] {
  const rows: FlatQuickRow[] = [];
  for (const g of groups) {
    for (const h of g.hits.slice(0, 2)) {
      rows.push({
        mediaId: g.mediaId,
        name: g.name,
        text: h.text,
        startMs: h.startMs,
        kind: h.kind,
        thumbnailPath: g.thumbnailPath,
      });
    }
  }
  return rows.slice(0, 12);
}

export const QuickSearchWindow: React.FC = () => {
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<FlatQuickRow[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const id = ++reqIdRef.current;
    const timer = window.setTimeout(async () => {
      if (!query.trim()) {
        setRows([]);
        return;
      }
      const res = await api.search(query, 'All', id);
      if (id !== reqIdRef.current) return;
      const flat = flatten(res.groups);
      setRows(flat);
      setSelectedIndex(0);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [query]);

  const active = rows[selectedIndex] ?? null;

  const openSelected = (row: FlatQuickRow | null) => {
    if (!row) return;
    api.openFromQuickSearch(row.mediaId, row.startMs);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      api.hideQuickSearch();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(Math.max(0, rows.length - 1), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && active) {
      e.preventDefault();
      openSelected(active);
    }
  };

  const previewThumb = resolveLocalFileSrc(active?.thumbnailPath ?? null);

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        background: 'transparent',
        display: 'flex',
        alignItems: 'stretch',
        justifyContent: 'stretch',
      }}
      onKeyDown={handleKeyDown}
    >
      <section
        role="dialog"
        aria-label="Momentiko quick search"
        style={{
          flex: 1,
          background: 'var(--white)',
          borderRadius: 36,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 30px 80px rgba(12, 27, 77, 0.45)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            height: 88,
            padding: '0 22px 0 18px',
            flexShrink: 0,
          }}
        >
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 54,
              height: 54,
              borderRadius: 27,
              background: 'var(--yellow)',
              flexShrink: 0,
            }}
          >
            <SearchIcon size={26} color="#0C1B4D" strokeWidth={2.8} />
          </span>
          <label htmlFor="quick-search-input" className="sr-only">
            Quick search
          </label>
          <input
            ref={inputRef}
            id="quick-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="What did you see or hear?"
            autoComplete="off"
            style={{
              flex: 1,
              minWidth: 0,
              height: 60,
              border: 0,
              outline: 0,
              background: 'transparent',
              fontSize: 28,
              fontWeight: 800,
              letterSpacing: '-0.5px',
              color: 'var(--ink)',
            }}
          />
          <kbd className="kcap">Esc</kbd>
        </div>

        <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 16, padding: '0 18px 14px' }}>
          <div className="scroll-area" style={{ flex: 1, minWidth: 0 }}>
            {rows.map((r, idx) => {
              const cut = splitHighlight(r.text, query);
              const badge = BADGE_STYLE[r.kind];
              const thumb = resolveLocalFileSrc(r.thumbnailPath);
              return (
                <button
                  key={`${r.mediaId}-${r.startMs}-${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedIndex(idx);
                    openSelected(r);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    width: '100%',
                    minHeight: 82,
                    padding: '9px 14px 9px 10px',
                    border: 0,
                    borderRadius: 24,
                    background: idx === selectedIndex ? 'var(--pale-blue)' : 'transparent',
                    color: 'var(--ink)',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span
                    style={{
                      flexShrink: 0,
                      width: 96,
                      height: 64,
                      borderRadius: 15,
                      overflow: 'hidden',
                      background: 'var(--ink-panel)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {thumb ? (
                      <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : r.kind === 'image' ? (
                      <ImageIcon size={22} color="#8FE0C0" />
                    ) : (
                      <VideoIcon size={22} color="#7F9CFF" />
                    )}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 16, lineHeight: '21px', fontWeight: 700 }}>
                      {cut.pre}
                      {cut.hit && <mark className="hit">{cut.hit}</mark>}
                      {cut.post}
                    </span>
                    <span style={{ display: 'block', marginTop: 2, fontSize: 13, lineHeight: '17px', color: 'var(--muted-text)' }}>
                      {r.name}
                    </span>
                  </span>
                  <span
                    className="tabular"
                    style={{
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      height: 34,
                      padding: '0 13px',
                      borderRadius: 17,
                      background: badge.bg,
                      color: badge.fg,
                      fontSize: 14,
                      fontWeight: 800,
                    }}
                  >
                    {r.kind === 'image' ? 'Image' : formatTimeMs(r.startMs)}
                  </span>
                </button>
              );
            })}

            {rows.length === 0 && (
              <p style={{ margin: '24px 12px', fontSize: 18, fontWeight: 600, color: 'var(--muted-text)' }}>
                {query.trim() ? 'No matches yet' : 'Type a word you heard or saw'}
              </p>
            )}
          </div>

          {active && (
            <div
              style={{
                width: 340,
                flexShrink: 0,
                alignSelf: 'flex-start',
                background: 'var(--ink)',
                borderRadius: 28,
                padding: 12,
                color: 'var(--white)',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: 196,
                  borderRadius: 19,
                  overflow: 'hidden',
                  background: 'var(--ink-panel)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {previewThumb ? (
                  <img src={previewThumb} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <VideoIcon size={36} color="#7F9CFF" />
                )}
              </div>
              <p style={{ margin: '14px 8px', fontSize: 16, lineHeight: '21px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {active.name}
              </p>
              <button
                type="button"
                className="btn-yellow"
                style={{ width: '100%', height: 52, fontSize: 16 }}
                onClick={() => openSelected(active)}
              >
                {active.kind === 'image' ? 'Open image' : `Play from ${formatTimeMs(active.startMs)}`}
              </button>
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            height: 54,
            padding: '0 22px',
            flexShrink: 0,
            background: 'var(--ground)',
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--muted-text)',
          }}
        >
          <kbd className="kcap is-white">↑</kbd>
          <kbd className="kcap is-white">↓</kbd>
          <span>choose</span>
          <kbd className="kcap is-white" style={{ marginLeft: 14 }}>
            Enter
          </kbd>
          <span>open</span>
          <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
            Open from any app with
            <kbd className="kcap is-white">{defaultQuickShortcut()}</kbd>
          </span>
        </div>
      </section>
    </div>
  );
};
