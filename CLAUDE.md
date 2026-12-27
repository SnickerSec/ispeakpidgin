# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Common Commands

### Development
```bash
# Install dependencies
npm install

# Build production files (Railway compatible)
npm run build

# Start production server (Railway/Express)
npm start

# Development server (Python, port 8080)
npm run dev
# OR
./scripts/dev-server.sh
```

### Testing and Deployment
```bash
# Run all tests sequentially (uses offline mock mode if no Supabase credentials)
npm test

# Run individual validation suites
npm run test:validation                             # Master translator validation
npm run test:translator                             # Phase 2 & 3 validation (grammar/stories)
npm run test:translator:live                        # Real translator stack on live Supabase data — run after every data migration
node tools/testing/validate-phrase-translator.js    # Phrase translator validation
node tools/testing/validate-sentence-improvements.js  # Sentence chunking validation
node tools/testing/pronunciation-audit.js           # Phonetics pronunciation audit
node tools/testing/audit-site.js                    # Built-site link & SEO check

# Generate individual word pages from Supabase
npm run generate:pages

# Generate sitemap from all Supabase content
npm run generate:sitemap

# Create deployment package
./scripts/deploy.sh
```

### Data Maintenance
```bash
# Add missing terms from /tmp/missing-terms.json to Supabase
npm run data:add-missing

# Apply improvements from /tmp/enhanced_final_recommendations.json to Supabase
npm run data:improve

# Run SEO feedback loop to identify content gaps from Search Console
npm run seo:loop
```

## Maintenance & Tools

### Application Review & Advisory Skill (`pidgin-review-advisor`)
The project includes a dedicated review and advisory skill located in `.claude/skills/pidgin-review-advisor/` (and `.agents/skills/pidgin-review-advisor/` for Antigravity):
- **Purpose**: Audits the entire application across Supabase, ElevenLabs TTS, GitHub CI/CD, Gemini AI API, Hawaiian Pidgin language & pronunciation, vocabulary expansion (new words, slang, phrases), and the Railway + Cloudflare delivery path.
- **Diagnostics**:
  ```bash
  node .claude/skills/pidgin-review-advisor/scripts/audit-pidgin-app.js --live --net
  ```
  `--live` queries Supabase for real row counts and content-quality metrics (never mock data);
  `--net` compares the Cloudflare edge against the Railway origin; `--json` emits a machine-readable
  report; `--strict` exits non-zero on any FAIL. Checks that cannot be measured report SKIP rather
  than a false green.
- **Output**: An evidence-backed pillar assessment plus 3 prioritized options, each traceable to a
  specific finding.
- **Three installed copies**: `.claude/skills/` (Claude Code, source of truth), `.agents/skills/`
  (Antigravity), and `~/.claude/skills/` (user-level). **The user-level copy shadows the project
  one**, so a stale copy there silently overrides repo edits. After editing, run
  `bash .claude/skills/pidgin-review-advisor/scripts/sync-skill.sh` (`--check` verifies without
  writing, and is safe to wire into a pre-commit hook).

### SEO Feedback Loop
The feedback loop script closes the gap between what users search for and what is in the dictionary:
1. **Search Gaps Tab**: The Admin Panel (`/admin.html`) automatically scans for search gaps and triggers AI suggestions for the top entries.
2. **Review & Add**: Review the AI-generated definitions and examples in the Admin Panel and click "Add" to insert directly into Supabase.
3. **CLI**: `npm run seo:loop -- --days 90` reads live Search Console data. Key lookup order:
   `--key-file`, `GOOGLE_SEARCH_CONSOLE_KEY_PATH`, `./google-search-console-key.json`, `GA4_KEY_FILE`,
   then `GOOGLE_CREDENTIALS_BASE64`, then gcloud ADC. **Production uses `GOOGLE_CREDENTIALS_BASE64`**
   (Railway var; `choke-pidgin@choke-pidgin.iam.gserviceaccount.com`, Full user on the property):
   the image holds no key file and Railway has no ADC, so without it the admin Sync cannot reach Google.
   The property is `GSC_PROPERTY` (default `sc-domain:chokepidgin.com`) — **not** `SITE_URL`, which
   `.env` sets to the site's `https://` origin. With no key and no export the loop exits 1; the
   packaged sample CSV is used only with `--demo`, because "0 gaps" on sample data looks like a real result.
4. **One detector**: what counts as a gap lives only in `services/search-gaps.js`, shared by the CLI,
   the admin Sync button and `npm run seo:close-gaps`. A query is covered by a headword, a spelling
   variant, or a *whole* English meaning ("brother" → braddah, but "problems" is not "no problem").
   Don't re-implement matching in a route; separate copies are how English queries got ingested as
   new Pidgin words, which then had to be merged back out (migrations 024–026).
