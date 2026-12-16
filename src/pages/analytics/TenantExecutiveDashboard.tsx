/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 14 — Tenant Executive Dashboard
 * Route: /analytics
 * Strictly isolated to the active news organization tenant.
 * Covers Newsroom operations, Marketplace spend, Editions, Night Production, Finance & Plan limits.
 */

import React, { useState, useEffect } from 'react';
import {
  Newspaper,
  BookOpen,
  ShoppingBag,
  Printer,
  DollarSign,
  TrendingUp,
  Clock,
  CheckCircle2,
  Calendar,
  Layers,
  FileCheck,
  AlertCircle,
  Zap,
} from 'lucide-react';
import { useTenant } from '../../hooks/useTenant';
import { usePermission } from '../../hooks/usePermission';
import { AnalyticsQueryService } from '../../services/analyticsQueryService';
import { AnalyticsNarrativeService } from '../../services/analyticsNarrativeService';
import {
  TenantExecutiveSummary,
  PlanUtilizationSummary,
  AnalyticsNarrative,
  DateRangePreset,
} from '../../types/analytics';
import { Badge } from '../../components/ui/Badge';

export const TenantExecutiveDashboard: React.FC = () => {
  const { currentTenant } = useTenant();
  const activeTenantId = currentTenant?.tenantId;
  const { can } = usePermission();
  const [preset, setPreset] = useState<DateRangePreset>('last_30_days');
  const [summary, setSummary] = useState<TenantExecutiveSummary | null>(null);
  const [planUtilization, setPlanUtilization] = useState<PlanUtilizationSummary | null>(null);
  const [narrative, setNarrative] = useState<AnalyticsNarrative | null>(null);

  const tenantId = activeTenantId || 'tenant-metro-chronicle';

  useEffect(() => {
    const period = AnalyticsQueryService.resolveDateRange(preset);
    const tenantData = AnalyticsQueryService.getTenantExecutiveSummary(tenantId, period);
    const planData = AnalyticsQueryService.getPlanUtilization(tenantId);
    const narData = AnalyticsNarrativeService.generateTenantNarrative(tenantData, false);

    setSummary(tenantData);
    setPlanUtilization(planData);
    setNarrative(narData);
  }, [tenantId, preset]);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-black dark:text-white tracking-tight">
              {currentTenant?.organizationName || 'Newsroom'} Analytics
            </h1>
            <Badge variant="emerald" size="sm">Tenant Workspace</Badge>
          </div>
          <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-1">
            Operational throughput, newsroom turnaround, edition fulfillment, and subscription entitlements.
          </p>
        </div>

        {/* Date Filter */}
        <div className="flex items-center gap-2 bg-white dark:bg-[#242629] border border-[#dadce0] dark:border-[#5f6368] rounded-xl px-2.5 py-1.5 self-start md:self-auto">
          <Calendar className="w-3.5 h-3.5 text-[#5f6368]" />
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as DateRangePreset)}
            className="bg-transparent text-xs font-medium text-black dark:text-white focus:outline-none pr-1 cursor-pointer"
          >
            <option value="today">Today</option>
            <option value="last_7_days">Last 7 Days</option>
            <option value="last_30_days">Last 30 Days</option>
            <option value="current_month">Current Month</option>
            <option value="quarter">Quarter (90d)</option>
          </select>
        </div>
      </div>

      {/* Narrative Highlights */}
      {narrative && (
        <div className="bg-[#f8fafd] dark:bg-[#242629] border border-[#dadce0] dark:border-[#3c4043] rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8] mb-1">
            <Zap className="w-3.5 h-3.5" />
            <span>Executive Operational Digest</span>
          </div>
          <p className="text-sm font-semibold text-black dark:text-white">{narrative.headline}</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 mt-3 pt-3 border-t border-[#e0e3e7] dark:border-[#3c4043]">
            {narrative.bullets.map((b, i) => (
              <div key={i} className="text-xs text-[#3c4043] dark:text-[#bdc1c6] flex items-start gap-1.5">
                <span className="text-[#1a73e8] font-bold">•</span>
                <span>{b}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Operational Sections */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {/* Section 1: Newsroom */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="flex items-center gap-2 text-black dark:text-white text-sm font-semibold">
                <Newspaper className="w-4 h-4 text-[#fbbc04]" />
                <span>Newsroom Operations</span>
              </div>
              <Badge variant="outline" size="sm">Factual</Badge>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Total Submissions</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">{summary?.newsroom.submissionsCount || 0}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Approved Stories</span>
                <span className="font-mono tabular-nums font-bold text-[#1e8e3e] dark:text-emerald-400">{summary?.newsroom.approvalsCount || 0}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Revision Requests</span>
                <span className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">{summary?.newsroom.revisionsCount || 0}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Editorial Turnaround</span>
                <span className="font-mono tabular-nums font-semibold text-black dark:text-white">{summary?.newsroom.averageTurnaroundHours || 0} hours</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Editions */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="flex items-center gap-2 text-black dark:text-white text-sm font-semibold">
                <BookOpen className="w-4 h-4 text-[#1a73e8]" />
                <span>Newspaper Editions</span>
              </div>
              <Badge variant="outline" size="sm">Press</Badge>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Planned Editions</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">{summary?.editions.planned || 0}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Finalized Editions</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">{summary?.editions.finalized || 0}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Published to Press</span>
                <span className="font-mono tabular-nums font-bold text-[#1a73e8] dark:text-[#8ab4f8]">{summary?.editions.published || 0}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Avg Stories / Edition</span>
                <span className="font-mono tabular-nums font-semibold text-black dark:text-white">{summary?.editions.averageStoriesPerEdition || 0}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 3: Marketplace */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="flex items-center gap-2 text-black dark:text-white text-sm font-semibold">
                <ShoppingBag className="w-4 h-4 text-[#ea4335]" />
                <span>Marketplace Syndication</span>
              </div>
              <Badge variant="outline" size="sm">Wire</Badge>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Stories Purchased</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">{summary?.marketplace.purchasesCount || 0}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Total Spend</span>
                <span className="font-mono tabular-nums font-bold text-[#1a73e8] dark:text-[#8ab4f8]">
                  ₹{summary ? (summary.marketplace.spendingMinor / 100).toFixed(2) : '0.00'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Active Licenses</span>
                <span className="font-mono tabular-nums font-semibold text-black dark:text-white">{summary?.marketplace.licensedContentCount || 0}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Pack Redemptions</span>
                <span className="font-mono tabular-nums font-semibold text-black dark:text-white">{summary?.marketplace.subscriptionRedemptionsCount || 0} units</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 4: Production */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="flex items-center gap-2 text-black dark:text-white text-sm font-semibold">
                <Printer className="w-4 h-4 text-[#1e8e3e]" />
                <span>Press &amp; Print Logistics</span>
              </div>
              <Badge variant="outline" size="sm">Night Run</Badge>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">PDFs Generated</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">{summary?.production.pdfsGenerated || 0}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Preflight Pass Rate</span>
                <span className="font-mono tabular-nums font-bold text-[#1e8e3e] dark:text-emerald-400">{summary?.production.preflightPassRate || 100}%</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Rotary Dispatches</span>
                <span className="font-mono tabular-nums font-semibold text-black dark:text-white">{summary?.production.vendorDispatchesCount || 0}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Circulation Delivery</span>
                <span className="font-mono tabular-nums font-semibold text-black dark:text-white">{summary?.production.deliveryRate || 99}%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 5: Finance & Payables */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="flex items-center gap-2 text-black dark:text-white text-sm font-semibold">
                <DollarSign className="w-4 h-4 text-[#fbbc04]" />
                <span>Financial Settlements</span>
              </div>
              <Badge variant="outline" size="sm">Ledger</Badge>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Syndication Spend</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">
                  ₹{summary ? (summary.finance.marketplaceSpendMinor / 100).toFixed(2) : '0.00'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Content Royalties</span>
                <span className="font-mono tabular-nums font-bold text-[#1e8e3e] dark:text-emerald-400">
                  ₹{summary ? (summary.finance.contentRoyaltyEarnedMinor / 100).toFixed(2) : '0.00'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Pending Payables</span>
                <span className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                  ₹{summary ? (summary.finance.pendingPayablesMinor / 100).toFixed(2) : '0.00'}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Available Balance</span>
                <span className="font-mono tabular-nums font-semibold text-black dark:text-white">
                  ₹{summary ? (summary.finance.availablePayablesMinor / 100).toFixed(2) : '0.00'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 6: Plan Quotas & Entitlements */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="flex items-center gap-2 text-black dark:text-white text-sm font-semibold">
                <Layers className="w-4 h-4 text-[#1a73e8]" />
                <span>Plan Quota Utilization</span>
              </div>
              <Badge variant="outline" size="sm">{planUtilization?.currentPlanId || 'BASIC'}</Badge>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Editions Used</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">
                  {planUtilization?.editionsUsed} / {planUtilization?.editionLimit}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Editorial Operations Used</span>
                <span className="font-mono tabular-nums font-bold text-[#1a73e8] dark:text-[#8ab4f8]">
                  {planUtilization?.aiUsed} / {planUtilization?.aiLimit}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#f1f3f4] dark:border-[#3c4043]">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">News Articles</span>
                <span className="font-mono tabular-nums font-semibold text-black dark:text-white">
                  {planUtilization?.newsProcessed} / {planUtilization?.newsProcessingLimit}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">Storage Capacity</span>
                <span className="font-mono tabular-nums font-semibold text-black dark:text-white">
                  {planUtilization?.storageUsedMb} MB / {planUtilization?.storageLimitMb} MB
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
