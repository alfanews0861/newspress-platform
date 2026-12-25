/**
 * Cloudflare Worker Edge Proxy for Wildcard Subdomains (*.youpress.in)
 * & Publisher Custom Domains (Cloudflare for SaaS Custom Hostnames).
 *
 * Deployment setup:
 * 1. Add DNS record: *.youpress.in -> CNAME -> youpress.in (Proxied / Orange cloud ON)
 * 2. Add DNS record: epaper-edge.youpress.in -> AAAA 100:: (Proxied) for Custom Hostnames fallback origin
 * 3. Bind this Worker route to:
 *    - *.youpress.in/*
 *    - Custom Hostnames fallback route (in Cloudflare SSL/TLS -> Custom Hostnames)
 * 4. Set environment variable ORIGIN_HOST = "youpress.in" (or your Cloud Run / Express server host)
 */

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);
    const originalHost = incomingUrl.hostname.toLowerCase();
    const originHost = env.ORIGIN_HOST || 'youpress.in';

    // Preserve static asset paths & API requests cleanly
    const targetUrl = new URL(request.url);
    targetUrl.hostname = originHost;
    targetUrl.protocol = 'https:';

    const headers = new Headers(request.headers);
    headers.set('X-Forwarded-Host', originalHost);
    headers.set('X-Forwarded-Proto', 'https');
    headers.set('X-Epaper-Original-Url', request.url);

    // Route social share crawlers to dynamic OpenGraph endpoint so WhatsApp/FB/X show rich clip cards
    const userAgent = request.headers.get('user-agent') || '';
    const isSocialBot = /WhatsApp|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|TelegramBot|Slackbot|Discordbot/i.test(
      userAgent
    );
    const isApiOrAsset =
      incomingUrl.pathname.startsWith('/api/') ||
      incomingUrl.pathname.startsWith('/assets/') ||
      /\.[a-z0-9]{2,6}$/i.test(incomingUrl.pathname);

    if (request.method === 'GET' && isSocialBot && !isApiOrAsset) {
      targetUrl.pathname = '/api/epaper/public/og';
      targetUrl.search = `?host=${encodeURIComponent(originalHost)}&path=${encodeURIComponent(incomingUrl.pathname)}`;
    }

    const response = await fetch(
      new Request(targetUrl.toString(), {
        method: request.method,
        headers,
        body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : undefined,
        redirect: 'manual',
      })
    );

    const outHeaders = new Headers(response.headers);
    // Cache public clip images & page rasters at Cloudflare Edge for fast regional load
    if (
      incomingUrl.pathname.startsWith('/api/epaper/public/clip-file/') ||
      incomingUrl.pathname.startsWith('/assets/')
    ) {
      outHeaders.set('Cache-Control', 'public, max-age=604800, immutable');
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: outHeaders,
    });
  },
};
