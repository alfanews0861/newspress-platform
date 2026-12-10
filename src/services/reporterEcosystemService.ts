/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Reporter Ecosystem Service
 * Manages:
 * - Pan-India Reporter Marketplace Talent Directory & Public Profiles
 * - Hybrid Affiliations (Staff 1-Org Exclusive Lock, Multi-Org Freelance, Accredited ID-Only)
 * - 3-Way Onboarding (Shareable Invite Links, Marketplace Direct Invites, Self-Apply to Media Houses)
 * - Reputation Tier Calculator & Dynamic Marketplace Price Cap Enforcement
 * - Cross-Track Duplicate Story Lock (Newsroom <-> Marketplace Separation)
 * - Verified-Only Publisher Ratings & Quality-Parity Anti-Cherry-Picking Metrics
 * - Marketplace-Only Settlement KYC (Razorpay Route) & Section 194-O TDS / GST Compliance
 */

import {
  ReporterProfile,
  ReputationTier,
  ReputationPriceCapPolicy,
  ReporterAffiliation,
  ReporterOrgInvite,
  ReporterApplication,
  ReporterRating,
  ReporterSettlementKYC,
  MediaHouseDirectoryEntry,
  QualityParityReport,
  AffiliationEmploymentType,
  NewsroomArrangementType,
  ReporterMediaFormat,
  MediaOrganizationType,
} from '../types/reporter';
import { ListingType } from '../types/marketplace';
import { hasLocalStorage, readLocalJson, writeLocalJson } from '../utils/localStore';
import { originalityDetector, ArticleComparisonTarget } from './originalityDetectionService';
import { newsSubmissionService } from './newsSubmissionService';
import { marketplaceService } from './marketplaceService';
import { REPORTER_PORTRAIT_LIST } from '../data/indianMediaAssets';
import { authFetch } from '../utils/authFetch';

const ECOSYSTEM_STORAGE_KEY = 'youpress_reporter_ecosystem_v3';

export const TDS_194O_ANNUAL_THRESHOLD_INR = 500000; // Rs 5,00,000 individual PAN threshold
export const GST_RATE_ON_PLATFORM_FEE = 0.18; // 18% GST strictly on platform facilitation fee
export const ROUTE_DISPUTE_HOLD_HOURS = 24;

export const REPUTATION_PRICE_CAPS: Record<ReputationTier, ReputationPriceCapPolicy> = {
  BRONZE: {
    tier: 'BRONZE',
    label: 'Bronze Correspondent',
    minReputationScore: 0,
    minVerifiedStories: 0,
    minAverageRating: 0,
    maxAllowedStrikes: 2,
    caps: {
      STANDARD: { min: 10, max: 50 },
      PREMIUM: { min: 25, max: 150 },
      FEATURE: { min: 25, max: 150 },
      EXCLUSIVE: { min: 50, max: 250 },
      INVESTIGATION: { min: 50, max: 250 },
    },
  },
  SILVER: {
    tier: 'SILVER',
    label: 'Silver Reporter',
    minReputationScore: 50,
    minVerifiedStories: 5,
    minAverageRating: 4.0,
    maxAllowedStrikes: 1,
    caps: {
      STANDARD: { min: 10, max: 100 },
      PREMIUM: { min: 50, max: 300 },
      FEATURE: { min: 50, max: 300 },
      EXCLUSIVE: { min: 100, max: 600 },
      INVESTIGATION: { min: 100, max: 600 },
    },
  },
  GOLD: {
    tier: 'GOLD',
    label: 'Gold Bureau Star',
    minReputationScore: 75,
    minVerifiedStories: 20,
    minAverageRating: 4.4,
    maxAllowedStrikes: 1,
    caps: {
      STANDARD: { min: 10, max: 200 },
      PREMIUM: { min: 75, max: 600 },
      FEATURE: { min: 75, max: 600 },
      EXCLUSIVE: { min: 200, max: 1500 },
      INVESTIGATION: { min: 200, max: 1500 },
    },
  },
  PLATINUM: {
    tier: 'PLATINUM',
    label: 'Platinum National Rank',
    minReputationScore: 90,
    minVerifiedStories: 50,
    minAverageRating: 4.7,
    maxAllowedStrikes: 0,
    caps: {
      STANDARD: { min: 10, max: 350 },
      PREMIUM: { min: 100, max: 1000 },
      FEATURE: { min: 100, max: 1000 },
      EXCLUSIVE: { min: 300, max: 2500 },
      INVESTIGATION: { min: 300, max: 2500 },
    },
  },
};

export const REPORTER_MEMBERSHIP_PLANS = {
  FREE: {
    tier: 'FREE' as const,
    name: 'Standard Reporter Passport',
    monthlyPriceInr: 0,
    annualPriceInr: 0,
    marketplaceCommissionPercent: 20,
    highlights: [
      'Free public portfolio, phone click-to-call & QR press card',
      'Unlimited direct dispatches to your affiliated newspaper or channel',
      'Zero KYC required for daily newsroom submissions',
      '80% direct Razorpay Route settlement on Marketplace story sales',
    ],
  },
  VERIFIED_PRO: {
    tier: 'VERIFIED_PRO' as const,
    name: 'Verified Pro Reporter Pass',
    monthlyPriceInr: 99,
    annualPriceInr: 499,
    marketplaceCommissionPercent: 15,
    highlights: [
      'Lower 15% Marketplace facilitation fee (85% direct to reporter)',
      'Verified Pro checkmark & priority placement in Talent Directory',
      'Instant priority alerts when publishers post district coverage requests',
      'Downloadable high-resolution Press Credential Kit',
    ],
  },
};

const SEED_MEDIA_HOUSES: MediaHouseDirectoryEntry[] = [
  {
    tenantId: 'tenant-metro-chronicle',
    organizationName: 'Metro Chronicle Daily',
    organizationType: 'HYBRID',
    state: 'Maharashtra',
    districtsCovered: ['Mumbai', 'Pune', 'Thane', 'Nagpur'],
    languages: ['English', 'Marathi', 'Hindi'],
    openRoles: ['ACCREDITED_CORRESPONDENT', 'STRINGER', 'FREELANCE'],
    arrangementSummary: 'Press ID Accreditation for district correspondents; offline retainer for bureau leads',
    description: 'Pan-state morning broadsheet and daily digital news bulletin covering civic administration, infrastructure, and rural affairs.',
    verified: true,
  },
  {
    tenantId: 'tenant-bharat-pulse-tv',
    organizationName: 'Bharat Pulse 24x7 Digital',
    organizationType: 'YOUTUBE_CHANNEL',
    state: 'Telangana',
    districtsCovered: ['Hyderabad', 'Warangal', 'Karimnagar', 'Vijayawada', 'Visakhapatnam'],
    languages: ['Telugu', 'English', 'Hindi'],
    openRoles: ['ACCREDITED_CORRESPONDENT', 'FREELANCE', 'STAFF'],
    arrangementSummary: 'Accredited video press ID for mandal/district reporters; independent exclusives permitted on Marketplace',
    description: 'High-velocity regional YouTube news broadcast network seeking field reporters with smartphone or camera video byte capability.',
    verified: true,
  },
  {
    tenantId: 'tenant-dakshin-herald',
    organizationName: 'Dakshin Herald Print & Wire',
    organizationType: 'NEWSPAPER',
    state: 'Karnataka',
    districtsCovered: ['Bengaluru', 'Mysuru', 'Hubballi', 'Mangaluru'],
    languages: ['Kannada', 'English'],
    openRoles: ['ACCREDITED_CORRESPONDENT', 'STRINGER'],
    arrangementSummary: 'Official press accreditation card and byline credit; independent Marketplace licensing allowed for separate exclusives',
    description: 'Regional daily broadsheet focused on agriculture, water resources, education, and municipal accountability.',
    verified: true,
  },
  {
    tenantId: 'tenant-uttara-samachar',
    organizationName: 'Uttara Samachar Network',
    organizationType: 'HYBRID',
    state: 'Uttar Pradesh',
    districtsCovered: ['Lucknow', 'Varanasi', 'Kanpur', 'Prayagraj', 'Noida'],
    languages: ['Hindi', 'English'],
    openRoles: ['STAFF', 'ACCREDITED_CORRESPONDENT', 'STRINGER'],
    arrangementSummary: 'District press accreditation and YouTube field correspondent credentials across eastern and central districts',
    description: 'Multi-edition Hindi broadsheet and prime-time YouTube bulletin covering state policy, rail transit, and rural development.',
    verified: true,
  },
];

