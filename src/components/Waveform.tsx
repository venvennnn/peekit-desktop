import React from 'react';
import type { SearchMatchHit } from '../lib/types';

interface WaveformProps {
  /** Compact normalized loudness samples (0..1) from stored AudioLevels. Empty array draws a plain line. */
  levels: number[];
  durationMs: number;
  currentMs: number;
  hits: SearchMatchHit[];
  onSeek: (ms: number) => void;
  size?: 'md' | 'lg';
}

const MARKER_COLOR = {
  spoken: '#7F9CFF',
  screen: '#FF7A59',
  image: '#8FE0C0',
} as const;

export const Waveform: React.FC<WaveformProps> = ({
  levels,
  durationMs,
  currentMs,
  hits,
  onSeek,
  size = 'md',
}) => {
  const height = size === 'lg' ? 76 : 56;
  const max = Math.max(durationMs, 1);
  const progress = Math.min(1, Math.max(0, currentMs / max));
  const hasRealLevels = levels.length > 0;

  return (
    <div style={{ position: 'relative', flex: 1, height, minWidth: 0 }}>
      {hasRealLevels ? (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          {levels.map((raw, idx) => {
            const amp = Math.max(0.12, Math.min(1, raw));
            const frac = levels.length > 1 ? idx / (levels.length - 1) : 0;
            const barMs = frac * max;
            const matchHere = hits.find((h) => Math.abs(h.startMs - barMs) <= max / (levels.length * 1.6));
            if (matchHere) {
              return (
                <span
                  key={idx}
                  style={{
                    width: 6,
                    height: '92%',
                    borderRadius: 3,
                    background: MARKER_COLOR[matchHere.kind],
                    flexShrink: 0,
                  }}
                />
              );
            }
            return (
              <span
                key={idx}
                style={{
                  width: 3,
                  height: `${Math.round(amp * 76)}%`,
                  borderRadius: 3,
                  background: frac <= progress ? '#FFFFFF' : '#4A5F9E',
                  flexShrink: 0,
                }}
              />
            );
          })}
        </div>
      ) : (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {/* Plain line with match markers when AudioLevels hasn't been generated yet — never random bars */}
          <div style={{ position: 'relative', width: '100%', height: 4, borderRadius: 2, background: '#4A5F9E' }}>
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                height: '100%',
                width: `${progress * 100}%`,
                borderRadius: 2,
                background: '#FFFFFF',
              }}
            />
            {hits.map((h) => (
              <span
                key={h.id}
                style={{
                  position: 'absolute',
                  left: `${Math.min(100, (h.startMs / max) * 100)}%`,
                  top: -12,
                  width: 6,
                  height: 28,
                  marginLeft: -3,
                  borderRadius: 3,
                  background: MARKER_COLOR[h.kind],
                }}
              />
            ))}
          </div>
        </div>
      )}

      <input
        className={`seek-input${size === 'lg' ? ' is-lg' : ''}`}
        type="range"
        min={0}
        max={max}
        step={250}
        value={Math.min(max, Math.max(0, currentMs))}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label="Seek video position"
        style={{ position: 'absolute', left: 0, top: 0, width: '100%', height }}
      />
    </div>
  );
};
