import React from 'react';

interface ZentrioWordmarkProps {
  cursorNorm?: { x: number; y: number };
  visible?: boolean;
  className?: string;
}

/**
 * Compact Custom Architectural Ligature Wordmark for "ZENTRIO"
 * Letter pairings: Z-E, E-N, N-T, T-R, R-I, and matching chamfered I-O pair.
 */
export const ZentrioWordmark: React.FC<ZentrioWordmarkProps> = ({
  cursorNorm = { x: 0, y: 0 },
  visible = true,
  className = '',
}) => {
  const lightX = Math.max(8, Math.min(92, (0.5 + cursorNorm.x * 0.4) * 100));
  const lightY = Math.max(8, Math.min(92, (0.45 - cursorNorm.y * 0.4) * 100));
  const tiltY = cursorNorm.x * 3.5;
  const tiltX = cursorNorm.y * -2.8;

  return (
    <div
      className={`mx-auto w-full select-none transition-opacity duration-500 ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      } ${className}`}
      style={{
        transform: visible
          ? `perspective(900px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`
          : undefined,
      }}
    >
      <svg
        viewBox="0 0 1320 260"
        className="w-full h-auto overflow-visible drop-shadow-[0_10px_22px_rgba(15,23,42,0.12)]"
        role="img"
        aria-label="ZENTRIO custom geometric ligature typography"
      >
        <defs>
          <radialGradient
            id="ztObsidianBody"
            cx={`${lightX.toFixed(1)}%`}
            cy={`${lightY.toFixed(1)}%`}
            r="75%"
          >
            <stop offset="0%" stopColor="#2a3444" />
            <stop offset="48%" stopColor="#141922" />
            <stop offset="100%" stopColor="#090d14" />
          </radialGradient>

          <linearGradient id="ztObsidianLit" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#475569" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.15" />
          </linearGradient>

          <linearGradient id="ztEmberLine" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ff7a1a" />
            <stop offset={`${lightX.toFixed(0)}%`} stopColor="#ffb375" />
            <stop offset="100%" stopColor="#ff7a1a" />
          </linearGradient>
        </defs>

        {/* Z */}
        <g>
          <path
            d="M 46 34 L 214 34 L 194 68 L 154 68 L 80 192 L 204 192 L 204 226 L 24 226 L 44 192 L 122 68 L 24 68 Z"
            fill="url(#ztObsidianBody)"
          />
          <polygon points="46,34 214,34 194,68 122,68 24,68" fill="url(#ztObsidianLit)" opacity="0.65" />
          <polyline
            points="44,51 178,51 58,209 204,209"
            fill="none"
            stroke="url(#ztEmberLine)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* Z-E + E-N */}
        <g>
          <polygon points="196,192 238,192 238,226 184,226" fill="url(#ztObsidianBody)" />
          <path
            d="M 206 56 L 228 34 L 386 34 L 366 66 L 240 66 L 240 114 L 408 114 L 394 142 L 240 142 L 240 192 L 400 192 L 394 226 L 206 226 Z"
            fill="url(#ztObsidianBody)"
          />
          <polyline
            points="204,209 384,209"
            fill="none"
            stroke="url(#ztEmberLine)"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <line x1="223" y1="51" x2="223" y2="209" stroke="url(#ztEmberLine)" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="223" y1="128" x2="394" y2="128" stroke="url(#ztEmberLine)" strokeWidth="2.5" strokeLinecap="round" />
        </g>

        {/* N-T */}
        <g>
          <path
            d="M 396 34 L 434 34 L 544 176 L 544 34 L 766 34 L 746 68 L 578 68 L 578 226 L 542 226 L 430 82 L 430 226 L 396 226 Z"
            fill="url(#ztObsidianBody)"
          />
          <polygon points="544,34 766,34 746,68 578,68" fill="url(#ztObsidianLit)" opacity="0.65" />
          <polygon points="640,68 676,68 676,208 658,228 640,208" fill="url(#ztObsidianBody)" />
          <polyline
            points="413,209 413,51 561,209 561,51 744,51"
            fill="none"
            stroke="url(#ztEmberLine)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="658" y1="56" x2="658" y2="216" stroke="url(#ztEmberLine)" strokeWidth="2.5" strokeLinecap="round" />
        </g>

        {/* T-R-I */}
        <g>
          <polygon points="755,34 776,34 766,54 749,54" fill="#ff7a1a" />
          <path
            fillRule="evenodd"
            d="M 768 34 L 920 34 L 950 64 L 950 116 L 916 146 L 882 146 L 976 206 L 976 226 L 932 226 L 836 146 L 802 146 L 802 226 L 768 226 Z M 802 66 L 802 114 L 906 114 L 916 102 L 916 78 L 906 66 Z"
            fill="url(#ztObsidianBody)"
          />
          <polygon points="768,34 920,34 950,64 906,66 802,66" fill="url(#ztObsidianLit)" opacity="0.65" />
          <polyline
            points="785,209 785,51 912,51 933,72 933,108 910,130 856,130 966,214"
            fill="none"
            stroke="url(#ztEmberLine)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <polygon
            points="995,28 1020,52 1020,192 1034,192 1034,226 958,226 958,192 982,192 982,52"
            fill="url(#ztObsidianBody)"
          />
          <line x1="1001" y1="44" x2="1001" y2="212" stroke="url(#ztEmberLine)" strokeWidth="2.8" strokeLinecap="round" />
        </g>

        {/* O */}
        <g>
          <path
            fillRule="evenodd"
            d="M 1112 34 L 1250 34 L 1296 80 L 1296 180 L 1250 226 L 1112 226 L 1066 180 L 1066 80 Z M 1126 68 L 1100 94 L 1100 166 L 1126 192 L 1236 192 L 1262 166 L 1262 94 L 1236 68 Z"
            fill="url(#ztObsidianBody)"
          />
          <polygon
            points="1112,34 1250,34 1236,68 1126,68 1100,94 1066,80"
            fill="url(#ztObsidianLit)"
            opacity="0.65"
          />
          <polygon
            points="1119,51 1243,51 1279,87 1279,173 1243,209 1119,209 1083,173 1083,87"
            fill="none"
            stroke="url(#ztEmberLine)"
            strokeWidth="2.8"
            strokeLinejoin="miter"
          />
          <circle cx="1181" cy="130" r="7" fill="#ff7a1a" />
        </g>
      </svg>
    </div>
  );
};
