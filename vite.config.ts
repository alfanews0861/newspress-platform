// @ts-nocheck
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {defineConfig} from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import {
  buildRobotsTxt,
  buildSitemapXml,
  injectSeoIntoHtml,
} from './src/config/seoCatalog';

const SPA_STATIC_ROUTES = [
  'login',
  'landing',
  'legal',
  'privacy',
  'terms',
  'editorial-policy',
  'grievance',
  'cookies',
  'marketplace-terms',
  'google-youtube-policy',
  'play-store-policy',
  'liability-refund',
  'account-deletion',
  'user/account-deletion',
  'contact',
  'contact-us',
  'dashboard',
  'overview',
  'invite',
  'settings',
  'mobile',
  'help',
  'support',
  'roadmap',
  'notifications',
  'messages',
  'user',
  'user/portal',
  'user/account',
  'profile',
  'user/plan',
  'user/credits',
  'user/wallet',
  'user/paper',
  'user/epaper',
  'user/reporter',
  'user/youtube',
  'user/legal',
  'affiliate',
  'partner',
  'analytics',
  'analytics/executive',
  'analytics/reports',
  'newsroom/news',
  'newsroom/compose',
  'newsroom/write',
  'newsroom/youtube-studio',
  'newsroom/submissions',
  'newsroom/reporters',
  'newsroom/editorial-queue',
  'newsroom/desk',
  'newsroom/assignments',
  'newsroom/reporter-dashboard',
  'newsroom/staff',
  'newsroom/reporter-profile',
  'newsroom/desks',
  'newsroom/beats',
  'newsroom/messages',
  'newspaper/calendar',
  'newspaper/edition-planning',
  'newspaper/front-page',
  'newspaper/readiness',
  'newspaper/review',
  'newspaper/editions',
  'newspaper/print-edition',
  'newspaper/page-designer',
  'newspaper/templates',
  'newspaper/epaper-portal',
  'epaper-settings',
  'newspaper/brands',
  'marketplace',
  'marketplace/wire',
  'marketplace/reporters',
  'marketplace/search',
  'marketplace/licensed',
  'marketplace/purchased',
  'marketplace/purchases',
  'marketplace/licenses',
  'marketplace/listings',
  'marketplace/my-listings',
  'marketplace/admin',
  'marketplace/analytics',
  'marketplace/wire-feeds',
  'production/operations',
  'production/detail',
  'production/vendors',
  'production/regions',
  'production/finalized',
  'production/queue',
  'production/downloads',
  'finance/billing',
  'finance/wallet',
  'finance/transactions',
  'finance/earnings',
  'finance/payouts',
  'admin',
  'admin/accounts',
  'admin/console',
  'admin/billing',
  'admin/analytics/executive',
  'admin/platform',
  'admin/support',
  'admin/readiness',
  'admin/docs',
  'admin/wire-feeds',
  'developer',
  'developer/apps',
  'developer/api-keys',
  'developer/webhooks',
  'developer/webhook-deliveries',
  'developer/api-usage',
  'developer/docs',
  'operations',
  'operations/reliability',
  'operations/threats',
  'operations/dr',
  'operations/runbooks',
  'operations/integrity',
];

