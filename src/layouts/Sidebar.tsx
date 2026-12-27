/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import {
  LayoutDashboard,
  Newspaper,
  FileText,
  Users,
  BookOpen,
  Printer,
  ShoppingBag,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Sliders,
  Youtube,
  User,
  Rss,
  HelpCircle,
  Mail,
  Bell,
  MessageSquare,
  Lock,
  ShieldCheck,
  CreditCard,
  LifeBuoy,
  Globe,
  Wallet,
  BadgeCheck,
  Share2,
  Video,
} from 'lucide-react';
import { NAVIGATION_SECTIONS } from '../config/navigation';
import { usePermission } from '../hooks/usePermission';
import { useAuth } from '../hooks/useAuth';
import { isRouteUnlockedWithoutPayment } from '../config/entitlementRoutes';
import { BrandLogo } from '../components/common/BrandLogo';

const ICON_MAP: Record<string, React.ReactNode> = {
  dashboard: <LayoutDashboard className="w-4 h-4" />,
  news: <Newspaper className="w-4 h-4" />,
  youtube_studio: <Youtube className="w-4 h-4" />,
  editions: <BookOpen className="w-4 h-4" />,
  print_edition: <Printer className="w-4 h-4" />,
  epaper_portal: <Globe className="w-4 h-4" />,
  paper_settings: <Sliders className="w-4 h-4" />,
  marketplace_home: <ShoppingBag className="w-4 h-4" />,
  reporters: <Users className="w-4 h-4" />,
  user_portal: <User className="w-4 h-4" />,
  user_plan: <CreditCard className="w-4 h-4" />,
  user_credits: <Wallet className="w-4 h-4" />,
  user_paper: <BookOpen className="w-4 h-4" />,
  user_reporter: <BadgeCheck className="w-4 h-4" />,
  user_broadcast_logs: <Video className="w-4 h-4" />,
  admin_console: <ShieldCheck className="w-4 h-4" />,
  admin_billing: <CreditCard className="w-4 h-4" />,
  admin_platform: <Sliders className="w-4 h-4" />,
  admin_support: <LifeBuoy className="w-4 h-4" />,
  wire_feeds: <Rss className="w-4 h-4" />,
  settings: <Settings className="w-4 h-4" />,
  affiliate: <Share2 className="w-4 h-4" />,
  help_center: <HelpCircle className="w-4 h-4" />,
  contact_us: <Mail className="w-4 h-4" />,
  messages: <MessageSquare className="w-4 h-4" />,
  notifications: <Bell className="w-4 h-4" />,
};