const SEED_REPORTERS: ReporterProfile[] = [
  {
    reporterId: 'rep-arjun-mehta',
    personId: 'person-arjun-mehta',
    userId: 'user-arjun-mehta',
    tenantId: 'tenant-metro-chronicle',
    reporterType: 'staff_reporter',
    byline: 'Arjun Mehta',
    avatarUrl: REPORTER_PORTRAIT_LIST[0],
    pressCardNumber: 'NP-MH-2026-1042',
    pressCardIssuer: 'Metro Chronicle Daily',
    beats: ['Civic Infrastructure', 'Urban Transit', 'Investigative'],
    bio: 'Senior field correspondent covering municipal governance, metro rail corridors, and public infrastructure audits across Maharashtra. Available for independent exclusive investigative licensing.',
    verificationStatus: 'verified',
    originalityScore: 98,
    articlesPublishedCount: 64,
    marketplaceListingsCount: 19,
    totalEarningsCents: 4850000,
    availableBalanceCents: 1240000,
    currency: 'INR',
    originalFieldReports: 64,
    verifiedOriginalReports: 62,
    firstRecordedSubmissions: 29,
    independentReports: 19,
    duplicateReports: 0,
    confirmedDuplicates: 0,
    disputedReports: 0,
    corrections: 1,
    marketplaceSales: 34,
    marketplaceRevenue: 48500,
    publicPhone: '+91 98204 51190',
    allowPublicCalls: true,
    callAvailabilityHours: '07:00 AM – 09:00 PM IST',
    mediaFormats: ['PRINT', 'YOUTUBE', 'BOTH'],
    languages: ['English', 'Hindi', 'Marathi'],
    state: 'Maharashtra',
    districts: ['Mumbai', 'Pune', 'Thane'],
    reputationTier: 'PLATINUM',
    reputationScore: 95,
    averageStoryScore: 93,
    averageRating: 4.9,
    ratingsCount: 28,
    strikesCount: 0,
    exclusiveStaffTenantId: 'tenant-metro-chronicle',
    membershipTier: 'VERIFIED_PRO',
    kycRouteStatus: 'VERIFIED',
    employmentType: 'STAFF',
    designation: 'Senior Field Correspondent',
    assignedBureau: 'Mumbai Central Bureau',
    status: 'ACTIVE',
    createdAt: '2025-08-14T09:00:00.000Z',
    updatedAt: '2026-11-20T11:30:00.000Z',
  },
  {
    reporterId: 'rep-kavya-nair',
    personId: 'person-kavya-nair',
    userId: 'user-kavya-nair',
    tenantId: 'freelance_open',
    reporterType: 'freelance_reporter',
    byline: 'Kavya Nair',
    avatarUrl: REPORTER_PORTRAIT_LIST[1],
    pressCardNumber: 'NP-KA-2026-2218',
    pressCardIssuer: 'NewsPress Accredited Wire',
    beats: ['Public Health', 'Education', 'Climate & Agriculture'],
    bio: 'Independent bilingual print and video journalist based in Bengaluru and Mysuru. Delivers verified ground dispatches, high-resolution press photography, and 1080p field video bytes ready for broadcast.',
    verificationStatus: 'verified',
    originalityScore: 96,
    articlesPublishedCount: 38,
    marketplaceListingsCount: 24,
    totalEarningsCents: 2640000,
    availableBalanceCents: 680000,
    currency: 'INR',
    originalFieldReports: 38,
    verifiedOriginalReports: 36,
    firstRecordedSubmissions: 15,
    independentReports: 24,
    duplicateReports: 0,
    confirmedDuplicates: 0,
    disputedReports: 0,
    corrections: 0,
    marketplaceSales: 27,
    marketplaceRevenue: 26400,
    publicPhone: '+91 98450 77312',
    allowPublicCalls: true,
    callAvailabilityHours: '08:00 AM – 08:30 PM IST',
    mediaFormats: ['BOTH', 'YOUTUBE', 'PRINT'],
    languages: ['English', 'Kannada', 'Malayalam'],
    state: 'Karnataka',
    districts: ['Bengaluru', 'Mysuru', 'Mandya'],
    reputationTier: 'GOLD',
    reputationScore: 86,
    averageStoryScore: 89,
    averageRating: 4.7,
    ratingsCount: 19,
    strikesCount: 0,
    exclusiveStaffTenantId: null,
    membershipTier: 'VERIFIED_PRO',
    kycRouteStatus: 'VERIFIED',
    employmentType: 'FREELANCE',
    designation: 'Independent Video & Print Correspondent',
    assignedBureau: 'Bengaluru South',
    status: 'ACTIVE',
    createdAt: '2025-10-03T10:00:00.000Z',
    updatedAt: '2026-11-24T14:15:00.000Z',
  },
  {
    reporterId: 'rep-ravi-shankar-reddy',
    personId: 'person-ravi-shankar',
    userId: 'user-ravi-shankar',
    tenantId: 'tenant-bharat-pulse-tv',
    reporterType: 'freelance_reporter',
    byline: 'Ravi Shankar Reddy',
    avatarUrl: REPORTER_PORTRAIT_LIST[2],
    pressCardNumber: 'NP-TS-2026-3081',
    pressCardIssuer: 'Bharat Pulse 24x7 Digital',
    beats: ['Irrigation & Rural Economy', 'District Politics', 'Breaking Video'],
    bio: 'District accredited video correspondent covering Warangal and Karimnagar mandals. Files daily local updates for accredited channel and lists separate high-impact exclusive ground investigations on Marketplace.',
    verificationStatus: 'verified',
    originalityScore: 94,
    articlesPublishedCount: 26,
    marketplaceListingsCount: 11,
    totalEarningsCents: 1120000,
    availableBalanceCents: 310000,
    currency: 'INR',
    originalFieldReports: 26,
    verifiedOriginalReports: 24,
    firstRecordedSubmissions: 12,
    independentReports: 11,
    duplicateReports: 0,
    confirmedDuplicates: 0,
    disputedReports: 0,
    corrections: 1,
    marketplaceSales: 14,
    marketplaceRevenue: 11200,
    publicPhone: '+91 97012 44890',
    allowPublicCalls: true,
    callAvailabilityHours: '06:30 AM – 09:30 PM IST',
    mediaFormats: ['YOUTUBE', 'BOTH'],
    languages: ['Telugu', 'English', 'Hindi'],
    state: 'Telangana',
    districts: ['Warangal', 'Karimnagar', 'Hyderabad'],
    reputationTier: 'GOLD',
    reputationScore: 81,
    averageStoryScore: 86,
    averageRating: 4.6,
    ratingsCount: 12,
    strikesCount: 0,
    exclusiveStaffTenantId: null,
    membershipTier: 'FREE',
    kycRouteStatus: 'VERIFIED',
    employmentType: 'STRINGER',
    designation: 'Accredited District Video Correspondent',
    assignedBureau: 'Warangal Rural Desk',
    status: 'ACTIVE',
    createdAt: '2026-01-12T08:00:00.000Z',
    updatedAt: '2026-11-25T16:40:00.000Z',
  },
  {
    reporterId: 'rep-meera-kulkarni',
    personId: 'person-meera-kulkarni',
    userId: 'user-meera-kulkarni',
    tenantId: 'tenant-uttara-samachar',
    reporterType: 'freelance_reporter',
    byline: 'Meera Verma',
    avatarUrl: REPORTER_PORTRAIT_LIST[3],
    pressCardNumber: 'NP-UP-2026-4119',
    pressCardIssuer: 'Uttara Samachar Network',
    beats: ['Railways & Highways', 'Law & Courts', 'Civic Affairs'],
    bio: 'Accredited district stringer in Lucknow and Kanpur specializing in RTI-backed civic stories, court proceedings, and rapid morning-edition briefs.',
    verificationStatus: 'verified',
    originalityScore: 91,
    articlesPublishedCount: 14,
    marketplaceListingsCount: 6,
    totalEarningsCents: 380000,
    availableBalanceCents: 95000,
    currency: 'INR',
    originalFieldReports: 14,
    verifiedOriginalReports: 12,
    firstRecordedSubmissions: 5,
    independentReports: 6,
    duplicateReports: 0,
    confirmedDuplicates: 0,
    disputedReports: 0,
    corrections: 0,
    marketplaceSales: 7,
    marketplaceRevenue: 3800,
    publicPhone: '+91 94150 62819',
    allowPublicCalls: true,
    callAvailabilityHours: '08:00 AM – 08:00 PM IST',
    mediaFormats: ['PRINT', 'BOTH'],
    languages: ['Hindi', 'English'],
    state: 'Uttar Pradesh',
    districts: ['Lucknow', 'Kanpur', 'Unnao'],
    reputationTier: 'SILVER',
    reputationScore: 68,
    averageStoryScore: 82,
    averageRating: 4.4,
    ratingsCount: 8,
    strikesCount: 0,
    exclusiveStaffTenantId: null,
    membershipTier: 'FREE',
    kycRouteStatus: 'VERIFIED',
    employmentType: 'STRINGER',
    designation: 'Accredited Print Stringer',
    assignedBureau: 'Lucknow City',
    status: 'ACTIVE',
    createdAt: '2026-04-18T10:30:00.000Z',
    updatedAt: '2026-11-22T09:10:00.000Z',
  },
  {
    reporterId: 'rep-karthik-subramanian',
    personId: 'person-karthik-sub',
    userId: 'user-karthik-sub',
    tenantId: 'freelance_open',
    reporterType: 'freelance_reporter',
    byline: 'Karthik Subramanian',
    avatarUrl: REPORTER_PORTRAIT_LIST[0],
    pressCardNumber: 'NP-TN-2026-5104',
    pressCardIssuer: 'NewsPress Independent',
    beats: ['Ports & Maritime', 'Manufacturing', 'Tech & Startups'],
    bio: 'Field journalist covering industrial corridors, EV manufacturing clusters, and port logistics in Chennai and Coimbatore. Ready for both print features and YouTube explainers.',
    verificationStatus: 'verified',
    originalityScore: 89,
    articlesPublishedCount: 9,
    marketplaceListingsCount: 4,
    totalEarningsCents: 165000,
    availableBalanceCents: 45000,
    currency: 'INR',
    originalFieldReports: 9,
    verifiedOriginalReports: 8,
    firstRecordedSubmissions: 3,
    independentReports: 4,
    duplicateReports: 0,
    confirmedDuplicates: 0,
    disputedReports: 0,
    corrections: 0,
    marketplaceSales: 4,
    marketplaceRevenue: 1650,
    publicPhone: '+91 98409 33104',
    allowPublicCalls: true,
    callAvailabilityHours: '09:00 AM – 07:30 PM IST',
    mediaFormats: ['PRINT', 'YOUTUBE', 'BOTH'],
    languages: ['Tamil', 'English'],
    state: 'Tamil Nadu',
    districts: ['Chennai', 'Coimbatore', 'Hosur'],
    reputationTier: 'SILVER',
    reputationScore: 61,
    averageStoryScore: 80,
    averageRating: 4.3,
    ratingsCount: 5,
    strikesCount: 0,
    exclusiveStaffTenantId: null,
    membershipTier: 'FREE',
    kycRouteStatus: 'NOT_STARTED',
    employmentType: 'FREELANCE',
    designation: 'Independent Business Correspondent',
    assignedBureau: 'Chennai Industrial Belt',
    status: 'ACTIVE',
    createdAt: '2026-07-02T07:00:00.000Z',
    updatedAt: '2026-11-26T10:00:00.000Z',
  },
  {
    reporterId: 'rep-david-okafor',
    personId: 'person-david-okafor',
    userId: 'user-david-okafor',
    tenantId: 'freelance_open',
    reporterType: 'freelance_reporter',
    byline: 'Siddharth Deshmukh',
    avatarUrl: REPORTER_PORTRAIT_LIST[2],
    pressCardNumber: 'NP-GJ-2026-6091',
    pressCardIssuer: 'NewsPress Accredited Wire',
    beats: ['Public Works', 'Coastal Economy', 'Municipal Finance'],
    bio: 'Field correspondent reporting coastal infrastructure, municipal water projects, and civic tenders across western and southern coastal districts.',
    verificationStatus: 'verified',
    originalityScore: 95,
    articlesPublishedCount: 22,
    marketplaceListingsCount: 14,
    totalEarningsCents: 191600,
    availableBalanceCents: 191600,
    currency: 'INR',
    originalFieldReports: 22,
    verifiedOriginalReports: 21,
    firstRecordedSubmissions: 9,
    independentReports: 14,
    duplicateReports: 0,
    confirmedDuplicates: 0,
    disputedReports: 0,
    corrections: 0,
    marketplaceSales: 18,
    marketplaceRevenue: 3420,
    publicPhone: '+91 98981 20455',
    allowPublicCalls: true,
    callAvailabilityHours: '08:00 AM – 09:00 PM IST',
    mediaFormats: ['PRINT', 'BOTH'],
    languages: ['English', 'Gujarati', 'Hindi'],
    state: 'Gujarat',
    districts: ['Ahmedabad', 'Surat', 'Vadodara'],
    reputationTier: 'GOLD',
    reputationScore: 79,
    averageStoryScore: 87,
    averageRating: 4.5,
    ratingsCount: 11,
    strikesCount: 0,
    exclusiveStaffTenantId: null,
    membershipTier: 'FREE',
    kycRouteStatus: 'VERIFIED',
    employmentType: 'FREELANCE',
    designation: 'Independent Civic Correspondent',
    assignedBureau: 'Ahmedabad West',
    status: 'ACTIVE',
    createdAt: '2025-12-10T09:00:00.000Z',
    updatedAt: '2026-11-27T08:45:00.000Z',
  },
];

