/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Newspaper,
  BookOpen,
  ShoppingBag,
  LayoutDashboard,
  Building2,
  ChevronDown,
  Menu as MenuIcon,
  X,
  Plus,
  Globe,
  LogOut,
  User,
  Settings,
  HelpCircle,
  Mail,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import { TenantSwitcherModal } from '../../layouts/TenantSwitcherModal';
import { navigateTo as navigateToUtil } from '../../utils/navigation';
import { getInitialsAvatarDataUrl } from '../../utils/avatarFallback';
import { BrandLogo } from '../common/BrandLogo';
import { NotificationBellMenu } from './NotificationBellMenu';
import { InternalMessagingService } from '../../services/internalMessagingService';
import { HelpAgentIcon } from '../help/HelpAgentIcon';

export interface UnifiedPlatformHeaderProps {
  currentPath?: string;
  onNavigate?: (path: string) => void;
  onToggleSidebarMobile?: () => void;
  onQuickNewStory?: () => void;
}

export const UnifiedPlatformHeader: React.FC<UnifiedPlatformHeaderProps> = ({
  currentPath = '/',
  onNavigate,
  onToggleSidebarMobile,
  onQuickNewStory,
}) => {
  const { currentTenant } = useTenant();
  const { user, firebaseUser, isPlatformAdmin, logout } = useAuth();

  const [isTenantModalOpen, setIsTenantModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const profileRef = useRef<HTMLDivElement>(null);

  const activeUserId = firebaseUser?.uid || user?.uid || 'guest';
  const activeTenantId =
    currentTenant?.tenantId &&
    currentTenant.tenantId !== 'tenant-primary' &&
    currentTenant.tenantId !== 'tenant_default'
      ? currentTenant.tenantId
      : activeUserId !== 'guest'
      ? `tenant_${activeUserId}`
      : 'default';

  useEffect(() => {
    if (!user || activeUserId === 'guest') {
      setUnreadMessagesCount(0);
      return;
    }
    const refreshUnread = () => {
      setUnreadMessagesCount(
        InternalMessagingService.getTotalUnreadDirectCount(activeTenantId, activeUserId)
      );
    };
    refreshUnread();
    const unsubStore = InternalMessagingService.subscribe(refreshUnread);
    const unsubFs = InternalMessagingService.attachRealtimeListeners(
      firebaseUser?.uid,
      activeTenantId
    );
    return () => {
      unsubStore();
      unsubFs();
    };
  }, [activeTenantId, activeUserId, firebaseUser?.uid, user]);

  useEffect(() => {
    if (!isProfileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isProfileMenuOpen]);

  const navigateTo = (path: string) => {
    setIsMobileMenuOpen(false);
    setIsProfileMenuOpen(false);
    if (onNavigate) {
      onNavigate(path);
    } else {
      navigateToUtil(path);
    }
  };

  const scrollToSection = (sectionId: string) => {
    setIsMobileMenuOpen(false);
    if (currentPath !== '/' && currentPath !== '/landing') {
      navigateTo('/');
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
      return;
    }
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
  };

  const PUBLIC_ROUTE_PREFIXES = [
    '/landing',
    '/legal',
    '/privacy',
    '/terms',
    '/editorial-policy',
    '/grievance',
    '/cookies',
    '/marketplace-terms',
    '/google-youtube-policy',
    '/play-store-policy',
    '/liability-refund',
    '/account-deletion',
    '/user/account-deletion',
    '/r/',
  ];

  const isInsideNewsroom =
    currentPath !== '/' &&
    !PUBLIC_ROUTE_PREFIXES.some((prefix) => currentPath.startsWith(prefix)) &&
    !((currentPath.startsWith('/contact') || currentPath.startsWith('/contact-us') || currentPath.startsWith('/roadmap')) && !user);

  const workspaceNavLinks = [
    { label: 'Home', path: '/dashboard', matchPrefix: '/dashboard', icon: LayoutDashboard },
    { label: 'Stories', path: '/newsroom/news', matchPrefix: '/newsroom/news', icon: Newspaper },
    { label: 'Editions', path: '/newspaper/editions', matchPrefix: '/newspaper', icon: BookOpen },
    { label: 'Marketplace', path: '/marketplace', matchPrefix: '/marketplace', icon: ShoppingBag },
  ];

  // Public Website Top Bar (Strict 3-Zone Contract)
  if (!isInsideNewsroom) {
    return (
      <header className="sticky top-0 z-40 w-full bg-white/95 dark:bg-[#1a1c1e]/95 backdrop-blur-md border-b border-[#e0e3e7] dark:border-[#3c4043] transition-colors select-none">
        <div className="h-[2px] w-full google-spectrum-bar" />
        <div className="max-w-[1440px] mx-auto h-16 sm:h-20 px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/');
            }}
            className="flex items-center cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8] rounded-lg"
            aria-label="YouPress Home"
          >
            <BrandLogo size="md" />
          </a>

          {/* Zone 2: 4 Concise Nav Links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5f6368] dark:text-[#bdc1c6]">
            <a
              href="/#suite"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('suite');
              }}
              className="hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Products
            </a>
            <a
              href="/#pricing"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('pricing');
              }}
              className="hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            <a
              href="/contact"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/contact');
              }}
              className="hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Contact
            </a>
            <a
              href="/legal"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/legal');
              }}
              className="hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Legal
            </a>
          </nav>

          {/* Zone 3: Mobile Menu */}
          <div className="flex items-center gap-2 shrink-0 md:hidden">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full text-[#5f6368] dark:text-[#bdc1c6] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] transition-colors cursor-pointer"
              aria-label="Toggle menu"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <MenuIcon className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Public Mobile Drawer */}
        {isMobileMenuOpen && (
          <div className="md:hidden bg-white dark:bg-[#1a1c1e] border-t border-[#e0e3e7] dark:border-[#3c4043] px-4 py-3 space-y-1 shadow-lg">
            <a
              href="/#suite"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('suite');
              }}
              className="flex items-center w-full min-h-[44px] text-left px-3 rounded-xl text-sm font-medium text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              Products
            </a>
            <a
              href="/#pricing"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('pricing');
              }}
              className="flex items-center w-full min-h-[44px] text-left px-3 rounded-xl text-sm font-medium text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              Pricing
            </a>
            <a
              href="/contact"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/contact');
              }}
              className="flex items-center w-full min-h-[44px] text-left px-3 rounded-xl text-sm font-medium text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              Contact
            </a>
            <a
              href="/legal"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/legal');
              }}
              className="flex items-center w-full min-h-[44px] text-left px-3 rounded-xl text-sm font-medium text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              Legal
            </a>
            <div className="pt-2 mt-1 border-t border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
              <button
                type="button"
                onClick={() => navigateTo('/login')}
                className="min-h-[44px] text-sm font-semibold text-[#1a73e8] dark:text-[#8ab4f8] px-3 cursor-pointer"
              >
                Sign In
              </button>
            </div>
          </div>
        )}
      </header>
    );
  }

  // Workspace Console Header (Compact 56px mobile / 60px desktop)
  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white dark:bg-[#1a1c1e] border-b border-[#e0e3e7] dark:border-[#3c4043] transition-colors select-none">
        <div className="h-[2px] w-full google-spectrum-bar" />
        <div className="h-14 sm:h-[64px] px-2.5 sm:px-5 flex items-center justify-between gap-2">
          {/* Left: Mobile Menu + Brand + Organization */}
          <div className="flex items-center gap-1 sm:gap-3 min-w-0 flex-1">
            {onToggleSidebarMobile && (
              <button
                type="button"
                onClick={onToggleSidebarMobile}
                className="lg:hidden min-h-[40px] min-w-[40px] -ml-1 flex items-center justify-center rounded-full text-[#5f6368] dark:text-[#bdc1c6] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] transition-colors cursor-pointer shrink-0"
                aria-label="Open menu"
              >
                <MenuIcon className="w-5 h-5" />
              </button>
            )}

            <button
              type="button"
              className="flex items-center cursor-pointer shrink-0 min-w-0"
              onClick={() => navigateTo('/dashboard')}
              title="YouPress Home"
              aria-label="YouPress Home"
            >
              <BrandLogo size="sm" />
            </button>

            <button
              type="button"
              onClick={() => setIsTenantModalOpen(true)}
              className="hidden md:flex items-center gap-1.5 ml-1 px-3 py-1.5 rounded-full bg-[#f8fafd] dark:bg-[#242629] hover:bg-[#eef4ff] dark:hover:bg-[#2e3135] border border-[#e0e3e7] dark:border-[#3c4043] text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] cursor-pointer whitespace-nowrap shrink-0"
              title="Switch Organization"
            >
              <Building2 className="w-3.5 h-3.5 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0" />
              <span className="truncate max-w-[140px]">{currentTenant.organizationName}</span>
              <ChevronDown className="w-3 h-3 text-[#5f6368] shrink-0" />
            </button>
          </div>

          {/* Center: Clean Desktop Quick Tabs */}
          <nav className="hidden lg:flex items-center gap-1 bg-[#f8fafd] dark:bg-[#242629] p-1 rounded-full border border-[#e0e3e7] dark:border-[#3c4043]">
            {workspaceNavLinks.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.path === '/dashboard'
                  ? currentPath === '/dashboard' || currentPath === '/overview'
                  : currentPath.startsWith(item.matchPrefix);

              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigateTo(item.path)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#173054] dark:text-[#8ab4f8]'
                      : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Write + Messages + Alerts + Voice + Account */}
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => (onQuickNewStory ? onQuickNewStory() : navigateTo('/newsroom/compose'))}
              className="hidden lg:inline-flex min-h-[38px] px-4 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold transition-colors items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 mr-0.5"
              title="Write a new story"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Write</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('/messages')}
              className="relative min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#bdc1c6] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] transition-colors cursor-pointer shrink-0"
              title={
                unreadMessagesCount > 0
                  ? `Internal Messages (${unreadMessagesCount} unread)`
                  : 'Internal Messages'
              }
              aria-label={
                unreadMessagesCount > 0
                  ? `Internal Messages, ${unreadMessagesCount} unread`
                  : 'Internal Messages'
              }
            >
              <MessageSquare className="w-4 h-4" />
              {unreadMessagesCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#1a73e8] text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none shadow-xs">
                  {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                </span>
              )}
            </button>

            <NotificationBellMenu onNavigate={navigateTo} />

            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('newspress_open_help_chat', { detail: { voiceMode: true } })
                )
              }
              className="min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#bdc1c6] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] transition-colors cursor-pointer shrink-0"
              title="Voice Chat"
              aria-label="Open Voice Chat"
            >
              <HelpAgentIcon className="w-[18px] h-[18px]" />
            </button>

            {/* Streamlined Account Menu */}
            <div className="relative shrink-0" ref={profileRef}>
              <button
                type="button"
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                className="min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-full hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] transition-colors cursor-pointer"
                aria-label="Account menu"
              >
                <img
                  src={user?.avatarUrl || getInitialsAvatarDataUrl(user?.displayName)}
                  alt={user?.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover border border-[#dadce0] dark:border-[#5f6368]"
                />
              </button>

              {isProfileMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] shadow-xl py-1.5 z-50 text-xs overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#e0e3e7] dark:border-[#3c4043]">
                    <div className="font-semibold text-sm text-[#202124] dark:text-[#f8f9fa] truncate">
                      {user?.displayName || 'Editor'}
                    </div>
                    <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] truncate mt-0.5">
                      {currentTenant.organizationName}
                    </div>
                  </div>

                  {isPlatformAdmin && (
                    <button
                      type="button"
                      onClick={() => navigateTo('/admin')}
                      className="w-full min-h-[40px] px-4 text-left text-[#1a73e8] dark:text-[#8ab4f8] hover:bg-[#e8f0fe] dark:hover:bg-[#1e293b] flex items-center gap-2.5 cursor-pointer font-semibold"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>Admin Control Center</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => navigateTo('/user/portal')}
                    className="w-full min-h-[40px] px-4 text-left text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] flex items-center gap-2.5 cursor-pointer font-medium"
                  >
                    <User className="w-4 h-4 text-[#1a73e8]" />
                    <span>Account &amp; Wallet</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      setIsTenantModalOpen(true);
                    }}
                    className="w-full min-h-[40px] px-4 text-left text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] flex items-center gap-2.5 cursor-pointer font-medium md:hidden"
                  >
                    <Building2 className="w-4 h-4 text-[#5f6368]" />
                    <span>Switch Organization</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTo('/help')}
                    className="w-full min-h-[40px] px-4 text-left text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] flex items-center gap-2.5 cursor-pointer font-medium"
                  >
                    <HelpCircle className="w-4 h-4 text-[#1a73e8]" />
                    <span>Help &amp; Support</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTo('/contact')}
                    className="w-full min-h-[40px] px-4 text-left text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] flex items-center gap-2.5 cursor-pointer font-medium"
                  >
                    <Mail className="w-4 h-4 text-[#1a73e8]" />
                    <span>Contact Us</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTo('/settings')}
                    className="w-full min-h-[40px] px-4 text-left text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] flex items-center gap-2.5 cursor-pointer font-medium"
                  >
                    <Settings className="w-4 h-4 text-[#5f6368]" />
                    <span>Settings</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTo('/')}
                    className="w-full min-h-[40px] px-4 text-left text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] flex items-center gap-2.5 cursor-pointer font-medium"
                  >
                    <Globe className="w-4 h-4 text-[#5f6368]" />
                    <span>Public Site</span>
                  </button>

                  <div className="my-1 border-t border-[#e0e3e7] dark:border-[#3c4043]" />

                  <button
                    type="button"
                    onClick={async () => {
                      setIsProfileMenuOpen(false);
                      await logout();
                      if (onNavigate) {
                        onNavigate('/login');
                      } else {
                        navigateToUtil('/login');
                      }
                    }}
                    className="w-full min-h-[40px] px-4 text-left text-[#d93025] dark:text-[#f28b82] hover:bg-[#fce8e6] dark:hover:bg-[#3c1816] flex items-center gap-2.5 cursor-pointer font-medium"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <TenantSwitcherModal
        isOpen={isTenantModalOpen}
        onClose={() => setIsTenantModalOpen(false)}
      />
    </>
  );
};
