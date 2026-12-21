/**
 * Recursive, idempotent Cloud Firestore migration utility (Firestore v1 REST API).
 * Preserves 100% exact native Firestore field types (timestamps, integers, doubles,
 * geopoints, bytes, maps, arrays, nulls, and remapped document references).
 *
 * Usage (Windows PowerShell):
 *   $env:FIRESTORE_ACCESS_TOKEN = (gcloud auth print-access-token).Trim()
 *   node scripts/migrate-firestore-to-default.mjs --source=<legacy-db-id> --recent-days=2 --dry-run
 *   node scripts/migrate-firestore-to-default.mjs --source=<legacy-db-id> --recent-days=2
 *   node scripts/migrate-firestore-to-default.mjs --source=<legacy-db-id> --recent-days=2 --verify
 */

const RECENT_FILTER_FIELD_BY_COLLECTION = {
  news: 'updatedAt',
  marketplaceListings: 'publishedAt',
  wireDedupeIndex: 'publishedAt',
  wireScraperRuns: 'startedAt',
};

const SKIP_SUBCOL_CHECK = new Set(['wireDedupeIndex', 'wireScraperRuns', 'marketplaceListings']);

function parseArgs(argv) {
  const opts = {
    project: 'alfa-news-service-test-project',
    source: '',
    dryRun: false,
    overwrite: false,
    verify: false,
    batchSize: 200,
    recentDays: 0,
  };
  for (const arg of argv) {
    if (arg.startsWith('--project=')) opts.project = arg.slice('--project='.length).trim();
    else if (arg.startsWith('--source=')) opts.source = arg.slice('--source='.length).trim();
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--overwrite') opts.overwrite = true;
    else if (arg === '--verify') opts.verify = true;
    else if (arg.startsWith('--recent-days=')) {
      const d = Number(arg.slice('--recent-days='.length));
      if (Number.isFinite(d) && d > 0) opts.recentDays = d;
    } else if (arg.startsWith('--batch=')) {
      const n = Number(arg.slice('--batch='.length));
      if (Number.isFinite(n) && n >= 1 && n <= 400) opts.batchSize = Math.floor(n);
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const token = (process.env.FIRESTORE_ACCESS_TOKEN || '').trim();
if (!token) {
  console.error('Error: Set FIRESTORE_ACCESS_TOKEN using: (gcloud auth print-access-token).Trim()');
  process.exit(1);
}
if (!opts.source || opts.source === '(default)') {
  console.error('Error: --source=<legacy-db-id> is required and must not be "(default)".');
  process.exit(1);
}

const sourceRoot = `projects/${opts.project}/databases/${opts.source}/documents`;
const targetRoot = `projects/${opts.project}/databases/(default)/documents`;
const sourcePrefix = `/databases/${opts.source}/documents/`;
const targetPrefix = `/databases/(default)/documents/`;
const BASE_URL = 'https://firestore.googleapis.com/v1';

const cutoffIso =
  opts.recentDays > 0
    ? new Date(Date.now() - opts.recentDays * 24 * 60 * 60 * 1000).toISOString()
    : '';

async function fsRequest(method, url, body = undefined, label = url, maxAttempts = 5) {
  let attempt = 0;
  while (true) {
    attempt += 1;
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.ok) {
      const text = await res.text();
      return text ? JSON.parse(text) : {};
    }
    const errText = await res.text();
    const retryable = res.status === 429 || res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504;
    if (attempt < maxAttempts && retryable) {
      const waitMs = Math.min(15000, 600 * Math.pow(2, attempt - 1));
      console.warn(`  [retry ${attempt}/${maxAttempts}] ${label} HTTP ${res.status} (waiting ${waitMs}ms)`);
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    throw new Error(`${label} failed with HTTP ${res.status}: ${errText.slice(0, 500)}`);
  }
}

function remapRestValue(val) {
  if (!val || typeof val !== 'object') return val;
  if ('referenceValue' in val && typeof val.referenceValue === 'string') {
    return { referenceValue: val.referenceValue.replace(sourcePrefix, targetPrefix) };
  }
  if ('mapValue' in val && val.mapValue?.fields) {
    const out = {};
    for (const [k, v] of Object.entries(val.mapValue.fields)) {
      out[k] = remapRestValue(v);
    }
    return { mapValue: { fields: out } };
  }
  if ('arrayValue' in val && Array.isArray(val.arrayValue?.values)) {
    return { arrayValue: { values: val.arrayValue.values.map(remapRestValue) } };
  }
  return val;
}

function remapRestFields(fields = {}) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = remapRestValue(v);
  }
  return out;
}

function relPathFromDocName(docName) {
  const idx = docName.indexOf(sourcePrefix);
  if (idx === -1) throw new Error(`Unexpected document name: ${docName}`);
  return docName.slice(idx + sourcePrefix.length);
}

function targetNameFor(sourceDocName) {
  return `${targetRoot}/${relPathFromDocName(sourceDocName)}`;
}

async function listCollectionIds(parentDocName) {
  const ids = [];
  let pageToken = '';
  while (true) {
    const body = pageToken ? { pageSize: 200, pageToken } : { pageSize: 200 };
    const data = await fsRequest('POST', `${BASE_URL}/${parentDocName}:listCollectionIds`, body, `listCollectionIds ${parentDocName}`);
    if (Array.isArray(data.collectionIds)) ids.push(...data.collectionIds);
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return ids;
}

async function fetchBatchExistingTargets(targetNames) {
  const existing = new Set();
  for (let i = 0; i < targetNames.length; i += 200) {
    const chunk = targetNames.slice(i, i + 200);
    const url = `${BASE_URL}/${targetRoot.replace(/\/documents$/, '')}/documents:batchGet`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ documents: chunk, mask: { fieldPaths: [] } }),
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`batchGet failed HTTP ${res.status}: ${t.slice(0, 400)}`);
    }
    const items = await res.json();
    if (Array.isArray(items)) {
      for (const item of items) {
        if (item?.found?.name) existing.add(item.found.name);
      }
    }
  }
  return existing;
}

