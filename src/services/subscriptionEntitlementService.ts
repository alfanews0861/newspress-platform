/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 7 — Authoritative Subscription & Entitlement Engine
 */

import {
  PublisherSubscription,
  SubscriptionEntitlementSnapshot,
  PublishingPlanId,
  PlanFeatures,
  PlanLimits,
  UsageMetric,
} from '../types/billing';
import { PlanCatalogService } from './planCatalogService';
import { UsageMeteringService } from './usageMeteringService';
import { EntitlementGrantService } from './entitlementGrantService';
import { AuditService } from './auditService';

export class SubscriptionEntitlementService {
  private static subscriptionStore: Map<string, PublisherSubscription> = new Map(); // tenantId -> sub
  private static snapshotStore: Map<string, SubscriptionEntitlementSnapshot> = new Map(); // tenantId -> snapshot
  private static serverUsageStore: Map<
    string,
    { editionsUsed: number; videosUsed: number; deskOpsUsed: number }
  > = new Map();
  private static activePlatformAdmin = false;

  public static setPlatformAdminContext(isAdmin: boolean): void {
    this.activePlatformAdmin = Boolean(isAdmin);
  }

  public static isPlatformAdminActive(): boolean {
    return this.activePlatformAdmin;
  }

  public static resetStore(): void {
    this.subscriptionStore.clear();
    this.snapshotStore.clear();
    this.serverUsageStore.clear();
  }

  /**
   * Get or initialize a subscription for a tenant.
   * If none exists, creates a default BASIC or trial subscription and freezes an entitlement snapshot.
   */
  public static getOrCreateSubscription(
    tenantId: string,
    defaultPlan: PublishingPlanId = 'BASIC'
  ): { subscription: PublisherSubscription; snapshot: SubscriptionEntitlementSnapshot } {
    let sub = this.subscriptionStore.get(tenantId);
    let snapshot = this.snapshotStore.get(tenantId);

    if (!sub || !snapshot) {
      const plan = PlanCatalogService.getPlan(defaultPlan) || PlanCatalogService.getPlan('BASIC')!;
      const now = new Date();
      const periodStart = now.toISOString();

      const isTrial = plan.trialDays > 0;
      const periodEnd = new Date(now);
      if (isTrial) {
        periodEnd.setDate(now.getDate() + plan.trialDays);
      } else {
        periodEnd.setMonth(now.getMonth() + 1);
      }

      sub = {
        subscriptionId: `sub-${tenantId}-${Date.now()}`,
        tenantId,
        planId: plan.planId,
        planVersion: plan.version,
        status: isTrial ? 'TRIALING' : 'ACTIVE',
        billingInterval: plan.billingInterval,
        currency: plan.currency,
        price: plan.price,
        provider: 'MOCK',
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd.toISOString(),
        trialStart: isTrial ? periodStart : undefined,
        trialEnd: isTrial ? periodEnd.toISOString() : undefined,
        cancelAtPeriodEnd: false,
        overagePolicy: 'BLOCK',
        createdAt: periodStart,
        updatedAt: periodStart,
      };

      snapshot = {
        snapshotId: `snap-${tenantId}-v${plan.version}`,
        tenantId,
        subscriptionId: sub.subscriptionId,
        planId: plan.planId,
        planVersion: plan.version,
        features: { ...plan.features },
        limits: { ...plan.limits },
        capturedAt: periodStart,
      };

      this.subscriptionStore.set(tenantId, sub);
      this.snapshotStore.set(tenantId, snapshot);
    }

    return { subscription: sub, snapshot };
  }

  /**
   * Directly set or replace tenant subscription (used by checkout, migration, upgrades, admin)
   */
  public static setSubscription(
    tenantId: string,
    sub: PublisherSubscription,
    features?: PlanFeatures,
    limits?: PlanLimits
  ): { subscription: PublisherSubscription; snapshot: SubscriptionEntitlementSnapshot } {
    const plan = PlanCatalogService.getPlanVersion(sub.planId, sub.planVersion)?.snapshot ||
      PlanCatalogService.getPlan(sub.planId) ||
      PlanCatalogService.getPlan('BASIC')!;

    const snapshot: SubscriptionEntitlementSnapshot = {
      snapshotId: `snap-${tenantId}-v${sub.planVersion}-${Date.now()}`,
      tenantId,
      subscriptionId: sub.subscriptionId,
      planId: sub.planId,
      planVersion: sub.planVersion,
      features: features ? { ...features } : { ...plan.features },
      limits: limits ? { ...limits } : { ...plan.limits },
      capturedAt: new Date().toISOString(),
    };

    this.subscriptionStore.set(tenantId, sub);
    this.snapshotStore.set(tenantId, snapshot);

    return { subscription: sub, snapshot };
  }

