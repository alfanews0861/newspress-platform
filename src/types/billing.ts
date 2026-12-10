/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 7 — Publisher Subscription, Billing, Entitlements & Usage Types
 */

import { PublishingPlanId, AIModelTier } from './editorialAi';

export type { PublishingPlanId, AIModelTier };

export type LedgerTransactionType =
  | 'SALE'
  | 'PLATFORM_FEE'
  | 'REPORTER_EARNING'
  | 'ORGANIZATION_EARNING'
  | 'SUBSCRIPTION_REDEMPTION'
  | 'REFUND'
  | 'ADJUSTMENT'
  | 'PAYOUT_PENDING'
  | 'PAYOUT_COMPLETED';

export interface LedgerTransaction {
  ledgerId: string;
  relatedPurchaseId?: string;
  relatedListingId?: string;
  relatedNewsId?: string;
  actorId: string;
  beneficiaryId: string;
  beneficiaryType: 'reporter' | 'organization' | 'platform' | 'buyer';
  amount: number;
  currency: string; // 'INR' | 'UNITS'
  direction: 'credit' | 'debit';
  transactionType: LedgerTransactionType;
  status: 'completed' | 'pending' | 'reversed';
  description: string;
  createdAt: string;
}

export type BillingInterval = 'MONTHLY' | 'ANNUAL';

export interface ReporterWallet {
  walletId: string;
  reporterId: string;
  userId: string;
  grossSales: number;
  platformFees: number;
  netEarnings: number;
  pendingEarnings: number;
  availableBalance: number;
  lifetimeEarnings: number;
  salesCount: number;
  currency: string;
  payoutMethodStatus: 'not_configured' | 'verified' | 'action_required';
  lastPayoutDate?: string;
  updatedAt: string;
}

export interface Subscription {
  subscriptionId: string;
  tenantId: string;
  planId: PublishingPlanId;
  planName?: string;
  status: SubscriptionStatus;
  currentPeriodStart?: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  seatsUsed?: number;
  seatsAllocated?: number;
  monthlyPriceCents?: number;
  currency?: string;
  billingCycleAnchor?: string;
  editionsUsedThisCycle?: number;
  editionsPerMonthLimit?: number;
  createdAt: string;
  updatedAt: string;
}

export type PlanStatus = 'ACTIVE' | 'INACTIVE' | 'DEPRECATED' | 'DRAFT';

export type SubscriptionStatus =
  | 'UNPAID'
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'GRACE_PERIOD'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'SUSPENDED';

export type OveragePolicy = 'BLOCK' | 'ALLOW' | 'METERED';

export type PaymentProviderType = 'MOCK' | 'RAZORPAY' | 'STRIPE';

export type SupportLevel = 'COMMUNITY' | 'STANDARD' | 'PRIORITY' | 'DEDICATED';

export type PriorityLevel = 'NORMAL' | 'HIGH' | 'URGENT';

export interface PlanLimits {
  staffMemberLimit: number; // e.g. 2, 5, 25
  reporterLimit: number; // e.g. 3, 15, 60
  editionLimit: number; // e.g. 2 (trial lifetime), 30, 90 per month
  youtubeVideoLimit: number; // e.g. 2 (trial lifetime), 8, 30 per month (-1 metered)
  monthlyNewsProcessingLimit: number; // e.g. 50, 500, 2500
  monthlyAIUsageLimit: number; // Editorial desk operations e.g. 20, 200, 600 (-1 metered)
  storageLimitMb: number; // e.g. 500 (0.5GB), 15000 (15GB), 60000 (60GB)
  imageProcessingLimit: number; // e.g. 10, 150, 500 per month
  isLifetimeCap?: boolean; // True for strict one-time Free Trial cap (never resets)
}

export interface PlanMeteredRates {
  editionInr: number;
  videoInr: number;
  editorialOpInr: number;
  minWalletTopUpInr: number;
}

export interface PlanUnitEconomics {
  worstCaseVariableCostInr: number;
  gatewayFeePercent: number;
  affiliateCommissionPercent: number;
  worstCaseDirectCostInr: number;
  worstCaseDirectMarginPercent: number;
}