async function commitWrites(writes) {
  const url = `${BASE_URL}/${targetRoot.replace(/\/documents$/, '')}/documents:commit`;
  for (let i = 0; i < writes.length; i += 200) {
    const chunk = writes.slice(i, i + 200);
    await fsRequest('POST', url, { writes: chunk }, `commit(${chunk.length})`);
  }
}

const stats = new Map();
function bumpStat(colKey, field, delta = 1) {
  if (!stats.has(colKey)) {
    stats.set(colKey, { sourceDocs: 0, copied: 0, skipped: 0, targetDocs: 0, filtered: false });
  }
  stats.get(colKey)[field] += delta;
}

async function processCollection(parentDocName, colId, groupKey, isTopLevel = false) {
  const filterField = isTopLevel && cutoffIso ? RECENT_FILTER_FIELD_BY_COLLECTION[colId] || '' : '';
  if (filterField) {
    if (!stats.has(groupKey)) stats.set(groupKey, { sourceDocs: 0, copied: 0, skipped: 0, targetDocs: 0, filtered: true });
    else stats.get(groupKey).filtered = true;
  }

  const allDocs = [];
  if (filterField) {
    let lastValue = null;
    let lastName = null;
    while (true) {
      const sq = {
        from: [{ collectionId: colId }],
        where: {
          fieldFilter: {
            field: { fieldPath: filterField },
            op: 'GREATER_THAN_OR_EQUAL',
            value: { stringValue: cutoffIso },
          },
        },
        orderBy: [
          { field: { fieldPath: filterField }, direction: 'ASCENDING' },
          { field: { fieldPath: '__name__' }, direction: 'ASCENDING' },
        ],
        limit: opts.batchSize,
      };
      if (lastValue !== null && lastName !== null) {
        sq.startAt = { values: [{ stringValue: lastValue }, { referenceValue: lastName }], before: false };
      }
      const rows = await fsRequest(
        'POST',
        `${BASE_URL}/${parentDocName}:runQuery`,
        { structuredQuery: sq },
        `runQuery ${colId}`
      );
      const batch = (Array.isArray(rows) ? rows : []).map((r) => r.document).filter(Boolean);
      if (batch.length === 0) break;
      allDocs.push(...batch);
      if (batch.length < opts.batchSize) break;
      const tail = batch[batch.length - 1];
      lastValue = tail.fields?.[filterField]?.stringValue || '';
      lastName = tail.name;
      if (!lastValue) break;
    }
  } else {
    let pageToken = '';
    while (true) {
      const qs = new URLSearchParams({ pageSize: String(opts.batchSize) });
      if (pageToken) qs.set('pageToken', pageToken);
      const encodedCol = colId.split('/').map(encodeURIComponent).join('/');
      const data = await fsRequest('GET', `${BASE_URL}/${parentDocName}/${encodedCol}?${qs.toString()}`, undefined, `list ${groupKey}`);
      const batch = Array.isArray(data.documents) ? data.documents : [];
      allDocs.push(...batch);
      if (!data.nextPageToken || batch.length === 0) break;
      pageToken = data.nextPageToken;
    }
  }

  bumpStat(groupKey, 'sourceDocs', allDocs.length);

  if (allDocs.length > 0 && !opts.dryRun && !opts.verify) {
    const targetNames = allDocs.map((d) => targetNameFor(d.name));
    const existingSet = opts.overwrite ? new Set() : await fetchBatchExistingTargets(targetNames);
    const writes = [];
    let skipped = 0;
    for (const d of allDocs) {
      const tName = targetNameFor(d.name);
      if (!opts.overwrite && existingSet.has(tName)) {
        skipped += 1;
        continue;
      }
      writes.push({
        update: {
          name: tName,
          fields: remapRestFields(d.fields || {}),
        },
      });
    }
    if (writes.length > 0) await commitWrites(writes);
    bumpStat(groupKey, 'copied', writes.length);
    bumpStat(groupKey, 'skipped', skipped);
  }

  if (allDocs.length > 0 && opts.verify) {
    const targetNames = allDocs.map((d) => targetNameFor(d.name));
    const existingSet = await fetchBatchExistingTargets(targetNames);
    bumpStat(groupKey, 'targetDocs', existingSet.size);
  }

  if (!(isTopLevel && SKIP_SUBCOL_CHECK.has(colId))) {
    for (const d of allDocs) {
      const subCols = await listCollectionIds(d.name);
      for (const subColId of subCols) {
        await processCollection(d.name, subColId, `${groupKey}/${subColId}`, false);
      }
    }
  }
}

