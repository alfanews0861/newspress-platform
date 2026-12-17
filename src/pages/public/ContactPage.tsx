/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Multi-Purpose Contact & Inquiries Page
 * Route: /contact
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Mail,
  Phone,
  MapPin,
  Clock,
  Building2,
  Send,
  CheckCircle2,
  AlertCircle,
  Newspaper,
  Printer,
  CreditCard,
  ShoppingBag,
  ShieldCheck,
  LifeBuoy,
  ExternalLink,
  ArrowLeft,
  Lightbulb,
  Sparkles,
  Map as MapIcon,
} from 'lucide-react';
import { UnifiedPlatformHeader } from '../../components/navigation/UnifiedPlatformHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { FeedbackRoadmapBoard } from '../../components/contact/FeedbackRoadmapBoard';
import {
  FeedbackRoadmapService,
  ROADMAP_MODULES,
} from '../../services/feedbackRoadmapService';
import { FeatureSuggestionImpact } from '../../types/communication';

export interface ContactPageProps {
  onNavigate?: (path: string) => void;
  embedded?: boolean;
  initialTab?: 'form' | 'roadmap';
}

const CONTACT_EMAIL = 'alfanews0861@gmail.com';

const PURPOSE_OPTIONS = [
  { value: 'General Inquiry', label: 'General Inquiry' },
  { value: 'Product Suggestion', label: 'Product Suggestion' },
  { value: 'Feature Request', label: 'Feature Request' },
  { value: 'Editorial & Newsroom Support', label: 'Editorial & Newsroom Support' },
  { value: 'Enterprise Sales & Publisher Onboarding', label: 'Enterprise Sales & Publisher Onboarding' },
  { value: 'Print Production & SFTP Vendor Setup', label: 'Print Production & SFTP Vendor Setup' },
  { value: 'Billing, GSTIN & Payouts', label: 'Billing, GSTIN & Payouts' },
  { value: 'Wire Marketplace & Syndication Partnership', label: 'Wire Marketplace & Syndication Partnership' },
  { value: 'Press, Grievance & Compliance', label: 'Press, Grievance & Compliance' },
];

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi NCR',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu & Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Other / Union Territory',
];

const DEPARTMENT_CARDS = [
  {
    purpose: 'Editorial & Newsroom Support',
    title: 'Editorial & Newsroom Desk',
    desc: 'Story workflows, Print Edition PDF Desk, Broadcast Studio, and reporter onboarding.',
    sla: 'Response < 4h',
    icon: Newspaper,
  },
  {
    purpose: 'Enterprise Sales & Publisher Onboarding',
    title: 'Sales & Multi-Edition Onboarding',
    desc: 'Custom mastheads, multi-city editions, white-label ePaper, and enterprise plans.',
    sla: 'Response < 12h',
    icon: Building2,
  },
  {
    purpose: 'Print Production & SFTP Vendor Setup',
    title: 'Print Production & Vendors',
    desc: 'Rotary press SFTP endpoints, preflight calibration, and regional print dispatch.',
    sla: '24/7 Press Desk',
    icon: Printer,
  },
  {
    purpose: 'Billing, GSTIN & Payouts',
    title: 'Billing, GSTIN & Finance',
    desc: '18% GST tax invoices, subscription upgrades, wallet credits, and reporter payouts.',
    sla: 'Response < 24h',
    icon: CreditCard,
  },
  {
    purpose: 'Wire Marketplace & Syndication Partnership',
    title: 'Wire Marketplace & Syndication',
    desc: 'Publisher syndication agreements, agency wire feeds, and territorial licensing.',
    sla: 'Response < 24h',
    icon: ShoppingBag,
  },
  {
    purpose: 'Press, Grievance & Compliance',
    title: 'Grievance & Compliance Officer',
    desc: 'Statutory notices, IT Rules compliance, editorial corrections, and privacy requests.',
    sla: 'Statutory SLA',
    icon: ShieldCheck,
  },
  {
    purpose: 'Product Suggestion',
    title: 'Product Suggestion',
    desc: 'Share workflow ideas, copy-desk improvements, or interface enhancements.',
    sla: 'Public Roadmap',
    icon: Lightbulb,
  },
  {
    purpose: 'Feature Request',
    title: 'Feature Request',
    desc: 'Propose new editorial, print production, messaging, or broadcast studio capabilities.',
    sla: 'Community Voting',
    icon: Sparkles,
  },
];

