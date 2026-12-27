/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Component, ErrorInfo, ReactNode, useState } from 'react';
import { Sidebar } from './Sidebar';
import { UnifiedPlatformHeader } from '../components/navigation/UnifiedPlatformHeader';
import { MobileBottomNav } from '../components/navigation/MobileBottomNav';
import { HelpChatWidget } from '../components/help/HelpChatWidget';
import { HelpAgentIcon } from '../components/help/HelpAgentIcon';
import { BrandLogo } from '../components/common/BrandLogo';
import { Lock, ArrowRight, RotateCcw } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

interface WorkspaceErrorBoundaryProps {
  children: ReactNode;
  onNavigate: (href: string) => void;
}

interface WorkspaceErrorBoundaryState {
  hasError: boolean;
}

class WorkspaceErrorBoundary extends Component<
  WorkspaceErrorBoundaryProps,
  WorkspaceErrorBoundaryState
> {
  public state: WorkspaceErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): WorkspaceErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Workspace view error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[55vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] p-7 text-center shadow-sm space-y-4">
            <h2 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
              Unable to load this view
            </h2>
            <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed">
              A temporary issue interrupted this screen. You can retry loading it or return to the dashboard.
            </p>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false })}
                className="min-h-[38px] px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false });
                  this.props.onNavigate('/dashboard');
                }}
                className="min-h-[38px] px-4 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-semibold text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
              >
                Go to Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface DashboardLayoutProps {
  children: React.ReactNode;
  currentPath: string;
  onNavigate: (href: string) => void;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  currentPath,
  onNavigate,
}) => {
  const { isPlatformAdmin, hasPaidAccess, entitlement, isEntitlementLoading } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('newspress_sidebar_collapsed') === 'true';
      } catch {
        return false;
      }
    }
    return false;
  });

  const basePath = currentPath.split('?')[0].replace(/\/+$/, '') || '/';
  const isFullBleed =
    basePath === '/newspaper/print-edition' || basePath === '/newspaper/page-designer';

  const isActiveFreeTrial =
    !isPlatformAdmin &&
    !isEntitlementLoading &&
    hasPaidAccess &&
    entitlement?.planId === 'BASIC' &&
    entitlement?.status === 'TRIALING';

  const trialEditionsRemaining = entitlement?.usage
    ? Math.max(0, entitlement.usage.editionsLimit - entitlement.usage.editionsUsed)
    : 2;
  const trialVideosRemaining = entitlement?.usage
    ? Math.max(0, entitlement.usage.videosLimit - entitlement.usage.videosUsed)
    : 2;

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('newspress_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-[#f8fafd] dark:bg-[#1a1c1e] text-[#202124] dark:text-[#f8f9fa] flex flex-col font-sans transition-colors w-full max-w-full overflow-x-clip">
      <UnifiedPlatformHeader
        currentPath={basePath}
        onNavigate={onNavigate}
        onToggleSidebarMobile={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        onQuickNewStory={() => onNavigate('/newsroom/compose')}
      />

      <div className="flex flex-1 relative w-full min-w-0 max-w-full overflow-x-clip">
        <Sidebar
          currentPath={currentPath}
          onNavigate={onNavigate}
          isOpenMobile={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          isCollapsed={isCollapsed}
          onToggleCollapse={toggleCollapse}
        />

        <div
          className={`transition-all duration-200 flex-1 flex flex-col min-w-0 w-full max-w-full ${
            isFullBleed
              ? 'h-[calc(100dvh-58px-56px)] sm:h-[calc(100dvh-66px-56px)] lg:h-[calc(100vh-66px)] overflow-hidden'
              : 'min-h-[calc(100dvh-58px)] sm:min-h-[calc(100dvh-66px)] overflow-x-clip'
          } ${isCollapsed ? 'lg:pl-20' : 'lg:pl-60'}`}
        >
          {!isPlatformAdmin && !isEntitlementLoading && !hasPaidAccess && basePath !== '/finance/billing' && (
            <div className="bg-gradient-to-r from-amber-50 via-orange-50/75 to-rose-50/65 dark:from-amber-950/35 dark:via-orange-950/25 dark:to-rose-950/25 border-b border-amber-200/90 dark:border-amber-800/60 px-3.5 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
              <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-[13px] text-amber-950 dark:text-amber-100 font-medium leading-relaxed">
                <Lock className="w-4 h-4 text-orange-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  <strong>Plan Required:</strong> Activate a publishing plan to unlock Print Editions, Digital Broadcast Studio, Editorial Desk, and Marketplace.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/finance/billing')}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#1a73e8] to-[#4f46e5] hover:from-[#1557b0] hover:to-[#4338ca] text-white text-xs font-semibold shadow-xs transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Activate Plan</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isActiveFreeTrial && basePath !== '/finance/billing' && (
            <div className="bg-[#e8f0fe]/70 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-800/60 px-3.5 sm:px-6 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
              <div className="text-xs text-[#174ea6] dark:text-blue-200 font-medium tabular-nums">
                Free Trial Active · {trialEditionsRemaining} of {entitlement?.usage?.editionsLimit ?? 2} print editions &amp; {trialVideosRemaining} of {entitlement?.usage?.videosLimit ?? 2} broadcast videos remaining
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/finance/billing')}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Upgrade / Pay Now</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <main
            className={
              isFullBleed
                ? 'flex-1 min-h-0 flex flex-col w-full h-full overflow-hidden p-0'
                : 'flex-1 min-w-0 px-3.5 py-4 sm:p-6 lg:p-7 max-w-7xl w-full mx-auto pb-24 lg:pb-8'
            }
          >
            <WorkspaceErrorBoundary key={basePath} onNavigate={onNavigate}>
              {children}
            </WorkspaceErrorBoundary>
          </main>

          {!isFullBleed && (
            <footer className="hidden lg:flex py-3 px-6 border-t border-[#e0e3e7] dark:border-[#3c4043] text-xs text-[#5f6368] dark:text-[#9aa0a6] items-center justify-between gap-4 bg-white dark:bg-[#1a1c1e]">
              <div className="flex items-center gap-3">
                <BrandLogo size="xs" />
                <span aria-hidden="true" className="text-[#dadce0] dark:text-[#5f6368]">·</span>
                <span>Editorial &amp; Publishing Suite</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('newspress_open_help_chat', { detail: { voiceMode: true } })
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                aria-label="Open Voice Chat"
              >
                <HelpAgentIcon className="w-4 h-4 shrink-0" />
                <span>Voice Chat</span>
              </button>
            </footer>
          )}
        </div>
      </div>

      <MobileBottomNav
        currentPath={currentPath}
        onNavigate={onNavigate}
        onQuickNewStory={() => onNavigate('/newsroom/compose')}
      />

      <HelpChatWidget currentPath={currentPath} onNavigate={onNavigate} />
    </div>
  );
};
