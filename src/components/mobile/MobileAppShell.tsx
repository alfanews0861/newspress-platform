/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 13 — Mobile App Shell & Role-Aware Navigation
 * Native-like mobile container with status bar, connection & bandwidth toggles,
 * dynamic RBAC bottom tabs, floating quick actions, and deep-link routing.
 */

import React, { useState, useEffect } from 'react';
import {
  Home,
  Briefcase,
  FileEdit,
  Camera,
  FileCheck,
  Newspaper,
  ShoppingCart,
  Printer,
  Wallet,
  User,
  Bell,
  Wifi,
  WifiOff,
  Layers,
  Smartphone,
  Maximize2,
  Minimize2,
  RefreshCw,
  Flame,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { MobileTab, MobileNetworkState, MobileBandwidthMode, MobilePushNotification } from '../../types/mobile';
import { OfflineReportingStore } from '../../services/mobileOfflineStore';
import { MobilePushNotificationService } from '../../services/mobilePushNotificationService';
import { MobileDashboardScreen } from './MobileDashboardScreen';
import { ReporterAssignmentsScreen } from './ReporterAssignmentsScreen';
import { MobileNewsEditor } from './MobileNewsEditor';
import { MobileEditorialReview } from './MobileEditorialReview';
import { MobileEditionStatusScreen } from './MobileEditionStatusScreen';
import { MobileMarketplaceScreen } from './MobileMarketplaceScreen';
import { MobileFinanceScreen } from './MobileFinanceScreen';
import { MobileProfileScreen } from './MobileProfileScreen';
import { MobileSyncQueueDrawer } from './MobileSyncQueueDrawer';
import { FieldEvidenceCaptureModal } from './FieldEvidenceCaptureModal';
import { NewsAssignment } from '../../types/newsroom';

export const MobileAppShell: React.FC = () => {
  const { user, currentMembership } = useAuth();
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.tenantId || 'tenant-metro-chronicle';
  const userId = user?.uid || user?.userId || 'rep_sofia_chen';

  const [activeTab, setActiveTab] = useState<MobileTab>('home');
  const [isDeviceFrame, setIsDeviceFrame] = useState<boolean>(true);
  const [networkState, setNetworkState] = useState<MobileNetworkState>(OfflineReportingStore.getNetworkState());
  const [bandwidthMode, setBandwidthMode] = useState<MobileBandwidthMode>(OfflineReportingStore.getBandwidthMode());
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);
  const [isSyncDrawerOpen, setIsSyncDrawerOpen] = useState<boolean>(false);
  const [isEvidenceModalOpen, setIsEvidenceModalOpen] = useState<boolean>(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState<boolean>(false);
  const [notificationsList, setNotificationsList] = useState<MobilePushNotification[]>([]);

  // Draft state linking
  const [selectedAssignmentForDraft, setSelectedAssignmentForDraft] = useState<NewsAssignment | null>(null);

  // Sync state subscriptions
  useEffect(() => {
    const unsub = OfflineReportingStore.subscribe(() => {
      setNetworkState(OfflineReportingStore.getNetworkState());
      setBandwidthMode(OfflineReportingStore.getBandwidthMode());
    });
    return unsub;
  }, []);

  // Notifications refresh
  useEffect(() => {
    const notifs = MobilePushNotificationService.getNotificationsForUser(userId, tenantId);
    setNotificationsList(notifs);
    setUnreadNotifications(MobilePushNotificationService.getUnreadCount(userId, tenantId));
  }, [userId, tenantId, isNotificationsOpen]);

  const toggleNetwork = () => {
    const next = networkState === 'ONLINE' ? 'OFFLINE' : 'ONLINE';
    OfflineReportingStore.setNetworkState(next);
  };

  const isReporter =
    currentMembership?.reporterRole === 'staff_reporter' ||
    currentMembership?.reporterRole === 'freelance_reporter';
  const isEditor =
    currentMembership?.organizationRole === 'editor' ||
    currentMembership?.organizationRole === 'editor_in_chief';
  const isPublisher =
    currentMembership?.organizationRole === 'owner' ||
    currentMembership?.organizationRole === 'administrator';

  // Dynamic tabs based on RBAC
  const getTabs = () => {
    const baseTabs: { id: MobileTab; label: string; icon: React.ReactNode }[] = [
      { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    ];

    if (isReporter) {
      baseTabs.push(
        { id: 'assignments', label: 'Assignments', icon: <Briefcase className="w-5 h-5" /> },
        { id: 'drafts', label: 'Field Draft', icon: <FileEdit className="w-5 h-5" /> },
        { id: 'finance', label: 'Wallet', icon: <Wallet className="w-5 h-5" /> }
      );
    } else if (isEditor) {
      baseTabs.push(
        { id: 'review', label: 'Review Queue', icon: <FileCheck className="w-5 h-5" /> },
        { id: 'editions', label: 'Editions', icon: <Newspaper className="w-5 h-5" /> },
        { id: 'marketplace', label: 'Marketplace', icon: <ShoppingCart className="w-5 h-5" /> }
      );
    } else {
      baseTabs.push(
        { id: 'editions', label: 'Editions', icon: <Newspaper className="w-5 h-5" /> },
        { id: 'marketplace', label: 'Marketplace', icon: <ShoppingCart className="w-5 h-5" /> },
        { id: 'production', label: 'Production', icon: <Printer className="w-5 h-5" /> }
      );
    }

    baseTabs.push({ id: 'profile', label: 'Profile', icon: <User className="w-5 h-5" /> });
    return baseTabs;
  };

  const renderActiveScreen = () => {
    switch (activeTab) {
      case 'home':
        return (
          <MobileDashboardScreen
            onNavigateTab={setActiveTab}
            onOpenDraft={(draftId) => {
              setSelectedAssignmentForDraft(null);
              setActiveTab('drafts');
            }}
          />
        );
      case 'assignments':
        return (
          <ReporterAssignmentsScreen
            onSelectAssignmentForDraft={(asg) => {
              setSelectedAssignmentForDraft(asg);
              setActiveTab('drafts');
            }}
          />
        );
      case 'drafts':
        return (
          <MobileNewsEditor
            assignmentId={selectedAssignmentForDraft?.assignmentId}
            initialHeadline={selectedAssignmentForDraft ? `Reporting on ${selectedAssignmentForDraft.title}` : ''}
            initialBeat={selectedAssignmentForDraft?.beat || 'Metro'}
            initialLocation={selectedAssignmentForDraft?.location || 'Downtown'}
            onBack={() => setActiveTab('home')}
            onSubmitSuccess={() => setActiveTab(isReporter ? 'assignments' : 'home')}
          />
        );
      case 'review':
        return <MobileEditorialReview />;
      case 'editions':
      case 'production':
        return <MobileEditionStatusScreen />;
      case 'marketplace':
        return <MobileMarketplaceScreen />;
      case 'finance':
        return <MobileFinanceScreen />;
      case 'profile':
        return <MobileProfileScreen />;
      default:
        return <MobileDashboardScreen onNavigateTab={setActiveTab} />;
    }
  };

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[#f8fafd] dark:bg-slate-950 flex flex-col items-center justify-start p-2 sm:p-4">
      {/* Top Device Frame Toolbar */}
      <div className="w-full max-w-md flex items-center justify-between px-3 py-2 bg-white dark:bg-slate-900 border border-[#e0e3e7] dark:border-slate-800 rounded-xl mb-3 text-xs shadow-2xs">
        <div className="flex items-center space-x-2">
          <span className="font-bold text-[#1a73e8] dark:text-[#8ab4f8]">NewsPress Mobile Ops</span>
          <span className="text-[#9aa0a6]">•</span>
          <span className="text-[#5f6368] dark:text-slate-400">Field Edition</span>
        </div>

        <div className="flex items-center space-x-2">
          {/* Toggle Device Frame / Fullscreen */}
          <button
            type="button"
            onClick={() => setIsDeviceFrame(!isDeviceFrame)}
            className="flex items-center space-x-1 px-2.5 py-1 bg-[#f1f3f4] hover:bg-[#e8eaed] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#3c4043] dark:text-slate-300 rounded-lg text-[11px] font-medium transition cursor-pointer"
          >
            {isDeviceFrame ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
            <span>{isDeviceFrame ? 'Full Viewport' : 'Phone Frame'}</span>
          </button>
        </div>
      </div>

      {/* Main Container (Bezel or Full Viewport) */}
      <div
        className={`w-full transition-all flex flex-col overflow-hidden bg-[#f8fafd] dark:bg-slate-950 ${
          isDeviceFrame
            ? 'max-w-[420px] h-[840px] rounded-[36px] border-[8px] border-[#202124] dark:border-slate-800 shadow-2xl ring-1 ring-[#dadce0] dark:ring-slate-700 relative'
            : 'max-w-3xl min-h-[780px] rounded-2xl border border-[#e0e3e7] dark:border-slate-800 shadow-sm'
        }`}
      >
        {/* Device Status Bar */}
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-b border-[#e0e3e7] dark:border-slate-800/80 flex items-center justify-between text-[11px]">
          {/* Clock & Tenant */}
          <div className="flex items-center space-x-2">
            <span className="font-mono font-bold text-[#202124] dark:text-slate-200">
              {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}
            </span>
            <span className="text-[#dadce0] dark:text-slate-600">|</span>
            <span className="text-[#1a73e8] dark:text-[#8ab4f8] font-semibold truncate max-w-[110px]">
              {currentTenant?.organizationName || currentTenant?.name || 'Metro Chronicle'}
            </span>
          </div>

          {/* Connection Pill & Actions */}
          <div className="flex items-center space-x-1.5">
            {/* Network Toggle */}
            <button
              type="button"
              onClick={toggleNetwork}
              title="Click to toggle simulated offline field mode"
              className={`flex items-center space-x-1 px-2 py-0.5 rounded-full font-bold text-[10px] transition cursor-pointer ${
                networkState === 'ONLINE'
                  ? 'bg-[#e6f4ea] text-[#137333] border border-[#ceead6] dark:bg-emerald-500/20 dark:text-emerald-400 dark:border-emerald-500/40'
                  : networkState === 'SYNCING'
                  ? 'bg-[#fef7e0] text-[#b06000] border border-[#feefc3] dark:bg-amber-500/20 dark:text-amber-400 dark:border-amber-500/40 animate-pulse'
                  : 'bg-[#fce8e6] text-[#c5221f] border border-[#fad2cf] dark:bg-rose-500/20 dark:text-rose-400 dark:border-rose-500/40'
              }`}
            >
              {networkState === 'ONLINE' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              <span>{networkState}</span>
            </button>

            {/* Sync Queue Trigger */}
            <button
              type="button"
              onClick={() => setIsSyncDrawerOpen(true)}
              className="p-1.5 rounded-lg bg-[#f1f3f4] hover:bg-[#e8eaed] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#3c4043] dark:text-slate-300 relative cursor-pointer"
              title="Open Offline Sync Queue"
            >
              <Layers className="w-3.5 h-3.5" />
            </button>

            {/* Notifications Bell */}
            <button
              type="button"
              onClick={() => setIsNotificationsOpen(true)}
              className="p-1.5 rounded-lg bg-[#f1f3f4] hover:bg-[#e8eaed] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#3c4043] dark:text-slate-300 relative cursor-pointer"
              title="Push Notifications"
            >
              <Bell className="w-3.5 h-3.5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-[#d93025] text-white rounded-full text-[9px] font-bold flex items-center justify-center">
                  {unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Screen Viewport */}
        <div className="flex-1 overflow-y-auto relative bg-[#f8fafd] dark:bg-slate-950">
          {renderActiveScreen()}
        </div>

        {/* Bottom Tab Bar */}
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-[#e0e3e7] dark:border-slate-800 px-2 py-1.5 flex items-center justify-around z-20">
          {getTabs().map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition cursor-pointer ${
                  isActive
                    ? 'text-[#1a73e8] dark:text-[#8ab4f8] bg-[#e8f0fe] dark:bg-blue-950/40 font-bold'
                    : 'text-[#5f6368] dark:text-slate-400 hover:text-[#202124] dark:hover:text-slate-200'
                }`}
              >
                {tab.icon}
                <span className="text-[10px] mt-0.5">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sync Queue Drawer */}
      <MobileSyncQueueDrawer
        isOpen={isSyncDrawerOpen}
        onClose={() => setIsSyncDrawerOpen(false)}
      />

      {/* Field Evidence Quick Capture Modal */}
      <FieldEvidenceCaptureModal
        isOpen={isEvidenceModalOpen}
        onClose={() => setIsEvidenceModalOpen(false)}
        tenantId={tenantId}
        reporterId={userId}
        onEvidenceAdded={() => {}}
      />

      {/* Push Notifications Tray Modal */}
      {isNotificationsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/45 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-[#e0e3e7] dark:border-slate-800 rounded-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#e0e3e7] dark:border-slate-800 bg-[#f8fafd] dark:bg-slate-950/60">
              <div className="flex items-center space-x-2">
                <Bell className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
                <h3 className="text-sm font-bold text-[#202124] dark:text-slate-100">Push Notifications</h3>
              </div>
              <button
                onClick={() => setIsNotificationsOpen(false)}
                className="text-xs font-medium text-[#5f6368] hover:text-[#202124] dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-2">
              {notificationsList.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#5f6368] dark:text-slate-400">
                  No new push notifications.
                </div>
              ) : (
                notificationsList.map((n) => (
                  <div
                    key={n.notificationId}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      n.read
                        ? 'bg-[#f8fafd] border-[#e0e3e7] text-[#5f6368] dark:bg-slate-950 dark:border-slate-800/80 dark:text-slate-400'
                        : 'bg-[#e8f0fe]/50 border-[#d2e3fc] text-[#202124] dark:bg-slate-900 dark:border-blue-500/40 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#202124] dark:text-slate-100">{n.title}</span>
                      <span className="text-[10px] text-[#5f6368] dark:text-slate-400">{new Date(n.receivedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed">{n.body}</p>
                    <div className="flex justify-between items-center pt-1 text-[10px] text-[#1a73e8] dark:text-[#8ab4f8] font-mono">
                      <span>{n.category}</span>
                      <span className="text-[#5f6368] dark:text-slate-400">{n.deepLink}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 bg-[#f8fafd] dark:bg-slate-950 border-t border-[#e0e3e7] dark:border-slate-800 flex justify-between">
              <button
                type="button"
                onClick={() => {
                  MobilePushNotificationService.markAllAsRead(userId, tenantId);
                  setUnreadNotifications(0);
                  setNotificationsList(MobilePushNotificationService.getNotificationsForUser(userId, tenantId));
                }}
                className="text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8] hover:underline cursor-pointer"
              >
                Mark all as read
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
