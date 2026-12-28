# NewsPress Project Guidelines

## MANDATORY DIRECTIVE 1: Pan-India Universal Platform - Strictly English UI/UX (ZERO Telugu in UI/UX)
- **Universal Pan-India Audience**: NewsPress is a nationwide, multi-tenant digital and print publishing platform built for publishers, editors, reporters, and media organizations across all Indian states, NOT exclusively for Telugu or any single regional demographic.
- **Strictly English for all UI / UX**: Every user interface element — including buttons, navigation items, page headers, modal dialogs, table headers, form inputs/placeholders, tooltips, alert messages, toast notifications, status badges, metric cards, and dashboard widgets — MUST be written strictly in clear, professional English.
- **ABSOLUTE BAN ON TELUGU IN UI/UX**: Under no circumstances should Telugu text appear anywhere in the UI or UX components. Do not hardcode Telugu titles, Telugu button labels, Telugu default values, Telugu status strings, Telugu error messages, or Telugu UI mockups.
- **Content vs Interface Separation**: Regional language support (Telugu, Hindi, Tamil, Kannada, Marathi, Bengali, Malayalam, etc.) is strictly confined to user-created publishing data (e.g. news article body copy written by the publisher). The application interface, chrome, tools, settings, and workflows must remain 100% English at all times.
- **No Regional Assumptions**: Never assume the user or their readers are solely from Andhra Pradesh or Telangana. Use neutral, pan-Indian names, places, and standard Indian English conventions.

## MANDATORY DIRECTIVE 2: Invisible AI & Editorial Branding (ZERO Mention of "AI", "AI-Generated", "Auto-Generated")
- **Professional Newsroom Presentation**: The platform must present itself as an authentic professional journalism, editorial newsroom, and television broadcast suite. It must NEVER look or sound like an "AI-generated" tool, "AI wrapper", or automated bot.
- **ZERO Mention of AI in UI/UX**: Under NO circumstances should terms such as "AI", "AI Generated", "Auto Generated", "Generative AI", "Gemini", "Machine Generated", "Synthetic AI", or "AI Anchor" appear in user-facing labels, buttons, cards, tooltips, plans, marketing pages, headers, modals, badges, or disclaimers.
- **Approved Professional Publishing Vocabulary**:
  - Instead of "AI Generated" / "Auto-Generated" -> use "Editorial Desk", "Curated", "Broadcast Ready", "Studio Mastered", "Smart Draft", "Verified", or simply describe the output (e.g. "Footage Cover", "Story Draft", "Executive Summary").
  - Instead of "AI Video" / "AI Anchor" -> use "Digital Broadcast Studio", "Television News Studio", "Anchor Desk", "Newsreel Studio".
  - Instead of "AI Headline Lab" -> use "Headline Desk", "Copy Fitting Lab", "Editorial Lab".
  - Instead of "AI Operations" / "AI Credits" -> use "Editorial Operations", "Publishing Operations", "Platform Operations".
  - Never display disclaimers or tags saying "AI-Generated Summary", "Powered by Gemini AI", or "AI Auto-Draft".

## MANDATORY DIRECTIVE 3: Pure GCP `(default)` Firestore Database Only (Zero AI Studio Coupling)
- **Single Canonical Database**: Strictly use the GCP project's `(default)` Cloud Firestore database across frontend, Cloud Functions, `server.ts`, and `services/news-wire-worker`.
- **No AI Studio DB or Config Drift**: Even if edited after syncing via GitHub to AI Studio or another editor, NEVER create a new `ai-studio-*` Firestore database, NEVER recreate `firebase-applet-config.json`, NEVER reintroduce `public/assets/aistudio/`, and keep `FIRESTORE_DATABASE_ID` / `VITE_FIREBASE_FIRESTORE_DATABASE_ID` set to `(default)`.

## MANDATORY DIRECTIVE 4: Assistant Chat Replies — Strictly in Telugu
- **Always Reply in Telugu**: Every chat response/explanation given directly to the user MUST be written strictly in Telugu (తెలుగు). Technical identifiers, file paths, code snippets, and command names may stay in English as needed.
- **UI/UX Separation Preserved**: This directive applies ONLY to assistant chat replies to the user. All application UI/UX components, labels, buttons, messages, and code-facing UI strings MUST continue to follow Mandatory Directive 1 (100% English, ZERO Telugu in UI/UX).

## MANDATORY DIRECTIVE 5: Zero Manual User Intervention — Fully Automated Midnight Edition Publishing
- **Hands-Free Newspaper Pipeline**: Users do NOT manually design newspaper pages, pick headline styles, tweak layouts, or click manual formatting/override bars. After midnight (12:00 AM), the platform automatically plans, styles, compiles, and publishes the edition PDF.
- **Never Add Manual Styling Controls**: Do NOT build manual headline style pickers, floating tweak docks, manual layout override toolbars, or "reset to Smart Match" user controls. All typography, headline design selection, layout balance, and visual polish must happen 100% automatically inside the engine and server renderer.

## MANDATORY DIRECTIVE 6: Clean Broadsheet Restraint & No Solid Reverse Banner on Page 1
- **Use Expressive Headline Styles Sparingly**: Expressive/decorative headline designs must be used **occasionally** (strictly capped at max 1–2 per page total, never crowding a page with flashy styles). Most stories must remain crisp, authoritative classic broadsheet typography (`classic_editorial`, `top_double_rule`, `left_accent_rule`, `strap_punchline`, `dual_tone_contrast`, `classic_banner_double_rule`).
- **Front Page (Page 1) Top Banner Ban**: NEVER use solid dark/maroon reverse banner boxes (`framed_banner` or `reverse_ribbon_banner`) on Page 1 (Front Page). Solid reverse banner headline styles are strictly reserved for inside pages (Page 2+) only. Page 1 lead headlines must stay clean and open on white newsprint with classic editorial ink and crisp rules.

