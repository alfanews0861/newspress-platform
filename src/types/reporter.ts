/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Reporter Ecosystem, Reputation, Affiliation & Marketplace Settlement Models
 */

export type ReporterType = 'staff_reporter' | 'freelance_reporter';
export type ReporterVerificationStatus = 'unverified' | 'pending_review' | 'verified' | 'suspended';

export type ReputationTier = 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM';
export type ReporterMediaFormat = 'PRINT' | 'YOUTUBE' | 'BOTH';
export type ReporterMembershipTier = 'FREE' | 'VERIFIED_PRO';
export type RouteKycStatus = 'NOT_STARTED' | 'PENDING' | 'VERIFIED';

export type AffiliationEmploymentType =
  | 'STAFF'
  | 'ACCREDITED_CORRESPONDENT'
  | 'FREELANCE'
  | 'STRINGER';

export type NewsroomArrangementType =
  | 'ACCREDITATION_ID_ONLY'
  | 'RETAINER_OFFLINE'
  | 'FREELANCE_OPEN';

export type MediaOrganizationType = 'NEWSPAPER' | 'YOUTUBE_CHANNEL' | 'HYBRID';

export interface PriceRangeInr {
  min: number;
  max: number;
}

export interface ReputationPriceCapPolicy {
  tier: ReputationTier;
  label: string;
  minReputationScore: number;
  minVerifiedStories: number;
  minAverageRating: number;
  maxAllowedStrikes: number;
  caps: {
    STANDARD: PriceRangeInr;
    PREMIUM: PriceRangeInr;
    FEATURE: PriceRangeInr;
    EXCLUSIVE: PriceRangeInr;
    INVESTIGATION: PriceRangeInr;
  };
}

export interface ReporterProfile {
  reporterId: string;
  personId: string;
  userId: string;
  tenantId: string; // Primary tenant ID or 'freelance_open' for independent reporters
  reporterType: ReporterType;
  byline: string;
  avatarUrl?: string;
  pressCardNumber?: string;
  pressCardIssuer?: string;
  pressCardExpiresAt?: string;
  beats: string[];
  bio: string;
  portfolioUrl?: string;
  verificationStatus: ReporterVerificationStatus;
  originalityScore: number; // 0-100 verified originality index
  articlesPublishedCount: number;
  marketplaceListingsCount: number;
  totalEarningsCents: number;
  availableBalanceCents: number;
  currency: string;

  // Factual Reputation Foundation (editorial/system modified only)
  originalFieldReports: number;
  verifiedOriginalReports: number;
  firstRecordedSubmissions: number;
  independentReports: number;
  duplicateReports: number;
  confirmedDuplicates: number;
  disputedReports: number;
  corrections: number;
  marketplaceSales: number;
  marketplaceRevenue: number;

  // Public Contact, Coverage & Media Format Capabilities
  publicPhone?: string;
  allowPublicCalls?: boolean; // Public by default; reporter can temporarily pause
  callAvailabilityHours?: string;
  mediaFormats?: ReporterMediaFormat[];
  languages?: string[];
  state?: string;
  districts?: string[];

  // Reputation Ranking, Verified Publisher Ratings & Marketplace Controls
  reputationTier?: ReputationTier;
  reputationScore?: number; // 0-100 deterministic score
  averageStoryScore?: number; // 0-100 editorial story score average
  averageRating?: number; // 0-5 from verified publishers only
  ratingsCount?: number;
  strikesCount?: number;
  exclusiveStaffTenantId?: string | null; // Set only for Staff 1-org lock; NEVER blocks separate Marketplace Exclusive selling
  membershipTier?: ReporterMembershipTier;
  kycRouteStatus?: RouteKycStatus;