const STATIC_HOMEPAGE_HTML = `
<main style="max-width:960px;margin:0 auto;padding:40px 24px;font-family:system-ui,-apple-system,sans-serif;color:#111827;line-height:1.6;">
  <header style="border-bottom:1px solid #e5e7eb;padding-bottom:20px;margin-bottom:28px;">
    <h1 style="font-size:32px;font-weight:800;margin:0 0 8px 0;">YouPress — Newspaper Production, Newsroom &amp; Broadcast Platform</h1>
    <p style="font-size:16px;color:#374151;margin:0;">YouPress (https://youpress.in), operated by Alfa New Gen Platforms, provides Indian newspapers, regional bureaus, editors, and reporters with an all-in-one print layout studio, verified reporter news marketplace, and direct YouTube news broadcast publishing suite.</p>
  </header>
  <section style="margin-bottom:24px;">
    <h2 style="font-size:20px;font-weight:700;margin:0 0 8px 0;">What YouPress Does</h2>
    <ul>
      <li><strong>Print &amp; Broadsheet Production:</strong> Multi-page newspaper edition planning, masthead templates, and 300 DPI print-ready PDF compilation.</li>
      <li><strong>Editorial Newsroom &amp; Reporter Wire:</strong> Field story submissions, desk review queues, originality verification, and transparent UPI royalty settlements.</li>
      <li><strong>YouTube Broadcast Studio:</strong> Authorized news publishers connect their own YouTube channels via Google OAuth 2.0, choose which channels to link, and publish studio-mastered news bulletins and custom thumbnails directly to YouTube.</li>
    </ul>
  </section>
  <footer style="border-top:1px solid #e5e7eb;padding-top:20px;margin-top:32px;font-size:14px;">
    <p style="margin:0 0 8px 0;">
      <a href="https://youpress.in/privacy">Privacy Policy</a> &middot;
      <a href="https://youpress.in/terms">Terms of Service</a> &middot;
      <a href="https://youpress.in/legal">Legal Center</a> &middot;
      <a href="https://youpress.in/user/account-deletion">Account &amp; Data Deletion</a>
    </p>
    <p style="margin:0;color:#4b5563;">&copy; 2026 YouPress (Alfa New Gen Platforms). Contact: <a href="mailto:alfanewsservice@gmail.com">alfanewsservice@gmail.com</a></p>
  </footer>
</main>`;

