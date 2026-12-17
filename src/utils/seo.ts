/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * SEO & Multi-Page Metadata Manager
 * Dynamically synchronizes document title, meta description, robots directives,
 * canonical URL (youpress.in), OpenGraph/Twitter Cards, and Schema.org JSON-LD
 * for every route transition.
 */

import {
  SEO_DEFAULT_OG_IMAGE,
  SEO_SITE_NAME,
  buildCanonicalUrl,
  buildStructuredDataPayloads,
  resolveRouteSeo,
} from '../config/seoCatalog';

export function updateSEO(path: string): void {
  if (typeof document === 'undefined') return;

  try {
    const seo = resolveRouteSeo(path);
    const canonicalUrl = buildCanonicalUrl(seo.canonicalPath);

    // 1. Update Document Title
    document.title = seo.title;

    const head = document.head || document.getElementsByTagName('head')[0];
    if (!head) return;

    const escapeAttrVal = (val: string) =>
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(val)
        : val.replace(/["\\]/g, '\\$&');

    const setMetaTag = (attributeName: string, attributeValue: string, content: string) => {
      try {
        let tag = document.querySelector(`meta[${attributeName}="${escapeAttrVal(attributeValue)}"]`);
        if (!tag) {
          tag = document.createElement('meta');
          tag.setAttribute(attributeName, attributeValue);
          head.appendChild(tag);
        }
        tag.setAttribute('content', content);
      } catch {
        // Ignore non-fatal DOM head update issues
      }
    };

    const removeMetaTag = (attributeName: string, attributeValue: string) => {
      try {
        const tag = document.querySelector(`meta[${attributeName}="${escapeAttrVal(attributeValue)}"]`);
        if (tag && tag.parentNode) {
          tag.parentNode.removeChild(tag);
        }
      } catch {
        // Ignore non-fatal DOM head update issues
      }
    };

    const setLinkTag = (rel: string, href: string) => {
      try {
        let link = document.querySelector(`link[rel="${escapeAttrVal(rel)}"]`) as HTMLLinkElement | null;
        if (!link) {
          link = document.createElement('link');
          link.setAttribute('rel', rel);
          head.appendChild(link);
        }
        link.setAttribute('href', href);
      } catch {
        // Ignore non-fatal DOM link update issues
      }
    };

    // Standard Meta Tags
    setMetaTag('name', 'description', seo.description);
    setMetaTag('name', 'robots', seo.robots);
    if (seo.keywords) {
      setMetaTag('name', 'keywords', seo.keywords);
    } else {
      removeMetaTag('name', 'keywords');
    }

    // Optional Google Search Console verification if configured via Vite env
    const gscToken = (import.meta as any)?.env?.VITE_GOOGLE_SITE_VERIFICATION;
    if (typeof gscToken === 'string' && gscToken.trim()) {
      setMetaTag('name', 'google-site-verification', gscToken.trim());
    }

    // Authoritative Canonical Link (youpress.in)
    setLinkTag('canonical', canonicalUrl);

    // OpenGraph Tags
    setMetaTag('property', 'og:title', seo.title);
    setMetaTag('property', 'og:description', seo.description);
    setMetaTag('property', 'og:url', canonicalUrl);
    setMetaTag('property', 'og:type', seo.ogType || 'website');
    setMetaTag('property', 'og:site_name', SEO_SITE_NAME);
    setMetaTag('property', 'og:locale', 'en_IN');
    setMetaTag('property', 'og:image', SEO_DEFAULT_OG_IMAGE);
    setMetaTag(
      'property',
      'og:image:alt',
      'YouPress Indian Newspaper Production and Broadcast Platform'
    );

    // Twitter Card Tags
    setMetaTag('name', 'twitter:card', 'summary_large_image');
    setMetaTag('name', 'twitter:title', seo.title);
    setMetaTag('name', 'twitter:description', seo.description);
    setMetaTag('name', 'twitter:url', canonicalUrl);
    setMetaTag('name', 'twitter:image', SEO_DEFAULT_OG_IMAGE);

    // Structured Data (Schema.org JSON-LD)
    const schemas = buildStructuredDataPayloads(seo);
    const existingScript = document.getElementById('youpress-jsonld');
    if (schemas.length > 0) {
      const jsonText = JSON.stringify(schemas.length === 1 ? schemas[0] : schemas);
      if (existingScript) {
        existingScript.textContent = jsonText;
      } else {
        const script = document.createElement('script');
        script.id = 'youpress-jsonld';
        script.type = 'application/ld+json';
        script.textContent = jsonText;
        head.appendChild(script);
      }
    } else if (existingScript && existingScript.parentNode) {
      existingScript.parentNode.removeChild(existingScript);
    }
  } catch {
    // Non-fatal metadata update
  }
}
