/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

export interface HelpAgentIconProps {
  className?: string;
}

/**
 * Help Center Agent icon: lady head silhouette with headset & boom microphone.
 */
export const HelpAgentIcon: React.FC<HelpAgentIconProps> = ({ className = 'w-5 h-5' }) => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Headset overhead band */}
      <path d="M5 12V10.5a7 7 0 0 1 14 0V12" />
      {/* Styled woman's hair crown & side silhouette */}
      <path d="M7.5 10.5c0-2.6 2-4.5 4.5-4.5s4.5 1.9 4.5 4.5" />
      <path d="M7.5 10.5c-.7 1.4-.9 3-.5 4.6" />
      <path d="M16.5 10.5c.7 1.4.9 3 .5 4.6" />
      {/* Face & chin */}
      <path d="M8.5 11.5v1.3a3.5 3.5 0 0 0 7 0v-1.3" />
      {/* Left & right headset earcups */}
      <rect x="3.5" y="11" width="2.4" height="4.2" rx="1.2" fill="currentColor" />
      <rect x="18.1" y="11" width="2.4" height="4.2" rx="1.2" fill="currentColor" />
      {/* Boom microphone extending from headset to mouth */}
      <path d="M19.2 15.2c0 2.1-1.7 3.5-4.3 3.5H13" />
      <circle cx="12.2" cy="18.7" r="1.15" fill="currentColor" stroke="none" />
      {/* Shoulders / collar */}
      <path d="M6.5 21.5c1-1.9 3.1-2.8 5.5-2.8s4.5.9 5.5 2.8" />
    </svg>
  );
};