const SEED_AFFILIATIONS: ReporterAffiliation[] = [
  {
    affiliationId: 'aff-arjun-metro',
    reporterId: 'rep-arjun-mehta',
    reporterName: 'Arjun Mehta',
    tenantId: 'tenant-metro-chronicle',
    organizationName: 'Metro Chronicle Daily',
    organizationType: 'HYBRID',
    employmentType: 'STAFF',
    arrangementType: 'RETAINER_OFFLINE',
    mediaScope: 'BOTH',
    assignedBeats: ['Civic Infrastructure', 'Urban Transit'],
    assignedDistricts: ['Mumbai', 'Pune'],
    pressCardNumber: 'NP-MH-2026-1042',
    status: 'ACTIVE',
    storiesSubmittedToOrg: 45,
    storiesApprovedByOrg: 44,
    avgStoryScoreForOrg: 94,
    joinedAt: '2025-08-14T09:00:00.000Z',
    updatedAt: '2026-11-20T11:30:00.000Z',
  },
  {
    affiliationId: 'aff-ravi-bharat',
    reporterId: 'rep-ravi-shankar-reddy',
    reporterName: 'Ravi Shankar Reddy',
    tenantId: 'tenant-bharat-pulse-tv',
    organizationName: 'Bharat Pulse 24x7 Digital',
    organizationType: 'YOUTUBE_CHANNEL',
    employmentType: 'ACCREDITED_CORRESPONDENT',
    arrangementType: 'ACCREDITATION_ID_ONLY',
    mediaScope: 'YOUTUBE',
    assignedBeats: ['District Politics', 'Breaking Video'],
    assignedDistricts: ['Warangal', 'Karimnagar'],
    pressCardNumber: 'NP-TS-2026-3081',
    status: 'ACTIVE',
    storiesSubmittedToOrg: 19,
    storiesApprovedByOrg: 18,
    avgStoryScoreForOrg: 85,
    joinedAt: '2026-01-12T08:00:00.000Z',
    updatedAt: '2026-11-25T16:40:00.000Z',
  },
  {
    affiliationId: 'aff-meera-uttara',
    reporterId: 'rep-meera-kulkarni',
    reporterName: 'Meera Verma',
    tenantId: 'tenant-uttara-samachar',
    organizationName: 'Uttara Samachar Network',
    organizationType: 'HYBRID',
    employmentType: 'STRINGER',
    arrangementType: 'ACCREDITATION_ID_ONLY',
    mediaScope: 'PRINT',
    assignedBeats: ['Law & Courts', 'Civic Affairs'],
    assignedDistricts: ['Lucknow', 'Kanpur'],
    pressCardNumber: 'NP-UP-2026-4119',
    status: 'ACTIVE',
    storiesSubmittedToOrg: 11,
    storiesApprovedByOrg: 10,
    avgStoryScoreForOrg: 81,
    joinedAt: '2026-04-18T10:30:00.000Z',
    updatedAt: '2026-11-22T09:10:00.000Z',
  },
];

const SEED_RATINGS: ReporterRating[] = [
  {
    ratingId: 'rat-01',
    reporterId: 'rep-arjun-mehta',
    reviewerTenantId: 'tenant-dakshin-herald',
    reviewerOrgName: 'Dakshin Herald Print & Wire',
    reviewerUserId: 'editor-dh-1',
    reviewerUserName: 'Raghavendra Rao',
    verificationBasis: 'MARKETPLACE_PURCHASE',
    referenceId: 'pur-seed-001',
    stars: 5,
    accuracyScore: 5,
    timelinessScore: 5,
    comment: 'Clean, fact-checked municipal tender exclusive with verified documents and sharp print photographs. Zero copy-editing required.',
    createdAt: '2026-11-12T10:20:00.000Z',
  },
  {
    ratingId: 'rat-02',
    reporterId: 'rep-kavya-nair',
    reviewerTenantId: 'tenant-bharat-pulse-tv',
    reviewerOrgName: 'Bharat Pulse 24x7 Digital',
    reviewerUserId: 'editor-bp-2',
    reviewerUserName: 'Sandeep Kulkarni',
    verificationBasis: 'MARKETPLACE_PURCHASE',
    referenceId: 'pur-seed-002',
    stars: 5,
    accuracyScore: 5,
    timelinessScore: 4,
    comment: 'Delivered clean 1080p field byte and structured summary for our prime-time bulletin ahead of deadline.',
    createdAt: '2026-11-18T15:00:00.000Z',
  },
  {
    ratingId: 'rat-03',
    reporterId: 'rep-ravi-shankar-reddy',
    reviewerTenantId: 'tenant-bharat-pulse-tv',
    reviewerOrgName: 'Bharat Pulse 24x7 Digital',
    reviewerUserId: 'editor-bp-2',
    reviewerUserName: 'Sandeep Kulkarni',
    verificationBasis: 'NEWSROOM_APPROVAL',
    referenceId: 'art-seed-019',
    stars: 5,
    accuracyScore: 5,
    timelinessScore: 5,
    comment: 'Consistently first on the ground in Warangal district with crisp natural sound video clips.',
    createdAt: '2026-11-21T08:45:00.000Z',
  },
];

