/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Commercial Route Entitlement Policy
 * Distinguishes workspace overview/account/billing routes (open to signed-in publishers)
 * from commercial production modules that require a verified paid subscription or Pay As You Go balance.
 */

export interface LockedModuleMeta {
  key: 'print' | 'broadcast' | 'editorial' | 'marketplace' | 'production' | 'analytics' | 'developer';
  title: string;
  summary: string;
  recommendedPlanLabel: string;
}

const UNLOCKED_EXACT_ROUTES = new Set<string>([
  '/dashboard',
  '/overview',
  '/finance/billing',
  '/profile',
  '/settings',
  '/help',
  '/support',
  '/contact',
  '/contact-us',
  '/roadmap',
  '/notifications',
  '/invite',
  '/account-deletion',
  '/newspaper/epaper-portal',
  '/epaper-settings',
]);

const UNLOCKED_PREFIXES = ['/user/', '/user'];

export function isRouteUnlockedWithoutPayment(basePath: string): boolean {
  const normalized = (basePath.split('?')[0].replace(/\/+$/, '') || '/').toLowerCase();
  if (UNLOCKED_EXACT_ROUTES.has(normalized)) {
    return true;
  }
  if (normalized === '/user' || normalized.startsWith('/user/')) {
    return true;
  }
  if (UNLOCKED_PREFIXES.includes(normalized)) {
    return true;
  }
  return false;
}

export function getLockedModuleMetadata(basePath: string): LockedModuleMeta {
  const normalized = (basePath.split('?')[0].replace(/\/+$/, '') || '/').toLowerCase();

  if (normalized.startsWith('/newsroom/youtube-studio')) {
    return {
      key: 'broadcast',
      title: 'Digital Broadcast Studio',
      summary:
        'Produce 1080p television news bulletins with 24kHz studio anchor narration, dynamic ticker overlays, and broadcast compliance checks.',
      recommendedPlanLabel: 'Broadcast Pro or Pay As You Go',
    };
  }

  if (normalized.startsWith('/newspaper/')) {
    return {
      key: 'print',
      title: 'Print Edition & Page Designer',
      summary:
        'Compose multi-script broadsheet and tabloid newspaper layouts, manage edition calendars, and compile press-ready PDF editions.',
      recommendedPlanLabel: 'Newsroom Pro or Pay As You Go',
    };
  }

  if (normalized.startsWith('/production/')) {
    return {
      key: 'production',
      title: 'Press Production & Dispatch Operations',
      summary:
        'Finalize print snapshots, run preflight checks, manage press vendors, and download production-certified print deliverables.',
      recommendedPlanLabel: 'Newsroom Pro or Media House Max',
    };
  }

  if (normalized.startsWith('/marketplace')) {
    return {
      key: 'marketplace',
      title: 'News Wire & Reporter Marketplace',
      summary:
        'Browse verified national and regional wire dispatches, license exclusive territorial stories, and publish syndicated listings.',
      recommendedPlanLabel: 'Pay As You Go or Newsroom Pro',
    };
  }

  if (normalized.startsWith('/newsroom/') || normalized.startsWith('/mobile')) {
    return {
      key: 'editorial',
      title: 'Editorial Desk & Newsroom Suite',
      summary:
        'Draft stories, review reporter submissions, manage editorial queues, assign district beats, and coordinate newsroom desks.',
      recommendedPlanLabel: 'Newsroom Pro or Pay As You Go',
    };
  }

  if (normalized.startsWith('/developer')) {
    return {
      key: 'developer',
      title: 'Developer Integrations & Webhooks',
      summary:
        'Provision API applications, manage production credentials, and configure signed webhook delivery pipelines.',
      recommendedPlanLabel: 'Media House Max',
    };
  }

  return {
    key: 'analytics',
    title: 'Publishing Operations & Analytics',
    summary:
      'Access commercial publishing tools, revenue analytics, and team workflows with an active subscription plan.',
    recommendedPlanLabel: 'Newsroom Pro or Pay As You Go',
  };
}
