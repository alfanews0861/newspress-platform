/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { UnifiedPlatformHeader } from '../../components/navigation/UnifiedPlatformHeader';
import { BrandLogo } from '../../components/common/BrandLogo';
import { INDIAN_MEDIA } from '../../data/indianMediaAssets';
import { PlanCatalogService, ADDON_PACK_CATALOG } from '../../services/planCatalogService';
import { getPlanGoogleTheme } from '../../config/planThemeConfig';
import { LANDING_FAQ_ITEMS } from '../../config/seoCatalog';
import {
  ArrowRight,
  ChevronRight,
  ChevronDown,
  Check,
  Printer,
  Coins,
  Radio,
  FileText,
  Youtube,
  Play,
} from 'lucide-react';
import { BroadcastGuidePlayer } from '../../components/guide/BroadcastGuidePlayer';
import { openBroadcastGuide } from '../../services/broadcastGuideService';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'annual'>('monthly');
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isHeroPaused, setIsHeroPaused] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  useEffect(() => {
    if (isHeroPaused) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isHeroPaused]);

  const activeSlide = HERO_SLIDES[activeSlideIndex];
  const navigateTo = (path: string) => onNavigate(path);

  return (
    <div className="min-h-screen bg-white text-black font-sans selection:bg-[#e8f0fe] selection:text-[#1a73e8] transition-colors">
      <UnifiedPlatformHeader currentPath="/" onNavigate={navigateTo} />

      <main>
      {/* 1. HERO */}
      <section
        id="hero"
        className="google-hero-glow pt-6 pb-10 sm:pt-10 sm:pb-16 border-b border-[#e0e3e7]"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-7 sm:space-y-10">
          <div
            className="w-full text-center space-y-5 sm:space-y-6"
            onMouseEnter={() => setIsHeroPaused(true)}
            onMouseLeave={() => setIsHeroPaused(false)}
          >
            {/* Interactive 3-Pillar Editorial Switcher */}
            <div
              className="flex flex-wrap items-center justify-center gap-x-5 sm:gap-x-7 gap-y-2 text-xs sm:text-sm font-semibold"
              role="tablist"
              aria-label="Platform capabilities"
            >
              {HERO_SLIDES.map((slide, idx) => {
                const isActive = idx === activeSlideIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveSlideIndex(idx)}
                    className={`relative pb-1.5 transition-colors duration-300 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8] rounded-xs ${
                      isActive ? slide.tabActiveColor : 'text-[#5f6368] hover:text-black'
                    }`}
                  >
                    <span>{slide.tabLabel}</span>
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 right-0 bottom-0 h-[2.5px] rounded-full transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                        slide.indicatorBg
                      } ${isActive ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0'}`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Blur-Dissolve Sliding Headline & Subtitle Stage (Zero Layout Shift) */}
            <div className="space-y-3 sm:space-y-4" aria-live="polite">
              <h1 className="grid grid-cols-1 items-center w-full text-3xl sm:text-5xl lg:text-[3.5rem] xl:text-[3.85rem] font-extrabold text-black tracking-tight leading-[1.1] text-balance">
                {HERO_SLIDES.map((slide, idx) => {
                  const isActive = idx === activeSlideIndex;
                  const isPrev =
                    idx === (activeSlideIndex - 1 + HERO_SLIDES.length) % HERO_SLIDES.length;

                  return (
                    <span
                      key={slide.id}
                      aria-hidden={!isActive}
                      className={`[grid-area:1/1] block w-full transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[transform,opacity,filter] ${
                        isActive
                          ? 'opacity-100 blur-0 translate-y-0 scale-100 pointer-events-auto'
                          : isPrev
                          ? 'opacity-0 blur-[10px] -translate-y-2 scale-[0.985] pointer-events-none select-none'
                          : 'opacity-0 blur-[10px] translate-y-2 scale-[0.985] pointer-events-none select-none'
                      }`}
                    >
                      {slide.leadText}{' '}
                      <span className="text-[#1a73e8]">{slide.accentWords[0]}</span>{' '}
                      <span className="text-[#ea4335]">{slide.accentWords[1]}</span>{' '}
                      <span className="text-[#e37400]">{slide.accentWords[2]}</span>{' '}
                      <span className="text-[#1e8e3e]">{slide.accentWords[3]}</span>
                    </span>
                  );
                })}
              </h1>

              <div className="grid grid-cols-1 items-center max-w-5xl mx-auto">
                {HERO_SLIDES.map((slide, idx) => {
                  const isActive = idx === activeSlideIndex;
                  const isPrev =
                    idx === (activeSlideIndex - 1 + HERO_SLIDES.length) % HERO_SLIDES.length;

                  return (
                    <p
                      key={slide.id}
                      aria-hidden={!isActive}
                      className={`[grid-area:1/1] text-base sm:text-lg lg:text-xl text-[#1f1f1f] font-medium leading-relaxed transition-all duration-700 delay-75 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[transform,opacity,filter] ${
                        isActive
                          ? 'opacity-100 blur-0 translate-y-0 pointer-events-auto'
                          : isPrev
                          ? 'opacity-0 blur-[8px] -translate-y-1.5 pointer-events-none select-none'
                          : 'opacity-0 blur-[8px] translate-y-1.5 pointer-events-none select-none'
                      }`}
                    >
                      {slide.subtitle}
                    </p>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-3 sm:gap-4 pt-1">
              <button
                type="button"
                onClick={() => navigateTo('/newsroom/youtube-studio')}
                className={`min-h-[48px] px-7 sm:px-8 rounded-full bg-[#ea4335] hover:bg-[#d33426] text-white font-semibold text-sm sm:text-[15px] shadow-sm transition-all duration-300 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                  activeSlide.id === 'youtube' ? 'ring-2 ring-[#ea4335]/40 ring-offset-2 scale-[1.02]' : ''
                }`}
              >
                <Youtube className="w-4 h-4 shrink-0" />
                <span>YouTube Studio</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo('/dashboard')}
                className={`min-h-[48px] px-7 sm:px-8 rounded-full bg-[#4285f4] hover:bg-[#1a73e8] text-white font-semibold text-sm sm:text-[15px] shadow-sm transition-all duration-300 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                  activeSlide.id === 'print' ? 'ring-2 ring-[#4285f4]/40 ring-offset-2 scale-[1.02]' : ''
                }`}
              >
                <span>Open Newsroom</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo('/marketplace')}
                className={`min-h-[48px] px-7 sm:px-8 rounded-full bg-[#34a853] hover:bg-[#2d8f47] text-white font-semibold text-sm sm:text-[15px] shadow-sm transition-all duration-300 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  activeSlide.id === 'marketplace' ? 'ring-2 ring-[#34a853]/40 ring-offset-2 scale-[1.02]' : ''
                }`}
              >
                <span>Browse Marketplace</span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => openBroadcastGuide({ format: '16:9', language: 'te' })}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#5f6368] hover:text-[#c5221f] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 text-[#ea4335] shrink-0" />
                <span>Watch how to publish news in Broadcast Studio (16:9 &amp; 9:16 · Telugu &amp; Indian languages)</span>
              </button>
            </div>
          </div>

          {/* Visual Showcase Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div
              onClick={() => navigateTo('/dashboard')}
              className="lg:col-span-7 relative rounded-2xl sm:rounded-3xl overflow-hidden border border-[#d2e3fc] dark:border-[#3c4043] bg-[#eef4ff] dark:bg-[#242629] min-h-[240px] sm:min-h-[340px] lg:min-h-[400px] group cursor-pointer"
            >
              <img
                src={INDIAN_MEDIA.heroNewsroom}
                alt="Indian journalists collaborating in a modern newsroom"
                referrerPolicy="no-referrer"
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-5 sm:p-7 text-white space-y-1">
                <div className="text-xs text-white/80">Print &amp; Digital Newsroom</div>
                <h2 className="text-lg sm:text-2xl font-bold text-white leading-snug max-w-lg">
                  From field dispatches to midnight press runs.
                </h2>
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-3 sm:gap-4">
              {HERO_TILES.map((tile) => (
                <div
                  key={tile.title}
                  onClick={() => navigateTo(tile.route)}
                  className={`rounded-2xl overflow-hidden border ${tile.surfaceClass} flex flex-col justify-between group cursor-pointer`}
                >
                  <div className="relative h-28 sm:h-36 overflow-hidden">
                    <img
                      src={tile.image}
                      alt={tile.alt}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                    />
                  </div>
                  <div className="p-3 sm:p-4">
                    <div className={`text-[11px] font-semibold ${tile.labelColor}`}>{tile.kicker}</div>
                    <div className="text-xs sm:text-sm font-bold text-[#202124] dark:text-[#f8f9fa] leading-snug mt-0.5">
                      {tile.title}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 4-Column Metric Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 pt-6 border-t border-[#e0e3e7] dark:border-[#3c4043]">
            {IMPACT_STATS.map((stat) => (
              <div key={stat.label} className="space-y-0.5">
                <div className={`text-2xl sm:text-3xl font-bold tabular-nums ${stat.color}`}>
                  {stat.value}
                </div>
                <div className="text-xs sm:text-sm font-bold text-black">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. FOUR CONNECTED DESKS */}
      <section
        id="suite"
        className="py-12 sm:py-18 bg-[#f8fafd] border-b border-[#e0e3e7]"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
          <div className="max-w-3xl space-y-1.5">
            <p className="text-xs sm:text-sm font-bold text-[#1a73e8]">
              Platform Suite
            </p>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-black tracking-tight">
              Four tools built for daily publishing.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
            {DESK_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  onClick={() => navigateTo(card.route)}
                  className={`rounded-2xl border ${card.surfaceClass} overflow-hidden flex flex-col justify-between group cursor-pointer`}
                >
                  <div className="p-5 sm:p-6 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-bold ${card.accentText}`}>
                        {card.number} · {card.kicker}
                      </span>
                      <Icon className={`w-4 h-4 ${card.accentText}`} />
                    </div>
                    <h3 className="text-lg sm:text-xl font-extrabold text-black">
                      {card.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#1f1f1f] leading-relaxed">
                      {card.summary}
                    </p>
                    <div className={`inline-flex items-center gap-1 text-xs sm:text-sm font-semibold pt-1 ${card.accentText}`}>
                      <span>{card.cta}</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                  <div className="px-5 sm:px-6">
                    <div className="h-40 sm:h-48 rounded-t-xl overflow-hidden border-t border-x border-black/5 dark:border-white/10">
                      <img
                        src={card.image}
                        alt={card.alt}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2B. BROADCAST STUDIO VIDEO GUIDE */}
      <section
        id="video-guide"
        className="py-12 sm:py-16 bg-[#f8f9fa] border-b border-[#e0e3e7]"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <p className="text-xs sm:text-sm font-bold text-[#c5221f]">
                Video Walkthrough
              </p>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-black tracking-tight text-balance">
                See how a news story goes live in Broadcast Studio.
              </h2>
              <p className="text-xs sm:text-sm text-[#444746]">
                Streamed from YouTube in 16:9 full walkthrough and 9:16 vertical short formats with Telugu voiceover, English captions, and Indian language audio options.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openBroadcastGuide({ format: '9:16', language: 'te' })}
              className="self-start sm:self-auto min-h-[40px] px-4 rounded-lg border border-[#dadce0] bg-white hover:bg-[#f1f3f4] text-xs font-semibold text-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 text-[#ea4335] shrink-0" />
              <span>Watch 60s Short (9:16)</span>
            </button>
          </div>

          <BroadcastGuidePlayer
            initialFormat="16:9"
            initialLanguage="te"
            showStudioCta
            onOpenStudio={() => navigateTo('/newsroom/youtube-studio')}
          />
        </div>
      </section>

      {/* 3. SIMPLE PRICING */}
      <section
        id="pricing"
        className="py-12 sm:py-18 bg-white border-b border-[#e0e3e7]"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs sm:text-sm font-bold text-[#1e8e3e]">
                Pricing
              </p>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-black tracking-tight">
                Transparent plans built for Indian newsrooms.
              </h2>
              <p className="text-xs sm:text-sm text-[#444746]">
                Start with a 2-edition &amp; 2-video Free Trial, recharge a ₹499 Pay As You Go wallet, or lock in daily print and broadcast volume. All prices excl. 18% GST.
              </p>
            </div>

            <div className="inline-flex self-start sm:self-auto items-center p-1 rounded-lg bg-[#f1f3f4] border border-[#e0e3e7]">
              <button
                type="button"
                onClick={() => setBillingPeriod('monthly')}
                className={`min-h-[36px] px-4 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  billingPeriod === 'monthly'
                    ? 'bg-white text-black shadow-xs'
                    : 'text-[#1f1f1f]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingPeriod('annual')}
                className={`min-h-[36px] px-4 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  billingPeriod === 'annual'
                    ? 'bg-white text-black shadow-xs'
                    : 'text-[#1f1f1f]'
                }`}
              >
                Annual (Save ~15%)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 items-stretch">
            {PlanCatalogService.getActivePlans().map((plan) => {
              const isPayg = plan.planId === 'PAY_AS_YOU_GO';
              const isTrial = plan.planId === 'BASIC';
              const theme = getPlanGoogleTheme(plan.planId);
              const activePrice =
                billingPeriod === 'annual' && typeof plan.annualMonthlyPrice === 'number'
                  ? plan.annualMonthlyPrice
                  : plan.price;
              const displayPrice =
                activePrice === 0 ? '₹0' : `₹${activePrice.toLocaleString('en-IN')}`;
              const unitLabel = isTrial
                ? 'one-time trial (14 days)'
                : isPayg
                ? '/ month · ₹499 min wallet'
                : billingPeriod === 'annual'
                ? '/ mo · billed annually + GST'
                : '/ month + 18% GST';
              const ctaLabel = isTrial
                ? 'Start Free Trial'
                : isPayg
                ? 'Recharge ₹499 Wallet'
                : `Choose ${plan.name}`;
              const route = isTrial ? '/dashboard' : '/finance/billing';

              return (
                <div
                  key={plan.planId}
                  className={`rounded-xl overflow-hidden flex flex-col justify-between border ${theme.landingSurfaceClass} ${theme.landingBorderClass}`}
                >
                  <div>
                    <div className={`h-1.5 w-full ${theme.topBarClass}`} />
                    <div className="p-4 sm:p-5 space-y-3.5">
                      <div>
                        <div className={`text-xs font-bold ${theme.landingLabelClass}`}>
                          {plan.audienceLabel || plan.planId}
                        </div>
                        <h3 className="text-lg font-extrabold text-black mt-0.5">
                          {plan.name}
                        </h3>
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl font-extrabold tabular-nums font-mono text-black">
                            {displayPrice}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-[#444746]">
                          {unitLabel}
                        </div>
                      </div>

                      <ul className={`space-y-2 pt-3 border-t ${theme.landingDividerClass} text-xs text-[#1f1f1f]`}>
                        {(plan.highlights || []).map((feat) => (
                          <li key={feat} className="flex items-start gap-2">
                            <Check className={`w-4 h-4 shrink-0 mt-0.5 ${theme.landingLabelClass}`} />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 pt-0">
                    <button
                      type="button"
                      onClick={() => navigateTo(route)}
                      className={`w-full min-h-[42px] px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${theme.landingButtonClass}`}
                    >
                      {ctaLabel}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Modular Add-On Packs Strip */}
          <div className="pt-4 border-t border-[#e0e3e7] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-black">
                  Modular Add-On Top-Up Packs
                </h3>
                <p className="text-xs text-[#444746]">
                  Scale print editions, broadcast bulletins, editorial desk operations, or bureau seats anytime without changing plans.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('/finance/billing')}
                className="text-xs font-semibold text-[#1a73e8] hover:underline self-start sm:self-auto cursor-pointer whitespace-nowrap"
              >
                Manage Add-Ons in Billing →
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {ADDON_PACK_CATALOG.map((pack) => (
                <div
                  key={pack.packId}
                  className="rounded-xl border border-[#e0e3e7] bg-[#f8fafd] p-4 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-black">{pack.name}</span>
                      <span className="text-sm font-extrabold font-mono tabular-nums text-[#1a73e8]">
                        ₹{pack.priceInr.toLocaleString('en-IN')}
                        {pack.billingType === 'MONTHLY' ? '/mo' : ''}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#137333] mt-1 tabular-nums">
                      {pack.allowanceSummary}
                    </p>
                  </div>
                  <p className="text-[11px] text-[#444746] leading-relaxed">
                    {pack.tagline}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. FREQUENTLY ASKED QUESTIONS */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="py-12 sm:py-16 bg-[#f8fafd] border-b border-[#e0e3e7]"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
          <div className="max-w-3xl space-y-1.5">
            <p className="text-xs sm:text-sm font-bold text-[#1a73e8]">
              Frequently Asked Questions
            </p>
            <h2
              id="faq-heading"
              className="text-2xl sm:text-3xl font-extrabold text-black tracking-tight text-balance"
            >
              Everything Indian publishers ask before launching.
            </h2>
            <p className="text-xs sm:text-sm text-[#444746]">
              Details on multi-language newspaper layout, press-ready PDF compilation, journalist UPI payouts, and broadcast channel workflows.
            </p>
          </div>

          <div className="rounded-2xl border border-[#e0e3e7] bg-white divide-y divide-[#e0e3e7] overflow-hidden">
            {LANDING_FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              const panelId = `landing-faq-panel-${idx}`;
              return (
                <div key={item.question}>
                  <h3>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      className="w-full min-h-[56px] px-5 sm:px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#f8fafd] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1a73e8]"
                    >
                      <span className="text-sm sm:text-base font-bold text-black">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-[#5f6368] transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#1a73e8]' : ''
                        }`}
                      />
                    </button>
                  </h3>
                  {isOpen && (
                    <div
                      id={panelId}
                      className="px-5 sm:px-6 pb-5 pt-0.5 text-xs sm:text-sm text-[#3c4043] leading-relaxed max-w-4xl"
                    >
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
      </main>

      {/* 5. QUIET FOOTER */}
      <footer className="bg-[#f8f9fa] text-[#1f1f1f] py-10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center">
                <BrandLogo size="md" />
              </div>
              <p className="text-xs text-[#1f1f1f] max-w-sm">
                Newspaper publishing, field reporter wire, and broadcast studio for Indian media teams.
              </p>
            </div>

            <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-black">
              <button type="button" onClick={() => navigateTo('/dashboard')} className="hover:text-[#1a73e8] cursor-pointer py-1">
                Console
              </button>
              <a
                href="/contact"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/contact');
                }}
                className="hover:text-[#1a73e8] cursor-pointer py-1"
              >
                Contact Us
              </a>
              <a
                href="/roadmap"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/roadmap');
                }}
                className="hover:text-[#1a73e8] cursor-pointer py-1"
              >
                Roadmap
              </a>
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/privacy');
                }}
                className="hover:text-[#1a73e8] cursor-pointer py-1"
              >
                Privacy Policy
              </a>
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/terms');
                }}
                className="hover:text-[#1a73e8] cursor-pointer py-1"
              >
                Terms of Service
              </a>
              <a
                href="/editorial-policy"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/editorial-policy');
                }}
                className="hover:text-[#1a73e8] cursor-pointer py-1"
              >
                Editorial Policy
              </a>
              <a
                href="/legal"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/legal');
                }}
                className="hover:text-[#1a73e8] cursor-pointer py-1"
              >
                Legal Center
              </a>
              <a
                href="/user/account-deletion"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/user/account-deletion');
                }}
                className="hover:text-[#1a73e8] cursor-pointer py-1"
              >
                Account Deletion
              </a>
            </nav>
          </div>

          <div className="border-t border-[#e0e3e7] pt-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#262626]">
            <span>© 2026 YouPress (Alfa New Gen Platforms)</span>
            <a href="mailto:alfanewsservice@gmail.com" className="hover:text-[#1a73e8]">
              alfanewsservice@gmail.com
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

const HERO_SLIDES = [
  {
    id: 'print',
    tabLabel: 'Newspaper Publishing',
    tabActiveColor: 'text-[#1a73e8] font-bold',
    indicatorBg: 'bg-[#1a73e8]',
    leadText: 'Modern newspaper publishing,',
    accentWords: ['built', 'for', "India's", 'newsrooms.'] as const,
    subtitle:
      'Manage field stories, compile 8-column print editions, and deliver press-ready broadsheet PDFs from one workspace.',
  },
  {
    id: 'youtube',
    tabLabel: 'YouTube Broadcast Studio',
    tabActiveColor: 'text-[#d93025] font-bold',
    indicatorBg: 'bg-[#ea4335]',
    leadText: 'Prime-time YouTube bulletins,',
    accentWords: ['produced', 'live', 'from', 'your desk.'] as const,
    subtitle:
      'Turn approved dispatches into broadcast-ready news videos with studio voice-overs, breaking tickers, and instant channel publishing.',
  },
  {
    id: 'marketplace',
    tabLabel: 'News Marketplace',
    tabActiveColor: 'text-[#1e8e3e] font-bold',
    indicatorBg: 'bg-[#34a853]',
    leadText: 'Verified regional wire stories,',
    accentWords: ['ready', 'to', 'license', 'instantly.'] as const,
    subtitle:
      'Source original district reporting, field photos, and exclusive ground coverage from accredited journalists with instant UPI payouts.',
  },
];

const HERO_TILES = [
  {
    kicker: 'Field Beats',
    title: 'Live Dispatches',
    route: '/newsroom/reporters',
    image: INDIAN_MEDIA.femaleFieldReporter,
    alt: 'Field journalist reporting live',
    surfaceClass: 'google-surface-blue',
    labelColor: 'text-[#1a73e8] dark:text-[#8ab4f8]',
  },
  {
    kicker: 'Broadcast',
    title: 'News Bulletins',
    route: '/newsroom/youtube-studio',
    image: INDIAN_MEDIA.broadcastStudio,
    alt: 'Television broadcast news studio',
    surfaceClass: 'google-surface-red',
    labelColor: 'text-[#d93025] dark:text-[#f28b82]',
  },
  {
    kicker: 'Print Editions',
    title: '8-Col Broadsheet',
    route: '/newspaper/print-edition',
    image: INDIAN_MEDIA.peopleReadingPaper,
    alt: 'Readers enjoying morning newspaper',
    surfaceClass: 'google-surface-yellow',
    labelColor: 'text-[#b06000] dark:text-[#fdd663]',
  },
  {
    kicker: 'Wire Market',
    title: 'Instant UPI Pay',
    route: '/marketplace',
    image: INDIAN_MEDIA.maleFieldReporter,
    alt: 'District photojournalist in local market',
    surfaceClass: 'google-surface-green',
    labelColor: 'text-[#137333] dark:text-[#81c995]',
  },
];

const IMPACT_STATS = [
  { value: '48+', label: 'Indian Dailies', color: 'text-[#1a73e8] dark:text-[#8ab4f8]' },
  { value: '1.24M+', label: 'Daily Circulation', color: 'text-[#1e8e3e] dark:text-[#81c995]' },
  { value: '99.98%', label: 'On-Time Press Lock', color: 'text-[#e37400] dark:text-[#fdd663]' },
  { value: '₹4.2 Cr+', label: 'Reporter Royalties', color: 'text-[#d93025] dark:text-[#f28b82]' },
];

const DESK_CARDS = [
  {
    number: '01',
    kicker: 'Broadcast',
    title: 'Digital Video Studio',
    summary: 'Turn approved news stories into broadcast-ready bulletins with tickers and studio audio.',
    cta: 'Open Studio',
    route: '/newsroom/youtube-studio',
    icon: Radio,
    image: INDIAN_MEDIA.broadcastStudio,
    alt: 'Digital television news studio',
    surfaceClass: 'google-surface-red',
    accentText: 'text-[#c5221f] dark:text-[#f28b82]',
  },
  {
    number: '02',
    kicker: 'Editorial Desk',
    title: 'Stories & Copy Review',
    summary: 'Review field dispatches across 11 Indian languages and approve stories in one tap.',
    cta: 'Open Stories',
    route: '/newsroom/news',
    icon: FileText,
    image: INDIAN_MEDIA.heroNewsroom,
    alt: 'Editors reviewing stories together',
    surfaceClass: 'google-surface-blue',
    accentText: 'text-[#1a73e8] dark:text-[#8ab4f8]',
  },
  {
    number: '03',
    kicker: 'Print Studio',
    title: 'Print Edition PDF Desk',
    summary: 'Compile daily 8-column editions on the server and download print-ready PDF plates cleanly.',
    cta: 'Open Print Edition',
    route: '/newspaper/print-edition',
    icon: Printer,
    image: INDIAN_MEDIA.peopleReadingPaper,
    alt: 'Printed daily newspaper edition',
    surfaceClass: 'google-surface-green',
    accentText: 'text-[#137333] dark:text-[#81c995]',
  },
  {
    number: '04',
    kicker: 'Marketplace',
    title: 'Verified Reporter Wire',
    summary: 'License original district stories with instant UPI payouts to accredited reporters.',
    cta: 'Browse Wire',
    route: '/marketplace',
    icon: Coins,
    image: INDIAN_MEDIA.maleFieldReporter,
    alt: 'Field correspondent covering local story',
    surfaceClass: 'google-surface-yellow',
    accentText: 'text-[#b06000] dark:text-[#fdd663]',
  },
];
