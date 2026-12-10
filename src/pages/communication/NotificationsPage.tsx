/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Full Notifications & Alert Preferences Page (/notifications)
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  MessageSquare,
  Newspaper,
  Search,
  Sparkles,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { NotificationCenterService } from '../../services/notificationCenterService';
import {
  NotificationCategory,
  NotificationPreferences,
  UnifiedNotification,
} from '../../types/communication';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

export interface NotificationsPageProps {
  onNavigate?: (path: string) => void;
}

type CategoryFilter = 'all' | NotificationCategory;

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recent';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getCategoryLabel(cat: NotificationCategory): string {
  switch (cat) {
    case 'edition':
      return 'Print Edition';
    case 'message':
      return 'Internal Message';
    case 'feedback':
      return 'Roadmap Update';
    default:
      return 'Editorial Desk';
  }
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({ onNavigate }) => {
  const { user, firebaseUser } = useAuth();
  const { currentTenant } = useTenant();

  const activeUserId = firebaseUser?.uid || user?.uid || 'guest';
  const activeTenantId =
    currentTenant?.tenantId &&
    currentTenant.tenantId !== 'tenant-primary' &&
    currentTenant.tenantId !== 'tenant_default'
      ? currentTenant.tenantId
      : activeUserId !== 'guest'
      ? `tenant_${activeUserId}`
      : 'default';

  const [items, setItems] = useState<UnifiedNotification[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [prefs, setPrefs] = useState<NotificationPreferences>(() =>
    NotificationCenterService.getPreferences(activeUserId)
  );
  const [prefsSavedNotice, setPrefsSavedNotice] = useState(false);

  useEffect(() => {
    if (activeUserId === 'guest') {
      setItems([]);
      return;
    }
    setPrefs(NotificationCenterService.getPreferences(activeUserId));
    const unsub = NotificationCenterService.subscribe(() => {
      setItems(NotificationCenterService.getForUser(activeUserId, activeTenantId));
    });
    const unsubFs = NotificationCenterService.attachRealtimeListener(
      firebaseUser?.uid,
      activeTenantId
    );
    return () => {
      unsub();
      unsubFs();
    };
  }, [activeTenantId, activeUserId, firebaseUser?.uid]);

  const navigate = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.dispatchEvent(new CustomEvent('navigate', { detail: path }));
    }
  };

  const unreadCount = useMemo(() => items.filter((n) => !n.read).length, [items]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
      if (unreadOnly && item.read) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.message.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, unreadOnly, categoryFilter, searchTerm]);

  const handleTogglePref = (key: keyof NotificationPreferences) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    NotificationCenterService.savePreferences(activeUserId, next);
    setPrefsSavedNotice(true);
    setTimeout(() => setPrefsSavedNotice(false), 2000);
  };

  const renderIcon = (cat: NotificationCategory) => {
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
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043]">
        <div>
          <h1 className="text-2xl font-bold text-[#202124] dark:text-[#f8f9fa]">
            Notifications &amp; Editorial Alerts
          </h1>
          <p className="text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-1">
            Real-time story workflow alerts, print edition status updates, and direct message notices for{' '}
            <span className="font-semibold text-[#202124] dark:text-[#e8eaed]">
              {currentTenant.organizationName}
            </span>
            .
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            variant="secondary"
            onClick={() => navigate('/messages')}
            className="whitespace-nowrap"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Open Messages</span>
          </Button>
          {unreadCount > 0 && (
            <Button
              onClick={() => NotificationCenterService.markAllAsRead(activeUserId, activeTenantId)}
              className="whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark all read ({unreadCount})</span>
            </Button>
          )}
        </div>
      </div>

      {/* Main Grid: Feed (Left 2 cols) + Preferences (Right 1 col) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl overflow-hidden">
          {/* Toolbar: Search + Category Filter + Unread Toggle */}
          <div className="p-4 border-b border-[#e0e3e7] dark:border-[#3c4043] space-y-3 bg-[#f8fafd] dark:bg-[#1a1c1e]">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search notifications by headline, edition, or desk..."
                  className="pl-9"
                />
              </div>
              <button
                type="button"
                onClick={() => setUnreadOnly((prev) => !prev)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  unreadOnly
                    ? 'bg-[#e8f0fe] dark:bg-[#173054] text-[#1a73e8] dark:text-[#8ab4f8] border-[#1a73e8]/40'
                    : 'bg-white dark:bg-[#242629] text-[#3c4043] dark:text-[#dadce0] border-[#dadce0] dark:border-[#3c4043]'
                }`}
              >
                Unread Only ({unreadCount})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#eef1f5] dark:bg-[#2e3135]">
              {(
                [
                  { id: 'all', label: 'All Alerts' },
                  { id: 'editorial', label: 'Editorial' },
                  { id: 'edition', label: 'Print Editions' },
                  { id: 'message', label: 'Messages' },
                  { id: 'feedback', label: 'Roadmap' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    categoryFilter === tab.id
                      ? 'bg-white dark:bg-[#242629] text-[#202124] dark:text-[#f8f9fa] shadow-xs'
                      : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Notification Rows */}
          <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
            {filteredItems.length === 0 ? (
              <div className="px-6 py-14 text-center space-y-2">
                <div className="w-11 h-11 rounded-2xl bg-[#f1f3f4] dark:bg-[#2e3135] text-[#5f6368] dark:text-[#9aa0a6] flex items-center justify-center mx-auto">
                  <Bell className="w-5 h-5" />
                </div>
                <h2 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
                  No matching notifications
                </h2>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] max-w-sm mx-auto">
                  {unreadOnly
                    ? 'You have read all alerts in this category. Turn off Unread Only to review past activity.'
                    : 'Editorial assignments, story approvals, and print edition readiness alerts appear here.'}
                </p>
              </div>
            ) : (
              filteredItems.map((item) => (
                <div
                  key={item.notificationId}
                  className={`p-4 flex items-start gap-3.5 transition-colors ${
                    item.read
                      ? 'bg-white dark:bg-[#242629] hover:bg-[#f8fafd] dark:hover:bg-[#2e3135]'
                      : 'bg-[#eef4ff]/55 dark:bg-[#173054]/35 hover:bg-[#e8f0fe]/75 dark:hover:bg-[#173054]/55'
                  }`}
                >
                  <div className="w-9 h-9 rounded-xl bg-[#f1f3f4] dark:bg-[#2e3135] flex items-center justify-center shrink-0 mt-0.5">
                    {renderIcon(item.category)}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                      <span>{getCategoryLabel(item.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateTime(item.createdAt)}</span>
                      {!item.read && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
                            Unread
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        if (!item.read) {
                          await NotificationCenterService.markAsRead(item.notificationId);
                        }
                        if (item.actionUrl) navigate(item.actionUrl);
                      }}
                      className="text-left block w-full mt-1 cursor-pointer group"
                    >
                      <h3
                        className={`text-sm group-hover:text-[#1a73e8] dark:group-hover:text-[#8ab4f8] transition-colors ${
                          item.read
                            ? 'font-semibold text-[#202124] dark:text-[#e8eaed]'
                            : 'font-bold text-[#202124] dark:text-[#f8f9fa]'
                        }`}
                      >
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 leading-relaxed">
                        {item.message}
                      </p>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => NotificationCenterService.markAsRead(item.notificationId)}
                        className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#1a73e8] dark:text-[#8ab4f8] hover:bg-[#e8f0fe] dark:hover:bg-[#173054] cursor-pointer"
                        title="Mark as read"
                        aria-label="Mark as read"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => NotificationCenterService.removeNotification(item.notificationId)}
                      className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#5f6368] dark:text-[#9aa0a6] hover:text-[#d93025] hover:bg-[#fce8e6] dark:hover:bg-[#3c1816] cursor-pointer"
                      title="Dismiss notification"
                      aria-label="Dismiss notification"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Rail: Alert Preferences */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
              <h2 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                Alert Preferences
              </h2>
            </div>
            {prefsSavedNotice && (
              <span className="text-xs font-semibold text-[#137333] dark:text-[#81c995]">
                Saved
              </span>
            )}
          </div>

          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            Choose which newsroom and production alerts appear in your real-time inbox.
          </p>

          <div className="space-y-3 pt-1">
            {(
              [
                {
                  key: 'editorialAlerts',
                  title: 'Editorial & Story Workflow',
                  desc: 'Story submissions, revision requests, and desk approvals.',
                },
                {
                  key: 'editionAlerts',
                  title: 'Print Edition & Press Status',
                  desc: 'Edition locks, PDF preflight checks, and press-ready dispatches.',
                },
                {
                  key: 'messageAlerts',
                  title: 'Direct Messages',
                  desc: 'New 1-to-1 messages from editors and reporters.',
                },
                {
                  key: 'feedbackAlerts',
                  title: 'Roadmap Status Updates',
                  desc: 'Updates on your submitted product suggestions and feature requests.',
                },
              ] as const
            ).map((opt) => (
              <label
                key={opt.key}
                className="flex items-start justify-between gap-3 p-3 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] cursor-pointer"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[#202124] dark:text-[#f8f9fa]">
                    {opt.title}
                  </div>
                  <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                    {opt.desc}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs[opt.key]}
                  onChange={() => handleTogglePref(opt.key)}
                  className="mt-0.5 h-4 w-4 rounded border-[#dadce0] text-[#1a73e8] cursor-pointer shrink-0"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
