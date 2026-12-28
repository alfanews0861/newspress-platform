/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Newspaper Brand & Paper Settings Management Service
 * Provides persistent storage (localStorage + memory) for user-created newspaper brands,
 * mastheads, physical paper specifications, issue numbering, and PRB Act statutory imprints.
 */

import { NewspaperBrand, StatutoryImprintDetails } from '../types/edition';
import { collection, deleteDoc, doc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';
import { auth, db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';

const BRANDS_STORAGE_KEY = 'youpress_newspaper_brands_v4';
const ACTIVE_BRAND_KEY = 'youpress_active_brand_id_v4';
const EVENT_NAME = 'newspress:brands-updated';

function sanitizePubIdPart(val: string, maxLen = 48): string {
  return String(val || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, maxLen) || 'default';
}

function stripOversizedDataUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:')) {
    return trimmed.length <= 60000 ? trimmed : undefined;
  }
  return trimmed.slice(0, 1024);
}

class BrandManagementService {
  private inMemoryBrands: NewspaperBrand[] = [];
  private initialized = false;

  constructor() {
    this.init();
  }

  private init() {
    this.initialized = true;
    if (typeof window === 'undefined') {
      this.inMemoryBrands = [];
      return;
    }

    try {
      const stored = localStorage.getItem(BRANDS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const seen = new Set<string>();
          this.inMemoryBrands = parsed.map((item, idx) => {
            let id = item.brandId || `brand-${idx}`;
            if (seen.has(id)) {
              id = `${id}-${idx}-${Math.random().toString(36).substring(2, 6)}`;
            }
            seen.add(id);
            return { ...item, brandId: id };
          });
          return;
        }
      }
    } catch (e) {
      console.warn('Failed to read brands from localStorage:', e);
    }

