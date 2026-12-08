/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Newspaper Masthead Renderer
 * Renders 5 fundamentally distinct newspaper masthead architectural designs:
 * 1. Classic Century Broadsheet (Twin Ears & Oxford Rules)
 * 2. Vernacular Dual-Ear Ribbon (Indian Regional Standard - Eenadu / Sakshi / Bhaskar style)
 * 3. Modern Tabloid & Metro Compact (Asymmetric Hero Block + "Inside Today" Story Pointers)
 * 4. Imperial Royal Herald (Tri-Partite Flanked Editorial Medallion & Audit Crest)
 * 5. Commercial Header Plate (Top Leaderboard Banner Ad + Full-Bleed Artwork + Multi-City Tabs)
 */

import React from 'react';
import { AdvertisementPlacement, NewspaperBrand } from '../../types/edition';

export interface EarPanelAdSpec {
  imageUrl?: string;
  title?: string;
  subtitle?: string;
  footer?: string;
}

export interface NewspaperMastheadRendererProps {
  brand: NewspaperBrand;
  publicationDate?: string;
  editionName?: string;
  pageCount?: number;
  paperFormat?: string;
  pageAds?: AdvertisementPlacement[];
  isCompact?: boolean;
  className?: string;
}

function resolveEarPanelAd(
  side: 'left' | 'right',
  brand: NewspaperBrand,
  pageAds?: AdvertisementPlacement[]
): EarPanelAdSpec | null {
  const ads = Array.isArray(pageAds) ? pageAds : [];
  const sideRegex = side === 'left' ? /left/i : /right/i;
  const matchedBooked = ads.find((ad) => {
    if (!ad) return false;
    const ext = ad as AdvertisementPlacement & { slotType?: string; position?: string; adName?: string; advertiserName?: string };
    const descriptor = `${ad.placementId || ''} ${ext.slotType || ''} ${ext.position || ''} ${ad.sponsorLabel || ''} ${ext.adName || ''}`;
    const isEarSlot = /ear|masthead/i.test(descriptor) || (typeof ad.y === 'number' && ad.y < 180 && typeof ad.height === 'number' && ad.height <= 165);
    if (!isEarSlot) return false;
    if (sideRegex.test(descriptor)) return true;
    if (typeof ad.x === 'number') {
      return side === 'left' ? ad.x < 450 : ad.x >= 450;
    }
    return false;
  });

  if (matchedBooked) {
    const ext = matchedBooked as AdvertisementPlacement & { adName?: string; advertiserName?: string };
    const labelTitle = matchedBooked.sponsorLabel || ext.advertiserName || ext.adName;
    if (matchedBooked.imageUrl || labelTitle) {
      return {
        imageUrl: matchedBooked.imageUrl,
        title: labelTitle,
        subtitle: ext.adName && labelTitle && ext.adName !== labelTitle ? ext.adName : undefined,
      };
    }
  }

  const configured = side === 'left' ? brand.masthead?.leftEarAd : brand.masthead?.rightEarAd;
  if (configured && (configured.imageUrl || configured.title || configured.subtitle)) {
    return configured;
  }

  return null;
}