const SEED_APPLICATIONS: ReporterApplication[] = [
  {
    applicationId: 'app-karthik-metro',
    reporterId: 'rep-karthik-subramanian',
    reporterName: 'Karthik Subramanian',
    reporterPhone: '+91 98409 33104',
    reporterOriginalityScore: 89,
    reporterReputationTier: 'SILVER',
    reporterRating: 4.3,
    tenantId: 'tenant-metro-chronicle',
    organizationName: 'Metro Chronicle Daily',
    organizationType: 'HYBRID',
    requestedEmploymentType: 'FREELANCE',
    mediaScope: 'BOTH',
    proposedBeats: ['Manufacturing', 'Ports & Maritime'],
    proposedDistricts: ['Chennai', 'Coimbatore'],
    coverNote: 'Looking to contribute regional industrial corridor dispatches and short video explainers as an accredited freelance correspondent.',
    status: 'PENDING',
    createdAt: '2026-11-26T11:20:00.000Z',
    updatedAt: '2026-11-26T11:20:00.000Z',
  },
];

const SEED_KYC: ReporterSettlementKYC[] = [
  {
    reporterId: 'rep-arjun-mehta',
    userId: 'user-arjun-mehta',
    legalName: 'Arjun Rajesh Mehta',
    panMasked: 'ABCPM****K',
    panVerified: true,
    settlementMethod: 'BANK',
    bankAccountMasked: 'XXXX XXXX 4821',
    ifscCode: 'HDFC0001204',
    razorpayLinkedAccountId: 'acc_sbx_arjun_mehta',
    routeStatus: 'VERIFIED',
    annualMarketplaceGrossInr: 48500,
    tdsSec194OApplicable: false,
    legalIndemnityAcceptedAt: '2025-09-01T10:00:00.000Z',
    updatedAt: '2026-11-20T11:30:00.000Z',
  },
  {
    reporterId: 'rep-kavya-nair',
    userId: 'user-kavya-nair',
    legalName: 'Kavya Menon Nair',
    panMasked: 'BCKPN****R',
    panVerified: true,
    settlementMethod: 'UPI',
    upiId: 'kavyanair@okhdfcbank',
    razorpayLinkedAccountId: 'acc_sbx_kavya_nair',
    routeStatus: 'VERIFIED',
    annualMarketplaceGrossInr: 26400,
    tdsSec194OApplicable: false,
    legalIndemnityAcceptedAt: '2025-10-12T10:00:00.000Z',
    updatedAt: '2026-11-24T14:15:00.000Z',
  },
  {
    reporterId: 'rep-david-okafor',
    userId: 'user-david-okafor',
    legalName: 'Siddharth Deshmukh',
    panMasked: 'CDESD****P',
    panVerified: true,
    settlementMethod: 'UPI',
    upiId: 'siddharth.press@okaxis',
    razorpayLinkedAccountId: 'acc_sbx_siddharth_d',
    routeStatus: 'VERIFIED',
    annualMarketplaceGrossInr: 3420,
    tdsSec194OApplicable: false,
    legalIndemnityAcceptedAt: '2026-02-01T09:00:00.000Z',
    updatedAt: '2026-11-27T08:45:00.000Z',
  },
];

interface PersistedEcosystemState {
  profiles: ReporterProfile[];
  affiliations: ReporterAffiliation[];
  invites: ReporterOrgInvite[];
  applications: ReporterApplication[];
  ratings: ReporterRating[];
  kycRecords: ReporterSettlementKYC[];
}

class ReporterEcosystemService {
  private profiles: Map<string, ReporterProfile> = new Map();
  private affiliations: Map<string, ReporterAffiliation> = new Map();
  private invites: Map<string, ReporterOrgInvite> = new Map();
  private applications: Map<string, ReporterApplication> = new Map();
  private ratings: Map<string, ReporterRating> = new Map();
  private kycRecords: Map<string, ReporterSettlementKYC> = new Map();

  constructor() {
    this.hydrate();
  }

  private seedDefaults() {
    for (const p of SEED_REPORTERS) this.profiles.set(p.reporterId, p);
    for (const a of SEED_AFFILIATIONS) this.affiliations.set(a.affiliationId, a);
    for (const r of SEED_RATINGS) this.ratings.set(r.ratingId, r);
    for (const app of SEED_APPLICATIONS) this.applications.set(app.applicationId, app);
    for (const k of SEED_KYC) this.kycRecords.set(k.reporterId, k);
  }

  private hydrate() {
    if (!hasLocalStorage()) return;
    const saved = readLocalJson<PersistedEcosystemState | null>(ECOSYSTEM_STORAGE_KEY, null);
    if (!saved) return;
    if (Array.isArray(saved.profiles)) {
      for (const p of saved.profiles) this.profiles.set(p.reporterId, p);
    }
    if (Array.isArray(saved.affiliations)) {
      for (const a of saved.affiliations) this.affiliations.set(a.affiliationId, a);
    }
    if (Array.isArray(saved.invites)) {
      for (const i of saved.invites) this.invites.set(i.inviteId, i);
    }
    if (Array.isArray(saved.applications)) {
      for (const ap of saved.applications) this.applications.set(ap.applicationId, ap);
    }
    if (Array.isArray(saved.ratings)) {
      for (const r of saved.ratings) this.ratings.set(r.ratingId, r);
    }
    if (Array.isArray(saved.kycRecords)) {
      for (const k of saved.kycRecords) this.kycRecords.set(k.reporterId, k);
    }
  }

  private persist() {
    if (!hasLocalStorage()) return;
    writeLocalJson(ECOSYSTEM_STORAGE_KEY, {
      profiles: Array.from(this.profiles.values()),
      affiliations: Array.from(this.affiliations.values()),
      invites: Array.from(this.invites.values()),
      applications: Array.from(this.applications.values()),
      ratings: Array.from(this.ratings.values()),
      kycRecords: Array.from(this.kycRecords.values()),
    });
  }

  // ---------------------------------------------------------------------------
  // 1. REPUTATION SCORE, TIERS & DYNAMIC MARKETPLACE PRICE CAPS
  // ---------------------------------------------------------------------------

  public computeReputationSummary(profile: Partial<ReporterProfile>): {
    score: number;
    tier: ReputationTier;
    policy: ReputationPriceCapPolicy;
    nextTier: ReputationTier | null;
    nextTierRequirements: string[];
  } {
    const originality = Math.min(100, Math.max(0, profile.originalityScore ?? 80));
    const verifiedStories = Math.max(
      profile.verifiedOriginalReports ?? 0,
      profile.articlesPublishedCount ?? 0
    );
    const avgRating = profile.averageRating ?? 0;
    const ratingsCount = profile.ratingsCount ?? 0;
    const strikes = profile.strikesCount ?? 0;
    const sales = profile.marketplaceSales ?? 0;

    // Deterministic weighted score (0-100) based purely on factual editorial performance
    const originalityComponent = originality * 0.4; // up to 40 pts
    const volumeComponent = Math.min(25, verifiedStories * 0.5); // up to 25 pts (50 stories = full)
    const ratingComponent = ratingsCount > 0 ? (avgRating / 5) * 25 : 10; // up to 25 pts
    const salesComponent = Math.min(10, sales * 0.5); // up to 10 pts
    const strikePenalty = strikes * 20;

    const score = Math.max(
      0,
      Math.min(100, Math.round(originalityComponent + volumeComponent + ratingComponent + salesComponent - strikePenalty))
    );

    const qualifies = (t: ReputationTier): boolean => {
      const p = REPUTATION_PRICE_CAPS[t];
      return (
        score >= p.minReputationScore &&
        verifiedStories >= p.minVerifiedStories &&
        (p.minAverageRating === 0 || (ratingsCount > 0 && avgRating >= p.minAverageRating)) &&
        strikes <= p.maxAllowedStrikes
      );
    };

    let tier: ReputationTier = 'BRONZE';
    if (qualifies('PLATINUM')) tier = 'PLATINUM';
    else if (qualifies('GOLD')) tier = 'GOLD';
    else if (qualifies('SILVER')) tier = 'SILVER';

    const order: ReputationTier[] = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'];
    const currentIdx = order.indexOf(tier);
    const nextTier = currentIdx < order.length - 1 ? order[currentIdx + 1] : null;
    const nextTierRequirements: string[] = [];

    if (nextTier) {
      const target = REPUTATION_PRICE_CAPS[nextTier];
      if (verifiedStories < target.minVerifiedStories) {
        nextTierRequirements.push(
          `${target.minVerifiedStories - verifiedStories} more verified stories (newsroom or marketplace)`
        );
      }
      if (avgRating < target.minAverageRating || ratingsCount === 0) {
        nextTierRequirements.push(`Maintain ${target.minAverageRating.toFixed(1)}+ verified publisher rating`);
      }
      if (score < target.minReputationScore) {
        nextTierRequirements.push(`Reach ${target.minReputationScore}+ Reputation Score (currently ${score})`);
      }
      if (strikes > target.maxAllowedStrikes) {
        nextTierRequirements.push(`Zero active originality/defamation strikes required`);
      }
    }

    return {
      score,
      tier,
      policy: REPUTATION_PRICE_CAPS[tier],
      nextTier,
      nextTierRequirements,
    };
  }

