/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Unified SEO Catalog, Schema.org JSON-LD Builder, Sitemap & Robots Generator
 * Single source of truth consumed by Express SSR injection, Vite static pre-rendering,
 * and client-side SPA navigation synchronization.
 */

export const SEO_CANONICAL_ORIGIN = 'https://youpress.in';
export const SEO_SITE_NAME = 'YouPress';
export const SEO_LEGAL_ENTITY = 'Alfa New Gen Platforms';
export const SEO_DEFAULT_OG_IMAGE = `${SEO_CANONICAL_ORIGIN}/assets/aistudio/Colorful_Youpress_Gradient_Logo_46bc1a76.png`;
export const SEO_SUPPORT_EMAIL = 'alfanewsservice@gmail.com';
export const SEO_OPERATIONS_EMAIL = 'alfanews0861@gmail.com';

export interface FaqItem {
  question: string;
  answer: string;
}

export const LANDING_FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What is YouPress and who is it built for?',
    answer:
      'YouPress (youpress.in) is a pan-India newspaper production, editorial newsroom, verified reporter marketplace, and digital broadcast publishing platform operated by Alfa New Gen Platforms for daily newspapers, regional bureaus, editors, and field journalists.',
  },
  {
    question: 'Which Indian languages and scripts does YouPress support?',
    answer:
      'YouPress supports newspaper layout, editorial copy review, and broadcast bulletin workflows across 11 Indian languages and scripts—English, Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, and Odia—while keeping the newsroom interface strictly in clear English.',
  },
  {
    question: 'How does 8-column print edition PDF compilation work?',
    answer:
      'Editors approve dispatches in the Editorial Queue, map lead and anchor stories in the Front Page A1 Planner, run automated preflight checks, and compile press-ready broadsheet or tabloid PDF editions on the server with crisp typography and high-resolution image handling.',
  },
  {
    question: 'How does the Verified Reporter Marketplace settle journalist payouts?',
    answer:
      'Accredited correspondents submit original field reports and photography to the open wire. Newsrooms can license dispatches instantly, and reporters receive automated UPI settlements with Section 194J tax ledger records.',
  },
  {
    question: 'How does YouPress publish bulletins to YouTube channels?',
    answer:
      'Authorized publishers link their own YouTube channels via Google OAuth 2.0, review studio-mastered 1080p news bulletins with 24kHz anchor narration and custom thumbnails, and upload directly to their selected channel.',
  },
  {
    question: 'What pricing plans and trial options are available?',
    answer:
      'Publishers can start with a 14-day Free Trial (2 newspaper print editions and 2 YouTube news bulletins), use the ₹499 Pay As You Go prepaid wallet, or subscribe to Newsroom Pro (₹2,999/month) and Broadcast Pro (₹3,499/month) plans, plus modular add-on packs.',
  },
];

export interface RouteSeoDefinition {
  path: string;
  canonicalPath: string;
  title: string;
  description: string;
  keywords?: string;
  ogType?: 'website' | 'article';
  isPublicIndexable: boolean;
  robots: string;
  sitemapPriority?: string;
  sitemapChangefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  breadcrumbLabel?: string;
  schemaType?: 'home' | 'contact' | 'roadmap' | 'legal' | 'deletion' | 'webpage';
}

const PUBLIC_ROBOTS =
  'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const PRIVATE_ROBOTS = 'noindex, nofollow, noarchive';
const ALIAS_ROBOTS = 'noindex, follow';

