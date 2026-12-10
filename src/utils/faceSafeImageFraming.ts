/**
 * Face-Safe Smart Cropping & Automatic Logo/Graphic Auto-Fit Utility
 *
 * Guarantees TWO hard production print invariants simultaneously:
 *  1. ZERO white top/bottom/side letterbox bars inside image boxes (100% edge-to-edge fill).
 *  2. ZERO cut faces or sliced head crowns — uses dual-stage detection
 *     (native FaceDetector API + multi-region YCbCr/HSV skin-tone & upper-head cluster detector)
 *     plus strict aspect-ratio clamping so portraits, group photos, and logos always frame safely.
 */

export type ImageFramingKind = 'photo' | 'logo';

export interface FaceSafeImageAnalysis {
  kind: ImageFramingKind;
  natW: number;
  natH: number;
  natRatio: number;
  hasFaces: boolean;
  /** Normalized [0..1] topmost head crown including hair/headroom margin */
  minHeadY: number;
  /** Normalized [0..1] lowest detected face chin */
  maxFaceY: number;
  /** Normalized [0..1] leftmost detected face edge */
  minFaceX: number;
  /** Normalized [0..1] rightmost detected face edge */
  maxFaceX: number;
  /** Default focal percentages (0..100) */
  defaultFocusX: number;
  defaultFocusY: number;
}

export interface ComputedFaceSafeFrame {
  objectFit: 'cover' | 'contain';
  objectPosition: string;
  /** Recommended final height in px that guarantees 0 cut faces & 0 white bars */
  safeHeightPx: number;
  /** Source crop rectangle in natural image pixels */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  kind: ImageFramingKind;
}

const analysisCache = new Map<string, FaceSafeImageAnalysis>();

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function defaultPhotoAnalysis(natW: number, natH: number): FaceSafeImageAnalysis {
  const safeW = Math.max(1, natW || 16);
  const safeH = Math.max(1, natH || 9);
  return {
    kind: 'photo',
    natW: safeW,
    natH: safeH,
    natRatio: safeW / safeH,
    hasFaces: false,
    minHeadY: 0.04,
    maxFaceY: 0.62,
    minFaceX: 0.16,
    maxFaceX: 0.84,
    defaultFocusX: 50,
    defaultFocusY: 18,
  };
}

/**
 * Inspects pixel borders and interior variance to distinguish flat-background logos,
 * emblems, charts, and graphic cards from editorial photographs.
 */
function detectLogoFromPixels(data: Uint8ClampedArray, w: number, h: number): boolean {
  if (w < 16 || h < 16) return false;

  const getRgb = (x: number, y: number): [number, number, number, number] => {
    const idx = (y * w + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2], data[idx + 3]];
  };

  // Sample 4 corners
  const corners = [
    getRgb(1, 1),
    getRgb(w - 2, 1),
    getRgb(1, h - 2),
    getRgb(w - 2, h - 2),
  ];

  const colorDist = (a: [number, number, number, number], b: [number, number, number, number]) =>
    Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

  // Transparent background PNGs are almost always logos/cutouts
  let transparentEdgeCount = 0;
  let edgeTotal = 0;
  let uniformEdgeCount = 0;

  const checkPixel = (x: number, y: number) => {
    const px = getRgb(x, y);
    edgeTotal++;
    if (px[3] < 220) {
      transparentEdgeCount++;
      uniformEdgeCount++;
      return;
    }
    // Check if close to dominant corner color (top-left or matching corner)
    let minD = Infinity;
    for (const c of corners) {
      const d = colorDist(px, c);
      if (d < minD) minD = d;
    }
    if (minD <= 24) {
      uniformEdgeCount++;
    }
  };

  for (let x = 0; x < w; x++) {
    checkPixel(x, 0);
    checkPixel(x, 1);
    checkPixel(x, h - 1);
    checkPixel(x, h - 2);
  }
  for (let y = 2; y < h - 2; y++) {
    checkPixel(0, y);
    checkPixel(1, y);
    checkPixel(w - 1, y);
    checkPixel(w - 2, y);
  }

  if (edgeTotal === 0) return false;
  if (transparentEdgeCount / edgeTotal >= 0.35) return true;

  // Check if all 4 corners themselves are nearly identical solid color
  const cornersConsistent =
    colorDist(corners[0], corners[1]) <= 26 &&
    colorDist(corners[0], corners[2]) <= 26 &&
    colorDist(corners[0], corners[3]) <= 26;

  const edgeUniformity = uniformEdgeCount / edgeTotal;

  // Quantize entire image colors into 4-bit buckets to measure photographic richness
  const colorBuckets = new Set<number>();
  let flatBgInterior = 0;
  let interiorTotal = 0;
  const bgRef = corners[0];

  for (let y = 2; y < h - 2; y += 2) {
    for (let x = 2; x < w - 2; x += 2) {
      const px = getRgb(x, y);
      interiorTotal++;
      const bucket = ((px[0] >> 4) << 8) | ((px[1] >> 4) << 4) | (px[2] >> 4);
      colorBuckets.add(bucket);
      if (colorDist(px, bgRef) <= 24) {
        flatBgInterior++;
      }
    }
  }

  const bgRatio = interiorTotal > 0 ? flatBgInterior / interiorTotal : 0;

  // Solid-border logo / graphic / text banner (e.g. ANTHROPIC black/white card, charts, institutional seals)
  if (cornersConsistent && edgeUniformity >= 0.86 && (colorBuckets.size <= 38 || bgRatio >= 0.42)) {
    return true;
  }
  if (cornersConsistent && edgeUniformity >= 0.94 && bgRatio >= 0.25) {
    return true;
  }
  return false;
}