  public getPriceCapForReporter(
    profile: Partial<ReporterProfile>,
    listingType: ListingType
  ): {
    min: number;
    max: number;
    tier: ReputationTier;
    tierLabel: string;
    nextTier: ReputationTier | null;
    nextTierMax?: number;
  } {
    const summary = this.computeReputationSummary(profile);
    const key = listingType in summary.policy.caps ? listingType : 'STANDARD';
    const range = summary.policy.caps[key];
    const nextTierMax = summary.nextTier ? REPUTATION_PRICE_CAPS[summary.nextTier].caps[key].max : undefined;

    return {
      min: range.min,
      max: range.max,
      tier: summary.tier,
      tierLabel: summary.policy.label,
      nextTier: summary.nextTier,
      nextTierMax,
    };
  }

  public validateMarketplacePriceCap(
    profile: Partial<ReporterProfile>,
    listingType: ListingType,
    priceInr: number
  ): { valid: boolean; error?: string; min: number; max: number; tier: ReputationTier } {
    const cap = this.getPriceCapForReporter(profile, listingType);
    if (!Number.isFinite(priceInr) || priceInr < cap.min) {
      return {
        valid: false,
        error: `Minimum price for ${listingType} stories is ₹${cap.min}.`,
        min: cap.min,
        max: cap.max,
        tier: cap.tier,
      };
    }
    if (priceInr > cap.max) {
      const unlockMsg = cap.nextTier && cap.nextTierMax
        ? ` Unlock ${cap.nextTier} tier to price up to ₹${cap.nextTierMax}.`
        : '';
      return {
        valid: false,
        error: `Your current ${cap.tierLabel} cap for ${listingType} stories is ₹${cap.min} – ₹${cap.max}.${unlockMsg}`,
        min: cap.min,
        max: cap.max,
        tier: cap.tier,
      };
    }
    return { valid: true, min: cap.min, max: cap.max, tier: cap.tier };
  }

  public getCommissionPercent(profile?: Partial<ReporterProfile>): number {
    return profile?.membershipTier === 'VERIFIED_PRO'
      ? REPORTER_MEMBERSHIP_PLANS.VERIFIED_PRO.marketplaceCommissionPercent
      : REPORTER_MEMBERSHIP_PLANS.FREE.marketplaceCommissionPercent;
  }

