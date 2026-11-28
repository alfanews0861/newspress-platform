/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lightweight India-region (asia-south1) HTTP relay for NewsPress Wire Worker.
 * Only used as a fallback when direct fetches from the US e2-micro worker hit
 * regional/WAF 403 blocks. Zero external dependencies, gzip-compressed JSON output.
 */

import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';
import zlib from 'node:zlib';

const PORT = Number(process.env.PORT || 8080);
const RELAY_SECRET = (process.env.RELAY_SECRET || '').trim();
const DEFAULT_TIMEOUT_MS = Number(process.env.FETCH_TIMEOUT_MS || 15000);
const DEFAULT_MAX_BYTES = Number(process.env.MAX_RESPONSE_BYTES || 3 * 1024 * 1024);

const ALLOWED_PORTS = new Set(['', '80', '443']);
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return false;
}

function isPrivateIpv6(rawIp) {
  const ip = rawIp.toLowerCase().trim();
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('ff')) return true;
  if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
    return true;
  }
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice('::ffff:'.length);
    return net.isIPv4(mapped) ? isPrivateIpv4(mapped) : true;
  }
  return false;
}

function isPrivateOrReservedIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

async function assertSafePublicUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('URL is empty');
  }
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Blocked protocol: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed');
  }
  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new Error(`Blocked port: ${parsed.port}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error(`Blocked internal hostname: ${host}`);
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) throw new Error(`Blocked private IP: ${host}`);
    return parsed;
  }
  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(`No DNS records for ${host}`);
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`DNS resolved ${host} to blocked private IP ${rec.address}`);
    }
  }
  return parsed;
}

function verifySecret(headerVal) {
  if (!RELAY_SECRET) return false;
  if (typeof headerVal !== 'string') return false;
  const expected = Buffer.from(RELAY_SECRET, 'utf8');
  const actual = Buffer.from(headerVal, 'utf8');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

async function fetchTarget(rawUrl, acceptHeader) {
  const maxRedirects = 4;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const response = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept:
          acceptHeader ||
          'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-IN,en;q=0.9,te;q=0.8',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error(`Redirect (${response.status}) missing Location`);
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        statusText: response.statusText,
        finalUrl: safeUrl.toString(),
      };
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > DEFAULT_MAX_BYTES) {
      throw new Error(`Response exceeds size limit (${contentLength} > ${DEFAULT_MAX_BYTES})`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      const text = await response.text();
      return {
        ok: true,
        status: response.status,
        finalUrl: safeUrl.toString(),
        contentType: response.headers.get('content-type') || '',
        body: text.slice(0, DEFAULT_MAX_BYTES),
      };
    }

    const chunks = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > DEFAULT_MAX_BYTES) {
        await reader.cancel();
        throw new Error(`Streamed response exceeded size limit (${DEFAULT_MAX_BYTES} bytes)`);
      }
      chunks.push(value);
    }

    return {
      ok: true,
      status: response.status,
      finalUrl: safeUrl.toString(),
      contentType: response.headers.get('content-type') || '',
      body: Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8'),
    };
  }

  throw new Error(`Exceeded maximum redirects (${maxRedirects})`);
}

function sendJson(req, res, statusCode, payload) {
  const json = JSON.stringify(payload);
  const acceptsGzip = String(req.headers['accept-encoding'] || '').includes('gzip');
  if (acceptsGzip && json.length > 1024) {
    const compressed = zlib.gzipSync(json);
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': 'gzip',
      'Content-Length': compressed.length,
    });
    res.end(compressed);
    return;
  }
  const buf = Buffer.from(json, 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
  });
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      return sendJson(req, res, 200, { ok: true, region: 'asia-south1' });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/image') {
      const targetUrl = reqUrl.searchParams.get('url') || '';
      const referer = reqUrl.searchParams.get('ref') || '';
      if (!targetUrl) {
        return sendJson(req, res, 400, { error: 'Missing url parameter' });
      }
      const safeUrl = await assertSafePublicUrl(targetUrl);
      const safeReferer = referer ? (await assertSafePublicUrl(referer)).toString() : `${safeUrl.origin}/`;
      const imgRes = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Referer: safeReferer,
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
      });
      if (!imgRes.ok) {
        return sendJson(req, res, 502, { error: `Upstream image HTTP ${imgRes.status}` });
      }
      const contentType = imgRes.headers.get('content-type') || '';
      if (!contentType.toLowerCase().startsWith('image/')) {
        return sendJson(req, res, 415, { error: `Unsupported content-type: ${contentType}` });
      }
      const buf = Buffer.from(await imgRes.arrayBuffer());
      if (buf.length > DEFAULT_MAX_BYTES) {
        return sendJson(req, res, 413, { error: 'Image exceeds size limit' });
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': buf.length,
        'Cache-Control': 'public, max-age=604800',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(buf);
      return;
    }

    if (reqUrl.pathname !== '/fetch') {
      return sendJson(req, res, 404, { error: 'Not found' });
    }

    if (!verifySecret(req.headers['x-relay-secret'])) {
      return sendJson(req, res, 401, { error: 'Unauthorized' });
    }

    let targetUrl = reqUrl.searchParams.get('url') || '';
    let acceptHeader = '';

    if (req.method === 'POST') {
      const bodyChunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) {
          return sendJson(req, res, 413, { error: 'Request body too large' });
        }
        bodyChunks.push(chunk);
      }
      try {
        const parsed = JSON.parse(Buffer.concat(bodyChunks).toString('utf8') || '{}');
        if (typeof parsed.url === 'string') targetUrl = parsed.url;
        if (typeof parsed.accept === 'string') acceptHeader = parsed.accept;
      } catch {
        return sendJson(req, res, 400, { error: 'Invalid JSON body' });
      }
    }

    if (!targetUrl) {
      return sendJson(req, res, 400, { error: 'Missing url parameter' });
    }

    const result = await fetchTarget(targetUrl, acceptHeader);
    if (!result.ok) {
      return sendJson(req, res, 502, {
        error: `HTTP ${result.status} ${result.statusText} for ${result.finalUrl}`,
        upstreamStatus: result.status,
      });
    }

    return sendJson(req, res, 200, {
      finalUrl: result.finalUrl,
      contentType: result.contentType,
      body: result.body,
    });
  } catch (err) {
    return sendJson(req, res, 400, { error: err?.message || 'Relay fetch failed' });
  }
});

server.listen(PORT, () => {
  console.log(`[news-wire-relay] listening on :${PORT}`);
});
