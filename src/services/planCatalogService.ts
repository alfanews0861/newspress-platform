/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 7 — Central Plan Catalog Service
 */

import {
  PlanRecord,
  PlanVersion,
  PublishingPlanId,
  AddOnPack,
  AddOnPackId,
} from '../types/billing';
import { AuditService } from './auditService';

/**
 * Commercial Paid-Rate Unit Cost Assumptions (Zero Free Quota Assumed, ₹86/USD)
 * Includes 30–35% peak/retry buffer across API, FFmpeg Cloud Run, Storage Egress & Firestore.
 */
export const COMMERCIAL_UNIT_COSTS = {
  editionPdfInr: 15, // Server PDF compilation + 6 smart focal crops + fillers + egress
  youtubeVideoInr: 14, // Verified 5-min 1080p server cost (draft + 24kHz TTS + asia-south1 FFmpeg + 35% retry buffer)
  editorialOpInr: 0.6, // Paid language model tokens + fact integrity check
  storagePerGbMonthInr: 3.2, // Cloud Storage + Firestore + wire bandwidth allocation
  razorpayFeePercent: 2.5, // 2.0% + 18% GST on gateway fee + blended buffer
  monthlyFixedOverheadInr: 200000, // Lean setup: base cloud + maintenance + core dev + office
  affiliateRates: {
    silverPercent: 15, // 1–10 active paid referrals (first 12 billing cycles)
    goldPercent: 18, // 11–25 active paid referrals (first 12 billing cycles)
    platinumPercent: 20, // 26+ active paid referrals (first 12 billing cycles)
    paygAndAddonPercent: 10, // Prepaid wallet recharges & add-on packs (first 12 months)
    maxRecurringMonths: 12,
  },
} as const;

export const ADDON_PACK_CATALOG: AddOnPack[] = [
  {
    packId: 'EXTRA_PRINT_15',
    name: 'Extra Print Pack',
    tagline: 'Add 15 press-ready newspaper edition compilations to your current cycle.',
    priceInr: 999,
    billingType: 'ONE_TIME',
    estimatedDirectCostInr: 350,
    allowanceSummary: '+15 Newspaper Print Editions',
    limitIncrements: {
      editionLimit: 15,
    },
  },
  {
    packId: 'EXTRA_BROADCAST_15',
    name: 'Extra Broadcast Pack',
    tagline: 'Add 15 Full HD 1080p YouTube news bulletins with 24kHz studio voice-over.',
    priceInr: 499,
    billingType: 'ONE_TIME',
    estimatedDirectCostInr: 272,
    allowanceSummary: '+15 YouTube News Bulletins',
    limitIncrements: {
      youtubeVideoLimit: 15,
    },
  },
  {
    packId: 'EXTRA_EDITORIAL_500',
    name: 'Extra Editorial Desk Pack',
    tagline: 'Add 500 headline lab, summary, and copy-fitting operations.',
    priceInr: 799,
    billingType: 'ONE_TIME',
    estimatedDirectCostInr: 400,
    allowanceSummary: '+500 Editorial Desk Operations',
    limitIncrements: {
      monthlyAIUsageLimit: 500,
    },
  },
  {
    packId: 'EXTRA_TEAM_STORAGE',
    name: 'Extra Team & Storage Pack',
    tagline: 'Expand your bureau with 10 additional reporter seats and 25 GB archive storage.',
    priceInr: 799,
    billingType: 'MONTHLY',
    estimatedDirectCostInr: 220,
    allowanceSummary: '+10 Reporters · +25 GB Storage',
    limitIncrements: {
      reporterLimit: 10,
      storageLimitMb: 25000,
    },
  },
];