  // Staff Reporter Management Extensions
  employmentType?: 'STAFF' | 'FREELANCE' | 'STRINGER' | 'CONTRIBUTOR';
  organizationId?: string;
  designation?: string;
  employeeCode?: string;
  joiningDate?: string;
  assignedDistricts?: string[];
  assignedBeats?: string[];
  assignedBureau?: string;
  editorIds?: string[];
  status?: 'ACTIVE' | 'SUSPENDED' | 'TRANSFERRED' | 'DEACTIVATED';

  createdAt: string;
  updatedAt: string;
}

export interface ReporterAffiliation {
  affiliationId: string;
  reporterId: string;
  reporterName: string;
  tenantId: string;
  organizationName: string;
  organizationType: MediaOrganizationType;
  employmentType: AffiliationEmploymentType;
  arrangementType: NewsroomArrangementType; // Informational only; internal newsroom compensation is offline/direct
  mediaScope: ReporterMediaFormat;
  assignedBeats: string[];
  assignedDistricts: string[];
  pressCardNumber?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'RELEASED';
  storiesSubmittedToOrg: number;
  storiesApprovedByOrg: number;
  avgStoryScoreForOrg: number;
  joinedAt: string;
  updatedAt: string;
}

export interface ReporterOrgInvite {
  inviteId: string;
  token: string;
  tenantId: string;
  organizationName: string;
  organizationType: MediaOrganizationType;
  targetReporterId?: string; // Set for direct Marketplace Talent invites; undefined for open shareable links
  targetReporterName?: string;
  employmentType: AffiliationEmploymentType;
  arrangementType: NewsroomArrangementType;
  mediaScope: ReporterMediaFormat;
  beats: string[];
  districts: string[];
  message?: string;
  invitedByUserId: string;
  invitedByName: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  createdAt: string;
  respondedAt?: string;
}

export interface ReporterApplication {
  applicationId: string;
  reporterId: string;
  reporterName: string;
  reporterPhone?: string;
  reporterOriginalityScore: number;
  reporterReputationTier: ReputationTier;
  reporterRating: number;
  tenantId: string;
  organizationName: string;
  organizationType: MediaOrganizationType;
  requestedEmploymentType: AffiliationEmploymentType;
  mediaScope: ReporterMediaFormat;
  proposedBeats: string[];
  proposedDistricts: string[];
  coverNote: string;
  status: 'PENDING' | 'APPROVED' | 'DECLINED' | 'WITHDRAWN';
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReporterRating {
  ratingId: string;
  reporterId: string;
  reviewerTenantId: string;
  reviewerOrgName: string;
  reviewerUserId: string;
  reviewerUserName: string;
  verificationBasis: 'MARKETPLACE_PURCHASE' | 'NEWSROOM_APPROVAL';
  referenceId: string; // purchaseId or articleId proving real transaction
  stars: number; // 1 to 5
  accuracyScore: number; // 1 to 5
  timelinessScore: number; // 1 to 5
  comment: string;
  createdAt: string;
}

export interface ReporterSettlementKYC {
  reporterId: string;
  userId: string;
  legalName: string;
  panMasked: string; // e.g., ABCDE****F
  panVerified: boolean;
  settlementMethod: 'BANK' | 'UPI';
  bankAccountMasked?: string;
  ifscCode?: string;
  upiId?: string;
  razorpayLinkedAccountId?: string;
  routeStatus: RouteKycStatus;
  annualMarketplaceGrossInr: number;
  tdsSec194OApplicable: boolean; // True when annual gross > INR 5,00,000
  legalIndemnityAcceptedAt?: string;
  updatedAt: string;
}

export interface MediaHouseDirectoryEntry {
  tenantId: string;
  organizationName: string;
  organizationType: MediaOrganizationType;
  state: string;
  districtsCovered: string[];
  languages: string[];
  openRoles: AffiliationEmploymentType[];
  arrangementSummary: string;
  description: string;
  verified: boolean;
}

export interface QualityParityReport {
  orgAvgScore: number;
  platformAvgScore: number;
  delta: number;
  status: 'PARITY_HEALTHY' | 'MONITOR' | 'QUALITY_DROP';
  summary: string;
}