export const NewspaperMastheadRenderer: React.FC<NewspaperMastheadRendererProps> = ({
  brand,
  publicationDate = 'Friday, November 7, 2026',
  editionName,
  pageCount,
  paperFormat,
  pageAds,
  isCompact = false,
  className = '',
}) => {
  const masthead = brand.masthead || {
    title: brand.name,
    fontFamily: 'Cinzel, serif',
    fontSizePt: 52,
    style: 'classic_blackletter',
    showDate: true,
    showEditionNumber: true,
    showPrice: true,
    borderColor: '#0f172a',
  };

  const isTelugu = brand.language === 'te' || brand.name?.includes('తెలుగు') || brand.name?.includes('ఆంధ్ర');
  const logoUrl = masthead.logoUrl || brand.logoUrl;
  const hasLogo = !!logoUrl;
  const showLogo = masthead.showLogo !== false && hasLogo;
  const effectiveTitle = (masthead.title?.trim() || brand.name || 'DAILY CHRONICLE').trim();

  // Prevent a readymade preset SVG (e.g. "THE NATIONAL CHRONICLE") from masking a different active brand title
  const isSvgTemplateMismatch = (() => {
    if (!logoUrl || !logoUrl.startsWith('data:image/svg+xml')) return false;
    try {
      const decoded = decodeURIComponent(logoUrl).toUpperCase();
      const activeUpper = effectiveTitle.toUpperCase();
      const knownBakedTitles = [
        'THE NATIONAL CHRONICLE',
        'NATIONAL CHRONICLE',
        'METRO EXPRESS',
        'THE ROYAL HERALD',
        'V6 VELUGU',
        'PRAJASAKTI',
        'ANDHRA PRABHA',
        'ఆంధ్రప్రభ',
        'ప్రజాశక్తి',
      ];
      return knownBakedTitles.some(
        (baked) => decoded.includes(baked) && !activeUpper.includes(baked) && !baked.includes(activeUpper)
      );
    } catch {
      return false;
    }
  })();

  const canRenderLogo = showLogo && !isSvgTemplateMismatch;
  // Custom-designed logo is primary ONLY when its artwork matches the active brand/title; otherwise render crisp dynamic title text
  const showTitleText = masthead.showTitleText === true || !canRenderLogo;

  const logoPlacement = masthead.logoPlacement || 'center';
  const logoHeight = Math.min(masthead.logoHeightPx || (isCompact ? 46 : 64), isCompact ? 48 : 74);
  const borderColor = masthead.borderColor || '#0f172a';
  const titleColor = brand.colors?.primary || '#0f172a';

  const vol = brand.volumeNumber || 132;
  const issue = brand.issueNumber || 47822;
  const price = masthead.priceText || brand.price || '₹5.00';
  const effectivePageCount = pageCount || brand.pageCount || 8;
  const formatLabel = (paperFormat || brand.paperSize || 'BROADSHEET').toUpperCase();
  const frequencyLabel = (brand.frequency || 'daily').toUpperCase() + ' MORNING EDITION';
  const displayEdition = editionName || (brand.editionsList?.[0] || 'METROPOLITAN MAIN EDITION');

  // Detect which of the 5 layout designs is active
  // Fallbacks support templatePreset or templateLayout
  const activePreset = masthead.templateLayout || masthead.templatePreset || '';
  
  const isAndhraPrabha = 
    activePreset === 'template-andhra-prabha' || 
    brand.brandId === 'brand-andhra-prabha' ||
    brand.name?.includes('ఆంధ్ర') ||
    brand.name?.includes('Andhra Prabha');

  const isDesign2Vernacular = 
    activePreset === 'vernacular_ribbon' || 
    activePreset === 'template-andhra-prabha' ||
    (isTelugu && activePreset !== 'template-national-chronicle' && activePreset !== 'template-metro-express' && activePreset !== 'template-royal-herald' && activePreset !== 'template-full-banner-plate');

  const isDesign3Tabloid = 
    activePreset === 'modern_tabloid' || 
    activePreset === 'template-metro-express';

  const isDesign4Royal = 
    activePreset === 'royal_herald' || 
    activePreset === 'template-royal-herald';

  const isDesign5Commercial = 
    activePreset === 'commercial_banner' || 
    activePreset === 'template-full-banner-plate' ||
    logoPlacement === 'full';

  const leftEarAd = resolveEarPanelAd('left', brand, pageAds);
  const rightEarAd = resolveEarPanelAd('right', brand, pageAds);

  // =========================================================================
  // DESIGN 2A: CLASSIC TELUGU BROADSHEET MASTHEAD (Eenadu / Sakshi Print Style)
  // Top Deck: Left Ear Ad (or Edition Box) + Giant Center Title + Right Ear Ad (or Gold/Silver Bullion Box)
  // Bottom Deck: Classic Oxford Double-Rule Dateline Strip (No web pills/gradients)
  // =========================================================================
  if (isAndhraPrabha || isDesign2Vernacular) {
    const renderBookedEarBox = (ear: EarPanelAdSpec, fallbackTag: string) => (
      <div className="w-[224px] h-full shrink-0 border border-slate-900 bg-white flex flex-col justify-between text-left box-border relative overflow-hidden">
        {ear.imageUrl ? (
          <img
            src={ear.imageUrl}
            alt={ear.title || fallbackTag}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover block"
          />
        ) : (
          <div className="p-2 flex flex-col justify-between h-full">
            <div className="text-[8.5px] font-bold uppercase tracking-wider text-red-900 border-b border-slate-900 pb-0.5 truncate">
              {ear.title || fallbackTag}
            </div>
            {ear.subtitle && (
              <div className="text-[9.5px] text-slate-900 leading-snug my-1 line-clamp-3">
                {ear.subtitle}
              </div>
            )}
            <div className="text-[7.5px] text-slate-600 border-t border-slate-300 pt-0.5 truncate">
              {ear.footer || fallbackTag}
            </div>
          </div>
        )}
      </div>
    );

    return (
      <div
        className={`bg-white text-slate-950 relative overflow-hidden select-none font-sans flex flex-col justify-between ${className} ${isTelugu ? 'font-telugu newspaper-telugu-content' : ''}`}
        style={{ height: '168px', boxSizing: 'border-box', fontWeight: 400, fontSynthesis: 'none' }}
      >
        {/* MAIN MASTHEAD DECK (114px tall): Left Ear + Classic Center Masthead + Right Ear */}
        <div
          className="flex items-stretch justify-between gap-2.5 shrink-0"
          style={{ height: '114px' }}
        >
          {/* LEFT EAR PANEL: Booked Advertisement First -> Clean Flat Print Edition Box Fallback */}
          {leftEarAd ? (
            renderBookedEarBox(leftEarAd, isTelugu ? 'ప్రకటన' : 'ADVERTISEMENT')
          ) : (
            <div className="w-[224px] h-full shrink-0 border border-slate-900 bg-white p-2 flex flex-col justify-between text-left box-border relative overflow-hidden">
              <div className="flex items-center justify-between border-b-[1.5px] border-red-900 pb-1 leading-none shrink-0">
                <span className="text-[8.5px] font-bold tracking-wider uppercase text-red-900">
                  {isTelugu ? 'దినపత్రిక సంచిక' : 'DAILY EDITION'}
                </span>
                <span className="text-[7.5px] font-semibold text-slate-700 uppercase">
                  {formatLabel}
                </span>
              </div>

              <div className="flex flex-col justify-center flex-1 min-h-0 py-1 gap-0.5">
                <div className="text-[11px] font-bold text-slate-950 leading-tight truncate">
                  {displayEdition}
                </div>
                <div className="text-[8.5px] text-slate-700 leading-tight">
                  {isTelugu
                    ? `పేజీలు: ${effectivePageCount} • వెల: ${price || '₹6.00'}`
                    : `Pages: ${effectivePageCount} • Price: ${price || '₹6.00'}`}
                </div>
              </div>

              <div className="flex items-center justify-between text-[7.5px] text-slate-700 border-t border-slate-300 pt-1 leading-none shrink-0">
                <span>{isTelugu ? `సంపుటి ${vol || 65} • సంచిక ${issue || 203}` : `Vol. ${vol || 65} • No. ${issue || 203}`}</span>
                <span className="font-mono text-slate-900">{isTelugu ? 'ఉదయపు సంచిక' : 'MORNING'}</span>
              </div>
            </div>
          )}

          {/* CENTER: CLASSIC FULL-SPACE NEWSPAPER TITLE LOGO */}
          <div className="flex-1 min-w-0 h-full flex flex-col items-center justify-between text-center px-3 pt-0.5 pb-1 relative overflow-hidden bg-white">
            {/* Clean Classic Top Motto Rule */}
            <div className="w-full flex items-center justify-between px-1 text-[9px] text-slate-700 leading-none shrink-0 border-b border-slate-300 pb-1">
              <span className="text-red-900 font-semibold">{isTelugu ? 'స్థాపితం: 1947' : 'Estd: 1947'}</span>
              <span className="text-slate-900 font-semibold tracking-wide">
                {isTelugu ? 'సత్యమేవ జయతే • దినపత్రిక' : 'TRUTH ALONE TRIUMPHS • NATIONAL DAILY'}
              </span>
              <span className="text-slate-700 font-serif italic">{isTelugu ? 'నిజమే మా బలం' : 'Journalism First'}</span>
            </div>

            {/* Giant Center Newspaper Title Logo */}
            <div className="w-full flex-1 min-h-0 flex items-center justify-center overflow-hidden pt-0.5 pb-0.5">
              {canRenderLogo && !masthead.showTitleText && logoUrl && !logoUrl.startsWith('data:image/svg+xml') ? (
                <img
                  src={logoUrl}
                  alt={effectiveTitle}
                  style={{ maxHeight: '80px' }}
                  className="object-contain max-w-[92%]"
                />
              ) : (
                <h1
                  className="font-normal font-telugu select-none whitespace-nowrap text-center"
                  style={{
                    fontFamily: masthead.fontFamily || "'Ramabhadra', 'Suranna', 'Noto Serif Telugu', serif",
                    fontSize: effectiveTitle.length > 18 ? '42px' : effectiveTitle.length > 14 ? '52px' : effectiveTitle.length > 10 ? '64px' : '74px',
                    fontWeight: 400,
                    fontSynthesis: 'none',
                    color: titleColor === '#0f172a' ? '#991b1b' : titleColor,
                    lineHeight: '1.14',
                    letterSpacing: 'normal',
                    transform: isAndhraPrabha && effectiveTitle.length <= 14 ? 'scaleX(1.12) translateY(-1px)' : 'translateY(-1px)',
                    transformOrigin: 'center center',
                  }}
                >
                  {effectiveTitle}
                </h1>
              )}
            </div>
          </div>

          {/* RIGHT EAR PANEL: Booked Advertisement First -> Clean Flat Print Gold & Silver Bullion Box Fallback */}
          {rightEarAd ? (
            renderBookedEarBox(rightEarAd, isTelugu ? 'ప్రకటన' : 'ADVERTISEMENT')
          ) : (
            <div className="w-[224px] h-full shrink-0 border border-slate-900 bg-white p-2 flex flex-col justify-between text-left box-border relative overflow-hidden">
              <div className="flex items-center justify-between border-b-[1.5px] border-red-900 pb-1 leading-none shrink-0">
                <span className="text-[8.5px] font-bold tracking-wider uppercase text-red-900">
                  {isTelugu ? 'బంగారం • వెండి ధరలు' : 'GOLD & SILVER RATES'}
                </span>
                <span className="text-[7px] font-mono text-slate-600">
                  {isTelugu ? 'మార్కెట్' : 'BULLION'}
                </span>
              </div>

              <div className="flex flex-col justify-center flex-1 min-h-0 py-1 gap-1 text-[8.5px] leading-tight">
                <div className="flex items-center justify-between border-b border-dotted border-slate-300 pb-0.5 text-slate-900">
                  <span>{isTelugu ? '24K బంగారం (10గ్రా)' : '24K Gold (10g)'}</span>
                  <span className="font-mono font-bold text-slate-950">₹81,450</span>
                </div>
                <div className="flex items-center justify-between border-b border-dotted border-slate-300 pb-0.5 text-slate-900">
                  <span>{isTelugu ? '22K బంగారం (10గ్రా)' : '22K Gold (10g)'}</span>
                  <span className="font-mono font-bold text-slate-950">₹74,650</span>
                </div>
                <div className="flex items-center justify-between text-slate-900">
                  <span>{isTelugu ? 'వెండి (1 కిలో)' : 'Silver (1Kg)'}</span>
                  <span className="font-mono font-bold text-slate-950">₹96,200</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[7px] text-slate-600 border-t border-slate-300 pt-0.5 leading-none shrink-0">
                <span>{isTelugu ? 'సూచిక ధరలు (GST అదనం)' : 'Indicative Spot Rates'}</span>
                <span className="font-mono text-slate-800">INR</span>
              </div>
            </div>
          )}
        </div>

        {/* CLASSIC OXFORD DOUBLE-RULE DATELINE & PUBLICATION METADATA STRIP */}
        <div
          className="w-full bg-white border-t-[2.5px] border-b-[2px] border-slate-950 px-2 py-1 flex flex-col justify-center gap-0.5 shrink-0 mt-2.5"
          style={{ height: '42px', boxSizing: 'border-box' }}
        >
          {/* Line 1 inside Oxford Rule: Published From Centers & RNI Registration */}
          <div className="flex items-center justify-between text-[8.5px] text-slate-800 leading-tight border-b border-slate-300 pb-0.5">
            <div className="truncate">
              <span className="text-red-900 font-bold mr-1">{isTelugu ? 'ప్రచురణ కేంద్రాలు:' : 'Published from:'}</span>
              <span>
                {brand.editionsList && brand.editionsList.length > 0 && !isAndhraPrabha
                  ? brand.editionsList.join(' • ')
                  : isTelugu
                  ? 'హైదరాబాద్ • విజయవాడ • విశాఖపట్నం • తిరుపతి • వరంగల్ • కరీంనగర్ • నిజామాబాద్ • నెల్లూరు'
                  : 'NEW DELHI • MUMBAI • BENGALURU • HYDERABAD • CHENNAI • KOLKATA • AHMEDABAD • PUNE'}
              </span>
            </div>
            <div className="shrink-0 ml-2 font-mono text-[8px] text-slate-900">
              {brand.imprint?.rniNumber || 'RNI No. TELTEL/2014/56891'}
            </div>
          </div>

          {/* Line 2 inside Oxford Rule: Volume, Issue, Edition, Date, Pages, Price & Web URL */}
          <div className="flex items-center justify-between text-[9.5px] text-slate-950 leading-tight pt-0.5">
            <div className="flex items-center gap-2">
              <span>{isTelugu ? 'సంపుటి' : 'Vol'}: <span className="font-bold text-slate-950">{vol || 65}</span></span>
              <span className="text-slate-400">|</span>
              <span>{isTelugu ? 'సంచిక' : 'Issue'}: <span className="font-bold text-slate-950">{issue || 203}</span></span>
              <span className="text-slate-400">|</span>
              <span className="font-semibold text-red-900">{displayEdition}</span>
            </div>

            <div className="text-slate-950 font-bold px-2 text-[9.5px] leading-none tracking-wide">
              {publicationDate}
            </div>

            <div className="flex items-center gap-2">
              <span>{isTelugu ? 'పేజీలు' : 'Pages'}: <span className="font-bold text-slate-950">{effectivePageCount}</span></span>
              <span className="text-slate-400">|</span>
              <span>{isTelugu ? 'వెల' : 'Price'}: <span className="font-bold text-slate-950">{price || '₹6.00'}</span></span>
              <span className="text-slate-400">|</span>
              <span className="text-slate-800 font-sans text-[8.5px]">{brand.imprint?.contactEmail?.split('@')[1] ? `www.${brand.imprint.contactEmail.split('@')[1]}` : 'www.newspress.in'}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Default is Design 1: Classic Century Broadsheet

  // =========================================================================
  // DESIGN 2: VERNACULAR DUAL-EAR RIBBON (Eenadu / Sakshi / Bhaskar Indian Style)
  // =========================================================================
  if (isDesign2Vernacular) {
    return (
      <div
        className={`bg-white text-slate-900 border-2 border-red-800 shadow-xs relative overflow-hidden select-none font-sans ${className} ${isTelugu ? 'font-telugu newspaper-telugu-content' : ''}`}
        style={{ height: '118px', boxSizing: 'border-box' }}
      >
        {/* Top Solid Crimson Header Ribbon */}
        <div className="bg-red-800 text-white text-[9.5px] px-3 py-0.5 flex items-center justify-between font-bold tracking-wide h-[22px] box-border">
          <div className="flex items-center gap-2">
            <span className="bg-white/20 px-1.5 py-0.2 rounded text-[8.5px] uppercase tracking-wider">
              TRUTH ALONE TRIUMPHS
            </span>
            <span className="hidden sm:inline">
              • Leading National Regional Daily
            </span>
          </div>
          <div className="text-amber-200 font-extrabold uppercase tracking-wider text-[9.5px]">
            THE PEOPLE’S VOICE • MORNING DAILY
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-red-100 text-[8.5px]">e-Paper: epaper.daily.in</span>
            <span className="bg-amber-400 text-red-950 px-2 py-0.2 rounded font-black text-[9px]">
              Price: {price}
            </span>
          </div>
        </div>

        {/* Middle Deck: Left Front-Page Ear AD + Center Calligraphic Logo & Circular Edition Seal + Right Ad Box */}
        <div className="px-2 py-0.5 flex items-center justify-between gap-2 bg-red-50/15 h-[70px] box-border">
          {/* LEFT FRONT-PAGE SPONSOR EAR AD (4cm x 5cm) */}
          <div className="hidden sm:flex flex-col justify-between w-[120px] h-[62px] border-2 border-dashed border-red-700/60 bg-red-50/50 p-1 text-center shrink-0 rounded">
            <div className="text-[7px] font-bold text-red-800 uppercase tracking-widest border-b border-red-200 pb-0.5">
              FRONT-PAGE EAR AD
            </div>
            <div className="text-[7.5px] font-semibold text-slate-700 leading-tight">
              Your Brand Ad Spotlight Here (4cm × 5cm)
            </div>
            <div className="text-[7px] font-bold text-red-900 bg-red-100/80 rounded py-0.2">
              📞 1800-200-NEWS
            </div>
          </div>

          {/* CENTER: LOGO ARTWORK + CIRCULAR STAMPED EDITION BADGE */}
          <div className="flex-1 flex flex-col sm:flex-row items-center justify-center gap-2 text-center px-1 overflow-hidden">
            {/* Logo in Center */}
            <div className="flex flex-col items-center justify-center max-h-[62px]">
              {showLogo && (
                <img
                  src={logoUrl}
                  alt="Vernacular Masthead Logo"
                  style={{ maxHeight: '48px' }}
                  className="object-contain max-w-[95%] drop-shadow-2xs"
                />
              )}

              {/* Optional Text Title */}
              {showTitleText && (
                <h1
                  className="font-bold tracking-normal uppercase leading-none my-0.5"
                  style={{
                    fontFamily: isTelugu ? "'Ramabhadra', 'Noto Serif Telugu', serif" : masthead.fontFamily || "'Ramabhadra', serif",
                    fontSize: `${isCompact ? 28 : 34}px`,
                    color: '#991b1b',
                    letterSpacing: 'normal',
                  }}
                >
                  {masthead.title || brand.name}
                </h1>
              )}

              {masthead.subtitle && !showLogo && (
                <p className="text-[8.5px] font-bold text-slate-700" style={{ letterSpacing: 'normal' }}>
                  {masthead.subtitle}
                </p>
              )}
            </div>

            {/* Circular Stamped Regional Edition Badge (Authentic Indian newspaper hallmark) */}
            <div className="hidden md:flex flex-col items-center justify-center w-[54px] h-[54px] rounded-full border-2 border-red-800 bg-red-50 text-red-950 p-0.5 shadow-xs shrink-0 text-center">
              <span className="text-[6px] font-bold uppercase tracking-wider text-red-700">EDITION</span>
              <span className="text-[8.5px] font-black leading-tight text-red-900" style={{ letterSpacing: 'normal' }}>METRO</span>
              <span className="text-[5.5px] font-semibold text-slate-600">ESTD 1894</span>
            </div>
          </div>

          {/* RIGHT FRONT-PAGE EAR AD / BULLION BOX */}
          <div className="hidden sm:flex flex-col justify-between w-[120px] h-[62px] border-2 border-red-800/40 bg-white p-1 text-center shrink-0 rounded">
            <div className="text-[7px] font-bold text-red-900 uppercase tracking-widest border-b border-red-200 pb-0.5">
              TODAY’S MARKETS
            </div>
            <div className="text-[7.5px] text-slate-700 space-y-0.2 text-left pl-1">
              <div>Gold 24K: ₹78,850 ▲</div>
              <div>Silver 1kg: ₹92,400 ▲</div>
            </div>
            <div className="text-[6.5px] text-slate-500 font-medium text-right pr-1">
              Bullion Rates
            </div>
          </div>
        </div>

        {/* Bottom Solid Crimson Triple Rule Dateline Bar */}
        <div className="bg-red-900 text-white text-[8.5px] font-bold px-3 py-0.5 flex justify-between items-center border-t-2 border-red-950 h-[22px] box-border">
          <span style={{ letterSpacing: 'normal' }}>{publicationDate}</span>
          <span className="uppercase" style={{ letterSpacing: 'normal' }}>
            {displayEdition} • Vol: {vol} • Issue: {issue} • Pages: {brand.pageCount || 4}
          </span>
          <span className="text-amber-300 font-mono text-[8.5px]">
            {brand.imprint?.rniNumber || 'RNI: AP/TEL/1894/01'}
          </span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESIGN 3: MODERN TABLOID & METRO COMPACT (The Guardian / Metro Urban Style)
  // =========================================================================
  if (isDesign3Tabloid) {
    return (
      <div
        className={`bg-white text-slate-900 border border-slate-300 shadow-xs relative overflow-hidden select-none font-sans flex flex-col justify-between ${className}`}
        style={!isCompact ? { height: '168px', maxHeight: '168px', boxSizing: 'border-box' } : undefined}
      >
        {/* Asymmetrical 2-Block Grid Header */}
        <div className="grid grid-cols-1 md:grid-cols-12 border-b border-slate-300 flex-1 min-h-0 overflow-hidden">
          {/* LEFT 5 COLS: HERO BRAND BLOCK (Solid Cobalt Blue) */}
          <div className="md:col-span-5 bg-blue-700 text-white p-2.5 flex flex-col justify-between relative overflow-hidden">
            <div className="flex items-center justify-between text-[9px] uppercase tracking-wider font-bold text-blue-200 border-b border-blue-600/60 pb-1 mb-1">
              <span>{frequencyLabel}</span>
              <span className="bg-amber-400 text-blue-950 font-black px-1.5 py-0.2 rounded text-[8.5px]">PRICE: {price}</span>
            </div>

            <div className="my-0.5 flex items-center justify-center md:justify-start min-h-0 overflow-hidden">
              {canRenderLogo && (
                <img
                  src={logoUrl}
                  alt={effectiveTitle}
                  style={{ maxHeight: `${Math.min(54, logoHeight)}px` }}
                  className="object-contain max-w-full drop-shadow"
                />
              )}
              {showTitleText && (
                <h1 className="text-2xl font-black tracking-tight text-white uppercase leading-none truncate">
                  {effectiveTitle}
                </h1>
              )}
            </div>

            <div className="text-[9.5px] text-blue-100 font-medium tracking-wide truncate">
              {masthead.subtitle || 'THE FASTEST DAILY URBAN MORNING CHRONICLE'}
            </div>
          </div>

          {/* RIGHT 7 COLS: "INSIDE TODAY" BREAKING STORY POINTERS (3 Cards Grid) */}
          <div className="md:col-span-7 bg-slate-50 p-2 flex flex-col justify-between overflow-hidden">
            <div className="flex items-center justify-between pb-1 mb-1 border-b border-slate-200">
              <span className="text-[10px] font-black uppercase text-blue-900 tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-600"></span>
                TODAY’S TOP DISPATCHES & INDEX
              </span>
              <span className="text-[9px] font-bold text-slate-500">{effectivePageCount} PAGES TODAY</span>
            </div>

            {/* 3 Story Preview Cards */}
            <div className="grid grid-cols-3 gap-2 text-left">
              <div className="bg-white p-1.5 rounded border border-slate-200 shadow-2xs">
                <span className="bg-red-100 text-red-800 text-[7px] font-black uppercase px-1 rounded block w-fit mb-0.5">EXCLUSIVE</span>
                <p className="text-[8.5px] font-bold text-slate-900 line-clamp-2 leading-tight">
                  State Unveils ₹4,500 Cr Clean Energy Infra Push
                </p>
                <span className="text-[8px] font-bold text-blue-600 block mt-1">PAGE 04 →</span>
              </div>

              <div className="bg-white p-1.5 rounded border border-slate-200 shadow-2xs">
                <span className="bg-blue-100 text-blue-800 text-[7px] font-black uppercase px-1 rounded block w-fit mb-0.5">SPORT</span>
                <p className="text-[8.5px] font-bold text-slate-900 line-clamp-2 leading-tight">
                  India Squad Announced for World Championship
                </p>
                <span className="text-[8px] font-bold text-blue-600 block mt-1">PAGE 12 →</span>
              </div>

              <div className="bg-white p-1.5 rounded border border-slate-200 shadow-2xs">
                <span className="bg-emerald-100 text-emerald-800 text-[7px] font-black uppercase px-1 rounded block w-fit mb-0.5">BUSINESS</span>
                <p className="text-[8.5px] font-bold text-slate-900 line-clamp-2 leading-tight">
                  Tech IPOs Surge 24% on Strong Q3 Inflows
                </p>
                <span className="text-[8px] font-bold text-blue-600 block mt-1">PAGE 08 →</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Minimalist Modern Folio */}
        <div className="bg-slate-100 text-slate-700 text-[9.5px] px-3 py-1 flex items-center justify-between font-semibold">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900">{publicationDate}</span>
            <span>•</span>
            <span className="bg-blue-100 text-blue-900 px-1.5 py-0.2 rounded text-[9px] font-bold">
              {displayEdition}
            </span>
            <span>•</span>
            <span>VOL. {vol} • ISSUE #{issue}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-emerald-700 font-bold">AQI: 78 (Good)</span>
            <span>•</span>
            <span>Weather: 28°C Clear</span>
            <span>•</span>
            <span className="font-mono text-[9px]">{brand.imprint?.rniNumber || 'RNI REGISTRATION'}</span>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESIGN 4: IMPERIAL ROYAL HERALD (Victorian Prestige Flanked Columns)
  // =========================================================================
  if (isDesign4Royal) {
    return (
      <div
        className={`bg-[#fdfbf7] text-[#2c1810] border-2 border-[#7f1d1d] shadow-sm relative overflow-hidden select-none font-serif flex flex-col justify-between ${className}`}
        style={!isCompact ? { height: '168px', maxHeight: '168px', boxSizing: 'border-box' } : undefined}
      >
        {/* Top Filigree Line */}
        <div className="text-[9.5px] uppercase tracking-widest bg-[#7f1d1d] text-amber-100 px-3 py-0.5 flex justify-between font-bold border-b border-[#b45309] shrink-0">
          <span>┌── ESTABLISHED MDCCCXCIV ──┐</span>
          <span className="tracking-widest font-black text-amber-300">★ ★ ★ THE VOICE OF DIPLOMACY & COMMERCE ★ ★ ★</span>
          <span>PRICE: {price}</span>
        </div>

        {/* Tri-Partite Main Deck */}
        <div className="px-3 py-1.5 flex items-center justify-between gap-3 bg-[#fbf7f0] flex-1 min-h-0 overflow-hidden">
          {/* LEFT FLANKED BOX: EDITORIAL FOUNDING MEDALLION */}
          <div className="hidden sm:block w-[140px] text-center p-1.5 border border-[#b45309]/50 bg-[#fffdf9] rounded shrink-0">
            <div className="text-[7.5px] font-bold uppercase tracking-widest text-[#7f1d1d] border-b border-[#b45309]/30 pb-0.5 mb-1">
              EDITORIAL CHARTER
            </div>
            <p className="text-[8px] italic leading-tight text-[#4a2e18]">
              "Fiat Justitia Ruat Caelum — Truth, Honor & Constitutional Integrity Since 1894."
            </p>
            <div className="text-[7px] text-[#b45309] font-bold mt-1">VOL. {vol} • NO. {issue}</div>
          </div>

          {/* CENTER ROYAL CREST & TITLE */}
          <div className="flex-1 flex flex-col items-center justify-center text-center px-1 min-w-0 overflow-hidden">
            {canRenderLogo && (
              <img
                src={logoUrl}
                alt={effectiveTitle}
                style={{ maxHeight: `${Math.min(62, logoHeight)}px` }}
                className="object-contain max-w-[90%] drop-shadow"
              />
            )}
            {showTitleText && (
              <h1 className="text-3xl font-black tracking-widest text-[#7f1d1d] uppercase my-0.5 leading-none truncate max-w-full">
                {effectiveTitle}
              </h1>
            )}
            {masthead.subtitle && (
              <p className="text-[9.5px] font-bold text-[#b45309] uppercase tracking-widest mt-0.5 truncate max-w-full">
                ◆ ◆ ◆ {masthead.subtitle} ◆ ◆ ◆
              </p>
            )}
          </div>

          {/* RIGHT FLANKED BOX: OFFICIAL PRESS AUDIT GUARANTEE */}
          <div className="hidden sm:block w-[140px] text-center p-1.5 border border-[#b45309]/50 bg-[#fffdf9] rounded shrink-0">
            <div className="text-[7.5px] font-bold uppercase tracking-widest text-[#7f1d1d] border-b border-[#b45309]/30 pb-0.5 mb-1">
              PRESS GUARANTEE
            </div>
            <p className="text-[8px] font-bold text-[#2c1810] leading-tight">
              Audit Bureau of Circulations (ABC) Certified Class-A Daily Newspaper.
            </p>
            <div className="text-[7px] text-[#b45309] font-mono mt-1 font-bold">
              {brand.imprint?.rniNumber || 'RNI REGISTERED'}
            </div>
          </div>
        </div>

        {/* Bottom Gilded Triple Rule Dateline */}
        <div className="bg-[#7f1d1d] text-amber-100 text-[9.5px] px-3 py-0.5 flex justify-between items-center font-bold border-t-2 border-[#b45309] shrink-0">
          <span>{publicationDate}</span>
          <span className="tracking-widest uppercase text-amber-200">
            {displayEdition} • {formatLabel} • {effectivePageCount} PAGES
          </span>
          <span className="text-amber-300">GOVERNMENT GAZETTE REGISTERED</span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESIGN 5: COMMERCIAL HEADER PLATE (Top Leaderboard Banner Ad + Multi-City Tabs)
  // =========================================================================
  if (isDesign5Commercial) {
    const fullBannerSrc = masthead.bannerImageUrl || logoUrl;
    return (
      <div
        className={`bg-white text-slate-900 border border-slate-400 shadow-xs relative overflow-hidden select-none font-sans flex flex-col justify-between ${className}`}
        style={!isCompact ? { height: '168px', maxHeight: '168px', boxSizing: 'border-box' } : undefined}
      >
        {/* Top Full-Width Leaderboard Ad Banner (728x60 Print Style) */}
        <div className="bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-slate-950 px-3 py-0.5 flex items-center justify-between text-[10px] font-bold border-b border-amber-600 shrink-0">
          <div className="flex items-center gap-2">
            <span className="bg-red-700 text-white px-1.5 py-0.2 rounded text-[8.5px] font-black uppercase">
              📢 MEGA PROMO
            </span>
            <span className="font-extrabold">
              Book Classifieds & Commercial Display Ads Online | Instant Publishing
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline font-mono font-bold">Toll-Free: 1800-425-NEWS</span>
            <span className="bg-slate-900 text-amber-300 px-2 py-0.2 rounded text-[9px] uppercase tracking-wider font-black">
              BOOK NOW →
            </span>
          </div>
        </div>

        {/* Full Image Banner Plate or Matching Brand Header */}
        <div className="w-full flex-1 min-h-0 flex items-center justify-center p-1 bg-slate-950 overflow-hidden">
          {!isSvgTemplateMismatch && fullBannerSrc ? (
            <img
              src={fullBannerSrc}
              alt={effectiveTitle}
              className="w-full object-contain max-h-[104px] rounded"
            />
          ) : (
            <h1 className="text-3xl font-black tracking-wider text-amber-300 uppercase text-center truncate px-4">
              {effectiveTitle}
            </h1>
          )}
        </div>

        {/* Bottom Multi-City Edition Tabs & Barcode Strip */}
        <div className="bg-slate-900 text-slate-200 text-[9.5px] px-3 py-0.5 flex flex-col sm:flex-row items-center justify-between gap-1 border-t border-slate-700 font-medium shrink-0">
          {/* Multi-City Edition Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto text-[8.5px] font-bold">
            <span className="text-amber-400 mr-1 uppercase">EDITIONS:</span>
            <span className="bg-amber-500 text-slate-950 px-1.5 py-0.2 rounded">★ HYDERABAD</span>
            <span className="bg-slate-800 hover:bg-slate-700 px-1.5 py-0.2 rounded">VIJAYAWADA</span>
            <span className="bg-slate-800 hover:bg-slate-700 px-1.5 py-0.2 rounded">VISAKHAPATNAM</span>
            <span className="bg-slate-800 hover:bg-slate-700 px-1.5 py-0.2 rounded">BENGALURU</span>
            <span className="bg-slate-800 hover:bg-slate-700 px-1.5 py-0.2 rounded">NEW DELHI</span>
          </div>

          {/* Right Barcode & Live Dateline */}
          <div className="flex items-center gap-2 text-[9px]">
            <span>{publicationDate}</span>
            <span>•</span>
            <span className="font-mono text-amber-300">VOL. {vol} / ISSUE #{issue}</span>
            <span>•</span>
            <span className="font-mono tracking-widest text-[8px] bg-white text-slate-950 px-1 py-0.2 font-black rounded">
              |||| ||| |||| | ||
            </span>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESIGN 1 (DEFAULT): CLASSIC CENTURY BROADSHEET (Twin Ears & Oxford Rules)
  // =========================================================================
  const defaultTitleFontSizePx =
    effectiveTitle.length > 20
      ? 30
      : effectiveTitle.length > 15
      ? 36
      : Math.min(46, Math.max(28, Math.round((masthead.fontSizePt || 52) * 0.76)));

  return (
    <div
      className={`bg-[#fdfdfc] text-slate-900 border border-slate-300 shadow-xs relative overflow-hidden select-none font-serif flex flex-col justify-between ${className}`}
      style={{
        height: isCompact ? undefined : '168px',
        maxHeight: isCompact ? undefined : '168px',
        boxSizing: 'border-box',
        borderTop: `4px solid ${borderColor}`,
        borderBottom: `2px solid ${borderColor}`,
      }}
    >
      {/* Top Hairline Folio Bar */}
      <div className="text-[9.5px] uppercase tracking-widest border-b border-slate-200 px-3 py-0.5 flex justify-between text-slate-700 bg-slate-50/70 font-sans font-semibold shrink-0">
        <div className="flex items-center gap-2">
          <span>FOUNDED 1894 • THE VOICE OF RECORD</span>
          <span>•</span>
          <span>VOL. {vol}</span>
          <span>•</span>
          <span>ISSUE #{issue}</span>
        </div>
        <span className="text-slate-900 font-bold tracking-widest">{frequencyLabel}</span>
        <span className="font-bold text-slate-900">PRICE: {price}</span>
      </div>

      {/* Main Masthead Container with Twin Classical Ears */}
      <div className="px-3 py-1.5 flex items-center justify-between gap-3 flex-1 min-h-0 overflow-hidden">
        {/* LEFT EAR: Booked Ear Ad -> Almanac & Edition Fallback */}
        {leftEarAd ? (
          <div className="hidden sm:flex w-[160px] h-[94px] border border-slate-900 bg-white shrink-0 overflow-hidden">
            {leftEarAd.imageUrl ? (
              <img src={leftEarAd.imageUrl} alt={leftEarAd.title || 'Ear Advertisement'} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <div className="p-1.5 flex flex-col justify-between text-[8px] text-slate-900 font-sans w-full">
                <div className="font-bold text-red-900 border-b border-slate-900 pb-0.5 truncate">{leftEarAd.title || 'ADVERTISEMENT'}</div>
                {leftEarAd.subtitle && <div className="leading-snug line-clamp-2">{leftEarAd.subtitle}</div>}
                {leftEarAd.footer && <div className="text-[7px] text-slate-600 truncate">{leftEarAd.footer}</div>}
              </div>
            )}
          </div>
        ) : (
          <div className="hidden sm:block w-[160px] text-[8.5px] leading-tight border border-slate-900 bg-white px-2 py-1.5 text-slate-800 text-left shrink-0 font-sans">
            <div className="font-bold text-red-900 border-b border-slate-900 pb-0.5 mb-1 tracking-wider uppercase">
              EDITION DESK
            </div>
            <div className="font-semibold text-slate-950 truncate">{displayEdition}</div>
            <div className="text-slate-700 mt-0.5">
              {effectivePageCount} Pages • {price}
            </div>
          </div>
        )}

        {/* CENTER / BRAND MASTHEAD SECTION */}
        <div className="flex-1 flex flex-col items-center justify-center text-center px-1 overflow-hidden min-w-0">
          {/* Logo in CENTER (Only when SVG matches brand OR user uploaded custom artwork) */}
          {canRenderLogo && logoPlacement === 'center' && (
            <div className="my-0.5 flex items-center justify-center w-full">
              <img
                src={logoUrl}
                alt={effectiveTitle}
                style={{ maxHeight: `${Math.min(72, logoHeight)}px` }}
                className="object-contain max-w-[85%]"
              />
            </div>
          )}

          {/* Left/Right Placements & Dynamic Typography Title */}
          <div className="flex items-center justify-center gap-4 w-full min-w-0">
            {canRenderLogo && logoPlacement === 'left' && (
              <div className="shrink-0 flex items-center">
                <img
                  src={logoUrl}
                  alt={effectiveTitle}
                  style={{ maxHeight: `${Math.min(72, logoHeight)}px` }}
                  className="object-contain max-w-[300px]"
                />
              </div>
            )}

            {showTitleText && (
              <div className="flex-1 text-center min-w-0">
                <h1
                  className="font-bold tracking-tight uppercase leading-none my-0 py-0.5 select-none whitespace-nowrap overflow-hidden text-ellipsis"
                  style={{
                    fontFamily: masthead.fontFamily || 'Cinzel, serif',
                    fontSize: `${isCompact ? Math.min(34, defaultTitleFontSizePx) : defaultTitleFontSizePx}px`,
                    color: titleColor,
                  }}
                >
                  {effectiveTitle}
                </h1>
              </div>
            )}

            {canRenderLogo && logoPlacement === 'right' && (
              <div className="shrink-0 flex items-center">
                <img
                  src={logoUrl}
                  alt={effectiveTitle}
                  style={{ maxHeight: `${Math.min(72, logoHeight)}px` }}
                  className="object-contain max-w-[300px]"
                />
              </div>
            )}
          </div>

          {/* Subtitle */}
          {masthead.subtitle && (
            <p className="text-[9.5px] font-medium text-slate-700 mt-0.5 tracking-wider uppercase font-sans truncate max-w-full">
              {masthead.subtitle}
            </p>
          )}
        </div>

        {/* RIGHT EAR: Booked Ear Ad -> Gold & Silver Bullion Fallback */}
        {rightEarAd ? (
          <div className="hidden sm:flex w-[160px] h-[94px] border border-slate-900 bg-white shrink-0 overflow-hidden">
            {rightEarAd.imageUrl ? (
              <img src={rightEarAd.imageUrl} alt={rightEarAd.title || 'Ear Advertisement'} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <div className="p-1.5 flex flex-col justify-between text-[8px] text-slate-900 font-sans w-full">
                <div className="font-bold text-red-900 border-b border-slate-900 pb-0.5 truncate">{rightEarAd.title || 'ADVERTISEMENT'}</div>
                {rightEarAd.subtitle && <div className="leading-snug line-clamp-2">{rightEarAd.subtitle}</div>}
                {rightEarAd.footer && <div className="text-[7px] text-slate-600 truncate">{rightEarAd.footer}</div>}
              </div>
            )}
          </div>
        ) : (
          <div className="hidden sm:block w-[160px] text-[8.5px] leading-tight border border-slate-900 bg-white px-2 py-1.5 text-slate-800 text-left shrink-0 font-sans">
            <div className="font-bold text-red-900 border-b border-slate-900 pb-0.5 mb-1 tracking-wider uppercase">
              BULLION RATES
            </div>
            <div className="flex justify-between">
              <span>24K Gold (10g):</span>
              <span className="font-mono font-bold text-slate-950">₹81,450</span>
            </div>
            <div className="flex justify-between mt-0.5">
              <span>22K Gold (10g):</span>
              <span className="font-mono font-bold text-slate-950">₹74,650</span>
            </div>
            <div className="flex justify-between mt-0.5">
              <span>Silver (1Kg):</span>
              <span className="font-mono font-bold text-slate-950">₹96,200</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Oxford Double Rule Dateline */}
      <div
        className="text-[9.5px] uppercase tracking-wider pt-0.5 pb-1 px-3 flex justify-between text-slate-700 font-semibold bg-slate-50/50 font-sans shrink-0"
        style={{
          borderTop: `2px solid ${borderColor}`,
        }}
      >
        <span>{publicationDate}</span>
        <span className="font-bold text-slate-900">
          {displayEdition} • {formatLabel} • {effectivePageCount} PAGES
        </span>
        <span className="font-mono text-slate-600">
          {brand.imprint?.rniNumber || 'RNI REGISTERED'}
        </span>
      </div>
    </div>
  );
};