export const DEFAULT_PLAN_CONFIGS: Record<PublishingPlanId, PlanRecord> = {
  BASIC: {
    planId: 'BASIC',
    version: 2,
    name: 'Free Trial',
    audienceLabel: 'Evaluate Before Subscribing',
    description:
      'One-time evaluation workspace strictly capped at 2 press-ready newspaper editions and 2 YouTube news bulletins (never resets).',
    status: 'ACTIVE',
    billingInterval: 'MONTHLY',
    currency: 'INR',
    price: 0,
    annualMonthlyPrice: 0,
    trialDays: 14,
    estimatedMaxDirectCostInr: 70,
    highlights: [
      '2 Newspaper Print Editions (Lifetime trial cap)',
      '2 YouTube News Bulletins (1080p + 24kHz studio audio)',
      '20 Editorial Desk Operations (Headline Lab & Copy-Fit)',
      '2 Staff · 3 Reporters · 500 MB Storage · 14-day window',
    ],
    limits: {
      staffMemberLimit: 2,
      reporterLimit: 3,
      editionLimit: 2,
      youtubeVideoLimit: 2,
      monthlyNewsProcessingLimit: 40,
      monthlyAIUsageLimit: 20,
      storageLimitMb: 500,
      imageProcessingLimit: 12,
      isLifetimeCap: true,
    },
    features: {
      aiTier: 'NONE',
      generativeAiAllowed: false,
      marketplaceAccess: false,
      newspaperGeneration: true,
      printPdfGeneration: true,
      digitalPdfGeneration: true,
      customBranding: false,
      headlineAssistant: true,
      summaryGeneration: true,
      copyFittingSuggestions: true,
      copyRestructuring: false,
      captionAssistance: false,
      sectionClassification: true,
      prioritySuggestions: true,
      intelligentPhotoSelection: false,
      imageEnhancement: false,
      supportLevel: 'COMMUNITY',
      priorityLevel: 'NORMAL',
    },
    createdAt: '2026-11-30T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  },
  PAY_AS_YOU_GO: {
    planId: 'PAY_AS_YOU_GO',
    version: 2,
    name: 'Pay As You Go',
    audienceLabel: 'Weekly Press & Indie Channels',
    description:
      'Zero monthly commitment with a ₹499 minimum prepaid UPI wallet. Pay only for each press-ready edition PDF, broadcast video, or desk operation you run.',
    status: 'ACTIVE',
    billingInterval: 'MONTHLY',
    currency: 'INR',
    price: 0,
    annualMonthlyPrice: 0,
    trialDays: 0,
    meteredRates: {
      editionInr: 79,
      videoInr: 39,
      editorialOpInr: 3,
      minWalletTopUpInr: 499,
    },
    estimatedMaxDirectCostInr: 0,
    highlights: [
      '₹499 minimum prepaid wallet recharge (valid 12 months)',
      '₹79 per Multi-Script Newspaper Edition PDF',
      '₹39 per 1080p YouTube News Bulletin (24kHz studio audio)',
      '₹3 per Editorial Desk Operation · 3 Staff · 10 Reporters · 3 GB',
    ],
    limits: {
      staffMemberLimit: 3,
      reporterLimit: 10,
      editionLimit: -1, // Metered from prepaid wallet
      youtubeVideoLimit: -1, // Metered from prepaid wallet
      monthlyNewsProcessingLimit: 9999,
      monthlyAIUsageLimit: -1, // Metered from prepaid wallet
      storageLimitMb: 3000,
      imageProcessingLimit: 500,
    },
    features: {
      aiTier: 'ADVANCED',
      generativeAiAllowed: true,
      marketplaceAccess: true,
      newspaperGeneration: true,
      printPdfGeneration: true,
      digitalPdfGeneration: true,
      customBranding: true,
      headlineAssistant: true,
      summaryGeneration: true,
      copyFittingSuggestions: true,
      copyRestructuring: true,
      captionAssistance: true,
      sectionClassification: true,
      prioritySuggestions: true,
      intelligentPhotoSelection: true,
      imageEnhancement: true,
      supportLevel: 'STANDARD',
      priorityLevel: 'NORMAL',
    },
    createdAt: '2026-11-30T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  },
  STANDARD: {
    planId: 'STANDARD',
    version: 2,
    name: 'Newsroom Pro',
    audienceLabel: 'Most Popular · Daily Local Papers',
    description:
      'Built for daily district newspapers and active regional YouTube newsrooms. Full 30-day print edition allowance, 20 broadcast bulletins, and verified wire access.',
    status: 'ACTIVE',
    billingInterval: 'MONTHLY',
    currency: 'INR',
    price: 2999,
    annualMonthlyPrice: 2499,
    trialDays: 0,
    estimatedMaxDirectCostInr: 1423,
    highlights: [
      '30 Multi-Script Newspaper Editions / month (1 daily)',
      '20 YouTube News Bulletins / month (1080p + 24kHz audio)',
      '200 Editorial Desk Operations / month + Fact Guard',
      '5 Staff · 15 Reporters · 15 GB Storage · Wire & Marketplace',
    ],
    limits: {
      staffMemberLimit: 5,
      reporterLimit: 15,
      editionLimit: 30,
      youtubeVideoLimit: 20,
      monthlyNewsProcessingLimit: 600,
      monthlyAIUsageLimit: 200,
      storageLimitMb: 15000,
      imageProcessingLimit: 180,
    },
    features: {
      aiTier: 'LIGHT',
      generativeAiAllowed: true,
      marketplaceAccess: true,
      newspaperGeneration: true,
      printPdfGeneration: true,
      digitalPdfGeneration: true,
      customBranding: true,
      headlineAssistant: true,
      summaryGeneration: true,
      copyFittingSuggestions: true,
      copyRestructuring: false,
      captionAssistance: false,
      sectionClassification: true,
      prioritySuggestions: true,
      intelligentPhotoSelection: false,
      imageEnhancement: false,
      supportLevel: 'STANDARD',
      priorityLevel: 'NORMAL',
    },
    createdAt: '2026-11-30T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  },
  BROADCAST_PRO: {
    planId: 'BROADCAST_PRO',
    version: 2,
    name: 'Broadcast Pro',
    audienceLabel: 'YouTube Channels & Digital TV',
    description:
      'Built for YouTube-first news channels and digital media houses publishing daily video bulletins without daily newspaper layout, plus 4 weekly newspaper editions.',
    status: 'ACTIVE',
    billingInterval: 'MONTHLY',
    currency: 'INR',
    price: 3499,
    annualMonthlyPrice: 2999,
    featured: true,
    trialDays: 0,
    estimatedMaxDirectCostInr: 2612,
    highlights: [
      '120 YouTube News Bulletins / month (1080p + 24kHz audio)',
      '4 Weekly Newspaper Editions / month (1 every week)',
      '300 Editorial Desk Operations / month + Fact Guard',
      '8 Staff · 25 Reporters · 25 GB Storage · Priority Broadcast Queue',
    ],
    limits: {
      staffMemberLimit: 8,
      reporterLimit: 25,
      editionLimit: 4,
      youtubeVideoLimit: 120,
      monthlyNewsProcessingLimit: 1200,
      monthlyAIUsageLimit: 300,
      storageLimitMb: 25000,
      imageProcessingLimit: 300,
    },
    features: {
      aiTier: 'ADVANCED',
      generativeAiAllowed: true,
      marketplaceAccess: true,
      newspaperGeneration: true,
      printPdfGeneration: true,
      digitalPdfGeneration: true,
      customBranding: true,
      headlineAssistant: true,
      summaryGeneration: true,
      copyFittingSuggestions: true,
      copyRestructuring: true,
      captionAssistance: true,
      sectionClassification: true,
      prioritySuggestions: true,
      intelligentPhotoSelection: true,
      imageEnhancement: true,
      supportLevel: 'PRIORITY',
      priorityLevel: 'HIGH',
    },
    createdAt: '2026-11-30T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  },
  PREMIUM: {
    planId: 'PREMIUM',
    version: 2,
    name: 'Media House Max',
    audienceLabel: 'Multi-Edition Dailies & TV Networks',
    description:
      'High-output publishing and broadcast suite for multi-district dailies and daily YouTube news networks with priority broadcast queue and full copy desk.',
    status: 'ACTIVE',
    billingInterval: 'MONTHLY',
    currency: 'INR',
    price: 9999,
    annualMonthlyPrice: 8499,
    trialDays: 0,
    estimatedMaxDirectCostInr: 4792,
    highlights: [
      '90 Multi-Script Newspaper Editions / month (up to 3 dailies)',
      '60 YouTube News Bulletins / month (2 daily broadcasts)',
      '600 Editorial Desk Operations + Photo Diagnostics & Restructuring',
      '25 Staff · 60 Reporters · 60 GB Storage · Priority Broadcast Queue',
    ],
    limits: {
      staffMemberLimit: 25,
      reporterLimit: 60,
      editionLimit: 90,
      youtubeVideoLimit: 60,
      monthlyNewsProcessingLimit: 2500,
      monthlyAIUsageLimit: 600,
      storageLimitMb: 60000,
      imageProcessingLimit: 600,
    },
    features: {
      aiTier: 'ADVANCED',
      generativeAiAllowed: true,
      marketplaceAccess: true,
      newspaperGeneration: true,
      printPdfGeneration: true,
      digitalPdfGeneration: true,
      customBranding: true,
      headlineAssistant: true,
      summaryGeneration: true,
      copyFittingSuggestions: true,
      copyRestructuring: true,
      captionAssistance: true,
      sectionClassification: true,
      prioritySuggestions: true,
      intelligentPhotoSelection: true,
      imageEnhancement: true,
      supportLevel: 'PRIORITY',
      priorityLevel: 'HIGH',
    },
    createdAt: '2026-11-30T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  },
  CREATOR: {
    planId: 'CREATOR',
    version: 2,
    name: 'Legacy Creator Plan (Deprecated)',
    audienceLabel: 'Superseded by Newsroom Pro + Broadcast Add-On',
    description:
      'Retired legacy plan retained only for historical invoice lookups. New subscriptions use Newsroom Pro or Pay As You Go.',
    status: 'DEPRECATED',
    billingInterval: 'MONTHLY',
    currency: 'INR',
    price: 2999,
    annualMonthlyPrice: 2499,
    trialDays: 0,
    estimatedMaxDirectCostInr: 1423,
    limits: {
      staffMemberLimit: 5,
      reporterLimit: 15,
      editionLimit: 30,
      youtubeVideoLimit: 20,
      monthlyNewsProcessingLimit: 600,
      monthlyAIUsageLimit: 200,
      storageLimitMb: 15000,
      imageProcessingLimit: 180,
    },
    features: {
      aiTier: 'LIGHT',
      generativeAiAllowed: true,
      marketplaceAccess: true,
      newspaperGeneration: true,
      printPdfGeneration: true,
      digitalPdfGeneration: true,
      customBranding: true,
      headlineAssistant: true,
      summaryGeneration: true,
      copyFittingSuggestions: true,
      copyRestructuring: false,
      captionAssistance: false,
      sectionClassification: true,
      prioritySuggestions: true,
      intelligentPhotoSelection: false,
      imageEnhancement: false,
      supportLevel: 'STANDARD',
      priorityLevel: 'NORMAL',
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  },
  ENTERPRISE: {
    planId: 'ENTERPRISE',
    version: 2,
    name: 'Legacy Enterprise Plan (Deprecated)',
    audienceLabel: 'Superseded by Media House Max + Add-On Packs',
    description:
      'Retired legacy plan retained only for historical invoice lookups. Large groups scale via Media House Max plus modular add-on packs.',
    status: 'DEPRECATED',
    billingInterval: 'MONTHLY',
    currency: 'INR',
    price: 9999,
    annualMonthlyPrice: 8499,
    trialDays: 0,
    estimatedMaxDirectCostInr: 4792,
    limits: {
      staffMemberLimit: 25,
      reporterLimit: 60,
      editionLimit: 90,
      youtubeVideoLimit: 60,
      monthlyNewsProcessingLimit: 2500,
      monthlyAIUsageLimit: 600,
      storageLimitMb: 60000,
      imageProcessingLimit: 600,
    },
    features: {
      aiTier: 'ADVANCED',
      generativeAiAllowed: true,
      marketplaceAccess: true,
      newspaperGeneration: true,
      printPdfGeneration: true,
      digitalPdfGeneration: true,
      customBranding: true,
      headlineAssistant: true,
      summaryGeneration: true,
      copyFittingSuggestions: true,
      copyRestructuring: true,
      captionAssistance: true,
      sectionClassification: true,
      prioritySuggestions: true,
      intelligentPhotoSelection: true,
      imageEnhancement: true,
      supportLevel: 'PRIORITY',
      priorityLevel: 'HIGH',
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  },
};

export interface PlanUnitEconomicsSummary {
  maxVariableCloudCostInr: number;
  gatewayFeeInr: number;
  worstCaseAffiliateInr: number;
  totalDirectCostInr: number;
  netContributionInr: number;
  markupOnCostPercent: number;
}

export class PlanCatalogService {
  private static plansStore: Map<string, PlanRecord> = new Map();
  private static versionsStore: Map<string, PlanVersion[]> = new Map();

  static {
    this.initializeDefaultPlans();
  }

  public static resetStore(): void {
    this.plansStore.clear();
    this.versionsStore.clear();
    this.initializeDefaultPlans();
  }

  private static initializeDefaultPlans(): void {
    Object.values(DEFAULT_PLAN_CONFIGS).forEach((plan) => {
      this.plansStore.set(plan.planId, { ...plan, limits: { ...plan.limits }, features: { ...plan.features } });
      const versionRecord: PlanVersion = {
        versionId: `ver-${plan.planId}-v${plan.version}`,
        planId: plan.planId,
        version: plan.version,
        effectiveFrom: plan.createdAt,
        snapshot: { ...plan, limits: { ...plan.limits }, features: { ...plan.features } },
        createdBy: 'system_init',
      };
      this.versionsStore.set(plan.planId, [versionRecord]);
    });
  }

  public static getAllPlans(): PlanRecord[] {
    return Array.from(this.plansStore.values());
  }

  public static getActivePlans(): PlanRecord[] {
    const order: PublishingPlanId[] = ['BASIC', 'PAY_AS_YOU_GO', 'STANDARD', 'BROADCAST_PRO', 'PREMIUM'];
    return this.getAllPlans()
      .filter((p) => p.status === 'ACTIVE')
      .sort((a, b) => {
        const ai = order.indexOf(a.planId);
        const bi = order.indexOf(b.planId);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      });
  }

  public static getPlan(planId: PublishingPlanId): PlanRecord | null {
    return this.plansStore.get(planId) || null;
  }

  public static getAddOnPacks(): AddOnPack[] {
    return ADDON_PACK_CATALOG.map((p) => ({ ...p, limitIncrements: { ...p.limitIncrements } }));
  }

  public static getAddOnPack(packId: AddOnPackId): AddOnPack | null {
    return ADDON_PACK_CATALOG.find((p) => p.packId === packId) || null;
  }

  /**
   * Computes worst-case commercial direct cost and markup % assuming ZERO free quotas
   * and 100% consumption of all included editions, YouTube videos, editorial ops & storage.
   */
  public static estimatePlanUnitEconomics(plan: PlanRecord): PlanUnitEconomicsSummary {
    const editions = Math.max(0, plan.limits.editionLimit);
    const videos = Math.max(0, plan.limits.youtubeVideoLimit);
    const ops = Math.max(0, plan.limits.monthlyAIUsageLimit);
    const storageGb = Math.max(0, plan.limits.storageLimitMb / 1000);

    const maxVariableCloudCostInr = Math.round(
      editions * COMMERCIAL_UNIT_COSTS.editionPdfInr +
        videos * COMMERCIAL_UNIT_COSTS.youtubeVideoInr +
        ops * COMMERCIAL_UNIT_COSTS.editorialOpInr +
        storageGb * COMMERCIAL_UNIT_COSTS.storagePerGbMonthInr
    );

    const gatewayFeeInr = Math.round((plan.price * COMMERCIAL_UNIT_COSTS.razorpayFeePercent) / 100);
    const affiliateRate =
      plan.planId === 'PREMIUM'
        ? COMMERCIAL_UNIT_COSTS.affiliateRates.goldPercent
        : plan.price > 0
        ? COMMERCIAL_UNIT_COSTS.affiliateRates.silverPercent
        : 0;
    const worstCaseAffiliateInr = Math.round((plan.price * affiliateRate) / 100);
    const totalDirectCostInr = maxVariableCloudCostInr + gatewayFeeInr + worstCaseAffiliateInr;
    const netContributionInr = plan.price - totalDirectCostInr;
    const markupOnCostPercent =
      totalDirectCostInr > 0 && plan.price > 0
        ? Math.round((netContributionInr / totalDirectCostInr) * 100)
        : 0;

    return {
      maxVariableCloudCostInr,
      gatewayFeeInr,
      worstCaseAffiliateInr,
      totalDirectCostInr,
      netContributionInr,
      markupOnCostPercent,
    };
  }

  public static getPlanVersion(planId: PublishingPlanId, version: number): PlanVersion | null {
    const versions = this.versionsStore.get(planId) || [];
    return versions.find((v) => v.version === version) || null;
  }

  public static updatePlanConfig(
    planId: PublishingPlanId,
    updates: Partial<Omit<PlanRecord, 'planId' | 'version'>>,
    actorId: string = 'system',
    actorName: string = 'Super Admin',
    actorRole: string = 'super_admin'
  ): { plan: PlanRecord; version: PlanVersion } {
    const existing = this.getPlan(planId);
    if (!existing) {
      throw new Error(`Plan ${planId} not found in catalog.`);
    }

    const newVersionNum = existing.version + 1;
    const now = new Date().toISOString();

    const updatedPlan: PlanRecord = {
      ...existing,
      ...updates,
      planId,
      version: newVersionNum,
      updatedAt: now,
    };

    if (updates.limits) {
      updatedPlan.limits = { ...existing.limits, ...updates.limits };
    }
    if (updates.features) {
      updatedPlan.features = { ...existing.features, ...updates.features };
    }

    this.plansStore.set(planId, updatedPlan);

    const newVersion: PlanVersion = {
      versionId: `ver-${planId}-v${newVersionNum}`,
      planId,
      version: newVersionNum,
      effectiveFrom: now,
      snapshot: { ...updatedPlan },
      createdBy: actorId,
    };

    const existingVersions = this.versionsStore.get(planId) || [];
    existingVersions.push(newVersion);
    this.versionsStore.set(planId, existingVersions);

    AuditService.logEvent({
      tenantId: 'platform',
      actorId,
      actorName,
      actorRole,
      action: 'PLAN_VERSION_CREATED',
      entityType: 'PlanRecord',
      entityId: planId,
      previousState: existing,
      newState: updatedPlan,
      reason: `Plan ${planId} updated to version ${newVersionNum}`,
    });

    return { plan: updatedPlan, version: newVersion };
  }

  public static setPlanStatus(
    planId: PublishingPlanId,
    status: PlanRecord['status'],
    actorId: string = 'system',
    actorName: string = 'Super Admin',
    actorRole: string = 'super_admin'
  ): PlanRecord {
    const existing = this.getPlan(planId);
    if (!existing) throw new Error(`Plan ${planId} not found.`);

    existing.status = status;
    existing.updatedAt = new Date().toISOString();
    this.plansStore.set(planId, existing);

    AuditService.logEvent({
      tenantId: 'platform',
      actorId,
      actorName,
      actorRole,
      action: status === 'ACTIVE' ? 'PLAN_ACTIVATED' : 'PLAN_DEACTIVATED',
      entityType: 'PlanRecord',
      entityId: planId,
      newState: { status },
      reason: `Plan status changed to ${status}`,
    });

    return existing;
  }
}
