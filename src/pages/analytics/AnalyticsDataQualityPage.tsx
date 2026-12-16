/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 14 — Analytics Data Quality & Diagnostic View
 * Scans for missing dimensions, duplicate aggregations, negative impossible metrics,
 * financial mismatch warnings, and aggregation drift.
 */

import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Check,
} from 'lucide-react';
import { AnalyticsDataQualityService } from '../../services/analyticsDataQualityService';
import { AnalyticsDataQualityFinding } from '../../types/analytics';
import { Badge } from '../../components/ui/Badge';

export const AnalyticsDataQualityPage: React.FC = () => {
  const [findings, setFindings] = useState<AnalyticsDataQualityFinding[]>([]);
  const [isScanning, setIsScanning] = useState<boolean>(false);

  const runScan = () => {
    setIsScanning(true);
    setTimeout(() => {
      const results = AnalyticsDataQualityService.performDiagnosticScan();
      setFindings(results);
      setIsScanning(false);
    }, 400);
  };

  useEffect(() => {
    runScan();
  }, []);

  const handleResolve = (findingId: string) => {
    AnalyticsDataQualityService.resolveFinding(findingId);
    setFindings(AnalyticsDataQualityService.getFindings());
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-black dark:text-white tracking-tight">
              Analytics Data Quality &amp; Diagnostics
            </h1>
            <Badge variant="outline" size="sm">Audit &amp; Integrity</Badge>
          </div>
          <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-1">
            Deterministic diagnostic scanner detecting aggregation drift, negative impossible values, and ledger reconciliation warnings.
          </p>
        </div>

        <button
          onClick={runScan}
          disabled={isScanning}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#242629] hover:bg-[#f8fafd] border border-[#dadce0] dark:border-[#5f6368] text-black dark:text-white font-medium rounded-xl text-xs transition cursor-pointer self-start sm:self-auto shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#1a73e8] ${isScanning ? 'animate-spin' : ''}`} />
          <span>Run Integrity Scan</span>
        </button>
      </div>

      {/* Summary Box */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Total Findings</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">{findings.length}</span>
            <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">issues identified</span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Critical Integrity Flags</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#d93025] dark:text-red-400">
              {findings.filter((f) => f.severity === 'CRITICAL' && !f.resolved).length}
            </span>
            <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">blocking discrepancies</span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Resolved Audits</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#1e8e3e] dark:text-emerald-400">
              {findings.filter((f) => f.resolved).length}
            </span>
          </div>
        </div>
      </div>

      {/* Findings List */}
      <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
        <h2 className="text-sm font-semibold text-black dark:text-white pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
          Diagnostic Findings &amp; Drift Checks
        </h2>

        <div className="mt-4 space-y-3">
          {findings.length === 0 ? (
            <div className="text-center py-8 text-xs text-[#5f6368] dark:text-[#9aa0a6] flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#1e8e3e]" />
              <span>All data quality assertions passed cleanly. No aggregation drift or negative values detected.</span>
            </div>
          ) : (
            findings.map((f) => (
              <div
                key={f.findingId}
                className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  f.resolved
                    ? 'bg-[#f8fafd] dark:bg-[#1a1c1e] border-[#e0e3e7] dark:border-[#3c4043] opacity-70'
                    : f.severity === 'CRITICAL'
                    ? 'bg-red-50/70 dark:bg-red-950/20 border-red-200 dark:border-red-900/60'
                    : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/60'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-black dark:text-white">{f.checkType}</span>
                    <Badge variant={f.severity === 'CRITICAL' ? 'rose' : 'amber'} size="sm">
                      {f.severity}
                    </Badge>
                    {f.resolved && <Badge variant="emerald" size="sm">Resolved</Badge>}
                  </div>
                  <p className="text-[#3c4043] dark:text-[#bdc1c6] mt-1">{f.description}</p>
                  <span className="text-[11px] font-mono tabular-nums text-[#5f6368] dark:text-[#9aa0a6] block mt-1">
                    Detected: {new Date(f.detectedAt).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })}
                  </span>
                </div>

                {!f.resolved && (
                  <button
                    onClick={() => handleResolve(f.findingId)}
                    className="flex items-center gap-1 px-3 py-1.5 bg-white dark:bg-[#242629] hover:bg-[#f1f3f4] border border-[#dadce0] dark:border-[#5f6368] text-black dark:text-white font-medium rounded-lg text-xs transition cursor-pointer self-start sm:self-auto shrink-0"
                  >
                    <Check className="w-3.5 h-3.5 text-[#1e8e3e]" />
                    <span>Mark Resolved</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
