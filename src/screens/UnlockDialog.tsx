import React, { useState } from 'react';
import callArt from '../assets/art/call.png';
import pastaArt from '../assets/art/pasta.png';
import standupArt from '../assets/art/standup.png';
import { CheckIcon, CloseIcon, LockIcon } from '../components/Icons';
import { api, licenceConfig } from '../lib/ipc';
import type { LicenceState } from '../lib/types';

interface UnlockDialogProps {
  open: boolean;
  lockedMatchCount: number;
  licence: LicenceState;
  onClose: () => void;
  onLicenceUpdated: (next: LicenceState) => void;
}

export const UnlockDialog: React.FC<UnlockDialogProps> = ({
  open,
  lockedMatchCount,
  licence,
  onClose,
  onLicenceUpdated,
}) => {
  const [showRestore, setShowRestore] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const isDev = import.meta.env.DEV;
  const checkoutDisabled = !licence.checkoutConfigured && !isDev;

  const handleCheckout = () => {
    if (licenceConfig.checkoutUrl?.trim()) {
      api.openExternalUrl(licenceConfig.checkoutUrl);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = keyInput.trim();
    if (!cleaned) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const next = await api.activateLicence(cleaned);
      onLicenceUpdated(next);
      if (next.isUnlocked) {
        onClose();
      } else if (next.statusMessage) {
        setErrorMsg(next.statusMessage);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not check this licence key. Check your internet connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(12, 27, 77, 0.72)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="unlock-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: 'min(1040px, 100%)',
          minHeight: 560,
          borderRadius: 44,
          background: 'var(--white)',
          overflow: 'hidden',
          display: 'flex',
          flexWrap: 'wrap',
        }}
      >
        {/* Left cobalt panel with sample artwork collage */}
        <div
          style={{
            position: 'relative',
            width: 440,
            maxWidth: '100%',
            minHeight: 360,
            flexShrink: 0,
            background: 'var(--cobalt)',
            overflow: 'hidden',
          }}
        >
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: -120,
              top: 240,
              width: 520,
              height: 520,
              borderRadius: '50%',
              background: 'var(--cobalt-light)',
            }}
          />
          <img
            src={pastaArt}
            alt=""
            style={{
              position: 'absolute',
              left: -36,
              top: 46,
              width: 290,
              height: 168,
              objectFit: 'cover',
              borderRadius: 24,
              border: '5px solid #FFFFFF',
              transform: 'rotate(-8deg)',
            }}
          />
          <img
            src={standupArt}
            alt=""
            style={{
              position: 'absolute',
              left: 190,
              top: 150,
              width: 290,
              height: 168,
              objectFit: 'cover',
              borderRadius: 24,
              border: '5px solid #FFFFFF',
              transform: 'rotate(7deg)',
            }}
          />
          <img
            src={callArt}
            alt=""
            style={{
              position: 'absolute',
              left: 34,
              top: 276,
              width: 370,
              height: 212,
              objectFit: 'cover',
              borderRadius: 24,
              border: '5px solid #FFFFFF',
              transform: 'rotate(-3deg)',
            }}
          />

          {lockedMatchCount > 0 && (
            <div
              style={{
                position: 'absolute',
                left: 74,
                bottom: 34,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                height: 60,
                padding: '0 26px',
                borderRadius: 30,
                background: 'var(--yellow)',
                color: 'var(--ink)',
                fontSize: 20,
                fontWeight: 800,
              }}
            >
              <LockIcon size={24} color="#0C1B4D" />
              {lockedMatchCount} more {lockedMatchCount === 1 ? 'match' : 'matches'}
            </div>
          )}
        </div>

        {/* Right content panel */}
        <div
          style={{
            position: 'relative',
            flex: '1 1 360px',
            padding: '50px 44px 36px',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            style={{
              position: 'absolute',
              right: 22,
              top: 22,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 46,
              height: 46,
              border: 0,
              borderRadius: 23,
              background: 'var(--ground)',
              cursor: 'pointer',
            }}
          >
            <CloseIcon size={20} color="#0C1B4D" />
          </button>

          <h1
            id="unlock-title"
            style={{
              margin: '0 0 14px',
              fontSize: 42,
              lineHeight: '47px',
              fontWeight: 800,
              letterSpacing: '-1.6px',
            }}
          >
            Search all your videos
          </h1>
          <p style={{ margin: '0 0 24px', fontSize: 18, lineHeight: '27px', color: 'var(--muted-text)' }}>
            All your images and your {licence.freeVideoLimit} latest videos stay free. Unlock the rest once.
          </p>

          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            {[
              'Every video, however old',
              `Pay once, no subscription (up to ${licence.maxComputers} computers)`,
              'Nothing leaves this computer',
            ].map((text) => (
              <li
                key={text}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 13,
                  fontSize: 17,
                  lineHeight: '24px',
                  fontWeight: 600,
                }}
              >
                <span
                  style={{
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    background: 'var(--mint)',
                  }}
                >
                  <CheckIcon size={19} color="#0C1B4D" strokeWidth={3.2} />
                </span>
                {text}
              </li>
            ))}
          </ul>

          {showRestore && (
            <form
              onSubmit={handleActivate}
              style={{
                marginTop: 22,
                padding: 16,
                borderRadius: 22,
                background: 'var(--ground)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <label htmlFor="licence-key-input" style={{ fontSize: 14, fontWeight: 700 }}>
                Paste your licence key
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="licence-key-input"
                  type="text"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="MK-XXXX-XXXX-XXXX"
                  autoFocus
                  style={{
                    flex: 1,
                    height: 44,
                    padding: '0 14px',
                    borderRadius: 22,
                    border: '2px solid var(--blue-line)',
                    background: 'var(--white)',
                    color: 'var(--ink)',
                    fontWeight: 700,
                  }}
                />
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ height: 44, padding: '0 20px', fontSize: 15 }}
                  disabled={busy || !keyInput.trim()}
                >
                  {busy ? 'Checking…' : 'Activate'}
                </button>
              </div>
              <span style={{ fontSize: 13, color: 'var(--muted-text)' }}>
                Checked online once. After that, Momentiko works completely offline.
              </span>
              {errorMsg && (
                <div className="status-banner error" role="alert" style={{ padding: '10px 14px' }}>
                  {errorMsg}
                </div>
              )}
            </form>
          )}

          {!licence.checkoutConfigured && (
            <p style={{ margin: '18px 0 0', fontSize: 13, color: 'var(--muted-text)' }}>
              Checkout is disabled until a real checkout URL and price are set in <code>config/licence.json</code>.
            </p>
          )}

          <div style={{ marginTop: 'auto', paddingTop: 22, display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              className="btn-primary"
              style={{ flex: 1, height: 64, fontSize: 19 }}
              disabled={checkoutDisabled}
              onClick={handleCheckout}
            >
              Unlock for {licence.priceLabel}
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ height: 64, padding: '0 22px', fontSize: 16 }}
              onClick={() => {
                setShowRestore((v) => !v);
                setErrorMsg(null);
              }}
            >
              Restore purchase
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