async function main() {
  const mode = opts.verify ? 'VERIFY' : opts.dryRun ? 'DRY-RUN' : 'MIGRATE';
  console.log(
    `[${mode}] Project: ${opts.project} | Source: ${opts.source} -> Target: (default) | Overwrite: ${opts.overwrite}` +
      (cutoffIso ? ` | Recent cutoff (${opts.recentDays}d): ${cutoffIso}` : '')
  );

  const topCols = await listCollectionIds(sourceRoot);
  console.log(`Found ${topCols.length} top-level collections: ${topCols.join(', ')}`);

  for (const colId of topCols) {
    const f = cutoffIso ? RECENT_FILTER_FIELD_BY_COLLECTION[colId] : '';
    console.log(`Processing: ${colId}${f ? ` [${f} >= ${cutoffIso}]` : ' [full]'} ...`);
    await processCollection(sourceRoot, colId, colId, true);
  }

  console.log('\n=== SUMMARY ===');
  let mismatches = 0;
  let totalSource = 0;
  let totalCopied = 0;
  let totalSkipped = 0;
  let totalVerified = 0;

  for (const [colPath, s] of [...stats.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    totalSource += s.sourceDocs;
    totalCopied += s.copied;
    totalSkipped += s.skipped;
    totalVerified += s.targetDocs;
    const tag = s.filtered ? ` [last ${opts.recentDays}d]` : '';
    if (opts.verify) {
      const ok = s.targetDocs === s.sourceDocs;
      if (!ok) mismatches += 1;
      console.log(`  ${ok ? 'OK  ' : 'MISS'} ${colPath}${tag}: source=${s.sourceDocs}, present_in_default=${s.targetDocs}`);
    } else if (opts.dryRun) {
      console.log(`  INFO ${colPath}${tag}: source=${s.sourceDocs}`);
    } else {
      console.log(`  DONE ${colPath}${tag}: source=${s.sourceDocs}, copied=${s.copied}, skipped=${s.skipped}`);
    }
  }

  console.log(
    opts.verify
      ? `\nTOTAL: source=${totalSource}, present_in_default=${totalVerified}, collection_mismatches=${mismatches}`
      : `\nTOTAL: source=${totalSource}, copied=${totalCopied}, skipped=${totalSkipped}`
  );

  if (opts.verify && mismatches > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\nMIGRATION FAILED:', err?.message || err);
  process.exit(1);
});