export const ROUTE_SEO_DEFINITIONS: RouteSeoDefinition[] = [
  {
    path: '/',
    canonicalPath: '/',
    title: 'YouPress – Newspaper Production, Newsroom & Broadcast Platform',
    description:
      'Publish 8-column print newspapers, manage multi-language newsrooms, license verified reporter stories, and broadcast YouTube news bulletins across India with YouPress.',
    keywords:
      'newspaper publishing software India, newsroom CMS, broadsheet PDF layout, ePaper production, reporter wire marketplace, YouTube news broadcast studio, YouPress',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '1.0',
    sitemapChangefreq: 'daily',
    breadcrumbLabel: 'Home',
    schemaType: 'home',
  },
  {
    path: '/landing',
    canonicalPath: '/',
    title: 'YouPress – Newspaper Production, Newsroom & Broadcast Platform',
    description:
      'Publish 8-column print newspapers, manage multi-language newsrooms, license verified reporter stories, and broadcast YouTube news bulletins across India with YouPress.',
    ogType: 'website',
    isPublicIndexable: false,
    robots: ALIAS_ROBOTS,
    breadcrumbLabel: 'Home',
    schemaType: 'home',
  },
  {
    path: '/contact',
    canonicalPath: '/contact',
    title: 'Contact YouPress Operations, Sales & Support Desk',
    description:
      'Reach YouPress editorial support, enterprise publisher onboarding, print press SFTP setup, billing, syndication, or grievance teams across India.',
    keywords:
      'contact YouPress, newspaper software support, publisher onboarding India, print production desk, Alfa New Gen Platforms',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.8',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Contact Us',
    schemaType: 'contact',
  },
  {
    path: '/contact-us',
    canonicalPath: '/contact',
    title: 'Contact YouPress Operations, Sales & Support Desk',
    description:
      'Reach YouPress editorial support, enterprise publisher onboarding, print press SFTP setup, billing, syndication, or grievance teams across India.',
    ogType: 'website',
    isPublicIndexable: false,
    robots: ALIAS_ROBOTS,
    breadcrumbLabel: 'Contact Us',
    schemaType: 'contact',
  },
  {
    path: '/roadmap',
    canonicalPath: '/roadmap',
    title: 'Product Suggestions & Public Roadmap | YouPress',
    description:
      'Submit feature requests, vote on upcoming newsroom and print production capabilities, and track official platform updates on the YouPress Roadmap.',
    keywords:
      'YouPress roadmap, newsroom feature requests, newspaper publishing updates',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.7',
    sitemapChangefreq: 'weekly',
    breadcrumbLabel: 'Roadmap',
    schemaType: 'roadmap',
  },
  {
    path: '/legal',
    canonicalPath: '/legal',
    title: 'Legal Center & Statutory Compliance | YouPress',
    description:
      'Review YouPress statutory policies, DPDP Act 2023 compliance, IT Act Section 79 safe harbor terms, Google API Limited Use disclosures, and grievance procedures.',
    keywords:
      'YouPress legal center, DPDP Act 2023 privacy, IT Rules 2021 grievance officer, Alfa New Gen Platforms',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.8',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Legal Center',
    schemaType: 'legal',
  },
  {
    path: '/privacy',
    canonicalPath: '/privacy',
    title: 'Privacy Policy & Data Protection Notice | YouPress',
    description:
      'YouPress Privacy Policy detailing data collection, India cloud hosting, DPDP Act 2023 compliance, Google API Limited Use policy, YouTube scopes, and deletion rights.',
    keywords:
      'YouPress privacy policy, Google API Services User Data Policy, DPDP Act 2023, YouTube OAuth privacy',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.8',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Privacy Policy',
    schemaType: 'legal',
  },
  {
    path: '/terms',
    canonicalPath: '/terms',
    title: 'Terms of Service & Publisher Agreement | YouPress',
    description:
      'Terms of Service governing newspaper production, editorial workflows, reporter marketplace syndication, subscription billing, and YouTube broadcast publishing on YouPress.',
    keywords: 'YouPress terms of service, newspaper publishing agreement, YouTube API terms',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.8',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Terms of Service',
    schemaType: 'legal',
  },
  {
    path: '/editorial-policy',
    canonicalPath: '/editorial-policy',
    title: 'Editorial Policy & Press Council Ethics | YouPress',
    description:
      'Editorial standards, fact-checking workflows, originality audits, and Press Council of India compliance guidelines for YouPress newsrooms and journalists.',
    keywords: 'editorial policy, Press Council of India norms, journalism ethics, fact checking workflow',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.7',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Editorial Policy',
    schemaType: 'legal',
  },
  {
    path: '/grievance',
    canonicalPath: '/grievance',
    title: 'Grievance Redressal Mechanism (IT Rules 2021) | YouPress',
    description:
      'Contact YouPress Resident Grievance Officer and review statutory complaint resolution timelines under Rule 11 of the Information Technology Rules 2021.',
    keywords: 'grievance redressal officer, IT Rules 2021 India, YouPress compliance',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.7',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Grievance Redressal',
    schemaType: 'legal',
  },
  {
    path: '/cookies',
    canonicalPath: '/cookies',
    title: 'Cookie & Multi-Tenant Security Policy | YouPress',
    description:
      'Understand essential session cookies, local storage preferences, and multi-tenant security token safeguards on YouPress (youpress.in).',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.6',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Cookie Policy',
    schemaType: 'legal',
  },
  {
    path: '/marketplace-terms',
    canonicalPath: '/marketplace-terms',
    title: 'Reporter Wire & Marketplace Licensing Terms | YouPress',
    description:
      'Syndication licensing rules, exclusivity windows, instant UPI settlements, and Section 194J tax compliance terms for the YouPress Reporter Marketplace.',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.7',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Marketplace Terms',
    schemaType: 'legal',
  },
  {
    path: '/google-youtube-policy',
    canonicalPath: '/google-youtube-policy',
    title: 'Google API & YouTube Broadcast Policy | YouPress',
    description:
      'Full disclosures for Google API Services User Data Policy Limited Use compliance, YouTube OAuth scopes, and channel permission revocation on YouPress.',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.7',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Google & YouTube Policy',
    schemaType: 'legal',
  },
  {
    path: '/play-store-policy',
    canonicalPath: '/play-store-policy',
    title: 'Google Play Store User Data & Deletion Policy | YouPress',
    description:
      'Google Play Developer User Data compliance, data retention limits, and permanent account erasure guarantees for YouPress users.',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.7',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Play Store Policy',
    schemaType: 'legal',
  },
  {
    path: '/liability-refund',
    canonicalPath: '/liability-refund',
    title: 'Liability, Indemnity & Subscription Refund Policy | YouPress',
    description:
      'Intermediary safe harbor disclosures, publisher editorial responsibility, and Razorpay subscription refund terms on YouPress.',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.7',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Liability & Refund Policy',
    schemaType: 'legal',
  },
  {
    path: '/user/account-deletion',
    canonicalPath: '/user/account-deletion',
    title: 'Permanent Account & Data Deletion Portal | YouPress',
    description:
      'Submit a permanent account and personal data erasure request or revoke YouTube OAuth access under DPDP Act 2023 and Google Play Store policies.',
    keywords: 'YouPress account deletion, delete personal data, revoke YouTube OAuth access',
    ogType: 'website',
    isPublicIndexable: true,
    robots: PUBLIC_ROBOTS,
    sitemapPriority: '0.6',
    sitemapChangefreq: 'monthly',
    breadcrumbLabel: 'Account Deletion',
    schemaType: 'deletion',
  },
  {
    path: '/account-deletion',
    canonicalPath: '/user/account-deletion',
    title: 'Permanent Account & Data Deletion Portal | YouPress',
    description:
      'Submit a permanent account and personal data erasure request or revoke YouTube OAuth access under DPDP Act 2023 and Google Play Store policies.',
    ogType: 'website',
    isPublicIndexable: false,
    robots: ALIAS_ROBOTS,
    breadcrumbLabel: 'Account Deletion',
    schemaType: 'deletion',
  },
];