  public static getSubscription(tenantId: string): PublisherSubscription | null {
    return this.subscriptionStore.get(tenantId) || null;
  }

  public static getSnapshot(tenantId: string): SubscriptionEntitlementSnapshot | null {
    return this.snapshotStore.get(tenantId) || null;
  }

  /**
   * Synchronize authoritative server-verified entitlement into client service state.
   */
  public static syncFromServerEntitlement(
    tenantId: string,
    payload: {
      hasPaidAccess: boolean;
      status: PublisherSubscription['status'];
      planId: PublishingPlanId;
      billingInterval?: 'MONTHLY' | 'ANNUAL';
      currentPeriodStart?: string;
      currentPeriodEnd?: string;
      walletBalanceInr?: number;
      usage?: {
        editionsUsed: number;
        editionsLimit: number;
        videosUsed: number;
        videosLimit: number;
        deskOpsUsed: number;
        deskOpsLimit: number;
      };
    }
  ): void {
    const plan = PlanCatalogService.getPlan(payload.planId) || PlanCatalogService.getPlan('BASIC')!;
    const now = new Date().toISOString();
    const resolvedStatus: PublisherSubscription['status'] =
      payload.status === 'TRIALING'
        ? 'TRIALING'
        : payload.hasPaidAccess
        ? 'ACTIVE'
        : payload.status || 'UNPAID';

    const sub: PublisherSubscription = {
      subscriptionId: `sub-${tenantId}`,
      tenantId,
      planId: payload.planId,
      planVersion: plan.version,
      status: resolvedStatus,
      billingInterval: payload.billingInterval || plan.billingInterval,
      currency: plan.currency || 'INR',
      price: plan.price,
      provider: 'RAZORPAY',
      currentPeriodStart: payload.currentPeriodStart || now,
      currentPeriodEnd: payload.currentPeriodEnd || now,
      trialStart: resolvedStatus === 'TRIALING' ? payload.currentPeriodStart || now : undefined,
      trialEnd: resolvedStatus === 'TRIALING' ? payload.currentPeriodEnd || now : undefined,
      cancelAtPeriodEnd: false,
      overagePolicy: payload.planId === 'PAY_AS_YOU_GO' ? 'METERED' : 'BLOCK',
      createdAt: payload.currentPeriodStart || now,
      updatedAt: now,
    };

    if (payload.usage) {
      this.serverUsageStore.set(tenantId, {
        editionsUsed: Number(payload.usage.editionsUsed || 0),
        videosUsed: Number(payload.usage.videosUsed || 0),
        deskOpsUsed: Number(payload.usage.deskOpsUsed || 0),
      });
    }

    const resolvedLimits: PlanLimits = {
      ...plan.limits,
      ...(payload.usage
        ? {
            editionLimit: payload.usage.editionsLimit,
            youtubeVideoLimit: payload.usage.videosLimit,
            monthlyAIUsageLimit: payload.usage.deskOpsLimit,
          }
        : {}),
    };

    this.setSubscription(tenantId, sub, plan.features, resolvedLimits);
  }

