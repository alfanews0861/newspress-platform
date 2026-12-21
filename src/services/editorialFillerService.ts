/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Editorial Filler Service
 * Manages a database-backed & curated pool of print fillers (Quotations, Neeti Vakyalu,
 * "Read & Share" newspaper promos, and Almanac/Knowledge snippets) to eliminate
 * remaining column-centimeter pockets without violating strict section-to-page rules.
 */

import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { db } from './firebase';

export interface EditorialFillerItem {
  id: string;
  language: 'te' | 'en';
  kind: 'quote' | 'neeti' | 'promo' | 'almanac';
  title: string;
  body: string;
  shortBody?: string;
  attribution?: string;
  minHeightPx: number;
  maxCols: number;
}

const DEFAULT_TELUGU_FILLERS: EditorialFillerItem[] = [
  {
    id: 'te-promo-1',
    language: 'te',
    kind: 'promo',
    title: 'చదవండి – చదివించండి!',
    body: 'నిజమైన వార్తలు, లోతైన విశ్లేషణలు, జిల్లా నుండి జాతీయ స్థాయి వరకు ఖచ్చితమైన సమాచారం కోసం ప్రతిరోజూ {{BRAND}} చదవండి – మీ మిత్రులకు చదివించండి.',
    attribution: 'పాఠకుల ఆదరాభిమానాలతో మీ దినపత్రిక',
    minHeightPx: 72,
    maxCols: 3,
  },
  {
    id: 'te-promo-2',
    language: 'te',
    kind: 'promo',
    title: 'సత్యం – నిష్పక్షపాతం',
    body: 'ప్రజా సమస్యల పరిష్కారమే లక్ష్యంగా, విశ్వసనీయమైన జర్నలిజంతో మీ ముంగిట్లోకి వస్తున్న {{BRAND}} ను మీ కుటుంబంతో కలిసి చదవండి.',
    attribution: 'సంపాదకీయ విభాగం',
    minHeightPx: 68,
    maxCols: 3,
  },
  {
    id: 'te-quote-1',
    language: 'te',
    kind: 'quote',
    title: 'నేటి స్ఫూర్తి',
    body: '“లేవండి, మేల్కొనండి, గమ్యం చేరేవరకు విశ్రమించకండి. మీ శక్తి మీలోనే ఉంది; ఆత్మవిశ్వాసంతో అడుగు ముందుకు వేయండి.”',
    shortBody: '“లేవండి, మేల్కొనండి, గమ్యం చేరేవరకు ఆగకండి.”',
    attribution: '— స్వామి వివేకానంద',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'te-quote-2',
    language: 'te',
    kind: 'quote',
    title: 'మహనీయుల మాట',
    body: '“నిద్రలో వచ్చేవి కలలు కావు; మిమ్మల్ని నిద్రపోనివ్వకుండా చేసేదే నిజమైన కల. కష్టపడి పనిచేసే వారికే విజయం సొంతం.”',
    shortBody: '“నిద్రపోనివ్వనిదే నిజమైన కల.”',
    attribution: '— డా. ఏ.పి.జె. అబ్దుల్ కలాం',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'te-quote-3',
    language: 'te',
    kind: 'quote',
    title: 'ఆలోచనామృతం',
    body: '“దేశమంటే మట్టి కాదోయ్, దేశమంటే మనుషులోయ్! తోటి మనిషికి సహాయం చేయడమే నిజమైన మానవత్వం.”',
    shortBody: '“దేశమంటే మట్టి కాదోయ్, మనుషులోయ్!”',
    attribution: '— గురజాడ అప్పారావు',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'te-quote-4',
    language: 'te',
    kind: 'quote',
    title: 'జీవన సత్యం',
    body: '“ప్రపంచంలో మీరు చూడాలనుకునే మార్పు ముందుగా మీతోనే ప్రారంభం కావాలి. సత్యం మరియు అహింస ఎప్పటికీ ఓడిపోవు.”',
    shortBody: '“మార్పు మీతోనే మొదలవ్వాలి.”',
    attribution: '— మహాత్మా గాంధీ',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'te-neeti-1',
    language: 'te',
    kind: 'neeti',
    title: 'నీతి వాక్యం',
    body: 'విద్య వినయాన్ని ఇస్తుంది; వినయం వల్ల యోగ్యత, యోగ్యత వల్ల ధనం, ధనం వల్ల ధర్మం, ధర్మం వల్ల సుఖం కలుగుతాయి.',
    shortBody: 'విద్య వినయాన్ని, వినయం యోగ్యతను ఇస్తాయి.',
    attribution: '— భారతీయ సుభాషితం',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'te-neeti-2',
    language: 'te',
    kind: 'neeti',
    title: 'సుభాషితం',
    body: 'మాటకంటే చేత గొప్పది; కోపం కంటే ఓర్పు మిన్న. కష్టకాలంలో కూడా ధైర్యాన్ని కోల్పోని వారే జీవితంలో ఉన్నత శిఖరాలను అధిరోహిస్తారు.',
    shortBody: 'మాటకంటే చేత గొప్పది; కోపంకంటే ఓర్పు మిన్న.',
    attribution: '— నీతి శతకం',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'te-neeti-3',
    language: 'te',
    kind: 'neeti',
    title: 'సద్భావన',
    body: 'పుస్తకం హస్తభూషణం — ప్రతిరోజూ కనీసం 20 నిమిషాలు మంచి పుస్తకాలు, వార్తాపత్రికలు చదవడం వల్ల ఆలోచనా శక్తి మరియు వివేకం పెరుగుతాయి.',
    shortBody: 'సత్యం, ధర్మం ఎల్లప్పుడూ జయిస్తాయి.',
    attribution: '— పాఠక మిత్ర',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'te-neeti-4',
    language: 'te',
    kind: 'neeti',
    title: 'వివేక సూక్తి',
    body: 'కష్టే ఫలే — నిరంతర శ్రమ, క్రమశిక్షణతో కూడిన ప్రయత్నం ఎప్పుడూ మంచి ఫలితాలను ఇస్తాయి.',
    shortBody: 'నిరంతర శ్రమ, క్రమశిక్షణే విజయానికి మార్గం.',
    attribution: '— సంపాదకీయ సూక్తి',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'te-almanac-1',
    language: 'te',
    kind: 'almanac',
    title: 'ఆరోగ్య చిట్కా',
    body: 'ఉదయాన్నే గోరువెచ్చని నీరు త్రాగడం, కనీసం 30 నిమిషాల నడక మరియు సమతుల్య ఆహారం తీసుకోవడం వల్ల రోగనిరోధక శక్తి మెరుగుపడుతుంది.',
    shortBody: 'రోజూ 30 నిమిషాల నడక ఆరోగ్యానికి శ్రీరామరక్ష.',
    attribution: '— దినచర్య సూచన',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'te-almanac-2',
    language: 'te',
    kind: 'almanac',
    title: 'సమాచార సూక్తి',
    body: 'నిర్ధారణ లేని వదంతులను నమ్మకండి; విశ్వసనీయమైన వార్తలను మాత్రమే పంచుకోండి.',
    shortBody: 'నిర్ధారణ లేని వదంతులను షేర్ చేయకండి.',
    attribution: '— పాఠక సూచన',
    minHeightPx: 46,
    maxCols: 1,
  },
];