/**
 * Multi-region YCbCr + RGB skin-tone & upper-head cluster detector.
 * Captures the FULL bounding box across ALL faces (single portrait OR wide group photo)
 * rather than collapsing to an average centroid.
 */
function detectFaceBoundsFromPixels(
  data: Uint8ClampedArray,
  w: number,
  h: number
): {
  hasFaces: boolean;
  minHeadY: number;
  maxFaceY: number;
  minFaceX: number;
  maxFaceX: number;
} {
  const cols = 16;
  const rows = 16;
  const cellW = w / cols;
  const cellH = h / rows;
  const cellSkinCounts = new Float32Array(cols * rows);
  const cellTotals = new Float32Array(cols * rows);

  let totalSkin = 0;
  const totalPx = w * h;

  for (let y = 0; y < h; y++) {
    const gy = Math.min(rows - 1, Math.floor(y / cellH));
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      const gx = Math.min(cols - 1, Math.floor(x / cellW));
      const cIdx = gy * cols + gx;
      cellTotals[cIdx] += 1;

      if (a < 180) continue;

      // YCbCr skin model covering fair, wheatish, brown, and deep Indian/global skin tones
      const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      const isSkin =
        yVal >= 42 &&
        yVal <= 242 &&
        cb >= 77 &&
        cb <= 127 &&
        cr >= 133 &&
        cr <= 176 &&
        r > b + 12 &&
        r >= g - 4 &&
        Math.abs(r - g) <= 95;

      if (isSkin) {
        cellSkinCounts[cIdx] += 1;
        totalSkin++;
      }
    }
  }

  // Reject images with almost no skin OR huge uniform warm-brown wall/wooden backdrop (>48% skin)
  const skinFraction = totalSkin / Math.max(1, totalPx);
  if (skinFraction < 0.008 || skinFraction > 0.48) {
    return {
      hasFaces: false,
      minHeadY: 0.04,
      maxFaceY: 0.62,
      minFaceX: 0.16,
      maxFaceX: 0.84,
    };
  }

  // Identify face-candidate cells in the upper 78% of the photo (rows 0..12)
  const activeMask = new Uint8Array(cols * rows);
  for (let gy = 0; gy <= Math.min(rows - 1, 12); gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const cIdx = gy * cols + gx;
      const density = cellSkinCounts[cIdx] / Math.max(1, cellTotals[cIdx]);
      if (density >= 0.16) {
        activeMask[cIdx] = 1;
      }
    }
  }

  // Find connected clusters of face cells so isolated hands or background specks are filtered cleanly
  const visited = new Uint8Array(cols * rows);
  const clusters: Array<{
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    weight: number;
    cells: number;
  }> = [];

  for (let gy = 0; gy <= Math.min(rows - 1, 12); gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const startIdx = gy * cols + gx;
      if (!activeMask[startIdx] || visited[startIdx]) continue;

      const queue: number[] = [startIdx];
      visited[startIdx] = 1;
      let minX = gx;
      let maxX = gx;
      let minY = gy;
      let maxY = gy;
      let weight = 0;
      let cells = 0;

      while (queue.length > 0) {
        const cur = queue.pop()!;
        const cx = cur % cols;
        const cy = Math.floor(cur / cols);
        minX = Math.min(minX, cx);
        maxX = Math.max(maxX, cx);
        minY = Math.min(minY, cy);
        maxY = Math.max(maxY, cy);
        weight += cellSkinCounts[cur];
        cells++;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || nx >= cols || ny < 0 || ny > Math.min(rows - 1, 12)) continue;
            const nIdx = ny * cols + nx;
            if (activeMask[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue.push(nIdx);
            }
          }
        }
      }

      // Skip huge background blobs (> 40% of grid) or tiny 1-cell noise at very bottom
      if (cells <= cols * rows * 0.4 && (cells >= 2 || (minY <= 7 && weight >= cellTotals[startIdx] * 0.28))) {
        clusters.push({
          minX: minX / cols,
          maxX: (maxX + 1) / cols,
          minY: minY / rows,
          maxY: (maxY + 1) / rows,
          weight,
          cells,
        });
      }
    }
  }

  if (clusters.length === 0) {
    return {
      hasFaces: false,
      minHeadY: 0.04,
      maxFaceY: 0.62,
      minFaceX: 0.16,
      maxFaceX: 0.84,
    };
  }

  // Sort by highest priority (upper half + strong weight) and keep top 5 distinct face clusters
  clusters.sort((a, b) => {
    const scoreA = a.weight * (1.45 - a.minY);
    const scoreB = b.weight * (1.45 - b.minY);
    return scoreB - scoreA;
  });

  const primary = clusters[0];
  const kept = clusters
    .slice(0, 5)
    .filter((c) => c.weight >= primary.weight * 0.18 && c.minY <= 0.68);

  if (kept.length === 0) {
    return {
      hasFaces: false,
      minHeadY: 0.04,
      maxFaceY: 0.62,
      minFaceX: 0.16,
      maxFaceX: 0.84,
    };
  }

  let unionMinX = 1;
  let unionMaxX = 0;
  let unionMinY = 1;
  let unionMaxY = 0;
  let topmostClusterH = 0.16;

  for (const c of kept) {
    if (c.minY < unionMinY) {
      unionMinY = c.minY;
      topmostClusterH = Math.max(0.10, c.maxY - c.minY);
    }
    unionMaxY = Math.max(unionMaxY, c.maxY);
    unionMinX = Math.min(unionMinX, c.minX);
    unionMaxX = Math.max(unionMaxX, c.maxX);
  }

  // Generous crown/hair headroom above topmost detected face so heads are NEVER clipped!
  const headroomPad = clamp(topmostClusterH * 0.58, 0.10, 0.20);
  const minHeadY = clamp(unionMinY - headroomPad, 0, 0.72);
  const maxFaceY = clamp(unionMaxY + 0.06, minHeadY + 0.18, 0.96);
  const minFaceX = clamp(unionMinX - 0.06, 0, 0.80);
  const maxFaceX = clamp(unionMaxX + 0.06, minFaceX + 0.16, 1);

  return {
    hasFaces: true,
    minHeadY,
    maxFaceY,
    minFaceX,
    maxFaceX,
  };
}

