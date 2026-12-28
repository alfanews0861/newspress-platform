/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Crisp inline SVG editorial ornaments, brush underlines, splatter accents,
 * speed lines, vintage filigree dividers, lotus borders, and tech corner frames
 * for newspaper headline designs.
 */

import React from 'react';
import type { HeadlineDesignVariant } from '../../utils/headlineStylePresets';

export const VintageFiligreeDivider: React.FC<{ color?: string; className?: string }> = ({
  color = '#64748b',
  className = '',
}) => (
  <div className={`flex items-center justify-center w-full select-none pointer-events-none ${className}`} aria-hidden="true">
    <svg viewBox="0 0 260 14" className="w-full max-w-[260px] h-[11px]" fill="none">
      <line x1="2" y1="6" x2="104" y2="6" stroke={color} strokeWidth="0.9" opacity="0.7" />
      <line x1="16" y1="8.5" x2="104" y2="8.5" stroke={color} strokeWidth="0.5" opacity="0.45" />
      <path
        d="M108 7C113 1.5 119 1.5 123 7C126 11 130 11 130 7C130 3 134 3 137 7C141 12.5 147 12.5 152 7"
        stroke={color}
        strokeWidth="1.15"
        strokeLinecap="round"
      />
      <circle cx="130" cy="7" r="2" fill={color} />
      <circle cx="116" cy="7" r="1.2" fill={color} opacity="0.65" />
      <circle cx="144" cy="7" r="1.2" fill={color} opacity="0.65" />
      <line x1="156" y1="6" x2="258" y2="6" stroke={color} strokeWidth="0.9" opacity="0.7" />
      <line x1="156" y1="8.5" x2="244" y2="8.5" stroke={color} strokeWidth="0.5" opacity="0.45" />
    </svg>
  </div>
);

export const LotusOrnamentDivider: React.FC<{ color?: string; accent?: string; className?: string }> = ({
  color = '#c59b43',
  accent = '#d97706',
  className = '',
}) => (
  <div className={`flex items-center justify-center w-full select-none pointer-events-none ${className}`} aria-hidden="true">
    <svg viewBox="0 0 260 16" className="w-full max-w-[270px] h-[12px]" fill="none">
      <line x1="4" y1="8" x2="96" y2="8" stroke={color} strokeWidth="1" opacity="0.85" />
      <path d="M98 8C104 3 111 3 114 8C111 13 104 13 98 8Z" stroke={color} strokeWidth="1" fill="none" />
      <path d="M130 2C132.5 5 133 7.5 130 12C127 7.5 127.5 5 130 2Z" fill={accent} />
      <path d="M123 5C126.5 6.5 128 8.5 129 12C125.5 11 123.5 8.5 123 5Z" fill={color} opacity="0.85" />
      <path d="M137 5C133.5 6.5 132 8.5 131 12C134.5 11 136.5 8.5 137 5Z" fill={color} opacity="0.85" />
      <path d="M162 8C156 3 149 3 146 8C149 13 156 13 162 8Z" stroke={color} strokeWidth="1" fill="none" />
      <line x1="164" y1="8" x2="256" y2="8" stroke={color} strokeWidth="1" opacity="0.85" />
    </svg>
  </div>
);

export const BrushUnderlineAccent: React.FC<{ color?: string; className?: string }> = ({
  color = '#111827',
  className = '',
}) => (
  <div className={`flex justify-center w-full select-none pointer-events-none ${className}`} aria-hidden="true">
    <svg viewBox="0 0 240 10" className="w-[78%] max-w-[260px] h-[8px]" preserveAspectRatio="none" fill="none">
      <path
        d="M4 7.5C52 3.5 124 2.2 234 4.8C190 6.8 118 8.2 4 7.5Z"
        fill={color}
        opacity="0.92"
      />
      <path
        d="M36 8.8C86 7.8 148 7.5 212 6.8"
        stroke={color}
        strokeWidth="0.9"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  </div>
);

export const SundayScrollCorners: React.FC<{ color?: string }> = ({ color = '#c59b43' }) => (
  <>
    <svg
      viewBox="0 0 26 26"
      className="absolute left-0 bottom-0.5 w-5 h-5 pointer-events-none select-none opacity-85"
      fill="none"
      aria-hidden="true"
    >
      <path d="M2 24C2 12 8 6 18 4C12 10 10 16 14 22C10 22 6 23 2 24Z" fill={color} opacity="0.35" />
      <path d="M2 24C4 14 10 8 22 6" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M4 18C9 15 14 14 19 16" stroke={color} strokeWidth="1.1" strokeLinecap="round" />
    </svg>
    <svg
      viewBox="0 0 26 26"
      className="absolute right-0 bottom-0.5 w-5 h-5 pointer-events-none select-none opacity-85 -scale-x-100"
      fill="none"
      aria-hidden="true"
    >
      <path d="M2 24C2 12 8 6 18 4C12 10 10 16 14 22C10 22 6 23 2 24Z" fill={color} opacity="0.35" />
      <path d="M2 24C4 14 10 8 22 6" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M4 18C9 15 14 14 19 16" stroke={color} strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  </>
);

