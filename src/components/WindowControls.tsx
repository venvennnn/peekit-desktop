import React from 'react';
import { api } from '../lib/ipc';
import { isMacOS } from '../lib/platform';

interface WindowControlsProps {
  tone?: 'dark' | 'light';
}

/** Custom right-side window controls on Windows; hidden on macOS where native traffic lights appear on top-left */
export const WindowControls: React.FC<WindowControlsProps> = ({ tone = 'dark' }) => {
  if (isMacOS()) return null;
  const stroke = tone === 'light' ? '#FFFFFF' : '#0C1B4D';
  const cls = `win-btn${tone === 'light' ? ' is-light' : ''}`;

  return (
    <div className="win-controls">
      <button type="button" className={cls} aria-label="Minimise" onClick={() => api.windowMinimize()}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 12h16" />
        </svg>
      </button>
      <button type="button" className={cls} aria-label="Maximise" onClick={() => api.windowToggleMaximize()}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 5h14v14H5z" />
        </svg>
      </button>
      <button type="button" className={`${cls} is-close`} aria-label="Close" onClick={() => api.windowClose()}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M5 5l14 14M19 5L5 19" />
        </svg>
      </button>
    </div>
  );
};
