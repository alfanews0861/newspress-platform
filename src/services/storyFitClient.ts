/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client helper for automatic, fact-preserving server-side story column fitting.
 * Invoked silently during layout composition so short trailing stories above
 * bottom white spaces expand naturally with verified source-grounded prose before
 * deterministic bottom-flush sealing runs.
 */

import type { NewspaperPage, PageGrid } from '../types/edition';
import { authFetch } from '../utils/authFetch';
import {
  analyzePageBottomFlush,
  findUnderfilledStoryBlocks,
  resolvePageVerticalBounds,
} from './bottomFlushSolver';
import { getLockedBodyTypography } from '../config/newspaperDesignStandards';
import { detectIndicScript } from '../utils/newspaperTypographyEngine';

const clientExpansionCache = new Map<string, string[]>();

export async function requestFactPreservingStoryExpansion(params: {
  headline: string;
  leadParagraph?: string;
  bodyContent: string;
  neededWords: number;
  language: string;
  timeoutMs?: number;
}): Promise<string[]> {
  if (typeof window === 'undefined') return [];
  const headline = String(params.headline || '').trim();
  const bodyContent = String(params.bodyContent || '').trim();
  if (!headline && !bodyContent) return [];

  const neededWords = Math.max(20, Math.min(160, Math.round(params.neededWords || 55)));
  const language = String(params.language || 'en').toLowerCase().slice(0, 2);
  const cacheKey = `${language}::${neededWords}::${headline.slice(0, 80)}::${bodyContent.slice(0, 140)}`;
  const cached = clientExpansionCache.get(cacheKey);
  if (cached) return cached;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), Math.max(2500, params.timeoutMs || 6500));

  try {
    const resp = await authFetch('/api/newspaper/expand-story-fit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        headline: headline.slice(0, 300),
        leadParagraph: String(params.leadParagraph || '').slice(0, 1200),
        bodyContent: bodyContent.slice(0, 5000),
        neededWords,
        language,
      }),
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    const sentences = Array.isArray(data?.sentences)
      ? data.sentences.map((s: unknown) => String(s || '').trim()).filter((s: string) => s.length > 14)
      : [];
    if (sentences.length > 0) {
      clientExpansionCache.set(cacheKey, sentences);
    }
    return sentences;
  } catch {
    return [];
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Silently expands short trailing stories above bottom blank pockets (>= 42px)
 * via the authenticated server endpoint. Always fails open so layout generation
 * continues instantly into deterministic bottom-flush convergence.
 */
export async function autoExpandTrailingStoriesViaServer(params: {
  pages: NewspaperPage[];
  grid: PageGrid;
  brandLanguage?: string;
  paperFormat?: string;
  headerHeightMm?: number;
  maxStories?: number;
}): Promise<{ pages: NewspaperPage[]; expandedCount: number }> {
  if (typeof window === 'undefined' || params.pages.length === 0) {
    return { pages: params.pages, expandedCount: 0 };
  }

  const {
    grid,
    brandLanguage = 'en',
    paperFormat = 'broadsheet',
    headerHeightMm,
    maxStories = 6,
  } = params;

  const clonedPages: NewspaperPage[] = params.pages.map((p) => ({
    ...p,
    blocks: (p.blocks || []).map((b) => ({ ...b })),
  }));

  type Job = { block: NewspaperPage['blocks'][number]; gapPx: number; neededWords: number; lang: string; expandBoxHeight: boolean };
  const jobs: Job[] = [];
  const seen = new Set<NewspaperPage['blocks'][number]>();

  for (let i = 0; i < clonedPages.length; i++) {
    const pg = clonedPages[i];
    const vb = resolvePageVerticalBounds({
      grid,
      pageNumber: pg.pageNumber || i + 1,
      totalPages: clonedPages.length,
      paperFormat,
      headerHeightMm,
    });
    const status = analyzePageBottomFlush({
      grid,
      blocks: pg.blocks || [],
      adPlacements: pg.adPlacements || [],
      fillerPlacements: pg.fillerPlacements || [],
      startY: vb.startY,
      endY: vb.endY,
      tolerancePx: 12,
    });
    if (status.bottomFlushPassed) continue;

    for (const pk of status.unsealedBottomPockets) {
      if (!pk.isBottomEdge || pk.height < 42 || pk.height > 260) continue;
      const above = (pg.blocks || []).filter(
        (b) =>
          !b.locked &&
          !b.continuedOnPage &&
          Math.abs(b.y + b.height - pk.top) <= 22 &&
          b.x >= pk.x - 4 &&
          b.x + b.width <= pk.x + pk.width + 4 &&
          (b.articleTitle || '').trim().length > 4
      );
      if (above.length !== 1) continue;
      const target = above[0];
      const lang = detectIndicScript(`${target.articleTitle || ''} ${target.bodyContent || ''}`, brandLanguage);
      const typo = getLockedBodyTypography(lang as any);
      const isIndic = lang !== 'en';
      const cols = Math.max(1, target.columnSpan || 1);
      const colW = Math.max(66, (target.width - (cols - 1) * 12) / cols);
      const linesAdded = Math.max(2, Math.floor(pk.height / (typo.fontSizePx * typo.lineHeight)));
      const wordsPerLine = Math.max(3, Math.floor(colW / (typo.fontSizePx * (isIndic ? 3.2 : 2.6))));
      const neededWords = Math.max(24, Math.min(130, linesAdded * cols * wordsPerLine));
      seen.add(target);
      jobs.push({ block: target, gapPx: pk.height, neededWords, lang, expandBoxHeight: true });
    }
  }

  // Also detect stretched/under-filled story boxes whose outer edges already reach endY
  const underfilled = findUnderfilledStoryBlocks({
    pages: clonedPages,
    grid,
    brandLanguage,
    paperFormat,
    minBlankPx: 46,
  });
  for (const uf of underfilled) {
    if (seen.has(uf.block)) continue;
    seen.add(uf.block);
    jobs.push({
      block: uf.block,
      gapPx: uf.internalGapPx,
      neededWords: uf.neededWords,
      lang: uf.script,
      expandBoxHeight: false,
    });
  }

  if (jobs.length === 0) {
    return { pages: clonedPages, expandedCount: 0 };
  }

  const batch = jobs.slice(0, Math.max(maxStories, 12));

  let expandedCount = 0;
  for (let start = 0; start < batch.length; start += 6) {
    const chunk = batch.slice(start, start + 6);
    await Promise.all(
      chunk.map(async (job) => {
        const sentences = await requestFactPreservingStoryExpansion({
          headline: job.block.articleTitle || '',
          leadParagraph: job.block.leadParagraph || '',
          bodyContent: job.block.bodyContent || '',
          neededWords: job.neededWords,
          language: job.lang,
          timeoutMs: 6500,
        });
        if (sentences.length > 0) {
          const cur = String(job.block.bodyContent || '').trim();
          job.block.bodyContent = cur ? `${cur}\n\n${sentences.join(' ')}` : sentences.join(' ');
          if (job.expandBoxHeight) {
            job.block.height = Math.round(job.block.height + job.gapPx);
          }
          expandedCount++;
        }
      })
    );
  }

  return { pages: clonedPages, expandedCount };
}