export interface SidebarProps {
  currentPath: string;
  onNavigate: (href: string) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentPath,
  onNavigate,
  isOpenMobile,
  onCloseMobile,
  isCollapsed = false,
  onToggleCollapse,
}) => {
  const { can } = usePermission();
  const { isPlatformAdmin, isSupportStaff, hasPaidAccess } = useAuth();

  const visibleSections = useMemo(() => {
    return NAVIGATION_SECTIONS.map((section) => ({
      ...section,
      visibleItems: section.items.filter((item) => {
        if (item.id === 'admin_support') {
          return isPlatformAdmin || isSupportStaff;
        }
        if (item.requiredPermission === 'platform.admin') {
          return isPlatformAdmin;
        }
        return !item.requiredPermission || can(item.requiredPermission);
      }),
    })).filter((s) => s.visibleItems.length > 0);
  }, [can, isPlatformAdmin, isSupportStaff]);

  return (
    <>
      {isOpenMobile && (
        <div
          className="fixed inset-0 bg-[#202124]/50 z-50 lg:hidden backdrop-blur-xs transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed top-0 lg:top-[67px] bottom-0 left-0 z-50 bg-white dark:bg-[#1a1c1e] border-r border-[#e0e3e7] dark:border-[#3c4043] flex flex-col transition-transform duration-200 shadow-2xl lg:shadow-none ${
          isCollapsed ? 'lg:w-20 w-72' : 'w-72 lg:w-60'
        } ${isOpenMobile ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Top bar inside sidebar */}
        <div className="h-16 px-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between shrink-0 lg:h-12">
          <span className="lg:hidden">
            <BrandLogo size="sm" />
          </span>
          <span className={`hidden lg:inline text-xs font-bold text-[#1f1f1f] ${isCollapsed ? 'lg:hidden' : ''}`}>
            Navigation
          </span>

          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hidden lg:flex w-8 h-8 items-center justify-center rounded-lg text-[#1f1f1f] hover:text-black hover:bg-[#f1f3f4] transition-colors cursor-pointer ml-auto"
              title={isCollapsed ? 'Expand menu' : 'Collapse menu'}
              aria-label={isCollapsed ? 'Expand menu' : 'Collapse menu'}
            >
              {isCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full text-[#1f1f1f] hover:text-black hover:bg-[#f1f3f4] transition-colors cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {visibleSections.map((section) => (
            <div key={section.id} className="space-y-1">
              {!isCollapsed && (
                <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#262626]">
                  {section.title}
                </div>
              )}

              <div className="space-y-0.5">
                {section.visibleItems.map((item) => {
                  const currentBase = currentPath.split('?')[0].replace(/\/+$/, '') || '/';
                  const currentTab = new URLSearchParams(
                    currentPath.includes('?') ? currentPath.split('?')[1] : ''
                  ).get('tab');
                  const itemTab = item.href.includes('?')
                    ? new URLSearchParams(item.href.split('?')[1]).get('tab')
                    : null;

                  const isActive =
                    item.href === '/dashboard'
                      ? currentBase === '/dashboard' || currentBase === '/overview'
                      : item.href === '/marketplace'
                      ? currentBase === '/marketplace' ||
                        (currentBase.startsWith('/marketplace/') && !currentBase.startsWith('/marketplace/my-listings'))
                      : item.href === '/newspaper/print-edition'
                      ? currentBase.startsWith('/newspaper/print-edition') ||
                        currentBase.startsWith('/newspaper/page-designer')
                      : item.href === '/settings'
                      ? currentBase.startsWith('/settings') || currentBase.startsWith('/newspaper/brands')
                      : item.href === '/user/portal'
                      ? (currentBase === '/user/portal' || currentBase === '/user' || currentBase === '/user/account' || currentBase === '/profile') &&
                        (!currentTab || currentTab === 'profile')
                      : item.href.startsWith('/user/portal?tab=')
                      ? (currentBase === '/user/portal' && currentTab === itemTab) ||
                        (itemTab === 'plan' && (currentBase === '/user/plan' || currentBase === '/finance/billing')) ||
                        (itemTab === 'credits' && (currentBase === '/user/credits' || currentBase === '/user/wallet')) ||
                        (itemTab === 'paper' && (currentBase === '/user/paper' || currentBase === '/user/epaper')) ||
                        (itemTab === 'reporter' && currentBase === '/user/reporter') ||
                        (itemTab === 'youtube' && currentBase === '/user/youtube')
                      : item.href === '/admin'
                      ? currentBase === '/admin' || currentBase === '/admin/accounts' || currentBase === '/admin/console'
                      : currentBase === item.href || currentBase.startsWith(`${item.href}/`);

                  const icon = ICON_MAP[item.id] || <FileText className="w-4 h-4" />;
                  const isLockedForUser =
                    !isPlatformAdmin &&
                    !(item.id === 'admin_support' && isSupportStaff) &&
                    !hasPaidAccess &&
                    !isRouteUnlockedWithoutPayment(item.href);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onNavigate(item.href);
                        onCloseMobile();
                      }}
                      title={isLockedForUser ? `${item.label} (Plan Required)` : item.label}
                      className={`w-full min-h-[44px] lg:min-h-[38px] flex items-center ${
                        isCollapsed ? 'lg:justify-center lg:px-0 px-3' : 'px-3'
                      } gap-3 rounded-xl text-sm lg:text-[13.5px] font-semibold transition-colors cursor-pointer select-none whitespace-nowrap ${
                        isActive
                          ? 'bg-[#e8f0fe] text-[#1a73e8] font-bold'
                          : isLockedForUser
                          ? 'text-slate-500 hover:bg-[#f1f3f4]'
                          : 'text-black hover:bg-[#f1f3f4]'
                      }`}
                    >
                      <span className="shrink-0">{icon}</span>
                      <span className={`truncate text-left flex-1 ${isCollapsed ? 'lg:hidden' : ''}`}>
                        {item.label}
                      </span>
                      {isLockedForUser && !isCollapsed && (
                        <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
};