// Private authenticated workspace routes (blocked in robots.txt and marked noindex, nofollow)
export const PRIVATE_ROUTE_PREFIXES = [
  '/api',
  '/login',
  '/invite',
  '/dashboard',
  '/overview',
  '/settings',
  '/mobile',
  '/help',
  '/support',
  '/notifications',
  '/messages',
  '/profile',
  '/affiliate',
  '/partner',
  '/analytics',
  '/newsroom',
  '/newspaper',
  '/marketplace',
  '/production',
  '/finance',
  '/admin',
  '/developer',
  '/operations',
] as const;

export const PRIVATE_USER_SUBROUTES = [
  '/user',
  '/user/portal',
  '/user/account',
  '/user/plan',
  '/user/credits',
  '/user/wallet',
  '/user/paper',
  '/user/epaper',
  '/user/reporter',
  '/user/youtube',
  '/user/legal',
] as const;

const PRIVATE_ROUTE_LABELS: Record<string, { title: string; description: string }> = {
  '/login': {
    title: 'Sign In to Newsroom Console | YouPress',
    description:
      'Authenticated gateway for YouPress newspaper publishers, managing editors, page designers, and field reporters.',
  },
  '/dashboard': {
    title: 'Newsroom Overview & Executive Pulse | YouPress',
    description:
      'Authenticated newsroom operations workspace for dispatches, edition deadlines, and wire syndication.',
  },
  '/newsroom/youtube-studio': {
    title: 'Digital Broadcast Studio | YouPress',
    description: 'Authenticated television and YouTube news bulletin production workspace.',
  },
  '/marketplace': {
    title: 'Open News Marketplace Console | YouPress',
    description: 'Authenticated news syndication wire for accredited reporters and publishers.',
  },
  '/finance/billing': {
    title: 'Subscription & Billing Console | YouPress',
    description: 'Manage YouPress publishing subscriptions, prepaid wallet balance, and GST invoices.',
  },
};