  /**
   * Evaluate effective features and limits for tenant including active promotional & add-on grants
   */
  public static getEffectiveEntitlements(tenantId: string): {
    features: PlanFeatures;
    limits: PlanLimits;
    sub: PublisherSubscription;
  } {
    const { subscription: sub, snapshot } = this.getOrCreateSubscription(tenantId);
    let effectiveFeatures = { ...snapshot.features };
    let effectiveLimits = { ...snapshot.limits };

    // Apply active promotional & purchased add-on grants
    const activeGrants = EntitlementGrantService.getActiveGrants(tenantId);
    for (const grant of activeGrants) {
      if (grant.features) {
        effectiveFeatures = { ...effectiveFeatures, ...grant.features };
      }
      if (grant.limits) {
        const isAddOnGrant = grant.reason.startsWith('ADDON_PACK:');
        if (isAddOnGrant) {
          if (typeof grant.limits.editionLimit === 'number' && effectiveLimits.editionLimit >= 0) {
            effectiveLimits.editionLimit += grant.limits.editionLimit;
          }
          if (typeof grant.limits.youtubeVideoLimit === 'number' && effectiveLimits.youtubeVideoLimit >= 0) {
            effectiveLimits.youtubeVideoLimit += grant.limits.youtubeVideoLimit;
          }
          if (typeof grant.limits.monthlyAIUsageLimit === 'number' && effectiveLimits.monthlyAIUsageLimit >= 0) {
            effectiveLimits.monthlyAIUsageLimit += grant.limits.monthlyAIUsageLimit;
          }
          if (typeof grant.limits.reporterLimit === 'number' && effectiveLimits.reporterLimit >= 0) {
            effectiveLimits.reporterLimit += grant.limits.reporterLimit;
          }
          if (typeof grant.limits.storageLimitMb === 'number' && effectiveLimits.storageLimitMb >= 0) {
            effectiveLimits.storageLimitMb += grant.limits.storageLimitMb;
          }
        } else {
          effectiveLimits = { ...effectiveLimits, ...grant.limits };
        }
      }
    }

    if (this.activePlatformAdmin) {
      effectiveFeatures = {
        ...effectiveFeatures,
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
        priorityLevel: 'HIGH',
      };
      effectiveLimits = {
        ...effectiveLimits,
        staffMemberLimit: -1,
        reporterLimit: -1,
        editionLimit: -1,
        youtubeVideoLimit: -1,
        monthlyNewsProcessingLimit: -1,
        monthlyAIUsageLimit: -1,
        storageLimitMb: -1,
        imageProcessingLimit: -1,
        isLifetimeCap: false,
      };
    }

    return { features: effectiveFeatures, limits: effectiveLimits, sub };
  }

  /**
   * Apply a purchased modular Add-On Pack immediately to the tenant's active billing cycle
   */
  public static applyAddOnPack(
    tenantId: string,
    packId: import('../types/billing').AddOnPackId,
    actorId: string = 'publisher_admin'
  ) {
    const pack = PlanCatalogService.getAddOnPack(packId);
    if (!pack) {
      throw new Error(`Add-on pack ${packId} not found.`);
    }
    const { subscription: sub } = this.getOrCreateSubscription(tenantId);
    const now = new Date();
    const endsAt = new Date(Math.max(new Date(sub.currentPeriodEnd).getTime(), now.getTime() + 30 * 86400 * 1000));

    return EntitlementGrantService.createGrant({
      tenantId,
      source: 'PARTNER',
      reason: `ADDON_PACK:${pack.packId} (${pack.name} — ${pack.allowanceSummary})`,
      grantedBy: actorId,
      startsAt: now.toISOString(),
      endsAt: endsAt.toISOString(),
      limits: pack.limitIncrements,
    });
  }

  /**
   * Check if subscription status is operational
   */
  public static isSubscriptionOperational(sub: PublisherSubscription): {
    operational: boolean;
    reason?: string;
  } {
    if (['ACTIVE', 'TRIALING'].includes(sub.status)) {
      return { operational: true };
    }

    if (sub.status === 'GRACE_PERIOD') {
      return { operational: true, reason: 'Subscription is in GRACE_PERIOD due to pending payment.' };
    }

    if (sub.status === 'PAST_DUE') {
      return { operational: true, reason: 'Subscription is PAST_DUE. Payment required.' };
    }

    return {
      operational: false,
      reason: `Subscription status '${sub.status}' does not allow billable operations. Please renew or update payment method.`,
    };
  }

  /**
   * Can tenant use a specific boolean feature?
   */
  public static canUseFeature(
    tenantId: string,
    featureKey: keyof PlanFeatures
  ): { allowed: boolean; reason?: string } {
    if (this.activePlatformAdmin) {
      return { allowed: true };
    }
    const { features, sub } = this.getEffectiveEntitlements(tenantId);
    const statusCheck = this.isSubscriptionOperational(sub);
    if (!statusCheck.operational) {
      return { allowed: false, reason: statusCheck.reason };
    }

    const val = features[featureKey];
    if (typeof val === 'boolean') {
      return {
        allowed: val,
        reason: val ? undefined : `Feature '${featureKey}' is not included in your ${sub.planId} plan.`,
      };
    }

    return { allowed: Boolean(val) };
  }

