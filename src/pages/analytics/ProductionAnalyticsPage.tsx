/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 14 — Production, Print Vendor & Regional Analytics Page
 * Displays Night Production throughput, rotary vendor SLAs, and regional fulfillment.
 */

import React, { useState, useEffect } from 'react';
import {
  Printer,
  Truck,
  CheckCircle2,
  Clock,
  Building2,
  MapPin,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { useTenant } from '../../hooks/useTenant';
import { ProductionAnalyticsService } from '../../services/productionAnalyticsService';
import {
  ProductionAnalyticsSummary,
  PrintVendorAnalyticsSummary,
  RegionalAnalyticsSummary,
} from '../../types/analytics';
import { Badge } from '../../components/ui/Badge';

export const ProductionAnalyticsPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const activeTenantId = currentTenant?.tenantId;
  const [productionSummary, setProductionSummary] = useState<ProductionAnalyticsSummary | null>(null);
  const [vendors, setVendors] = useState<PrintVendorAnalyticsSummary[]>([]);
  const [regions, setRegions] = useState<RegionalAnalyticsSummary[]>([]);

  useEffect(() => {
    const prod = ProductionAnalyticsService.getProductionSummary({ tenantId: activeTenantId });
    const vList = ProductionAnalyticsService.getVendorAnalytics(activeTenantId);
    const rList = ProductionAnalyticsService.getRegionalAnalytics(activeTenantId);

    setProductionSummary(prod);
    setVendors(vList);
    setRegions(rList);
  }, [activeTenantId]);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043]">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl sm:text-2xl font-bold text-black dark:text-white tracking-tight">
            Production, Press &amp; Distribution Operations
          </h1>
          <Badge variant="outline" size="sm">Press Operations</Badge>
        </div>
        <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-1">
          Night Press render queues, preflight pass rates, rotary printing facilities, and regional fulfillment.
        </p>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Preflight Pass Rate</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#1e8e3e] dark:text-emerald-400">
              {productionSummary?.preflightPassRate || 0}%
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            Failure: {productionSummary?.preflightFailureRate}%
          </span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Vendor Ack Time</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {productionSummary?.averageVendorAcknowledgementMinutes || 0}m
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            Dispatch success: {productionSummary?.vendorDispatchSuccessRate}%
          </span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Delivery Fulfillment</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#1a73e8] dark:text-[#8ab4f8]">
              {productionSummary?.deliverySuccessRate || 0}%
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            Copies: {productionSummary?.totalCopiesDelivered.toLocaleString()} delivered
          </span>
        </div>

        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6]">Press Reprint Rate</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-black dark:text-white">
              {productionSummary?.reprintRate || 0}%
            </span>
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            Wastage copies: {productionSummary?.totalCopiesWasted.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Print Vendor Operational KPIs */}
      <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#fbbc04]" />
            <h2 className="text-sm font-semibold text-black dark:text-white">Rotary Print Vendor Performance &amp; SLA Tracking</h2>
          </div>
          <Badge variant="outline" size="sm">Measurable KPIs Only</Badge>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-[#202124] dark:text-[#e8eaed]">
            <thead className="bg-[#f8fafd] dark:bg-[#2e3135] text-[11px] text-[#5f6368] dark:text-[#9aa0a6] uppercase border-b border-[#e0e3e7] dark:border-[#3c4043]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Vendor Name</th>
                <th className="py-2.5 px-3 font-semibold text-right">Jobs Assigned</th>
                <th className="py-2.5 px-3 font-semibold text-right">Accepted</th>
                <th className="py-2.5 px-3 font-semibold text-right">Avg Ack (min)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Avg Completion (min)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Reprints</th>
                <th className="py-2.5 px-3 font-semibold text-right">Delivery Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] font-mono tabular-nums">
              {vendors.map((v) => (
                <tr key={v.vendorId} className="hover:bg-[#f8fafd] dark:hover:bg-[#2e3135]/60">
                  <td className="py-2.5 px-3 font-sans font-semibold text-black dark:text-white">{v.vendorName}</td>
                  <td className="py-2.5 px-3 text-right">{v.assignedJobs}</td>
                  <td className="py-2.5 px-3 text-right text-[#1e8e3e] dark:text-emerald-400 font-semibold">{v.acceptedJobs}</td>
                  <td className="py-2.5 px-3 text-right">{v.averageAcknowledgementMinutes}m</td>
                  <td className="py-2.5 px-3 text-right">{v.averagePrintCompletionMinutes}m</td>
                  <td className="py-2.5 px-3 text-right text-amber-700 dark:text-amber-400">{v.reprintsCount}</td>
                  <td className="py-2.5 px-3 text-right text-[#1a73e8] dark:text-[#8ab4f8] font-semibold">{v.deliverySuccessRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Regional Distribution & Circulation */}
      <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e0e3e7] dark:border-[#3c4043]">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#1a73e8]" />
            <h2 className="text-sm font-semibold text-black dark:text-white">Regional Distribution &amp; Circulation Fulfillment</h2>
          </div>
          <Badge variant="outline" size="sm">Regional Tracking</Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
          {regions.map((r) => (
            <div key={r.regionId} className="bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-black dark:text-white">{r.regionName}</span>
                <span className="font-mono tabular-nums text-[#1e8e3e] dark:text-emerald-400 font-bold">{r.fulfillmentRate}%</span>
              </div>
              <div className="mt-2.5 space-y-1 text-[#5f6368] dark:text-[#9aa0a6] font-mono tabular-nums text-[11px]">
                <div className="flex justify-between">
                  <span>Planned Print:</span>
                  <span>{r.printQuantity.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivered:</span>
                  <span className="text-black dark:text-white font-semibold">{r.deliveredQuantity.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Wastage:</span>
                  <span className="text-amber-700 dark:text-amber-400">{r.wastageQuantity.toLocaleString()}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
