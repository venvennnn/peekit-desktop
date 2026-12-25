import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BackIcon,
  CheckIcon,
  CopyIcon,
  FolderIcon,
  NextMatchIcon,
  PauseIcon,
  PlayIcon,
  PrevMatchIcon,
  ShareIcon,
} from '../components/Icons';
import { Waveform } from '../components/Waveform';
import { WindowControls } from '../components/WindowControls';
import { api, resolveLocalFileSrc } from '../lib/ipc';
import { formatTimeMs, isMacOS, revealLabel, splitHighlight } from '../lib/platform';
import type { MediaDetail, SearchMatchHit } from '../lib/types';

interface PlayerScreenProps {
  mediaId: string;
  initialMs: number;
  query: string;
  onBack: () => void;
}

export const PlayerScreen: React.FC<PlayerScreenProps> = ({
  mediaId,
  initialMs,
  query,
  onBack,
}) => {
  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [currentMs, setCurrentMs] = useState(initialMs);
  const [isPlaying, setIsPlaying] = useState(false);
  const [tab, setTab] = useState<'spoken' | 'screen'>('spoken');
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getMediaDetail(mediaId)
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
  }, [mediaId]);

  const matches: SearchMatchHit[] = useMemo(() => {
    if (!detail || !query.trim()) return [];
    const q = query.trim().toLowerCase();
    const s = detail.speechSegments
      .filter((l) => l.text.toLowerCase().includes(q))
      .map((l) => ({ id: l.id, kind: 'spoken' as const, startMs: l.startMs, endMs: l.endMs, text: l.text }));
    const x = detail.screenTexts
      .filter((l) => l.text.toLowerCase().includes(q))
      .map((l) => ({
        id: l.id,
        kind: detail.type === 'image' ? ('image' as const) : ('screen' as const),
        startMs: l.startMs,
        endMs: l.endMs,
        text: l.text,
      }));
    return [...s, ...x].sort((a, b) => a.startMs - b.startMs);
  }, [detail, query]);

  const seekTo = (ms: number) => {
    setCurrentMs(ms);
    const v = videoRef.current;
    if (v && Number.isFinite(v.duration)) {
      v.currentTime = Math.min(v.duration, Math.max(0, ms / 1000));
    }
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

  const jumpPrev = () => {
    if (!matches.length) return;
    const prev = [...matches].reverse().find((m) => m.startMs < currentMs - 500) ?? matches[matches.length - 1];
    seekTo(prev.startMs);
  };

  const jumpNext = () => {
    if (!matches.length) return;
    const next = matches.find((m) => m.startMs > currentMs + 500) ?? matches[0];
    seekTo(next.startMs);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
      else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'F3') {
        e.preventDefault();
        if (e.shiftKey) jumpPrev();
        else jumpNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const lines = tab === 'spoken' ? detail?.speechSegments ?? [] : detail?.screenTexts ?? [];
  const activeIdx = useMemo(() => {
    let cur = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startMs <= currentMs + 250) cur = i;
    }
    return cur;
  }, [lines, currentMs]);

  const atMatch = matches.findIndex((m) => Math.abs(m.startMs - currentMs) <= 1000);
  const matchBadge = !matches.length
    ? null
    : atMatch >= 0
      ? `Match ${atMatch + 1} of ${matches.length}`
      : `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;

  const videoSrc = detail?.playbackUrl ? resolveLocalFileSrc(detail.playbackUrl) : null;
  const thumbSrc = resolveLocalFileSrc(detail?.thumbnailPath ?? null);

  const handleCopy = async () => {
    const text = lines[Math.max(activeIdx, 0)]?.text ?? '';
    if (!text) return;
    await api.copyText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleShare = async () => {
    setShareNote('Making 15-second clip…');
    try {
      const out = await api.shareClip(mediaId, currentMs);
      setShareNote(`Saved: ${out}`);
      window.setTimeout(() => setShareNote(null), 4000);
    } catch {
      setShareNote('Could not create clip yet.');
      window.setTimeout(() => setShareNote(null), 3000);
    }
  };

  return (
    <div
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        background: 'var(--ink)',
        color: 'var(--white)',
        display: 'flex',
        gap: 20,
        padding: isMacOS() ? '28px 20px 20px' : '0 20px 20px',
        overflow: 'hidden',
      }}
    >
      <WindowControls tone="light" />

      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 72, flexShrink: 0 }}>
          <button
            type="button"
            aria-label="Back to results"
            onClick={onBack}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 46,
              height: 46,
              border: 0,
              borderRadius: 23,
              background: 'var(--ink-panel)',
              cursor: 'pointer',
            }}
          >
            <BackIcon size={22} color="#FFFFFF" />
          </button>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: '-0.4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {detail?.name ?? 'Loading…'}
          </h1>
          {matchBadge && (
            <span
              style={{
                height: 32,
                display: 'flex',
                alignItems: 'center',
                padding: '0 14px',
                borderRadius: 16,
                background: 'var(--yellow)',
                color: 'var(--ink)',
                fontSize: 14,
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              {matchBadge}
            </span>
          )}
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: 32,
            background: 'var(--ink-panel)',
            overflow: 'hidden',
            marginTop: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {videoSrc && detail?.type === 'video' ? (
            <video
              ref={videoRef}
              src={videoSrc}
              poster={thumbSrc ?? undefined}
              onLoadedMetadata={(e) => {
                if (initialMs > 0) {
                  e.currentTarget.currentTime = initialMs / 1000;
                }
              }}
              onTimeUpdate={(e) => setCurrentMs(Math.round(e.currentTarget.currentTime * 1000))}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          ) : thumbSrc ? (
            <img src={thumbSrc} alt={detail?.name ?? 'Media preview'} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          ) : (
            <p style={{ color: 'var(--ink-muted)', fontSize: 16, fontWeight: 600 }}>
              {detail?.isPreparingProxy ? 'Preparing playable H.264 copy…' : 'Open inside the desktop app to play local video.'}
            </p>
          )}
        </div>

        {detail?.type === 'video' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '20px 4px 14px', flexShrink: 0 }}>
              <span className="tabular" style={{ width: 66, fontSize: 21, fontWeight: 800 }}>
                {formatTimeMs(currentMs)}
              </span>
              <Waveform
                levels={detail.audioLevels}
                durationMs={detail.durationMs}
                currentMs={currentMs}
                hits={matches}
                onSeek={seekTo}
                size="lg"
              />
              <span className="tabular" style={{ fontSize: 16, fontWeight: 600, color: 'var(--ink-muted)' }}>
                {formatTimeMs(detail.durationMs)}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, flexShrink: 0 }}>
              <button
                type="button"
                aria-label="Previous match"
                onClick={jumpPrev}
                style={{ width: 46, height: 46, border: 0, borderRadius: 23, background: 'var(--ink-panel)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <PrevMatchIcon color="#FFFFFF" />
              </button>
              <button
                type="button"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={togglePlay}
                style={{ width: 84, height: 60, border: 0, borderRadius: 24, background: 'var(--yellow)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                {isPlaying ? <PauseIcon size={28} color="#0C1B4D" /> : <PlayIcon size={28} color="#0C1B4D" />}
              </button>
              <button
                type="button"
                aria-label="Next match"
                onClick={jumpNext}
                style={{ width: 46, height: 46, border: 0, borderRadius: 23, background: 'var(--ink-panel)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <NextMatchIcon color="#FFFFFF" />
              </button>
            </div>
          </>
        )}
      </main>

      <aside
        style={{
          width: 412,
          flexShrink: 0,
          marginTop: 56,
          background: 'var(--white)',
          color: 'var(--ink)',
          borderRadius: 32,
          padding: 14,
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

        <div className="scroll-area" style={{ flex: 1, minHeight: 0, padding: '6px 0' }}>
          {lines.map((line, i) => {
            const isActive = i === activeIdx;
            const cut = splitHighlight(line.text, query);
            return (
              <button
                key={line.id}
                type="button"
                onClick={() => seekTo(line.startMs)}
                style={{
                  display: 'flex',
                  gap: 12,
                  width: '100%',
                  minHeight: 44,
                  padding: '10px 14px',
                  border: 0,
                  borderRadius: 20,
                  background: !isActive ? 'transparent' : tab === 'spoken' ? 'var(--cobalt)' : 'var(--pale-coral)',
                  color: isActive && tab === 'spoken' ? 'var(--white)' : 'var(--ink)',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span
                  className="tabular"
                  style={{
                    flexShrink: 0,
                    width: 48,
                    fontSize: 14,
                    lineHeight: '23px',
                    fontWeight: 800,
                    color: tab === 'screen' ? 'var(--coral-ink)' : isActive ? 'var(--white)' : 'var(--deep-cobalt)',
                  }}
                >
                  {formatTimeMs(line.startMs)}
                </span>
                <span style={{ flex: 1, fontSize: 16, lineHeight: '23px', fontWeight: isActive ? 700 : 500 }}>
                  {cut.pre}
                  {cut.hit && <mark className="hit">{cut.hit}</mark>}
                  {cut.post}
                </span>
              </button>
            );
          })}
          {lines.length === 0 && (
            <p style={{ margin: '18px 14px', fontSize: 16, color: 'var(--muted-text)' }}>
              {tab === 'spoken' ? 'No speech found in this file.' : 'No on-screen text found in this file.'}
            </p>
          )}
        </div>

        {shareNote && (
          <div className="status-banner info" style={{ marginTop: 8, padding: '8px 12px', fontSize: 13 }}>
            {shareNote}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, paddingTop: 8 }}>
          <button type="button" className="btn-secondary" onClick={handleCopy}>
            {copied ? <CheckIcon size={18} color="#1233C4" /> : <CopyIcon size={18} color="#1233C4" />}
            {copied ? 'Copied' : 'Copy text'}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => detail && api.revealInFileManager(detail.path)}
          >
            <FolderIcon size={18} color="#1233C4" />
            {revealLabel()}
          </button>
        </div>
        <button
          type="button"
          className="btn-primary"
          style={{ width: '100%', height: 46, marginTop: 8, fontSize: 14 }}
          disabled={!detail || detail.type !== 'video'}
          onClick={handleShare}
        >
          <ShareIcon size={18} color="#FFFFFF" />
          Share a 15-second clip
        </button>
      </aside>
    </div>
  );
};