export function normalizeRoutePath(rawPath: string): string {
  const withoutHash = rawPath.split('#')[0] || '/';
  const withoutQuery = withoutHash.split('?')[0] || '/';
  const trimmed = withoutQuery.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function isPrivateWorkspacePath(rawPath: string): boolean {
  const path = normalizeRoutePath(rawPath);
  if (path === '/user/account-deletion' || path === '/account-deletion') {
    return false;
  }
  if ((PRIVATE_USER_SUBROUTES as readonly string[]).includes(path)) {
    return true;
  }
  return PRIVATE_ROUTE_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  );
}

export function resolveRouteSeo(rawPath: string): RouteSeoDefinition {
  const path = normalizeRoutePath(rawPath);

  if (path.startsWith('/r/')) {
    return {
      path,
      canonicalPath: '/',
      title: 'Partner Referral | YouPress – Newspaper & Broadcast Platform',
      description:
        'Start publishing 8-column print newspapers and digital news bulletins with YouPress.',
      ogType: 'website',
      isPublicIndexable: false,
      robots: ALIAS_ROBOTS,
      breadcrumbLabel: 'Referral',
      schemaType: 'home',
    };
  }

  const exactPublic = ROUTE_SEO_DEFINITIONS.find((entry) => entry.path === path);
  if (exactPublic) {
    return exactPublic;
  }

  const isPrivate = isPrivateWorkspacePath(path);
  const customPrivate = PRIVATE_ROUTE_LABELS[path];
  if (customPrivate) {
    return {
      path,
      canonicalPath: path,
      title: customPrivate.title,
      description: customPrivate.description,
      ogType: 'website',
      isPublicIndexable: false,
      robots: PRIVATE_ROBOTS,
      schemaType: 'webpage',
    };
  }

  const formattedSlug = path
    .replace(/^\//, '')
    .split('/')
    .filter(Boolean)
    .map((segment) =>
      segment
        .split('-')
        .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : ''))
        .join(' ')
    )
    .join(' · ');

  return {
    path,
    canonicalPath: path,
    title: formattedSlug ? `${formattedSlug} | YouPress` : 'YouPress Platform',
    description:
      'YouPress (youpress.in) — Newspaper production, editorial newsroom, reporter marketplace, and broadcast publishing platform.',
    ogType: 'website',
    isPublicIndexable: false,
    robots: isPrivate ? PRIVATE_ROBOTS : ALIAS_ROBOTS,
    schemaType: 'webpage',
  };
}

export function buildCanonicalUrl(canonicalPath: string): string {
  const clean = canonicalPath === '/' ? '/' : normalizeRoutePath(canonicalPath);
  return `${SEO_CANONICAL_ORIGIN}${clean}`;
}