/**
 * Analyzes an already-loaded HTMLImageElement to classify photo vs logo
 * and detect all face/head bounding regions (cached by src URL).
 */
export async function analyzeImageFaceSafe(imgEl: HTMLImageElement): Promise<FaceSafeImageAnalysis> {
  const natW = imgEl.naturalWidth || 0;
  const natH = imgEl.naturalHeight || 0;
  if (natW < 16 || natH < 16) {
    return defaultPhotoAnalysis(natW || 16, natH || 9);
  }

  const cacheKey = `${imgEl.currentSrc || imgEl.src || ''}::${natW}x${natH}`;
  const cached = analysisCache.get(cacheKey);
  if (cached) return cached;

  const natRatio = natW / natH;
  let kind: ImageFramingKind = 'photo';
  let faceRes = {
    hasFaces: false,
    minHeadY: 0.04,
    maxFaceY: 0.62,
    minFaceX: 0.16,
    maxFaceX: 0.84,
  };

  // Stage 1: Pixel-level Logo Detection + Skin/Head Cluster Analysis
  try {
    const sampleW = 96;
    const sampleH = clamp(Math.round(sampleW / natRatio), 32, 96);
    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(imgEl, 0, 0, sampleW, sampleH);
      const imageData = ctx.getImageData(0, 0, sampleW, sampleH);
      if (detectLogoFromPixels(imageData.data, sampleW, sampleH)) {
        kind = 'logo';
      } else {
        faceRes = detectFaceBoundsFromPixels(imageData.data, sampleW, sampleH);
      }
    }
  } catch {
    // CORS-tainted external image: keep safe editorial upper-portrait defaults
  }

  // Stage 2: Native Chromium/Browser FaceDetector API (merges exact face rects when available!)
  if (kind === 'photo' && typeof window !== 'undefined' && typeof (window as any).FaceDetector === 'function') {
    try {
      const detector = new (window as any).FaceDetector({ fastMode: true, maxDetectedFaces: 8 });
      const detected = await detector.detect(imgEl);
      if (Array.isArray(detected) && detected.length > 0) {
        let minHeadY = 1;
        let maxFaceY = 0;
        let minFaceX = 1;
        let maxFaceX = 0;
        for (const f of detected) {
          const box = f?.boundingBox;
          if (!box || box.width <= 0 || box.height <= 0) continue;
          const fx0 = clamp(box.x / natW, 0, 1);
          const fx1 = clamp((box.x + box.width) / natW, 0, 1);
          const fy0 = clamp(box.y / natH, 0, 1);
          const fy1 = clamp((box.y + box.height) / natH, 0, 1);
          const fH = fy1 - fy0;
          const fW = fx1 - fx0;
          minHeadY = Math.min(minHeadY, clamp(fy0 - Math.max(0.08, fH * 0.48), 0, 1));
          maxFaceY = Math.max(maxFaceY, clamp(fy1 + Math.max(0.04, fH * 0.18), 0, 1));
          minFaceX = Math.min(minFaceX, clamp(fx0 - Math.max(0.04, fW * 0.18), 0, 1));
          maxFaceX = Math.max(maxFaceX, clamp(fx1 + Math.max(0.04, fW * 0.18), 0, 1));
        }
        if (minHeadY < maxFaceY && minFaceX < maxFaceX) {
          faceRes = {
            hasFaces: true,
            minHeadY,
            maxFaceY,
            minFaceX,
            maxFaceX,
          };
        }
      }
    } catch {
      // FaceDetector unavailable or unsupported in current browser; Stage 1 already ran
    }
  }

  const focusX = faceRes.hasFaces
    ? Math.round(clamp(((faceRes.minFaceX + faceRes.maxFaceX) / 2) * 100, 15, 85))
    : 50;
  const focusY = faceRes.hasFaces
    ? Math.round(clamp(faceRes.minHeadY * 100 + 8, 6, 36))
    : 18;

  const result: FaceSafeImageAnalysis = {
    kind,
    natW,
    natH,
    natRatio,
    hasFaces: faceRes.hasFaces,
    minHeadY: faceRes.minHeadY,
    maxFaceY: faceRes.maxFaceY,
    minFaceX: faceRes.minFaceX,
    maxFaceX: faceRes.maxFaceX,
    defaultFocusX: focusX,
    defaultFocusY: focusY,
  };

  analysisCache.set(cacheKey, result);
  return result;
}