5. **Stale gaps**: `npm run seo:close-gaps` (dry run) / `-- --apply` marks pending `search_gaps` rows
   the dictionary now answers as `added`. The admin Sync does this too. One-edit near misses stay
   pending, since site search still finds nothing for them; they may need a spelling variant.
   It also marks typing-pause fragments `ignored` ("hope all is" beside "hope all is well"): the
   dictionary page queries the server whenever the user pauses, so partial input gets logged.

### Dictionary Maintenance
The project includes specialized tools for maintaining the Supabase dictionary:
- **`npm run data:add-missing`**: Reads from `/tmp/missing-terms.json` and inserts new, non-duplicate entries into the `dictionary_entries` table. Automatically handles UUID generation and array formatting for English meanings.
- **`npm run data:improve`**: Reads from `/tmp/enhanced_final_recommendations.json` and applies targeted updates (pronunciation, category) to existing dictionary entries by ID.
- **`node tools/data/generate-embeddings.js`**: Embeds new or changed dictionary entries into `dictionary_embeddings` (pgvector, migration 016) for semantic search ("grandma" → tūtū). Run it after bulk edits or migrations; entries added through the admin panel are embedded automatically. `--dry-run` reports what would change.
- **`npm run audio:audit-clips`** (under `railway run`, setup at the top of `tools/audio/audit-clips.js`):
  listens to the stored word and short-phrase clips with a local phoneme model and writes a list of
  suspect ones, most-searched first. Read-only. The voice reads one respelling differently from take
  to take and the first take is stored for good, so a correct map can still serve "da kine" as
  "ky-nee"; only the recording shows it. The list has false alarms: listen before replacing a clip.
  `eleven_flash_v2_5` takes no phoneme input (tags and dictionary phoneme rules cover other models
  only, per ElevenLabs' docs 2026-12), so respelling and picking a good take are the only controls.
- **Migrations that delete or rename entries** (merges): run
  `npm run test:word-links -- --migration supabase/migrations/NNN_x.sql` *before* applying. It
  models the migration against live data and fails on hand-written `/word/` links it would break
  and on removed headwords with no line in `services/word-redirects.js` (the 301 map `server.js`
  serves; without a line, the indexed `/word/` URL 404s). It names the fix for each. Without
  `--migration` it runs in `npm test` and checks links and the redirect map against live data.
  Railway deploys whether CI passes or not, so a red CI run means the problem is already live.
- **Search matching** lives in `services/dictionary-search.js` (server) and `fuzzySearch` in `src/components/shared/supabase-data-loader.js` (browser). Both ignore kahakō/ʻokina so plain spellings find Hawaiian headwords; `tools/testing/test-dictionary-search.js` keeps them in step.

### SEO & Generators
Static page generators fetch live data from Supabase to ensure SEO content is always up-to-date:
- **`npm run generate:pages`**: Generates 600+ individual SEO-optimized HTML pages in `public/word/` for every dictionary entry.
- **`npm run generate:sitemap`**: Rebuilds `public/sitemap.xml` including all dictionary words, phrases, and stories.

## Architecture Overview

### Dual Development Setup
This project supports **two server environments**:
1. **Development**: Python HTTP server (`./scripts/dev-server.sh`) on port 8080
2. **Production**: Express.js server (`npm start`) on port 3000 (Railway-compatible)

### Source-to-Production Build System
- **Source files**: Edit in `src/` directory only
- **Production files**: Auto-generated in `public/` directory
- **Build process**: `build.js` processes source files and outputs to `public/`
- **Never edit `public/` directly** - changes will be overwritten

### Data Architecture (Supabase)
**All data is stored in Supabase** - no local JSON data files.

**IMPORTANT: Never create local JSON data files.** All content data must go directly into Supabase. Config files (like `package.json`) are the only exception.

#### Supabase Tables
| Table | Description |
|-------|-------------|
| `dictionary_entries` | ~775 Pidgin words with definitions, examples |
| `dictionary_embeddings` | Gemini vectors per entry for semantic search (service role only) |
| `stories` | 22 Pidgin stories with translations |
| `phrases` | 1,000 common phrases |
| `pickup_lines` | 95 pickup lines |
| `pickup_line_components` | 48 components for generator |
| `quiz_questions` | 66 quiz questions |
| `wordle_words` | 409 words for Pidgin Wordle |
| `crossword_words` | 624 words for crosswords |
| `crossword_puzzles` | 30 pre-built puzzles |

#### API Endpoints
Data is accessed via the Express server API:
- `/api/dictionary` - Dictionary entries
- `/api/stories` - Stories
- `/api/phrases` - Phrases
- `/api/pickup-lines` - Pickup lines
- `/api/pickup-components` - Pickup line components
- `/api/quiz/questions` - Quiz questions
- `/api/wordle/*` - Wordle words
- `/api/crossword/*` - Crossword data

### Component Structure
```
src/components/
├── games/          # Game components (wordle, crossword, quiz)
├── dictionary/     # Dictionary functionality
├── translator/     # Translation engine with fuzzy matching
├── speech/         # ElevenLabs TTS + Web Speech API fallback
├── pickup/         # Pickup line generator
├── learning/       # Learning hub
├── bible/          # Pidgin Bible
├── practice/       # Practice exercises
└── shared/         # Common utilities
    ├── supabase-api-loader.js   # API loader for stories, phrases, games
    ├── supabase-data-loader.js  # Dictionary data loader
    ├── navigation.html          # Shared navigation component
    ├── footer.html              # Shared footer component
    └── main.js                  # Main application logic
```

### Template Component System - CRITICAL
The site uses a **build-time component injection system** for consistent navigation and footer across ALL pages:

**ALWAYS USE TEMPLATES - NEVER HARDCODE:**
- **Navigation**: `<!-- NAVIGATION_PLACEHOLDER -->` in every HTML page
- **Footer**: `<!-- FOOTER_PLACEHOLDER -->` in every HTML page
- **Shared Components**: Located in `src/components/shared/`
  - `navigation.html` - Site-wide navigation with mobile menu
  - `footer.html` - Site-wide footer

**Critical Rules:**
1. **NEVER hardcode navigation or footer HTML** directly in page files
2. **ALWAYS use placeholders** in `src/pages/*.html` files
3. **NEVER add duplicate JavaScript** for navigation/footer functionality
4. **Edit shared components** to change navigation/footer site-wide
5. **Build system auto-injects** templates during build process

**Why This Matters:**
- Single source of truth ensures consistency across all pages
- Bug fixes and updates apply to all pages automatically
- No duplicate code or conflicting implementations
- Mobile menu, dropdowns, and footer work identically everywhere

**Example Page Structure:**
```html
<body>
    <!-- NAVIGATION_PLACEHOLDER -->

    <!-- Your page content here -->

    <!-- FOOTER_PLACEHOLDER -->
    <script src="js/components/main.js"></script>
</body>
```

**Documentation**: See `CODEBASE_ORGANIZATION.md` for component details

### Build System Details
- **Entry point**: `build.js` (root level, Railway compatible)
- **Minification**: Automatically minifies all JavaScript components and games using Terser.
- **Image Optimization**: Optimizes PNG/JPG assets and generates WebP versions using Sharp.
- **Path mapping**: Automatically updates import paths during build.
- **Asset copying**: Handles JS, CSS, and static assets.
- **Clean step**: Automatically wipes the `public/` directory before every build to prevent artifact clutter.

### Railway Deployment Specifics
- **Build command**: `npm run build` (calls `node build.js`)
- **Start command**: `npm start` (runs Express server)
- **CSP configuration**: Includes `mediaSrc: ["blob:", ...]` for ElevenLabs audio
- **Static serving**: Express serves `public/` directory with compression and security headers
- **Build cache disabled** (`NO_CACHE=1` service variable, set 2026-10-02, not stored in this repo).
  **Do not remove it.** The page generators bake live Supabase content into `public/word/`, the
  sitemap, etc. inside the Docker `RUN npm run build` step, which Docker caches on *file* inputs
  only. With the cache on, a redeploy after a data-only change (a migration, an admin edit)
  reused the old layer and served stale pages — and a revert once restored an even older cache
  key, rolling word pages back to pre-migration data. `ARG RAILWAY_DEPLOYMENT_ID` did not bust
  it. Cost: every build reinstalls deps, ~1 min instead of seconds.
- **Refreshing static pages after a data change**: redeploy with explicit IDs (the CLI link in
  this repo points at another project):
  `railway redeploy -p 3ef8ad40-f6d4-4db3-a037-7a759c2193ac -e production -s ispeakpidgin --from-source -y`

### Cloudflare CDN (in front of Railway)
`chokepidgin.com` is proxied through Cloudflare (zone `75ad78bba4908589b1c1434c5ee648ba`, free plan).
Cloudflare sits between the browser and Railway, so **the headers `server.js` sets are not
necessarily the headers users receive**.

Current zone configuration (set 2026-08-23, not stored in this repo):
- **Cache rule** `/sw.js` → *Bypass cache* + Browser TTL *Respect origin*
  (ruleset `65970663838141ce9592b4a616d3e508`, rule `82244fb2fcae412b86fe6ff7da5e0277`)
- **Browser Cache TTL** → *Respect Existing Headers* (API value `0`)

**Do not remove either setting.** Both exist to fix a real outage-shaped bug:

> Cloudflare's default Browser Cache TTL (4 hours) *overrides* the `Cache-Control` values
> `server.js` sets in `setHeaders`, including the `no-cache, no-store` on `sw.js`. The edge then
> pins an old service worker for 4 hours. Because a service worker's `fetch()` is governed by the
> CSP of *its own script response*, the stale `sw.js` also carries a **stale CSP header** — so
> newly-allowlisted origins get blocked with confusing `sw.js:NNN ... violates the following
> Content Security Policy directive: connect-src ...` errors that do not match the CSP currently
> in `server.js`. Symptom: "the browser refuses to load the latest updates."

Debugging cache issues — always compare edge vs origin:
```bash
# What users get (may be a stale edge copy)
curl -sSI https://chokepidgin.com/sw.js | grep -i "cache-control\|cf-cache-status\|age:"

# What Railway actually serves (cache-buster forces a BYPASS)
curl -sSI "https://chokepidgin.com/sw.js?cb=$RANDOM" | grep -i "cache-control\|cf-cache-status"
```
`cf-cache-status: HIT` plus a non-zero `age` on a file that should be fresh means the edge is stale.
Purge is by **exact URL only** (max 30 per request); prefix/tag purge is Enterprise-only, so purging
all JS means enumerating `public/**/*.js` and batching.

### Environment Variables
- **SUPABASE_URL**: Supabase project URL
- **SUPABASE_ANON_KEY**: Supabase anonymous key
- **ELEVENLABS_API_KEY**: Required for TTS functionality
- **PORT**: Automatically set by Railway (defaults to 3000 locally)

### SEO Implementation
- **Structured data**: WebSite, EducationalOrganization, and FAQ schemas
- **Meta tags**: Comprehensive SEO, Open Graph, and geo-targeting
- **Technical SEO**: Enhanced robots.txt and sitemap.xml

## Critical Development Notes

### TEMPLATE SYSTEM - MUST FOLLOW
**NEVER hardcode navigation, footer, or other shared components in individual pages!**

When creating or editing pages:
1. **ALWAYS use placeholders**: `<!-- NAVIGATION_PLACEHOLDER -->` and `<!-- FOOTER_PLACEHOLDER -->`
2. **NEVER copy/paste** navigation or footer HTML into page files
3. **NEVER add duplicate JavaScript** for mobile menu or shared functionality
4. **Edit shared components** (`src/components/shared/navigation.html`, `footer.html`) to update ALL pages
5. **Build after component changes** to apply across all pages

**Why:** Ensures consistency, prevents duplicate code conflicts, single source of truth for all pages.

### Server-Side Dependencies — MUST FOLLOW
**Any package `require()`d by server code must be in `dependencies`, never `devDependencies`.**

The Dockerfile runtime stage installs with `npm ci --omit=dev` and copies only `server.js`,
`routes/`, `middleware/`, `services/`, and `src/components/speech/`. So two mistakes resolve
fine locally and are fatal in production:

1. Requiring a **devDependency** — absent from the image.
2. Requiring a **relative path** into a directory the runtime stage never `COPY`s — absent too.

Either one exits the server on boot with `MODULE_NOT_FOUND`. Railway exhausts
`restartPolicyMaxRetries` (3) and Cloudflare then serves a **site-wide 502** — the whole site,
not just the new feature. This has shipped twice; most recently on 2026-08-26 via
`google-auth-library` in `routes/user.js`.

Guard, run automatically as the first suite in `npm test` and in CI:
```bash
npm run test:runtime-deps
```
It reads the COPY lines out of the Dockerfile, so adding a `COPY` to the runtime stage widens
the check automatically — the script never needs editing. CI additionally boots every server
module inside a real `npm ci --omit=dev` install for a faithful reproduction of the image.

After adding a server-side `require()`, run `npm run test:runtime-deps` before pushing.

### File Editing Rules
- **Edit source**: `src/` directory only
- **Build required**: Run `npm run build` after changes
- **Server restart**: Required after `server.js` changes

### Navigation and Footer Updates
- **Shared components**: Edit `src/components/shared/navigation.html` or `footer.html`
- **Single source**: Changes automatically apply to ALL pages after build
- **Don't edit**: Never edit navigation/footer in individual page files
- **Build required**: Run `npm run build` to apply changes across all pages

### Data Updates
All data is in Supabase. To update:
1. Use Supabase dashboard or SQL to modify data
2. API endpoints serve data automatically
3. Build scripts fetch from Supabase for static page generation

### Development Workflow
1. **Source changes**: Edit files in `src/`
2. **Build**: Run `npm run build`
3. **Test**: Start server with `npm run dev` → http://localhost:8080
4. **Production test**: `npm start` → http://localhost:3000
5. **Commit and push** after making changes

### Build System Path Mappings
The build system automatically updates these paths:
- `js/data-loader.js` → `js/components/data-loader.js`
- `css/style.css` → `css/main.css`
- And other component relocations

When adding new components, update the `pathMappings` object in `build.js`.