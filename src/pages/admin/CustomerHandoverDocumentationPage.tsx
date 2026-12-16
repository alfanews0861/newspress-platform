/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Platform — Phase 17 Customer Documentation & Operational Handover
 * Route: /admin/docs
 */

import React, { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import {
  BookOpen,
  Building2,
  Users,
  DollarSign,
  ShoppingBag,
  Newspaper,
  Key,
  Webhook,
  LifeBuoy,
  Flame,
  Database,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Info,
} from 'lucide-react';

export const CustomerHandoverDocumentationPage: React.FC = () => {
  const [activeSection, setActiveSection] = useState('onboarding');

  const sections = [
    { id: 'onboarding', label: '1. Publisher Onboarding', icon: Building2 },
    { id: 'reporters', label: '2. Reporter Network', icon: Users },
    { id: 'subscriptions', label: '3. Plans & Entitlements', icon: DollarSign },
    { id: 'marketplace', label: '4. Wire & Content Licensing', icon: ShoppingBag },
    { id: 'production', label: '5. Newspaper Press & PDF', icon: Newspaper },
    { id: 'api', label: '6. Enterprise API & Webhooks', icon: Key },
    { id: 'support', label: '7. Customer Support Desk', icon: LifeBuoy },
    { id: 'incidents', label: '8. Incident Runbooks & DR', icon: Flame },
    { id: 'limitations', label: '9. Environment Status & Limitations', icon: AlertTriangle },
  ];

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="pb-4 border-b border-[#dadce0]">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-black">
            Platform Operational Handover &amp; Documentation
          </h1>
          <Badge variant="blue" size="sm">
            Phase 17 Final
          </Badge>
        </div>
        <p className="text-sm text-[#5f6368] mt-1">
          Comprehensive production manual, architectural boundary contracts, operational runbooks, and known limitations.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Navigation Sidebar */}
        <div className="md:col-span-4 space-y-1">
          {sections.map((s) => {
            const Icon = s.icon;
            const isActive = activeSection === s.id;
            return (
              <button
                key={s.id}
                onClick={() => setActiveSection(s.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-colors ${
                  isActive
                    ? 'bg-[#e8f0fe] text-[#174ea6] border border-[#1a73e8]/30 font-semibold'
                    : 'text-[#3c4043] hover:text-black hover:bg-[#f1f3f4]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content Viewer */}
        <div className="md:col-span-8">
          <Card className="p-5 sm:p-6 border border-[#dadce0] bg-white space-y-6 text-xs text-[#3c4043] leading-relaxed">
            {activeSection === 'onboarding' && (
              <div>
                <h2 className="text-lg font-bold text-black mb-2">
                  1. Publisher Onboarding &amp; Tenant Provisioning
                </h2>
                <p className="text-[#5f6368] mb-4">
                  Newspaper organizations undergo a strictly controlled 6-stage lifecycle progression before production broadcasting:
                </p>
                <div className="p-3 bg-[#fef7e0] rounded-xl border border-[#fbbc04]/40 font-mono text-[#b06000] mb-4 text-[11px] overflow-x-auto">
                  INVITED → REGISTRATION_PENDING → VERIFICATION_PENDING → CONFIGURATION_PENDING → TRIAL_OR_SUBSCRIPTION_ACTIVE → ONBOARDING_COMPLETE
                </div>
                <h3 className="font-semibold text-black mt-4 mb-2">Mandatory Verification Gates:</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-[#3c4043]">
                  <li><strong className="text-black">Certificate of Incorporation &amp; Press Registration:</strong> Must be uploaded and approved by a platform super admin. Automatic bypass is strictly blocked.</li>
                  <li><strong className="text-black">Authorized Owner Account:</strong> Each publisher tenant has a root owner assigned with full organization management privileges.</li>
                  <li><strong className="text-black">Publication Timezone:</strong> Sets the daily press deadline cutoff for automatic edition locking.</li>
                  <li><strong className="text-black">Tenant Isolation Guarantee:</strong> Publisher A cannot inspect, search, or syndicate stories from Publisher B without an active licensed marketplace agreement.</li>
                </ul>
              </div>
            )}

            {activeSection === 'reporters' && (
              <div>
                <h2 className="text-lg font-bold text-black mb-2">
                  2. Reporter Network &amp; Newsroom Operations
                </h2>
                <p className="text-[#5f6368] mb-4">
                  NewsPress supports both staff correspondents and independent freelance reporters with clear rights boundaries:
                </p>
                <ul className="list-disc pl-5 space-y-2 text-[#3c4043]">
                  <li><strong className="text-black">Staff Reporters:</strong> Belong directly to a publisher tenant. Submissions enter the newsroom editorial review queue directly.</li>
                  <li><strong className="text-black">Freelance Reporters:</strong> Retain independent copyright. Can publish stories to the public NewsPress Marketplace Wire.</li>
                  <li><strong className="text-black">Field Evidence Authentication:</strong> Audio recordings and photo evidence capture SHA-256 hashes and EXIF metadata to ensure factual integrity.</li>
                  <li><strong className="text-black">Editorial Review &amp; Revisions:</strong> Desk editors can request revisions or comment with thread resolution tracking.</li>
                </ul>
              </div>
            )}

            {activeSection === 'subscriptions' && (
              <div>
                <h2 className="text-lg font-bold text-black mb-2">
                  3. Commercial Plans, Entitlements &amp; Metering
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 my-4">
                  <div className="overflow-hidden rounded-xl bg-white border border-[#1a73e8]/40">
                    <div className="h-1 w-full bg-[#1a73e8]" />
                    <div className="p-3">
                      <div className="font-bold text-[#174ea6]">Free Trial (₹0)</div>
                      <div className="text-[11px] text-[#5f6368] mt-1">2 Editions + 2 Videos (Lifetime) · 20 Desk Ops</div>
                    </div>
                  </div>
                  <div className="overflow-hidden rounded-xl bg-white border border-[#fbbc04]/60">
                    <div className="h-1 w-full bg-[#fbbc04]" />
                    <div className="p-3">
                      <div className="font-bold text-[#b06000]">Pay As You Go (₹499 Wallet)</div>
                      <div className="text-[11px] text-[#5f6368] mt-1">₹79/Ed · ₹39/Video · ₹3/Desk Op</div>
                    </div>
                  </div>
                  <div className="overflow-hidden rounded-xl bg-white border border-[#34a853]/50">
                    <div className="h-1 w-full bg-[#34a853]" />
                    <div className="p-3">
                      <div className="font-bold text-[#137333]">Newsroom Pro (₹2,999)</div>
                      <div className="text-[11px] text-[#5f6368] mt-1">30 Editions/mo · 20 Videos/mo · 200 Desk Ops</div>
                    </div>
                  </div>
                  <div className="overflow-hidden rounded-xl bg-white border border-[#ea4335]/50">
                    <div className="h-1 w-full bg-[#ea4335]" />
                    <div className="p-3">
                      <div className="font-bold text-[#c5221f]">Broadcast Pro (₹3,499)</div>
                      <div className="text-[11px] text-[#5f6368] mt-1">120 Videos/mo · 4 Weekly Editions · 300 Desk Ops</div>
                    </div>
                  </div>
                  <div className="overflow-hidden rounded-xl bg-white border border-[#1a73e8]/60">
                    <div className="h-1 w-full google-spectrum-bar" />
                    <div className="p-3">
                      <div className="font-bold text-black">Media House Max (₹9,999)</div>
                      <div className="text-[11px] text-[#5f6368] mt-1">90 Editions/mo · 60 Videos/mo · 600 Desk Ops</div>
                    </div>
                  </div>
                </div>
                <p className="text-[#5f6368]">
                  Plan limits are authoritatively enforced server-side via <code className="px-1 py-0.5 bg-[#f1f3f4] rounded text-black">SubscriptionEntitlementService</code>. When a quota is reached, operations fail deterministically with a structured <code className="px-1 py-0.5 bg-[#f1f3f4] rounded text-black">SubscriptionLimitExceededError</code>.
                </p>
              </div>
            )}

            {activeSection === 'marketplace' && (
              <div>
                <h2 className="text-lg font-bold text-black mb-2">
                  4. Marketplace Wire, Syndication &amp; Royalty Settlement
                </h2>
                <p className="text-[#5f6368] mb-3">
                  The marketplace facilitates content syndication between freelance reporters and newspaper publishers:
                </p>
                <div className="space-y-2 text-[#3c4043]">
                  <p>• <strong className="text-black">Revenue Split Formula:</strong> Configured at 70% Reporter Royalties, 15% Syndication Desk, and 15% NewsPress Platform Fee.</p>
                  <p>• <strong className="text-black">Settlement Escrow:</strong> Earnings enter a mandatory 7-day settlement hold window before becoming eligible for bank withdrawal.</p>
                  <p>• <strong className="text-black">Territorial Exclusivity:</strong> Exclusive licenses lock out any rival publication within the designated territory (e.g. IN-KA, IN-MH) for the duration of the license window.</p>
                  <p>• <strong className="text-black">Double-Entry Ledger Invariant:</strong> Every transaction generates matching debits and credits in minor currency units without float drift.</p>
                </div>
              </div>
            )}

            {activeSection === 'production' && (
              <div>
                <h2 className="text-lg font-bold text-black mb-2">
                  5. Newspaper Press &amp; Print PDF Generation
                </h2>
                <p className="text-[#5f6368] mb-3">
                  Newspaper editions transition through: PLANNED → OPEN → CONTENT_COLLECTION → DESIGNING → EDITORIAL_REVIEW → READY_TO_FINALIZE → FINALIZED.
                </p>
                <div className="p-4 bg-[#f8fafd] rounded-xl border border-[#dadce0] text-[#3c4043] space-y-2">
                  <div className="font-semibold text-[#b06000]">Preflight Validation Checklist:</div>
                  <p>• Resolution: Standard 72 DPI screen resolution.</p>
                  <p>• Bleed &amp; Slug: Standard 3mm bleed margin verified.</p>
                  <p>• Font Embedding: All headline and body fonts (Newsreader, Cinzel, Inter) validated.</p>
                  <p>• Finalization Seal: Generates immutable SHA-256 plate package hash.</p>
                </div>
              </div>
            )}

            {activeSection === 'api' && (
              <div>
                <h2 className="text-lg font-bold text-black mb-2">
                  6. Enterprise API &amp; Webhook Signatures
                </h2>
                <p className="text-[#5f6368] mb-3">
                  Publishers can integrate proprietary content management systems using scoped REST API keys and webhooks:
                </p>
                <div className="space-y-2 text-[#3c4043]">
                  <p>• <strong className="text-black">Authentication:</strong> <code className="px-1 py-0.5 bg-[#f1f3f4] rounded text-black">Authorization: Bearer np_live_...</code> verified against cryptographic SHA-256 verifier.</p>
                  <p>• <strong className="text-black">Webhook Signatures:</strong> Webhook payloads include header <code className="px-1 py-0.5 bg-[#f1f3f4] rounded text-black">X-NewsPress-Signature: t=177...,v1=64hex</code> computed using HMAC-SHA256.</p>
                  <p>• <strong className="text-black">SSRF Protections:</strong> Outbound webhook deliveries reject private RFC 1918 IPs, instance metadata endpoints (169.254.169.254), and loopbacks.</p>
                </div>
              </div>
            )}

            {activeSection === 'support' && (
              <div>
                <h2 className="text-lg font-bold text-black mb-2">
                  7. Customer Support &amp; Operational Desk
                </h2>
                <p className="text-[#5f6368] mb-3">
                  Ticketing service accessible at <code className="px-1 py-0.5 bg-[#f1f3f4] rounded text-black">/admin/support</code>:
                </p>
                <div className="space-y-2 text-[#3c4043]">
                  <p>• <strong className="text-black">SLA Escalation Matrix:</strong> SEV1 Critical (1 hour), SEV2 High (4 hours), SEV3 Medium (24 hours), SEV4 Low (72 hours).</p>
                  <p>• <strong className="text-black">Confidential Internal Notes:</strong> Support engineers can leave internal notes (highlighted in amber) that are mathematically stripped from customer viewports.</p>
                  <p>• <strong className="text-black">Least-Privilege Principle:</strong> Support personnel do not have access to unredacted financial keys, private reporter drafts, or payment secrets.</p>
                </div>
              </div>
            )}

            {activeSection === 'incidents' && (
              <div>
                <h2 className="text-lg font-bold text-black mb-2">
                  8. Incident Runbooks (RB 01–12) &amp; Disaster Recovery
                </h2>
                <p className="text-[#5f6368] mb-3">
                  Phase 16 establishes 12 operational runbooks accessible at <code className="px-1 py-0.5 bg-[#f1f3f4] rounded text-black">/operations/runbooks</code>:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono text-[#3c4043]">
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-01: Zero-Trust Isolation Breach</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-02: Double-Entry Ledger Imbalance</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-03: Webhook SSRF Compromise</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-04: Print Queue Worker Exhaustion</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-05: Mobile Offline Drift Conflict</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-06: API Credential Leakage</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-07: Payout Double-Disbursement</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-08: Corrupted Print Plate Hash</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-09: Disaster Recovery Restoration</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-10: PII Exfiltration Quarantine</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-11: Data Quality Anomaly Sweep</div>
                  <div className="p-2.5 bg-[#f8fafd] rounded-lg border border-[#dadce0]">RB-12: Zero-Downtime Rollback</div>
                </div>
              </div>
            )}

            {activeSection === 'limitations' && (
              <div>
                <h2 className="text-lg font-bold text-black mb-2">
                  9. Environment Status &amp; Launch Limitations
                </h2>
                <div className="p-4 bg-[#fce8e6] border border-[#ea4335]/40 rounded-xl text-[#c5221f] space-y-2 mb-4">
                  <div className="font-bold flex items-center gap-2 text-[#c5221f]">
                    <AlertTriangle className="w-4 h-4 text-[#d93025] shrink-0" />
                    Known Launch Blockers &amp; Architectural-Only Features
                  </div>
                  <p className="text-[#3c4043]">
                    The platform currently operates in a sandboxed developer environment. In accordance with honest engineering disclosures, the following systems are verified as code/mock only:
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5 text-[#3c4043]">
                    <li><strong className="text-black">Physical Print Press SFTP/PGP Dispatch:</strong> Mock-only. Live SFTP press facility credentials are not provisioned.</li>
                    <li><strong className="text-black">Cloud PITR Backups:</strong> Architectural-only. Cloud Firestore PITR schedule must be activated in a live billing account.</li>
                    <li><strong className="text-black">Live Payment Gateway Accounts:</strong> Sandbox-only. Live production Stripe / Razorpay merchant accounts must be configured before accepting actual public subscriber money.</li>
                    <li><strong className="text-black">Legal Policies &amp; Terms of Service:</strong> Marked as <code className="px-1 py-0.5 bg-white rounded text-black">DRAFT_UNREVIEWED</code>. Requires jurisdiction counsel sign-off.</li>
                  </ul>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
