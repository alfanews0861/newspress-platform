/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useState } from 'react';
import { LandingPage } from '../pages/public/LandingPage';
import { LegalCenterPage, LegalTabKey } from '../pages/public/LegalCenterPage';
import { AccountDeletionPage } from '../pages/public/AccountDeletionPage';
import { ContactPage } from '../pages/public/ContactPage';
import { useAuth } from '../hooks/useAuth';
import { LoadingState } from '../components/ui/LoadingState';
import { getCurrentPath, navigateTo } from '../utils/navigation';
import { updateSEO } from '../utils/seo';
import { trackPageView } from '../services/firebase';
import { AffiliateService } from '../services/affiliateService';
import { isRouteUnlockedWithoutPayment } from '../config/entitlementRoutes';
import { SubscriptionGate } from '../components/billing/SubscriptionGate';
import { resolveEpaperHostContext } from '../types/epaperPortal';

// Retry wrapper for lazy-loaded chunks so transient network errors or stale deployment manifests recover cleanly
function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstErr) {
      // Retry once after short delay for transient network blips
      await new Promise((r) => setTimeout(r, 250));
      try {
        return await factory();
      } catch (secondErr) {
        if (typeof window !== 'undefined') {
          try {
            const key = 'youpress_chunk_retry_ts';
            const last = Number(window.sessionStorage.getItem(key) || '0');
            if (!Number.isFinite(last) || Date.now() - last > 30_000) {
              window.sessionStorage.setItem(key, String(Date.now()));
              window.location.reload();
              return new Promise<{ default: T }>(() => {});
            }
          } catch {
            // Fall through to error boundary if sessionStorage unavailable
          }
        }
        throw secondErr instanceof Error ? secondErr : firstErr;
      }
    }
  });
}

