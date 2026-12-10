/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Centralized Regional Video Compositor & Broadcast Microservice Configuration
 * Co-located in Mumbai (asia-south1) alongside PDF, Wire, and Firebase Storage pipelines.
 */

import appletConfig from '../../firebase-applet-config.json';

export const VIDEO_SERVICE_REGION = 'asia-south1';

export const DEFAULT_ASIA_SOUTH1_COMPOSE_URL =
  'https://youpress.in/api/composeVideo';

export const DEFAULT_DIRECT_CLOUD_COMPOSE_URL =
  'https://asia-south1-alfa-news-service-test-project.cloudfunctions.net/composeVideo';

export const DEFAULT_PRODUCTION_ORIGIN = 'https://youpress.in';

export const MAX_BROADCAST_CLIP_LONG_EDGE = 1920;
export const MAX_BROADCAST_CLIP_SHORT_EDGE = 1080;
export const MAX_BROADCAST_VIDEO_DURATION_SEC = 600;
export const MAX_BROADCAST_VIDEO_SIZE_MB = 100;
export const MAX_BROADCAST_VIDEO_SIZE_BYTES = MAX_BROADCAST_VIDEO_SIZE_MB * 1024 * 1024;

export function isPreviewOrLocalOrigin(origin: string): boolean {
  const lower = origin.toLowerCase();
  return (
    lower.includes('localhost') ||
    lower.includes('127.0.0.1') ||
    lower.includes('ais-dev-') ||
    lower.includes('ais-pre-') ||
    lower.includes('aistudio.google.com')
  );
}

/**
 * Resolves the dedicated production origin for this platform.
 * Never returns AI Studio preview URLs or localhost origins.
 */
export function getProductionOrigin(): string {
  const configured = (import.meta as any).env?.VITE_PRODUCTION_ORIGIN;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin && !isPreviewOrLocalOrigin(window.location.origin)) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return DEFAULT_PRODUCTION_ORIGIN;
}

/**
 * Resolves the regional Cloud Function endpoint on your production server (asia-south1)
 * for video compositing, YouTube channel authorization, and broadcast quota pool management.
 */
export function getComposeVideoBaseUrl(): string {
  const configured = (import.meta as any).env?.VITE_VIDEO_PROCESSOR_SERVICE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin && !isPreviewOrLocalOrigin(window.location.origin)) {
    return `${window.location.origin.replace(/\/+$/, '')}/api/composeVideo`;
  }
  return DEFAULT_ASIA_SOUTH1_COMPOSE_URL;
}

/**
 * Resolves the direct Cloud Functions Gen 2 endpoint (900s timeout) for heavy
 * synchronous video composition/publishing payloads, bypassing Firebase Hosting's
 * 60-second proxy rewrite timeout that triggers HTTP 502 on longer renders.
 */
export function getDirectCloudComposeBaseUrl(): string {
  const configured = (import.meta as any).env?.VITE_VIDEO_PROCESSOR_DIRECT_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  return DEFAULT_DIRECT_CLOUD_COMPOSE_URL;
}

/**
 * Resolves the default platform-managed Google OAuth Client ID for 1-click YouTube sign-in.
 */
export function getDefaultPlatformYouTubeClientId(): string {
  const envClientId = (import.meta as any).env?.VITE_YOUTUBE_CLIENT_ID;
  if (typeof envClientId === 'string' && envClientId.trim().length > 0) {
    return envClientId.trim();
  }
  const fbOAuth = (appletConfig as any)?.oAuthClientId;
  if (typeof fbOAuth === 'string' && fbOAuth.trim().length > 0) {
    return fbOAuth.trim();
  }
  return '';
}

/**
 * Validates that a video clip does not exceed Full HD 1080p
 * (1920x1080 landscape or 1080x1920 vertical).
 */
export function isWithinFullHd1080p(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return true;
  }
  const longEdge = Math.max(width, height);
  const shortEdge = Math.min(width, height);
  return longEdge <= MAX_BROADCAST_CLIP_LONG_EDGE && shortEdge <= MAX_BROADCAST_CLIP_SHORT_EDGE;
}

/**
 * Validates that a video clip or combined footage duration does not exceed 10 minutes (600 seconds).
 */
export function isWithinMaxBroadcastDuration(durationSec: number): boolean {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return true;
  }
  return durationSec <= MAX_BROADCAST_VIDEO_DURATION_SEC;
}

/**
 * Validates that a video clip or combined footage size does not exceed 100 MB.
 */
export function isWithinMaxBroadcastSize(totalBytes: number): boolean {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    return true;
  }
  return totalBytes <= MAX_BROADCAST_VIDEO_SIZE_BYTES;
}

/**
 * Formats byte count as a concise megabyte string (e.g., "42.3 MB").
 */
export function formatMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
