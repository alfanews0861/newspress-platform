/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppPermission } from '../types/rbac';

export interface NavigationItem {
  id: string;
  label: string;
  href: string;
  requiredPermission?: AppPermission;
  badge?: string;
}

export interface NavigationSection {
  id: string;
  title: string;
  items: NavigationItem[];
  defaultCollapsed?: boolean;
}

export const NAVIGATION_SECTIONS: NavigationSection[] = [
  {
    id: 'primary',
    title: 'Workspace',
    items: [
      {
        id: 'dashboard',
        label: 'Home',
        href: '/dashboard',
      },
      {
        id: 'news',
        label: 'Stories',
        href: '/newsroom/news',
        requiredPermission: 'news.read',
      },
      {
        id: 'editions',
        label: 'Editions',
        href: '/newspaper/editions',
        requiredPermission: 'edition.view',
      },
      {
        id: 'print_edition',
        label: 'Print Edition',
        href: '/newspaper/print-edition',
        requiredPermission: 'editions.edit',
      },
      {
        id: 'epaper_portal',
        label: 'e-Paper Portal',
        href: '/newspaper/epaper-portal',
      },
      {
        id: 'youtube_studio',
        label: 'Broadcast Studio',
        href: '/newsroom/youtube-studio',
      },
      {
        id: 'marketplace_home',
        label: 'Marketplace',
        href: '/marketplace',
        requiredPermission: 'marketplace.browse',
      },
      {
        id: 'messages',
        label: 'Messages',
        href: '/messages',
      },
      {
        id: 'notifications',
        label: 'Notifications',
        href: '/notifications',
      },
    ],
  },
  {
    id: 'user_section',
    title: 'User Portal',
    defaultCollapsed: false,
    items: [
      {
        id: 'user_portal',
        label: 'My Account & KYC',
        href: '/user/portal',
        badge: 'Alfa Hub',
      },
      {
        id: 'user_plan',
        label: 'User Plan & Billing',
        href: '/user/portal?tab=plan',
      },
      {
        id: 'user_credits',
        label: 'Balance Credits & Wallet',
        href: '/user/portal?tab=credits',
      },
      {
        id: 'user_paper',
        label: 'My ePaper Editions',
        href: '/user/portal?tab=paper',
      },
      {
        id: 'user_reporter',
        label: 'As Reporter & Wire Desk',
        href: '/user/portal?tab=reporter',
      },
      {
        id: 'user_broadcast_logs',
        label: 'Broadcast & Video Logs',
        href: '/user/portal?tab=youtube',
      },
    ],
  },
  {
    id: 'administration',
    title: 'Administration',
    defaultCollapsed: false,
    items: [
      {
        id: 'admin_console',
        label: 'Admin Control Center',
        href: '/admin',
        requiredPermission: 'platform.admin',
      },
      {
        id: 'admin_billing',
        label: 'Billing & Catalog',
        href: '/admin/billing',
        requiredPermission: 'platform.admin',
      },
      {
        id: 'admin_platform',
        label: 'Platform Config',
        href: '/admin/platform',
        requiredPermission: 'platform.admin',
      },
      {
        id: 'admin_support',
        label: 'Support Desk',
        href: '/admin/support',
        requiredPermission: 'platform.admin',
      },
      {
        id: 'wire_feeds',
        label: 'Wire Feeds',
        href: '/admin/wire-feeds',
        requiredPermission: 'platform.admin',
      },
    ],
  },
  {
    id: 'setup',
    title: 'Manage',
    defaultCollapsed: false,
    items: [
      {
        id: 'reporters',
        label: 'Reporters',
        href: '/newsroom/reporters',
        requiredPermission: 'reporters.read',
      },
      {
        id: 'settings',
        label: 'Settings',
        href: '/settings',
        requiredPermission: 'tenant.manage_settings',
      },
      {
        id: 'affiliate',
        label: 'Affiliate & Earn',
        href: '/affiliate',
        badge: '25% Cut',
      },
      {
        id: 'help_center',
        label: 'Help & Support',
        href: '/help',
      },
      {
        id: 'contact_us',
        label: 'Contact Us',
        href: '/contact',
      },
    ],
  },
];
