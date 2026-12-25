import React, { useState } from 'react';
import { FolderIcon, PlayIcon, SearchIcon, VideoIcon } from '../components/Icons';
import { resolveLocalFileSrc } from '../lib/ipc';
import { formatTimeMs, isTauriRuntime } from '../lib/platform';
import type { HomeData } from '../lib/types';

interface HomeScreenProps {
  data: HomeData;
  onSearch: (query: string) => void;
  onOpenMoment: (mediaId: string, startMs: number) => void;
  onOpenFolders: () => void;
  onOpenProcessing: () => void;
}

const COLLECTION_COLORS = {
  coral: { bg: '#FF7A59', fg: '#0C1B4D' },
  mint: { bg: '#8FE0C0', fg: '#0C1B4D' },
  cobalt: { bg: '#1F4BFF', fg: '#FFFFFF' },
  blue: { bg: '#A9BFFF', fg: '#0C1B4D' },
} as const;

export const HomeScreen: React.FC<HomeScreenProps> = ({
  data,
  onSearch,
  onOpenMoment,
  onOpenFolders,
  onOpenProcessing,
}) => {
  const [query, setQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch(query);
  };

  const hasNothingYet =
    data.indexedVideoCount === 0 &&
    data.indexedImageCount === 0 &&
    data.recentMoments.length === 0 &&
    data.collections.length === 0;

  return (
    <main
      className="scroll-area"
      style={{
        flex: 1,
        minWidth: 0,
        padding: '22px 28px 28px',
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
      }}
    >
      {/* Yellow Hero Search Banner */}
      <section
        style={{
          position: 'relative',
          marginTop: 18,
          borderRadius: 40,
          background: 'var(--yellow)',
          padding: '32px 36px',
          overflow: 'hidden',
          flexShrink: 0,
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: '-80px',
            top: '-120px',
            width: 520,
            height: 520,
            borderRadius: '50%',
            background: 'var(--yellow-light)',
            pointerEvents: 'none',
          }}
        />
        <div style={{ position: 'relative', maxWidth: 740 }}>
          <h1
            style={{
              margin: '0 0 20px',
              fontSize: 'clamp(34px, 3.6vw, 48px)',
              lineHeight: 1.08,
              fontWeight: 800,
              letterSpacing: '-1.8px',
            }}
          >
            What did you see or hear?
          </h1>

          <form
            onSubmit={handleSubmit}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              height: 72,
              padding: '0 12px',
              borderRadius: 36,
              background: 'var(--white)',
            }}
          >
            <button
              type="submit"
              aria-label="Search"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 50,
                height: 50,
                borderRadius: 25,
                border: 0,
                background: 'var(--cobalt)',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <SearchIcon size={24} color="#FFFFFF" strokeWidth={2.8} />
            </button>
            <label htmlFor="home-search-input" className="sr-only">
              Search spoken words, on-screen text, or screenshots
            </label>
            <input
              id="home-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search spoken words, on-screen text, or screenshots"
              autoComplete="off"
              style={{
                flex: 1,
                minWidth: 0,
                height: 50,
                border: 0,
                outline: 0,
                background: 'transparent',
                fontSize: 18,
                fontWeight: 600,
                color: 'var(--ink)',
              }}
            />
          </form>

          {data.recentSearches.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 8,
                marginTop: 18,
                fontSize: 15,
                fontWeight: 700,
              }}
            >
              <span>Recent</span>
              {data.recentSearches.slice(0, 6).map((s) => (
                <button
                  key={s.text}
                  type="button"
                  onClick={() => onSearch(s.text)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    height: 40,
                    padding: '0 16px',
                    border: 0,
                    borderRadius: 20,
                    background: 'var(--ink)',
                    color: 'var(--white)',
                    fontSize: 14,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {s.text}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Empty state when nothing is indexed yet */}
      {hasNothingYet && (
        <section
          style={{
            background: 'var(--white)',
            borderRadius: 32,
            padding: '32px 36px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 24,
          }}
        >
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 24,
              background: 'var(--pale-blue)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <FolderIcon size={36} color="#1233C4" />
          </div>
          <div style={{ flex: '1 1 320px' }}>
            <h2 style={{ margin: '0 0 6px', fontSize: 24, fontWeight: 800 }}>
              {data.folderCount > 0 ? 'Your videos are waiting to be read' : 'Nothing indexed yet'}
            </h2>
            <p style={{ margin: 0, fontSize: 16, color: 'var(--muted-text)' }}>
              {data.folderCount > 0
                ? `${data.waitingVideoCount} videos are queued. Start processing to make every spoken word and screenshot searchable.`
                : 'Choose folders on this computer containing videos, screen recordings, or images. Everything stays private and offline.'}
            </p>
            {!isTauriRuntime() && (
              <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--deep-cobalt)', fontWeight: 600 }}>
                Browser preview mode: launch the desktop app via Tauri to index real local folders and search with SQLite FTS5.
              </p>
            )}
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <button type="button" className="btn-primary" onClick={onOpenFolders}>
              Choose folders
            </button>
            {data.folderCount > 0 && (
              <button type="button" className="btn-secondary" onClick={onOpenProcessing}>
                View queue
              </button>
            )}
          </div>
        </section>
      )}

      {/* Jump back in — real recent moments only */}
      {data.recentMoments.length > 0 && (
        <section>
          <h2 style={{ margin: '4px 4px 12px', fontSize: 22, lineHeight: '27px', fontWeight: 800, letterSpacing: '-0.4px' }}>
            Jump back in
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: 16,
            }}
          >
            {data.recentMoments.slice(0, 3).map((m) => {
              const thumb = resolveLocalFileSrc(m.thumbnailPath);
              return (
                <button
                  key={`${m.mediaId}-${m.timestampMs}`}
                  type="button"
                  onClick={() => onOpenMoment(m.mediaId, m.timestampMs)}
                  style={{
                    position: 'relative',
                    background: 'var(--ink)',
                    color: 'var(--white)',
                    border: 0,
                    padding: 0,
                    borderRadius: 30,
                    overflow: 'hidden',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: 196,
                      background: 'var(--ink-panel)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {thumb ? (
                      <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    ) : (
                      <VideoIcon size={40} color="#7F9CFF" />
                    )}
                  </div>
                  <span
                    className="tabular"
                    style={{
                      position: 'absolute',
                      left: 14,
                      top: 14,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      height: 34,
                      padding: '0 13px 0 9px',
                      borderRadius: 17,
                      background: 'var(--yellow)',
                      color: 'var(--ink)',
                      fontSize: 15,
                      fontWeight: 800,
                    }}
                  >
                    <PlayIcon size={15} color="#0C1B4D" />
                    {formatTimeMs(m.timestampMs)}
                  </span>
                  <div
                    style={{
                      padding: '13px 18px 0',
                      fontSize: 17,
                      lineHeight: '22px',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    “{m.snippet}”
                  </div>
                  <div
                    style={{
                      padding: '3px 18px 15px',
                      fontSize: 14,
                      color: 'var(--ink-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {m.name}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Collections by folder — real folders with indexed content only */}
      {data.collections.length > 0 && (
        <section>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
              gap: 16,
            }}
          >
            {data.collections.map((c) => {
              const colors = COLLECTION_COLORS[c.tone];
              const thumb = resolveLocalFileSrc(c.thumbnailPath);
              const label =
                c.videoCount > 0 && c.imageCount > 0
                  ? `${c.videoCount} videos, ${c.imageCount} images`
                  : c.videoCount > 0
                    ? `${c.videoCount} ${c.videoCount === 1 ? 'video' : 'videos'}`
                    : `${c.imageCount} ${c.imageCount === 1 ? 'image' : 'images'}`;
              return (
                <button
                  key={c.folderId}
                  type="button"
                  onClick={() => onSearch('')}
                  style={{
                    position: 'relative',
                    height: 168,
                    border: 0,
                    padding: 0,
                    borderRadius: 28,
                    background: colors.bg,
                    color: colors.fg,
                    textAlign: 'left',
                    overflow: 'hidden',
                    cursor: 'pointer',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      left: 18,
                      top: 16,
                      right: 18,
                      fontSize: 17,
                      lineHeight: '21px',
                      fontWeight: 800,
                    }}
                  >
                    {c.name}
                  </span>
                  <span
                    style={{
                      position: 'absolute',
                      left: 18,
                      bottom: 16,
                      fontSize: 14,
                      fontWeight: 600,
                    }}
                  >
                    {label}
                  </span>
                  {thumb && (
                    <img
                      src={thumb}
                      alt=""
                      style={{
                        position: 'absolute',
                        right: -22,
                        bottom: -14,
                        width: 132,
                        height: 92,
                        objectFit: 'cover',
                        borderRadius: 16,
                        border: '4px solid #FFFFFF',
                        transform: 'rotate(-7deg)',
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
};