    this.inMemoryBrands = [];
  }

  private persist() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(BRANDS_STORAGE_KEY, JSON.stringify(this.inMemoryBrands));
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { brands: this.inMemoryBrands } }));
    } catch (e) {
      console.error('Failed to persist brands to localStorage', e);
    }
  }

  public getBrands(): NewspaperBrand[] {
    if (!this.initialized) {
      this.init();
    }
    return [...this.inMemoryBrands];
  }

  public getBrandById(brandId: string): NewspaperBrand | undefined {
    return this.inMemoryBrands.find((b) => b.brandId === brandId);
  }

  public getActiveBrand(): NewspaperBrand | null {
    const brands = this.getBrands();
    if (brands.length === 0) return null;
    const activeId = typeof window !== 'undefined' ? localStorage.getItem(ACTIVE_BRAND_KEY) : null;
    if (activeId) {
      const found = brands.find((b) => b.brandId === activeId);
      if (found) return found;
    }
    return brands[0] || null;
  }

  public setActiveBrandId(brandId: string) {
    if (typeof window !== 'undefined') {
      if (brandId) {
        localStorage.setItem(ACTIVE_BRAND_KEY, brandId);
      } else {
        localStorage.removeItem(ACTIVE_BRAND_KEY);
      }
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { activeBrandId: brandId } }));
    }
  }

  public saveBrand(brand: NewspaperBrand): NewspaperBrand {
    const index = this.inMemoryBrands.findIndex((b) => b.brandId === brand.brandId);
    const updatedBrand: NewspaperBrand = {
      ...brand,
      updatedAt: new Date().toISOString(),
    };

    if (index >= 0) {
      this.inMemoryBrands[index] = updatedBrand;
    } else {
      this.inMemoryBrands.push(updatedBrand);
    }

    if (typeof window !== 'undefined' && !localStorage.getItem(ACTIVE_BRAND_KEY)) {
      localStorage.setItem(ACTIVE_BRAND_KEY, updatedBrand.brandId);
    }

    this.persist();
    void this.syncSingleBrandToCloud(updatedBrand);
    return updatedBrand;
  }

  private async syncSingleBrandToCloud(brand: NewspaperBrand, tenantIdOverride?: string): Promise<void> {
    if (!isFirebaseConfigured || !db || !auth?.currentUser?.uid) return;
    const uid = auth.currentUser.uid;
    const safeBrandId = sanitizePubIdPart(brand.brandId, 60);
    const pubDocId = `${sanitizePubIdPart(uid, 60)}_${safeBrandId}`;
    const safeLogo = stripOversizedDataUrl(brand.masthead?.logoUrl || brand.logoUrl);
    const safeBanner = stripOversizedDataUrl(brand.masthead?.bannerImageUrl);
    const safeLogoPlacement =
      (brand.masthead?.logoPlacement as string) === 'full_banner'
        ? 'full'
        : brand.masthead?.logoPlacement || 'left';
    const sanitizeEarAd = (
      ad?: NewspaperBrand['masthead']['leftEarAd']
    ) => {
      if (!ad) return undefined;
      const imageUrl = stripOversizedDataUrl(ad.imageUrl);
      return {
        ...(imageUrl ? { imageUrl } : { imageUrl: '' }),
        ...(ad.storagePath ? { storagePath: String(ad.storagePath).slice(0, 320) } : {}),
        ...(ad.title ? { title: String(ad.title).slice(0, 80) } : {}),
        ...(ad.subtitle ? { subtitle: String(ad.subtitle).slice(0, 120) } : {}),
        ...(ad.footer ? { footer: String(ad.footer).slice(0, 80) } : {}),
      };
    };
    const safeMasthead = brand.masthead
      ? {
          title: String(brand.masthead.title || brand.name || '').slice(0, 180),
          subtitle: String(brand.masthead.subtitle || '').slice(0, 240),
          fontFamily: String(brand.masthead.fontFamily || '').slice(0, 120),
          style: String(brand.masthead.style || '').slice(0, 60),
          showDate: Boolean(brand.masthead.showDate),
          showEditionNumber: Boolean(brand.masthead.showEditionNumber),
          showPrice: Boolean(brand.masthead.showPrice),
          priceText: String(brand.masthead.priceText || brand.price || '').slice(0, 40),
          borderColor: String(brand.masthead.borderColor || '#1a73e8').slice(0, 32),
          showLogo: Boolean(brand.masthead.showLogo),
          ...(typeof brand.masthead.showTitleText === 'boolean'
            ? { showTitleText: brand.masthead.showTitleText }
            : {}),
          logoPlacement: safeLogoPlacement,
          logoHeightPx: Number(brand.masthead.logoHeightPx) || 58,
          logoUrl: safeLogo || '',
          ...(brand.masthead.logoStoragePath
            ? { logoStoragePath: String(brand.masthead.logoStoragePath).slice(0, 320) }
            : {}),
          bannerImageUrl: safeBanner || '',
          ...(brand.masthead.bannerStoragePath
            ? { bannerStoragePath: String(brand.masthead.bannerStoragePath).slice(0, 320) }
            : {}),
          ...(brand.masthead.leftEarAd ? { leftEarAd: sanitizeEarAd(brand.masthead.leftEarAd) } : {}),
          ...(brand.masthead.rightEarAd ? { rightEarAd: sanitizeEarAd(brand.masthead.rightEarAd) } : {}),
        }
      : null;

    const payload = {
      pubId: pubDocId,
      uid,
      tenantId: String(tenantIdOverride || brand.tenantId || `tenant_${uid}`).slice(0, 128),
      brandId: String(brand.brandId).slice(0, 128),
      brandName: String(brand.name || 'Daily Press Dispatch').slice(0, 200),
      code: String(brand.code || 'PUB').slice(0, 24),
      language: String(brand.language || 'en').slice(0, 16),
      frequency: String(brand.frequency || 'daily').slice(0, 24),
      paperSize: String(brand.paperSize || 'broadsheet').slice(0, 24),
      pageCount: Math.max(2, Math.min(32, Number(brand.pageCount) || 4)),
      defaultColumnCount: Math.max(4, Math.min(12, Number(brand.defaultColumnCount) || 8)),
      editionsList: Array.isArray(brand.editionsList)
        ? brand.editionsList.map((e) => String(e || '').slice(0, 80)).filter(Boolean).slice(0, 16)
        : ['Main Edition'],
      colors: brand.colors || null,
      masthead: safeMasthead,
      publisherName: String(brand.imprint?.publisherName || '').slice(0, 160),
      rniNumber: String(brand.imprint?.rniNumber || '').slice(0, 80),
      autoGenerateEnabled: true,
      updatedAt: new Date().toISOString(),
    };

    try {
      await setDoc(doc(db, 'userPublications', pubDocId), payload, { merge: true });
    } catch (err) {
      console.warn('[brandManagementService] Publication cloud sync skipped:', err);
    }
  }

  public async syncAllBrandsToCloud(tenantIdOverride?: string): Promise<void> {
    if (!isFirebaseConfigured || !db || !auth?.currentUser?.uid) return;
    const brands = this.getBrands();
    if (brands.length === 0) return;
    await Promise.allSettled(
      brands.slice(0, 10).map((b) => this.syncSingleBrandToCloud(b, tenantIdOverride))
    );
  }

  /**
   * Pulls userPublications updated remotely (e.g. by platform admin or office support staff)
   * and merges newer configurations into local storage without overwriting newer local edits.
   */
  public async syncBrandsFromCloud(overrideUid?: string): Promise<NewspaperBrand[]> {
    const uid = (overrideUid || auth?.currentUser?.uid || '').trim();
    if (!isFirebaseConfigured || !db || !uid) return this.getBrands();

    try {
      const q = query(
        collection(db, 'userPublications'),
        where('uid', '==', uid),
        limit(20)
      );
      const snap = await getDocs(q);
      if (snap.empty) return this.getBrands();

      let changed = false;
      const nextBrands = [...this.inMemoryBrands];

      snap.docs.forEach((docSnap) => {
        const remote = docSnap.data() as Record<string, any>;
        const remoteBrandId = String(remote.brandId || '').trim();
        if (!remoteBrandId) return;

        const remoteUpdatedAt = String(remote.updatedAt || '');
        const existingIdx = nextBrands.findIndex((b) => b.brandId === remoteBrandId);

        if (existingIdx >= 0) {
          const existing = nextBrands[existingIdx];
          const localUpdatedAt = String(existing.updatedAt || '');
          const isRemoteNewer =
            remoteUpdatedAt && (!localUpdatedAt || remoteUpdatedAt.localeCompare(localUpdatedAt) > 0);
          if (!isRemoteNewer) return;

          const remoteMasthead = remote.masthead || {};
          const hasRemoteLogo = Object.prototype.hasOwnProperty.call(remoteMasthead, 'logoUrl');
          const hasRemoteBanner = Object.prototype.hasOwnProperty.call(remoteMasthead, 'bannerImageUrl');
          const normalizedPlacement =
            remoteMasthead.logoPlacement === 'full_banner'
              ? 'full'
              : remoteMasthead.logoPlacement || existing.masthead?.logoPlacement || 'left';
          nextBrands[existingIdx] = {
            ...existing,
            tenantId: String(remote.tenantId || existing.tenantId || `tenant_${uid}`),
            name: String(remote.brandName || existing.name),
            code: String(remote.code || existing.code),
            language: (remote.language || existing.language) as NewspaperBrand['language'],
            frequency: (remote.frequency || existing.frequency) as NewspaperBrand['frequency'],
            paperSize: (remote.paperSize || existing.paperSize) as NewspaperBrand['paperSize'],
            pageCount: Number(remote.pageCount) || existing.pageCount,
            defaultColumnCount: Number(remote.defaultColumnCount) || existing.defaultColumnCount,
            editionsList: Array.isArray(remote.editionsList) && remote.editionsList.length > 0
              ? remote.editionsList.map((e: any) => String(e))
              : existing.editionsList,
            colors: remote.colors || existing.colors,
            logoUrl: hasRemoteLogo ? String(remoteMasthead.logoUrl || '') : existing.logoUrl,
            masthead: {
              ...existing.masthead,
              ...remoteMasthead,
              logoPlacement: normalizedPlacement,
              ...(hasRemoteLogo ? { logoUrl: String(remoteMasthead.logoUrl || '') } : {}),
              ...(hasRemoteBanner ? { bannerImageUrl: String(remoteMasthead.bannerImageUrl || '') } : {}),
              title: String(remoteMasthead.title || remote.brandName || existing.masthead?.title || ''),
              subtitle: String(remoteMasthead.subtitle ?? existing.masthead?.subtitle ?? ''),
            },
            imprint: {
              ...(existing.imprint || {}),
              editorName: existing.imprint?.editorName || '',
              ownerName: existing.imprint?.ownerName || '',
              printingPressName: existing.imprint?.printingPressName || '',
              printingPressAddress: existing.imprint?.printingPressAddress || '',
              publishedAtAddress: existing.imprint?.publishedAtAddress || '',
              placeOfPublication: existing.imprint?.placeOfPublication || '',
              publisherName:
                remote.publisherName !== undefined
                  ? String(remote.publisherName)
                  : existing.imprint?.publisherName || '',
              rniNumber:
                remote.rniNumber !== undefined
                  ? String(remote.rniNumber)
                  : existing.imprint?.rniNumber || '',
            },
            updatedAt: remoteUpdatedAt || new Date().toISOString(),
          };
          changed = true;
        } else {
          const remoteMasthead = remote.masthead || {};
          const brandName = String(remote.brandName || 'Untitled Publication');
          const brandCode = String(remote.code || 'PUB');
          const created: NewspaperBrand = {
            brandId: remoteBrandId,
            tenantId: String(remote.tenantId || `tenant_${uid}`),
            name: brandName,
            code: brandCode,
            tagline: String(remoteMasthead.subtitle || ''),
            logoUrl: remoteMasthead.logoUrl || '',
            frequency: (remote.frequency || 'daily') as NewspaperBrand['frequency'],
            volumeNumber: 1,
            issueNumber: 1,
            autoIncrementIssue: true,
            paperSize: (remote.paperSize || 'broadsheet') as NewspaperBrand['paperSize'],
            defaultColumnCount: Number(remote.defaultColumnCount) || 8,
            pageCount: Number(remote.pageCount) || 8,
            price: String(remoteMasthead.priceText || '₹5.00'),
            editionsList: Array.isArray(remote.editionsList) && remote.editionsList.length > 0
              ? remote.editionsList.map((e: any) => String(e))
              : ['Main Edition'],
            imprint: {
              rniNumber: String(remote.rniNumber || ''),
              titleCode: '',
              editorName: '',
              publisherName: String(remote.publisherName || ''),
              ownerName: '',
              printingPressName: '',
              printingPressAddress: '',
              publishedAtAddress: '',
              placeOfPublication: '',
              contactPhone: '',
              contactEmail: '',
              legalJurisdiction: '',
              declarationText: '',
            },
            masthead: {
              title: String(remoteMasthead.title || brandName),
              subtitle: String(remoteMasthead.subtitle || ''),
              fontFamily: String(remoteMasthead.fontFamily || 'Cinzel, serif'),
              fontSizePt: 52,
              style: String(remoteMasthead.style || 'classic_blackletter') as NewspaperBrand['masthead']['style'],
              showDate: remoteMasthead.showDate !== false,
              showEditionNumber: remoteMasthead.showEditionNumber !== false,
              showPrice: remoteMasthead.showPrice !== false,
              priceText: String(remoteMasthead.priceText || '₹5.00'),
              borderColor: String(remoteMasthead.borderColor || '#1a73e8'),
              showLogo: remoteMasthead.showLogo !== false,
              logoPlacement:
                remoteMasthead.logoPlacement === 'full_banner'
                  ? 'full'
                  : remoteMasthead.logoPlacement || 'left',
              logoHeightPx: Number(remoteMasthead.logoHeightPx) || 58,
              ...(typeof remoteMasthead.showTitleText === 'boolean'
                ? { showTitleText: remoteMasthead.showTitleText }
                : {}),
              ...(remoteMasthead.logoUrl ? { logoUrl: String(remoteMasthead.logoUrl) } : {}),
              ...(remoteMasthead.logoStoragePath
                ? { logoStoragePath: String(remoteMasthead.logoStoragePath) }
                : {}),
              ...(remoteMasthead.bannerImageUrl
                ? { bannerImageUrl: String(remoteMasthead.bannerImageUrl) }
                : {}),
              ...(remoteMasthead.bannerStoragePath
                ? { bannerStoragePath: String(remoteMasthead.bannerStoragePath) }
                : {}),
              ...(remoteMasthead.leftEarAd ? { leftEarAd: remoteMasthead.leftEarAd } : {}),
              ...(remoteMasthead.rightEarAd ? { rightEarAd: remoteMasthead.rightEarAd } : {}),
            },
            language: (remote.language || 'en') as NewspaperBrand['language'],
            defaultFonts: {
              headlineFont: 'Newsreader, serif',
              bodyFont: 'Inter, sans-serif',
              accentFont: 'Cinzel, serif',
              mastheadFont: 'Cinzel, serif',
            },
            colors: remote.colors || {
              primary: '#1a73e8',
              secondary: '#174ea6',
              defaultText: '#0f172a',
              pageBackground: '#ffffff',
              accent: '#d93025',
            },
            defaultMargins: { top: 20, bottom: 20, left: 20, right: 20 },
            defaultGutters: 4,
            defaultTypographyScale: {
              leadHeadline: 32,
              secondaryLeadHeadline: 24,
              featureHeadline: 20,
              standardHeadline: 18,
              briefHeadline: 14,
              subheadline: 12,
              body: 10.5,
              briefBody: 9,
              caption: 8,
              byline: 9,
            },
            headerFooterRules: {
              showHeader: true,
              showFooter: true,
              headerRuleStyle: 'solid',
              footerRuleStyle: 'thin',
              pageNumberFormat: 'PAGE {n} OF {total}',
            },
            sectionStyles: {},
            createdAt: remoteUpdatedAt || new Date().toISOString(),
            updatedAt: remoteUpdatedAt || new Date().toISOString(),
          };
          nextBrands.push(created);
          changed = true;
        }
      });

      if (changed) {
        this.inMemoryBrands = nextBrands;
        if (typeof window !== 'undefined' && !localStorage.getItem(ACTIVE_BRAND_KEY) && nextBrands[0]) {
          localStorage.setItem(ACTIVE_BRAND_KEY, nextBrands[0].brandId);
        }
        this.persist();
      }
    } catch (err) {
      console.warn('[brandManagementService] Cloud brand pull skipped:', err);
    }

    return this.getBrands();
  }

  public createBrand(data: Partial<NewspaperBrand>): NewspaperBrand {
    const brandId = `brand-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    const isTelugu = data.language === 'te';
    const freq = data.frequency || 'daily';

    let defaultPaperSize: 'broadsheet' | 'tabloid' | 'berliner' | 'a3' | 'a4' = 'broadsheet';
    let defaultCols = 8;
    let defaultPages = 8;

    if (freq === 'weekly') {
      defaultPaperSize = 'tabloid';
      defaultCols = 5;
      defaultPages = 12;
    } else if (freq === 'biweekly') {
      defaultPaperSize = 'tabloid';
      defaultCols = 5;
      defaultPages = 16;
    } else if (freq === 'monthly') {
      defaultPaperSize = 'a4';
      defaultCols = 4;
      defaultPages = 24;
    }

    const cleanName = (data.name || '').trim() || 'Untitled Publication';
    const cleanCode =
      (data.code || '').trim() ||
      cleanName
        .split(/\s+/)
        .map((w) => w[0] || '')
        .join('')
        .toUpperCase()
        .slice(0, 3) ||
      'PUB';

    const newBrand: NewspaperBrand = {
      brandId,
      tenantId: data.tenantId || 'tenant-primary',
      name: cleanName,
      code: cleanCode,
      tagline: data.tagline || '',
      logoUrl:
        data.logoUrl ||
        `data:image/svg+xml;utf8,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="18" fill="#1a73e8"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="serif" font-size="42" font-weight="700">${cleanCode.slice(0, 3)}</text></svg>`
        )}`,
      frequency: freq,
      volumeNumber: data.volumeNumber || 1,
      issueNumber: data.issueNumber || 1,
      autoIncrementIssue: data.autoIncrementIssue !== undefined ? data.autoIncrementIssue : true,
      paperSize: data.paperSize || defaultPaperSize,
      defaultColumnCount: data.defaultColumnCount || defaultCols,
      pageCount: data.pageCount || defaultPages,
      price: data.price || '₹5.00',
      editionsList:
        data.editionsList && data.editionsList.length > 0 ? data.editionsList : ['Main Edition'],
      imprint: data.imprint || {
        rniNumber: '',
        titleCode: '',
        editorName: '',
        publisherName: '',
        ownerName: '',
        printingPressName: '',
        printingPressAddress: '',
        publishedAtAddress: '',
        placeOfPublication: '',
        contactPhone: '',
        contactEmail: '',
        legalJurisdiction: '',
        declarationText: '',
      },
      masthead: data.masthead || {
        title: cleanName,
        subtitle: data.tagline || '',
        fontFamily: isTelugu ? "'Ramabhadra', 'Noto Serif Telugu', serif" : 'Cinzel, serif',
        fontSizePt: 52,
        style: isTelugu ? 'bilingual_banner' : 'classic_blackletter',
        showDate: true,
        showEditionNumber: true,
        showPrice: true,
        priceText: data.price ? String(data.price) : '₹5.00',
        borderColor: '#1a73e8',
        showLogo: true,
        logoPlacement: 'left',
        logoHeightPx: 58,
      },
      language: data.language || 'en',
      defaultFonts: data.defaultFonts || {
        headlineFont: isTelugu ? "'Ramabhadra', 'Mallanna', serif" : 'Newsreader, serif',
        bodyFont: isTelugu ? "'Mallanna', sans-serif" : 'Inter, sans-serif',
        accentFont: isTelugu ? "'Mallanna', sans-serif" : 'Cinzel, serif',
        mastheadFont: isTelugu ? "'Ramabhadra', 'Noto Serif Telugu', serif" : 'Cinzel, serif',
      },
      colors: data.colors || {
        primary: '#1a73e8',
        secondary: '#174ea6',
        defaultText: '#0f172a',
        pageBackground: '#ffffff',
        accent: '#d93025',
      },
      defaultMargins: data.defaultMargins || {
        top: 20,
        bottom: 20,
        left: 20,
        right: 20,
      },
      defaultGutters: data.defaultGutters !== undefined ? data.defaultGutters : 4,
      defaultTypographyScale: data.defaultTypographyScale || {
        leadHeadline: 32,
        secondaryLeadHeadline: 24,
        featureHeadline: 20,
        standardHeadline: 18,
        briefHeadline: 14,
        subheadline: 12,
        body: 10.5,
        briefBody: 9,
        caption: 8,
        byline: 9,
      },
      headerFooterRules: data.headerFooterRules || {
        showHeader: true,
        showFooter: true,
        headerRuleStyle: 'solid',
        footerRuleStyle: 'thin',
        pageNumberFormat: 'PAGE {n} OF {total}',
      },
      sectionStyles: data.sectionStyles || {},
      createdAt: now,
      updatedAt: now,
    };

    const saved = this.saveBrand(newBrand);
    this.setActiveBrandId(saved.brandId);
    return saved;
  }

  public deleteBrand(brandId: string): boolean {
    const index = this.inMemoryBrands.findIndex((b) => b.brandId === brandId);
    if (index >= 0) {
      this.inMemoryBrands.splice(index, 1);
      if (typeof window !== 'undefined') {
        const activeId = localStorage.getItem(ACTIVE_BRAND_KEY);
        if (activeId === brandId) {
          if (this.inMemoryBrands.length > 0) {
            localStorage.setItem(ACTIVE_BRAND_KEY, this.inMemoryBrands[0].brandId);
          } else {
            localStorage.removeItem(ACTIVE_BRAND_KEY);
          }
        }
      }
      this.persist();
      if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
        const pubDocId = `${sanitizePubIdPart(auth.currentUser.uid, 60)}_${sanitizePubIdPart(brandId, 60)}`;
        void deleteDoc(doc(db, 'userPublications', pubDocId)).catch(() => {});
      }
      return true;
    }
    return false;
  }

  public resetToDefaults(): NewspaperBrand[] {
    this.inMemoryBrands = [];
    if (typeof window !== 'undefined') {
      localStorage.removeItem(ACTIVE_BRAND_KEY);
    }
    this.persist();
    return [];
  }

  public generateImprintDeclaration(imprint: Partial<StatutoryImprintDetails>, language = 'en'): string {
    const pub = imprint.publisherName || 'Publisher';
    const owner = imprint.ownerName || 'Owner';
    const press = imprint.printingPressName || 'Printing Press';
    const pressAddr = imprint.printingPressAddress || 'Press Address';
    const pubAddr = imprint.publishedAtAddress || 'Publication Office';
    const place = imprint.placeOfPublication || 'India';
    const ed = imprint.editorName || 'Editor';

    if (language === 'te' || language === 'mixed') {
      return `ప్రచురణకర్త & ముద్రణకర్త: ${pub} చే ${owner} తరపున ముద్రించబడి ప్రచురించబడింది. ముద్రణాలయం: ${press}, ${pressAddr}. ప్రచురణ స్థలం: ${pubAddr}, ${place}. సంపాదకుడు: ${ed}* (*పి.ఆర్.బి. చట్టం ప్రకారం వార్తల ఎంపికకు బాధ్యులు).`;
    }

    return `Printed and Published by ${pub} on behalf of ${owner}. Printed at ${press}, ${pressAddr} and Published from ${pubAddr}, ${place}. Editor: ${ed}* (*Responsible for selection of news under the PRB Act).`;
  }
}

export const brandManagementService = new BrandManagementService();