export type AddOnPackId =
  | 'EXTRA_PRINT_15'
  | 'EXTRA_BROADCAST_15'
  | 'EXTRA_EDITORIAL_500'
  | 'EXTRA_TEAM_STORAGE';

export interface AddOnPack {
  packId: AddOnPackId;
  name: string;
  tagline: string;
  priceInr: number;
  billingType: 'ONE_TIME' | 'MONTHLY';
  estimatedDirectCostInr: number;
  allowanceSummary: string;
  limitIncrements: Partial<PlanLimits>;
}

export interface PlanFeatures {
  aiTier: AIModelTier; // NONE, LIGHT, ADVANCED
  generativeAiAllowed: boolean;
  marketplaceAccess: boolean;
  newspaperGeneration: boolean;
  printPdfGeneration: boolean;
  digitalPdfGeneration: boolean;
  customBranding: boolean;
  headlineAssistant: boolean;
  summaryGeneration: boolean;
  copyFittingSuggestions: boolean;
  copyRestructuring: boolean;
  captionAssistance: boolean;
  sectionClassification: boolean;
  prioritySuggestions: boolean;
  intelligentPhotoSelection: boolean;
  imageEnhancement: boolean;
  supportLevel: SupportLevel;
  priorityLevel: PriorityLevel;
}

export interface PlanRecord {
  planId: PublishingPlanId;
  version: number;
  name: string;
  audienceLabel?: string;
  description: string;
  status: PlanStatus;
  billingInterval: BillingInterval;
  currency: string; // e.g. 'INR'
  price: number; // Monthly rate in INR excl. 18% GST
  annualMonthlyPrice?: number; // Effective monthly rate when billed annually
  featured?: boolean;
  trialDays: number; // e.g. 14 for Free Trial, 0 for paid plans
  highlights?: string[];
  meteredRates?: PlanMeteredRates;
  estimatedMaxDirectCostInr?: number;
  unitEconomics?: PlanUnitEconomics;
  features: PlanFeatures;
  limits: PlanLimits;
  createdAt: string;
  updatedAt: string;
}

export interface PlanVersion {
  versionId: string;
  planId: PublishingPlanId;
  version: number;
  effectiveFrom: string;
  effectiveTo?: string;
  snapshot: PlanRecord;
  createdBy: string;
}

export interface SubscriptionEntitlementSnapshot {
  snapshotId: string;
  tenantId: string;
  subscriptionId: string;
  planId: PublishingPlanId;
  planVersion: number;
  features: PlanFeatures;
  limits: PlanLimits;
  capturedAt: string;
}

export interface PublisherSubscription {
  subscriptionId: string;
  tenantId: string;
  planId: PublishingPlanId;
  planVersion: number;
  status: SubscriptionStatus;
  billingInterval: BillingInterval;
  currency: string;
  price: number;
  provider: PaymentProviderType;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialStart?: string;
  trialEnd?: string;
  gracePeriodStart?: string;
  gracePeriodEnd?: string;
  cancelAtPeriodEnd: boolean;
  cancelledAt?: string;
  endedAt?: string;
  overagePolicy: OveragePolicy;
  remediationRequired?: boolean;
  remediationReason?: string;
  pendingDowngradePlanId?: PublishingPlanId;
  createdAt: string;
  updatedAt: string;
}

export type UsageMetric =
  | 'AI_HEADLINE'
  | 'AI_SUMMARY'
  | 'AI_COPY_EDIT'
  | 'AI_RESTRUCTURE'
  | 'AI_CAPTION'
  | 'AI_SECTION_CLASSIFICATION'
  | 'AI_PHOTO_ANALYSIS'
  | 'IMAGE_ENHANCEMENT'
  | 'PDF_GENERATION'
  | 'YOUTUBE_VIDEO_GENERATED'
  | 'STORAGE_BYTES'
  | 'NEWS_PROCESSED'
  | 'EDITION_CREATED';