export const FestiveCornerFlourishes: React.FC<{ color?: string }> = ({ color = '#d97706' }) => (
  <>
    <svg
      viewBox="0 0 28 40"
      className="absolute left-0.5 top-1/2 -translate-y-1/2 w-4 h-7 pointer-events-none select-none opacity-90"
      fill="none"
      aria-hidden="true"
    >
      <path d="M18 4C8 10 6 20 18 36" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M14 12C8 14 6 18 10 22C14 18 14 14 14 12Z" fill={color} opacity="0.6" />
      <circle cx="8" cy="20" r="1.8" fill="#b91c1c" />
    </svg>
    <svg
      viewBox="0 0 28 40"
      className="absolute right-0.5 top-1/2 -translate-y-1/2 w-4 h-7 pointer-events-none select-none opacity-90 -scale-x-100"
      fill="none"
      aria-hidden="true"
    >
      <path d="M18 4C8 10 6 20 18 36" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M14 12C8 14 6 18 10 22C14 18 14 14 14 12Z" fill={color} opacity="0.6" />
      <circle cx="8" cy="20" r="1.8" fill="#b91c1c" />
    </svg>
  </>
);

export const CrimeSplatterOverlay: React.FC = () => (
  <svg
    viewBox="0 0 320 60"
    className="absolute inset-0 w-full h-full pointer-events-none select-none"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <circle cx="18" cy="14" r="2.2" fill="#991b1b" opacity="0.55" />
    <circle cx="28" cy="19" r="1.1" fill="#111827" opacity="0.5" />
    <circle cx="12" cy="36" r="1.6" fill="#991b1b" opacity="0.4" />
    <circle cx="298" cy="16" r="2.0" fill="#991b1b" opacity="0.5" />
    <circle cx="308" cy="26" r="1.2" fill="#111827" opacity="0.45" />
    <circle cx="288" cy="46" r="1.5" fill="#991b1b" opacity="0.45" />
    <circle cx="64" cy="52" r="1.4" fill="#991b1b" opacity="0.35" />
    <circle cx="220" cy="8" r="1.3" fill="#991b1b" opacity="0.4" />
    <path d="M40 50 L54 48 L46 53 Z" fill="#111827" opacity="0.22" />
    <path d="M262 12 L276 9 L268 15 Z" fill="#991b1b" opacity="0.28" />
  </svg>
);

export const DynamicSpeedLines: React.FC<{ color?: string }> = ({ color = '#0f172a' }) => (
  <svg
    viewBox="0 0 340 50"
    className="absolute inset-0 w-full h-full pointer-events-none select-none"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <line x1="2" y1="14" x2="40" y2="14" stroke={color} strokeWidth="1.6" opacity="0.65" />
    <line x1="12" y1="22" x2="34" y2="22" stroke={color} strokeWidth="1.1" opacity="0.45" />
    <line x1="0" y1="31" x2="28" y2="31" stroke={color} strokeWidth="1.8" opacity="0.7" />
    <line x1="296" y1="12" x2="338" y2="12" stroke={color} strokeWidth="1.7" opacity="0.65" />
    <line x1="306" y1="22" x2="334" y2="22" stroke={color} strokeWidth="1.1" opacity="0.45" />
    <line x1="302" y1="32" x2="340" y2="32" stroke={color} strokeWidth="1.6" opacity="0.7" />
  </svg>
);

export const SportsActionSwoosh: React.FC = () => (
  <svg
    viewBox="0 0 340 56"
    className="absolute inset-0 w-full h-full pointer-events-none select-none"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <polygon points="8,49 326,41 312,48 4,53" fill="#f97316" opacity="0.92" />
    <polygon points="0,24 38,20 28,25 0,27" fill="#1d4ed8" opacity="0.8" />
    <polygon points="300,15 340,10 332,16 296,19" fill="#1d4ed8" opacity="0.8" />
    <polygon points="308,24 340,21 334,26 304,28" fill="#f97316" opacity="0.85" />
  </svg>
);

export const CinemaSparkleGlints: React.FC = () => (
  <svg
    viewBox="0 0 300 48"
    className="absolute inset-0 w-full h-full pointer-events-none select-none"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <path d="M26 8 L28 13 L33 15 L28 17 L26 22 L24 17 L19 15 L24 13 Z" fill="#fef08a" opacity="0.92" />
    <path d="M272 6 L273.5 10 L277.5 11.5 L273.5 13 L272 17 L270.5 13 L266.5 11.5 L270.5 10 Z" fill="#fde047" opacity="0.88" />
    <path d="M150 2 L151 5 L154 6 L151 7 L150 10 L149 7 L146 6 L149 5 Z" fill="#fef9c3" opacity="0.8" />
  </svg>
);