const STATIC_PRIVACY_POLICY_HTML = `
<main style="max-width:900px;margin:0 auto;padding:40px 24px;font-family:system-ui,-apple-system,sans-serif;color:#111827;line-height:1.7;">
  <header style="border-bottom:1px solid #e5e7eb;padding-bottom:20px;margin-bottom:28px;">
    <p style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#4338ca;margin:0 0 6px 0;">YouPress Privacy Policy &middot; DPDP Act 2023 &amp; Google API User Data Compliant</p>
    <h1 style="font-size:30px;font-weight:800;margin:0 0 8px 0;">YouPress Privacy Policy &amp; Data Protection Notice</h1>
    <p style="font-size:14px;color:#4b5563;margin:0;">Applies to YouPress (<a href="https://youpress.in">https://youpress.in</a>), operated by Alfa New Gen Platforms &middot; Last Updated: December 2026</p>
  </header>

  <section style="margin-bottom:24px;">
    <h2>1. Who We Are &amp; Contact Information</h2>
    <p>YouPress (<strong>https://youpress.in</strong>) is a newspaper production, editorial newsroom, reporter marketplace, and digital broadcast publishing platform operated by <strong>Alfa New Gen Platforms</strong>, 4th Floor, Press Towers, HITEC City, Hyderabad, Telangana 500081, India.</p>
    <p>For privacy questions, data access requests, or data deletion requests, contact our Privacy &amp; Support Desk at <a href="mailto:alfanewsservice@gmail.com">alfanewsservice@gmail.com</a> or <a href="mailto:privacy@alfanewgen.com">privacy@alfanewgen.com</a>.</p>
  </section>

  <section style="margin-bottom:24px;">
    <h2>2. Information We Collect</h2>
    <ul>
      <li><strong>Google Account &amp; Sign-In Identity:</strong> Your full name, verified email address, and profile photo provided when signing in with Google or creating an account on YouPress.</li>
      <li><strong>Connected YouTube Channel Information:</strong> When a publisher explicitly connects their YouTube account via Google OAuth 2.0, YouPress retrieves the list of YouTube channels owned or managed by that Google account (channel ID, channel title, custom handle, avatar thumbnail, subscriber count, and video count) together with OAuth authorization credentials solely to publish videos to the channels selected by the publisher.</li>
      <li><strong>Editorial, Print &amp; Broadcast Content:</strong> News articles, headlines, photographs, field video clips, audio voiceovers, print page designs, and video thumbnails voluntarily uploaded by authorized newsroom staff.</li>
      <li><strong>Journalist Accreditation &amp; Payout Details:</strong> Mobile number, reporting beat/region, press accreditation details, and UPI VPA or bank settlement details provided by reporters for wire royalty disbursements and statutory Form 16A tax certificates.</li>
      <li><strong>Billing &amp; Subscription Records:</strong> Publisher organization billing contact, GSTIN (if provided), subscription plan tier, and payment transaction references processed by regulated payment gateways.</li>
      <li><strong>Technical &amp; Security Logs:</strong> Session identifiers, browser user-agent, IP address hashes, and security audit logs used strictly for authentication security, abuse prevention, and platform reliability.</li>
    </ul>
  </section>

  <section style="margin-bottom:24px;">
    <h2>3. How We Use Collected Information</h2>
    <ol>
      <li><strong>User Authentication &amp; Role-Based Access Control:</strong> Verify user identity and maintain strict tenant isolation across publishers, editors, page designers, and field reporters.</li>
      <li><strong>Direct YouTube Broadcast Publishing:</strong> Display the publisher&apos;s own YouTube channels inside the channel picker, upload publisher-approved news videos, titles, descriptions, tags, and custom thumbnails to the exact channel selected by the publisher, and check upload processing status on YouTube.</li>
      <li><strong>Newspaper Production &amp; Editorial Review:</strong> Compile print-ready newspaper pages, verify story originality, and manage editorial queues.</li>
      <li><strong>Marketplace Licensing &amp; Payouts:</strong> Process content licensing transactions, generate invoices, and disburse reporter royalties.</li>
      <li><strong>Platform Security &amp; Legal Compliance:</strong> Protect accounts against unauthorized access, respond to user support requests, and satisfy statutory obligations under Indian law.</li>
    </ol>
  </section>

  <section style="margin-bottom:24px;">
    <h2>4. Google API Services User Data Policy &amp; Limited Use Disclosure</h2>
    <p>YouPress&apos;s (<strong>https://youpress.in</strong>) use and transfer to any other app of information received from Google APIs strictly adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the <strong>Limited Use</strong> requirements.</p>
    <ul>
      <li><strong>Basic Identity Scopes (<code>openid</code>, <code>email</code>, <code>profile</code>):</strong> Used strictly to sign users into YouPress and display their name, email address, and profile avatar inside their newsroom workspace.</li>
      <li><strong>YouTube Upload Scope (<code>https://www.googleapis.com/auth/youtube.upload</code>):</strong> Used exclusively to upload publisher-approved news broadcast videos, titles, descriptions, tags, and custom thumbnails to the specific YouTube channel chosen by the publisher. YouPress never publishes videos without explicit publisher initiation or scheduling.</li>
      <li><strong>YouTube Read-Only Scope (<code>https://www.googleapis.com/auth/youtube.readonly</code>):</strong> Used exclusively to list the YouTube channels owned or managed by the signed-in Google account during channel selection (channel title, handle, avatar, subscriber count) and check whether uploaded videos have finished processing on YouTube.</li>
      <li><strong>Strict Prohibition on Sale, Advertising, or Model Training:</strong> YouPress never sells Google or YouTube user data, never transfers it to third-party advertisers or data brokers, never permits human inspection except with explicit user consent for technical support or when legally required, and never uses Google user data to train generalized machine learning models.</li>
    </ul>
  </section>

  <section style="margin-bottom:24px;">
    <h2>5. Data Sharing &amp; Third-Party Services</h2>
    <p>We never sell or rent personal data. Information is shared only with essential service providers under strict security and confidentiality controls:</p>
    <ul>
      <li><strong>Google Cloud &amp; Firebase (India Regions):</strong> Application hosting, authentication, encrypted Firestore databases, and cloud storage in Mumbai (<code>asia-south1</code>) and Delhi (<code>asia-south2</code>).</li>
      <li><strong>YouTube API Services:</strong> Accessed only when a publisher connects a YouTube channel and chooses to upload news videos. By using YouTube features in YouPress, you also agree to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a> and the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.</li>
      <li><strong>Regulated Payment Gateways:</strong> Used solely to process publisher subscriptions and reporter royalty settlements.</li>
    </ul>
  </section>

  <section style="margin-bottom:24px;">
    <h2>6. Data Security, Storage &amp; Retention</h2>
    <ul>
      <li><strong>Encryption &amp; Access Controls:</strong> All communications are encrypted in transit using HTTPS/TLS. Databases enforce strict role-based security rules, and OAuth client secrets and refresh tokens are isolated on secure servers.</li>
      <li><strong>Sovereign India Hosting:</strong> Core databases and editorial archives are hosted in Google Cloud India regions (Mumbai <code>asia-south1</code> and Delhi <code>asia-south2</code>).</li>
      <li><strong>Data Retention &amp; Token Removal:</strong> Account and newsroom records are retained only while your account is active. Connected YouTube OAuth credentials are deleted immediately when you disconnect your channel in Channel Settings or revoke permissions from your Google Account. Temporary raw video files are automatically purged after rendering and upload. Statutory billing/tax records are kept only for the period required by Indian tax law.</li>
    </ul>
  </section>

  <section style="margin-bottom:24px;">
    <h2>7. Your Rights, Revoking Google Access &amp; Account Deletion</h2>
    <ul>
      <li><strong>Disconnect Inside YouPress:</strong> Open <strong>Settings &rarr; YouTube &amp; Broadcast</strong> and click <strong>Disconnect All</strong> or remove individual channels at any time.</li>
      <li><strong>Revoke Access via Google:</strong> Inspect and revoke YouPress&apos;s permissions at any time via <a href="https://myaccount.google.com/permissions">https://myaccount.google.com/permissions</a>.</li>
      <li><strong>Permanent Account &amp; Data Deletion:</strong> Request complete deletion of your account and personal data at <a href="https://youpress.in/user/account-deletion">https://youpress.in/user/account-deletion</a> or by emailing <a href="mailto:alfanewsservice@gmail.com">alfanewsservice@gmail.com</a>. Deletion requests are completed within seven (7) business days.</li>
    </ul>
  </section>

  <section style="margin-bottom:24px;">
    <h2>8. Children&apos;s Privacy &amp; Policy Updates</h2>
    <p>YouPress is intended exclusively for adult media professionals, publishers, editors, and journalists aged 18 years and older. We do not knowingly collect data from minors. Any updates to this Privacy Policy will be posted on <a href="https://youpress.in/privacy">https://youpress.in/privacy</a> with a revised effective date.</p>
  </section>

  <footer style="border-top:1px solid #e5e7eb;padding-top:20px;margin-top:32px;font-size:14px;">
    <a href="https://youpress.in/">Home</a> &middot;
    <a href="https://youpress.in/privacy">Privacy Policy</a> &middot;
    <a href="https://youpress.in/terms">Terms of Service</a> &middot;
    <a href="https://youpress.in/user/account-deletion">Account Deletion</a>
  </footer>
</main>`;