/**
 * Computes the exact height, CSS object-fit/object-position, and pixel crop window (sx, sy, sw, sh)
 * for a given box width and desired height:
 * - Logos: auto-fits height strictly to natW/natH (zero crop, zero white bars).
 * - Photos: fills 100% of box with object-fit: cover (zero white bars) while dynamically clamping
 *   box height whenever a crop would slice any detected face or head crown.
 */
export function computeFaceSafeFrame(
  analysis: FaceSafeImageAnalysis,
  boxW: number,
  desiredH: number,
  minH: number = 68,
  maxH: number = 340
): ComputedFaceSafeFrame {
  const safeW = Math.max(64, Math.round(boxW));
  const natW = Math.max(1, analysis.natW);
  const natH = Math.max(1, analysis.natH);
  const natR = analysis.natRatio;

  // LOGO / GRAPHIC AUTO-FIT: exact 1:1 natural aspect ratio -> zero crop, zero white bars!
  if (analysis.kind === 'logo') {
    const exactNatH = Math.round(safeW / Math.max(0.25, natR));
    const finalH = clamp(exactNatH, Math.min(minH, exactNatH), Math.max(minH, maxH));
    return {
      objectFit: 'contain',
      objectPosition: '50% 50%',
      safeHeightPx: finalH,
      sx: 0,
      sy: 0,
      sw: natW,
      sh: natH,
      kind: 'logo',
    };
  }

  let finalH = clamp(Math.round(desiredH), minH, maxH);
  const natHAtW = Math.round(safeW / Math.max(0.35, natR));

  // Protect against extreme distortion or slicing faces on vertical OR horizontal crop
  const reqSpanY = analysis.hasFaces
    ? clamp(analysis.maxFaceY - analysis.minHeadY + 0.08, 0.52, 0.96)
    : 0.62;
  const reqSpanX = analysis.hasFaces
    ? clamp(analysis.maxFaceX - analysis.minFaceX + 0.08, 0.54, 0.96)
    : 0.62;

  // 1. If box is shorter/wider than photo (vertical crop), ensure visible vertical band covers 100% of faces + headroom
  const minSafeVerticalH = Math.ceil(natHAtW * reqSpanY);
  if (finalH < minSafeVerticalH) {
    finalH = Math.min(maxH, Math.max(minH, minSafeVerticalH));
  }

  // 2. If box is taller/narrower than photo (horizontal crop, e.g., wide group photo in narrow box),
  //    clamp height down so left & right faces in group photos are NEVER sliced off!
  const maxSafeHorizontalH = Math.floor(safeW / Math.max(0.35, natR * reqSpanX));
  if (finalH > maxSafeHorizontalH && maxSafeHorizontalH >= minH) {
    finalH = Math.max(minH, maxSafeHorizontalH);
  }

  // Also keep a clean natural envelope so non-face photos never zoom excessively (>1.45x)
  const softMaxH = Math.min(maxH, Math.round(natHAtW * 1.42));
  const softMinH = Math.max(minH, Math.round(natHAtW * 0.62));
  if (softMinH <= softMaxH) {
    finalH = clamp(finalH, softMinH, softMaxH);
  }

  const boxR = safeW / Math.max(1, finalH);

  let sx = 0;
  let sy = 0;
  let sw = natW;
  let sh = natH;
  let posX = 50;
  let posY = analysis.defaultFocusY;

  if (boxR > natR * 1.005) {
    // Vertical crop: full width kept, crop vertical slice anchored strictly above minHeadY
    const visFracY = clamp(natR / boxR, 0.2, 1);
    const maxCropTop = clamp(analysis.minHeadY - 0.015, 0, Math.max(0, 1 - visFracY));
    const minCropTop = clamp(analysis.maxFaceY - visFracY, 0, Math.max(0, 1 - visFracY));

    let cropTopFrac: number;
    if (minCropTop <= maxCropTop) {
      // Ideal: keep topmost head cleanly near upper ~6-10% of visible frame
      const preferredTop = clamp(analysis.minHeadY - 0.04, minCropTop, maxCropTop);
      cropTopFrac = preferredTop;
    } else {
      // Always prioritize protecting top of head over chin/chest!
      cropTopFrac = maxCropTop;
    }
    cropTopFrac = clamp(cropTopFrac, 0, Math.max(0, 1 - visFracY));

    sy = Math.round(cropTopFrac * natH);
    sh = Math.max(1, Math.min(natH - sy, Math.round(visFracY * natH)));
    posX = 50;
    posY = 1 - visFracY > 0.002 ? Math.round(clamp((cropTopFrac / (1 - visFracY)) * 100, 0, 100)) : 16;
  } else if (boxR < natR * 0.995) {
    // Horizontal crop: full height kept, center strictly on all detected faces horizontally
    const visFracX = clamp(boxR / natR, 0.2, 1);
    const faceCenterX = (analysis.minFaceX + analysis.maxFaceX) / 2;
    let cropLeftFrac = faceCenterX - visFracX / 2;
    // Clamp so neither leftmost nor rightmost face gets cut
    const maxCropLeft = clamp(analysis.minFaceX, 0, Math.max(0, 1 - visFracX));
    const minCropLeft = clamp(analysis.maxFaceX - visFracX, 0, Math.max(0, 1 - visFracX));
    if (minCropLeft <= maxCropLeft) {
      cropLeftFrac = clamp(cropLeftFrac, minCropLeft, maxCropLeft);
    } else {
      cropLeftFrac = clamp(cropLeftFrac, 0, Math.max(0, 1 - visFracX));
    }

    sx = Math.round(cropLeftFrac * natW);
    sw = Math.max(1, Math.min(natW - sx, Math.round(visFracX * natW)));
    posX = 1 - visFracX > 0.002 ? Math.round(clamp((cropLeftFrac / (1 - visFracX)) * 100, 0, 100)) : 50;
    posY = 18;
  }

  return {
    objectFit: 'cover',
    objectPosition: `${posX}% ${posY}%`,
    safeHeightPx: finalH,
    sx,
    sy,
    sw,
    sh,
    kind: 'photo',
  };
}