  /**
   * Can tenant run an Editorial Desk operation?
   */
  public static canUseAI(
    tenantId: string,
    _operationType?: string,
    requestedTier?: 'NONE' | 'LIGHT' | 'ADVANCED'
  ): { allowed: boolean; reason?: string } {
    if (this.activePlatformAdmin) {
      return { allowed: true };
    }
    const { features, limits, sub } = this.getEffectiveEntitlements(tenantId);
    const statusCheck = this.isSubscriptionOperational(sub);
    if (!statusCheck.operational) {
      return { allowed: false, reason: statusCheck.reason };
    }

    if (!features.generativeAiAllowed || features.aiTier === 'NONE') {
      return {
        allowed: false,
        reason: 'Your current plan does not include Editorial Desk assistance. Upgrade to Newsroom Pro or Media House Max.',
      };
    }

    if (requestedTier === 'ADVANCED' && features.aiTier !== 'ADVANCED') {
      return {
        allowed: false,
        reason: 'Advanced desk capabilities require the Media House Max plan or Pay As You Go.',
      };
    }

    // Metered PAYG (-1) passes through
    if (limits.monthlyAIUsageLimit === -1) {
      return { allowed: true };
    }

    const aiMetrics: UsageMetric[] = [
      'AI_HEADLINE',
      'AI_SUMMARY',
      'AI_COPY_EDIT',
      'AI_RESTRUCTURE',
      'AI_CAPTION',
      'AI_SECTION_CLASSIFICATION',
      'AI_PHOTO_ANALYSIS',
    ];

    const usedAI = limits.isLifetimeCap
      ? UsageMeteringService.getLifetimeUsage(tenantId, aiMetrics)
      : UsageMeteringService.getUsageForPeriod(tenantId, aiMetrics, sub.currentPeriodStart, sub.currentPeriodEnd);

    if (limits.monthlyAIUsageLimit > 0 && usedAI >= limits.monthlyAIUsageLimit) {
      AuditService.logEvent({
        tenantId,
        actorId: 'system',
        actorName: 'Entitlement Engine',
        actorRole: 'system',
        action: 'USAGE_LIMIT_REACHED',
        entityType: 'PublisherSubscription',
        entityId: sub.subscriptionId,
        reason: `Editorial operations limit of ${limits.monthlyAIUsageLimit} reached.`,
      });

      return {
        allowed: false,
        reason: limits.isLifetimeCap
          ? `Free Trial allowance of ${limits.monthlyAIUsageLimit} editorial desk operations reached. Recharge Pay As You Go (₹499) or upgrade to Newsroom Pro.`
          : `Monthly editorial operations limit of ${limits.monthlyAIUsageLimit} reached. Add the Extra Editorial Desk Pack (₹799) or upgrade your plan.`,
      };
    }

    return { allowed: true };
  }

  /**
   * Can tenant create / compile a newspaper edition?
   * Free Trial enforces a strict non-resetting lifetime cap of 2 editions.
   */
  public static canCreateEdition(tenantId: string): { allowed: boolean; reason?: string } {
    if (this.activePlatformAdmin) {
      return { allowed: true };
    }
    const { limits, sub } = this.getEffectiveEntitlements(tenantId);
    const statusCheck = this.isSubscriptionOperational(sub);
    if (!statusCheck.operational) {
      return { allowed: false, reason: statusCheck.reason };
    }

    if (limits.editionLimit === -1) {
      return { allowed: true };
    }

    const localEditions = limits.isLifetimeCap
      ? UsageMeteringService.getLifetimeUsage(tenantId, 'EDITION_CREATED')
      : UsageMeteringService.getUsageForPeriod(
          tenantId,
          'EDITION_CREATED',
          sub.currentPeriodStart,
          sub.currentPeriodEnd
        );
    const serverEditions = this.serverUsageStore.get(tenantId)?.editionsUsed || 0;
    const usedEditions = Math.max(localEditions, serverEditions);

    if (limits.editionLimit > 0 && usedEditions >= limits.editionLimit) {
      return {
        allowed: false,
        reason: limits.isLifetimeCap
          ? `Free Trial limit reached (${limits.editionLimit} of ${limits.editionLimit} newspaper editions used). Upgrade to Newsroom Pro (₹2,999/mo) or recharge Pay As You Go (₹499) to continue publishing.`
          : `Monthly newspaper edition limit of ${limits.editionLimit} reached. Purchase the Extra Print Pack (+15 editions for ₹999) or upgrade your plan.`,
      };
    }

    return { allowed: true };
  }

