import React from 'react';
import callArt from '../assets/art/call.png';
import leaseArt from '../assets/art/lease.png';
import paintArt from '../assets/art/paint.png';
import pastaArt from '../assets/art/pasta.png';
import standupArt from '../assets/art/standup.png';
import { LockIcon, LogoMark } from '../components/Icons';
import { WindowControls } from '../components/WindowControls';
import { isMacOS } from '../lib/platform';

interface WelcomeScreenProps {
  onChooseFolders: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onChooseFolders }) => {
  return (
    <div
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        background: 'var(--cobalt)',
        color: 'var(--white)',
        display: 'flex',
        alignItems: 'center',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          right: '-160px',
          top: '-260px',
          width: 900,
          height: 900,
          borderRadius: '50%',
          background: 'var(--cobalt-light)',
          pointerEvents: 'none',
        }}
      />
      <WindowControls tone="light" />

      <div
        data-tauri-drag-region
        style={{
          position: 'absolute',
          left: 64,
          top: isMacOS() ? 48 : 44,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          zIndex: 4,
        }}
      >
        <LogoMark />
        <span style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.5px' }}>Momentiko</span>
      </div>

      {/* Left copy block */}
      <div
        style={{
          position: 'relative',
          zIndex: 3,
          marginLeft: 64,
          width: 'min(450px, 42vw)',
          flexShrink: 0,
        }}
      >
        <h1
          style={{
            margin: '0 0 20px',
            fontSize: 'clamp(42px, 4.2vw, 60px)',
            lineHeight: 1.04,
            fontWeight: 800,
            letterSpacing: '-2.2px',
          }}
        >
          Search inside your videos
        </h1>
        <p
          style={{
            margin: '0 0 30px',
            fontSize: 20,
            lineHeight: '30px',
            fontWeight: 500,
          }}
        >
          Type a word. Momentiko takes you to the exact second it was said or shown on screen.
        </p>

        <button
          type="button"
          className="btn-yellow"
          style={{ height: 64, padding: '0 36px', fontSize: 19 }}
          onClick={onChooseFolders}
        >
          Choose folders
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            marginTop: 34,
            fontSize: 16,
            lineHeight: '22px',
            fontWeight: 600,
          }}
        >
          <LockIcon size={24} color="#FFD23F" />
          <span>
            Processed on this computer.
            <br />
            Your files are never uploaded.
          </span>
        </div>
      </div>

      {/* Right sample artwork collage (permitted on Welcome & Unlock screens) */}
      <div
        aria-hidden="true"
        style={{
          position: 'relative',
          flex: 1,
          height: '100%',
          minWidth: 0,
          pointerEvents: 'none',
        }}
      >
        <img
          src={pastaArt}
          alt=""
          style={{
            position: 'absolute',
            left: '2%',
            top: '7%',
            width: 320,
            height: 184,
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
            right: '-2%',
            top: '8%',
            width: 300,
            height: 174,
            objectFit: 'cover',
            borderRadius: 24,
            border: '5px solid #FFFFFF',
            transform: 'rotate(7deg)',
          }}
        />
        <img
          src={leaseArt}
          alt=""
          style={{
            position: 'absolute',
            right: '0%',
            bottom: '16%',
            width: 280,
            height: 164,
            objectFit: 'cover',
            borderRadius: 24,
            border: '5px solid #FFFFFF',
            transform: 'rotate(6deg)',
          }}
        />
        <img
          src={paintArt}
          alt=""
          style={{
            position: 'absolute',
            left: '0%',
            bottom: '15%',
            width: 265,
            height: 154,
            objectFit: 'cover',
            borderRadius: 24,
            border: '5px solid #FFFFFF',
            transform: 'rotate(-6deg)',
          }}
        />
        <img
          src={callArt}
          alt=""
          style={{
            position: 'absolute',
            left: '10%',
            top: '20%',
            width: 'min(610px, 44vw)',
            aspectRatio: '16 / 9',
            objectFit: 'cover',
            borderRadius: 38,
            border: '8px solid #FFFFFF',
          }}
        />

        {/* Yellow playhead graphic */}
        <svg
          viewBox="0 0 900 900"
          style={{
            position: 'absolute',
            left: '-6%',
            top: 0,
            width: '100%',
            height: '100%',
          }}
        >
          <path
            d="M455 130v424M455 636v34"
            stroke="#FFD23F"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M431 96h48a8 8 0 0 1 8 8v22l-32 28-32-28v-22a8 8 0 0 1 8-8z"
            fill="#FFD23F"
          />
          <rect x="354" y="554" width="202" height="84" rx="42" fill="#FFD23F" />
          <text
            x="455"
            y="608"
            textAnchor="middle"
            fontSize="36"
            fontWeight="800"
            fill="#0C1B4D"
          >
            deposit
          </text>
        </svg>
      </div>
    </div>
  );
};
