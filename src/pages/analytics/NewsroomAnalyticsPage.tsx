/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 14 — Newsroom & Originality Analytics Page
 * Displays editorial submissions, turnaround velocity, beat/desk distributions,
 * and Originality Engine data without commercial quality scoring.
 */

import React, { useState, useEffect } from 'react';
import {
  Newspaper,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Layers,
  MapPin,
  Tag,
  AlertTriangle,
  FileCheck,
} from 'lucide-react';
import { useTenant } from '../../hooks/useTenant';
import { NewsroomAnalyticsService } from '../../services/newsroomAnalyticsService';
import { NewsroomAnalyticsSummary } from '../../types/analytics';
import { Badge } from '../../components/ui/Badge';

export const NewsroomAnalyticsPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const activeTenantId = currentTenant?.tenantId;
  const [summary, setSummary] = useState<NewsroomAnalyticsSummary | null>(null);

  useEffect(() => {
    const data = NewsroomAnalyticsService.getNewsroomSummary({
      tenantId: activeTenantId,
    });
    setSummary(data);
  }, [activeTenantId]);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043]">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl sm:text-2xl font-bold text-black dark:text-white tracking-tight">
            Newsroom &amp; Originality Analytics
          </h1>
          <Badge variant="outline" size="sm">Editorial Queue &amp; Velocity</Badge>
        </div>
        <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-1">
          Detailed metrics across editorial desks, reporting beats, district coverage, and originality verification.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Submissions</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {summary?.storiesSubmitted || 0}
            </span>
            <span className="text-xs font-medium text-[#1e8e3e] dark:text-emerald-400 tabular-nums">
              {summary?.storiesApproved || 0} approved
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            Queue: {summary?.pendingEditorialQueueCount || 0} pending
          </span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Editorial Velocity</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {summary?.averageEditorialTurnaroundHours || 0}h
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">Avg submission-to-decision</span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Originality Duplicate Rate</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {summary?.originality.duplicateRate || 0}%
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">Flagged duplicate submissions</span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Evidence Backed</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#1e8e3e] dark:text-emerald-400">
              {summary?.originality.evidenceBackedRate || 0}%
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            {summary?.originality.evidenceBackedSubmissionsCount} submissions with media
          </span>
        </div>
      </div>

      {/* Distributions: Desks, Beats, Districts */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center gap-2 pb-2.5 border-b border-[#e0e3e7] dark:border-[#3c4043] text-xs font-semibold text-black dark:text-white">
            <Layers className="w-3.5 h-3.5 text-[#fbbc04]" />
            <span>Coverage by Category / Desk</span>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            {summary && Object.entries(summary.storiesByCategory).map(([cat, count]) => (
              <div key={cat} className="flex justify-between py-1 border-b border-[#f1f3f4] dark:border-[#3c4043] last:border-0">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">{cat}</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center gap-2 pb-2.5 border-b border-[#e0e3e7] dark:border-[#3c4043] text-xs font-semibold text-black dark:text-white">
            <Tag className="w-3.5 h-3.5 text-[#1a73e8]" />
            <span>Coverage by Beat</span>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            {summary && Object.entries(summary.storiesByBeat).map(([beat, count]) => (
              <div key={beat} className="flex justify-between py-1 border-b border-[#f1f3f4] dark:border-[#3c4043] last:border-0">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">{beat}</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center gap-2 pb-2.5 border-b border-[#e0e3e7] dark:border-[#3c4043] text-xs font-semibold text-black dark:text-white">
            <MapPin className="w-3.5 h-3.5 text-[#ea4335]" />
            <span>Coverage by District</span>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            {summary && Object.entries(summary.storiesByDistrict).map(([dist, count]) => (
              <div key={dist} className="flex justify-between py-1 border-b border-[#f1f3f4] dark:border-[#3c4043] last:border-0">
                <span className="text-[#5f6368] dark:text-[#9aa0a6]">{dist}</span>
                <span className="font-mono tabular-nums font-bold text-black dark:text-white">{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Originality Engine Status Counts */}
      <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
        <div className="flex items-center gap-2 pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
          <ShieldCheck className="w-4 h-4 text-[#1e8e3e]" />
          <h2 className="text-sm font-semibold text-black dark:text-white">Originality Verification Status Distribution</h2>
        </div>
        <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-2">
          Operational statistics derived from the technical fingerprinting and originality evaluation engine.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
          {summary && Object.entries(summary.originality.statusCounts).map(([status, count]) => (
            <div key={status} className="bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-3 text-xs">
              <span className="font-mono text-[#5f6368] dark:text-[#9aa0a6] block text-[11px] truncate" title={status}>
                {status}
              </span>
              <span className="text-lg font-mono tabular-nums font-bold text-black dark:text-white mt-1 block">{count}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
