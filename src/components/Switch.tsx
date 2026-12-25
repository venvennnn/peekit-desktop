import React from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({ checked, onChange, label, disabled = false }) => {
  const track = checked ? '#1F4BFF' : '#FFFFFF';
  const line = checked ? '#1F4BFF' : '#6A769F';
  const x = checked ? 39 : 17;
  const r = checked ? 12 : 8;
  const knob = checked ? '#FFFFFF' : '#6A769F';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        flexShrink: 0,
        width: 56,
        height: 44,
        padding: 0,
        border: 0,
        background: 'transparent',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <svg width="56" height="34" viewBox="0 0 56 34" aria-hidden="true" style={{ display: 'block' }}>
        <rect x="1" y="1" width="54" height="32" rx="16" fill={track} stroke={line} strokeWidth="2" />
        <circle cx={x} cy="17" r={r} fill={knob} />
      </svg>
    </button>
  );
};
