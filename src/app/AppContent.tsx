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
import { AffiliateService } from '../services/affiliateService';

// Lazy-load workspace, auth, and heavy studio/print pages so public landing & policy pages load instantaneously
const DashboardLayout = lazy(() =>
  import('../layouts/DashboardLayout').then((m) => ({ default: m.DashboardLayout }))
);
const DashboardPage = lazy(() =>
  import('../pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const NewsPage = lazy(() =>
  import('../pages/newsroom/NewsPage').then((m) => ({ default: m.NewsPage }))
);
const SubmissionsPage = lazy(() =>
  import('../pages/newsroom/SubmissionsPage').then((m) => ({ default: m.SubmissionsPage }))
);
const ReportersPage = lazy(() =>
  import('../pages/newsroom/ReportersPage').then((m) => ({ default: m.ReportersPage }))
);
const EditorialQueuePage = lazy(() =>
  import('../pages/newsroom/EditorialQueuePage').then((m) => ({ default: m.EditorialQueuePage }))
);
const YouTubeNewsStudioPage = lazy(() =>
  import('../pages/newsroom/YouTubeNewsStudioPage').then((m) => ({ default: m.YouTubeNewsStudioPage }))
);
const QuickStoryComposerPage = lazy(() =>
  import('../pages/newsroom/QuickStoryComposerPage').then((m) => ({ default: m.QuickStoryComposerPage }))
);
const EditionsPage = lazy(() =>
  import('../pages/newspaper/EditionsPage').then((m) => ({ default: m.EditionsPage }))
);
const EditionCalendarPage = lazy(() =>
  import('../pages/newspaper/EditionCalendarPage').then((m) => ({ default: m.EditionCalendarPage }))
);
const EditionPlanningPage = lazy(() =>
  import('../pages/newspaper/EditionPlanningPage').then((m) => ({ default: m.EditionPlanningPage }))
);
const FrontPagePlannerPage = lazy(() =>
  import('../pages/newspaper/FrontPagePlannerPage').then((m) => ({ default: m.FrontPagePlannerPage }))
);
const EditionReadinessPage = lazy(() =>
  import('../pages/newspaper/EditionReadinessPage').then((m) => ({ default: m.EditionReadinessPage }))
);
const EditionReviewPage = lazy(() =>
  import('../pages/newspaper/EditionReviewPage').then((m) => ({ default: m.EditionReviewPage }))
);
const PrintEditionPage = lazy(() =>
  import('../pages/newspaper/PrintEditionPage').then((m) => ({ default: m.PrintEditionPage }))
);
const TemplatesPage = lazy(() =>
  import('../pages/newspaper/TemplatesPage').then((m) => ({ default: m.TemplatesPage }))
);
const MarketplaceHomePage = lazy(() =>
  import('../pages/marketplace/MarketplaceHomePage').then((m) => ({ default: m.MarketplaceHomePage }))
);
const MarketplaceSearchPage = lazy(() =>
  import('../pages/marketplace/MarketplaceSearchPage').then((m) => ({ default: m.MarketplaceSearchPage }))
);
const MarketplaceStoryDetailPage = lazy(() =>
  import('../pages/marketplace/MarketplaceStoryDetailPage').then((m) => ({ default: m.MarketplaceStoryDetailPage }))
);
const PurchaseConfirmationPage = lazy(() =>
  import('../pages/marketplace/PurchaseConfirmationPage').then((m) => ({ default: m.PurchaseConfirmationPage }))
);
const LicensedContentWorkspacePage = lazy(() =>
  import('../pages/marketplace/LicensedContentWorkspacePage').then((m) => ({ default: m.LicensedContentWorkspacePage }))
);
const MarketplacePurchaseHistoryPage = lazy(() =>
  import('../pages/marketplace/MarketplacePurchaseHistoryPage').then((m) => ({ default: m.MarketplacePurchaseHistoryPage }))
);
const LicenseDetailPage = lazy(() =>
  import('../pages/marketplace/LicenseDetailPage').then((m) => ({ default: m.LicenseDetailPage }))
);
const MarketplaceAdminPage = lazy(() =>
  import('../pages/marketplace/MarketplaceAdminPage').then((m) => ({ default: m.MarketplaceAdminPage }))
);
const MarketplaceAnalyticsDashboard = lazy(() =>
  import('../pages/marketplace/MarketplaceAnalyticsDashboard').then((m) => ({ default: m.MarketplaceAnalyticsDashboard }))
);
const MyListingsPage = lazy(() =>
  import('../pages/marketplace/MyListingsPage').then((m) => ({ default: m.MyListingsPage }))
);
const FinalizedEditionsPage = lazy(() =>
  import('../pages/production/FinalizedEditionsPage').then((m) => ({ default: m.FinalizedEditionsPage }))
);
const ProductionQueuePage = lazy(() =>
  import('../pages/production/ProductionQueuePage').then((m) => ({ default: m.ProductionQueuePage }))
);
const DownloadsPage = lazy(() =>
  import('../pages/production/DownloadsPage').then((m) => ({ default: m.DownloadsPage }))
);
const ProductionOperationsDashboard = lazy(() =>
  import('../pages/production/ProductionOperationsDashboard').then((m) => ({ default: m.ProductionOperationsDashboard }))
);
const EditionProductionDetailPage = lazy(() =>
  import('../pages/production/EditionProductionDetailPage').then((m) => ({ default: m.EditionProductionDetailPage }))
);
const VendorManagementPage = lazy(() =>
  import('../pages/production/VendorManagementPage').then((m) => ({ default: m.VendorManagementPage }))
);
const RegionManagementPage = lazy(() =>
  import('../pages/production/RegionManagementPage').then((m) => ({ default: m.RegionManagementPage }))
);
const WalletPage = lazy(() =>
  import('../pages/finance/WalletPage').then((m) => ({ default: m.WalletPage }))
);
const TransactionsPage = lazy(() =>
  import('../pages/finance/TransactionsPage').then((m) => ({ default: m.TransactionsPage }))
);
const ReporterEarningsPage = lazy(() =>
  import('../pages/finance/ReporterEarningsPage').then((m) => ({ default: m.ReporterEarningsPage }))
);
const PayoutsPage = lazy(() =>
  import('../pages/finance/PayoutsPage').then((m) => ({ default: m.PayoutsPage }))
);
const AnalyticsPage = lazy(() =>
  import('../pages/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const ExecutiveIntelligenceDashboard = lazy(() =>
  import('../pages/analytics/ExecutiveIntelligenceDashboard').then((m) => ({ default: m.ExecutiveIntelligenceDashboard }))
);
const MISReportBuilderPage = lazy(() =>
  import('../pages/analytics/MISReportBuilderPage').then((m) => ({ default: m.MISReportBuilderPage }))
);
const PublisherBillingPage = lazy(() =>
  import('../pages/finance/PublisherBillingPage').then((m) => ({ default: m.PublisherBillingPage }))
);
const BillingAdminPage = lazy(() =>
  import('../pages/admin/BillingAdminPage').then((m) => ({ default: m.BillingAdminPage }))
);
const AffiliateProgramPage = lazy(() =>
  import('../pages/affiliate/AffiliateProgramPage').then((m) => ({ default: m.AffiliateProgramPage }))
);
const SettingsPage = lazy(() =>
  import('../pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const LoginPage = lazy(() =>
  import('../pages/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const StaffManagementPage = lazy(() =>
  import('../pages/newsroom/StaffManagementPage').then((m) => ({ default: m.StaffManagementPage }))
);
const MobileOperationsPage = lazy(() =>
  import('../pages/mobile/MobileOperationsPage').then((m) => ({ default: m.MobileOperationsPage }))
);
const ReporterProfilePage = lazy(() =>
  import('../pages/newsroom/ReporterProfilePage').then((m) => ({ default: m.ReporterProfilePage }))
);
const BeatManagementPage = lazy(() =>
  import('../pages/newsroom/BeatManagementPage').then((m) => ({ default: m.BeatManagementPage }))
);
const DeskManagementPage = lazy(() =>
  import('../pages/newsroom/DeskManagementPage').then((m) => ({ default: m.DeskManagementPage }))
);
const AssignmentManagementPage = lazy(() =>
  import('../pages/newsroom/AssignmentManagementPage').then((m) => ({ default: m.AssignmentManagementPage }))
);
const NewsroomDeskPage = lazy(() =>
  import('../pages/newsroom/NewsroomDeskPage').then((m) => ({ default: m.NewsroomDeskPage }))
);
const ReporterDashboardPage = lazy(() =>
  import('../pages/newsroom/ReporterDashboardPage').then((m) => ({ default: m.ReporterDashboardPage }))
);
const ReporterInvitationPage = lazy(() =>
  import('../pages/newsroom/ReporterInvitationPage').then((m) => ({ default: m.ReporterInvitationPage }))
);
const DeveloperAppsPage = lazy(() =>
  import('../pages/developer/DeveloperAppsPage').then((m) => ({ default: m.DeveloperAppsPage }))
);
const ApiKeysPage = lazy(() =>
  import('../pages/developer/ApiKeysPage').then((m) => ({ default: m.ApiKeysPage }))
);
const WebhooksPage = lazy(() =>
  import('../pages/developer/WebhooksPage').then((m) => ({ default: m.WebhooksPage }))
);
const WebhookDeliveriesPage = lazy(() =>
  import('../pages/developer/WebhookDeliveriesPage').then((m) => ({ default: m.WebhookDeliveriesPage }))
);
const ApiUsagePage = lazy(() =>
  import('../pages/developer/ApiUsagePage').then((m) => ({ default: m.ApiUsagePage }))
);
const ApiDocumentationPage = lazy(() =>
  import('../pages/developer/ApiDocumentationPage').then((m) => ({ default: m.ApiDocumentationPage }))
);
const ReliabilitySecurityOperationsPage = lazy(() =>
  import('../pages/operations/ReliabilitySecurityOperationsPage').then((m) => ({
    default: m.ReliabilitySecurityOperationsPage,
  }))
);
const PlatformSuperAdminPage = lazy(() =>
  import('../pages/admin/PlatformSuperAdminPage').then((m) => ({ default: m.PlatformSuperAdminPage }))
);
const SupportOperationsPage = lazy(() =>
  import('../pages/admin/SupportOperationsPage').then((m) => ({ default: m.SupportOperationsPage }))
);
const LaunchReadinessDashboardPage = lazy(() =>
  import('../pages/admin/LaunchReadinessDashboardPage').then((m) => ({ default: m.LaunchReadinessDashboardPage }))
);
const CustomerHandoverDocumentationPage = lazy(() =>
  import('../pages/admin/CustomerHandoverDocumentationPage').then((m) => ({
    default: m.CustomerHandoverDocumentationPage,
  }))
);
const WireFeedsAdminPage = lazy(() =>
  import('../pages/admin/WireFeedsAdminPage').then((m) => ({ default: m.WireFeedsAdminPage }))
);
const HelpCenterPage = lazy(() =>
  import('../pages/help/HelpCenterPage').then((m) => ({ default: m.HelpCenterPage }))
);
const UserPortalPage = lazy(() =>
  import('../pages/user/UserPortalPage').then((m) => ({ default: m.UserPortalPage }))
);
const NotificationsPage = lazy(() =>
  import('../pages/communication/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const InternalMessagesPage = lazy(() =>
  import('../pages/communication/InternalMessagesPage').then((m) => ({
    default: m.InternalMessagesPage,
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
  const { isLoading, user } = useAuth();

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
      }
    };

    // Listen for browser Back/Forward history navigation
    const handlePopState = () => {
      const nextPath = getCurrentPath();
      setCurrentPath(nextPath);
      updateSEO(nextPath);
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
    if (basePath.startsWith('/r/')) {
      try {
        const code = decodeURIComponent(basePath.slice(3).split('/')[0] || '');
        if (code) {
          AffiliateService.captureReferralCode(code);
        }
      } catch {
        // Ignore malformed URI encoding
      }
    } else if (currentPath.includes('?')) {
      try {
        const params = new URLSearchParams(currentPath.split('?')[1] || '');
        const refParam = params.get('ref');
        if (refParam) {
          AffiliateService.captureReferralCode(refParam);
        }
      } catch {
        // Ignore malformed query
      }
    }
  }, [currentPath, basePath]);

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
    return (
      <Suspense fallback={<WorkspaceLoadingFallback />}>
        <LoginPage onSuccess={() => navigateTo(currentPath === '/login' ? '/dashboard' : currentPath)} />
      </Suspense>
    );
  }

  const renderCurrentPage = () => {
    switch (basePath) {
      case '/user':
      case '/user/portal':
      case '/user/account':
      case '/profile':
        return <UserPortalPage initialTab="profile" onNavigate={navigateTo} />;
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
          const targetId = decodeURIComponent(basePath.replace('/marketplace/reporter/', '').split('/')[0] || '');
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

  return (
    <Suspense fallback={<WorkspaceLoadingFallback />}>
      <DashboardLayout currentPath={basePath} onNavigate={navigateTo}>
        {renderCurrentPage()}
      </DashboardLayout>
    </Suspense>
  );
};
