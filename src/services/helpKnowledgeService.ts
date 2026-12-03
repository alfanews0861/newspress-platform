/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Help Knowledge Base, Safe Diagnostics & Editorial Support Desk Service
 */

export interface HelpArticle {
  id: string;
  category:
    | 'Getting Started'
    | 'Stories & Editorial'
    | 'Newspaper & Layout'
    | 'Broadcast Studio'
    | 'Marketplace & Wire'
    | 'Billing & Account'
    | 'Production & Developer';
  title: string;
  summary: string;
  steps: string[];
  routeLabel: string;
  routePath: string;
  keywords: string[];
}

export interface HelpChatLink {
  label: string;
  path: string;
}

export interface HelpChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  suggestedLinks?: HelpChatLink[];
  followUpQuestions?: string[];
  createdAt: string;
}

export const HELP_CATEGORIES: Array<HelpArticle['category']> = [
  'Getting Started',
  'Stories & Editorial',
  'Newspaper & Layout',
  'Broadcast Studio',
  'Marketplace & Wire',
  'Billing & Account',
  'Production & Developer',
];

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: 'help-getting-started',
    category: 'Getting Started',
    title: 'Set up your newsroom organization and masthead',
    summary: 'Configure your publication brand, default language, edition imprint, and editorial desks.',
    steps: [
      'Open Paper & Brand (/newspaper/brands) from the sidebar to upload your newspaper masthead and set typography defaults.',
      'Visit Settings (/settings) to configure organization details, GSTIN, and regional bureau preferences.',
      'Invite editors and field reporters from Reporters (/newsroom/reporters) or Staff Management (/newsroom/staff).',
    ],
    routeLabel: 'Open Paper & Brand',
    routePath: '/newspaper/brands',
    keywords: ['setup', 'masthead', 'brand', 'organization', 'start', 'onboard', 'tenant'],
  },
  {
    id: 'help-stories-submission',
    category: 'Stories & Editorial',
    title: 'Write, submit, and approve news dispatches',
    summary: 'Move stories smoothly from field reporting through fact-checking and originality verification.',
    steps: [
      'Click the Write button in the top header or go to Stories (/newsroom/news) to draft a new dispatch.',
      'Attach field photos or video evidence and select the target beat, city, and publishing language.',
      'Editors review incoming dispatches in Editorial Queue (/newsroom/editorial-queue), verify originality scores, and approve for print or broadcast.',
    ],
    routeLabel: 'Go to Stories',
    routePath: '/newsroom/news',
    keywords: ['story', 'write', 'news', 'submit', 'editorial', 'queue', 'approve', 'originality'],
  },
  {
    id: 'help-invite-reporters',
    category: 'Stories & Editorial',
    title: 'Invite field reporters, manage beats, and assign stories',
    summary: 'Onboard accredited journalists, stringers, and bureau chiefs with role-based permissions.',
    steps: [
      'Navigate to Reporters (/newsroom/reporters) in the Manage section of the sidebar.',
      'Click Invite Reporter and enter their email, assigned beat (/newsroom/beats), and bureau desk (/newsroom/desks).',
      'Assign field coverage tasks from Assignments (/newsroom/assignments) and track submissions in real time.',
    ],
    routeLabel: 'Manage Reporters',
    routePath: '/newsroom/reporters',
    keywords: ['reporter', 'invite', 'journalist', 'staff', 'beat', 'assignment', 'role', 'desk'],
  },
  {
    id: 'help-page-designer',
    category: 'Newspaper & Layout',
    title: 'Generate and download a print-ready newspaper PDF edition',
    summary: 'Compile an 8-column newspaper edition on the server and download the finished PDF in Print Edition.',
    steps: [
      'Open Editions (/newspaper/editions) or Edition Calendar (/newspaper/calendar) to review stories queued for today’s edition.',
      'Open Print Edition (/newspaper/print-edition), pick your publication brand and date, and click Generate New Edition to compile a fresh server-rendered PDF.',
      'Click Download PDF in the top bar once the progress bar finishes. Standard users get 3 fresh generations per day; Platform and Super Admins have unlimited generations.',
    ],
    routeLabel: 'Open Print Edition',
    routePath: '/newspaper/print-edition',
    keywords: ['print edition', 'page designer', '8-column', 'layout', 'edition', 'front page', 'preflight', 'print', 'pdf', 'readiness'],
  },
  {
    id: 'help-templates-brands',
    category: 'Newspaper & Layout',
    title: 'Use broadsheet & tabloid templates and custom mastheads',
    summary: 'Standardize edition layouts across morning broadsheets, tabloids, and weekly supplements.',
    steps: [
      'Open Templates (/newspaper/templates) to pick a broadsheet, tabloid, or supplement grid.',
      'Customize mastheads, edition dates, RNI/imprint lines, and column rules in Paper & Brand (/newspaper/brands).',
      'Save your brand defaults so every new edition inherits consistent typography.',
    ],
    routeLabel: 'Open Templates',
    routePath: '/newspaper/templates',
    keywords: ['template', 'broadsheet', 'tabloid', 'berliner', 'masthead', 'typography', 'rni'],
  },
  {
    id: 'help-broadcast-studio',
    category: 'Broadcast Studio',
    title: 'Produce a broadcast news package and publish to YouTube',
    summary: 'Turn approved manuscripts or ground footage into broadcast-ready scripts, voiceovers, and video.',
    steps: [
      'Open Broadcast Studio (/newsroom/youtube-studio) from the Workspace sidebar.',
      'Paste a story manuscript or upload ground video/audio footage to draft a 60–70 word anchor script and check broadcast compliance.',
      'Select your studio anchor voice, preview the mastered audio & lower-thirds, and publish directly to your connected YouTube channel.',
    ],
    routeLabel: 'Open Broadcast Studio',
    routePath: '/newsroom/youtube-studio',
    keywords: ['broadcast', 'youtube', 'video', 'voice', 'audio', 'anchor', 'studio', 'thumbnail', 'compliance'],
  },
  {
    id: 'help-marketplace-wire',
    category: 'Marketplace & Wire',
    title: 'License syndicated wire stories and manage usage rights',
    summary: 'Discover verified regional and national dispatches on the NewsPress Marketplace.',
    steps: [
      'Browse Marketplace (/marketplace) or Marketplace Search (/marketplace/search) to filter stories by state, beat, language, and license tier.',
      'Review territorial exclusivity and syndication terms before completing a license purchase.',
      'Access all licensed dispatches and attribution guidelines in Licensed Content (/marketplace/licensed) and Purchase History (/marketplace/purchases).',
    ],
    routeLabel: 'Browse Marketplace',
    routePath: '/marketplace',
    keywords: ['marketplace', 'wire', 'license', 'syndication', 'buy', 'sell', 'listing', 'exclusivity'],
  },
  {
    id: 'help-production-print',
    category: 'Production & Developer',
    title: 'Manage print production queues, SFTP vendors, and downloads',
    summary: 'Dispatch finalized print-ready PDFs to regional printing presses and track delivery.',
    steps: [
      'Open Production Operations (/production/operations) or Production Queue (/production/queue) to monitor press-locked editions.',
      'Configure regional press partners and SFTP endpoints in Print Vendors (/production/vendors) and Regions (/production/regions).',
      'Download finalized press PDFs and ePaper packages from Downloads (/production/downloads).',
    ],
    routeLabel: 'Production Operations',
    routePath: '/production/operations',
    keywords: ['production', 'print', 'vendor', 'sftp', 'press', 'download', 'finalized', 'region'],
  },
  {
    id: 'help-billing-gstin',
    category: 'Billing & Account',
    title: 'Configure GSTIN, manage plans, and track wallet payouts',
    summary: 'Update tax invoicing details, check credit balances, and review reporter payouts.',
    steps: [
      'Visit Account & KYC (/user/portal) to check your active publishing plan, credit balance, and KYC verification status.',
      'Open Billing & Invoices (/finance/billing) to add your organization GSTIN so it appears on monthly PDF tax invoices (18% GST).',
      'Use Wallet (/finance/wallet) and Payouts (/finance/payouts) to track syndication earnings and 7-day settlement schedules.',
    ],
    routeLabel: 'Open Billing & Invoices',
    routePath: '/finance/billing',
    keywords: ['billing', 'gstin', 'gst', 'invoice', 'plan', 'wallet', 'payout', 'credits', 'kyc', 'payment'],
  },
  {
    id: 'help-developer-api',
    category: 'Production & Developer',
    title: 'Create API keys, configure webhooks, and view API docs',
    summary: 'Integrate NewsPress dispatches and edition events with external CMS or mobile apps.',
    steps: [
      'Open Developer Apps (/developer/apps) and API Keys (/developer/api-keys) to generate scoped credentials.',
      'Register HTTPS webhook endpoints in Webhooks (/developer/webhooks) and inspect delivery logs in Webhook Deliveries (/developer/webhook-deliveries).',
      'Read full endpoint schemas and rate limits in API Documentation (/developer/docs).',
    ],
    routeLabel: 'Open API Docs',
    routePath: '/developer/docs',
    keywords: ['api', 'key', 'webhook', 'developer', 'integration', 'cms', 'token', 'rate limit'],
  },
  {
    id: 'help-mobile-field',
    category: 'Production & Developer',
    title: 'Field reporter mobile operations and offline sync',
    summary: 'Capture ground photos, voice notes, and drafts on mobile even in low-connectivity zones.',
    steps: [
      'Open Mobile Operations (/mobile) to monitor field sync queues and device status.',
      'Reporters can capture evidence offline and automatically sync drafts once network connectivity returns.',
      'Check Reporter Dashboard (/newsroom/reporter-dashboard) for field assignment updates.',
    ],
    routeLabel: 'Mobile Operations',
    routePath: '/mobile',
    keywords: ['mobile', 'offline', 'sync', 'field', 'camera', 'audio', 'app'],
  },
  {
    id: 'help-support-ticket',
    category: 'Billing & Account',
    title: 'Open a support ticket for urgent or account-specific help',
    summary: 'Reach the NewsPress Operations & Support Desk for SLA-backed troubleshooting.',
    steps: [
      'Go to the Help Center (/help) and click New Ticket in the My Support Tickets card.',
      'Choose the appropriate category and severity level: SEV1 Critical (1h SLA), SEV2 High (4h SLA), SEV3 Medium (24h SLA), or SEV4 Low (72h SLA).',
      'Track replies and resolution status directly from your Support Tickets list.',
    ],
    routeLabel: 'Open Help Center',
    routePath: '/help',
    keywords: ['ticket', 'support', 'escalation', 'sla', 'outage', 'contact', 'help'],
  },
];

