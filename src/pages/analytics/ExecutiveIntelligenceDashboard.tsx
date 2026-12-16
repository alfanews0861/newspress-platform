/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 14 — Executive Intelligence Dashboard
 * Route: /admin/analytics/executive
 * Cross-platform executive intelligence, growth KPIs, financial performance,
 * deterministic anomaly alerts, tenant health indicators, and grounded AI summaries.
 */

import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  DollarSign,
  Newspaper,
  Truck,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Calendar,
  Download,
  Brain,
  ShieldCheck,
  RefreshCw,
  Users,
  Layers,
  ArrowUpRight,
  Clock,
} from 'lucide-react';
import { AnalyticsQueryService } from '../../services/analyticsQueryService';
import { AnalyticsNarrativeService } from '../../services/analyticsNarrativeService';
import { AnalyticsAlertService } from '../../services/analyticsAlertService';
import { TenantHealthService } from '../../services/tenantHealthService';
import { AnalyticsExportService } from '../../services/analyticsExportService';
import {
  ExecutiveKpiSummary,
  AnalyticsNarrative,
  AnalyticsAlert,
  TenantHealthStatus,
  DateRangePreset,
} from '../../types/analytics';
import { useAuth } from '../../hooks/useAuth';
import { Badge } from '../../components/ui/Badge';

