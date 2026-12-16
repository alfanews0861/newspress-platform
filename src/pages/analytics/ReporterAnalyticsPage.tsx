/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 14 — Reporter Analytics & Productivity Page
 * Displays factual, operational metrics for reporters.
 * Strictly avoids subjective rankings or editorial quality bias.
 */

import React, { useState, useEffect } from 'react';
import {
  FileText,
  CheckCircle2,
  Clock,
  Coins,
  ArrowUpRight,
  TrendingUp,
  AlertCircle,
  HelpCircle,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { ReporterAnalyticsService } from '../../services/reporterAnalyticsService';
import { ReporterAnalyticsSummary } from '../../types/analytics';
import { Badge } from '../../components/ui/Badge';

export const ReporterAnalyticsPage: React.FC = () => {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const activeTenantId = currentTenant?.tenantId;
  const [reporterId, setReporterId] = useState<string>('rep_sofia_chen');
  const [summary, setSummary] = useState<ReporterAnalyticsSummary | null>(null);

  useEffect(() => {
    const data = ReporterAnalyticsService.getReporterSummary(reporterId, activeTenantId);
    setSummary(data);
  }, [reporterId, activeTenantId]);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-black dark:text-white tracking-tight">
              Reporter Operational Analytics
            </h1>
            <Badge variant="outline" size="sm">Factual Productivity</Badge>
          </div>
          <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-1">
            Factual performance records, turnaround times, syndicated earnings, and verified formulas.
          </p>
        </div>

        {/* Reporter Selector */}
        <div className="flex items-center gap-2">
          <label className="text-xs text-[#5f6368] dark:text-[#9aa0a6] font-medium">Reporter:</label>
          <select
            value={reporterId}
            onChange={(e) => setReporterId(e.target.value)}
            className="bg-white dark:bg-[#242629] border border-[#dadce0] dark:border-[#5f6368] text-xs text-black dark:text-white rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
          >
            <option value="rep_sofia_chen">Sofia Chen (Investigative)</option>
            <option value="rep_marcus_vance">Marcus Vance (Crime &amp; City Hall)</option>
            <option value="rep_elena_vance">Elena Vance (Senior Bureau)</option>
            <option value="rep_david_okafor">David Okafor (Freelance Wire)</option>
          </select>
        </div>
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
            Approval rate: {summary?.productivity.approvalRate}%
          </span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Assignments</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {summary?.assignmentsReceived || 0}
            </span>
            <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
              {summary?.assignmentsCompleted || 0} completed
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            On-time rate: {summary?.productivity.onTimeSubmissionRate}%
          </span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Avg Turnaround</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {summary?.productivity.averageSubmissionTurnaroundHours || 0}h
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            Revisions: {summary?.productivity.revisionRequestRate}%
          </span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Total Royalties</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#1e8e3e] dark:text-emerald-400">
              ₹{summary ? (summary.reporterEarningsMinor / 100).toFixed(2) : '0.00'}
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            Available: ₹{summary ? (summary.availableEarningsMinor / 100).toFixed(2) : '0.00'}
          </span>
        </div>
      </div>

      {/* Transparent Formula Registry */}
      <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
        <div className="flex items-center gap-2 pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
          <ShieldCheck className="w-4 h-4 text-[#1a73e8]" />
          <h2 className="text-sm font-semibold text-black dark:text-white">Transparent Productivity Metric Definitions</h2>
        </div>
        <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-2">
          NewsPress enforces strict transparency: formulas are published openly to prevent subjective editorial bias.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          {summary && Object.entries(summary.formulaDefinitions).map(([metricKey, formula]) => (
            <div key={metricKey} className="bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-3 text-xs">
              <span className="font-mono font-bold text-[#1a73e8] dark:text-[#8ab4f8] block">{metricKey}</span>
              <span className="font-mono text-[#5f6368] dark:text-[#9aa0a6] mt-1 block">{formula}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
