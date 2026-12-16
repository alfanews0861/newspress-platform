/**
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
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!resp.ok) throw new Error(`channels.list failed (${resp.status}): ${await resp.text()}`);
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
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(videoBuffer.length),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify(metadata),
    }
  );
  if (!initResp.ok) throw new Error(`Resumable init failed (${initResp.status}): ${await initResp.text()}`);
  const uploadUrl = initResp.headers.get('location');
  if (!uploadUrl) throw new Error('Missing Location header in resumable upload response.');

  const uploadResp = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'video/mp4',
      'Content-Length': String(videoBuffer.length),
    },
    body: videoBuffer,
  });
  if (!uploadResp.ok) throw new Error(`Video upload failed (${uploadResp.status}): ${await uploadResp.text()}`);
  return uploadResp.json();
}

async function uploadCustomThumbnail({ accessToken, videoId, thumbnailBuffer }) {
  const thumbResp = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'image/jpeg',
        'Content-Length': String(thumbnailBuffer.length),
      },
      body: thumbnailBuffer,
    }
  );
  if (!thumbResp.ok) throw new Error(`thumbnails.set failed (${thumbResp.status}): ${await thumbResp.text()}`);
  return thumbResp.json();
}

async function checkProcessingStatus({ accessToken, videoId }) {
  const statusResp = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id=${encodeURIComponent(videoId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!statusResp.ok) throw new Error(`videos.list failed (${statusResp.status})`);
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
  console.log(`Uploaded video ID: ${videoId} -> https://www.youtube.com/watch?v=${videoId}`);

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