export const TechSlateFrameChrome: React.FC = () => (
  <>
    <span className="absolute top-0 left-0 w-2.5 h-2.5 border-t-2 border-l-2 border-cyan-300 pointer-events-none" />
    <span className="absolute top-0 right-0 w-2.5 h-2.5 border-t-2 border-r-2 border-cyan-300 pointer-events-none" />
    <span className="absolute bottom-0 left-0 w-2.5 h-2.5 border-b-2 border-l-2 border-cyan-300 pointer-events-none" />
    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 border-b-2 border-r-2 border-cyan-300 pointer-events-none" />
    <span
      className="absolute left-1 top-1/2 -translate-y-1/2 flex flex-col gap-[2px] pointer-events-none opacity-70"
      aria-hidden="true"
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="block w-1 h-[1px] bg-cyan-300" />
      ))}
    </span>
    <span
      className="absolute right-1 top-1/2 -translate-y-1/2 flex flex-col gap-[2px] pointer-events-none opacity-70"
      aria-hidden="true"
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="block w-1 h-[1px] bg-cyan-300" />
      ))}
    </span>
  </>
);

/**
 * Returns inline typography CSS effects for expressive print headline styles.
 */
export function getHeadlineTextEffectStyle(
  variant: HeadlineDesignVariant
): React.CSSProperties {
  switch (variant) {
    case 'impact_3d_shadow':
      return {
        backgroundImage: 'linear-gradient(180deg, #f59e0b 0%, #ea580c 42%, #b91c1c 100%)',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        color: '#b91c1c',
        WebkitTextStroke: '0.7px #fff7ed',
        filter: 'drop-shadow(1px 1px 0px #7f1d1d) drop-shadow(1.5px 1.8px 0px #450a0a)',
      };
    case 'metallic_cinema':
      return {
        backgroundImage: 'linear-gradient(180deg, #fef08a 0%, #f59e0b 46%, #92400e 82%, #fcd34d 100%)',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        color: '#b45309',
        WebkitTextStroke: '0.75px #7f1d1d',
        filter: 'drop-shadow(0px 1.5px 1.5px rgba(127, 29, 29, 0.55))',
      };
    case 'outlined_inline':
      return {
        color: '#ffffff',
        WebkitTextFillColor: '#ffffff',
        WebkitTextStroke: '1.15px #0f172a',
        paintOrder: 'stroke fill',
        textShadow: '0.8px 0.8px 0 rgba(15, 23, 42, 0.25)',
      };
    case 'festive_ornamental':
      return {
        backgroundImage: 'linear-gradient(180deg, #fbbf24 0%, #f59e0b 50%, #c2410c 100%)',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        color: '#c2410c',
        WebkitTextStroke: '0.7px #991b1b',
        filter: 'drop-shadow(0px 1px 0px rgba(153, 27, 27, 0.3))',
      };
    case 'modern_tech_neon':
      return {
        color: '#22d3ee',
        textShadow: '0 0 8px rgba(34, 211, 238, 0.45)',
      };
    case 'slanted_dynamic':
      return {
        transform: 'skewX(-10deg)',
        color: '#0f172a',
      };
    case 'sports_action':
      return {
        transform: 'skewX(-10deg)',
        color: '#1d4ed8',
        textShadow: '1px 1px 0 rgba(255, 255, 255, 0.9)',
      };
    case 'brush_crime':
      return {
        color: '#111827',
        textShadow: '0.4px 0.4px 0 rgba(153, 27, 27, 0.35)',
      };
    case 'handwritten_script':
      return {
        color: '#581c87',
      };
    case 'rounded_sunday_feature':
      return {
        color: '#0f5e5c',
      };
    case 'traditional_calligraphy':
      return {
        color: '#111827',
      };
    default:
      return {};
  }
}

/**
 * Splits a headline cleanly at the midpoint word boundary (or colon)
 * for Dual-Tone Contrast rendering so half is deep navy and half is crimson red.
 */
export function splitHeadlineForDualTone(lineText: string): [string, string] {
  const trimmed = lineText.trim();
  if (!trimmed) return ['', ''];
  if (trimmed.includes(':')) {
    const idx = trimmed.indexOf(':');
    return [trimmed.slice(0, idx + 1), trimmed.slice(idx + 1)];
  }
  const words = trimmed.split(/\s+/);
  if (words.length <= 1) return [trimmed, ''];
  const splitAt = Math.ceil(words.length / 2);
  return [words.slice(0, splitAt).join(' '), ' ' + words.slice(splitAt).join(' ')];
}
