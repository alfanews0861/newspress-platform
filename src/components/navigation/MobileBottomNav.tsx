/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Newspaper,
  ShoppingBag,
  Plus,
  X,
  FilePenLine,
  Youtube,
  ChevronRight,
} from 'lucide-react';
import { HelpAgentIcon } from '../help/HelpAgentIcon';

export interface MobileBottomNavProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  onOpenMenu?: () => void;
  onQuickNewStory?: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentPath,
  onNavigate,
  onQuickNewStory,
}) => {
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const [isHelpChatOpen, setIsHelpChatOpen] = useState(false);

  useEffect(() => {
    setIsCreateMenuOpen(false);
  }, [currentPath]);

  useEffect(() => {
    const handleHelpState = (e: Event) => {
      const custom = e as CustomEvent<{ isOpen?: boolean }>;
      setIsHelpChatOpen(Boolean(custom.detail?.isOpen));
    };
    window.addEventListener('newspress_help_chat_state', handleHelpState);
    return () => window.removeEventListener('newspress_help_chat_state', handleHelpState);
  }, []);

  useEffect(() => {
    if (!isCreateMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCreateMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateMenuOpen]);

  const isDashboardActive =
    currentPath === '/dashboard' || currentPath === '/overview';
  const isHelpActive = isHelpChatOpen || currentPath.startsWith('/help');
  const isStoriesActive = currentPath.startsWith('/newsroom/news');
  const isMarketplaceActive =
    currentPath.startsWith('/marketplace') &&
    !currentPath.startsWith('/marketplace/my-listings');

  const handlePaperStory = () => {
    setIsCreateMenuOpen(false);
    if (onQuickNewStory) {
      onQuickNewStory();
    } else {
      onNavigate('/newsroom/compose');
    }
  };

  const handleYouTubeStudio = () => {
    setIsCreateMenuOpen(false);
    onNavigate('/newsroom/youtube-studio');
  };

  return (
    <>
      {isCreateMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#202124]/40 backdrop-blur-[2px] lg:hidden flex flex-col justify-end"
          onClick={() => setIsCreateMenuOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Create or publish options"
        >
          <div
            className="mx-3 mb-[calc(4.5rem+env(safe-area-inset-bottom))] max-w-md w-[calc(100%-1.5rem)] self-center rounded-2xl bg-white border border-[#e0e3e7] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#e0e3e7] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#5f6368] uppercase tracking-wider">
                Create &amp; Publish
              </span>
              <button
                type="button"
                onClick={() => setIsCreateMenuOpen(false)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#5f6368] hover:bg-[#f1f3f4] cursor-pointer"
                aria-label="Close options"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 space-y-2">
              <button
                type="button"
                onClick={handlePaperStory}
                className="w-full p-3 rounded-xl bg-[#f8fafd] hover:bg-[#e8f0fe] border border-[#d2e3fc] flex items-center gap-3.5 text-left transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-full bg-[#1a73e8] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <FilePenLine className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-[#202124]">
                    Write Paper News
                  </span>
                  <span className="block text-xs text-[#5f6368] mt-0.5">
                    Draft and submit a story for print edition
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#1a73e8] shrink-0" />
              </button>

              <button
                type="button"
                onClick={handleYouTubeStudio}
                className="w-full p-3 rounded-xl bg-[#fef7f6] hover:bg-[#fce8e6] border border-[#fad2cf] flex items-center gap-3.5 text-left transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-full bg-[#ea4335] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Youtube className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-[#202124]">
                    YouTube Studio
                  </span>
                  <span className="block text-xs text-[#5f6368] mt-0.5">
                    Create and publish a video news bulletin
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#ea4335] shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile Navigation"
        className={`fixed bottom-0 left-0 right-0 ${
          isCreateMenuOpen ? 'z-50' : 'z-40'
        } bg-white/95 backdrop-blur-md border-t border-[#e0e3e7] lg:hidden select-none pb-[env(safe-area-inset-bottom)]`}
      >
        <div className="h-14 max-w-lg mx-auto grid grid-cols-5 items-center px-1">
          <button
            type="button"
            onClick={() => {
              setIsCreateMenuOpen(false);
              onNavigate('/dashboard');
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              isDashboardActive
                ? 'text-[#1a73e8]'
                : 'text-[#1f1f1f] hover:text-black'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" strokeWidth={isDashboardActive ? 2.25 : 1.85} />
            <span className={`text-[11px] leading-none ${isDashboardActive ? 'font-bold' : 'font-semibold'}`}>
              Home
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsCreateMenuOpen(false);
              onNavigate('/newsroom/news');
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              isStoriesActive
                ? 'text-[#1a73e8]'
                : 'text-[#1f1f1f] hover:text-black'
            }`}
          >
            <Newspaper className="w-5 h-5" strokeWidth={isStoriesActive ? 2.25 : 1.85} />
            <span className={`text-[11px] leading-none ${isStoriesActive ? 'font-bold' : 'font-semibold'}`}>
              Stories
            </span>
          </button>

          {/* Center Round Blue Plus Button replacing Paper */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setIsCreateMenuOpen((prev) => !prev)}
              className="w-11 h-11 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] active:scale-95 text-white shadow-md shadow-[#1a73e8]/30 flex items-center justify-center transition-all cursor-pointer"
              aria-label="Create paper news or open YouTube Studio"
              aria-expanded={isCreateMenuOpen}
            >
              <Plus
                className={`w-6 h-6 transition-transform duration-200 ${
                  isCreateMenuOpen ? 'rotate-45' : ''
                }`}
                strokeWidth={2.5}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsCreateMenuOpen(false);
              onNavigate('/marketplace');
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              isMarketplaceActive
                ? 'text-[#1a73e8]'
                : 'text-[#1f1f1f] hover:text-black'
            }`}
          >
            <ShoppingBag className="w-5 h-5" strokeWidth={isMarketplaceActive ? 2.25 : 1.85} />
            <span className={`text-[11px] leading-none ${isMarketplaceActive ? 'font-bold' : 'font-semibold'}`}>
              Market
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsCreateMenuOpen(false);
              window.dispatchEvent(
                new CustomEvent('newspress_toggle_help_chat', { detail: { voiceMode: true } })
              );
            }}
            aria-label="Open Help and Voice Chat"
            aria-expanded={isHelpChatOpen}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              isHelpActive
                ? 'text-[#1a73e8]'
                : 'text-[#1f1f1f] hover:text-black'
            }`}
          >
            <HelpAgentIcon className="w-5 h-5" />
            <span className={`text-[11px] leading-none whitespace-nowrap ${isHelpActive ? 'font-bold' : 'font-semibold'}`}>
              Voice Help
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