export function buildStructuredDataPayloads(seo: RouteSeoDefinition): Array<Record<string, any>> {
  const canonicalUrl = buildCanonicalUrl(seo.canonicalPath);

  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SEO_CANONICAL_ORIGIN}/#organization`,
    name: SEO_SITE_NAME,
    legalName: SEO_LEGAL_ENTITY,
    url: `${SEO_CANONICAL_ORIGIN}/`,
    logo: {
      '@type': 'ImageObject',
      url: SEO_DEFAULT_OG_IMAGE,
    },
    email: SEO_SUPPORT_EMAIL,
    address: {
      '@type': 'PostalAddress',
      streetAddress: '4th Floor, Press Towers, HITEC City',
      addressLocality: 'Hyderabad',
      addressRegion: 'Telangana',
      postalCode: '500081',
      addressCountry: 'IN',
    },
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: SEO_OPERATIONS_EMAIL,
        areaServed: 'IN',
        availableLanguage: ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam'],
      },
      {
        '@type': 'ContactPoint',
        contactType: 'legal & grievance',
        email: SEO_SUPPORT_EMAIL,
        areaServed: 'IN',
      },
    ],
  };

  if (seo.schemaType === 'home') {
    const websiteSchema = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': `${SEO_CANONICAL_ORIGIN}/#website`,
      name: SEO_SITE_NAME,
      url: `${SEO_CANONICAL_ORIGIN}/`,
      publisher: { '@id': `${SEO_CANONICAL_ORIGIN}/#organization` },
      inLanguage: 'en-IN',
    };

    const softwareAppSchema = {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${SEO_CANONICAL_ORIGIN}/#software`,
      name: 'YouPress Platform',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, Android',
      url: `${SEO_CANONICAL_ORIGIN}/`,
      image: SEO_DEFAULT_OG_IMAGE,
      description: seo.description,
      publisher: { '@id': `${SEO_CANONICAL_ORIGIN}/#organization` },
      areaServed: {
        '@type': 'Country',
        name: 'India',
      },
      offers: [
        {
          '@type': 'Offer',
          name: '14-Day Free Trial',
          price: '0',
          priceCurrency: 'INR',
          url: `${SEO_CANONICAL_ORIGIN}/#pricing`,
        },
        {
          '@type': 'Offer',
          name: 'Pay As You Go Wallet',
          price: '499',
          priceCurrency: 'INR',
          url: `${SEO_CANONICAL_ORIGIN}/#pricing`,
        },
        {
          '@type': 'Offer',
          name: 'Newsroom Pro (Monthly)',
          price: '2999',
          priceCurrency: 'INR',
          url: `${SEO_CANONICAL_ORIGIN}/#pricing`,
        },
        {
          '@type': 'Offer',
          name: 'Broadcast Pro (Monthly)',
          price: '3499',
          priceCurrency: 'INR',
          url: `${SEO_CANONICAL_ORIGIN}/#pricing`,
        },
      ],
    };

    const faqSchema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: LANDING_FAQ_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    };

    return [organizationSchema, websiteSchema, softwareAppSchema, faqSchema];
  }

  if (!seo.isPublicIndexable && seo.robots.startsWith('noindex')) {
    return [];
  }

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: `${SEO_CANONICAL_ORIGIN}/`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: seo.breadcrumbLabel || seo.title.split('|')[0].trim(),
        item: canonicalUrl,
      },
    ],
  };

  const pageSchema = {
    '@context': 'https://schema.org',
    '@type': seo.schemaType === 'contact' ? 'ContactPage' : 'WebPage',
    name: seo.title,
    description: seo.description,
    url: canonicalUrl,
    isPartOf: { '@id': `${SEO_CANONICAL_ORIGIN}/#website` },
    publisher: { '@id': `${SEO_CANONICAL_ORIGIN}/#organization` },
    inLanguage: 'en-IN',
  };

  return [organizationSchema, pageSchema, breadcrumbSchema];
}

