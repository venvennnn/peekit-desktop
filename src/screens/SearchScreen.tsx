import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  ExpandIcon,
  FolderIcon,
  ImageIcon,
  LockIcon,
  MicIcon,
  NextMatchIcon,
  PauseIcon,
  PlayIcon,
  PrevMatchIcon,
  ScreenTextIcon,
  SearchIcon,
  ShareIcon,
  VideoIcon,
} from '../components/Icons';
import { Waveform } from '../components/Waveform';
import { api, resolveLocalFileSrc } from '../lib/ipc';
import { formatTimeMs, isTauriRuntime, revealLabel, splitHighlight } from '../lib/platform';
import type {
  MatchKind,
  MediaDetail,
  SearchFilter,
  SearchMatchHit,
  SearchResponse,
} from '../lib/types';

const FILTERS: SearchFilter[] = ['All', 'Videos', 'Spoken Audio', 'On-Screen Text', 'Images'];

const KIND_META: Record<MatchKind, { label: string; bg: string; fg: string; solid: string; on: string }> = {
  spoken: { label: 'Spoken', bg: '#DDE5FF', fg: '#1233C4', solid: '#1F4BFF', on: '#FFFFFF' },
  screen: { label: 'On-Screen', bg: '#FFE3DA', fg: '#A02E10', solid: '#FF7A59', on: '#0C1B4D' },
  image: { label: 'Image', bg: '#D3F3E5', fg: '#0B5C40', solid: '#8FE0C0', on: '#0C1B4D' },
};

const KindGlyph: React.FC<{ kind: MatchKind; color: string; size?: number }> = ({ kind, color, size = 13 }) => {
  if (kind === 'spoken') return <MicIcon size={size} color={color} strokeWidth={2.6} />;
  if (kind === 'screen') return <ScreenTextIcon size={size} color={color} strokeWidth={2.6} />;
  return <ImageIcon size={size} color={color} strokeWidth={2.6} />;
};

interface SearchScreenProps {
  query: string;
  onQueryChange: (q: string) => void;
  onOpenFullPlayer: (mediaId: string, startMs: number, query: string) => void;
  onOpenUnlock: (lockedCount: number) => void;
  onProcessNow: () => void;
  onOpenFolders: () => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
}

