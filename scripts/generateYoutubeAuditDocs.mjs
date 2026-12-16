/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Generates YouTube API Services Audit & Quota Extension documentation:
 * 1. Architecture Diagram (PDF + PNG)
 * 2. User Flow Diagrams (PDF + PNG)
 * 3. Other Supporting Materials (PDF + standalone working upload script)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'youtube-audit');

fs.mkdirSync(OUT_DIR, { recursive: true });

const FONT_REG = '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf';
const FONT_BOLD = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf';
const FONT_MONO = '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf';

function registerFonts(doc) {
  doc.registerFont('Sans', FONT_REG);
  doc.registerFont('SansBold', FONT_BOLD);
  doc.registerFont('Mono', FONT_MONO);
}

// Palette
const C = {
  bg: '#F8FAFC',
  white: '#FFFFFF',
  ink: '#0F172A',
  muted: '#475569',
  subtle: '#64748B',
  border: '#CBD5E1',
  blueFill: '#EFF6FF',
  blueStroke: '#2563EB',
  blueText: '#1E40AF',
  indigoFill: '#EEF2FF',
  indigoStroke: '#4F46E5',
  indigoText: '#3730A3',
  emeraldFill: '#ECFDF5',
  emeraldStroke: '#059669',
  emeraldText: '#065F46',
  redFill: '#FEF2F2',
  redStroke: '#DC2626',
  redText: '#991B1B',
  amberFill: '#FFFBEB',
  amberStroke: '#D97706',
  amberText: '#92400E',
  slateFill: '#F1F5F9',
  slateStroke: '#475569',
};

function drawBox(doc, x, y, w, h, opts = {}) {
  const {
    fill = C.white,
    stroke = C.border,
    radius = 8,
    lineWidth = 1.2,
    headerBg = null,
    headerHeight = 22,
    title = '',
    titleColor = C.white,
  } = opts;

  doc.save();
  doc.lineWidth(lineWidth);
  doc.roundedRect(x, y, w, h, radius).fillAndStroke(fill, stroke);

  if (headerBg && title) {
    doc.save();
    doc.roundedRect(x, y, w, h, radius).clip();
    doc.rect(x, y, w, headerHeight).fill(headerBg);
    doc.restore();

    doc
      .font('SansBold')
      .fontSize(9.2)
      .fillColor(titleColor)
      .text(title, x + 10, y + 6, { width: w - 20, ellipsis: true, lineBreak: false });
  } else if (title) {
    doc
      .font('SansBold')
      .fontSize(9.2)
      .fillColor(C.ink)
      .text(title, x + 10, y + 8, { width: w - 20, lineBreak: false });
  }
  doc.restore();
}

function drawBullets(doc, x, y, w, items, fontSize = 7.4, gap = 3, color = C.ink) {
  let cy = y;
  for (const item of items) {
    doc.font('Sans').fontSize(fontSize).fillColor(color);
    const h = doc.heightOfString(`• ${item}`, { width: w, lineGap: 1.4 });
    doc.text(`• ${item}`, x, cy, { width: w, lineGap: 1.4 });
    cy += h + gap;
  }
  return cy;
}

function drawArrow(doc, x1, y1, x2, y2, label = '', opts = {}) {
  const { color = C.slateStroke, labelBg = C.bg, labelOffsetY = -12, dashed = false } = opts;
  doc.save();
  doc.strokeColor(color).fillColor(color).lineWidth(1.3);
  if (dashed) doc.dash(4, { space: 3 });

  doc.moveTo(x1, y1).lineTo(x2, y2).stroke();
  if (dashed) doc.undash();

  const angle = Math.atan2(y2 - y1, x2 - x1);
  const headLen = 6.5;
  doc
    .moveTo(x2, y2)
    .lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6))
    .lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6))
    .closePath()
    .fill();

  if (label) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 + labelOffsetY;
    doc.font('SansBold').fontSize(6.5);
    const tw = doc.widthOfString(label) + 8;
    const th = 11;
    doc.roundedRect(mx - tw / 2, my - 2, tw, th, 3).fill(labelBg);
    doc.fillColor(color).text(label, mx - tw / 2 + 4, my + 1, { width: tw - 8, align: 'center', lineBreak: false });
  }
  doc.restore();
}

function drawHeaderBanner(doc, pageW, title, subtitle) {
  doc.save();
  doc.rect(0, 0, pageW, 56).fill('#0F172A');
  doc.rect(0, 54, pageW, 2.5).fill('#2563EB');
  doc.font('SansBold').fontSize(13.5).fillColor('#FFFFFF').text(title, 28, 13, { width: pageW - 265, lineBreak: false });
  doc.font('Sans').fontSize(8.0).fillColor('#CBD5E1').text(subtitle, 28, 33, { width: pageW - 265, lineBreak: false });

  doc
    .font('SansBold')
    .fontSize(7.4)
    .fillColor('#93C5FD')
    .text('Project ID: alfa-news-service-test-project', pageW - 245, 13, { width: 217, align: 'right', lineBreak: false });
  doc
    .font('Sans')
    .fontSize(7.2)
    .fillColor('#E2E8F0')
    .text('Project #: 970306052942  |  https://youpress.in', pageW - 245, 26, { width: 217, align: 'right', lineBreak: false });
  doc
    .font('Sans')
    .fontSize(6.9)
    .fillColor('#94A3B8')
    .text('Operator: Alfa New Gen Platforms (Hyderabad, India)', pageW - 245, 38, { width: 217, align: 'right', lineBreak: false });
  doc.restore();
}