export function buildSitemapXml(lastmodDate: string = new Date().toISOString().slice(0, 10)): string {
  const indexableRoutes = ROUTE_SEO_DEFINITIONS.filter((r) => r.isPublicIndexable);
  const urlNodes = indexableRoutes
    .map((route) => {
      const loc = buildCanonicalUrl(route.canonicalPath);
      const changefreq = route.sitemapChangefreq || 'monthly';
      const priority = route.sitemapPriority || '0.7';
      return [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        `    <lastmod>${lastmodDate}</lastmod>`,
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority}</priority>`,
        '  </url>',
      ].join('\n');
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;
}

export function buildRobotsTxt(): string {
  const disallowRules = [
    ...PRIVATE_ROUTE_PREFIXES,
    '/user/portal',
    '/user/account',
    '/user/plan',
    '/user/credits',
    '/user/wallet',
    '/user/paper',
    '/user/epaper',
    '/user/reporter',
    '/user/youtube',
    '/user/legal',
  ];

  const allowRules = [
    '/',
    '/contact',
    '/roadmap',
    '/legal',
    '/privacy',
    '/terms',
    '/editorial-policy',
    '/grievance',
    '/cookies',
    '/marketplace-terms',
    '/google-youtube-policy',
    '/play-store-policy',
    '/liability-refund',
    '/user/account-deletion',
  ];

  return [
    'User-agent: *',
    ...allowRules.map((p) => `Allow: ${p}`),
    ...disallowRules.map((p) => `Disallow: ${p}`),
    '',
    `Sitemap: ${SEO_CANONICAL_ORIGIN}/sitemap.xml`,
    '',
  ].join('\n');
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface ServerSeoInjectionOptions {
  routePath: string;
  googleSiteVerification?: string;
  bingSiteVerification?: string;
  rootInnerHtml?: string;
}

export function injectSeoIntoHtml(
  baseHtml: string,
  options: ServerSeoInjectionOptions
): string {
  const seo = resolveRouteSeo(options.routePath);
  const canonicalUrl = buildCanonicalUrl(seo.canonicalPath);
  const safeTitle = escapeHtmlText(seo.title);
  const safeAttrTitle = escapeHtmlAttr(seo.title);
  const safeDesc = escapeHtmlAttr(seo.description);
  const safeRobots = escapeHtmlAttr(seo.robots);
  const safeCanonical = escapeHtmlAttr(canonicalUrl);
  const safeOgImage = escapeHtmlAttr(SEO_DEFAULT_OG_IMAGE);
  const safeOgType = escapeHtmlAttr(seo.ogType || 'website');

  let html = baseHtml;

  // Replace or inject <title>
  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  }

  // Strip managed SEO tags so we emit one clean authoritative block without duplicates
  const managedMetaPatterns = [
    /<meta\s+name="description"[^>]*>\s*/gi,
    /<meta\s+name="keywords"[^>]*>\s*/gi,
    /<meta\s+name="robots"[^>]*>\s*/gi,
    /<meta\s+name="google-site-verification"[^>]*>\s*/gi,
    /<meta\s+name="msvalidate\.01"[^>]*>\s*/gi,
    /<meta\s+property="og:title"[^>]*>\s*/gi,
    /<meta\s+property="og:description"[^>]*>\s*/gi,
    /<meta\s+property="og:url"[^>]*>\s*/gi,
    /<meta\s+property="og:type"[^>]*>\s*/gi,
    /<meta\s+property="og:site_name"[^>]*>\s*/gi,
    /<meta\s+property="og:locale"[^>]*>\s*/gi,
    /<meta\s+property="og:image"[^>]*>\s*/gi,
    /<meta\s+property="og:image:alt"[^>]*>\s*/gi,
    /<meta\s+name="twitter:card"[^>]*>\s*/gi,
    /<meta\s+name="twitter:title"[^>]*>\s*/gi,
    /<meta\s+name="twitter:description"[^>]*>\s*/gi,
    /<meta\s+name="twitter:url"[^>]*>\s*/gi,
    /<meta\s+name="twitter:image"[^>]*>\s*/gi,
    /<link\s+rel="canonical"[^>]*>\s*/gi,
    /<script\s+id="youpress-jsonld"[^>]*>[\s\S]*?<\/script>\s*/gi,
  ];
  for (const pattern of managedMetaPatterns) {
    html = html.replace(pattern, '');
  }

  const headTags: string[] = [
    `    <meta name="description" content="${safeDesc}" />`,
    ...(seo.keywords ? [`    <meta name="keywords" content="${escapeHtmlAttr(seo.keywords)}" />`] : []),
    `    <meta name="robots" content="${safeRobots}" />`,
    `    <link rel="canonical" href="${safeCanonical}" />`,
    `    <meta property="og:type" content="${safeOgType}" />`,
    `    <meta property="og:site_name" content="${SEO_SITE_NAME}" />`,
    `    <meta property="og:locale" content="en_IN" />`,
    `    <meta property="og:title" content="${safeAttrTitle}" />`,
    `    <meta property="og:description" content="${safeDesc}" />`,
    `    <meta property="og:url" content="${safeCanonical}" />`,
    `    <meta property="og:image" content="${safeOgImage}" />`,
    `    <meta property="og:image:alt" content="YouPress Indian Newspaper Production and Broadcast Platform" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${safeAttrTitle}" />`,
    `    <meta name="twitter:description" content="${safeDesc}" />`,
    `    <meta name="twitter:url" content="${safeCanonical}" />`,
    `    <meta name="twitter:image" content="${safeOgImage}" />`,
  ];

  const gscCode = options.googleSiteVerification?.trim();
  if (gscCode) {
    headTags.push(`    <meta name="google-site-verification" content="${escapeHtmlAttr(gscCode)}" />`);
  }
  const bingCode = options.bingSiteVerification?.trim();
  if (bingCode) {
    headTags.push(`    <meta name="msvalidate.01" content="${escapeHtmlAttr(bingCode)}" />`);
  }

  const schemas = buildStructuredDataPayloads(seo);
  if (schemas.length > 0) {
    const serialized = JSON.stringify(schemas.length === 1 ? schemas[0] : schemas).replace(
      /<\/script>/gi,
      '<\\/script>'
    );
    headTags.push(`    <script id="youpress-jsonld" type="application/ld+json">${serialized}</script>`);
  }

  html = html.replace(/<\/head>/i, `${headTags.join('\n')}\n  </head>`);

  if (options.rootInnerHtml && /<div id="root"><\/div>/i.test(html)) {
    html = html.replace(/<div id="root"><\/div>/i, `<div id="root">${options.rootInnerHtml}</div>`);
  }

  return html;
}