const STATIC_TERMS_HTML = `
<main style="max-width:900px;margin:0 auto;padding:40px 24px;font-family:system-ui,-apple-system,sans-serif;color:#111827;line-height:1.7;">
  <header style="border-bottom:1px solid #e5e7eb;padding-bottom:20px;margin-bottom:28px;">
    <h1 style="font-size:30px;font-weight:800;margin:0 0 8px 0;">YouPress Terms of Service</h1>
    <p style="font-size:14px;color:#4b5563;margin:0;">Applies to YouPress (<a href="https://youpress.in">https://youpress.in</a>), operated by Alfa New Gen Platforms</p>
  </header>
  <section style="margin-bottom:20px;">
    <h2>1. Platform Services &amp; Editorial Responsibility</h2>
    <p>YouPress provides newspaper page layout, editorial workflow, wire syndication, and YouTube broadcast publishing tools. Publishers and journalists retain full editorial ownership and legal responsibility for all text, photographs, audio, and video published through their accounts.</p>
  </section>
  <section style="margin-bottom:20px;">
    <h2>2. YouTube API Services Compliance</h2>
    <p>When connecting a YouTube channel on YouPress, you authorize YouPress to list your managed channels and upload publisher-approved videos and thumbnails on your behalf, and you agree to comply with the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a> and <a href="https://policies.google.com/privacy">Google Privacy Policy</a>. See our <a href="https://youpress.in/privacy">Privacy Policy</a> for complete Google API Limited Use disclosures.</p>
  </section>
  <section style="margin-bottom:20px;">
    <h2>3. Subscriptions, Licensing &amp; Contact</h2>
    <p>Subscription billing, marketplace licensing, and reporter royalty settlements are governed by applicable Indian law. Support &amp; Grievance Contact: <a href="mailto:alfanewsservice@gmail.com">alfanewsservice@gmail.com</a>.</p>
  </section>
  <footer style="border-top:1px solid #e5e7eb;padding-top:20px;margin-top:32px;font-size:14px;">
    <a href="https://youpress.in/">Home</a> &middot;
    <a href="https://youpress.in/privacy">Privacy Policy</a> &middot;
    <a href="https://youpress.in/terms">Terms of Service</a>
  </footer>
</main>`;