export const SearchScreen: React.FC<SearchScreenProps> = ({
  query,
  onQueryChange,
  onOpenFullPlayer,
  onOpenUnlock,
  onProcessNow,
  onOpenFolders,
  searchInputRef,
}) => {
  const [filter, setFilter] = useState<SearchFilter>('All');
  const [response, setResponse] = useState<SearchResponse>({
    query: '',
    filter: 'All',
    totalHits: 0,
    totalFiles: 0,
    groups: [],
    lockedMatchCount: 0,
    waitingVideoCount: 0,
    usedTypoFallback: false,
    elapsedMs: 0,
  });
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [tab, setTab] = useState<'spoken' | 'screen'>('spoken');
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [leftWidth, setLeftWidth] = useState(424);
  const [userReadingTranscript, setUserReadingTranscript] = useState(false);

  const searchCounterRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const transcriptBoxRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; w: number } | null>(null);

  // Debounced live search (100 ms) with stale result cancellation
  useEffect(() => {
    const id = ++searchCounterRef.current;
    const timer = window.setTimeout(async () => {
      const res = await api.search(query, filter, id);
      if (id !== searchCounterRef.current) return;
      setResponse(res);
      if (res.groups.length > 0) {
        const stillPresent = res.groups.find((g) => g.mediaId === selectedMediaId);
        if (!stillPresent) {
          const first = res.groups[0];
          setSelectedMediaId(first.mediaId);
          setCurrentMs(first.bestHit.startMs);
          setTab(first.bestHit.kind === 'spoken' ? 'spoken' : 'screen');
        }
      } else {
        setSelectedMediaId(null);
        setDetail(null);
      }
    }, 100);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, filter]);

  // Load media detail whenever selection changes
  useEffect(() => {
    if (!selectedMediaId || !isTauriRuntime()) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    api
      .getMediaDetail(selectedMediaId)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          if (d.speechSegments.length === 0 && d.screenTexts.length > 0) {
            setTab('screen');
          }
        }
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedMediaId]);

  const selectedGroup = useMemo(
    () => response.groups.find((g) => g.mediaId === selectedMediaId) ?? null,
    [response.groups, selectedMediaId],
  );

  const activeHits: SearchMatchHit[] = useMemo(() => selectedGroup?.hits ?? [], [selectedGroup]);

  const transcriptLines = tab === 'spoken' ? detail?.speechSegments ?? [] : detail?.screenTexts ?? [];

  const activeLineIdx = useMemo(() => {
    if (!transcriptLines.length) return -1;
    if (detail?.type === 'image') {
      const q = query.trim().toLowerCase();
      return q ? transcriptLines.findIndex((l) => l.text.toLowerCase().includes(q)) : 0;
    }
    let cur = -1;
    for (let i = 0; i < transcriptLines.length; i++) {
      if (transcriptLines[i].startMs <= currentMs + 250) cur = i;
    }
    return cur;
  }, [transcriptLines, detail?.type, currentMs, query]);

  // Auto-scroll active transcript line unless user manually scrolled to read elsewhere
  useEffect(() => {
    if (userReadingTranscript || activeLineIdx < 0) return;
    const box = transcriptBoxRef.current;
    if (!box) return;
    const row = box.querySelector<HTMLElement>(`[data-line-idx="${activeLineIdx}"]`);
    if (row) {
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeLineIdx, userReadingTranscript]);

  // Global keyboard shortcuts (Space plays/pauses outside inputs, F3/Shift+F3 jumps matches, F11 full view)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA';
      if (e.key === 'F3') {
        e.preventDefault();
        if (e.shiftKey) jumpPrevMatch();
        else jumpNextMatch();
      } else if (e.key === 'F11' && selectedMediaId) {
        e.preventDefault();
        onOpenFullPlayer(selectedMediaId, currentMs, query);
      } else if (e.key === ' ' && !inInput && detail?.type === 'video') {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const seekTo = (ms: number) => {
    setCurrentMs(ms);
    setUserReadingTranscript(false);
    const v = videoRef.current;
    if (v && Number.isFinite(v.duration)) {
      v.currentTime = Math.min(v.duration, Math.max(0, ms / 1000));
    }
  };

  const selectResult = (mediaId: string, hit: SearchMatchHit) => {
    setSelectedMediaId(mediaId);
    setTab(hit.kind === 'spoken' ? 'spoken' : 'screen');
    setUserReadingTranscript(false);
    seekTo(hit.startMs);
    api.recordRecentMoment(mediaId, hit.startMs, hit.text, hit.kind).catch(() => {});
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const jumpPrevMatch = () => {
    if (!activeHits.length) return;
    const prev = [...activeHits].reverse().find((h) => h.startMs < currentMs - 500) ?? activeHits[activeHits.length - 1];
    selectResult(selectedGroup!.mediaId, prev);
  };

  const jumpNextMatch = () => {
    if (!activeHits.length) return;
    const next = activeHits.find((h) => h.startMs > currentMs + 500) ?? activeHits[0];
    selectResult(selectedGroup!.mediaId, next);
  };

  const handleCopy = async () => {
    const text = transcriptLines[Math.max(activeLineIdx, 0)]?.text ?? selectedGroup?.bestHit.text ?? '';
    if (!text) return;
    await api.copyText(text);
    setCopied(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
  };

  const handleShareClip = async () => {
    if (!selectedGroup) return;
    setShareNote('Making 15-second clip…');
    try {
      const clipPath = await api.shareClip(selectedGroup.mediaId, currentMs);
      setShareNote(`Saved clip: ${clipPath}`);
      window.setTimeout(() => setShareNote(null), 4000);
    } catch {
      setShareNote('Could not create clip yet. Make sure FFmpeg is available.');
      window.setTimeout(() => setShareNote(null), 3500);
    }
  };

  const moveSelection = (delta: number) => {
    if (!response.groups.length) return;
    const idx = response.groups.findIndex((g) => g.mediaId === selectedMediaId);
    const nextIdx = Math.min(response.groups.length - 1, Math.max(0, (idx < 0 ? 0 : idx) + delta));
    const g = response.groups[nextIdx];
    selectResult(g.mediaId, g.bestHit);
  };

  const startDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, w: leftWidth };
  };

  const onDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragStartRef.current) return;
    const next = dragStartRef.current.w + (e.clientX - dragStartRef.current.x);
    setLeftWidth(Math.min(620, Math.max(290, next)));
  };

  const endDrag = () => {
    dragStartRef.current = null;
  };

  const countLabel = !query.trim()
    ? 'Type a word you heard or saw'
    : `${response.totalHits} ${response.totalHits === 1 ? 'match' : 'matches'} in ${response.totalFiles} ${response.totalFiles === 1 ? 'file' : 'files'}`;

  const currentMatchIndex = activeHits.findIndex((h) => Math.abs(h.startMs - currentMs) <= 1000);
  const matchPosLabel = !activeHits.length
    ? 'No matches'
    : currentMatchIndex >= 0
      ? `Match ${currentMatchIndex + 1} of ${activeHits.length}`
      : `${activeHits.length} ${activeHits.length === 1 ? 'match' : 'matches'}`;

  const previewVideoSrc = detail?.playbackUrl ? resolveLocalFileSrc(detail.playbackUrl) : null;
  const previewThumbSrc = resolveLocalFileSrc(detail?.thumbnailPath ?? selectedGroup?.thumbnailPath ?? null);
  const activeImageBbox = detail?.type === 'image' ? selectedGroup?.bestHit.bbox : null;

  return (
    <main
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        padding: '20px 22px 20px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <h1 className="sr-only">Search</h1>

      {/* Search bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginRight: 148,
          height: 60,
          flexShrink: 0,
          padding: '0 8px',
          borderRadius: 30,
          background: 'var(--white)',
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 46,
            height: 46,
            borderRadius: 23,
            background: 'var(--yellow)',
            flexShrink: 0,
          }}
        >
          <SearchIcon size={22} color="#0C1B4D" strokeWidth={2.8} />
        </span>
        <label htmlFor="search-page-input" className="sr-only">
          Search your videos and images
        </label>
        <input
          ref={searchInputRef}
          id="search-page-input"
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              moveSelection(1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              moveSelection(-1);
            }
          }}
          placeholder="Search spoken words, on-screen text, or screenshots"
          autoComplete="off"
          style={{
            flex: 1,
            minWidth: 0,
            height: 48,
            border: 0,
            outline: 0,
            background: 'transparent',
            fontSize: 21,
            fontWeight: 700,
            color: 'var(--ink)',
          }}
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onQueryChange('')}
            style={{
              width: 44,
              height: 44,
              border: 0,
              background: 'transparent',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CloseIcon size={20} color="#4A5680" />
          </button>
        )}
      </div>

      {/* Filter pills */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(f)}
              style={{
                height: 40,
                padding: '0 17px',
                border: 0,
                borderRadius: 20,
                fontSize: 14,
                fontWeight: 700,
                background: active ? 'var(--cobalt)' : 'var(--white)',
                color: active ? 'var(--white)' : 'var(--ink)',
                cursor: 'pointer',
              }}
            >
              {f}
            </button>
          );
        })}
        <span
          style={{
            marginLeft: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--muted-text)',
          }}
        >
          <kbd className="kcap">↑</kbd>
          <kbd className="kcap">↓</kbd>
          to move through results
        </span>
      </div>

      {/* Split Pane: Results | Divider | Preview */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 4 }}>
        {/* Left: Results */}
        <section
          aria-label="Results"
          style={{
            width: leftWidth,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
          }}
        >
          <p aria-live="polite" style={{ margin: '0 6px 10px', fontSize: 15, lineHeight: '20px', fontWeight: 700, color: 'var(--muted-text)' }}>
            {countLabel}
            {response.usedTypoFallback ? ' (closest matches)' : ''}
          </p>

          <div
            className="scroll-area"
            style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10, paddingRight: 4 }}
          >
            {response.groups.map((g) => {
              const isSelected = g.mediaId === selectedMediaId;
              const cut = splitHighlight(g.bestHit.text, query);
              const thumb = resolveLocalFileSrc(g.thumbnailPath);
              const kinds = (['spoken', 'screen', 'image'] as MatchKind[]).filter((k) => g.hits.some((h) => h.kind === k));

              return (
                <article
                  key={g.mediaId}
                  style={{
                    flexShrink: 0,
                    borderRadius: 26,
                    background: isSelected ? 'var(--pale-blue)' : 'var(--white)',
                    border: `3px solid ${isSelected ? 'var(--cobalt)' : 'transparent'}`,
                    padding: 9,
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => selectResult(g.mediaId, g.bestHit)}
                    style={{
                      display: 'flex',
                      gap: 13,
                      width: '100%',
                      border: 0,
                      padding: 0,
                      background: 'transparent',
                      color: 'var(--ink)',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        position: 'relative',
                        flexShrink: 0,
                        width: 132,
                        height: 94,
                        borderRadius: 17,
                        overflow: 'hidden',
                        background: 'var(--ink-panel)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {thumb ? (
                        <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                      ) : g.type === 'image' ? (
                        <ImageIcon size={28} color="#8FE0C0" />
                      ) : (
                        <VideoIcon size={28} color="#7F9CFF" />
                      )}
                      {g.type === 'video' && g.durationMs > 0 && (
                        <span
                          className="tabular"
                          style={{
                            position: 'absolute',
                            right: 6,
                            bottom: 6,
                            padding: '1px 7px',
                            borderRadius: 9,
                            background: 'var(--ink)',
                            color: 'var(--white)',
                            fontSize: 13,
                            lineHeight: '18px',
                            fontWeight: 700,
                          }}
                        >
                          {formatTimeMs(g.durationMs)}
                        </span>
                      )}
                    </span>

                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {kinds.map((k) => (
                          <span key={k} className={`kind-pill ${k}`}>
                            <KindGlyph kind={k} color={KIND_META[k].fg} />
                            {KIND_META[k].label}
                          </span>
                        ))}
                      </span>
                      <span style={{ fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>
                        {cut.pre}
                        {cut.hit && <mark className="hit">{cut.hit}</mark>}
                        {cut.post}
                      </span>
                      <span
                        style={{
                          fontSize: 13,
                          lineHeight: '17px',
                          color: 'var(--muted-text)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {g.name}
                      </span>
                    </span>
                  </button>

                  {g.type === 'video' && g.hits.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {g.hits.map((h) => {
                        const meta = KIND_META[h.kind];
                        return (
                          <button
                            key={h.id}
                            type="button"
                            aria-label={`Play from ${formatTimeMs(h.startMs)}, ${meta.label}`}
                            onClick={() => selectResult(g.mediaId, h)}
                            className="tabular"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              height: 34,
                              marginTop: 9,
                              padding: '0 13px 0 10px',
                              border: 0,
                              borderRadius: 17,
                              background: meta.solid,
                              color: meta.on,
                              fontSize: 14,
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            <KindGlyph kind={h.kind} color={meta.on} size={14} />
                            {formatTimeMs(h.startMs)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}

            {/* No matches state */}
            {query.trim() && response.groups.length === 0 && (
              <div style={{ background: 'var(--white)', borderRadius: 26, padding: 22 }}>
                <h2 style={{ margin: '0 0 8px', fontSize: 21, lineHeight: '26px', fontWeight: 800 }}>
                  No matches for “{query.trim()}” yet
                </h2>
                <p style={{ margin: '0 0 16px', fontSize: 15, lineHeight: '22px', color: 'var(--muted-text)' }}>
                  {response.waitingVideoCount > 0
                    ? `${response.waitingVideoCount} ${response.waitingVideoCount === 1 ? 'video is' : 'videos are'} still waiting, so the moment you want may be in one of them.`
                    : 'Try a different word, shorter prefix, or add more folders to search.'}
                </p>
                {response.waitingVideoCount > 0 ? (
                  <button type="button" className="btn-primary" style={{ height: 46, padding: '0 22px', fontSize: 15 }} onClick={onProcessNow}>
                    Process now
                  </button>
                ) : (
                  <button type="button" className="btn-secondary" onClick={onOpenFolders}>
                    Choose folders
                  </button>
                )}
              </div>
            )}

            {/* Empty query helper */}
            {!query.trim() && response.groups.length === 0 && (
              <div style={{ background: 'var(--white)', borderRadius: 26, padding: 22 }}>
                <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800 }}>Ready to search</h2>
                <p style={{ margin: 0, fontSize: 15, color: 'var(--muted-text)' }}>
                  Type a spoken word, something shown on screen, or a filename. Use quotes for an exact phrase.
                </p>
              </div>
            )}
          </div>

          {/* Locked match banner — strictly hidden when count is 0 */}
          {response.lockedMatchCount > 0 && (
            <button
              type="button"
              onClick={() => onOpenUnlock(response.lockedMatchCount)}
              style={{
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                minHeight: 52,
                marginTop: 10,
                padding: '0 18px',
                border: 0,
                borderRadius: 26,
                background: 'var(--yellow)',
                color: 'var(--ink)',
                fontSize: 15,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <LockIcon size={20} color="#0C1B4D" />
              <span>
                {response.lockedMatchCount} more {response.lockedMatchCount === 1 ? 'match' : 'matches'} in older videos
              </span>
              <span style={{ marginLeft: 'auto', fontWeight: 800 }}>Unlock</span>
            </button>
          )}
        </section>

        {/* Draggable split divider */}
        <button
          type="button"
          className="split-divider"
          aria-label="Resize results and preview panels"
          onPointerDown={startDrag}
          onPointerMove={onDrag}
          onPointerUp={endDrag}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setLeftWidth((w) => Math.max(290, w - 24));
            if (e.key === 'ArrowRight') setLeftWidth((w) => Math.min(620, w + 24));
          }}
        />

        {/* Right: Preview + Waveform + Transcript */}
        <section
          aria-label="Preview"
          style={{
            flex: 1,
            minWidth: 0,
            background: 'var(--ink)',
            borderRadius: 32,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {selectedGroup ? (
            <>
              <div style={{ display: 'flex', gap: 12, padding: '14px 14px 0', flexShrink: 0 }}>
                <div
                  style={{
                    position: 'relative',
                    flex: 1,
                    minWidth: 0,
                    aspectRatio: '16 / 9',
                    maxHeight: 330,
                    borderRadius: 22,
                    background: 'var(--ink-panel)',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {selectedGroup.type === 'video' && previewVideoSrc ? (
                    <video
                      ref={videoRef}
                      src={previewVideoSrc}
                      poster={previewThumbSrc ?? undefined}
                      onTimeUpdate={(e) => setCurrentMs(Math.round(e.currentTarget.currentTime * 1000))}
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                      style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                    />
                  ) : previewThumbSrc ? (
                    <>
                      <img
                        src={previewThumbSrc}
                        alt={`Preview of ${selectedGroup.name}`}
                        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                      />
                      {activeImageBbox && (
                        <div
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            left: `${activeImageBbox.x * 100}%`,
                            top: `${activeImageBbox.y * 100}%`,
                            width: `${activeImageBbox.w * 100}%`,
                            height: `${activeImageBbox.h * 100}%`,
                            border: '3px solid #FFD23F',
                            borderRadius: 6,
                            background: 'rgba(255, 210, 63, 0.22)',
                            pointerEvents: 'none',
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <div style={{ color: 'var(--ink-muted)', fontSize: 15, fontWeight: 600 }}>
                      {detail?.isPreparingProxy ? 'Preparing playable copy…' : 'Preview unavailable'}
                    </div>
                  )}
                </div>

                {/* Action stack */}
                <div style={{ width: 124, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => onOpenFullPlayer(selectedGroup.mediaId, currentMs, query)}
                    style={{
                      flex: 1,
                      minHeight: 48,
                      border: 0,
                      borderRadius: 22,
                      background: 'var(--cobalt)',
                      color: 'var(--white)',
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <ExpandIcon size={22} color="#FFFFFF" />
                    Full view
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    style={{
                      flex: 1,
                      minHeight: 48,
                      border: 0,
                      borderRadius: 22,
                      background: 'var(--ink-panel)',
                      color: 'var(--white)',
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    {copied ? <CheckIcon size={20} color="#FFD23F" /> : <CopyIcon size={20} color="#FFD23F" />}
                    <span>{copied ? 'Copied' : 'Copy text'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShareClip}
                    disabled={selectedGroup.type !== 'video'}
                    style={{
                      flex: 1,
                      minHeight: 48,
                      border: 0,
                      borderRadius: 22,
                      background: 'var(--ink-panel)',
                      color: 'var(--white)',
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: selectedGroup.type === 'video' ? 'pointer' : 'not-allowed',
                      opacity: selectedGroup.type === 'video' ? 1 : 0.45,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <ShareIcon size={20} color="#FFD23F" />
                    <span>Share clip</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => api.revealInFileManager(selectedGroup.path)}
                    style={{
                      flex: 1,
                      minHeight: 48,
                      border: 0,
                      borderRadius: 22,
                      background: 'var(--ink-panel)',
                      color: 'var(--white)',
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <FolderIcon size={20} color="#FFD23F" />
                    <span>{revealLabel()}</span>
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '12px 20px 0',
                  color: 'var(--white)',
                  flexShrink: 0,
                }}
              >
                <h2 style={{ margin: 0, fontSize: 18, lineHeight: '23px', fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {selectedGroup.name}
                </h2>
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>
                  {shareNote ?? matchPosLabel}
                </span>
              </div>

              {selectedGroup.type === 'video' ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 20px 12px', color: 'var(--white)', flexShrink: 0 }}>
                  <button
                    type="button"
                    aria-label="Previous match"
                    onClick={jumpPrevMatch}
                    style={{
                      width: 44,
                      height: 44,
                      border: 0,
                      borderRadius: 22,
                      background: 'var(--ink-panel)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <PrevMatchIcon color="#FFFFFF" />
                  </button>
                  <button
                    type="button"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    onClick={togglePlay}
                    style={{
                      width: 72,
                      height: 50,
                      border: 0,
                      borderRadius: 20,
                      background: 'var(--yellow)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {isPlaying ? <PauseIcon size={26} color="#0C1B4D" /> : <PlayIcon size={26} color="#0C1B4D" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Next match"
                    onClick={jumpNextMatch}
                    style={{
                      width: 44,
                      height: 44,
                      border: 0,
                      borderRadius: 22,
                      background: 'var(--ink-panel)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <NextMatchIcon color="#FFFFFF" />
                  </button>
                  <span className="tabular" style={{ width: 50, fontSize: 16, fontWeight: 800 }}>
                    {formatTimeMs(currentMs)}
                  </span>
                  <Waveform
                    levels={detail?.audioLevels ?? []}
                    durationMs={selectedGroup.durationMs}
                    currentMs={currentMs}
                    hits={activeHits}
                    onSeek={seekTo}
                  />
                  <span className="tabular" style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-muted)' }}>
                    {formatTimeMs(selectedGroup.durationMs)}
                  </span>
                </div>
              ) : (
                <p style={{ margin: '4px 20px 14px', fontSize: 14, color: 'var(--ink-muted)', flexShrink: 0 }}>
                  Text found in this image
                </p>
              )}

              {/* Transcript & On-Screen Text panel */}
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  background: 'var(--white)',
                  borderRadius: '28px 28px 0 0',
                  padding: '12px 14px 8px',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <div
                  role="tablist"
                  aria-label="Text found in this file"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    borderRadius: 23,
                    background: 'var(--ground)',
                    flexShrink: 0,
                  }}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'spoken'}
                    onClick={() => setTab('spoken')}
                    style={{
                      height: 46,
                      border: 0,
                      borderRadius: 23,
                      fontSize: 15,
                      fontWeight: 700,
                      background: tab === 'spoken' ? 'var(--cobalt)' : 'transparent',
                      color: tab === 'spoken' ? 'var(--white)' : 'var(--muted-text)',
                      cursor: 'pointer',
                    }}
                  >
                    Spoken Transcript
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'screen'}
                    onClick={() => setTab('screen')}
                    style={{
                      height: 46,
                      border: 0,
                      borderRadius: 23,
                      fontSize: 15,
                      fontWeight: 700,
                      background: tab === 'screen' ? 'var(--coral)' : 'transparent',
                      color: tab === 'screen' ? 'var(--ink)' : 'var(--muted-text)',
                      cursor: 'pointer',
                    }}
                  >
                    On-Screen Text
                  </button>
                </div>

                <div
                  ref={transcriptBoxRef}
                  className="scroll-area"
                  onWheel={() => setUserReadingTranscript(true)}
                  onTouchMove={() => setUserReadingTranscript(true)}
                  style={{ flex: 1, minHeight: 0, padding: '6px 0' }}
                >
                  {transcriptLines.map((line, idx) => {
                    const isActive = idx === activeLineIdx;
                    const cut = splitHighlight(line.text, query);
                    const bg = !isActive ? 'transparent' : tab === 'spoken' ? 'var(--cobalt)' : 'var(--pale-coral)';
                    const fg = isActive && tab === 'spoken' ? 'var(--white)' : 'var(--ink)';
                    const tc = tab === 'screen' ? 'var(--coral-ink)' : isActive ? 'var(--white)' : 'var(--deep-cobalt)';

                    return (
                      <button
                        key={line.id}
                        type="button"
                        data-line-idx={idx}
                        onClick={() => seekTo(line.startMs)}
                        style={{
                          display: 'flex',
                          gap: 12,
                          width: '100%',
                          minHeight: 44,
                          padding: '10px 14px',
                          border: 0,
                          borderRadius: 20,
                          background: bg,
                          color: fg,
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        {selectedGroup.type === 'video' && (
                          <span className="tabular" style={{ flexShrink: 0, width: 48, fontSize: 14, lineHeight: '23px', fontWeight: 800, color: tc }}>
                            {formatTimeMs(line.startMs)}
                          </span>
                        )}
                        <span style={{ flex: 1, fontSize: 16, lineHeight: '23px', fontWeight: isActive ? 700 : 500 }}>
                          {cut.pre}
                          {cut.hit && <mark className="hit">{cut.hit}</mark>}
                          {cut.post}
                        </span>
                      </button>
                    );
                  })}

                  {transcriptLines.length === 0 && (
                    <p style={{ margin: '18px 14px', fontSize: 16, color: 'var(--muted-text)' }}>
                      {tab === 'spoken' ? 'No speech found in this file.' : 'No on-screen text found in this file.'}
                    </p>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 36,
                textAlign: 'center',
                color: 'var(--ink-muted)',
              }}
            >
              <VideoIcon size={48} color="#7F9CFF" />
              <p style={{ margin: '16px 0 0', fontSize: 18, fontWeight: 700, color: 'var(--white)' }}>
                Pick a result to preview
              </p>
              <p style={{ margin: '6px 0 0', fontSize: 15, maxWidth: 320 }}>
                Video, waveform, and transcript appear side by side so you never lose your place.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
};
