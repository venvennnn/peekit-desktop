import React, { useState } from 'react';
import {
  AlertIcon,
  CheckIcon,
  CloseIcon,
  MicIcon,
  PlugIcon,
  PowerIcon,
  RefreshIcon,
  ScreenTextIcon,
  SearchIcon,
} from '../components/Icons';
import { Switch } from '../components/Switch';
import { api, licenceConfig } from '../lib/ipc';
import {
  backgroundAreaLabel,
  formatBytes,
  modKey,
  startupLabel,
} from '../lib/platform';
import type {
  AppSettings,
  LanguageMode,
  LicenceState,
  PowerInfo,
  SpeechModel,
  StorageInfo,
} from '../lib/types';

interface SettingsScreenProps {
  settings: AppSettings;
  power: PowerInfo;
  storage: StorageInfo;
  licence: LicenceState;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onClearIndex: () => void;
  onRemoveAllData: () => void;
  onOpenUnlock: () => void;
  onDeactivateLicence: () => void;
  onOpenSpeedCheck?: () => void;
}

const OPEN_SOURCE_LIST = [
  { name: 'React & React DOM', licence: 'MIT' },
  { name: 'TypeScript', licence: 'Apache-2.0' },
  { name: 'Vite', licence: 'MIT' },
  { name: 'Figtree font (@fontsource/figtree)', licence: 'SIL OFL 1.1' },
  { name: 'Tauri 2 & official plugins', licence: 'MIT OR Apache-2.0' },
  { name: 'SQLite with FTS5 (rusqlite)', licence: 'Public Domain / MIT' },
  { name: 'whisper.cpp & Whisper multilingual base/small', licence: 'MIT' },
  { name: 'PP-OCRv4 mobile models', licence: 'Apache-2.0' },
  { name: 'ONNX Runtime (ort)', licence: 'MIT' },
  { name: 'FFmpeg & FFprobe (LGPL build)', licence: 'LGPL-2.1+' },
  { name: 'notify (file watching)', licence: 'CC0-1.0 / MIT' },
  { name: 'keyring (Keychain / Credential Manager)', licence: 'MIT OR Apache-2.0' },
  { name: 'reqwest (licence activation only)', licence: 'MIT OR Apache-2.0' },
  { name: 'image (frame hashing & rotation)', licence: 'MIT OR Apache-2.0' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  power,
  storage,
  licence,
  onUpdateSettings,
  onClearIndex,
  onRemoveAllData,
  onOpenUnlock,
  onDeactivateLicence,
  onOpenSpeedCheck,
}) => {
  const [showLicences, setShowLicences] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [editingShortcut, setEditingShortcut] = useState(false);
  const [shortcutDraft, setShortcutDraft] = useState(settings.quickSearchShortcut);

  const m = modKey();
  const sFlex = Math.max(storage.speechModelBytes, 1);
  const oFlex = Math.max(storage.ocrModelBytes, 1);
  const iFlex = Math.max(storage.indexDbBytes, 1);

  const handleSaveReport = async () => {
    const saved = await api.saveProblemReport();
    setReportNotice(
      saved
        ? `Problem report saved to ${saved}. No transcripts, search terms, or file names are included.`
        : 'Problem reports are generated inside the desktop app.',
    );
    window.setTimeout(() => setReportNotice(null), 5000);
  };

  return (
    <main
      className="scroll-area"
      style={{
        flex: 1,
        minWidth: 0,
        padding: '22px 28px 28px',
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingRight: 150 }}>
        <h1 style={{ margin: 0, fontSize: 36, lineHeight: '42px', fontWeight: 800, letterSpacing: '-1.2px' }}>
          Settings
        </h1>
        {import.meta.env.DEV && onOpenSpeedCheck && (
          <button type="button" className="btn-secondary" style={{ height: 36, marginLeft: 'auto' }} onClick={onOpenSpeedCheck}>
            Speed check (dev)
          </button>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))',
          gap: 18,
          alignItems: 'start',
        }}
      >
        {/* Left column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Storage breakdown card */}
          <section
            style={{
              background: 'var(--ink)',
              color: 'var(--white)',
              borderRadius: 34,
              padding: '26px 28px 20px',
            }}
          >
            <h2 style={{ margin: 0, fontSize: 23, lineHeight: '28px', fontWeight: 800, letterSpacing: '-0.4px' }}>
              On this computer
            </h2>
            <p style={{ margin: '4px 0 18px', fontSize: 15, lineHeight: '21px', color: 'var(--ink-muted)' }}>
              Search works with Wi-Fi off.
            </p>

            <div
              role="img"
              aria-label={`Storage used: speech to text ${formatBytes(storage.speechModelBytes)}, text recognition ${formatBytes(storage.ocrModelBytes)}, search index ${formatBytes(storage.indexDbBytes)}`}
              style={{ display: 'flex', gap: 4, height: 34 }}
            >
              <div style={{ flex: sFlex, background: 'var(--blue-mid)', borderRadius: '17px 6px 6px 17px' }} />
              <div style={{ flex: oFlex, background: 'var(--coral)', borderRadius: 6 }} />
              <div style={{ flex: iFlex, background: 'var(--yellow)', borderRadius: '6px 17px 17px 6px' }} />
            </div>
            <p style={{ margin: '10px 0 12px', fontSize: 15, color: 'var(--ink-muted)' }}>
              <b style={{ color: 'var(--white)', fontWeight: 800 }}>{formatBytes(storage.totalBytes)} used</b>
              {storage.proxyCacheBytes > 0 && ` (including ${formatBytes(storage.proxyCacheBytes)} temp video cache)`}
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 64 }}>
              <span aria-hidden="true" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 50, height: 50, borderRadius: 17, background: 'var(--blue-mid)' }}>
                <MicIcon size={24} color="#0C1B4D" />
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>Speech to text</span>
                <span style={{ fontSize: 14, color: 'var(--ink-muted)' }}>{formatBytes(storage.speechModelBytes)}</span>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 700, color: 'var(--mint)' }}>
                <CheckIcon size={18} color="#8FE0C0" />
                Ready
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 64 }}>
              <span aria-hidden="true" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 50, height: 50, borderRadius: 17, background: 'var(--coral)' }}>
                <ScreenTextIcon size={24} color="#0C1B4D" />
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>Text recognition</span>
                <span style={{ fontSize: 14, color: 'var(--ink-muted)' }}>{formatBytes(storage.ocrModelBytes)}</span>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 700, color: 'var(--mint)' }}>
                <CheckIcon size={18} color="#8FE0C0" />
                Ready
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 64 }}>
              <span aria-hidden="true" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 50, height: 50, borderRadius: 17, background: 'var(--yellow)' }}>
                <SearchIcon size={24} color="#0C1B4D" />
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>Search index</span>
                <span style={{ fontSize: 14, color: 'var(--ink-muted)' }}>{formatBytes(storage.indexDbBytes)}</span>
              </span>
              <button
                type="button"
                onClick={onClearIndex}
                style={{
                  height: 40,
                  padding: '0 17px',
                  border: 0,
                  borderRadius: 20,
                  background: 'var(--ink-panel)',
                  color: 'var(--white)',
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Clear
              </button>
            </div>
          </section>

          {/* Plan / Licence card */}
          <section
            style={{
              position: 'relative',
              background: licence.isUnlocked ? 'var(--mint)' : 'var(--yellow)',
              color: 'var(--ink)',
              borderRadius: 34,
              padding: '26px 28px',
              overflow: 'hidden',
            }}
          >
            <h2 style={{ margin: '0 0 6px', fontSize: 25, lineHeight: '30px', fontWeight: 800, letterSpacing: '-0.5px' }}>
              {licence.isUnlocked ? 'All videos unlocked' : 'You’re on the free plan'}
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: 16, lineHeight: '23px', maxWidth: 380 }}>
              {licence.isUnlocked
                ? `Unlocked on ${licence.activatedDevices || 1} of ${licence.maxComputers} computers${licence.maskedKey ? ` (${licence.maskedKey})` : ''}.`
                : `All your images and your ${licence.freeVideoLimit} latest videos are searchable.`}
            </p>
            {licence.isUnlocked ? (
              <button type="button" className="btn-dark" onClick={onDeactivateLicence}>
                Release this computer
              </button>
            ) : (
              <button type="button" className="btn-dark" onClick={onOpenUnlock}>
                Unlock all videos
              </button>
            )}
          </section>

          {/* Speech model & Language card */}
          <section style={{ background: 'var(--white)', borderRadius: 34, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Speech &amp; languages</h2>

            <div>
              <label htmlFor="model-select" style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>
                Speech model
              </label>
              <select
                id="model-select"
                value={settings.speechModel}
                onChange={(e) => onUpdateSettings({ speechModel: e.target.value as SpeechModel })}
                style={{
                  width: '100%',
                  height: 44,
                  padding: '0 14px',
                  borderRadius: 16,
                  border: '2px solid var(--blue-line)',
                  background: 'var(--white)',
                  color: 'var(--ink)',
                  fontWeight: 600,
                }}
              >
                <option value="base">Base (faster, smaller)</option>
                <option value="small">Small (more accurate)</option>
              </select>
            </div>

            <div>
              <label htmlFor="lang-select" style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>
                Preferred language
              </label>
              <select
                id="lang-select"
                value={settings.languageMode}
                onChange={(e) => onUpdateSettings({ languageMode: e.target.value as LanguageMode })}
                style={{
                  width: '100%',
                  height: 44,
                  padding: '0 14px',
                  borderRadius: 16,
                  border: '2px solid var(--blue-line)',
                  background: 'var(--white)',
                  color: 'var(--ink)',
                  fontWeight: 600,
                }}
              >
                <option value="auto">Auto-detect per chunk</option>
                <option value="en-hi">English &amp; Hindi mixed</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>
                  Tamil on-screen text{' '}
                  <span className="kind-pill screen" style={{ marginLeft: 6, fontSize: 13 }}>
                    experimental
                  </span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted-text)' }}>
                  Adds Tamil OCR alongside Latin and Devanagari scripts.
                </div>
              </div>
              <Switch
                checked={settings.tamilOcrEnabled}
                label="Enable experimental Tamil on-screen text recognition"
                onChange={(next) => onUpdateSettings({ tamilOcrEnabled: next })}
              />
            </div>
          </section>
        </div>

        {/* Right column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Toggles card */}
          <section style={{ background: 'var(--white)', borderRadius: 34, padding: '14px 20px 12px 24px' }}>
            {power.hasBattery && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 72 }}>
                <span aria-hidden="true" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', width: 50, height: 50, borderRadius: 17, background: 'var(--yellow)' }}>
                  <PlugIcon size={24} color="#0C1B4D" />
                </span>
                <span style={{ flex: 1 }}>
                  <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>Process only when plugged in</span>
                  <span style={{ fontSize: 14, color: 'var(--muted-text)' }}>Applies to videos</span>
                </span>
                <Switch
                  checked={settings.processOnlyWhenPluggedIn}
                  label="Process only when plugged in"
                  onChange={(next) => onUpdateSettings({ processOnlyWhenPluggedIn: next })}
                />
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 72 }}>
              <span aria-hidden="true" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', width: 50, height: 50, borderRadius: 17, background: 'var(--mint)' }}>
                <RefreshIcon size={24} color="#0C1B4D" />
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>Add new files automatically</span>
                <span style={{ fontSize: 14, color: 'var(--muted-text)' }}>Watches your chosen folders</span>
              </span>
              <Switch
                checked={settings.watchFoldersAutomatically}
                label="Add new files automatically"
                onChange={(next) => onUpdateSettings({ watchFoldersAutomatically: next })}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 72 }}>
              <span aria-hidden="true" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', width: 50, height: 50, borderRadius: 17, background: 'var(--blue-soft)' }}>
                <PowerIcon size={24} color="#0C1B4D" />
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{startupLabel()}</span>
                <span style={{ fontSize: 14, color: 'var(--muted-text)' }}>Runs quietly in the {backgroundAreaLabel()}</span>
              </span>
              <Switch
                checked={settings.startAtLogin}
                label={startupLabel()}
                onChange={(next) => onUpdateSettings({ startAtLogin: next })}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 72 }}>
              <span aria-hidden="true" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', width: 50, height: 50, borderRadius: 17, background: 'var(--coral-soft)' }}>
                <SearchIcon size={24} color="#0C1B4D" />
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>Quick search from any app</span>
                <span style={{ fontSize: 14, color: 'var(--muted-text)' }}>{settings.quickSearchShortcut}</span>
              </span>
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 34, padding: '0 12px', fontSize: 13 }}
                onClick={() => {
                  setShortcutDraft(settings.quickSearchShortcut);
                  setEditingShortcut((v) => !v);
                }}
              >
                Change
              </button>
              <Switch
                checked={settings.quickSearchEnabled}
                label="Quick search from any app"
                onChange={(next) => onUpdateSettings({ quickSearchEnabled: next })}
              />
            </div>

            {editingShortcut && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onUpdateSettings({ quickSearchShortcut: shortcutDraft.trim() || settings.quickSearchShortcut });
                  setEditingShortcut(false);
                }}
                style={{ display: 'flex', gap: 8, padding: '8px 0 6px 64px' }}
              >
                <label htmlFor="shortcut-draft" className="sr-only">
                  Quick search shortcut
                </label>
                <input
                  id="shortcut-draft"
                  type="text"
                  value={shortcutDraft}
                  onChange={(e) => setShortcutDraft(e.target.value)}
                  style={{
                    flex: 1,
                    height: 38,
                    padding: '0 12px',
                    borderRadius: 14,
                    border: '2px solid var(--blue-line)',
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                />
                <button type="submit" className="btn-primary" style={{ height: 38, padding: '0 16px', fontSize: 14 }}>
                  Save
                </button>
              </form>
            )}

            {settings.shortcutConflict && (
              <div className="status-banner warning" role="alert" style={{ marginTop: 8 }}>
                <AlertIcon size={18} color="#0C1B4D" />
                <span>{settings.shortcutConflict} Pick a different shortcut.</span>
              </div>
            )}
          </section>

          {/* Keyboard shortcuts card */}
          <section style={{ background: 'var(--white)', borderRadius: 34, padding: '22px 24px 12px' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800 }}>Keyboard shortcuts</h2>
            {[
              ['Search', `${m} + F`],
              ['Play or pause', 'Space'],
              ['Next match', 'F3'],
              ['Previous match', 'Shift + F3'],
              ['Copy matched text', `${m} + C`],
              ['Full view', 'F11'],
            ].map(([label, keys]) => (
              <div
                key={label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: 54,
                  borderTop: '1px solid var(--pale-blue)',
                  fontSize: 15,
                  fontWeight: 600,
                }}
              >
                <span>{label}</span>
                <kbd className="kcap is-lg">{keys}</kbd>
              </div>
            ))}
          </section>

          {/* Privacy, reports, updates & open-source licences */}
          <section style={{ background: 'var(--white)', borderRadius: 34, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Privacy &amp; about</h2>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--muted-text)' }}>
              Transcripts, on-screen text, search terms, and file names are never written to logs or sent anywhere.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
              <button type="button" className="btn-secondary" onClick={handleSaveReport}>
                Save a problem report
              </button>
              <button type="button" className="btn-secondary" onClick={() => setShowLicences(true)}>
                Open-source licences
              </button>
              <button type="button" className="btn-secondary" onClick={() => api.openExternalUrl(licenceConfig.updatesUrl)}>
                Check for updates
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ background: 'var(--pale-coral)', color: 'var(--coral-ink)' }}
                onClick={() => {
                  if (window.confirm('Remove all Momentiko data? Your original videos and images will never be touched.')) {
                    onRemoveAllData();
                  }
                }}
              >
                Remove all Momentiko data
              </button>
            </div>
            {reportNotice && (
              <div className="status-banner success" role="status" style={{ marginTop: 6 }}>
                {reportNotice}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Open-source licences dialog */}
      {showLicences && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 70,
            background: 'rgba(12, 27, 77, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={() => setShowLicences(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="licences-title"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(640px, 100%)',
              maxHeight: '80vh',
              background: 'var(--white)',
              borderRadius: 34,
              padding: 28,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h2 id="licences-title" style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>
                Open-source licences
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowLicences(false)}
                style={{ width: 42, height: 42, border: 0, borderRadius: 21, background: 'var(--ground)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <CloseIcon size={18} color="#0C1B4D" />
              </button>
            </div>
            <div className="scroll-area" style={{ flex: 1, minHeight: 0 }}>
              {OPEN_SOURCE_LIST.map((item) => (
                <div
                  key={item.name}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '12px 4px',
                    borderTop: '1px solid var(--pale-blue)',
                    fontSize: 15,
                  }}
                >
                  <span style={{ fontWeight: 700 }}>{item.name}</span>
                  <span style={{ color: 'var(--muted-text)', whiteSpace: 'nowrap' }}>{item.licence}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
};