  /**
   * Can tenant produce / publish a YouTube broadcast news video?
   * Free Trial enforces a strict non-resetting lifetime cap of 2 videos.
   */
  public static canGenerateVideo(tenantId: string): { allowed: boolean; reason?: string } {
    if (this.activePlatformAdmin) {
      return { allowed: true };
    }
    const { limits, sub } = this.getEffectiveEntitlements(tenantId);
    const statusCheck = this.isSubscriptionOperational(sub);
    if (!statusCheck.operational) {
      return { allowed: false, reason: statusCheck.reason };
    }

    if (limits.youtubeVideoLimit === -1) {
      return { allowed: true };
    }

    const localVideos = limits.isLifetimeCap
      ? UsageMeteringService.getLifetimeUsage(tenantId, 'YOUTUBE_VIDEO_GENERATED')
      : UsageMeteringService.getUsageForPeriod(
          tenantId,
          'YOUTUBE_VIDEO_GENERATED',
          sub.currentPeriodStart,
          sub.currentPeriodEnd
        );
    const serverVideos = this.serverUsageStore.get(tenantId)?.videosUsed || 0;
    const usedVideos = Math.max(localVideos, serverVideos);

    if (limits.youtubeVideoLimit > 0 && usedVideos >= limits.youtubeVideoLimit) {
      return {
        allowed: false,
        reason: limits.isLifetimeCap
          ? `Free Trial limit reached (${limits.youtubeVideoLimit} of ${limits.youtubeVideoLimit} YouTube broadcast videos used). Recharge Pay As You Go (₹499) or upgrade to Broadcast Pro (₹3,499/mo · 120 videos).`
          : `Monthly YouTube broadcast limit of ${limits.youtubeVideoLimit} videos reached. Add the Extra Broadcast Pack (+15 videos for ₹499) or upgrade to Broadcast Pro (120 videos/mo).`,
      };
    }

    return { allowed: true };
  }

  /**
   * Record a completed YouTube broadcast video generation against tenant usage
   */
  public static recordVideoGeneration(tenantId: string, sourceEntityId?: string): void {
    const { sub } = this.getEffectiveEntitlements(tenantId);
    UsageMeteringService.recordUsage({
      tenantId,
      subscriptionId: sub.subscriptionId,
      planId: sub.planId,
      metric: 'YOUTUBE_VIDEO_GENERATED',
      quantity: 1,
      unit: 'VIDEOS',
      sourceEntityType: 'YouTubeBroadcast',
      sourceEntityId,
    });
  }

  /**
   * Can tenant add another staff member?
   */
  public static canAddStaffMember(
    tenantId: string,
    currentStaffCount: number
  ): { allowed: boolean; reason?: string } {
    if (this.activePlatformAdmin) {
      return { allowed: true };
    }
    const { limits, sub } = this.getEffectiveEntitlements(tenantId);
    if (limits.staffMemberLimit > 0 && currentStaffCount >= limits.staffMemberLimit) {
      return {
        allowed: false,
        reason: `Staff member limit of ${limits.staffMemberLimit} reached for ${sub.planId} plan.`,
      };
    }
    return { allowed: true };
  }

  /**
   * Can tenant add another reporter?
   */
  public static canAddReporter(
    tenantId: string,
    currentReporterCount: number
  ): { allowed: boolean; reason?: string } {
    if (this.activePlatformAdmin) {
      return { allowed: true };
    }
    const { limits, sub } = this.getEffectiveEntitlements(tenantId);
    if (limits.reporterLimit > 0 && currentReporterCount >= limits.reporterLimit) {
      return {
        allowed: false,
        reason: `Reporter limit of ${limits.reporterLimit} reached for ${sub.planId} plan. Add the Extra Team & Storage Pack (₹799/mo) or upgrade.`,
      };
    }
    return { allowed: true };
  }

