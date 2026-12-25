/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lightweight pure-CSS celebration confetti overlay using YouPress spectrum colors.
 * Uses only compositor properties (transform, opacity) and respects prefers-reduced-motion.
 */

import React from 'react';

interface RibbonPiece {
  left: string;
  delay: string;
  duration: string;
  color: string;
  width: string;
  height: string;
  rotate: string;
}

const RIBBONS: RibbonPiece[] = [
  { left: '6%', delay: '0s', duration: '2.9s', color: '#4285F4', width: '8px', height: '14px', rotate: '22deg' },
  { left: '12%', delay: '0.25s', duration: '3.2s', color: '#EA4335', width: '7px', height: '7px', rotate: '45deg' },
  { left: '19%', delay: '0.1s', duration: '2.7s', color: '#FBBC04', width: '9px', height: '13px', rotate: '-18deg' },
  { left: '26%', delay: '0.4s', duration: '3.1s', color: '#34A853', width: '7px', height: '12px', rotate: '35deg' },
  { left: '34%', delay: '0.15s', duration: '2.8s', color: '#4285F4', width: '6px', height: '6px', rotate: '12deg' },
  { left: '42%', delay: '0.35s', duration: '3.3s', color: '#FF6D5A', width: '8px', height: '14px', rotate: '-30deg' },
  { left: '50%', delay: '0.05s', duration: '2.6s', color: '#FBBC04', width: '8px', height: '8px', rotate: '40deg' },
  { left: '58%', delay: '0.3s', duration: '3.0s', color: '#34A853', width: '9px', height: '13px', rotate: '-22deg' },
  { left: '66%', delay: '0.18s', duration: '2.85s', color: '#EA4335', width: '7px', height: '13px', rotate: '28deg' },
  { left: '74%', delay: '0.45s', duration: '3.15s', color: '#4285F4', width: '8px', height: '8px', rotate: '-40deg' },
  { left: '82%', delay: '0.12s', duration: '2.95s', color: '#FBBC04', width: '8px', height: '14px', rotate: '16deg' },
  { left: '89%', delay: '0.28s', duration: '3.25s', color: '#34A853', width: '7px', height: '7px', rotate: '-15deg' },
  { left: '94%', delay: '0.08s', duration: '2.75s', color: '#EA4335', width: '8px', height: '12px', rotate: '32deg' },
];

export const ConfettiBurst: React.FC = () => {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 h-56 overflow-hidden select-none"
      aria-hidden="true"
    >
      {RIBBONS.map((piece, idx) => (
        <span
          key={idx}
          className="yp-confetti-piece"
          style={{
            left: piece.left,
            width: piece.width,
            height: piece.height,
            backgroundColor: piece.color,
            animationDelay: piece.delay,
            animationDuration: piece.duration,
            ['--yp-rot' as string]: piece.rotate,
          }}
        />
      ))}
    </div>
  );
};
