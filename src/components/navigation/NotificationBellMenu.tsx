/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Workspace Header Notification Bell & Read/Unread Popover Drawer
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  MessageSquare,
  Newspaper,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { NotificationCenterService } from '../../services/notificationCenterService';
import { NotificationCategory, UnifiedNotification } from '../../types/communication';

export interface NotificationBellMenuProps {
  onNavigate: (path: string) => void;
}

type FilterTab = 'all' | 'unread' | 'editorial' | 'edition';

function formatRelativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 60_000) return 'Just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function getCategoryLabel(cat: NotificationCategory): string {
  switch (cat) {
    case 'edition':
      return 'Print Edition';
    case 'message':
      return 'Internal Message';
    case 'feedback':
      return 'Roadmap';
    default:
      return 'Editorial';
  }
}

function getCategoryIcon(cat: NotificationCategory) {
  switch (cat) {
    case 'edition':
      return <BookOpen className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />;
    case 'message':
      return <MessageSquare className="w-4 h-4 text-[#137333] dark:text-[#81c995]" />;
    case 'feedback':
      return <Sparkles className="w-4 h-4 text-[#b06000] dark:text-[#fdd663]" />;
    default:
      return <Newspaper className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />;
  }
}

export const NotificationBellMenu: React.FC<NotificationBellMenuProps> = ({ onNavigate }) => {
  const { user, firebaseUser } = useAuth();
  const { currentTenant } = useTenant();

  const [isOpen, setIsOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [allItems, setAllItems] = useState<UnifiedNotification[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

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
    if (activeUserId === 'guest') {
      setAllItems([]);
      return;
    }
    const unsubStore = NotificationCenterService.subscribe(() => {
      setAllItems(NotificationCenterService.getForUser(activeUserId, activeTenantId));
    });
    const unsubFs = NotificationCenterService.attachRealtimeListener(
      firebaseUser?.uid,
      activeTenantId
    );

    return () => {
      unsubStore();
      unsubFs();
    };
  }, [activeTenantId, activeUserId, firebaseUser?.uid]);

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEscape);
    };
  }, [isOpen]);

  const unreadCount = useMemo(() => allItems.filter((n) => !n.read).length, [allItems]);

  const visibleItems = useMemo(() => {
    return allItems
      .filter((item) => {
        if (filterTab === 'unread') return !item.read;
        if (filterTab === 'editorial') return item.category === 'editorial';
        if (filterTab === 'edition') return item.category === 'edition';
        return true;
      })
      .slice(0, 12);
  }, [allItems, filterTab]);

  const handleOpenItem = async (item: UnifiedNotification) => {
    if (!item.read) {
      await NotificationCenterService.markAsRead(item.notificationId);
    }
    setIsOpen(false);
    if (item.actionUrl) {
      onNavigate(item.actionUrl);
    }
  };

  return (
    <div className="relative shrink-0" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#bdc1c6] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] transition-colors cursor-pointer"
        title={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-expanded={isOpen}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#d93025] text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] shadow-xl z-50 overflow-hidden"
          role="dialog"
          aria-label="Notifications"
        >
          {/* Drawer Header */}
          <div className="px-4 py-3 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                Notifications
              </h3>
              <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                {unreadCount} unread
              </span>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => NotificationCenterService.markAllAsRead(activeUserId, activeTenantId)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8] hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Segmented Filter Controls */}
          <div className="px-3 py-2 border-b border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e]">
            <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#eef1f5] dark:bg-[#2e3135]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'unread', label: 'Unread' },
                  { id: 'editorial', label: 'Editorial' },
                  { id: 'edition', label: 'Editions' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`py-1 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    filterTab === tab.id
                      ? 'bg-white dark:bg-[#242629] text-[#202124] dark:text-[#f8f9fa] shadow-xs'
                      : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Notification Items */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
            {visibleItems.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-1.5">
                <p className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  You are all caught up
                </p>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                  {filterTab === 'unread'
                    ? 'No unread alerts remain in your queue.'
                    : 'Editorial and print edition updates will appear here in real time.'}
                </p>
              </div>
            ) : (
              visibleItems.map((item) => (
                <div
                  key={item.notificationId}
                  className={`px-4 py-3 flex items-start gap-3 transition-colors ${
                    item.read
                      ? 'bg-white dark:bg-[#242629] hover:bg-[#f8fafd] dark:hover:bg-[#2e3135]'
                      : 'bg-[#eef4ff]/60 dark:bg-[#173054]/40 hover:bg-[#e8f0fe]/80 dark:hover:bg-[#173054]/60'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[#f1f3f4] dark:bg-[#2e3135] flex items-center justify-center shrink-0 mt-0.5">
                    {getCategoryIcon(item.category)}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenItem(item)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                      <span>{getCategoryLabel(item.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(item.createdAt)}</span>
                      {!item.read && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
                            Unread
                          </span>
                        </>
                      )}
                    </div>
                    <p
                      className={`text-xs mt-0.5 line-clamp-1 ${
                        item.read
                          ? 'font-medium text-[#3c4043] dark:text-[#dadce0]'
                          : 'font-bold text-[#202124] dark:text-[#f8f9fa]'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 line-clamp-2">
                      {item.message}
                    </p>
                  </button>

                  {!item.read && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void NotificationCenterService.markAsRead(item.notificationId);
                      }}
                      title="Mark as read"
                      aria-label="Mark as read"
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#9aa0a6] hover:bg-white dark:hover:bg-[#3c4043] hover:text-[#1a73e8] shrink-0 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Drawer Footer */}
          <div className="px-4 py-2.5 border-t border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e] flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onNavigate('/messages');
              }}
              className="font-semibold text-[#3c4043] dark:text-[#dadce0] hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] cursor-pointer whitespace-nowrap"
            >
              Open Messages
            </button>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onNavigate('/notifications');
              }}
              className="inline-flex items-center gap-1 font-semibold text-[#1a73e8] dark:text-[#8ab4f8] hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>View all notifications</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
