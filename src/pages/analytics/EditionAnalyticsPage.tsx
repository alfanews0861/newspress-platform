/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 14 — Edition Analytics & Content Utilization Page
 * Displays edition production cycles, readiness rates, and content utilization formulas.
 */

import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  CheckCircle2,
  PieChart,
  FileText,
  Clock,
  Layers,
  ShoppingBag,
  HelpCircle,
} from 'lucide-react';
import { useTenant } from '../../hooks/useTenant';
import { EditionAnalyticsService } from '../../services/editionAnalyticsService';
import { EditionAnalyticsSummary } from '../../types/analytics';
import { Badge } from '../../components/ui/Badge';

export const EditionAnalyticsPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const activeTenantId = currentTenant?.tenantId;
  const [summary, setSummary] = useState<EditionAnalyticsSummary | null>(null);

  useEffect(() => {
    const data = EditionAnalyticsService.getEditionSummary({ tenantId: activeTenantId });
    setSummary(data);
  }, [activeTenantId]);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043]">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl sm:text-2xl font-bold text-black dark:text-white tracking-tight">
            Edition Planning &amp; Content Utilization
          </h1>
          <Badge variant="outline" size="sm">Edition Metrics</Badge>
        </div>
        <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-1">
          Newspaper edition lifecycle tracking, front-page lead usage, readiness rates, and story utilization.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Editions Published</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#1a73e8] dark:text-[#8ab4f8]">
              {summary?.editionsPublished || 0}
            </span>
            <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
              of {summary?.editionsPlanned || 0} planned
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            Finalized: {summary?.editionsFinalized || 0}
          </span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Content Utilization</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#1e8e3e] dark:text-emerald-400">
              {summary?.contentUtilization.contentUtilizationRate || 0}%
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            {summary?.contentUtilization.storiesPlacedInEditions || 0} stories placed in editions
          </span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Front-Page Lead Usage</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {summary?.frontPageLeadUsageRate || 0}%
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">A1 lead hero headline allocation</span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Readiness Pass Rate</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {summary?.editionReadinessRate || 0}%
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">Preflight constraint satisfaction</span>
        </div>
      </div>

      {/* Content Utilization Breakdown */}
      <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
          <div className="flex items-center gap-2">
            <PieChart className="w-4 h-4 text-[#1e8e3e]" />
            <h2 className="text-sm font-semibold text-black dark:text-white">Content Pool Utilization Breakdown</h2>
          </div>
          <Badge variant="outline" size="sm">Audit Formula</Badge>
        </div>

        <div className="bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-3 text-xs mt-3">
          <span className="font-mono text-[#1a73e8] dark:text-[#8ab4f8] font-bold">Calculation Definition:</span>
          <span className="font-mono text-[#202124] dark:text-[#e8eaed] ml-2">{summary?.contentUtilization.formula}</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 text-xs">
          <div className="bg-[#f8fafd] dark:bg-[#1a1c1e] p-3.5 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043]">
            <span className="text-[#5f6368] dark:text-[#9aa0a6]">Approved Stories</span>
            <span className="font-mono tabular-nums font-bold text-black dark:text-white block text-lg mt-1">
              {summary?.contentUtilization.storiesApproved || 0}
            </span>
          </div>

          <div className="bg-[#f8fafd] dark:bg-[#1a1c1e] p-3.5 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043]">
            <span className="text-[#5f6368] dark:text-[#9aa0a6]">Used in Editions</span>
            <span className="font-mono tabular-nums font-bold text-[#1e8e3e] dark:text-emerald-400 block text-lg mt-1">
              {summary?.contentUtilization.storiesPlacedInEditions || 0}
            </span>
          </div>

          <div className="bg-[#f8fafd] dark:bg-[#1a1c1e] p-3.5 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043]">
            <span className="text-[#5f6368] dark:text-[#9aa0a6]">Unused Approved</span>
            <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400 block text-lg mt-1">
              {summary?.contentUtilization.unusedApprovedStories || 0}
            </span>
          </div>

          <div className="bg-[#f8fafd] dark:bg-[#1a1c1e] p-3.5 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043]">
            <span className="text-[#5f6368] dark:text-[#9aa0a6]">Marketplace Syndicated Used</span>
            <span className="font-mono tabular-nums font-bold text-[#1a73e8] dark:text-[#8ab4f8] block text-lg mt-1">
              {summary?.contentUtilization.marketplaceStoriesUsed || 0}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