const STATIC_ACCOUNT_DELETION_HTML = `
<main style="max-width:900px;margin:0 auto;padding:40px 24px;font-family:system-ui,-apple-system,sans-serif;color:#111827;line-height:1.7;">
  <header style="border-bottom:1px solid #e5e7eb;padding-bottom:20px;margin-bottom:28px;">
    <h1 style="font-size:30px;font-weight:800;margin:0 0 8px 0;">YouPress Account &amp; Data Deletion</h1>
    <p style="font-size:14px;color:#4b5563;margin:0;">Applies to YouPress (<a href="https://youpress.in">https://youpress.in</a>), operated by Alfa New Gen Platforms</p>
  </header>
  <section style="margin-bottom:20px;">
    <h2>How to Delete Your Account &amp; Revoke Google/YouTube Access</h2>
    <ul>
      <li>Sign into YouPress and open <strong>Settings &rarr; YouTube &amp; Broadcast</strong> to disconnect linked channels immediately.</li>
      <li>Revoke Google account access anytime at <a href="https://myaccount.google.com/permissions">https://myaccount.google.com/permissions</a>.</li>
      <li>Email <a href="mailto:alfanewsservice@gmail.com">alfanewsservice@gmail.com</a> from your registered address to permanently erase your account and personal records within 7 business days.</li>
    </ul>
  </section>
  <footer style="border-top:1px solid #e5e7eb;padding-top:20px;margin-top:32px;font-size:14px;">
    <a href="https://youpress.in/">Home</a> &middot;
    <a href="https://youpress.in/privacy">Privacy Policy</a> &middot;
    <a href="https://youpress.in/terms">Terms of Service</a>
  </footer>
</main>`;

