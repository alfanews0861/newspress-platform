/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 14 — MIS Custom Report Builder & Saved Reports
 * Enables authorized users to configure dynamic reports, group by dimensions,
 * schedule automated runs, freeze immutable report snapshots, and export sanitized data.
 */

import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  Save,
  Play,
  Calendar,
  Layers,
  Download,
  CheckCircle2,
  Clock,
  Bookmark,
  Share2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { MISReportService } from '../../services/misReportService';
import { AnalyticsExportService } from '../../services/analyticsExportService';
import { AnalyticsQueryService } from '../../services/analyticsQueryService';
import {
  SavedAnalyticsReport,
  AnalyticsReportSnapshot,
  ReportGrouping,
  ReportSchedule,
  ReportExportFormat,
  DateRangePreset,
} from '../../types/analytics';
import { Badge } from '../../components/ui/Badge';

export const MISReportBuilderPage: React.FC = () => {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const activeTenantId = currentTenant?.tenantId;
  const [selectedMetrics, setSelectedMetrics] = useState<string[]>([
    'storiesSubmitted',
    'storiesApproved',
    'editionsProduced',
  ]);
  const [selectedDimensions, setSelectedDimensions] = useState<string[]>(['desk', 'category']);
  const [grouping, setGrouping] = useState<ReportGrouping>('month');
  const [preset, setPreset] = useState<DateRangePreset>('last_30_days');
  const [reportName, setReportName] = useState<string>('Custom Newsroom Velocity MIS');
  const [schedule, setSchedule] = useState<ReportSchedule>('monthly');

  const [savedReports, setSavedReports] = useState<SavedAnalyticsReport[]>([]);
  const [snapshots, setSnapshots] = useState<AnalyticsReportSnapshot[]>([]);
  const [reportResult, setReportResult] = useState<{
    rows: Array<Record<string, any>>;
    summary: Record<string, any>;
    generatedAt: string;
  } | null>(null);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const tenantId = activeTenantId || 'tenant-metro-chronicle';

  const loadSaved = () => {
    const list = MISReportService.getSavedReports(tenantId);
    const snaps = MISReportService.getSnapshotsForTenant(tenantId);
    setSavedReports(list);
    setSnapshots(snaps);
  };

  useEffect(() => {
    loadSaved();
  }, [tenantId]);

  const handleExecute = async () => {
    const period = AnalyticsQueryService.resolveDateRange(preset);
    const result = await MISReportService.executeReport({
      tenantId,
      metricIds: selectedMetrics,
      dimensions: selectedDimensions,
      grouping,
      period,
      actorId: user?.uid || 'user-admin',
      actorName: user?.displayName || 'Alfa Admin',
    });
    setReportResult(result);
    setStatusMessage('Report generated successfully with verified operational data.');
  };

  const handleSaveReport = async () => {
    await MISReportService.saveReport({
      tenantId,
      createdBy: user?.uid || 'user-admin',
      name: reportName,
      description: `Custom report grouped by ${grouping}`,
      metricIds: selectedMetrics,
      dimensions: selectedDimensions,
      filters: [],
      grouping,
      schedule,
      recipients: ['editorial-leads@metrochronicle.press'],
      format: 'CSV',
      active: true,
    });
    loadSaved();
    setStatusMessage(`Saved report "${reportName}" to catalog.`);
  };

  const handleSnapshot = async () => {
    if (!reportResult) return;
    const period = AnalyticsQueryService.resolveDateRange(preset);
    const snap = await MISReportService.createReportSnapshot({
      tenantId,
      reportDefinitionId: 'rep_dynamic_snapshot',
      reportName,
      period,
      dataRows: reportResult.rows,
      summaryMetrics: reportResult.summary,
      createdBy: user?.uid || 'user-admin',
    });
    loadSaved();
    setStatusMessage(`Immutable snapshot frozen (#${snap.snapshotId}) with data hash ${snap.dataHash}`);
  };

  const handleExport = async (format: ReportExportFormat) => {
    if (!reportResult) return;
    const res = await AnalyticsExportService.exportReport({
      tenantId,
      reportName,
      format,
      data: reportResult.rows,
      summaryMetrics: reportResult.summary,
      actorId: user?.uid || 'user-admin',
      actorName: user?.displayName || 'Alfa Admin',
      actorRole: 'administrator',
    });
    setStatusMessage(`Exported ${res.filename} cleanly (${res.recordsCount} rows)`);
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-black dark:text-white tracking-tight">
              MIS Report Builder &amp; Saved Catalogs
            </h1>
            <Badge variant="outline" size="sm">Custom MIS</Badge>
          </div>
          <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-1">
            Build custom MIS reports, select dimensions, schedule distribution, and generate immutable audit snapshots.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleExecute}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#1a73e8] hover:bg-[#1557b0] text-white font-semibold rounded-xl text-xs transition cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Run Report</span>
          </button>
          <button
            onClick={handleSaveReport}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#242629] hover:bg-[#f8fafd] border border-[#dadce0] dark:border-[#5f6368] text-black dark:text-white font-medium rounded-xl text-xs transition cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Configuration</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#1e8e3e] dark:text-emerald-300 px-4 py-2.5 rounded-xl text-xs flex items-center justify-between">
          <span>✓ {statusMessage}</span>
          <button onClick={() => setStatusMessage(null)} className="font-semibold hover:underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {/* Builder Configuration Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Metric Selection */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs text-xs">
          <span className="text-[#5f6368] dark:text-[#9aa0a6] font-semibold uppercase tracking-wide block pb-2.5 border-b border-[#e0e3e7] dark:border-[#3c4043]">
            1. Select Operational Metrics
          </span>
          <div className="mt-3 space-y-2.5">
            {[
              { id: 'storiesSubmitted', label: 'Stories Submitted' },
              { id: 'storiesApproved', label: 'Stories Approved' },
              { id: 'editorialTurnaroundHours', label: 'Editorial Turnaround (Hours)' },
              { id: 'editionsProduced', label: 'Editions Produced' },
              { id: 'contentUtilizationRate', label: 'Content Utilization Rate (%)' },
              { id: 'productionJobs', label: 'Production Press Jobs' },
              { id: 'deliverySuccessRate', label: 'Delivery Success Rate (%)' },
              { id: 'grossMarketplaceRevenueMinor', label: 'Marketplace GMV' },
              { id: 'platformRevenueMinor', label: 'Platform Revenue' },
            ].map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-[#202124] dark:text-[#e8eaed] cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedMetrics.includes(m.id)}
                  onChange={(e) => {
                    if (e.target.checked) setSelectedMetrics([...selectedMetrics, m.id]);
                    else setSelectedMetrics(selectedMetrics.filter((id) => id !== m.id));
                  }}
                  className="rounded border-[#dadce0] text-[#1a73e8] focus:ring-[#1a73e8]"
                />
                <span>{m.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Grouping & Date Range */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs text-xs">
          <span className="text-[#5f6368] dark:text-[#9aa0a6] font-semibold uppercase tracking-wide block pb-2.5 border-b border-[#e0e3e7] dark:border-[#3c4043]">
            2. Dimensions &amp; Time Horizon
          </span>
          <div className="mt-3 space-y-3">
            <div>
              <label className="text-[#5f6368] dark:text-[#9aa0a6] font-medium block mb-1">Time Grouping:</label>
              <select
                value={grouping}
                onChange={(e) => setGrouping(e.target.value as ReportGrouping)}
                className="w-full bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#dadce0] dark:border-[#5f6368] rounded-xl p-2 text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
              >
                <option value="day">By Day</option>
                <option value="week">By Week</option>
                <option value="month">By Month</option>
                <option value="quarter">By Quarter</option>
                <option value="category">By Story Category</option>
                <option value="district">By District</option>
              </select>
            </div>

            <div>
              <label className="text-[#5f6368] dark:text-[#9aa0a6] font-medium block mb-1">Date Horizon:</label>
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as DateRangePreset)}
                className="w-full bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#dadce0] dark:border-[#5f6368] rounded-xl p-2 text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
              >
                <option value="last_7_days">Last 7 Days</option>
                <option value="last_30_days">Last 30 Days</option>
                <option value="current_month">Current Month</option>
                <option value="previous_month">Previous Month</option>
                <option value="quarter">Quarter (90d)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Schedule & Metadata */}
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs text-xs">
          <span className="text-[#5f6368] dark:text-[#9aa0a6] font-semibold uppercase tracking-wide block pb-2.5 border-b border-[#e0e3e7] dark:border-[#3c4043]">
            3. Report Definition &amp; Schedule
          </span>
          <div className="mt-3 space-y-3">
            <div>
              <label className="text-[#5f6368] dark:text-[#9aa0a6] font-medium block mb-1">Report Name:</label>
              <input
                type="text"
                value={reportName}
                onChange={(e) => setReportName(e.target.value)}
                className="w-full bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#dadce0] dark:border-[#5f6368] rounded-xl p-2 text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
              />
            </div>

            <div>
              <label className="text-[#5f6368] dark:text-[#9aa0a6] font-medium block mb-1">Automated Schedule:</label>
              <select
                value={schedule}
                onChange={(e) => setSchedule(e.target.value as ReportSchedule)}
                className="w-full bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#dadce0] dark:border-[#5f6368] rounded-xl p-2 text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
              >
                <option value="none">Manual On-Demand</option>
                <option value="daily">Daily Midnight Rollup</option>
                <option value="weekly">Weekly Monday Morning</option>
                <option value="monthly">Monthly Executive Close</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Report Execution Output */}
      {reportResult && (
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
            <div>
              <h2 className="text-sm font-semibold text-black dark:text-white">Execution Output: {reportName}</h2>
              <span className="text-xs font-mono tabular-nums text-[#5f6368] dark:text-[#9aa0a6]">Generated: {reportResult.generatedAt}</span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleExport('CSV')}
                className="px-3 py-1.5 bg-white dark:bg-[#2e3135] hover:bg-[#f8fafd] border border-[#dadce0] dark:border-[#5f6368] text-black dark:text-white font-medium rounded-lg text-xs transition cursor-pointer"
              >
                Download CSV
              </button>
              <button
                onClick={() => handleExport('PDF_JSON')}
                className="px-3 py-1.5 bg-white dark:bg-[#2e3135] hover:bg-[#f8fafd] border border-[#dadce0] dark:border-[#5f6368] text-black dark:text-white font-medium rounded-lg text-xs transition cursor-pointer"
              >
                Download JSON
              </button>
              <button
                onClick={handleSnapshot}
                className="px-3 py-1.5 bg-[#e8f0fe] hover:bg-[#d2e3fc] border border-[#aecbfa] text-[#1a73e8] font-semibold rounded-lg text-xs transition cursor-pointer"
              >
                Freeze Snapshot
              </button>
            </div>
          </div>

          <div className="overflow-x-auto mt-4">
            <table className="w-full text-left text-xs text-[#202124] dark:text-[#e8eaed]">
              <thead className="bg-[#f8fafd] dark:bg-[#2e3135] text-[11px] text-[#5f6368] dark:text-[#9aa0a6] uppercase border-b border-[#e0e3e7] dark:border-[#3c4043]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Dimension</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Stories Count</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Editions Allocation</th>
                  <th className="py-2.5 px-3 font-semibold">Period</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] font-mono tabular-nums">
                {reportResult.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#f8fafd] dark:hover:bg-[#2e3135]/60">
                    <td className="py-2.5 px-3 font-sans text-black dark:text-white font-semibold">{row.dimension}</td>
                    <td className="py-2.5 px-3 text-right">{row.storiesCount}</td>
                    <td className="py-2.5 px-3 text-right text-[#1e8e3e] dark:text-emerald-400 font-semibold">{row.editionsContribution}</td>
                    <td className="py-2.5 px-3 text-[#5f6368] dark:text-[#9aa0a6]">{row.period}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Saved Reports Catalog & Immutable Snapshots */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center gap-2 pb-2.5 border-b border-[#e0e3e7] dark:border-[#3c4043] text-xs font-semibold text-black dark:text-white">
            <Bookmark className="w-3.5 h-3.5 text-[#fbbc04]" />
            <span>Saved MIS Reports</span>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            {savedReports.map((r) => (
              <div key={r.id} className="bg-[#f8fafd] dark:bg-[#1a1c1e] p-3 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043] flex justify-between items-center gap-3">
                <div className="min-w-0">
                  <span className="font-semibold text-black dark:text-white block truncate">{r.name}</span>
                  <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] font-mono">Schedule: {r.schedule} · {r.format}</span>
                </div>
                <button
                  onClick={() => {
                    setSelectedMetrics(r.metricIds);
                    setSelectedDimensions(r.dimensions);
                    setGrouping(r.grouping);
                    setReportName(r.name);
                    handleExecute();
                  }}
                  className="text-[#1a73e8] hover:underline font-semibold text-xs cursor-pointer shrink-0"
                >
                  Load &amp; Run
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center gap-2 pb-2.5 border-b border-[#e0e3e7] dark:border-[#3c4043] text-xs font-semibold text-black dark:text-white">
            <Clock className="w-3.5 h-3.5 text-[#1a73e8]" />
            <span>Immutable Audit Snapshots</span>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            {snapshots.length === 0 ? (
              <span className="text-[#5f6368] dark:text-[#9aa0a6] text-xs block py-2">No historical snapshots frozen yet.</span>
            ) : (
              snapshots.map((s) => (
                <div key={s.snapshotId} className="bg-[#f8fafd] dark:bg-[#1a1c1e] p-3 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043] font-mono text-[11px]">
                  <span className="font-sans text-black dark:text-white font-bold block">{s.reportName}</span>
                  <div className="flex justify-between text-[#5f6368] dark:text-[#9aa0a6] mt-1 tabular-nums">
                    <span>Hash: {s.dataHash.substring(0, 16)}...</span>
                    <span>{new Date(s.generationTimestamp).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
