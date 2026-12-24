/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Global Broadcast Studio Video Guide Modal Host
 * Mounted once at app root so any screen (Landing, Dashboard, Help Center,
 * Broadcast Studio, User Portal) can open the guide without unmounting active drafts.
 */

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BroadcastGuidePlayer } from './BroadcastGuidePlayer';
import { OPEN_BROADCAST_GUIDE_EVENT } from '../../services/broadcastGuideService';
import { OpenBroadcastGuideDetail } from '../../types/broadcastGuide';
import { navigateTo } from '../../utils/navigation';

export const BroadcastGuideModalHost: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [detail, setDetail] = useState<OpenBroadcastGuideDetail>({});

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const payload = (e as CustomEvent<OpenBroadcastGuideDetail>).detail || {};
      setDetail(payload);
      setIsOpen(true);
    };
    window.addEventListener(OPEN_BROADCAST_GUIDE_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_BROADCAST_GUIDE_EVENT, handleOpen);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Broadcast Studio Video Guide"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="w-full max-w-6xl relative my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-2.5 px-1">
          <span className="text-xs font-semibold text-white/90">
            Broadcast Studio Walkthrough · YouTube Streaming &amp; Multi-Language Audio
          </span>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <X className="w-4 h-4 shrink-0" />
            <span>Close</span>
          </button>
        </div>

        <BroadcastGuidePlayer
          initialFormat={detail.format || '16:9'}
          initialLanguage={detail.language || 'te'}
          initialChapterId={detail.chapterId}
          initialStartSec={detail.startSec || 0}
          showStudioCta
          onOpenStudio={() => {
            setIsOpen(false);
            navigateTo('/newsroom/youtube-studio');
          }}
        />
      </div>
    </div>
  );
};