/**
 * Builds a compact, structured reference string of all NewsPress Help Articles
 * for server-side system instruction grounding.
 */
export function buildKnowledgeBasePrompt(): string {
  return HELP_ARTICLES.map(
    (a) =>
      `[${a.category}] ${a.title} (Route: ${a.routePath})\nSummary: ${a.summary}\nSteps: ${a.steps
        .map((s, i) => `${i + 1}) ${s}`)
        .join(' ')}`
  ).join('\n\n');
}

export function getContextualQuickPrompts(currentPath: string): string[] {
  if (currentPath.startsWith('/newspaper/print-edition') || currentPath.startsWith('/newspaper/page-designer') || currentPath.startsWith('/newspaper')) {
    return [
      'How do I generate and download a Print Edition PDF?',
      'How many Print Edition PDFs can I generate per day?',
      'How do I update my newspaper masthead?',
      'How do I dispatch an edition to print vendors?',
    ];
  }
  if (currentPath.startsWith('/newsroom/youtube-studio')) {
    return [
      'How do I create a broadcast video from a story?',
      'Can I draft a story from uploaded field footage?',
      'How do I connect my YouTube channel?',
      'How do I check broadcast compliance?',
    ];
  }
  if (currentPath.startsWith('/marketplace')) {
    return [
      'How do I license a syndicated wire story?',
      'Where do I find my purchased licenses?',
      'How do I list a story on the Marketplace?',
      'How do syndication payouts work?',
    ];
  }
  if (currentPath.startsWith('/finance') || currentPath.startsWith('/user')) {
    return [
      'How do I add GSTIN to my monthly invoices?',
      'How do I check my balance credits and plan?',
      'How do reporter payouts and KYC work?',
      'How do I open a billing support ticket?',
    ];
  }
  if (currentPath.startsWith('/developer')) {
    return [
      'How do I generate an API key?',
      'How do I set up and test webhooks?',
      'Where can I view API documentation?',
      'How do I monitor API usage?',
    ];
  }
  return [
    'How do I write and submit a news story?',
    'How do I design an 8-column newspaper edition?',
    'How do I publish a video in Broadcast Studio?',
    'How do I configure GSTIN on my invoices?',
  ];
}

