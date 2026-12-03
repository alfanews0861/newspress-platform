/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  CreditCard,
  CheckCircle2,
  Save,
  Youtube,
  BookOpen,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { getInitialsAvatarDataUrl } from '../../utils/avatarFallback';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Card } from '../../components/ui/Card';
import { Tabs } from '../../components/ui/Tabs';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { DataTable } from '../../components/ui/DataTable';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import { usePermission } from '../../hooks/usePermission';
import { SubscriptionEntitlementService } from '../../services/subscriptionEntitlementService';
import { PlanCatalogService } from '../../services/planCatalogService';
import { NewsroomStaffService } from '../../services/newsroomStaffService';
import { formatCurrency } from '../../utils/formatters';

import { PublishingPlanSection } from './PublishingPlanSection';
import { YouTubeChannelSettingsSection } from './YouTubeChannelSettingsSection';
import { BrandsPage } from '../newspaper/BrandsPage';

export type SettingsTabId = 'general' | 'paper' | 'youtube' | 'team_plan';

export interface SettingsPageProps {
  initialTab?: SettingsTabId;
}

function resolveTabFromUrl(fallback: SettingsTabId = 'general'): SettingsTabId {
  if (typeof window === 'undefined') return fallback;
  const searchParams = new URLSearchParams(window.location.search);
  const tabParam = searchParams.get('tab');
  if (tabParam === 'paper' || tabParam === 'brands' || tabParam === 'newspaper') return 'paper';
  if (tabParam === 'youtube' || tabParam === 'broadcast') return 'youtube';
  if (tabParam === 'billing' || tabParam === 'rbac' || tabParam === 'team' || tabParam === 'team_plan' || tabParam === 'plan') {
    return 'team_plan';
  }
  if (tabParam === 'general' || tabParam === 'organization') return 'general';
  return fallback;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ initialTab = 'general' }) => {
  const { currentTenant, updateCurrentTenant } = useTenant();
  const { user, currentMembership } = useAuth();
  const { can } = usePermission();

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => resolveTabFromUrl(initialTab));
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const syncTabFromUrl = useCallback(() => {
    setActiveTab(resolveTabFromUrl(initialTab));
  }, [initialTab]);

  useEffect(() => {
    syncTabFromUrl();
  }, [syncTabFromUrl]);

  useEffect(() => {
    window.addEventListener('navigate', syncTabFromUrl);
    window.addEventListener('popstate', syncTabFromUrl);
    return () => {
      window.removeEventListener('navigate', syncTabFromUrl);
      window.removeEventListener('popstate', syncTabFromUrl);
    };
  }, [syncTabFromUrl]);

  const handleTabChange = (nextTabId: string) => {
    const resolved = nextTabId as SettingsTabId;
    setActiveTab(resolved);
    try {
      if (typeof window !== 'undefined') {
        const nextUrl = resolved === 'general' ? '/settings' : `/settings?tab=${resolved}`;
        window.history.replaceState({ path: nextUrl }, '', nextUrl);
      }
    } catch {
      // Ignore sandboxed history errors
    }
  };

  const [orgName, setOrgName] = useState(currentTenant.organizationName);
  const [legalName, setLegalName] = useState(currentTenant.legalName);
  const [tagline, setTagline] = useState(currentTenant.tagline || '');
  const [contactEmail, setContactEmail] = useState(currentTenant.contact.email);
  const [city, setCity] = useState(currentTenant.contact.city || '');
  const [timezone, setTimezone] = useState(currentTenant.primaryTimezone);

  const handleSaveGeneral = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    try {
      await updateCurrentTenant({
        organizationName: orgName,
        legalName,
        tagline,
        primaryTimezone: timezone,
        contact: {
          ...currentTenant.contact,
          email: contactEmail,
          city,
        },
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const tabs = [
    { id: 'general', label: 'Organization', icon: <Building2 className="w-4 h-4" /> },
    { id: 'paper', label: 'Paper & Brand', icon: <BookOpen className="w-4 h-4 text-[#1e8e3e]" /> },
    { id: 'youtube', label: 'YouTube & Broadcast', icon: <Youtube className="w-4 h-4 text-[#ea4335]" /> },
    { id: 'team_plan', label: 'Team & Plan', icon: <CreditCard className="w-4 h-4 text-[#1a73e8]" /> },
  ];

  const { subscription } = SubscriptionEntitlementService.getOrCreateSubscription(currentTenant.tenantId);
  const activePlan = PlanCatalogService.getPlan(subscription.planId);
  const staffMembers = NewsroomStaffService.getTenantMembers(currentTenant.tenantId);

  const members = [
    ...(user
      ? [
          {
            memberId: currentMembership?.memberId || `member-${user.uid}`,
            displayName: user.displayName || user.email,
            avatarUrl: user.avatarUrl,
            title: currentMembership?.title || 'Account Owner',
            organizationRole: currentMembership?.organizationRole || 'owner',
            status: currentMembership?.status || 'active',
          },
        ]
      : []),
    ...staffMembers
      .filter((s) => s.userId !== user?.uid)
      .map((s) => ({
        memberId: s.memberId,
        displayName: s.designation || s.userId,
        avatarUrl: undefined as string | undefined,
        title: s.department || 'Newsroom Staff',
        organizationRole: s.role.toLowerCase(),
        status: s.status.toLowerCase(),
      })),
  ];

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <PageHeader
        title="Settings"
        subtitle={`${currentTenant.organizationName} · Organization, Paper & Brand, Broadcast Channel, and Team & Plan`}
      />

      <Tabs tabs={tabs} activeTab={activeTab} onChange={handleTabChange} />

      {/* Tab 1: Organization */}
      {activeTab === 'general' && (
        <Card
          title="Organization Details"
          footer={
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {saveSuccess ? (
                <span className="text-[#1e8e3e] flex items-center gap-1.5 text-xs font-semibold">
                  <CheckCircle2 className="w-4 h-4" /> Saved
                </span>
              ) : (
                <span className="text-xs text-[#1f1f1f]">
                  Edition: <span className="capitalize font-semibold text-black">{currentTenant.publicationFrequency}</span>
                </span>
              )}
              {can('tenant.update') && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Save className="w-4 h-4" />}
                  isLoading={isSaving}
                  onClick={handleSaveGeneral}
                  className="w-full sm:w-auto"
                >
                  Save Changes
                </Button>
              )}
            </div>
          }
        >
          <div className="p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Organization Name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                disabled={!can('tenant.update')}
              />
              <Input
                label="Legal Name"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                disabled={!can('tenant.update')}
              />
            </div>

            <Input
              label="Tagline"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              disabled={!can('tenant.update')}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Desk Email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                disabled={!can('tenant.update')}
              />
              <Input
                label="City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                disabled={!can('tenant.update')}
              />
              <Input
                label="Timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                disabled={!can('tenant.update')}
              />
            </div>
          </div>
        </Card>
      )}

      {/* Tab 2: Paper & Brand */}
      {activeTab === 'paper' && <BrandsPage embedded />}

      {/* Tab 3: YouTube & Broadcast */}
      {activeTab === 'youtube' && <YouTubeChannelSettingsSection />}

      {/* Tab 4: Team & Plan */}
      {activeTab === 'team_plan' && (
        <div className="space-y-5">
          <Card title="Current Plan">
            <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-black">
                    {activePlan?.name || subscription.planId}
                  </h3>
                  <StatusBadge status={subscription.status} />
                </div>
                <p className="text-xs text-[#1f1f1f] tabular-nums">
                  {formatCurrency((subscription.price || 0) * 100)} / {subscription.billingInterval === 'ANNUAL' ? 'year' : 'month'} · {members.length} active member{members.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>
          </Card>

          <PublishingPlanSection />

          <Card title="Team Members">
            <DataTable
              data={members}
              keyExtractor={(row) => row.memberId}
              columns={[
                {
                  key: 'member',
                  header: 'Member',
                  render: (row) => (
                    <div className="flex items-center gap-3 min-w-[180px]">
                      <img
                        src={row.avatarUrl || getInitialsAvatarDataUrl(row.displayName || 'User')}
                        alt={row.displayName || 'User'}
                        className="w-8 h-8 rounded-full object-cover border border-[#e0e3e7] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-black text-xs sm:text-sm truncate">
                          {row.displayName}
                        </div>
                        <div className="text-xs text-[#262626] truncate">
                          {row.title || 'Team Member'}
                        </div>
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'orgRole',
                  header: 'Role',
                  render: (row) => (
                    <span className="capitalize text-xs font-semibold text-black whitespace-nowrap">
                      {row.organizationRole.replace(/_/g, ' ')}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row) => <StatusBadge status={row.status} />,
                },
              ]}
            />
          </Card>
        </div>
      )}
    </div>
  );
};