  /**
   * Can tenant generate print / digital PDF?
   */
  public static canGeneratePDF(
    tenantId: string,
    pdfType: 'print' | 'digital' = 'print'
  ): { allowed: boolean; reason?: string } {
    if (this.activePlatformAdmin) {
      return { allowed: true };
    }
    const { features, sub } = this.getEffectiveEntitlements(tenantId);
    const statusCheck = this.isSubscriptionOperational(sub);
    if (!statusCheck.operational) return { allowed: false, reason: statusCheck.reason };

    if (pdfType === 'print' && !features.printPdfGeneration) {
      return { allowed: false, reason: 'Print PDF generation is not enabled for your plan.' };
    }
    if (pdfType === 'digital' && !features.digitalPdfGeneration) {
      return { allowed: false, reason: 'Digital PDF generation is not enabled for your plan.' };
    }
    return this.canCreateEdition(tenantId);
  }

  /**
   * Can tenant use news marketplace?
   */
  public static canUseMarketplace(tenantId: string): { allowed: boolean; reason?: string } {
    if (this.activePlatformAdmin) {
      return { allowed: true };
    }
    const { features } = this.getEffectiveEntitlements(tenantId);
    if (!features.marketplaceAccess) {
      return {
        allowed: false,
        reason: 'Marketplace syndication access is unlocked on Pay As You Go, Newsroom Pro, Broadcast Pro, and Media House Max.',
      };
    }
    return { allowed: true };
  }

  /**
   * Calculate remaining usage for a given metric
   */
  public static getRemainingUsage(
    tenantId: string,
    metric: UsageMetric
  ): { used: number; limit: number; remaining: number; isLifetimeCap?: boolean; isUnlimitedAdmin?: boolean } {
    const { limits, sub } = this.getEffectiveEntitlements(tenantId);

    let limit = 0;
    let metricsToSum: UsageMetric[] = [metric];

    switch (metric) {
      case 'AI_HEADLINE':
      case 'AI_SUMMARY':
      case 'AI_COPY_EDIT':
      case 'AI_RESTRUCTURE':
      case 'AI_CAPTION':
      case 'AI_SECTION_CLASSIFICATION':
      case 'AI_PHOTO_ANALYSIS':
        limit = limits.monthlyAIUsageLimit;
        metricsToSum = [
          'AI_HEADLINE',
          'AI_SUMMARY',
          'AI_COPY_EDIT',
          'AI_RESTRUCTURE',
          'AI_CAPTION',
          'AI_SECTION_CLASSIFICATION',
          'AI_PHOTO_ANALYSIS',
        ];
        break;
      case 'EDITION_CREATED':
        limit = limits.editionLimit;
        break;
      case 'YOUTUBE_VIDEO_GENERATED':
        limit = limits.youtubeVideoLimit;
        break;
      case 'NEWS_PROCESSED':
        limit = limits.monthlyNewsProcessingLimit;
        break;
      case 'IMAGE_ENHANCEMENT':
        limit = limits.imageProcessingLimit;
        break;
      case 'STORAGE_BYTES':
        limit = limits.storageLimitMb * 1024 * 1024;
        break;
      default:
        limit = 0;
    }

    const localUsed = limits.isLifetimeCap
      ? UsageMeteringService.getLifetimeUsage(tenantId, metricsToSum)
      : UsageMeteringService.getUsageForPeriod(
          tenantId,
          metricsToSum,
          sub.currentPeriodStart,
          sub.currentPeriodEnd
        );
    const srvUsage = this.serverUsageStore.get(tenantId);
    const srvCount =
      metric === 'EDITION_CREATED'
        ? srvUsage?.editionsUsed || 0
        : metric === 'YOUTUBE_VIDEO_GENERATED'
        ? srvUsage?.videosUsed || 0
        : metricsToSum.length > 1
        ? srvUsage?.deskOpsUsed || 0
        : 0;
    const used = Math.max(localUsed, srvCount);

    if (this.activePlatformAdmin) {
      return { used, limit: -1, remaining: Infinity, isLifetimeCap: false, isUnlimitedAdmin: true };
    }

    const remaining = limit === -1 ? Infinity : limit <= 0 ? 0 : Math.max(0, limit - used);

    return { used, limit, remaining, isLifetimeCap: Boolean(limits.isLifetimeCap), isUnlimitedAdmin: false };
  }
}