export function getLocalHelpFallback(query: string): {
  reply: string;
  suggestedLinks: HelpChatLink[];
  followUpQuestions: string[];
} {
  const q = query.toLowerCase();
  const scored = HELP_ARTICLES.map((article) => {
    let score = 0;
    for (const kw of article.keywords) {
      if (q.includes(kw)) score += 3;
    }
    const words = q.split(/\s+/).filter((w) => w.length > 2);
    for (const w of words) {
      if (article.title.toLowerCase().includes(w)) score += 2;
      if (article.summary.toLowerCase().includes(w)) score += 1;
    }
    return { article, score };
  }).sort((a, b) => b.score - a.score);

  const top = scored[0];
  if (top && top.score > 0) {
    const stepsText = top.article.steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
    return {
      reply: `**${top.article.title}**\n\n${stepsText}`,
      suggestedLinks: [
        { label: top.article.routeLabel, path: top.article.routePath },
        { label: 'Visit Help Center', path: '/help' },
      ],
      followUpQuestions: [
        'How do I open a support ticket if I still need help?',
        'What are the other tools in this workflow?',
      ],
    };
  }

  return {
    reply:
      'I can help you with NewsPress stories, Print Edition PDF generation, Broadcast Studio, Wire Marketplace, print production, billing/GSTIN, and developer APIs. You can also browse step-by-step guides or submit a support ticket in the Help Center.',
    suggestedLinks: [
      { label: 'Open Help Center', path: '/help' },
      { label: 'Go to Home', path: '/dashboard' },
    ],
    followUpQuestions: [
      'How do I write and submit a news story?',
      'How do I design an 8-column newspaper edition?',
    ],
  };
}

