import React from 'react';

interface ProgressRingProps {
  done: number;
  total: number;
  size?: number;
  strokeWidth?: number;
  trackColor?: string;
  fillColor?: string;
  showText?: boolean;
  label?: string;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  done,
  total,
  size = 46,
  strokeWidth = 6,
  trackColor = '#3560FF',
  fillColor = '#FFD23F',
  showText = false,
  label,
}) => {
  const ratio = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  const vb = showText ? 132 : 40;
  const r = showText ? 53 : 16.5;
  const c = 2 * Math.PI * r;
  const sw = showText ? 16 : strokeWidth;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${vb} ${vb}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={!label}
      style={{ flexShrink: 0 }}
    >
      <circle cx={vb / 2} cy={vb / 2} r={r} fill="none" stroke={trackColor} strokeWidth={sw} />
      {ratio > 0 && (
        <circle
          cx={vb / 2}
          cy={vb / 2}
          r={r}
          fill="none"
          stroke={fillColor}
          strokeWidth={sw}
          strokeDasharray={`${(ratio * c).toFixed(1)} ${c.toFixed(1)}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${vb / 2} ${vb / 2})`}
        />
      )}
      {showText && (
        <>
          <text
            x={vb / 2}
            y={vb / 2 + 8}
            textAnchor="middle"
            fontSize="38"
            fontWeight="800"
            fill="#FFFFFF"
            className="tabular"
          >
            {done}
          </text>
          <text
            x={vb / 2}
            y={vb / 2 + 26}
            textAnchor="middle"
            fontSize="14"
            fontWeight="600"
            fill="#FFFFFF"
            className="tabular"
          >
            {`of ${total}`}
          </text>
        </>
      )}
    </svg>
  );
};