const DEFAULT_ENGLISH_FILLERS: EditorialFillerItem[] = [
  {
    id: 'en-promo-1',
    language: 'en',
    kind: 'promo',
    title: 'READ & SHARE',
    body: 'Stay ahead with verified reporting, civic accountability, and in-depth analysis. Read {{BRAND}} daily and share trusted journalism with your community.',
    attribution: 'Editorial Desk',
    minHeightPx: 68,
    maxCols: 3,
  },
  {
    id: 'en-quote-1',
    language: 'en',
    kind: 'quote',
    title: 'THOUGHT',
    body: '“Arise, awake, and stop not until the goal is reached. Strength is life; weakness is death.”',
    shortBody: '“Arise, awake, stop not until the goal.” — Vivekananda',
    attribution: '— Swami Vivekananda',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'en-quote-2',
    language: 'en',
    kind: 'quote',
    title: 'WISDOM',
    body: '“Dream is not that which you see while sleeping; it is something that does not let you sleep.”',
    shortBody: '“Dreams are what keep you awake.” — A.P.J. Kalam',
    attribution: '— Dr. A.P.J. Abdul Kalam',
    minHeightPx: 46,
    maxCols: 1,
  },
  {
    id: 'en-neeti-1',
    language: 'en',
    kind: 'neeti',
    title: 'CIVIC NOTE',
    body: 'An informed citizen is the strongest pillar of democracy. Verify facts before sharing, and value independent local journalism.',
    shortBody: 'Verify facts before sharing. Value honest reporting.',
    attribution: '— Newsroom Almanac',
    minHeightPx: 46,
    maxCols: 1,
  },
];