const STATIC_CONTACT_HTML = `
<main style="max-width:900px;margin:0 auto;padding:40px 24px;font-family:system-ui,-apple-system,sans-serif;color:#111827;line-height:1.7;">
  <header style="border-bottom:1px solid #e5e7eb;padding-bottom:20px;margin-bottom:28px;">
    <h1 style="font-size:30px;font-weight:800;margin:0 0 8px 0;">Connect with the YouPress Team</h1>
    <p style="font-size:15px;color:#4b5563;margin:0;">Reach YouPress (https://youpress.in) editorial support, enterprise publisher onboarding, print production SFTP setup, billing, syndication, or grievance teams at <a href="mailto:alfanews0861@gmail.com">alfanews0861@gmail.com</a>.</p>
  </header>
  <footer style="border-top:1px solid #e5e7eb;padding-top:20px;margin-top:32px;font-size:14px;">
    <a href="https://youpress.in/">Home</a> &middot;
    <a href="https://youpress.in/privacy">Privacy Policy</a> &middot;
    <a href="https://youpress.in/terms">Terms of Service</a> &middot;
    <a href="https://youpress.in/legal">Legal Center</a>
  </footer>
</main>`;

function injectStaticPageContent(baseHtml, { routePath, rootInnerHtml }) {
  return injectSeoIntoHtml(baseHtml, {
    routePath,
    googleSiteVerification:
      process.env.GOOGLE_SITE_VERIFICATION || process.env.VITE_GOOGLE_SITE_VERIFICATION,
    bingSiteVerification:
      process.env.BING_SITE_VERIFICATION || process.env.VITE_BING_SITE_VERIFICATION,
    rootInnerHtml,
  });
}

