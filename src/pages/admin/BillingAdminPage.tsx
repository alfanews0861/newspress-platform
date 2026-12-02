/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 7 — Platform Admin Billing, Commercial Margin Guard & Catalog Console
 */

import { useState, useEffect, ReactElement } from 'react';
import {
  Shield,
  Zap,
  Crown,
  Plus,
  Edit,
  RefreshCw,
  Wallet,
  AlertTriangle,
  CheckCircle2,
  Youtube,
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import {
  PlanCatalogService,
  ADDON_PACK_CATALOG,
  COMMERCIAL_UNIT_COSTS,
} from '../../services/planCatalogService';
import { getPlanGoogleTheme } from '../../config/planThemeConfig';
import { EntitlementGrantService } from '../../services/entitlementGrantService';
import { InvoiceService } from '../../services/invoiceService';
import { PlanRecord, Invoice } from '../../types/billing';
import { useAuth } from '../../hooks/useAuth';

export const BillingAdminPage = (): ReactElement => {
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<'plans' | 'grants' | 'invoices' | 'analytics'>('plans');
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [showDeprecated, setShowDeprecated] = useState(false);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selectedPlanForEdit, setSelectedPlanForEdit] = useState<PlanRecord | null>(null);
  const [editPrice, setEditPrice] = useState<number>(0);
  const [editDeskOpsLimit, setEditDeskOpsLimit] = useState<number>(0);
  const [editEditionLimit, setEditEditionLimit] = useState<number>(0);
  const [editVideoLimit, setEditVideoLimit] = useState<number>(0);
  const [showEditModal, setShowEditModal] = useState(false);

  // Promo Grant Modal state
  const [showGrantModal, setShowGrantModal] = useState(false);
  const [grantTenantId, setGrantTenantId] = useState('tenant-metro-chronicle');
  const [grantReason, setGrantReason] = useState('Partner Promotional Grant');
  const [grantDays, setGrantDays] = useState(30);

  const [notice, setNotice] = useState<string | null>(null);

  const loadAdminData = () => {
    setPlans(PlanCatalogService.getAllPlans());
    setInvoices(InvoiceService.getAllInvoices());
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const handleOpenEditPlan = (plan: PlanRecord) => {
    setSelectedPlanForEdit(plan);
    setEditPrice(plan.price);
    setEditDeskOpsLimit(plan.limits.monthlyAIUsageLimit);
    setEditEditionLimit(plan.limits.editionLimit);
    setEditVideoLimit(plan.limits.youtubeVideoLimit);
    setShowEditModal(true);
  };

  const handleSavePlanUpdates = () => {
    if (!selectedPlanForEdit) return;

    PlanCatalogService.updatePlanConfig(
      selectedPlanForEdit.planId,
      {
        price: editPrice,
        limits: {
          ...selectedPlanForEdit.limits,
          monthlyAIUsageLimit: editDeskOpsLimit,
          editionLimit: editEditionLimit,
          youtubeVideoLimit: editVideoLimit,
        },
      },
      user?.uid || 'super_admin',
      user?.displayName || 'Super Admin'
    );

    setNotice(`Updated ${selectedPlanForEdit.name} (${selectedPlanForEdit.planId}) to a new catalog version.`);
    setShowEditModal(false);
    loadAdminData();
  };

  const handleCreateGrant = () => {
    if (!grantTenantId) return;

    const startsAt = new Date().toISOString();
    const endsAt = new Date(Date.now() + grantDays * 86400 * 1000).toISOString();

    EntitlementGrantService.createGrant({
      tenantId: grantTenantId,
      source: 'PROMOTION',
      reason: grantReason,
      grantedBy: user?.uid || 'super_admin',
      startsAt,
      endsAt,
      limits: {
        monthlyAIUsageLimit: 500,
      },
    });

    setNotice(`Issued promotional grant to tenant ${grantTenantId}.`);
    setShowGrantModal(false);
    loadAdminData();
  };

  const visiblePlans = showDeprecated ? plans : plans.filter((p) => p.status === 'ACTIVE');

  const previewEditedEconomics = selectedPlanForEdit
    ? PlanCatalogService.estimatePlanUnitEconomics({
        ...selectedPlanForEdit,
        price: editPrice,
        limits: {
          ...selectedPlanForEdit.limits,
          editionLimit: editEditionLimit,
          youtubeVideoLimit: editVideoLimit,
          monthlyAIUsageLimit: editDeskOpsLimit,
        },
      })
    : null;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8 font-sans">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Platform Billing &amp; Commercial Catalog Console
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage plan versions, monitor zero-free-tier unit economics &amp; 100% margin guardrails, and review invoices.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={loadAdminData}
          className="border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
        >
          <RefreshCw className="w-4 h-4 mr-2" /> Refresh Data
        </Button>
      </div>

      {notice && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm rounded-xl flex items-center justify-between">
          <span>{notice}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setNotice(null)}
            className="border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Commercial Cost Baseline Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500 dark:text-slate-400">Fixed Monthly Overhead</div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            ₹{COMMERCIAL_UNIT_COSTS.monthlyFixedOverheadInr.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500 dark:text-slate-400">Edition PDF Ceiling Cost</div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            ₹{COMMERCIAL_UNIT_COSTS.editionPdfInr} / edition
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500 dark:text-slate-400">YouTube Video Ceiling Cost</div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            ₹{COMMERCIAL_UNIT_COSTS.youtubeVideoInr} / video
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500 dark:text-slate-400">Gateway Fee Reserve</div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {COMMERCIAL_UNIT_COSTS.razorpayFeePercent}%
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500 dark:text-slate-400">Affiliate Cap (12 mo)</div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {COMMERCIAL_UNIT_COSTS.affiliateRates.silverPercent}%–{COMMERCIAL_UNIT_COSTS.affiliateRates.platinumPercent}%
          </div>
        </div>
      </div>

      {/* Tabs Header */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-6 text-sm font-medium overflow-x-auto">
        <button
          onClick={() => setActiveTab('plans')}
          className={`pb-3 border-b-2 transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'plans'
              ? 'border-[#1a73e8] text-[#1a73e8] dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          Plan Catalog &amp; Margin Guard
        </button>

        <button
          onClick={() => setActiveTab('grants')}
          className={`pb-3 border-b-2 transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'grants'
              ? 'border-[#1a73e8] text-[#1a73e8] dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          Promotional Grants
        </button>

        <button
          onClick={() => setActiveTab('invoices')}
          className={`pb-3 border-b-2 transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'invoices'
              ? 'border-[#1a73e8] text-[#1a73e8] dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          System Invoices
        </button>

        <button
          onClick={() => setActiveTab('analytics')}
          className={`pb-3 border-b-2 transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'analytics'
              ? 'border-[#1a73e8] text-[#1a73e8] dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          Add-On Unit Economics
        </button>
      </div>

      {/* Tab 1: Plan Catalog & Commercial Margin Guard */}
      {activeTab === 'plans' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing {visiblePlans.length} catalog plans (worst-case margin computed at 100% quota usage + gateway + affiliate).
            </p>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showDeprecated}
                onChange={(e) => setShowDeprecated(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Show deprecated legacy tiers</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 items-stretch">
            {visiblePlans.map((plan) => {
              const econ = PlanCatalogService.estimatePlanUnitEconomics(plan);
              const isPaidSub = plan.price > 0;
              const isBroadcast = plan.planId === 'BROADCAST_PRO';
              const isMarginHealthy = !isPaidSub
                ? true
                : isBroadcast
                ? econ.netContributionInr > 0
                : econ.markupOnCostPercent >= 100;
              const isPayg = plan.planId === 'PAY_AS_YOU_GO';
              const theme = getPlanGoogleTheme(plan.planId);

              return (
                <Card
                  key={plan.planId}
                  className={`overflow-hidden flex flex-col justify-between p-0 border ${
                    plan.status === 'DEPRECATED'
                      ? 'opacity-70 border-dashed border-slate-300 dark:border-slate-700'
                      : `${theme.cardSurfaceClass} ${theme.cardBorderClass}`
                  }`}
                >
                  {plan.status !== 'DEPRECATED' && <div className={`h-1.5 w-full ${theme.topBarClass}`} />}
                  <div className="p-4 flex flex-col flex-1 justify-between space-y-4">
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-bold tracking-tight flex items-center gap-1.5 min-w-0 ${plan.status === 'DEPRECATED' ? 'text-slate-500 dark:text-slate-400' : theme.accentTextClass}`}>
                        {plan.planId === 'PREMIUM' ? (
                          <Crown className="w-4 h-4 shrink-0" />
                        ) : isBroadcast ? (
                          <Youtube className="w-4 h-4 shrink-0" />
                        ) : plan.planId === 'STANDARD' ? (
                          <Zap className="w-4 h-4 shrink-0" />
                        ) : isPayg ? (
                          <Wallet className="w-4 h-4 shrink-0" />
                        ) : (
                          <Shield className="w-4 h-4 shrink-0" />
                        )}
                        <span className="truncate">{plan.planId}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {plan.status !== 'ACTIVE' && (
                          <Badge variant="default">{plan.status}</Badge>
                        )}
                        <Badge variant="blue">v{plan.version}</Badge>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                        {plan.description}
                      </p>
                    </div>

                    <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                      ₹{plan.price.toLocaleString('en-IN')}{' '}
                      <span className="text-xs text-slate-600 dark:text-slate-400 font-sans font-normal">
                        {isPayg ? '/ mo (₹499 wallet)' : '/ mo'}
                      </span>
                    </div>

                    <div className={`border-t ${plan.status === 'DEPRECATED' ? 'border-slate-200 dark:border-slate-800' : theme.dividerClass} pt-3 space-y-1.5 text-xs text-slate-700 dark:text-slate-200`}>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Newspaper Editions:</span>
                        <span className="font-mono tabular-nums">
                          {plan.limits.editionLimit === -1
                            ? `₹${plan.meteredRates?.editionInr || 79}/ed`
                            : `${plan.limits.editionLimit}${plan.limits.isLifetimeCap ? ' (lifetime)' : ' / mo'}`}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">YouTube Bulletins:</span>
                        <span className="font-mono tabular-nums">
                          {plan.limits.youtubeVideoLimit === -1
                            ? `₹${plan.meteredRates?.videoInr || 39}/vid`
                            : `${plan.limits.youtubeVideoLimit}${plan.limits.isLifetimeCap ? ' (lifetime)' : ' / mo'}`}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Editorial Desk Ops:</span>
                        <span className="font-mono tabular-nums">
                          {plan.limits.monthlyAIUsageLimit === -1
                            ? `₹${plan.meteredRates?.editorialOpInr || 3}/op`
                            : `${plan.limits.monthlyAIUsageLimit} ops`}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Staff / Reporters:</span>
                        <span className="font-mono tabular-nums">
                          {plan.limits.staffMemberLimit} / {plan.limits.reporterLimit}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Storage:</span>
                        <span className="font-mono tabular-nums">
                          {plan.limits.storageLimitMb >= 1000
                            ? `${Math.round(plan.limits.storageLimitMb / 1000)} GB`
                            : `${plan.limits.storageLimitMb} MB`}
                        </span>
                      </div>
                    </div>

                    {/* Commercial Margin Guard Box */}
                    <div
                      className={`p-3 rounded-lg border text-[11px] space-y-1 ${
                        isPaidSub && !isMarginHealthy
                          ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                          : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span className="flex items-center gap-1">
                          {isPaidSub && !isMarginHealthy ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                          Margin Guard
                        </span>
                        <span className="font-mono tabular-nums">
                          {isPaidSub
                            ? `${econ.markupOnCostPercent}% on cost`
                            : isPayg
                            ? '178%–216% on cost'
                            : 'Controlled CAC'}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>Worst-case direct cost:</span>
                        <span className="font-mono">
                          {isPayg
                            ? '₹25/ed · ₹14/vid'
                            : `₹${econ.totalDirectCostInr.toLocaleString('en-IN')}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <Button
                    onClick={() => handleOpenEditPlan(plan)}
                    variant="outline"
                    className={`w-full whitespace-nowrap ${
                      plan.status === 'DEPRECATED'
                        ? 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        : theme.buttonOutlineClass
                    }`}
                  >
                    <Edit className="w-3.5 h-3.5 mr-2" /> Configure Version
                  </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 2: Promotional Grants */}
      {activeTab === 'grants' && (
        <Card className="p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Promotional &amp; Administrative Grants
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Issue temporary entitlement overrides or bonus usage quotas to specific publication workspaces.
              </p>
            </div>
            <Button onClick={() => setShowGrantModal(true)} className="bg-[#1a73e8] hover:bg-[#1557b0] text-white">
              <Plus className="w-4 h-4 mr-2" /> Issue Grant
            </Button>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-600 dark:text-slate-400">
            Promotional grants dynamically augment tenant entitlement snapshots for the specified duration with full audit logging.
          </div>
        </Card>
      )}

      {/* Tab 3: System Invoices */}
      {activeTab === 'invoices' && (
        <Card className="p-6 space-y-4">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Global Invoice Ledger</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All subscription, prepaid wallet, and add-on pack tax invoices generated across the platform.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
              <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3">Invoice #</th>
                  <th className="p-3">Tenant ID</th>
                  <th className="p-3">Provider</th>
                  <th className="p-3">Subtotal</th>
                  <th className="p-3">GST (18%)</th>
                  <th className="p-3">Total</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-4 text-center text-slate-400 dark:text-slate-500">
                      No invoices recorded yet.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => (
                    <tr key={inv.invoiceId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="p-3 font-mono text-slate-900 dark:text-slate-200">{inv.invoiceNumber}</td>
                      <td className="p-3">{inv.tenantId}</td>
                      <td className="p-3 uppercase font-mono text-slate-500 dark:text-slate-400">{inv.provider}</td>
                      <td className="p-3 font-mono tabular-nums">₹{inv.subtotal.toLocaleString('en-IN')}</td>
                      <td className="p-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        ₹{inv.tax.toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-bold">
                        ₹{inv.total.toLocaleString('en-IN')}
                      </td>
                      <td className="p-3">
                        <Badge variant={inv.status === 'PAID' ? 'emerald' : 'blue'}>{inv.status}</Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Tab 4: Add-On Unit Economics */}
      {activeTab === 'analytics' && (
        <Card className="p-6 space-y-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Modular Add-On Packs — Unit Economics Audit
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Verified commercial worst-case costs (paid APIs + compute + egress + 2.5% Razorpay + 10% affiliate reserve).
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
              <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3">Pack</th>
                  <th className="p-3">Allowance Added</th>
                  <th className="p-3">Price (Excl. GST)</th>
                  <th className="p-3">Worst-Case Direct Cost</th>
                  <th className="p-3">Net Contribution</th>
                  <th className="p-3">Margin on Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ADDON_PACK_CATALOG.map((pack) => {
                  const contribution = pack.priceInr - pack.estimatedDirectCostInr;
                  const marginPct = Math.round((contribution / pack.estimatedDirectCostInr) * 100);
                  return (
                    <tr key={pack.packId}>
                      <td className="p-3 font-semibold text-slate-900 dark:text-white">{pack.name}</td>
                      <td className="p-3 tabular-nums">{pack.allowanceSummary}</td>
                      <td className="p-3 font-mono tabular-nums font-semibold">
                        ₹{pack.priceInr.toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 font-mono tabular-nums text-slate-500">
                        ₹{pack.estimatedDirectCostInr.toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        ₹{contribution.toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                        {marginPct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Edit Plan Modal with Live Margin Guard */}
      {showEditModal && selectedPlanForEdit && (
        <Modal
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          title={`Configure ${selectedPlanForEdit.name} (${selectedPlanForEdit.planId})`}
        >
          <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Monthly Price (INR excl. GST):</label>
                <input
                  type="number"
                  value={editPrice}
                  onChange={(e) => setEditPrice(Number(e.target.value))}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2.5 rounded-lg text-slate-900 dark:text-white font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Newspaper Edition Limit (-1 metered):</label>
                <input
                  type="number"
                  value={editEditionLimit}
                  onChange={(e) => setEditEditionLimit(Number(e.target.value))}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2.5 rounded-lg text-slate-900 dark:text-white font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">YouTube Video Limit (-1 metered):</label>
                <input
                  type="number"
                  value={editVideoLimit}
                  onChange={(e) => setEditVideoLimit(Number(e.target.value))}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2.5 rounded-lg text-slate-900 dark:text-white font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Editorial Desk Ops Limit (-1 metered):</label>
                <input
                  type="number"
                  value={editDeskOpsLimit}
                  onChange={(e) => setEditDeskOpsLimit(Number(e.target.value))}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2.5 rounded-lg text-slate-900 dark:text-white font-mono tabular-nums"
                />
              </div>
            </div>

            {previewEditedEconomics && editPrice > 0 && (
              <div
                className={`p-3.5 rounded-xl border space-y-1.5 ${
                  previewEditedEconomics.markupOnCostPercent < 100
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                }`}
              >
                <div className="flex justify-between font-semibold">
                  <span>Live Margin Guard (100% Quota Usage):</span>
                  <span className="font-mono tabular-nums">
                    {previewEditedEconomics.markupOnCostPercent}% on cost
                  </span>
                </div>
                <div className="flex justify-between tabular-nums">
                  <span>Worst-Case Direct Cost (Cloud + Gateway + Affiliate):</span>
                  <span className="font-mono">
                    ₹{previewEditedEconomics.totalDirectCostInr.toLocaleString('en-IN')}
                  </span>
                </div>
                {previewEditedEconomics.markupOnCostPercent < 100 && (
                  <p className="text-[11px] font-medium pt-1">
                    Warning: Margin is below the 100% commercial threshold. Increase price or adjust quotas.
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <Button variant="outline" onClick={() => setShowEditModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleSavePlanUpdates} className="bg-[#1a73e8] hover:bg-[#1557b0] text-white">
                Save New Version
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Grant Modal */}
      {showGrantModal && (
        <Modal
          isOpen={showGrantModal}
          onClose={() => setShowGrantModal(false)}
          title="Issue Administrative Promotional Grant"
        >
          <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300">
            <div>
              <label className="block font-semibold mb-1">Target Tenant ID:</label>
              <input
                type="text"
                value={grantTenantId}
                onChange={(e) => setGrantTenantId(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2.5 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Grant Reason:</label>
              <input
                type="text"
                value={grantReason}
                onChange={(e) => setGrantReason(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2.5 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Duration (Days):</label>
              <input
                type="number"
                value={grantDays}
                onChange={(e) => setGrantDays(Number(e.target.value))}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2.5 rounded-lg text-slate-900 dark:text-white font-mono"
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <Button variant="outline" onClick={() => setShowGrantModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreateGrant} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                Issue Grant
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