export const ExecutiveIntelligenceDashboard: React.FC = () => {
  const { user } = useAuth();
  const [preset, setPreset] = useState<DateRangePreset>('last_30_days');
  const [kpis, setKpis] = useState<ExecutiveKpiSummary | null>(null);
  const [narrative, setNarrative] = useState<AnalyticsNarrative | null>(null);
  const [alerts, setAlerts] = useState<AnalyticsAlert[]>([]);
  const [tenantHealthList, setTenantHealthList] = useState<TenantHealthStatus[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    const period = AnalyticsQueryService.resolveDateRange(preset);
    const kpiData = await AnalyticsQueryService.getExecutiveKpis(period);
    const alertData = AnalyticsAlertService.getAlerts(undefined, true);
    const healthData = await TenantHealthService.evaluateAllTenants();
    const narData = AnalyticsNarrativeService.generateExecutiveNarrative({
      kpis: kpiData,
      narrativeType: 'EXECUTIVE_SUMMARY',
      isAiAssisted: true,
    });

    setKpis(kpiData);
    setAlerts(alertData);
    setTenantHealthList(healthData);
    setNarrative(narData);
    setIsLoading(false);
  };

  useEffect(() => {
    loadData();
  }, [preset]);

  const handleResolveAlert = (alertId: string) => {
    AnalyticsAlertService.resolveAlert(alertId, user?.displayName || 'Executive Admin');
    setAlerts(AnalyticsAlertService.getAlerts(undefined, true));
  };

  const handleExport = async (format: 'CSV' | 'PDF_JSON') => {
    if (!kpis) return;
    const exportRows = [
      { metric: 'Active Tenants', value: kpis.platform.activeTenants },
      { metric: 'Marketplace GMV (INR)', value: (kpis.platform.monthlyMarketplaceGmvMinor / 100).toFixed(2) },
      { metric: 'Platform Revenue (INR)', value: (kpis.platform.platformRevenueMinor / 100).toFixed(2) },
      { metric: 'Editions Produced', value: kpis.platform.editionsProduced },
      { metric: 'Production Success Rate', value: `${kpis.platform.productionSuccessRate}%` },
      { metric: 'Delivery Success Rate', value: `${kpis.platform.deliverySuccessRate}%` },
      { metric: 'Turnaround Hours', value: `${kpis.operational.editorialTurnaroundHours}h` },
    ];

    const res = await AnalyticsExportService.exportReport({
      tenantId: 'platform_executive',
      reportName: 'Executive_Intelligence_Summary',
      format,
      data: exportRows,
      summaryMetrics: {
        generatedAt: new Date().toISOString(),
        period: kpis.period.label,
      },
      actorId: user?.uid || 'user-admin',
      actorName: user?.displayName || 'Alfa News Admin',
      actorRole: 'super_admin',
    });

    setExportNotice(`Exported ${res.filename} successfully (${res.recordsCount} records)`);
    setTimeout(() => setExportNotice(null), 4000);
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-black dark:text-white tracking-tight">
              Executive Intelligence &amp; MIS
            </h1>
            <Badge variant="amber" size="sm">Executive Overview</Badge>
            <Badge variant="outline" size="sm">Platform Admin</Badge>
          </div>
          <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-1">
            Authoritative executive analytics across all news organizations, rotary press runs, and marketplace revenue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Preset Filter */}
          <div className="flex items-center gap-1.5 bg-white dark:bg-[#242629] border border-[#dadce0] dark:border-[#5f6368] rounded-xl px-2.5 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#5f6368]" />
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as DateRangePreset)}
              className="bg-transparent text-xs font-medium text-black dark:text-white focus:outline-none pr-1 cursor-pointer"
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
              <option value="current_month">Current Month</option>
              <option value="previous_month">Previous Month</option>
              <option value="quarter">Quarter (90d)</option>
              <option value="year">Year</option>
            </select>
          </div>

          <button
            onClick={() => handleExport('CSV')}
            className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#242629] hover:bg-[#f8fafd] border border-[#dadce0] dark:border-[#5f6368] text-black dark:text-white font-medium rounded-xl text-xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => handleExport('PDF_JSON')}
            className="flex items-center gap-1.5 px-3 py-2 bg-[#1a73e8] hover:bg-[#1557b0] text-white font-semibold rounded-xl text-xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export MIS</span>
          </button>

          <button
            onClick={loadData}
            title="Refresh metrics"
            className="p-2 bg-white dark:bg-[#242629] hover:bg-[#f8fafd] border border-[#dadce0] dark:border-[#5f6368] text-[#5f6368] dark:text-[#bdc1c6] rounded-xl text-xs transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {exportNotice && (
        <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#1e8e3e] dark:text-emerald-300 px-4 py-2.5 rounded-xl text-xs flex items-center justify-between">
          <span>✓ {exportNotice}</span>
          <button onClick={() => setExportNotice(null)} className="font-semibold hover:underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {/* Freshness Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#242629] px-4 py-2.5 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043] text-xs text-[#5f6368] dark:text-[#9aa0a6]">
        <span className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#1e8e3e]" />
          <span>{kpis?.dataFreshness || 'Connecting to operational data layer...'}</span>
        </span>
        <span>Period: <strong className="text-black dark:text-white">{kpis?.period.label}</strong></span>
      </div>

      {/* Primary Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Monthly GMV</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center text-[#1e8e3e] dark:text-emerald-400">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              ₹{kpis ? ((kpis.platform.monthlyMarketplaceGmvMinor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })) : '...'}
            </span>
            <span className="text-xs font-mono tabular-nums text-[#1e8e3e] dark:text-emerald-400 font-semibold flex items-center">
              <ArrowUpRight className="w-3 h-3" /> +{kpis?.growth.purchaseGrowthRate}%
            </span>
          </div>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums mt-1">
            Platform comm: ₹{kpis ? (kpis.platform.platformRevenueMinor / 100).toFixed(2) : '...'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Editions Produced</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <Newspaper className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {kpis?.platform.editionsProduced || 0}
            </span>
            <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">editions</span>
          </div>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums mt-1">
            Readiness pass rate: <strong className="text-black dark:text-white">{kpis?.operational.editionReadinessRate}%</strong>
          </p>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Delivery Success</span>
            <div className="w-8 h-8 rounded-xl bg-[#e8f0fe] dark:bg-sky-500/10 flex items-center justify-center text-[#1a73e8] dark:text-[#8ab4f8]">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {kpis?.platform.deliverySuccessRate}%
            </span>
            <span className="text-xs font-semibold text-[#1e8e3e] dark:text-emerald-400">On Target</span>
          </div>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums mt-1">
            Reprint defect rate: {kpis?.operational.reprintRate}%
          </p>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Editorial Velocity</span>
            <div className="w-8 h-8 rounded-xl bg-[#e8f0fe] dark:bg-[#173054] flex items-center justify-center text-[#1a73e8] dark:text-[#8ab4f8]">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {kpis?.operational.editorialTurnaroundHours}h
            </span>
            <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">avg turnaround</span>
          </div>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums mt-1">
            Story approval: {kpis?.operational.storyApprovalRate}%
          </p>
        </div>
      </div>

      {/* Grounded Executive Intelligence Summary */}
      {narrative && (
        <div className="bg-white dark:bg-[#242629] border border-[#dadce0] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-[#1a73e8]" />
              <span className="text-xs font-bold tracking-wider uppercase text-[#1a73e8] dark:text-[#8ab4f8]">
                {narrative.label}
              </span>
            </div>
            <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
              Grounded strictly in verified metrics · Editorial oversight active
            </span>
          </div>

          <div className="mt-3">
            <h3 className="text-base font-bold text-black dark:text-white">{narrative.headline}</h3>
            <ul className="mt-3 space-y-2">
              {narrative.bullets.map((bullet, idx) => (
                <li key={idx} className="text-xs sm:text-sm text-[#3c4043] dark:text-[#bdc1c6] flex items-start gap-2">
                  <span className="text-[#1a73e8] font-bold mt-0.5">•</span>
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Transparent Underlying Metrics Bar */}
          <div className="mt-4 pt-3 border-t border-[#e0e3e7] dark:border-[#3c4043] flex flex-wrap gap-2.5 text-[11px] font-mono tabular-nums text-[#5f6368] dark:text-[#9aa0a6]">
            {Object.entries(narrative.groundedMetricValues).map(([k, v]) => (
              <span key={k} className="bg-[#f8fafd] dark:bg-[#1a1c1e] px-2.5 py-1 rounded-lg border border-[#e0e3e7] dark:border-[#3c4043]">
                {k}: <strong className="text-black dark:text-white">{String(v)}</strong>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Executive Alerts & Deterministic Anomalies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#fbbc04]" />
              <h2 className="text-sm font-semibold text-black dark:text-white">Active Operational Alerts</h2>
            </div>
            <Badge variant="outline" size="sm">{alerts.length} Active</Badge>
          </div>

          <div className="mt-4 space-y-3">
            {alerts.length === 0 ? (
              <div className="text-center py-6 text-xs text-[#5f6368] dark:text-[#9aa0a6] flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#1e8e3e]" />
                <span>All deterministic operational thresholds are healthy. Zero active alerts.</span>
              </div>
            ) : (
              alerts.map((alt) => (
                <div key={alt.alertId} className="bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-3.5 text-xs flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-black dark:text-white">{alt.metric}</span>
                    <Badge variant={alt.severity === 'CRITICAL' ? 'rose' : 'amber'} size="sm">
                      {alt.severity}
                    </Badge>
                  </div>
                  <p className="text-[#3c4043] dark:text-[#bdc1c6]">{alt.reason}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5f6368] dark:text-[#9aa0a6] font-mono tabular-nums pt-2 border-t border-[#e0e3e7] dark:border-[#3c4043]">
                    <span>Threshold: {alt.threshold} | Current: {alt.currentValue}</span>
                    <button
                      onClick={() => handleResolveAlert(alt.alertId)}
                      className="text-[#1a73e8] hover:underline font-sans font-semibold cursor-pointer"
                    >
                      Acknowledge &amp; Resolve
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Tenant Operational Health */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#1a73e8]" />
              <h2 className="text-sm font-semibold text-black dark:text-white">Publisher Organization Health</h2>
            </div>
            <Badge variant="outline" size="sm">Explainable Indicators</Badge>
          </div>

          <div className="mt-4 space-y-3">
            {tenantHealthList.map((th) => (
              <div key={th.tenantId} className="bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-3.5 text-xs flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-black dark:text-white truncate">{th.organizationName}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 ${
                    th.indicator === 'ACTIVE'
                      ? 'bg-emerald-50 text-[#1e8e3e] border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800'
                      : th.indicator === 'LIMIT_NEAR'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800'
                      : 'bg-red-50 text-[#d93025] border border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800'
                  }`}>
                    {th.indicator}
                  </span>
                </div>
                <p className="text-[#5f6368] dark:text-[#9aa0a6] text-xs">{th.explanation}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#5f6368] dark:text-[#9aa0a6] pt-2 border-t border-[#e0e3e7] dark:border-[#3c4043]">
                  <span>Editions: {th.metricsSnapshot.editionsCreatedThisMonth}</span>
                  <span>Limit: {th.metricsSnapshot.editionLimitUtilization}% used</span>
                  <span>Press Failures: {th.metricsSnapshot.productionFailureRate}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