  public calculateMarketplaceSplit(params: {
    grossInr: number;
    reporterId: string;
  }): {
    grossInr: number;
    platformFeePercent: number;
    platformFeeInr: number;
    gstOnPlatformFeeInr: number;
    tdsSec194OInr: number;
    reporterNetInr: number;
    holdWindowHours: number;
    kycVerified: boolean;
    linkedAccountId?: string;
  } {
    const profile = this.getReporterById(params.reporterId);
    const kyc = this.getSettlementKyc(params.reporterId);
    const feePercent = this.getCommissionPercent(profile);
    const gross = Math.max(0, Number(params.grossInr) || 0);
    const platformFeeInr = Math.round((gross * feePercent) / 100);
    const gstOnPlatformFeeInr = Number((platformFeeInr * GST_RATE_ON_PLATFORM_FEE).toFixed(2));

    const projectedAnnual = (kyc?.annualMarketplaceGrossInr || 0) + gross;
    const tdsSec194OInr =
      projectedAnnual > TDS_194O_ANNUAL_THRESHOLD_INR ? Math.round(gross * 0.01) : 0;

    const reporterNetInr = Math.max(0, gross - platformFeeInr - tdsSec194OInr);

    return {
      grossInr: gross,
      platformFeePercent: feePercent,
      platformFeeInr,
      gstOnPlatformFeeInr,
      tdsSec194OInr,
      reporterNetInr,
      holdWindowHours: ROUTE_DISPUTE_HOLD_HOURS,
      kycVerified: kyc?.routeStatus === 'VERIFIED',
      linkedAccountId: kyc?.razorpayLinkedAccountId,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. CROSS-TRACK DUPLICATE STORY LOCK (NEWSROOM <-> MARKETPLACE SEPARATION)
  // ---------------------------------------------------------------------------

  public checkCrossTrackDuplicateLock(params: {
    headline: string;
    bodyContent: string;
    targetChannel: 'NEWSROOM_DISPATCH' | 'MARKETPLACE_LISTING';
    targetTenantId?: string;
    reporterId?: string;
    excludeArticleId?: string;
  }): {
    allowed: boolean;
    reason?: string;
    similarityPercent: number;
    matchedHeadline?: string;
    matchedSource?: 'NEWSROOM' | 'MARKETPLACE';
  } {
    const candidate = {
      headline: params.headline.trim(),
      bodyContent: params.bodyContent.trim(),
    };
    if (!candidate.headline || !candidate.bodyContent) {
      return { allowed: true, similarityPercent: 0 };
    }

    const newsroomArticles = newsSubmissionService
      .getArticles()
      .filter((a) => a.articleId !== params.excludeArticleId);

    const newsroomTargets: ArticleComparisonTarget[] = newsroomArticles.map((a) => ({
      articleId: a.articleId,
      headline: a.headline,
      bodyContent: a.bodyContent || a.summary || '',
      byline: a.byline,
      tenantId: a.tenantId,
      submittedAt: a.createdAt,
      district: a.district,
      state: a.state,
    }));

    const marketplaceTargets: ArticleComparisonTarget[] = marketplaceService
      .getListings({ status: 'ACTIVE' })
      .filter((l) => l.newsId !== params.excludeArticleId)
      .map((l) => ({
        articleId: l.newsId,
        headline: l.title,
        bodyContent: l.shortDescription || l.title,
        byline: l.reporterByline || l.reporterName || 'Reporter',
        tenantId: l.sourceTenantId || 'marketplace',
        submittedAt: l.publishedAt,
        district: l.district,
        state: l.state,
      }));

    // Check against existing newsroom dispatches
    const newsMatches = originalityDetector.compareAgainstExistingNews(candidate, newsroomTargets);
    const topNewsMatch = newsMatches[0];
    if (topNewsMatch && topNewsMatch.overallSimilarityPercent >= 65) {
      const sameOrg = params.targetTenantId && topNewsMatch.targetTenantId === params.targetTenantId;
      if (params.targetChannel === 'MARKETPLACE_LISTING' && topNewsMatch.targetTenantId !== 'freelance_open') {
        return {
          allowed: false,
          similarityPercent: topNewsMatch.overallSimilarityPercent,
          matchedHeadline: topNewsMatch.targetHeadline,
          matchedSource: 'NEWSROOM',
          reason: `Story-Level Lock: This dispatch closely matches (${topNewsMatch.overallSimilarityPercent}%) a story already submitted to a newsroom ("${topNewsMatch.targetHeadline}"). Affiliated newsroom dispatches cannot be resold on the Marketplace—file a separate original story instead.`,
        };
      }
      if (params.targetChannel === 'NEWSROOM_DISPATCH' && !sameOrg) {
        return {
          allowed: false,
          similarityPercent: topNewsMatch.overallSimilarityPercent,
          matchedHeadline: topNewsMatch.targetHeadline,
          matchedSource: 'NEWSROOM',
          reason: `Cross-Organization Duplicate Lock: A ${topNewsMatch.overallSimilarityPercent}% similar story ("${topNewsMatch.targetHeadline}") was already filed to another publication. Sending the same story to multiple publications is blocked.`,
        };
      }
    }

    // Check against active marketplace listings (especially sold/exclusive ones)
    const mktMatches = originalityDetector.compareAgainstExistingNews(candidate, marketplaceTargets);
    const topMktMatch = mktMatches[0];
    if (topMktMatch && topMktMatch.overallSimilarityPercent >= 65) {
      return {
        allowed: false,
        similarityPercent: topMktMatch.overallSimilarityPercent,
        matchedHeadline: topMktMatch.targetHeadline,
        matchedSource: 'MARKETPLACE',
        reason: `Marketplace Duplicate Lock: A ${topMktMatch.overallSimilarityPercent}% similar story ("${topMktMatch.targetHeadline}") is already active on the News Marketplace.`,
      };
    }

    return {
      allowed: true,
      similarityPercent: Math.max(
        topNewsMatch?.overallSimilarityPercent || 0,
        topMktMatch?.overallSimilarityPercent || 0
      ),
    };
  }

  // ---------------------------------------------------------------------------
  // 3. REPORTER PROFILES & TALENT DIRECTORY QUERIES
  // ---------------------------------------------------------------------------

  public getAllReporters(): ReporterProfile[] {
    return Array.from(this.profiles.values())
      .map((p) => {
        const rep = this.computeReputationSummary(p);
        return {
          ...p,
          reputationScore: rep.score,
          reputationTier: rep.tier,
        };
      })
      .sort((a, b) => (b.reputationScore || 0) - (a.reputationScore || 0));
  }

  public getReporterById(reporterId: string): ReporterProfile | undefined {
    const direct = this.profiles.get(reporterId);
    if (direct) {
      const rep = this.computeReputationSummary(direct);
      return { ...direct, reputationScore: rep.score, reputationTier: rep.tier };
    }
    const byUser = Array.from(this.profiles.values()).find((p) => p.userId === reporterId);
    if (byUser) {
      const rep = this.computeReputationSummary(byUser);
      return { ...byUser, reputationScore: rep.score, reputationTier: rep.tier };
    }
    return undefined;
  }

  public getOrCreateProfileForUser(input: {
    userId: string;
    displayName: string;
    email?: string;
    tenantId?: string;
    phone?: string;
  }): ReporterProfile {
    const existing = Array.from(this.profiles.values()).find((p) => p.userId === input.userId);
    if (existing) return this.getReporterById(existing.reporterId)!;

    const now = new Date().toISOString();
    const reporterId = `rep_${input.userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || Date.now()}`;
    const created: ReporterProfile = {
      reporterId,
      personId: `person_${input.userId}`,
      userId: input.userId,
      tenantId: input.tenantId || 'freelance_open',
      reporterType: 'freelance_reporter',
      byline: input.displayName || 'Independent Reporter',
      avatarUrl: REPORTER_PORTRAIT_LIST[this.profiles.size % REPORTER_PORTRAIT_LIST.length],
      beats: ['General News', 'Civic Affairs'],
      bio: 'Verified NewsPress correspondent filing regional dispatches and independent marketplace stories.',
      verificationStatus: 'verified',
      originalityScore: 92,
      articlesPublishedCount: 0,
      marketplaceListingsCount: 0,
      totalEarningsCents: 0,
      availableBalanceCents: 0,
      currency: 'INR',
      originalFieldReports: 0,
      verifiedOriginalReports: 0,
      firstRecordedSubmissions: 0,
      independentReports: 0,
      duplicateReports: 0,
      confirmedDuplicates: 0,
      disputedReports: 0,
      corrections: 0,
      marketplaceSales: 0,
      marketplaceRevenue: 0,
      publicPhone: input.phone || '+91 98000 00000',
      allowPublicCalls: true,
      callAvailabilityHours: '08:00 AM – 08:00 PM IST',
      mediaFormats: ['PRINT', 'BOTH'],
      languages: ['English', 'Hindi'],
      state: 'Maharashtra',
      districts: ['Regional'],
      reputationTier: 'BRONZE',
      reputationScore: 47,
      averageStoryScore: 85,
      averageRating: 0,
      ratingsCount: 0,
      strikesCount: 0,
      exclusiveStaffTenantId: null,
      membershipTier: 'FREE',
      kycRouteStatus: 'NOT_STARTED',
      employmentType: 'FREELANCE',
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };

    this.profiles.set(reporterId, created);
    this.persist();
    return this.getReporterById(reporterId)!;
  }

  public updateReporterPublicProfile(
    reporterId: string,
    updates: {
      byline?: string;
      bio?: string;
      publicPhone?: string;
      allowPublicCalls?: boolean;
      callAvailabilityHours?: string;
      beats?: string[];
      districts?: string[];
      state?: string;
      languages?: string[];
      mediaFormats?: ReporterMediaFormat[];
      pressCardNumber?: string;
    }
  ): ReporterProfile {
    const existing = this.profiles.get(reporterId);
    if (!existing) throw new Error('Reporter profile not found.');

    const sanitizedBio = updates.bio !== undefined ? updates.bio.trim().slice(0, 500) : existing.bio;
    const updated: ReporterProfile = {
      ...existing,
      byline: updates.byline !== undefined ? updates.byline.trim().slice(0, 80) || existing.byline : existing.byline,
      bio: sanitizedBio,
      publicPhone: updates.publicPhone !== undefined ? updates.publicPhone.trim().slice(0, 24) : existing.publicPhone,
      allowPublicCalls: updates.allowPublicCalls !== undefined ? updates.allowPublicCalls : existing.allowPublicCalls,
      callAvailabilityHours:
        updates.callAvailabilityHours !== undefined
          ? updates.callAvailabilityHours.trim().slice(0, 60)
          : existing.callAvailabilityHours,
      beats: updates.beats && updates.beats.length > 0 ? updates.beats.slice(0, 8) : existing.beats,
      districts: updates.districts && updates.districts.length > 0 ? updates.districts.slice(0, 8) : existing.districts,
      state: updates.state !== undefined ? updates.state.trim().slice(0, 60) : existing.state,
      languages: updates.languages && updates.languages.length > 0 ? updates.languages.slice(0, 6) : existing.languages,
      mediaFormats:
        updates.mediaFormats && updates.mediaFormats.length > 0 ? updates.mediaFormats : existing.mediaFormats,
      pressCardNumber:
        updates.pressCardNumber !== undefined ? updates.pressCardNumber.trim().slice(0, 40) : existing.pressCardNumber,
      updatedAt: new Date().toISOString(),
    };

    this.profiles.set(reporterId, updated);
    this.persist();
    return this.getReporterById(reporterId)!;
  }

  public setMembershipTier(reporterId: string, tier: 'FREE' | 'VERIFIED_PRO'): ReporterProfile {
    const existing = this.profiles.get(reporterId);
    if (!existing) throw new Error('Reporter profile not found.');
    const updated: ReporterProfile = {
      ...existing,
      membershipTier: tier,
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(reporterId, updated);
    this.persist();
    return this.getReporterById(reporterId)!;
  }

  // ---------------------------------------------------------------------------
  // 4. HYBRID AFFILIATIONS, QUALITY PARITY & 3-WAY ONBOARDING
  // ---------------------------------------------------------------------------

  public getAffiliationsForTenant(tenantId: string): ReporterAffiliation[] {
    return Array.from(this.affiliations.values()).filter(
      (a) => a.tenantId === tenantId && a.status !== 'RELEASED'
    );
  }

  public getAffiliationsForReporter(reporterId: string): ReporterAffiliation[] {
    return Array.from(this.affiliations.values()).filter(
      (a) => a.reporterId === reporterId && a.status === 'ACTIVE'
    );
  }

  public getQualityParityForAffiliation(affiliation: ReporterAffiliation): QualityParityReport {
    const profile = this.getReporterById(affiliation.reporterId);
    const platformAvg = profile?.averageStoryScore ?? profile?.originalityScore ?? 85;
    const orgAvg = affiliation.avgStoryScoreForOrg || platformAvg;
    const delta = Math.round(orgAvg - platformAvg);

    if (delta <= -12) {
      return {
        orgAvgScore: orgAvg,
        platformAvgScore: platformAvg,
        delta,
        status: 'QUALITY_DROP',
        summary: `Stories filed to your desk average ${Math.abs(delta)} pts below this reporter's platform average.`,
      };
    }
    if (delta <= -5) {
      return {
        orgAvgScore: orgAvg,
        platformAvgScore: platformAvg,
        delta,
        status: 'MONITOR',
        summary: `Slightly below platform average (${delta} pts). Review beat priority with reporter.`,
      };
    }
    return {
      orgAvgScore: orgAvg,
      platformAvgScore: platformAvg,
      delta,
      status: 'PARITY_HEALTHY',
      summary: `Consistent story quality delivered to your desk (${delta >= 0 ? `+${delta}` : delta} pts vs platform average).`,
    };
  }

  public createOrgInvite(input: {
    tenantId: string;
    organizationName: string;
    organizationType: MediaOrganizationType;
    targetReporterId?: string;
    targetReporterName?: string;
    employmentType: AffiliationEmploymentType;
    arrangementType: NewsroomArrangementType;
    mediaScope: ReporterMediaFormat;
    beats: string[];
    districts: string[];
    message?: string;
    invitedByUserId: string;
    invitedByName: string;
  }): ReporterOrgInvite {
    const now = new Date();
    const token = `np_inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const invite: ReporterOrgInvite = {
      inviteId: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      token,
      tenantId: input.tenantId,
      organizationName: input.organizationName,
      organizationType: input.organizationType,
      targetReporterId: input.targetReporterId,
      targetReporterName: input.targetReporterName,
      employmentType: input.employmentType,
      arrangementType: input.arrangementType,
      mediaScope: input.mediaScope,
      beats: input.beats.length > 0 ? input.beats : ['General News'],
      districts: input.districts.length > 0 ? input.districts : ['District Desk'],
      message: input.message?.trim().slice(0, 300),
      invitedByUserId: input.invitedByUserId,
      invitedByName: input.invitedByName,
      status: 'PENDING',
      expiresAt: new Date(now.getTime() + 14 * 86400 * 1000).toISOString(),
      createdAt: now.toISOString(),
    };

    this.invites.set(invite.inviteId, invite);
    this.persist();
    return invite;
  }

  public getInvitesForTenant(tenantId: string): ReporterOrgInvite[] {
    return Array.from(this.invites.values())
      .filter((i) => i.tenantId === tenantId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getInvitesForReporter(reporterId: string): ReporterOrgInvite[] {
    return Array.from(this.invites.values())
      .filter((i) => i.targetReporterId === reporterId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getInviteByToken(token: string): ReporterOrgInvite | undefined {
    const clean = token.trim();
    return Array.from(this.invites.values()).find((i) => i.token === clean || i.inviteId === clean);
  }

  public revokeInvite(inviteId: string, tenantId: string): void {
    const inv = this.invites.get(inviteId);
    if (!inv || inv.tenantId !== tenantId) throw new Error('Invite not found.');
    inv.status = 'REVOKED';
    inv.respondedAt = new Date().toISOString();
    this.invites.set(inviteId, inv);
    this.persist();
  }

  public acceptInvite(params: {
    tokenOrInviteId: string;
    reporterId: string;
  }): { invite: ReporterOrgInvite; affiliation: ReporterAffiliation } {
    const invite = this.getInviteByToken(params.tokenOrInviteId);
    if (!invite) throw new Error('Invitation link is invalid or not found.');
    if (invite.status !== 'PENDING') throw new Error(`This invitation is already ${invite.status.toLowerCase()}.`);
    if (new Date(invite.expiresAt).getTime() < Date.now()) {
      invite.status = 'EXPIRED';
      this.invites.set(invite.inviteId, invite);
      this.persist();
      throw new Error('This invitation link has expired.');
    }

    const profile = this.profiles.get(params.reporterId);
    if (!profile) throw new Error('Reporter profile not found.');

    // Enforce Hybrid Affiliation Rule: Staff Reporters belong to 1 exclusive organization
    if (
      invite.employmentType === 'STAFF' &&
      profile.exclusiveStaffTenantId &&
      profile.exclusiveStaffTenantId !== invite.tenantId
    ) {
      throw new Error(
        'Staff Exclusivity Lock: You are currently an active Staff Reporter for another organization. Release your current staff affiliation before joining a new staff role.'
      );
    }

    const now = new Date().toISOString();
    invite.status = 'ACCEPTED';
    invite.respondedAt = now;
    this.invites.set(invite.inviteId, invite);

    const affiliation = this.upsertAffiliation({
      reporter: profile,
      tenantId: invite.tenantId,
      organizationName: invite.organizationName,
      organizationType: invite.organizationType,
      employmentType: invite.employmentType,
      arrangementType: invite.arrangementType,
      mediaScope: invite.mediaScope,
      beats: invite.beats,
      districts: invite.districts,
    });

    this.persist();
    return { invite, affiliation };
  }

  private upsertAffiliation(input: {
    reporter: ReporterProfile;
    tenantId: string;
    organizationName: string;
    organizationType: MediaOrganizationType;
    employmentType: AffiliationEmploymentType;
    arrangementType: NewsroomArrangementType;
    mediaScope: ReporterMediaFormat;
    beats: string[];
    districts: string[];
  }): ReporterAffiliation {
    const now = new Date().toISOString();
    const existing = Array.from(this.affiliations.values()).find(
      (a) => a.reporterId === input.reporter.reporterId && a.tenantId === input.tenantId
    );

    const affiliationId = existing?.affiliationId || `aff_${input.reporter.reporterId}_${input.tenantId}`;
    const affiliation: ReporterAffiliation = {
      affiliationId,
      reporterId: input.reporter.reporterId,
      reporterName: input.reporter.byline,
      tenantId: input.tenantId,
      organizationName: input.organizationName,
      organizationType: input.organizationType,
      employmentType: input.employmentType,
      arrangementType: input.arrangementType,
      mediaScope: input.mediaScope,
      assignedBeats: input.beats,
      assignedDistricts: input.districts,
      pressCardNumber:
        existing?.pressCardNumber ||
        `NP-${input.organizationName.slice(0, 2).toUpperCase()}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'ACTIVE',
      storiesSubmittedToOrg: existing?.storiesSubmittedToOrg || 0,
      storiesApprovedByOrg: existing?.storiesApprovedByOrg || 0,
      avgStoryScoreForOrg: existing?.avgStoryScoreForOrg || input.reporter.averageStoryScore || 86,
      joinedAt: existing?.joinedAt || now,
      updatedAt: now,
    };

    this.affiliations.set(affiliationId, affiliation);

    // Update exclusive staff lock only for STAFF employment type
    if (input.employmentType === 'STAFF') {
      input.reporter.exclusiveStaffTenantId = input.tenantId;
      input.reporter.reporterType = 'staff_reporter';
      input.reporter.tenantId = input.tenantId;
      input.reporter.updatedAt = now;
      this.profiles.set(input.reporter.reporterId, input.reporter);
    }

    return affiliation;
  }

  public releaseAffiliation(affiliationId: string): void {
    const aff = this.affiliations.get(affiliationId);
    if (!aff) throw new Error('Affiliation not found.');
    aff.status = 'RELEASED';
    aff.updatedAt = new Date().toISOString();
    this.affiliations.set(affiliationId, aff);

    const profile = this.profiles.get(aff.reporterId);
    if (profile && profile.exclusiveStaffTenantId === aff.tenantId) {
      profile.exclusiveStaffTenantId = null;
      profile.reporterType = 'freelance_reporter';
      profile.tenantId = 'freelance_open';
      profile.updatedAt = new Date().toISOString();
      this.profiles.set(profile.reporterId, profile);
    }
    this.persist();
  }

  // Open Media House Directory & Reporter Self-Applications
  public getOpenMediaHouses(currentTenant?: {
    tenantId: string;
    organizationName: string;
  }): MediaHouseDirectoryEntry[] {
    const list = [...SEED_MEDIA_HOUSES];
    if (currentTenant && !list.some((m) => m.tenantId === currentTenant.tenantId)) {
      list.unshift({
        tenantId: currentTenant.tenantId,
        organizationName: currentTenant.organizationName,
        organizationType: 'HYBRID',
        state: 'Pan-India',
        districtsCovered: ['Regional & Metro Desks'],
        languages: ['English', 'Hindi', 'Regional'],
        openRoles: ['ACCREDITED_CORRESPONDENT', 'FREELANCE', 'STRINGER'],
        arrangementSummary: 'Official newsroom accreditation; independent Marketplace licensing permitted for separate exclusives',
        description: 'Active NewsPress publishing workspace accepting district correspondents and independent video/print contributors.',
        verified: true,
      });
    }
    return list;
  }

  public submitApplicationToMediaHouse(input: {
    reporterId: string;
    tenantId: string;
    organizationName: string;
    organizationType: MediaOrganizationType;
    requestedEmploymentType: AffiliationEmploymentType;
    mediaScope: ReporterMediaFormat;
    proposedBeats: string[];
    proposedDistricts: string[];
    coverNote: string;
  }): ReporterApplication {
    const profile = this.getReporterById(input.reporterId);
    if (!profile) throw new Error('Reporter profile not found.');

    if (
      input.requestedEmploymentType === 'STAFF' &&
      profile.exclusiveStaffTenantId &&
      profile.exclusiveStaffTenantId !== input.tenantId
    ) {
      throw new Error(
        'You already hold an exclusive Staff Reporter position at another organization. Apply as a Freelance/Stringer or release your current staff lock first.'
      );
    }

    const existingPending = Array.from(this.applications.values()).find(
      (a) =>
        a.reporterId === input.reporterId &&
        a.tenantId === input.tenantId &&
        a.status === 'PENDING'
    );
    if (existingPending) {
      throw new Error('You already have a pending application with this media organization.');
    }

    const now = new Date().toISOString();
    const app: ReporterApplication = {
      applicationId: `app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reporterId: profile.reporterId,
      reporterName: profile.byline,
      reporterPhone: profile.publicPhone,
      reporterOriginalityScore: profile.originalityScore,
      reporterReputationTier: profile.reputationTier || 'BRONZE',
      reporterRating: profile.averageRating || 0,
      tenantId: input.tenantId,
      organizationName: input.organizationName,
      organizationType: input.organizationType,
      requestedEmploymentType: input.requestedEmploymentType,
      mediaScope: input.mediaScope,
      proposedBeats: input.proposedBeats.length > 0 ? input.proposedBeats : profile.beats,
      proposedDistricts: input.proposedDistricts.length > 0 ? input.proposedDistricts : profile.districts || ['Regional'],
      coverNote: input.coverNote.trim().slice(0, 400),
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };

    this.applications.set(app.applicationId, app);
    this.persist();
    return app;
  }

  public getApplicationsForTenant(tenantId: string): ReporterApplication[] {
    return Array.from(this.applications.values())
      .filter((a) => a.tenantId === tenantId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getApplicationsForReporter(reporterId: string): ReporterApplication[] {
    return Array.from(this.applications.values())
      .filter((a) => a.reporterId === reporterId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public reviewApplication(params: {
    applicationId: string;
    decision: 'APPROVED' | 'DECLINED';
    reviewerName: string;
    arrangementType?: NewsroomArrangementType;
    reviewNote?: string;
  }): ReporterApplication {
    const app = this.applications.get(params.applicationId);
    if (!app) throw new Error('Application not found.');
    if (app.status !== 'PENDING') throw new Error('Application has already been reviewed.');

    const now = new Date().toISOString();
    app.status = params.decision;
    app.reviewedBy = params.reviewerName;
    app.reviewNote = params.reviewNote?.trim().slice(0, 240);
    app.updatedAt = now;
    this.applications.set(app.applicationId, app);

    if (params.decision === 'APPROVED') {
      const profile = this.profiles.get(app.reporterId);
      if (profile) {
        this.upsertAffiliation({
          reporter: profile,
          tenantId: app.tenantId,
          organizationName: app.organizationName,
          organizationType: app.organizationType,
          employmentType: app.requestedEmploymentType,
          arrangementType: params.arrangementType || 'ACCREDITATION_ID_ONLY',
          mediaScope: app.mediaScope,
          beats: app.proposedBeats,
          districts: app.proposedDistricts,
        });
      }
    }

    this.persist();
    return app;
  }

  // ---------------------------------------------------------------------------
  // 5. VERIFIED-ONLY PUBLISHER RATINGS (ANTI-FAKE-REVIEW PROTECTION)
  // ---------------------------------------------------------------------------

  public getRatingsForReporter(reporterId: string): ReporterRating[] {
    return Array.from(this.ratings.values())
      .filter((r) => r.reporterId === reporterId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public checkRatingEligibility(params: {
    reviewerTenantId: string;
    reporterId: string;
  }): {
    eligible: boolean;
    basis?: 'MARKETPLACE_PURCHASE' | 'NEWSROOM_APPROVAL';
    referenceId?: string;
    reason?: string;
  } {
    // 1. Check if tenant purchased a Marketplace story from this reporter
    const purchases = marketplaceService
      .getAllPurchases()
      .filter(
        (p) =>
          p.buyerTenantId === params.reviewerTenantId &&
          p.reporterId === params.reporterId &&
          p.status === 'completed'
      );

    if (purchases.length > 0) {
      return {
        eligible: true,
        basis: 'MARKETPLACE_PURCHASE',
        referenceId: purchases[0].purchaseId,
      };
    }

    // 2. Check if reporter has an active affiliation with this tenant
    const aff = Array.from(this.affiliations.values()).find(
      (a) => a.tenantId === params.reviewerTenantId && a.reporterId === params.reporterId && a.status === 'ACTIVE'
    );
    if (aff) {
      return {
        eligible: true,
        basis: 'NEWSROOM_APPROVAL',
        referenceId: aff.affiliationId,
      };
    }

    return {
      eligible: false,
      reason: 'Only verified publishers who have purchased a story from or accredited this reporter can submit a rating.',
    };
  }

  public submitVerifiedRating(input: {
    reporterId: string;
    reviewerTenantId: string;
    reviewerOrgName: string;
    reviewerUserId: string;
    reviewerUserName: string;
    stars: number;
    accuracyScore: number;
    timelinessScore: number;
    comment: string;
  }): ReporterRating {
    const eligibility = this.checkRatingEligibility({
      reviewerTenantId: input.reviewerTenantId,
      reporterId: input.reporterId,
    });
    if (!eligibility.eligible || !eligibility.basis || !eligibility.referenceId) {
      throw new Error(eligibility.reason || 'Rating not permitted.');
    }

    const stars = Math.min(5, Math.max(1, Math.round(input.stars)));
    const accuracyScore = Math.min(5, Math.max(1, Math.round(input.accuracyScore)));
    const timelinessScore = Math.min(5, Math.max(1, Math.round(input.timelinessScore)));

    const rating: ReporterRating = {
      ratingId: `rat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reporterId: input.reporterId,
      reviewerTenantId: input.reviewerTenantId,
      reviewerOrgName: input.reviewerOrgName,
      reviewerUserId: input.reviewerUserId,
      reviewerUserName: input.reviewerUserName,
      verificationBasis: eligibility.basis,
      referenceId: eligibility.referenceId,
      stars,
      accuracyScore,
      timelinessScore,
      comment: input.comment.trim().slice(0, 400),
      createdAt: new Date().toISOString(),
    };

    this.ratings.set(rating.ratingId, rating);

    // Recalculate reporter rating & tier
    const profile = this.profiles.get(input.reporterId);
    if (profile) {
      const allRatings = this.getRatingsForReporter(input.reporterId);
      const avg = allRatings.reduce((acc, r) => acc + r.stars, 0) / allRatings.length;
      profile.averageRating = Number(avg.toFixed(1));
      profile.ratingsCount = allRatings.length;
      const rep = this.computeReputationSummary(profile);
      profile.reputationScore = rep.score;
      profile.reputationTier = rep.tier;
      profile.updatedAt = new Date().toISOString();
      this.profiles.set(profile.reporterId, profile);
    }

    this.persist();
    return rating;
  }

  // ---------------------------------------------------------------------------
  // 6. MARKETPLACE-ONLY SETTLEMENT KYC (RAZORPAY ROUTE LINKED ACCOUNT)
  // ---------------------------------------------------------------------------

  public getSettlementKyc(reporterId: string): ReporterSettlementKYC | undefined {
    return this.kycRecords.get(reporterId);
  }

  public async onboardMarketplaceRouteKyc(input: {
    reporterId: string;
    userId: string;
    legalName: string;
    panNumber: string;
    settlementMethod: 'BANK' | 'UPI';
    bankAccountNumber?: string;
    ifscCode?: string;
    upiId?: string;
    email?: string;
    phone?: string;
    indemnityAccepted: boolean;
  }): Promise<ReporterSettlementKYC> {
    if (!input.indemnityAccepted) {
      throw new Error('You must accept the Independent Seller & Originality Liability Declaration.');
    }

    const cleanPan = input.panNumber.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      throw new Error('Please enter a valid 10-character Indian PAN (e.g., ABCDE1234F).');
    }

    if (input.settlementMethod === 'UPI') {
      if (!input.upiId || !/^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/.test(input.upiId.trim())) {
        throw new Error('Please enter a valid UPI ID (e.g., name@okaxis).');
      }
    } else {
      if (!input.bankAccountNumber || input.bankAccountNumber.trim().length < 8) {
        throw new Error('Please enter a valid bank account number.');
      }
      if (!input.ifscCode || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(input.ifscCode.trim().toUpperCase())) {
        throw new Error('Please enter a valid 11-character IFSC code (e.g., HDFC0001204).');
      }
    }

    let linkedAccountId = `acc_sbx_${input.reporterId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`;
    let routeStatus: 'VERIFIED' | 'PENDING' = 'VERIFIED';

    if (typeof window !== 'undefined') {
      try {
        const res = await authFetch('/api/payments/razorpay/route/linked-account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reporterId: input.reporterId,
            legalName: input.legalName.trim(),
            email: input.email || `${input.reporterId}@newspress.local`,
            phone: input.phone || '+919800000000',
            panNumber: cleanPan,
            settlementMethod: input.settlementMethod,
            bankAccountNumber: input.bankAccountNumber?.trim(),
            ifscCode: input.ifscCode?.trim().toUpperCase(),
            upiId: input.upiId?.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Settlement KYC onboarding failed.');
        }
        if (data.linkedAccountId) linkedAccountId = data.linkedAccountId;
        if (data.status === 'PENDING') routeStatus = 'PENDING';
      } catch (err: any) {
        if (err?.message && !err.message.includes('Failed to fetch')) {
          throw err;
        }
      }
    }

    const existing = this.kycRecords.get(input.reporterId);
    const now = new Date().toISOString();
    const panMasked = `${cleanPan.slice(0, 5)}****${cleanPan.slice(9)}`;
    const bankAccountMasked = input.bankAccountNumber
      ? `XXXX XXXX ${input.bankAccountNumber.trim().slice(-4)}`
      : undefined;

    const record: ReporterSettlementKYC = {
      reporterId: input.reporterId,
      userId: input.userId,
      legalName: input.legalName.trim(),
      panMasked,
      panVerified: true,
      settlementMethod: input.settlementMethod,
      bankAccountMasked,
      ifscCode: input.ifscCode?.trim().toUpperCase(),
      upiId: input.upiId?.trim(),
      razorpayLinkedAccountId: linkedAccountId,
      routeStatus,
      annualMarketplaceGrossInr: existing?.annualMarketplaceGrossInr || 0,
      tdsSec194OApplicable: (existing?.annualMarketplaceGrossInr || 0) > TDS_194O_ANNUAL_THRESHOLD_INR,
      legalIndemnityAcceptedAt: now,
      updatedAt: now,
    };

    this.kycRecords.set(input.reporterId, record);

    const profile = this.profiles.get(input.reporterId);
    if (profile) {
      profile.kycRouteStatus = routeStatus;
      profile.updatedAt = now;
      this.profiles.set(profile.reporterId, profile);
    }

    this.persist();
    return record;
  }
}

export const reporterEcosystemService = new ReporterEcosystemService();