// Lazy-load workspace, auth, and heavy studio/print pages so public landing & policy pages load instantaneously
const DashboardLayout = lazyWithRetry(() =>
  import('../layouts/DashboardLayout').then((m) => ({ default: m.DashboardLayout }))
);
const DashboardPage = lazyWithRetry(() =>
  import('../pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const NewsPage = lazyWithRetry(() =>
  import('../pages/newsroom/NewsPage').then((m) => ({ default: m.NewsPage }))
);
const SubmissionsPage = lazyWithRetry(() =>
  import('../pages/newsroom/SubmissionsPage').then((m) => ({ default: m.SubmissionsPage }))
);
const ReportersPage = lazyWithRetry(() =>
  import('../pages/newsroom/ReportersPage').then((m) => ({ default: m.ReportersPage }))
);
const EditorialQueuePage = lazyWithRetry(() =>
  import('../pages/newsroom/EditorialQueuePage').then((m) => ({ default: m.EditorialQueuePage }))
);
const YouTubeNewsStudioPage = lazyWithRetry(() =>
  import('../pages/newsroom/YouTubeNewsStudioPage').then((m) => ({ default: m.YouTubeNewsStudioPage }))
);
const QuickStoryComposerPage = lazyWithRetry(() =>
  import('../pages/newsroom/QuickStoryComposerPage').then((m) => ({ default: m.QuickStoryComposerPage }))
);
const EditionsPage = lazyWithRetry(() =>
  import('../pages/newspaper/EditionsPage').then((m) => ({ default: m.EditionsPage }))
);
const EditionCalendarPage = lazyWithRetry(() =>
  import('../pages/newspaper/EditionCalendarPage').then((m) => ({ default: m.EditionCalendarPage }))
);
const EditionPlanningPage = lazyWithRetry(() =>
  import('../pages/newspaper/EditionPlanningPage').then((m) => ({ default: m.EditionPlanningPage }))
);
const FrontPagePlannerPage = lazyWithRetry(() =>
  import('../pages/newspaper/FrontPagePlannerPage').then((m) => ({ default: m.FrontPagePlannerPage }))
);
const EditionReadinessPage = lazyWithRetry(() =>
  import('../pages/newspaper/EditionReadinessPage').then((m) => ({ default: m.EditionReadinessPage }))
);
const EditionReviewPage = lazyWithRetry(() =>
  import('../pages/newspaper/EditionReviewPage').then((m) => ({ default: m.EditionReviewPage }))
);
const PrintEditionPage = lazyWithRetry(() =>
  import('../pages/newspaper/PrintEditionPage').then((m) => ({ default: m.PrintEditionPage }))
);
const TemplatesPage = lazyWithRetry(() =>
  import('../pages/newspaper/TemplatesPage').then((m) => ({ default: m.TemplatesPage }))
);
const MarketplaceHomePage = lazyWithRetry(() =>
  import('../pages/marketplace/MarketplaceHomePage').then((m) => ({ default: m.MarketplaceHomePage }))
);
const MarketplaceSearchPage = lazyWithRetry(() =>
  import('../pages/marketplace/MarketplaceSearchPage').then((m) => ({ default: m.MarketplaceSearchPage }))
);
const MarketplaceStoryDetailPage = lazyWithRetry(() =>
  import('../pages/marketplace/MarketplaceStoryDetailPage').then((m) => ({ default: m.MarketplaceStoryDetailPage }))
);
const PurchaseConfirmationPage = lazyWithRetry(() =>
  import('../pages/marketplace/PurchaseConfirmationPage').then((m) => ({ default: m.PurchaseConfirmationPage }))
);
const LicensedContentWorkspacePage = lazyWithRetry(() =>
  import('../pages/marketplace/LicensedContentWorkspacePage').then((m) => ({ default: m.LicensedContentWorkspacePage }))
);
const MarketplacePurchaseHistoryPage = lazyWithRetry(() =>
  import('../pages/marketplace/MarketplacePurchaseHistoryPage').then((m) => ({ default: m.MarketplacePurchaseHistoryPage }))
);
const LicenseDetailPage = lazyWithRetry(() =>
  import('../pages/marketplace/LicenseDetailPage').then((m) => ({ default: m.LicenseDetailPage }))
);
const MarketplaceAdminPage = lazyWithRetry(() =>
  import('../pages/marketplace/MarketplaceAdminPage').then((m) => ({ default: m.MarketplaceAdminPage }))
);
const MarketplaceAnalyticsDashboard = lazyWithRetry(() =>
  import('../pages/marketplace/MarketplaceAnalyticsDashboard').then((m) => ({ default: m.MarketplaceAnalyticsDashboard }))
);
const MyListingsPage = lazyWithRetry(() =>
  import('../pages/marketplace/MyListingsPage').then((m) => ({ default: m.MyListingsPage }))
);
const FinalizedEditionsPage = lazyWithRetry(() =>
  import('../pages/production/FinalizedEditionsPage').then((m) => ({ default: m.FinalizedEditionsPage }))
);
const ProductionQueuePage = lazyWithRetry(() =>
  import('../pages/production/ProductionQueuePage').then((m) => ({ default: m.ProductionQueuePage }))
);
const DownloadsPage = lazyWithRetry(() =>
  import('../pages/production/DownloadsPage').then((m) => ({ default: m.DownloadsPage }))
);
const ProductionOperationsDashboard = lazyWithRetry(() =>
  import('../pages/production/ProductionOperationsDashboard').then((m) => ({ default: m.ProductionOperationsDashboard }))
);
const EditionProductionDetailPage = lazyWithRetry(() =>
  import('../pages/production/EditionProductionDetailPage').then((m) => ({ default: m.EditionProductionDetailPage }))
);
const VendorManagementPage = lazyWithRetry(() =>
  import('../pages/production/VendorManagementPage').then((m) => ({ default: m.VendorManagementPage }))
);
const RegionManagementPage = lazyWithRetry(() =>
  import('../pages/production/RegionManagementPage').then((m) => ({ default: m.RegionManagementPage }))
);
const WalletPage = lazyWithRetry(() =>
  import('../pages/finance/WalletPage').then((m) => ({ default: m.WalletPage }))
);
const TransactionsPage = lazyWithRetry(() =>
  import('../pages/finance/TransactionsPage').then((m) => ({ default: m.TransactionsPage }))
);
const ReporterEarningsPage = lazyWithRetry(() =>
  import('../pages/finance/ReporterEarningsPage').then((m) => ({ default: m.ReporterEarningsPage }))
);
const PayoutsPage = lazyWithRetry(() =>
  import('../pages/finance/PayoutsPage').then((m) => ({ default: m.PayoutsPage }))
);
const AnalyticsPage = lazyWithRetry(() =>
  import('../pages/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const ExecutiveIntelligenceDashboard = lazyWithRetry(() =>
  import('../pages/analytics/ExecutiveIntelligenceDashboard').then((m) => ({ default: m.ExecutiveIntelligenceDashboard }))
);
const MISReportBuilderPage = lazyWithRetry(() =>
  import('../pages/analytics/MISReportBuilderPage').then((m) => ({ default: m.MISReportBuilderPage }))
);
const PublisherBillingPage = lazyWithRetry(() =>
  import('../pages/finance/PublisherBillingPage').then((m) => ({ default: m.PublisherBillingPage }))
);
const BillingAdminPage = lazyWithRetry(() =>
  import('../pages/admin/BillingAdminPage').then((m) => ({ default: m.BillingAdminPage }))
);
const AffiliateProgramPage = lazyWithRetry(() =>
  import('../pages/affiliate/AffiliateProgramPage').then((m) => ({ default: m.AffiliateProgramPage }))
);
const SettingsPage = lazyWithRetry(() =>
  import('../pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const LoginPage = lazyWithRetry(() =>
  import('../pages/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const StaffManagementPage = lazyWithRetry(() =>
  import('../pages/newsroom/StaffManagementPage').then((m) => ({ default: m.StaffManagementPage }))
);
const MobileOperationsPage = lazyWithRetry(() =>
  import('../pages/mobile/MobileOperationsPage').then((m) => ({ default: m.MobileOperationsPage }))
);
const ReporterProfilePage = lazyWithRetry(() =>
  import('../pages/newsroom/ReporterProfilePage').then((m) => ({ default: m.ReporterProfilePage }))
);
const BeatManagementPage = lazyWithRetry(() =>
  import('../pages/newsroom/BeatManagementPage').then((m) => ({ default: m.BeatManagementPage }))
);
const DeskManagementPage = lazyWithRetry(() =>
  import('../pages/newsroom/DeskManagementPage').then((m) => ({ default: m.DeskManagementPage }))
);
const AssignmentManagementPage = lazyWithRetry(() =>
  import('../pages/newsroom/AssignmentManagementPage').then((m) => ({ default: m.AssignmentManagementPage }))
);
const NewsroomDeskPage = lazyWithRetry(() =>
  import('../pages/newsroom/NewsroomDeskPage').then((m) => ({ default: m.NewsroomDeskPage }))
);
const ReporterDashboardPage = lazyWithRetry(() =>
  import('../pages/newsroom/ReporterDashboardPage').then((m) => ({ default: m.ReporterDashboardPage }))
);
const ReporterInvitationPage = lazyWithRetry(() =>
  import('../pages/newsroom/ReporterInvitationPage').then((m) => ({ default: m.ReporterInvitationPage }))
);
const DeveloperAppsPage = lazyWithRetry(() =>
  import('../pages/developer/DeveloperAppsPage').then((m) => ({ default: m.DeveloperAppsPage }))
);
const ApiKeysPage = lazyWithRetry(() =>
  import('../pages/developer/ApiKeysPage').then((m) => ({ default: m.ApiKeysPage }))
);
const WebhooksPage = lazyWithRetry(() =>
  import('../pages/developer/WebhooksPage').then((m) => ({ default: m.WebhooksPage }))
);
const WebhookDeliveriesPage = lazyWithRetry(() =>
  import('../pages/developer/WebhookDeliveriesPage').then((m) => ({ default: m.WebhookDeliveriesPage }))
);
const ApiUsagePage = lazyWithRetry(() =>
  import('../pages/developer/ApiUsagePage').then((m) => ({ default: m.ApiUsagePage }))
);
const ApiDocumentationPage = lazyWithRetry(() =>
  import('../pages/developer/ApiDocumentationPage').then((m) => ({ default: m.ApiDocumentationPage }))
);
const ReliabilitySecurityOperationsPage = lazyWithRetry(() =>
  import('../pages/operations/ReliabilitySecurityOperationsPage').then((m) => ({
    default: m.ReliabilitySecurityOperationsPage,
  }))
);
const PlatformSuperAdminPage = lazyWithRetry(() =>
  import('../pages/admin/PlatformSuperAdminPage').then((m) => ({ default: m.PlatformSuperAdminPage }))
);
const SupportOperationsPage = lazyWithRetry(() =>
  import('../pages/admin/SupportOperationsPage').then((m) => ({ default: m.SupportOperationsPage }))
);
const LaunchReadinessDashboardPage = lazyWithRetry(() =>
  import('../pages/admin/LaunchReadinessDashboardPage').then((m) => ({ default: m.LaunchReadinessDashboardPage }))
);
const CustomerHandoverDocumentationPage = lazyWithRetry(() =>
  import('../pages/admin/CustomerHandoverDocumentationPage').then((m) => ({
    default: m.CustomerHandoverDocumentationPage,
  }))
);
const AdminControlCenterPage = lazyWithRetry(() =>
  import('../pages/admin/AdminControlCenterPage').then((m) => ({ default: m.AdminControlCenterPage }))
);
const WireFeedsAdminPage = lazyWithRetry(() =>
  import('../pages/admin/WireFeedsAdminPage').then((m) => ({ default: m.WireFeedsAdminPage }))
);
const HelpCenterPage = lazyWithRetry(() =>
  import('../pages/help/HelpCenterPage').then((m) => ({ default: m.HelpCenterPage }))
);
const UserPortalPage = lazyWithRetry(() =>
  import('../pages/user/UserPortalPage').then((m) => ({ default: m.UserPortalPage }))
);
const NotificationsPage = lazyWithRetry(() =>
  import('../pages/communication/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const InternalMessagesPage = lazyWithRetry(() =>
  import('../pages/communication/InternalMessagesPage').then((m) => ({
    default: m.InternalMessagesPage,
  }))
);
const PublicEPaperPortalPage = lazyWithRetry(() =>
  import('../pages/public/PublicEPaperPortalPage').then((m) => ({
    default: m.PublicEPaperPortalPage,
  }))
);
const EPaperPortalSettingsPage = lazyWithRetry(() =>
  import('../pages/newspaper/EPaperPortalSettingsPage').then((m) => ({
    default: m.EPaperPortalSettingsPage,
  }))
);

const WorkspaceLoadingFallback = () => (
  <div className="min-h-screen bg-[#f8fafd] dark:bg-[#202124] flex items-center justify-center">
    <LoadingState
      message="Initializing YouPress Platform..."
      submessage="Resolving multi-tenant permissions and newsroom schema"
    />
  </div>
);

export const AppContent: React.FC = () => {
  const [currentPath, setCurrentPath] = useState<string>(() => getCurrentPath());
  const {
    isLoading,
    user,
    isPlatformAdmin,
    isSupportStaff,
    hasPaidAccess,
    isAccountBlocked,
    accountBlockedStatus,
    accountBlockedReason,
    logout,
    isEntitlementLoading,
    entitlement,
    refreshEntitlement,
  } = useAuth();

  React.useEffect(() => {
    // Initial SEO update for landing/current page
    updateSEO(currentPath);

    // Listen for custom navigation events
    const handleNavigate = (e: any) => {
      if (e.detail && typeof e.detail === 'string') {
        const nextPath = e.detail;
        setCurrentPath(nextPath);
        // Ensure browser address bar updates to the multi-page URL if not already matching
        try {
          const currentFull = `${window.location.pathname}${window.location.search}`;
          if (typeof window !== 'undefined' && currentFull !== nextPath) {
            window.history.pushState({ path: nextPath }, '', nextPath);
          }
        } catch {
          // Ignore sandboxed history errors
        }
        updateSEO(nextPath);
        trackPageView(nextPath);
      }
    };

    // Listen for browser Back/Forward history navigation
    const handlePopState = () => {
      const nextPath = getCurrentPath();
      setCurrentPath(nextPath);
      updateSEO(nextPath);
      trackPageView(nextPath);
    };

    window.addEventListener('navigate', handleNavigate);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);

    return () => {
      window.removeEventListener('navigate', handleNavigate);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  const basePath = (currentPath.split('?')[0].replace(/\/+$/, '') || '/');

  // Capture partner referral codes from /r/:code QR scans or ?ref=CODE links
  React.useEffect(() => {
    let captured: string | null = null;
    if (basePath.startsWith('/r/')) {
      try {
        const code = decodeURIComponent(basePath.slice(3).split('/')[0] || '');
        if (code) {
          captured = AffiliateService.captureReferralCode(code);
        }
      } catch {
        // Ignore malformed URI encoding
      }
    } else {
      try {
        const searchFromPath = currentPath.includes('?') ? `?${currentPath.split('?')[1]}` : '';
        const searchStr =
          (typeof window !== 'undefined' && window.location?.search) || searchFromPath;
        if (searchStr) {
          const params = new URLSearchParams(searchStr);
          const refParam = params.get('ref');
          if (refParam) {
            captured = AffiliateService.captureReferralCode(refParam);
          }
        }
      } catch {
        // Ignore malformed query
      }
    }

    if (captured) {
      void AffiliateService.trackClickServer(captured);
    }
  }, [currentPath, basePath]);

  // Bind any captured referral code to the signed-in user once on the server (first-touch lock)
  React.useEffect(() => {
    if (!user?.uid) return;
    const captured = AffiliateService.getCapturedReferralCode();
    if (captured) {
      void AffiliateService.syncAttributionToServer(captured);
    }
  }, [user?.uid]);

  // 0. Hostname-driven & path-preview public e-Paper reader portals (zero login required)
  const epaperHostContext = resolveEpaperHostContext(
    typeof window !== 'undefined' ? window.location.hostname : '',
    basePath
  );
  if (epaperHostContext.isPortalHost) {
    return (
      <Suspense fallback={<WorkspaceLoadingFallback />}>
        <PublicEPaperPortalPage hostContext={epaperHostContext} onNavigate={navigateTo} />
      </Suspense>
    );
  }

  // 1. Public routes MUST render immediately without waiting on Firebase Auth hydration
  if (basePath === '/' || basePath === '/landing' || basePath.startsWith('/r/')) {
    return <LandingPage onNavigate={navigateTo} />;
  }

  if (
    basePath === '/legal' ||
    basePath === '/privacy' ||
    basePath === '/terms' ||
    basePath === '/editorial-policy' ||
    basePath === '/grievance' ||
    basePath === '/cookies' ||
    basePath === '/marketplace-terms' ||
    basePath === '/google-youtube-policy' ||
    basePath === '/play-store-policy' ||
    basePath === '/liability-refund'
  ) {
    let initialTab: LegalTabKey = 'privacy';
    if (basePath === '/terms') initialTab = 'terms';
    else if (basePath === '/privacy' || basePath === '/legal') initialTab = 'privacy';
    else if (basePath === '/editorial-policy') initialTab = 'editorial';
    else if (basePath === '/grievance') initialTab = 'grievance';
    else if (basePath === '/cookies') initialTab = 'cookies';
    else if (basePath === '/marketplace-terms') initialTab = 'marketplace';
    else if (basePath === '/google-youtube-policy') initialTab = 'google-youtube';
    else if (basePath === '/play-store-policy') initialTab = 'play-store';
    else if (basePath === '/liability-refund') initialTab = 'liability-refund';

    return <LegalCenterPage initialTab={initialTab} onNavigate={navigateTo} />;
  }

  if (basePath === '/account-deletion' || basePath === '/user/account-deletion') {
    return <AccountDeletionPage onNavigate={navigateTo} />;
  }

  if ((basePath === '/contact' || basePath === '/contact-us') && !user && !isLoading) {
    return <ContactPage onNavigate={navigateTo} />;
  }

  if (basePath === '/roadmap' && !user && !isLoading) {
    return <ContactPage initialTab="roadmap" onNavigate={navigateTo} />;
  }

  // 2. Authenticated & workspace routes wait for Firebase Auth hydration
  if (isLoading) {
    return <WorkspaceLoadingFallback />;
  }

  if (basePath === '/login') {
    return (
      <Suspense fallback={<WorkspaceLoadingFallback />}>
        <LoginPage onSuccess={() => navigateTo('/dashboard')} />
      </Suspense>
    );
  }

  if ((basePath === '/contact' || basePath === '/contact-us') && !user) {
    return <ContactPage onNavigate={navigateTo} />;
  }

  if (basePath === '/roadmap' && !user) {
    return <ContactPage initialTab="roadmap" onNavigate={navigateTo} />;
  }

  // Require authenticated session for workspace, newsroom, marketplace, and admin routes
  if (!user && basePath !== '/invite') {
    const postLoginTarget =
      basePath === '/login' || basePath === '/finance/billing' || basePath === '/user/plan'
        ? '/dashboard'
        : currentPath;
    return (
      <Suspense fallback={<WorkspaceLoadingFallback />}>
        <LoginPage onSuccess={() => navigateTo(postLoginTarget)} />
      </Suspense>
    );
  }

  // Enforce Suspended Account Lockout for non-admin users across workspace routes
  if (
    user &&
    isAccountBlocked &&
    accountBlockedStatus === 'suspended' &&
    basePath !== '/contact' &&
    basePath !== '/contact-us'
  ) {
    return (
      <div className="min-h-screen bg-[#f8fafd] dark:bg-[#1a1c1e] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] p-8 text-center shadow-lg">
          <div className="text-xs font-bold uppercase tracking-wider text-[#d93025] dark:text-[#f28b82] mb-2">
            Account Suspended
          </div>
          <h1 className="text-lg font-bold text-[#202124] dark:text-[#f8f9fa]">
            Workspace Access Restricted
          </h1>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-2 leading-relaxed">
            {accountBlockedReason ||
              'Your account has been suspended by a platform administrator. Please contact support for review.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigateTo('/contact')}
              className="h-9 px-4 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-semibold text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              Contact Support
            </button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigateTo('/login');
              }}
              className="h-9 px-4 rounded-lg bg-[#d93025] hover:bg-[#b3261e] text-white text-xs font-semibold cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const renderCurrentPage = () => {
    const isSupportRoute = basePath === '/admin/support';
    const isAdminRoute = basePath === '/admin' || basePath.startsWith('/admin/');
    if (isAdminRoute && !isPlatformAdmin && !(isSupportRoute && isSupportStaff)) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] p-8 text-center">
            <h1 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
              Administrator Access Required
            </h1>
            <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-2">
              Administrative panels are strictly restricted to authorized platform administrator accounts.
            </p>
            <button
              type="button"
              onClick={() => navigateTo('/dashboard')}
              className="mt-4 h-9 px-4 rounded-lg bg-[#1a73e8] text-white text-xs font-semibold cursor-pointer"
            >
              Return to Dashboard
            </button>
          </div>
        </div>
      );
    }

    switch (basePath) {
      case '/admin':
      case '/admin/accounts':
      case '/admin/console':
        return <AdminControlCenterPage />;
      case '/user':
      case '/user/portal':
      case '/user/account':
      case '/profile': {
        const queryStr = currentPath.includes('?') ? currentPath.split('?')[1] : '';
        const tabParam = new URLSearchParams(queryStr).get('tab');
        const validTabs = ['profile', 'plan', 'credits', 'paper', 'reporter', 'youtube', 'broadcasts', 'legal'];
        const resolvedTab = (tabParam && validTabs.includes(tabParam) ? tabParam : 'profile') as any;
        return <UserPortalPage initialTab={resolvedTab} onNavigate={navigateTo} />;
      }
      case '/user/plan':
        return <UserPortalPage initialTab="plan" onNavigate={navigateTo} />;
      case '/user/credits':
      case '/user/wallet':
        return <UserPortalPage initialTab="credits" onNavigate={navigateTo} />;
      case '/user/paper':
      case '/user/epaper':
        return <UserPortalPage initialTab="paper" onNavigate={navigateTo} />;
      case '/user/reporter':
        return <UserPortalPage initialTab="reporter" onNavigate={navigateTo} />;
      case '/user/youtube':
        return <UserPortalPage initialTab="youtube" onNavigate={navigateTo} />;
      case '/user/legal':
        return <UserPortalPage initialTab="legal" onNavigate={navigateTo} />;
      case '/dashboard':
      case '/overview':
        return <DashboardPage onNavigate={navigateTo} />;
      case '/newsroom/news':
        return <NewsPage />;
      case '/newsroom/compose':
      case '/newsroom/write':
        return <QuickStoryComposerPage onNavigate={navigateTo} />;
      case '/newsroom/youtube-studio':
        return <YouTubeNewsStudioPage />;
      case '/newsroom/submissions':
        return <SubmissionsPage />;
      case '/newsroom/reporters':
        return <ReportersPage />;
      case '/newsroom/editorial-queue':
        return <EditorialQueuePage />;
      case '/newsroom/desk':
        return <NewsroomDeskPage />;
      case '/newsroom/assignments':
        return <AssignmentManagementPage />;
      case '/newsroom/reporter-dashboard':
        return <ReporterDashboardPage />;
      case '/newsroom/staff':
        return <StaffManagementPage />;
      case '/newsroom/reporter-profile':
        return <ReporterProfilePage />;
      case '/newsroom/desks':
        return <DeskManagementPage />;
      case '/newsroom/beats':
        return <BeatManagementPage />;
      case '/invite':
        return <ReporterInvitationPage />;
      case '/newspaper/calendar':
        return <EditionCalendarPage onNavigate={navigateTo} />;
      case '/newspaper/edition-planning':
        return <EditionPlanningPage />;
      case '/newspaper/front-page':
        return <FrontPagePlannerPage />;
      case '/newspaper/readiness':
        return <EditionReadinessPage onNavigate={navigateTo} />;
      case '/newspaper/review':
        return <EditionReviewPage onNavigate={navigateTo} />;
      case '/newspaper/editions':
        return <EditionsPage />;
      case '/newspaper/print-edition':
      case '/newspaper/page-designer':
        return <PrintEditionPage />;
      case '/newspaper/templates':
        return <TemplatesPage />;
      case '/newspaper/epaper-portal':
      case '/epaper-settings':
        return <EPaperPortalSettingsPage onNavigate={navigateTo} />;
      case '/newspaper/brands':
        return <SettingsPage initialTab="paper" />;
      case '/marketplace':
      case '/marketplace/wire':
        return <MarketplaceHomePage />;
      case '/marketplace/reporters':
        return <MarketplaceHomePage initialView="reporters" />;
      case '/marketplace/search':
        return <MarketplaceSearchPage />;
      case '/marketplace/licensed':
      case '/marketplace/purchased':
        return <LicensedContentWorkspacePage />;
      case '/marketplace/purchases':
      case '/marketplace/licenses':
        return <MarketplacePurchaseHistoryPage />;
      case '/marketplace/listings':
      case '/marketplace/my-listings':
        return <MyListingsPage />;
      case '/marketplace/admin':
        return <MarketplaceAdminPage />;
      case '/marketplace/analytics':
        return <MarketplaceAnalyticsDashboard />;
      case '/production/operations':
        return <ProductionOperationsDashboard />;
      case '/production/detail':
        return <EditionProductionDetailPage />;
      case '/production/vendors':
        return <VendorManagementPage />;
      case '/production/regions':
        return <RegionManagementPage />;
      case '/production/finalized':
        return <FinalizedEditionsPage />;
      case '/production/queue':
        return <ProductionQueuePage />;
      case '/production/downloads':
        return <DownloadsPage />;
      case '/affiliate':
      case '/partner':
        return <AffiliateProgramPage />;
      case '/finance/billing':
        return <PublisherBillingPage />;
      case '/admin/billing':
        return <BillingAdminPage />;
      case '/finance/wallet':
        return <WalletPage />;
      case '/finance/transactions':
        return <TransactionsPage />;
      case '/finance/earnings':
        return <ReporterEarningsPage />;
      case '/finance/payouts':
        return <PayoutsPage />;
      case '/analytics':
        return <AnalyticsPage />;
      case '/admin/analytics/executive':
      case '/analytics/executive':
        return <ExecutiveIntelligenceDashboard />;
      case '/analytics/reports':
        return <MISReportBuilderPage />;
      case '/settings':
        return <SettingsPage />;
      case '/mobile':
        return <MobileOperationsPage />;
      case '/developer':
      case '/developer/apps':
        return <DeveloperAppsPage />;
      case '/developer/api-keys':
        return <ApiKeysPage />;
      case '/developer/webhooks':
        return <WebhooksPage />;
      case '/developer/webhook-deliveries':
        return <WebhookDeliveriesPage />;
      case '/developer/api-usage':
        return <ApiUsagePage />;
      case '/developer/docs':
        return <ApiDocumentationPage />;
      case '/operations':
      case '/operations/reliability':
        return <ReliabilitySecurityOperationsPage initialTab="health" />;
      case '/operations/threats':
        return <ReliabilitySecurityOperationsPage initialTab="threats" />;
      case '/operations/dr':
        return <ReliabilitySecurityOperationsPage initialTab="dr" />;
      case '/operations/runbooks':
        return <ReliabilitySecurityOperationsPage initialTab="runbooks" />;
      case '/operations/integrity':
        return <ReliabilitySecurityOperationsPage initialTab="integrity" />;
      case '/admin/platform':
        return <PlatformSuperAdminPage />;
      case '/admin/support':
        return <SupportOperationsPage />;
      case '/admin/readiness':
        return <LaunchReadinessDashboardPage />;
      case '/admin/docs':
        return <CustomerHandoverDocumentationPage />;
      case '/admin/wire-feeds':
      case '/marketplace/wire-feeds':
        return <WireFeedsAdminPage />;
      case '/help':
      case '/support':
        return <HelpCenterPage onNavigate={navigateTo} />;
      case '/notifications':
        return <NotificationsPage onNavigate={navigateTo} />;
      case '/messages':
      case '/newsroom/messages':
        return <InternalMessagesPage onNavigate={navigateTo} />;
      case '/roadmap':
        return <ContactPage embedded initialTab="roadmap" onNavigate={navigateTo} />;
      case '/contact':
      case '/contact-us':
        return <ContactPage embedded onNavigate={navigateTo} />;
      default:
        if (basePath.startsWith('/developer/apps/')) {
          return <DeveloperAppsPage />;
        }
        if (basePath.startsWith('/mobile')) {
          return <MobileOperationsPage />;
        }
        if (basePath.startsWith('/marketplace/story/')) {
          return <MarketplaceStoryDetailPage />;
        }
        if (basePath.startsWith('/marketplace/reporter/')) {
          const rawId = basePath.replace('/marketplace/reporter/', '').split('/')[0] || '';
          let targetId = rawId;
          try {
            targetId = decodeURIComponent(rawId);
          } catch {
            // Keep raw segment if URL encoding is malformed
          }
          return <ReporterProfilePage reporterId={targetId || undefined} />;
        }
        if (basePath.startsWith('/marketplace/purchase-confirmation/')) {
          return <PurchaseConfirmationPage />;
        }
        if (basePath.startsWith('/marketplace/license/')) {
          return <LicenseDetailPage />;
        }
        return <DashboardPage onNavigate={navigateTo} />;
    }
  };

  const isSupportDeskExempt = basePath === '/admin/support' && isSupportStaff;
  const requiresPaidPlan =
    !isPlatformAdmin && !isSupportDeskExempt && !isRouteUnlockedWithoutPayment(basePath);

  const renderGatedContent = () => {
    if (requiresPaidPlan) {
      if (isEntitlementLoading) {
        return <WorkspaceLoadingFallback />;
      }
      if (!hasPaidAccess) {
        return (
          <SubscriptionGate
            currentPath={basePath}
            status={entitlement?.status || 'UNPAID'}
            reason={entitlement?.reason}
            onNavigate={navigateTo}
            onRefresh={refreshEntitlement}
          />
        );
      }
    }
    return renderCurrentPage();
  };

  return (
    <Suspense fallback={<WorkspaceLoadingFallback />}>
      <DashboardLayout currentPath={currentPath} onNavigate={navigateTo}>
        {renderGatedContent()}
      </DashboardLayout>
    </Suspense>
  );
};