export class EditorialFillerService {
  private static customPool: EditorialFillerItem[] = [];
  private static firestoreSynced = false;
  private static lastSyncedAt = 0;
  private static syncInFlight: Promise<EditorialFillerItem[]> | null = null;
  private static readonly SYNC_TTL_MS = 30 * 60 * 1000;

  public static async syncFromFirestore(force = false): Promise<EditorialFillerItem[]> {
    if (!db) return this.customPool;
    if (!force && this.firestoreSynced && Date.now() - this.lastSyncedAt < this.SYNC_TTL_MS) {
      return this.customPool;
    }
    if (this.syncInFlight) return this.syncInFlight;
    this.syncInFlight = (async () => {
      try {
        const snap = await getDocs(collection(db, 'editorial_fillers'));
        const loaded: EditorialFillerItem[] = [];
        snap.forEach((d) => {
          const data = d.data() as EditorialFillerItem;
          if (data?.id && data?.body) loaded.push(data);
        });
        if (loaded.length > 0) {
          this.customPool = loaded.slice(0, 80);
        }
        this.firestoreSynced = true;
        this.lastSyncedAt = Date.now();
      } catch (err) {
        console.warn('[EditorialFillerService] Firestore sync skipped:', err);
      } finally {
        this.syncInFlight = null;
      }
      return this.customPool;
    })();
    return this.syncInFlight;
  }

  public static getPool(language: 'te' | 'en'): EditorialFillerItem[] {
    const base = language === 'te' ? DEFAULT_TELUGU_FILLERS : DEFAULT_ENGLISH_FILLERS;
    const custom = this.customPool.filter((f) => f.language === language);
    return [...custom, ...base];
  }

  public static async saveCustomFillers(items: EditorialFillerItem[]): Promise<void> {
    const merged = new Map<string, EditorialFillerItem>();
    for (const item of [...this.customPool, ...items]) {
      if (item?.id && item?.body) merged.set(item.id, item);
    }
    this.customPool = Array.from(merged.values()).slice(0, 80);
    if (db) {
      await Promise.all(
        items
          .filter((it) => it?.id && it?.body)
          .map((it) => setDoc(doc(db, 'editorial_fillers', it.id), it, { merge: true }).catch(() => {}))
      );
    }
  }

  /**
   * Selects an unused filler matching the column span and available height.
   * Uses a deterministic-friendly pseudo-random index seeded by pageNumber & slot so
   * layouts stay balanced while offering rich variety across pages.
   */
  public static pickFillerForSlot(params: {
    widthCols: number;
    availHeightPx: number;
    language: 'te' | 'en';
    brandName: string;
    usedIds: Set<string>;
    seed?: number;
    allowedKinds?: EditorialFillerItem['kind'][];
  }): EditorialFillerItem | null {
    const { widthCols, availHeightPx, language, brandName, usedIds, seed = 0, allowedKinds } = params;
    if (availHeightPx < 44) return null;

    const rawPool = this.getPool(language);
    const pool =
      allowedKinds && allowedKinds.length > 0
        ? rawPool.filter((f) => allowedKinds.includes(f.kind))
        : rawPool;
    let eligible = pool.filter(
      (f) => !usedIds.has(f.id) && f.minHeightPx <= availHeightPx && widthCols <= Math.max(4, f.maxCols)
    );
    if (eligible.length === 0) {
      // Fall back to height-compatible pool items if all unique fillers have already appeared on earlier pages
      eligible = pool.filter((f) => f.minHeightPx <= availHeightPx);
    }
    if (eligible.length === 0) {
      eligible = pool;
    }
    if (eligible.length === 0) return null;

    const idx = Math.abs(seed) % eligible.length;
    const chosen = eligible[idx];
    usedIds.add(chosen.id);

    return {
      ...chosen,
      body: chosen.body.replace(/\{\{BRAND\}\}/g, brandName || 'Daily Press Dispatch'),
    };
  }
}