export interface UsageRecord {
  usageId: string;
  tenantId: string;
  subscriptionId: string;
  planId: PublishingPlanId;
  metric: UsageMetric;
  quantity: number;
  unit: string; // e.g., 'OPERATIONS', 'BYTES', 'EDITIONS', 'ARTICLES'
  sourceEntityType?: string;
  sourceEntityId?: string;
  provider?: string;
  model?: string;
  timestamp: string;
  idempotencyKey?: string;
  metadata?: Record<string, any>;
}

export type InvoiceStatus = 'DRAFT' | 'OPEN' | 'PAID' | 'FAILED' | 'VOID' | 'REFUNDED';

export interface InvoiceLineItem {
  itemId: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface InvoiceTaxDetail {
  taxType: string; // e.g. 'GST', 'IGST', 'CGST', 'SGST', 'VAT'
  ratePercent: number;
  amount: number;
}

export interface Invoice {
  invoiceId: string;
  tenantId: string;
  subscriptionId: string;
  provider: PaymentProviderType;
  providerInvoiceId?: string;
  invoiceNumber: string;
  currency: string;
  lineItems: InvoiceLineItem[];
  subtotal: number;
  tax: number;
  taxDetails: InvoiceTaxDetail[];
  discount: number;
  total: number;
  status: InvoiceStatus;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  issuedAt: string;
  dueAt: string;
  paidAt?: string;
  invoiceUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaxConfiguration {
  taxConfigId: string;
  taxType: string; // 'GST', 'VAT', 'SALES_TAX'
  ratePercent: number; // e.g., 18
  country: string; // e.g., 'IN'
  state?: string;
  effectiveFrom: string;
  effectiveTo?: string;
}

export type EntitlementGrantSource = 'ADMIN' | 'PROMOTION' | 'PARTNER' | 'MIGRATION' | 'COMPENSATION';

export interface EntitlementGrant {
  grantId: string;
  tenantId: string;
  planId?: PublishingPlanId;
  source: EntitlementGrantSource;
  reason: string;
  grantedBy: string;
  startsAt: string;
  endsAt: string;
  features?: Partial<PlanFeatures>;
  limits?: Partial<PlanLimits>;
  createdAt: string;
}

export interface PaymentTransaction {
  transactionId: string;
  tenantId: string;
  subscriptionId: string;
  invoiceId?: string;
  provider: PaymentProviderType;
  providerTransactionId: string;
  amount: number;
  currency: string;
  status: 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  paymentMethod: string;
  errorMessage?: string;
  createdAt: string;
}

export interface PaymentWebhookEvent {
  webhookEventId: string;
  provider: PaymentProviderType;
  providerEventId: string;
  eventType: string;
  signatureVerified: boolean;
  receivedAt: string;
  processedAt?: string;
  processingStatus: 'RECEIVED' | 'PROCESSED' | 'FAILED' | 'DUPLICATE';
  payloadHash: string;
  attemptCount: number;
  errorCode?: string;
  payload: any;
}

export type BillingAuditEventType =
  | 'PLAN_CREATED'
  | 'PLAN_VERSION_CREATED'
  | 'PLAN_ACTIVATED'
  | 'PLAN_DEACTIVATED'
  | 'SUBSCRIPTION_CREATED'
  | 'SUBSCRIPTION_ACTIVATED'
  | 'SUBSCRIPTION_RENEWED'
  | 'SUBSCRIPTION_CANCELLED'
  | 'SUBSCRIPTION_PAUSED'
  | 'SUBSCRIPTION_RESUMED'
  | 'PAYMENT_CAPTURED'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_REFUNDED'
  | 'INVOICE_CREATED'
  | 'INVOICE_PAID'
  | 'ENTITLEMENT_GRANTED'
  | 'ENTITLEMENT_REVOKED'
  | 'USAGE_LIMIT_REACHED'
  | 'PLAN_UPGRADED'
  | 'PLAN_DOWNGRADED'
  | 'TRIAL_STARTED'
  | 'TRIAL_EXPIRED';

export interface BillingAuditEvent {
  auditId: string;
  tenantId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: BillingAuditEventType;
  entityType: string;
  entityId: string;
  previousState?: any;
  newState?: any;
  reason?: string;
  timestamp: string;
}