function enterpriseApiPlugin() {
  return {
    name: 'enterprise-api-plugin',
    closeBundle() {
      try {
        const distDir = path.resolve(__dirname, 'dist');
        const indexHtmlPath = path.join(distDir, 'index.html');
        if (!fs.existsSync(indexHtmlPath)) return;
        const rawHtmlContent = fs.readFileSync(indexHtmlPath, 'utf-8');

        // Pre-render static HTML inside #root and complete SEO <head> tags for public routes
        const homepageHtml = injectStaticPageContent(rawHtmlContent, {
          routePath: '/',
          rootInnerHtml: STATIC_HOMEPAGE_HTML,
        });

        const privacyHtml = injectStaticPageContent(rawHtmlContent, {
          routePath: '/privacy',
          rootInnerHtml: STATIC_PRIVACY_POLICY_HTML,
        });

        const legalHtml = injectStaticPageContent(rawHtmlContent, {
          routePath: '/legal',
          rootInnerHtml: STATIC_PRIVACY_POLICY_HTML,
        });

        const termsHtml = injectStaticPageContent(rawHtmlContent, {
          routePath: '/terms',
          rootInnerHtml: STATIC_TERMS_HTML,
        });

        const deletionHtml = injectStaticPageContent(rawHtmlContent, {
          routePath: '/user/account-deletion',
          rootInnerHtml: STATIC_ACCOUNT_DELETION_HTML,
        });

        const contactHtml = injectStaticPageContent(rawHtmlContent, {
          routePath: '/contact',
          rootInnerHtml: STATIC_CONTACT_HTML,
        });

        fs.writeFileSync(indexHtmlPath, homepageHtml, 'utf-8');
        fs.writeFileSync(path.join(distDir, '404.html'), rawHtmlContent, 'utf-8');
        fs.writeFileSync(path.join(distDir, 'robots.txt'), buildRobotsTxt(), 'utf-8');
        fs.writeFileSync(path.join(distDir, 'sitemap.xml'), buildSitemapXml(), 'utf-8');

        const routeHtmlOverrides = {
          privacy: privacyHtml,
          legal: legalHtml,
          terms: termsHtml,
          'editorial-policy': injectStaticPageContent(rawHtmlContent, {
            routePath: '/editorial-policy',
            rootInnerHtml: STATIC_PRIVACY_POLICY_HTML,
          }),
          grievance: injectStaticPageContent(rawHtmlContent, {
            routePath: '/grievance',
            rootInnerHtml: STATIC_PRIVACY_POLICY_HTML,
          }),
          cookies: injectStaticPageContent(rawHtmlContent, {
            routePath: '/cookies',
            rootInnerHtml: STATIC_PRIVACY_POLICY_HTML,
          }),
          'marketplace-terms': injectStaticPageContent(rawHtmlContent, {
            routePath: '/marketplace-terms',
            rootInnerHtml: STATIC_TERMS_HTML,
          }),
          'google-youtube-policy': injectStaticPageContent(rawHtmlContent, {
            routePath: '/google-youtube-policy',
            rootInnerHtml: STATIC_PRIVACY_POLICY_HTML,
          }),
          'play-store-policy': injectStaticPageContent(rawHtmlContent, {
            routePath: '/play-store-policy',
            rootInnerHtml: STATIC_PRIVACY_POLICY_HTML,
          }),
          'liability-refund': injectStaticPageContent(rawHtmlContent, {
            routePath: '/liability-refund',
            rootInnerHtml: STATIC_TERMS_HTML,
          }),
          'account-deletion': injectStaticPageContent(rawHtmlContent, {
            routePath: '/account-deletion',
            rootInnerHtml: STATIC_ACCOUNT_DELETION_HTML,
          }),
          'user/account-deletion': deletionHtml,
          contact: contactHtml,
          'contact-us': injectStaticPageContent(rawHtmlContent, {
            routePath: '/contact-us',
            rootInnerHtml: STATIC_CONTACT_HTML,
          }),
          roadmap: injectStaticPageContent(rawHtmlContent, {
            routePath: '/roadmap',
            rootInnerHtml: STATIC_CONTACT_HTML,
          }),
          landing: injectStaticPageContent(rawHtmlContent, {
            routePath: '/landing',
            rootInnerHtml: STATIC_HOMEPAGE_HTML,
          }),
        };

        // Top-level .html files for cleanUrls: true (HTTP 200 with zero trailing-slash redirect)
        for (const [route, htmlContent] of Object.entries(routeHtmlOverrides)) {
          if (!route.includes('/')) {
            fs.writeFileSync(path.join(distDir, `${route}.html`), htmlContent, 'utf-8');
          }
        }

        for (const route of SPA_STATIC_ROUTES) {
          const routeDir = path.join(distDir, route);
          fs.mkdirSync(routeDir, { recursive: true });
          const content =
            routeHtmlOverrides[route] ||
            injectStaticPageContent(rawHtmlContent, { routePath: `/${route}` });
          fs.writeFileSync(path.join(routeDir, 'index.html'), content, 'utf-8');
        }
      } catch (e) {
        console.warn('Could not generate static SPA route copies:', e);
      }
    },
    configureServer(server) {
      server.middlewares.use('/api/v1', async (req, res, next) => {
        try {
          let bodyData = undefined;
          if (['POST', 'PUT', 'PATCH'].includes(req.method?.toUpperCase() || '')) {
            const chunks = [];
            for await (const chunk of req) {
              chunks.push(chunk);
            }
            const rawBody = Buffer.concat(chunks).toString('utf-8');
            if (rawBody) {
              try {
                bodyData = JSON.parse(rawBody);
              } catch {
                bodyData = rawBody;
              }
            }
          }

          const parsedUrl = new URL(req.url || '/', 'http://localhost');
          const queryParams = {};
          parsedUrl.searchParams.forEach((val, key) => {
            queryParams[key] = val;
          });

          const { enterpriseApiService } = await import('./src/services/enterpriseApiService');
          const response = await enterpriseApiService.dispatch({
            method: (req.method || 'GET').toUpperCase(),
            path: `/api/v1${parsedUrl.pathname}`,
            headers: req.headers,
            query: queryParams,
            body: bodyData,
            ipAddress: req.socket?.remoteAddress,
          });

          res.statusCode = response.statusCode;
          for (const [k, v] of Object.entries(response.headers)) {
            res.setHeader(k, v);
          }
          res.end(typeof response.body === 'string' ? response.body : JSON.stringify(response.body));
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), enterpriseApiPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        'crypto': path.resolve(__dirname, 'src/utils/cryptoShim.ts'),
      },
    },
    define: {
      'process.env': {},
      global: 'globalThis',
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