function drawFooter(doc, pageW, pageH, leftText, pageNumText) {
  doc.save();
  doc.moveTo(28, pageH - 25).lineTo(pageW - 28, pageH - 25).strokeColor('#CBD5E1').lineWidth(0.8).stroke();
  doc.font('Sans').fontSize(7).fillColor(C.subtle).text(leftText, 28, pageH - 18, { width: pageW - 160, lineBreak: false });
  doc
    .font('SansBold')
    .fontSize(7)
    .fillColor(C.muted)
    .text(pageNumText, pageW - 130, pageH - 18, { width: 102, align: 'right', lineBreak: false });
  doc.restore();
}

/* ============================================================================
 * 1. ARCHITECTURE DIAGRAM PDF (Landscape A4: 841.89 x 595.28)
 * ============================================================================ */
function buildArchitecturePdf() {
  const filePath = path.join(OUT_DIR, 'YouPress_Architecture_Diagram.pdf');
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
    registerFonts(doc);
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    const W = 841.89;
    const H = 595.28;
    doc.rect(0, 0, W, H).fill(C.bg);

    drawHeaderBanner(
      doc,
      W,
      'YouPress System Architecture — YouTube Data API v3 Integration',
      'Multi-Tenant Digital Newsroom & Broadcast Publishing Platform • OAuth 2.0, Upload Pipeline & Data Governance'
    );

    // Column 1: Client Tier (x: 24, w: 222)
    const c1x = 24;
    const c1w = 222;
    drawBox(doc, c1x, 72, c1w, 272, {
      fill: C.blueFill,
      stroke: C.blueStroke,
      headerBg: C.blueStroke,
      title: '1. CLIENT TIER (Browser SPA)',
    });
    doc.font('SansBold').fontSize(7.8).fillColor(C.blueText).text('https://youpress.in (React + Vite)', c1x + 10, 100, { width: c1w - 20 });
    drawBullets(
      doc,
      c1x + 10,
      115,
      c1w - 20,
      [
        'Firebase Auth Sign-In (Email or Google) with strict tenant & role isolation.',
        'Settings -> YouTube & Broadcast: Opens Google Identity Services OAuth 2.0 popup (select_account=true).',
        'Channel Picker Modal: Displays publisher-owned channels (title, handle, avatar, subscribers) for explicit selection.',
        'Television News Studio: Publisher prepares story script, visuals, logo, title, description, tags, privacy & thumbnail.',
        'Explicit Publish Trigger: Uploads run strictly when initiated or scheduled by the publisher.',
        'Browser Storage: Holds active UI summary only; purged immediately on Disconnect.',
      ],
      7.1,
      3.2
    );

    drawBox(doc, c1x, 358, c1w, 200, {
      fill: C.amberFill,
      stroke: C.amberStroke,
      headerBg: C.amberStroke,
      title: 'PUBLISHER & COMPLIANCE CONTROLS',
    });
    drawBullets(
      doc,
      c1x + 10,
      387,
      c1w - 20,
      [
        'Terms of Service (/terms): Direct link & binding agreement to YouTube Terms of Service (youtube.com/t/terms).',
        'Privacy Policy (/privacy): Google API User Data Policy & Limited Use compliance disclosure.',
        'In-App Disconnect: "Disconnect" / "Disconnect All" clears local cache & invokes server purge.',
        'Deletion Portal (/user/account-deletion): Deletes all stored user & YouTube API data within <= 7 calendar days.',
        'YouTube Notice: Clarifies app deletion does not delete videos stored on YouTube.',
      ],
      7.0,
      3.2
    );

    // Column 2: Application & Media Backend (x: 298, w: 248)
    const c2x = 298;
    const c2w = 248;
    drawBox(doc, c2x, 72, c2w, 272, {
      fill: C.indigoFill,
      stroke: C.indigoStroke,
      headerBg: C.indigoStroke,
      title: '2. APPLICATION & MEDIA BACKEND',
    });
    doc.font('SansBold').fontSize(7.8).fillColor(C.indigoText).text('Cloud Functions / Cloud Run (/api/composeVideo)', c2x + 10, 100, { width: c2w - 20 });
    drawBullets(
      doc,
      c2x + 10,
      115,
      c2w - 20,
      [
        'ID Token Guard: Verifies Firebase ID token & active subscription entitlement before processing.',
        'action=exchange_code: Exchanges OAuth authorization code server-side using protected Client Secret.',
        'action=refresh_token: Renews expired access tokens server-side using encrypted refresh token.',
        'Media Compositor (FFmpeg 1080p MP4): Produces broadcast video with voice narration, ticker & logo.',
        'Resumable Uploader: Streams MP4 + metadata to YouTube Data API v3, sets thumbnail, then purges temp files.',
        'action=disconnect_youtube: Revokes OAuth tokens & deletes stored YouTube data in Firestore.',
      ],
      7.1,
      3.0
    );

    drawBox(doc, c2x, 358, c2w, 200, {
      fill: C.emeraldFill,
      stroke: C.emeraldStroke,
      headerBg: C.emeraldStroke,
      title: '3. PERSISTENCE (Cloud Firestore • India)',
    });
    doc.font('SansBold').fontSize(7.6).fillColor(C.emeraldText).text('Regions: asia-south1 (Mumbai) & asia-south2 (Delhi)', c2x + 10, 387, { width: c2w - 20 });
    drawBullets(
      doc,
      c2x + 10,
      402,
      c2w - 20,
      [
        'youtube_server_tokens/{channelId}: Server-only (Firestore rules: allow read, write: if false). Stores channelId, title, refreshToken, ownerUid.',
        'youtube_broadcasts/{videoId}: UID/tenant-isolated archive of videoId, title, channelId, watch URL & status.',
        'youtube_video_queue/{jobId}: Publisher-initiated broadcast queue state.',
        'Purge SLA: Disconnect, revocation, or deletion deletes ALL stored YouTube API Authorized Data within <= 7 calendar days.',
      ],
      7.0,
      3.0
    );

    // Column 3: Google OAuth & YouTube Data API v3 (x: 598, w: 220)
    const c3x = 598;
    const c3w = 220;
    drawBox(doc, c3x, 72, c3w, 234, {
      fill: C.redFill,
      stroke: C.redStroke,
      headerBg: C.redStroke,
      title: '4. GOOGLE & YOUTUBE API SERVICES',
    });
    doc.font('SansBold').fontSize(7.6).fillColor(C.redText).text('Strict Scoped Access (Least Privilege)', c3x + 10, 100, { width: c3w - 20 });
    drawBullets(
      doc,
      c3x + 10,
      115,
      c3w - 20,
      [
        'OAuth 2.0 (oauth2.googleapis.com): /token (exchange & refresh) and /revoke (immediate revocation).',
        'Scope: youtube.readonly -> channels.list?part=snippet,statistics&mine=true (1 unit) & videos.list (status).',
        'Scope: youtube.upload -> videos.insert?uploadType=resumable (1,600 units) & thumbnails.set (50 units).',
        'Identity Scopes (openid, email, profile): Used strictly for user sign-in.',
        'Quota Profile: ~1,652 units per full video + thumbnail upload.',
      ],
      7.0,
      3.2
    );

    drawBox(doc, c3x, 318, c3w, 240, {
      fill: C.white,
      stroke: C.slateStroke,
      headerBg: '#1E293B',
      title: '5. SECURITY & LIMITED USE',
    });
    drawBullets(
      doc,
      c3x + 10,
      347,
      c3w - 20,
      [
        'HTTPS / TLS 1.3: All client, server & Google API traffic encrypted in transit.',
        'Zero Secret Exposure: OAuth Client Secret never enters client JavaScript bundle.',
        'Strict UID/Tenant Rules: Firestore Rules enforce request.auth.uid ownership.',
        'Limited Use Policy: YouTube API data is never sold, never used for ads, and never used for generalized ML training.',
        'No Unsolicited Uploads: Only explicit publisher-triggered broadcasts upload.',
        'Revocation: Channel Settings OR https://myaccount.google.com/permissions.',
      ],
      7.0,
      3.2
    );

    // Clean arrows in 52px gaps (c1->c2: 246..298, c2->c3: 546..598)
    drawArrow(doc, c1x + c1w, 138, c2x, 138, 'Auth Code', { color: C.blueStroke, labelOffsetY: -13 });
    drawArrow(doc, c2x, 184, c1x + c1w, 184, 'Channel List', { color: C.indigoStroke, labelOffsetY: 5, dashed: true });
    drawArrow(doc, c1x + c1w, 238, c2x, 238, 'Publish Job', { color: C.blueStroke, labelOffsetY: -13 });
    drawArrow(doc, c1x + c1w, 294, c2x, 294, 'Disconnect', { color: C.redStroke, labelOffsetY: -13 });

    drawArrow(doc, c2x + c2w, 134, c3x, 134, 'OAuth /token', { color: C.redStroke, labelOffsetY: -13 });
    drawArrow(doc, c2x + c2w, 184, c3x, 184, 'videos.insert', { color: C.redStroke, labelOffsetY: -13 });
    drawArrow(doc, c3x, 230, c2x + c2w, 230, 'Video ID', { color: C.slateStroke, labelOffsetY: 5, dashed: true });
    drawArrow(doc, c2x + c2w, 276, c3x, 276, 'POST /revoke', { color: C.redStroke, labelOffsetY: -13 });

    // Vertical arrows Backend <-> Firestore
    drawArrow(doc, c2x + 86, 344, c2x + 86, 358, '', { color: C.emeraldStroke });
    drawArrow(doc, c2x + 162, 358, c2x + 162, 344, '', { color: C.emeraldStroke });

    drawFooter(
      doc,
      W,
      H,
      'YouPress (Alfa New Gen Platforms) • Architecture Diagram for YouTube API Services Compliance & Quota Extension Review',
      'Page 1 of 1'
    );

    doc.end();
    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

/* ============================================================================
 * 2. USER FLOW DIAGRAMS PDF (2 Landscape A4 Pages)
 * ============================================================================ */
function drawFlowStep(doc, x, y, w, h, stepNum, title, desc, color = C.blueStroke, fill = C.blueFill) {
  doc.save();
  doc.roundedRect(x, y, w, h, 7).fillAndStroke(fill, color);
  doc.circle(x + 15, y + 15, 9).fill(color);
  doc.font('SansBold').fontSize(8.2).fillColor(C.white).text(String(stepNum), x + 10, y + 11.2, { width: 10, align: 'center', lineBreak: false });

  doc.font('SansBold').fontSize(8.0).fillColor(C.ink).text(title, x + 29, y + 10, { width: w - 36 });
  doc.font('Sans').fontSize(7.0).fillColor(C.muted).text(desc, x + 10, y + 32, { width: w - 20, lineGap: 1.4 });
  doc.restore();
}

function buildUserFlowPdf() {
  const filePath = path.join(OUT_DIR, 'YouPress_User_Flow_Diagrams.pdf');
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
    registerFonts(doc);
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    const W = 841.89;
    const H = 595.28;

    // --- PAGE 1 ---
    doc.rect(0, 0, W, H).fill(C.bg);
    drawHeaderBanner(
      doc,
      W,
      'YouPress User Flow Diagrams (1/2) — Onboarding & YouTube OAuth Connection',
      'Flows 1 & 2: User Sign-In, Binding YouTube ToS Acceptance, OAuth 2.0 Consent & Multi-Channel Picker'
    );

    drawBox(doc, 28, 74, W - 56, 200, {
      fill: C.white,
      stroke: C.border,
      headerBg: '#1E293B',
      headerHeight: 24,
      title: 'FLOW 1: Publisher Account Sign-In & Binding Terms Acceptance',
    });

    const f1y = 112;
    const sw1 = 176;
    const sh1 = 142;
    const gap1 = 22;
    drawFlowStep(
      doc,
      44,
      f1y,
      sw1,
      sh1,
      1,
      'Visit YouPress Portal',
      'Publisher navigates to https://youpress.in and selects Sign In or Create Account (Email/Password or Google Sign-In via Firebase Auth).',
      C.blueStroke,
      C.blueFill
    );
    drawFlowStep(
      doc,
      44 + (sw1 + gap1) * 1,
      f1y,
      sw1,
      sh1,
      2,
      'Review Terms & Privacy',
      'Login and Onboarding screens link directly to Terms of Service (/terms) and Privacy Policy (/privacy). Terms explicitly bind users to YouTube ToS (youtube.com/t/terms).',
      C.indigoStroke,
      C.indigoFill
    );
    drawFlowStep(
      doc,
      44 + (sw1 + gap1) * 2,
      f1y,
      sw1,
      sh1,
      3,
      'Confirm Acceptance',
      'User completes onboarding profile and accepts platform & YouTube API policies. Acceptance timestamp & policy version are stored on user profile.',
      C.emeraldStroke,
      C.emeraldFill
    );
    drawFlowStep(
      doc,
      44 + (sw1 + gap1) * 3,
      f1y,
      sw1,
      sh1,
      4,
      'Enter Newsroom Desk',
      'Authenticated user enters tenant-isolated workspace. No YouTube scopes are requested until user navigates to YouTube Settings.',
      C.slateStroke,
      C.slateFill
    );
    for (let i = 0; i < 3; i++) {
      const ax = 44 + sw1 * (i + 1) + gap1 * i;
      drawArrow(doc, ax, f1y + sh1 / 2, ax + gap1, f1y + sh1 / 2, '', { color: C.slateStroke });
    }

    drawBox(doc, 28, 294, W - 56, 258, {
      fill: C.white,
      stroke: C.border,
      headerBg: C.redStroke,
      headerHeight: 24,
      title: 'FLOW 2: YouTube Channel Connection via Google OAuth 2.0 (youtube.readonly + youtube.upload)',
    });

    const f2y = 334;
    const sw2 = 140;
    const sh2 = 198;
    const gap2 = 17;
    drawFlowStep(
      doc,
      44,
      f2y,
      sw2,
      sh2,
      1,
      'Open Channel Settings',
      'Publisher opens Settings -> YouTube & Broadcast and clicks "Connect YouTube Channel".',
      C.blueStroke,
      C.blueFill
    );
    drawFlowStep(
      doc,
      44 + (sw2 + gap2) * 1,
      f2y,
      sw2,
      sh2,
      2,
      'Google OAuth Consent',
      'Google Identity Services popup opens (select_account=true). Requests ONLY youtube.readonly & youtube.upload scopes.',
      C.redStroke,
      C.redFill
    );
    drawFlowStep(
      doc,
      44 + (sw2 + gap2) * 2,
      f2y,
      sw2,
      sh2,
      3,
      'Server Code Exchange',
      'Authorization code is sent to /api/composeVideo?action=exchange_code. Server exchanges code with Client Secret for access + refresh tokens.',
      C.indigoStroke,
      C.indigoFill
    );
    drawFlowStep(
      doc,
      44 + (sw2 + gap2) * 3,
      f2y,
      sw2,
      sh2,
      4,
      'List Owned Channels',
      'Using youtube.readonly, server calls channels.list?part=snippet,statistics&mine=true to retrieve channel title, handle, avatar & stats.',
      C.amberStroke,
      C.amberFill
    );
    drawFlowStep(
      doc,
      44 + (sw2 + gap2) * 4,
      f2y,
      sw2,
      sh2,
      5,
      'Channel Picker Select',
      'Channel Picker Modal displays discovered channels. Publisher checks desired channel(s) and confirms active broadcast destination.',
      C.emeraldStroke,
      C.emeraldFill
    );
    for (let i = 0; i < 4; i++) {
      const ax = 44 + sw2 * (i + 1) + gap2 * i;
      drawArrow(doc, ax, f2y + sh2 / 2, ax + gap2, f2y + sh2 / 2, '', { color: C.slateStroke });
    }

    drawFooter(
      doc,
      W,
      H,
      'YouPress (Alfa New Gen Platforms) • User Flow Diagrams • https://youpress.in/privacy • https://youpress.in/terms',
      'Page 1 of 2'
    );

    // --- PAGE 2 ---
    doc.addPage({ size: 'A4', layout: 'landscape', margin: 0 });
    doc.rect(0, 0, W, H).fill(C.bg);
    drawHeaderBanner(
      doc,
      W,
      'YouPress User Flow Diagrams (2/2) — Broadcast Publishing & Data Deletion',
      'Flows 3 & 4: Publisher-Initiated YouTube Video Upload, Thumbnail Attachment & 7-Calendar-Day Purge'
    );

    drawBox(doc, 28, 74, W - 56, 232, {
      fill: C.white,
      stroke: C.border,
      headerBg: C.blueStroke,
      headerHeight: 24,
      title: 'FLOW 3: Publisher-Initiated Video Creation & Direct YouTube Upload (youtube.upload)',
    });

    const f3y = 112;
    const sh3 = 176;
    drawFlowStep(
      doc,
      44,
      f3y,
      sw2,
      sh3,
      1,
      'Prepare Broadcast',
      'Publisher opens Television News Studio, uploads field footage/images, enters story script, selects voice language & channel logo overlay.',
      C.blueStroke,
      C.blueFill
    );
    drawFlowStep(
      doc,
      44 + (sw2 + gap2) * 1,
      f3y,
      sw2,
      sh3,
      2,
      'Review Metadata',
      'Publisher edits & approves video title, description, tags, privacy status (Public/Unlisted/Private) and custom JPEG thumbnail.',
      C.indigoStroke,
      C.indigoFill
    );
    drawFlowStep(
      doc,
      44 + (sw2 + gap2) * 2,
      f3y,
      sw2,
      sh3,
      3,
      'Explicit Publish Click',
      'Publisher clicks "Publish to YouTube" (zero unapproved background uploads). Backend composes 1080p MP4 via FFmpeg.',
      C.amberStroke,
      C.amberFill
    );
    drawFlowStep(
      doc,
      44 + (sw2 + gap2) * 3,
      f3y,
      sw2,
      sh3,
      4,
      'Resumable API Upload',
      'Backend calls videos.insert?uploadType=resumable (1,600 units) & thumbnails.set (50 units) using publisher-scoped OAuth token.',
      C.redStroke,
      C.redFill
    );
    drawFlowStep(
      doc,
      44 + (sw2 + gap2) * 4,
      f3y,
      sw2,
      sh3,
      5,
      'Live Video & Cleanup',
      'Processing status verified; watch URL (youtube.com/watch?v=...) returned to user. Temporary raw video files auto-purged.',
      C.emeraldStroke,
      C.emeraldFill
    );
    for (let i = 0; i < 4; i++) {
      const ax = 44 + sw2 * (i + 1) + gap2 * i;
      drawArrow(doc, ax, f3y + sh3 / 2, ax + gap2, f3y + sh3 / 2, '', { color: C.slateStroke });
    }

    drawBox(doc, 28, 322, W - 56, 232, {
      fill: C.white,
      stroke: C.border,
      headerBg: C.emeraldStroke,
      headerHeight: 24,
      title: 'FLOW 4: Channel Disconnect, Google Revocation & Account Deletion (Complete Purge <= 7 Calendar Days)',
    });

    const f4y = 360;
    const sw4 = 176;
    const sh4 = 176;
    const gap4 = 22;
    drawFlowStep(
      doc,
      44,
      f4y,
      sw4,
      sh4,
      1,
      'User Triggers Removal',
      'User clicks "Disconnect" / "Disconnect All" in Channel Settings, OR revokes at myaccount.google.com/permissions, OR submits /user/account-deletion.',
      C.redStroke,
      C.redFill
    );
    drawFlowStep(
      doc,
      44 + (sw4 + gap4) * 1,
      f4y,
      sw4,
      sh4,
      2,
      'Local & Server Purge',
      'Client clears local channel profiles, tokens & cached broadcast history; invokes /api/composeVideo?action=disconnect_youtube.',
      C.indigoStroke,
      C.indigoFill
    );
    drawFlowStep(
      doc,
      44 + (sw4 + gap4) * 2,
      f4y,
      sw4,
      sh4,
      3,
      'OAuth Revoke & DB Wipe',
      'Server calls https://oauth2.googleapis.com/revoke and deletes ALL stored YouTube API Authorized Data (tokens, metadata, broadcast records) within <= 7 calendar days.',
      C.emeraldStroke,
      C.emeraldFill
    );
    drawFlowStep(
      doc,
      44 + (sw4 + gap4) * 3,
      f4y,
      sw4,
      sh4,
      4,
      'YouTube Data Disclosure',
      'Confirmation clearly informs user that deleting app data does NOT delete videos/data on YouTube; users must manage YouTube content directly on YouTube.',
      C.amberStroke,
      C.amberFill
    );
    for (let i = 0; i < 3; i++) {
      const ax = 44 + sw4 * (i + 1) + gap4 * i;
      drawArrow(doc, ax, f4y + sh4 / 2, ax + gap4, f4y + sh4 / 2, '', { color: C.slateStroke });
    }

    drawFooter(
      doc,
      W,
      H,
      'YouPress (Alfa New Gen Platforms) • User Flow Diagrams • Sections III.A.1, III.D.2 & III.E.4.g Compliant',
      'Page 2 of 2'
    );

    doc.end();
    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

/* ============================================================================
 * 3. STANDALONE WORKING YOUTUBE UPLOAD SCRIPT (Node.js ESM)
 * ============================================================================ */
const WORKING_UPLOAD_SCRIPT = `/**
 * YouPress — Complete Working YouTube Data API v3 Resumable Video & Thumbnail Upload Script
 * Runtime: Node.js 18+ (zero external dependencies; uses built-in fetch & fs)
 */

import fs from 'node:fs';
import path from 'node:path';

const ACCESS_TOKEN = process.env.YOUTUBE_ACCESS_TOKEN || '';
const VIDEO_FILE = process.env.VIDEO_FILE || '';
const THUMBNAIL_FILE = process.env.THUMBNAIL_FILE || '';
const VIDEO_TITLE = (process.env.VIDEO_TITLE || 'YouPress Broadcast Bulletin').slice(0, 100);
const VIDEO_DESCRIPTION = process.env.VIDEO_DESCRIPTION || 'Published via YouPress Broadcast Studio.';
const PRIVACY_STATUS = process.env.PRIVACY_STATUS || 'unlisted';

async function listPublisherChannels(accessToken) {
  const url = 'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true&maxResults=50';
  const resp = await fetch(url, { headers: { Authorization: \`Bearer \${accessToken}\` } });
  if (!resp.ok) throw new Error(\`channels.list failed (\${resp.status}): \${await resp.text()}\`);
  const data = await resp.json();
  return (data.items || []).map((ch) => ({
    channelId: ch.id,
    title: ch.snippet?.title,
    customUrl: ch.snippet?.customUrl,
    subscriberCount: ch.statistics?.subscriberCount,
  }));
}

async function uploadVideoResumable({ accessToken, videoBuffer, title, description, tags, privacyStatus }) {
  const metadata = {
    snippet: { title, description, tags, categoryId: '25' },
    status: { privacyStatus, selfDeclaredMadeForKids: false },
  };
  const initResp = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: \`Bearer \${accessToken}\`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(videoBuffer.length),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify(metadata),
    }
  );
  if (!initResp.ok) throw new Error(\`Resumable init failed (\${initResp.status}): \${await initResp.text()}\`);
  const uploadUrl = initResp.headers.get('location');
  if (!uploadUrl) throw new Error('Missing Location header in resumable upload response.');

  const uploadResp = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: \`Bearer \${accessToken}\`,
      'Content-Type': 'video/mp4',
      'Content-Length': String(videoBuffer.length),
    },
    body: videoBuffer,
  });
  if (!uploadResp.ok) throw new Error(\`Video upload failed (\${uploadResp.status}): \${await uploadResp.text()}\`);
  return uploadResp.json();
}

async function uploadCustomThumbnail({ accessToken, videoId, thumbnailBuffer }) {
  const thumbResp = await fetch(
    \`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=\${encodeURIComponent(videoId)}\`,
    {
      method: 'POST',
      headers: {
        Authorization: \`Bearer \${accessToken}\`,
        'Content-Type': 'image/jpeg',
        'Content-Length': String(thumbnailBuffer.length),
      },
      body: thumbnailBuffer,
    }
  );
  if (!thumbResp.ok) throw new Error(\`thumbnails.set failed (\${thumbResp.status}): \${await thumbResp.text()}\`);
  return thumbResp.json();
}

async function checkProcessingStatus({ accessToken, videoId }) {
  const statusResp = await fetch(
    \`https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id=\${encodeURIComponent(videoId)}\`,
    { headers: { Authorization: \`Bearer \${accessToken}\` } }
  );
  if (!statusResp.ok) throw new Error(\`videos.list failed (\${statusResp.status})\`);
  return statusResp.json();
}

async function main() {
  if (!ACCESS_TOKEN || !VIDEO_FILE) {
    console.error('Missing YOUTUBE_ACCESS_TOKEN or VIDEO_FILE environment variables.');
    process.exit(1);
  }
  const channels = await listPublisherChannels(ACCESS_TOKEN);
  console.log('Discovered channels:', channels);

  const videoBuffer = fs.readFileSync(path.resolve(VIDEO_FILE));
  const uploaded = await uploadVideoResumable({
    accessToken: ACCESS_TOKEN,
    videoBuffer,
    title: VIDEO_TITLE,
    description: VIDEO_DESCRIPTION,
    tags: ['BreakingNews', 'NewsBulletin', 'YouPress'],
    privacyStatus: PRIVACY_STATUS,
  });

  const videoId = uploaded.id;
  console.log(\`Uploaded video ID: \${videoId} -> https://www.youtube.com/watch?v=\${videoId}\`);

  if (THUMBNAIL_FILE && fs.existsSync(path.resolve(THUMBNAIL_FILE))) {
    const thumbnailBuffer = fs.readFileSync(path.resolve(THUMBNAIL_FILE));
    await uploadCustomThumbnail({ accessToken: ACCESS_TOKEN, videoId, thumbnailBuffer });
    console.log('Custom thumbnail attached.');
  }

  const status = await checkProcessingStatus({ accessToken: ACCESS_TOKEN, videoId });
  console.log('Processing status:', JSON.stringify(status.items?.[0] || {}, null, 2));
}

main().catch((err) => {
  console.error('Upload error:', err);
  process.exit(1);
});
`;

/* ============================================================================
 * 4. OTHER SUPPORTING MATERIALS PDF (2 Portrait A4 Pages, margin: 0)
 * ============================================================================ */
function buildSupportingMaterialsPdf() {
  const filePath = path.join(OUT_DIR, 'YouPress_Supporting_Materials.pdf');
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 0 });
    registerFonts(doc);
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    const W = 595.28;
    const H = 841.89;
    const CW = W - 72;

    // --- PAGE 1 ---
    doc.rect(0, 0, W, H).fill(C.bg);
    doc.rect(0, 0, W, 62).fill('#0F172A');
    doc.rect(0, 60, W, 2.5).fill('#2563EB');
    doc.font('SansBold').fontSize(13.5).fillColor('#FFFFFF').text('YouPress — YouTube API Services Supporting Materials', 36, 15, { lineBreak: false });
    doc
      .font('Sans')
      .fontSize(8.2)
      .fillColor('#CBD5E1')
      .text('Project ID: alfa-news-service-test-project  |  Project #: 970306052942  |  https://youpress.in', 36, 37, { lineBreak: false });

    let y = 78;
    doc.font('SansBold').fontSize(10.5).fillColor(C.ink).text('1. Application & Compliance Overview', 36, y, { lineBreak: false });
    y += 16;
    drawBox(doc, 36, y, CW, 146, { fill: C.blueFill, stroke: C.blueStroke });
    drawBullets(
      doc,
      46,
      y + 10,
      CW - 20,
      [
        'Application & Operator: YouPress (https://youpress.in), operated by Alfa New Gen Platforms (Hyderabad, India).',
        'Purpose: Multi-tenant digital newsroom and television broadcast studio enabling publishers to produce and publish daily news bulletins directly to their own YouTube channels.',
        'Requested Scopes: youtube.readonly and youtube.upload (plus openid, email, profile for sign-in).',
        'Terms of Service: https://youpress.in/terms (Section 4 links directly to https://www.youtube.com/t/terms and states binding user agreement).',
        'Privacy Policy: https://youpress.in/privacy (Sections 4, 6 & 7 comply with Google API Limited Use & <= 7 calendar days deletion of all YouTube API Authorized Data).',
        'Deletion Portal: https://youpress.in/user/account-deletion (clarifies app deletion does not delete videos stored on YouTube).',
      ],
      7.7,
      3.0
    );
    y += 160;

    doc.font('SansBold').fontSize(10.5).fillColor(C.ink).text('2. Daily Quota Calculation & Justification (200,000 Units/Day)', 36, y, { lineBreak: false });
    y += 16;
    drawBox(doc, 36, y, CW, 102, { fill: C.white, stroke: C.border });
    drawBullets(
      doc,
      46,
      y + 10,
      CW - 20,
      [
        'Channel Discovery (youtube.readonly — channels.list?part=snippet,statistics&mine=true): 1 unit per OAuth connection.',
        'Resumable Video Upload (youtube.upload — videos.insert): 1,600 units per publisher-initiated news bulletin.',
        'Custom Thumbnail Attachment (youtube.upload — thumbnails.set): 50 units per video.',
        'Processing Verification (youtube.readonly — videos.list): 1 unit per upload check.',
        'Total Cost Per Upload: ~1,652 units. Default 10,000 units/day allows only ~6 uploads total across all tenants. Requesting 200,000 units/day supports ~120 daily broadcasts across active publishing organizations.',
      ],
      7.7,
      2.8
    );
    y += 116;

    doc.font('SansBold').fontSize(10.5).fillColor(C.ink).text('3. Complete Working End-to-End Upload Script (Node.js)', 36, y, { lineBreak: false });
    y += 15;
    doc
      .font('Sans')
      .fontSize(7.8)
      .fillColor(C.muted)
      .text(
        'Note: Our verified Unlisted YouTube screencast demonstrating the complete UI flow (Login -> OAuth Consent -> Channel Picker -> Studio Publish -> Live Video on YouTube) is also provided in the Demo Video / Screencast field of this submission. Below is the complete, self-contained, runnable YouTube Data API v3 resumable upload script:',
        36,
        y,
        { width: CW, lineGap: 1.4 }
      );
    y += 34;

    const codeLines = WORKING_UPLOAD_SCRIPT.trim().split('\n');
    const lh = 7.6;
    const renderCodeBlock = (lines, startY, maxY) => {
      const maxLines = Math.floor((maxY - startY - 16) / lh);
      const slice = lines.slice(0, maxLines);
      const boxH = slice.length * lh + 16;
      doc.save();
      doc.roundedRect(36, startY, CW, boxH, 6).fill('#0F172A');
      let cy = startY + 8;
      doc.font('Mono').fontSize(5.9).fillColor('#E2E8F0');
      for (const line of slice) {
        doc.text(line, 44, cy, { width: CW - 16, lineBreak: false, ellipsis: true });
        cy += lh;
      }
      doc.restore();
      return { count: slice.length, boxH };
    };

    const p1Code = renderCodeBlock(codeLines, y, H - 38);
    drawFooter(doc, W, H, 'YouPress (Alfa New Gen Platforms) • Supporting Materials', 'Page 1 of 2');

    // --- PAGE 2 ---
    doc.addPage({ size: 'A4', layout: 'portrait', margin: 0 });
    doc.rect(0, 0, W, H).fill(C.bg);
    doc.rect(0, 0, W, 44).fill('#0F172A');
    doc.rect(0, 42, W, 2.5).fill('#2563EB');
    doc.font('SansBold').fontSize(11.5).fillColor('#FFFFFF').text('YouPress — Complete Working Upload Script (Continued)', 36, 15, { lineBreak: false });

    const remLines = codeLines.slice(p1Code.count);
    const p2Code = renderCodeBlock(remLines, 56, H - 155);
    if (p1Code.count + p2Code.count < codeLines.length) {
      throw new Error(`Script truncated: rendered ${p1Code.count + p2Code.count}/${codeLines.length} lines`);
    }
    const box4Y = 56 + p2Code.boxH + 14;

    drawBox(doc, 36, box4Y, CW, 104, { fill: C.emeraldFill, stroke: C.emeraldStroke });
    doc
      .font('SansBold')
      .fontSize(9.0)
      .fillColor(C.emeraldText)
      .text('4. Stored Data Purge & Token Revocation Verification (Sections III.D.2 & III.E.4.g)', 46, box4Y + 10, { lineBreak: false });
    drawBullets(
      doc,
      46,
      box4Y + 26,
      CW - 20,
      [
        'Disconnecting a channel in Settings invokes POST /api/composeVideo?action=disconnect_youtube.',
        'Server revokes OAuth tokens via https://oauth2.googleapis.com/revoke and deletes ALL stored YouTube API Authorized Data (youtube_server_tokens & youtube_broadcasts) within <= 7 calendar days.',
        'Account deletion requests (/user/account-deletion) clear both browser storage and server-stored YouTube API data.',
        'Disclosures clarify that deleting data stored by YouPress does not affect or delete videos/data stored on YouTube.',
      ],
      7.5,
      2.8
    );

    drawFooter(doc, W, H, 'YouPress (Alfa New Gen Platforms) • Supporting Materials', 'Page 2 of 2');

    doc.end();
    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

async function main() {
  const archPdf = await buildArchitecturePdf();
  const flowPdf = await buildUserFlowPdf();
  const suppPdf = await buildSupportingMaterialsPdf();
  const scriptPath = path.join(OUT_DIR, 'youpress_youtube_upload_script.mjs');
  fs.writeFileSync(scriptPath, WORKING_UPLOAD_SCRIPT, 'utf8');

  console.log('Generated files:');
  for (const p of [archPdf, flowPdf, suppPdf, scriptPath]) {
    console.log(' -', p, `(${fs.statSync(p).size} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