// Sanitized client-side diagnostic buffer (zero secrets, zero PII, current browser session only)
const CLIENT_DIAGNOSTIC_BUFFER: string[] = [];
const MAX_DIAGNOSTICS = 4;

export function sanitizeDiagnosticText(raw: string): string {
  return raw
    .replace(/https?:\/\/[^\s?]+(\?[^\s]*)?/gi, '[url]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function recordHelpDiagnosticError(message: string): void {
  const clean = sanitizeDiagnosticText(message);
  if (!clean) return;
  if (CLIENT_DIAGNOSTIC_BUFFER[CLIENT_DIAGNOSTIC_BUFFER.length - 1] === clean) return;
  CLIENT_DIAGNOSTIC_BUFFER.push(clean);
  if (CLIENT_DIAGNOSTIC_BUFFER.length > MAX_DIAGNOSTICS) {
    CLIENT_DIAGNOSTIC_BUFFER.shift();
  }
}

export function getRecentHelpDiagnostics(): string[] {
  return [...CLIENT_DIAGNOSTIC_BUFFER];
}

export async function sendHelpChatMessage(params: {
  message: string;
  history: HelpChatMessage[];
  context: {
    currentPath: string;
    pageTitle?: string;
    tenantName?: string;
    userRole?: string;
    recentDiagnostics?: string[];
  };
}): Promise<{
  reply: string;
  suggestedLinks: HelpChatLink[];
  followUpQuestions: string[];
  source: 'live' | 'fallback';
}> {
  try {
    const resp = await fetch('/api/help/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: params.message,
        history: params.history.slice(-10).map((m) => ({
          role: m.role,
          content: m.content,
        })),
        context: params.context,
      }),
    });

    if (resp.ok && (resp.headers.get('content-type') || '').includes('application/json')) {
      const data = await resp.json();
      if (data?.source === 'live' && typeof data.reply === 'string' && data.reply.trim()) {
        return {
          reply: data.reply.trim(),
          suggestedLinks: Array.isArray(data.suggestedLinks) ? data.suggestedLinks : [],
          followUpQuestions: Array.isArray(data.followUpQuestions)
            ? data.followUpQuestions.slice(0, 2)
            : [],
          source: 'live',
        };
      }
    }
  } catch {
    // Fall through to local knowledge base matcher
  }

  const fallback = getLocalHelpFallback(params.message);
  return {
    ...fallback,
    source: 'fallback',
  };
}
