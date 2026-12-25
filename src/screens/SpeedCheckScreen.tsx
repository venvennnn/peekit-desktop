import React, { useState } from 'react';
import { BackIcon } from '../components/Icons';
import { api } from '../lib/ipc';
import type { SpeedCheckResult } from '../lib/types';

interface SpeedCheckScreenProps {
  onBack: () => void;
}

/** Development-only page (Section 11) to benchmark both bundled speech models on a real video. */
export const SpeedCheckScreen: React.FC<SpeedCheckScreenProps> = ({ onBack }) => {
  const [results, setResults] = useState<SpeedCheckResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePickAndRun = async () => {
    setError(null);
    const filePath = await api.pickVideoDialog();
    if (!filePath) return;
    setBusy(true);
    try {
      const measured = await api.runSpeedCheck(filePath);
      setResults(measured);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speed check requires the desktop app worker binary.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="scroll-area" style={{ flex: 1, padding: '22px 28px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button type="button" className="btn-secondary" style={{ width: 44, height: 44, padding: 0 }} aria-label="Back to settings" onClick={onBack}>
          <BackIcon size={20} color="#1233C4" />
        </button>
        <div>
          <h1 style={{ margin: 0, fontSize: 32, fontWeight: 800 }}>Speed check (dev only)</h1>
          <p style={{ margin: 0, color: 'var(--muted-text)' }}>
            Measures both Whisper base and small models on a real video from this computer.
          </p>
        </div>
      </div>

      <div>
        <button type="button" className="btn-primary" disabled={busy} onClick={handlePickAndRun}>
          {busy ? 'Running both models…' : 'Pick a video and measure'}
        </button>
      </div>

      {error && (
        <div className="status-banner error" role="alert">
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
        {results.map((r) => (
          <section key={r.model} style={{ background: 'var(--white)', borderRadius: 28, padding: 22 }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 22, fontWeight: 800 }}>Model: {r.model}</h2>
            <p className="tabular" style={{ margin: '0 0 6px', fontWeight: 700 }}>
              Time: {(r.elapsedMs / 1000).toFixed(2)} s · Peak RAM: {r.peakMemoryMb.toFixed(0)} MB
            </p>
            <p style={{ margin: '0 0 12px', color: 'var(--muted-text)', fontSize: 14 }}>
              GPU used: {r.usedGpu ? `Yes (${r.gpuBackend})` : 'No (CPU fallback)'}
            </p>
            <pre style={{ margin: 0, padding: 14, borderRadius: 16, background: 'var(--ground)', whiteSpace: 'pre-wrap', fontSize: 14, maxHeight: 340, overflow: 'auto' }}>
              {r.transcript || '(empty transcript)'}
            </pre>
          </section>
        ))}
      </div>
    </main>
  );
};