export const ContactPage: React.FC<ContactPageProps> = ({
  onNavigate,
  embedded = false,
  initialTab,
}) => {
  const { user, firebaseUser } = useAuth();
  const { currentTenant } = useTenant();
  const formSectionRef = useRef<HTMLDivElement>(null);

  const [activeTab, setActiveTab] = useState<'form' | 'roadmap'>(() => {
    if (initialTab) return initialTab;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'roadmap') return 'roadmap';
    }
    return 'form';
  });

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      return;
    }
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'roadmap') {
        setActiveTab('roadmap');
      }
    }
  }, [initialTab]);

  const [purpose, setPurpose] = useState('General Inquiry');
  const [urgency, setUrgency] = useState('Standard');
  const [preferredContactMethod, setPreferredContactMethod] = useState('Email');
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [designation, setDesignation] = useState('');
  const [organizationName, setOrganizationName] = useState(
    currentTenant?.organizationName || ''
  );
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('English');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [feedbackModule, setFeedbackModule] = useState<string>(ROADMAP_MODULES[0]);
  const [feedbackImpact, setFeedbackImpact] = useState<FeatureSuggestionImpact>('daily_workflow');
  const [publishToRoadmap, setPublishToRoadmap] = useState(true);
  const [roadmapRefreshTick, setRoadmapRefreshTick] = useState(0);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    submissionId: string;
    targetEmail: string;
    deliveryStatus: 'sent' | 'logged';
    mailtoUrl: string;
    publishedToRoadmap?: boolean;
  } | null>(null);

  const isIdeaPurpose = purpose === 'Product Suggestion' || purpose === 'Feature Request';

  const navigate = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.dispatchEvent(new CustomEvent('navigate', { detail: path }));
    }
  };

  const selectPurposeAndFocus = (nextPurpose: string) => {
    setPurpose(nextPurpose);
    setSubmittedResult(null);
    setActiveTab('form');
    setTimeout(() => {
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!consent) {
      setErrorMsg('Please confirm consent to process your inquiry details.');
      return;
    }

    setIsSubmitting(true);
    const activeAuthorId = firebaseUser?.uid || user?.uid || 'guest';
    const shouldPublishIdea = isIdeaPurpose && publishToRoadmap;
    const generatedRequestId = shouldPublishIdea
      ? `fr_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`
      : undefined;

    try {
      if (shouldPublishIdea) {
        await FeedbackRoadmapService.createRoadmapItem({
          requestId: generatedRequestId,
          type: purpose === 'Feature Request' ? 'feature_request' : 'suggestion',
          module: feedbackModule,
          impact: feedbackImpact,
          title: subject,
          description: message,
          authorDisplayName: fullName || user?.displayName || 'Publisher',
          authorOrganization: organizationName || currentTenant?.organizationName || undefined,
          authorUserId: activeAuthorId,
        });
        setRoadmapRefreshTick((t) => t + 1);
      }

      const payload = {
        purpose,
        urgency,
        preferredContactMethod,
        fullName,
        email,
        phone,
        designation,
        organizationName,
        city,
        state,
        preferredLanguage,
        websiteUrl,
        referenceId,
        module: isIdeaPurpose ? feedbackModule : undefined,
        impact: isIdeaPurpose ? feedbackImpact : undefined,
        publishToRoadmap: shouldPublishIdea,
        requestId: generatedRequestId,
        authorUserId: activeAuthorId,
        subject,
        message,
      };

      const resp = await fetch('/api/contact/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await resp.json();
        if (resp.ok && data?.ok) {
          setSubmittedResult({
            submissionId: data.submissionId,
            targetEmail: data.targetEmail || CONTACT_EMAIL,
            deliveryStatus: data.deliveryStatus === 'sent' ? 'sent' : 'logged',
            mailtoUrl: data.mailtoUrl,
            publishedToRoadmap: shouldPublishIdea,
          });
          return;
        }
        if (resp.status >= 400 && resp.status < 500 && data?.error) {
          setErrorMsg(data.error);
          return;
        }
      }

      // Fallback when running on static hosting without backend rewrite
      const fallbackId = `CNT-${Date.now().toString(36).toUpperCase()}`;
      const mailtoSubject = encodeURIComponent(
        `[NewsPress ${purpose}] ${subject} (${fallbackId})`
      );
      const mailtoBody = encodeURIComponent(
        [
          `Reference: ${fallbackId}`,
          `Purpose: ${purpose} (${urgency})`,
          `Preferred Contact: ${preferredContactMethod}`,
          isIdeaPurpose ? `Module: ${feedbackModule} (${feedbackImpact})` : '',
          `Name: ${fullName}`,
          `Email: ${email}`,
          `Phone: ${phone || 'Not provided'}`,
          `Designation: ${designation || 'Not provided'}`,
          `Organization: ${organizationName || 'Not provided'}`,
          `Location: ${[city, state].filter(Boolean).join(', ') || 'Not provided'}`,
          `Language: ${preferredLanguage}`,
          `Website: ${websiteUrl || 'Not provided'}`,
          `Reference ID: ${referenceId || 'None'}`,
          ``,
          message,
        ]
          .filter(Boolean)
          .join('\n')
          .slice(0, 1800)
      );

      setSubmittedResult({
        submissionId: fallbackId,
        targetEmail: CONTACT_EMAIL,
        deliveryStatus: 'logged',
        mailtoUrl: `mailto:${CONTACT_EMAIL}?subject=${mailtoSubject}&body=${mailtoBody}`,
        publishedToRoadmap: shouldPublishIdea,
      });
    } catch {
      const fallbackId = `CNT-${Date.now().toString(36).toUpperCase()}`;
      const mailtoSubject = encodeURIComponent(
        `[NewsPress ${purpose}] ${subject} (${fallbackId})`
      );
      const mailtoBody = encodeURIComponent(
        `Name: ${fullName}\nEmail: ${email}\nPhone: ${phone}\nPurpose: ${purpose}\n\n${message}`.slice(
          0,
          1800
        )
      );
      setSubmittedResult({
        submissionId: fallbackId,
        targetEmail: CONTACT_EMAIL,
        deliveryStatus: 'logged',
        mailtoUrl: `mailto:${CONTACT_EMAIL}?subject=${mailtoSubject}&body=${mailtoBody}`,
        publishedToRoadmap: shouldPublishIdea,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const content = (
    <div className={embedded ? 'space-y-6' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8'}>
      {/* Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#1a73e8] to-[#1557b0] text-white p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            {!embedded && (
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to YouPress</span>
              </a>
            )}
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold">
              <Mail className="w-3.5 h-3.5" />
              <span>Multi-Purpose Contact &amp; Operations Desk</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Connect with the YouPress Team
            </h1>
            <p className="text-sm text-white/90">
              Reach our editorial support, enterprise onboarding, print production,
              billing, syndication, or compliance teams. All inquiries are routed
              directly to <span className="font-semibold underline">{CONTACT_EMAIL}</span>.
            </p>
          </div>

          <div className="rounded-2xl bg-white/10 backdrop-blur-xs border border-white/20 p-4 space-y-2 text-xs min-w-[250px]">
            <div className="font-semibold text-sm">Direct Desk Details</div>
            <div className="flex items-center gap-2 text-white/90">
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <a href={`mailto:${CONTACT_EMAIL}`} className="hover:underline font-medium">
                {CONTACT_EMAIL}
              </a>
            </div>
            <div className="flex items-center gap-2 text-white/90">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Mon–Sat, 9:00 AM – 8:00 PM IST</span>
            </div>
            <div className="flex items-center gap-2 text-white/90">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Pan-India Operations (28 States &amp; 8 UTs)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Top-Level Mode Switcher: Contact Form vs Suggestions & Roadmap Board */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-[#eef1f5] dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'form'
                ? 'bg-white dark:bg-[#1a1c1e] text-[#202124] dark:text-[#f8f9fa] shadow-xs'
                : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Submit Inquiry or Idea</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('roadmap')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'roadmap'
                ? 'bg-white dark:bg-[#1a1c1e] text-[#202124] dark:text-[#f8f9fa] shadow-xs'
                : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>Suggestions &amp; Roadmap Board</span>
          </button>
        </div>

        {activeTab === 'form' && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => selectPurposeAndFocus('Product Suggestion')}
              className="whitespace-nowrap"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Share Suggestion</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => selectPurposeAndFocus('Feature Request')}
              className="whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Request Feature</span>
            </Button>
          </div>
        )}
      </div>

      {activeTab === 'roadmap' ? (
        <FeedbackRoadmapBoard
          onRequestNewIdea={(defaultType) => selectPurposeAndFocus(defaultType)}
          refreshSignal={roadmapRefreshTick}
        />
      ) : (
        <>
          {/* Department Routing Cards */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
                Select a Department, Suggestion, or Inquiry Purpose
              </h2>
              <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                Click a card to pre-fill the form
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {DEPARTMENT_CARDS.map((dept) => {
                const Icon = dept.icon;
                const isSelected = purpose === dept.purpose;
                return (
                  <button
                    key={dept.purpose}
                    type="button"
                    onClick={() => selectPurposeAndFocus(dept.purpose)}
                    className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#e8f0fe]/70 dark:bg-[#173054]/60 border-[#1a73e8] dark:border-[#8ab4f8] shadow-xs'
                        : 'bg-white dark:bg-[#242629] border-[#e0e3e7] dark:border-[#3c4043] hover:border-[#1a73e8]/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="w-8 h-8 rounded-xl bg-[#e8f0fe] dark:bg-[#173054] text-[#1a73e8] dark:text-[#8ab4f8] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <Badge variant="blue" className="text-[10px]">
                        {dept.sla}
                      </Badge>
                    </div>
                    <div className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa]">
                      {dept.title}
                    </div>
                    <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-1 leading-relaxed">
                      {dept.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Grid: Comprehensive Form + Detailed Support Info */}
          <div id="contact-form-section" ref={formSectionRef} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Columns: Multi-Purpose Contact Form */}
            <Card className="lg:col-span-2 p-5 sm:p-6 border border-[#e0e3e7] dark:border-[#3c4043]">
              {submittedResult ? (
                <div className="py-6 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#e6f4ea] dark:bg-[#13331c] text-[#137333] dark:text-[#81c995] flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-lg font-bold text-[#202124] dark:text-[#f8f9fa]">
                      Inquiry Received — Reference #{submittedResult.submissionId}
                    </h3>
                    <p className="text-sm text-[#5f6368] dark:text-[#9aa0a6]">
                      {submittedResult.deliveryStatus === 'sent'
                        ? `Your full details have been dispatched to ${submittedResult.targetEmail}.`
                        : `Your inquiry has been logged for ${submittedResult.targetEmail}.`}
                      {submittedResult.publishedToRoadmap
                        ? ' It is also live on the Public Suggestions & Roadmap Board for team voting.'
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5 pt-2">
                    {submittedResult.publishedToRoadmap && (
                      <Button
                        type="button"
                        onClick={() => setActiveTab('roadmap')}
                      >
                        <MapIcon className="w-3.5 h-3.5" />
                        <span>View on Roadmap Board</span>
                      </Button>
                    )}
                    <a
                      href={submittedResult.mailtoUrl}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Send Copy via Email App</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSubmittedResult(null);
                        setSubject('');
                        setMessage('');
                        setReferenceId('');
                      }}
                    >
                      Submit Another Inquiry
                    </Button>
                  </div>
                </div>
              ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <h2 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
                  Send Us Your Details
                </h2>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                  Provide complete context so the right specialist at{' '}
                  <span className="font-semibold">{CONTACT_EMAIL}</span> can respond promptly.
                </p>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-[#fce8e6] dark:bg-[#3c1816] text-[#c5221f] dark:text-[#f28b82] text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Section 1: Inquiry Classification */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Inquiry Purpose *
                  </label>
                  <Select
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    options={PURPOSE_OPTIONS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Priority / Urgency
                  </label>
                  <Select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value)}
                    options={[
                      { value: 'Standard', label: 'Standard (< 24h)' },
                      { value: 'High — Active Edition', label: 'High — Active Edition (4h)' },
                      { value: 'Urgent — Press / Broadcast Deadline', label: 'Urgent — Deadline (1h)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Preferred Contact Method
                  </label>
                  <Select
                    value={preferredContactMethod}
                    onChange={(e) => setPreferredContactMethod(e.target.value)}
                    options={[
                      { value: 'Email', label: 'Email' },
                      { value: 'Phone Call', label: 'Phone Call' },
                      { value: 'WhatsApp', label: 'WhatsApp' },
                    ]}
                  />
                </div>
              </div>

              {/* Section 2: Personal & Role Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Full Name *
                  </label>
                  <Input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Rajesh Sharma"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Email Address *
                  </label>
                  <Input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@publication.in"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Phone / WhatsApp Number
                  </label>
                  <Input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Designation / Role
                  </label>
                  <Input
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g., Managing Editor, Publisher, Reporter"
                  />
                </div>
              </div>

              {/* Section 3: Organization & Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Publication / Organization Name
                  </label>
                  <Input
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="e.g., Your Publication Name"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Website / ePaper URL
                  </label>
                  <Input
                    type="url"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://example.in"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    City / District
                  </label>
                  <Input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g., Mumbai, Bengaluru, Hyderabad, Delhi"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    State / Union Territory
                  </label>
                  <Select
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    options={[
                      { value: '', label: 'Select State / UT' },
                      ...INDIAN_STATES.map((s) => ({ value: s, label: s })),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Preferred Language of Correspondence
                  </label>
                  <Select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    options={[
                      { value: 'English', label: 'English' },
                      { value: 'Hindi', label: 'Hindi' },
                      { value: 'Telugu', label: 'Telugu' },
                      { value: 'Tamil', label: 'Tamil' },
                      { value: 'Kannada', label: 'Kannada' },
                      { value: 'Marathi', label: 'Marathi' },
                      { value: 'Bengali', label: 'Bengali' },
                      { value: 'Malayalam', label: 'Malayalam' },
                      { value: 'Gujarati', label: 'Gujarati' },
                      { value: 'Other Regional Language', label: 'Other Regional Language' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Edition / Ticket / Invoice ID (Optional)
                  </label>
                  <Input
                    value={referenceId}
                    onChange={(e) => setReferenceId(e.target.value)}
                    placeholder="e.g., ED-2026-1127 or INV-1042"
                  />
                </div>
              </div>

              {/* Conditional Structured Fields for Product Suggestions & Feature Requests */}
              {isIdeaPurpose && (
                <div className="p-4 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa]">
                      {purpose} Details
                    </div>
                    <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                      Helps our product engineering desk prioritize
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                        Platform Module *
                      </label>
                      <Select
                        value={feedbackModule}
                        onChange={(e) => setFeedbackModule(e.target.value)}
                        options={ROADMAP_MODULES.map((m) => ({ value: m, label: m }))}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                        Workflow Impact
                      </label>
                      <Select
                        value={feedbackImpact}
                        onChange={(e) => setFeedbackImpact(e.target.value as FeatureSuggestionImpact)}
                        options={[
                          { value: 'nice_to_have', label: 'Nice to Have' },
                          { value: 'daily_workflow', label: 'Improves Daily Workflow' },
                          { value: 'critical_blocker', label: 'Critical Workflow Blocker' },
                        ]}
                      />
                    </div>
                  </div>
                  <label className="flex items-start gap-2.5 text-xs text-[#3c4043] dark:text-[#dadce0] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={publishToRoadmap}
                      onChange={(e) => setPublishToRoadmap(e.target.checked)}
                      className="mt-0.5 rounded border-[#dadce0]"
                    />
                    <span>
                      Share this {purpose.toLowerCase()} on the Public Suggestions &amp; Roadmap Board
                      for publisher upvoting (email and phone numbers are never shared publicly).
                    </span>
                  </label>
                </div>
              )}

              {/* Section 4: Subject & Detailed Message */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Subject *
                  </label>
                  <Input
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Clear summary of your request or inquiry"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                    Detailed Message *
                  </label>
                  <textarea
                    required
                    rows={5}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share full details, requirements, edition schedules, or questions..."
                    className="w-full rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 py-2.5 text-sm text-[#202124] dark:text-[#f8f9fa] focus:outline-none focus:border-[#1a73e8]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#5f6368] dark:text-[#9aa0a6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 rounded border-[#dadce0]"
                />
                <span>
                  I agree to share these contact details with the NewsPress Operations Desk (
                  {CONTACT_EMAIL}) to respond to my inquiry in accordance with the{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/privacy')}
                    className="text-[#1a73e8] hover:underline font-medium cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                  .
                </span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-1">
                <Button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-2">
                  <Send className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? 'Submitting...'
                      : isIdeaPurpose
                      ? `Submit ${purpose}`
                      : 'Submit Inquiry'}
                  </span>
                </Button>
              </div>
            </form>
          )}
        </Card>

        {/* Right Column: Rich Contact & SLA Reference */}
        <div className="space-y-4">
          <Card className="p-5 space-y-3 border border-[#e0e3e7] dark:border-[#3c4043]">
            <h3 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
              Direct Channels &amp; Coverage
            </h3>
            <div className="space-y-2.5 text-xs text-[#3c4043] dark:text-[#dadce0]">
              <div className="flex items-start gap-2.5">
                <Mail className="w-4 h-4 text-[#1a73e8] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Official Desk Email</div>
                  <a href={`mailto:${CONTACT_EMAIL}`} className="text-[#1a73e8] hover:underline">
                    {CONTACT_EMAIL}
                  </a>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="w-4 h-4 text-[#1a73e8] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Callback &amp; WhatsApp Desk</div>
                  <div className="text-[#5f6368] dark:text-[#9aa0a6]">
                    Select Phone or WhatsApp in the form for priority callbacks during active editions.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#1a73e8] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Operating Hours</div>
                  <div className="text-[#5f6368] dark:text-[#9aa0a6]">
                    Standard Desk: Mon–Sat, 9:00 AM – 8:00 PM IST
                    <br />
                    Night Press &amp; Broadcast Emergencies: 24/7
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3 border border-[#e0e3e7] dark:border-[#3c4043]">
            <h3 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
              Self-Service &amp; Statutory Links
            </h3>
            <div className="space-y-2 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('roadmap')}
                className="w-full p-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] hover:bg-[#e8f0fe] dark:hover:bg-[#173054] border border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  <MapIcon className="w-4 h-4 text-[#1a73e8]" />
                  <span>Public Roadmap &amp; Voting</span>
                </span>
                <span className="text-[#1a73e8]">View Ideas</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/help')}
                className="w-full p-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] hover:bg-[#e8f0fe] dark:hover:bg-[#173054] border border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  <LifeBuoy className="w-4 h-4 text-[#1a73e8]" />
                  <span>Help &amp; Support Center</span>
                </span>
                <span className="text-[#1a73e8]">Guides &amp; Tickets</span>
              </button>
              <a
                href="/grievance"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/grievance');
                }}
                className="w-full p-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] hover:bg-[#e8f0fe] dark:hover:bg-[#173054] border border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  <ShieldCheck className="w-4 h-4 text-[#1a73e8]" />
                  <span>Grievance Redressal</span>
                </span>
                <span className="text-[#1a73e8]">IT Rules</span>
              </a>
              <a
                href="/legal"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/legal');
                }}
                className="w-full p-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] hover:bg-[#e8f0fe] dark:hover:bg-[#173054] border border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  <Building2 className="w-4 h-4 text-[#1a73e8]" />
                  <span>Legal &amp; Compliance Center</span>
                </span>
                <span className="text-[#1a73e8]">Terms &amp; Privacy</span>
              </a>
            </div>
          </Card>
        </div>
      </div>
        </>
      )}
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <div className="min-h-screen bg-[#f8fafd] dark:bg-[#1a1c1e] text-[#202124] dark:text-[#f8f9fa] flex flex-col">
      <UnifiedPlatformHeader currentPath="/contact" onNavigate={navigate} />
      <main className="flex-1">{content}</main>
    </div>
  );
};
