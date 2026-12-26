const express = require('express');
const path = require('path');
const compression = require('compression');
const helmet = require('helmet');
const fs = require('fs');
const rateLimit = require('express-rate-limit');
const { corsPolicy } = require('./services/cors-policy');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

// Admin panel imports
const settingsManager = require('./services/settings-manager');
const gamificationService = require('./services/gamification-service');
const adminAuth = require('./middleware/admin-auth');
const { assetCacheControl } = require('./services/static-cache-control');

// Route imports
const dictionaryRoutes = require('./routes/dictionary');
const ttsRoutes = require('./routes/tts');
const contentRoutes = require('./routes/content');
const gamesRoutes = require('./routes/games');
const pickupRoutes = require('./routes/pickup');
const adminRoutes = require('./routes/admin');
const aiRoutes = require('./routes/ai');
const suggestionsRoutes = require('./routes/suggestions');
const questionsRoutes = require('./routes/questions');
const userRoutes = require('./routes/user');

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
if (!supabaseUrl || !supabaseAnonKey) {
    console.error('❌ Missing required environment variables: SUPABASE_URL, SUPABASE_ANON_KEY');
    process.exit(1);
}
const supabase = createClient(supabaseUrl, supabaseAnonKey);
console.log('✅ Supabase client initialized');

// Initialize Supabase admin client (service role) for admin operations
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
let supabaseAdmin = null;
if (supabaseServiceKey) {
    supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    adminAuth.initializeAuth(supabaseAdmin);
    gamificationService.initialize(supabaseAdmin);
    console.log('✅ Supabase admin client initialized');
} else {
    console.warn('⚠️ SUPABASE_SERVICE_KEY not set - admin features disabled');
}

// Shared dictionary cache (used by dictionary and translate routes)
const dictionaryCache = {
    data: null,
    timestamp: 0,
    ttl: 5 * 60 * 1000 // 5 minutes
};

const app = express();
const PORT = process.env.PORT || 3000;

// Enable trust proxy for accurate rate limiting on Railway/proxies
// Two hops in front of the app: Cloudflare edge -> Railway edge
app.set('trust proxy', 2);

const PUBLIC_DIR = path.join(__dirname, 'public');

// `root` keeps send's dotfile check on the part after public/; with a joined absolute path
// a checkout under a dot-directory (~/.paseo/worktrees/...) answers 404 for every page.
function sendPublic(res, ...segments) {
    return res.sendFile(path.join(...segments), { root: PUBLIC_DIR });
}

function sendNotFound(req, res) {
    res.status(404);
    const extension = path.extname(req.path);
    if (req.accepts('html') && (!extension || extension === '.html')) {
        res.set('Cache-Control', 'no-cache');
        return sendPublic(res, '404.html');
    }
    res.type('text').send('File not found');
}

// Rate limiting configuration
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: 'Too many requests from this IP, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

const translationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 50,
    message: 'Too many translation requests, please try again later.',
});

const aiChatLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10, // Stricter: 10 messages per 15 mins
    message: 'You stay talking too fast, brah! Try again in one bit.',
    standardHeaders: true,
    legacyHeaders: false,
});

// AI translate gets its own bucket: one short prompt per call, far cheaper than a
// Talk Story turn, and sharing aiChatLimiter let a few chat messages lock users out
// of translation.
const aiTranslateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: 'Too many AI translations, brah. Try again in one bit.',
    standardHeaders: true,
    legacyHeaders: false,
});

const semanticSearchLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30, // 30 semantic searches per 15 mins
    message: 'Too many smart searches, brah. Take one break.',
    standardHeaders: true,
    legacyHeaders: false,
});

const questionSubmitLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5, // Only 5 questions per 15 mins (prevents AI cost spikes)
    message: 'You got choke questions! Wait one bit before asking more.',
    standardHeaders: true,
    legacyHeaders: false,
});

const pageLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    message: 'Too many requests from this IP, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

const dictionaryLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    message: 'Too many dictionary requests, please try again later.',
});

const adminLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: 'Too many login attempts, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

const userLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many requests, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

const adminActionLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    message: 'Too many admin actions, please slow down, brah.',
    standardHeaders: true,
    legacyHeaders: false,
});


// Canonical host: send www to the apex, which is what every canonical tag,
// og:url, and the sitemap already declare. Matched on the www hostname alone
// so the *.up.railway.app domain and local development are untouched.
app.use((req, res, next) => {
    if (req.hostname === 'www.chokepidgin.com') {
        // Parse rather than concatenate, and forward only path/query/hash. Concatenating
        // req.originalUrl onto a fixed origin is not actually exploitable -- the host is already
        // fixed -- but CodeQL cannot see that (js/server-side-unvalidated-url-redirection), and
        // normalising removes any argument about it.
        let target = 'https://chokepidgin.com/';
        try {
            const parsed = new URL(req.originalUrl, 'https://chokepidgin.com');
            target = `https://chokepidgin.com${parsed.pathname}${parsed.search}${parsed.hash}`;
        } catch { /* malformed URL: fall back to the apex root */ }
        return res.redirect(301, target);
    }
    next();
});

app.use(corsPolicy());

// Security middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: [
                "'self'", 
                "'unsafe-inline'", 
                "https://fonts.googleapis.com",
                "https://cdn.jsdelivr.net",
                "https://accounts.google.com/gsi/style"
            ],
            scriptSrc: [
                "'self'",
                "'unsafe-inline'",
                "https://www.googletagmanager.com",
                "https://www.google-analytics.com",
                "https://cdn.jsdelivr.net",
                "https://code.iconify.design",
                "https://static.cloudflareinsights.com",
                "https://accounts.google.com/gsi/client"
            ],
            imgSrc: [
                "'self'",
                "data:",
                "https://*.google-analytics.com",
                "https://www.google-analytics.com",
                "https://*.googletagmanager.com",
                "https://www.googletagmanager.com",
                "https://cdn-icons-png.flaticon.com",
                "https://*.g.doubleclick.net",
                "https://*.googleusercontent.com"
            ],
            fontSrc: [
                "'self'", 
                "https://fonts.gstatic.com", 
                "https://cdn.jsdelivr.net"
            ],
            connectSrc: [
                "'self'",
                "https://*.google-analytics.com",
                "https://www.google-analytics.com",
                "https://*.analytics.google.com",
                "https://analytics.google.com",
                "https://*.g.doubleclick.net",
                "https://stats.g.doubleclick.net",
                "https://jfzgzjgdptowfbtljvyp.supabase.co",
                "https://*.googletagmanager.com",
                "https://www.googletagmanager.com",
                "https://fonts.googleapis.com",
                "https://fonts.gstatic.com",
                "https://api.elevenlabs.io",
                "https://cdn.jsdelivr.net",
                "https://cdn-icons-png.flaticon.com",
                "https://code.iconify.design",
                "https://api.iconify.design",
                "https://api.simplesvg.com",
                "https://api.unisvg.com",
                "https://static.cloudflareinsights.com",
                "https://cloudflareinsights.com",
                "https://accounts.google.com/gsi/"
            ],
            mediaSrc: [
                "'self'", 
                "blob:", 
                "data:",
                "https://jfzgzjgdptowfbtljvyp.supabase.co"
            ],
            objectSrc: ["'none'"],
            frameSrc: ["https://accounts.google.com/gsi/"],
            frameAncestors: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
            upgradeInsecureRequests: []
        }
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
    }
}));

// Compression middleware
app.use(compression());

// Cache headers for static API data (1 hour for data that rarely changes)
const staticDataCache = (req, res, next) => {
    res.set('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    next();
};

// Apply caching to static data endpoints
app.use('/api/dictionary', staticDataCache);
app.use('/api/phrases', staticDataCache);
app.use('/api/stories', staticDataCache);
app.use('/api/quiz', staticDataCache);
app.use('/api/crossword', staticDataCache);
app.use('/api/pickup-lines', staticDataCache);
app.use('/api/pickup-components', staticDataCache);
app.use('/api/wordle/words', staticDataCache);
app.use('/api/lessons', staticDataCache);

// JSON body parser for API endpoints with size limits
app.use(express.json({
    limit: '10kb',
    strict: true
}));

// URL-encoded body parser with size limits
app.use(express.urlencoded({
    extended: true,
    limit: '10kb'
}));

// Healthcheck endpoints for Railway / deployment uptime probes (exempt from rate limits)
app.get(['/health', '/api/health'], (req, res) => {
    res.status(200).json({
        status: 'healthy',
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
    });
});

// Apply general rate limiting to all API routes
app.use('/api/', apiLimiter);

// Rate limiting for admin login and actions
app.use('/api/admin/login', adminLoginLimiter);
app.use('/api/admin', adminActionLimiter);

// Mount modular routes
const ttsRouter = ttsRoutes(translationLimiter, supabaseAdmin);
// Frontend uses /api/text-to-speech
app.post('/api/text-to-speech', translationLimiter, (req, res, next) => {
    req.url = '/text-to-speech';
    ttsRouter(req, res, next);
});
app.use('/api/dictionary', dictionaryRoutes(supabase, dictionaryLimiter, dictionaryCache, semanticSearchLimiter));
app.use('/api', contentRoutes(supabase, dictionaryLimiter));
const gamesRouter = gamesRoutes(supabase, dictionaryLimiter, gamificationService, supabaseAdmin);
app.use('/api', gamesRouter);
app.use('/api/games', gamesRouter);
app.use('/api', pickupRoutes(supabase, dictionaryLimiter, translationLimiter));
app.use('/api/ai', aiRoutes(supabase, dictionaryCache, aiChatLimiter, gamificationService, aiTranslateLimiter));
app.use('/api/suggestions', suggestionsRoutes(supabase, apiLimiter, gamificationService));
app.use('/api/questions', questionsRoutes(supabase, questionSubmitLimiter, gamificationService, dictionaryCache));
app.use('/api/user/google-auth', userLoginLimiter);
app.use('/api/user', userRoutes(supabaseAdmin, gamificationService));
app.use('/api/admin', adminRoutes(supabaseAdmin, adminAuth, settingsManager));

// Return JSON 404 for any unmatched /api/* route so broken API endpoints never
// fall through to the SPA index.html (200 text/html) fallback below.
app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
});

// ============================================
// SEO: Spelling Variant Redirects
// ============================================
const spellingRedirects = require('./services/word-redirects');

// SEO: Spelling Variant Redirects for Words
app.use('/word/:slug', pageLimiter, (req, res, next) => {
    if (!req.params.slug) return next();

    // Sanitize slug to prevent directory traversal
    const rawSlug = req.params.slug;
    const safeSlug = path.basename(rawSlug);

    const slugKey = safeSlug.replace('.html', '').toLowerCase();
    const correctSlug = spellingRedirects[slugKey];

    if (correctSlug && correctSlug !== slugKey) {
        // If the correct slug is a "what-does-*-mean" page or a root feature page, it's at the root
        if (correctSlug.startsWith('what-does-') || correctSlug === 'pidgin-bible') {
            return res.redirect(301, `/${correctSlug}.html`);
        }
        return res.redirect(301, `/word/${correctSlug}.html`);
    }

    // Explicitly check for file existence to avoid 5xx or SPA issues
    const baseName = safeSlug.endsWith('.html') ? safeSlug : `${safeSlug}.html`;
    const filePath = path.join(__dirname, 'public', 'word', baseName);
    if (fs.existsSync(filePath)) {
        return sendPublic(res, 'word', baseName);
    }

    // Fallback: check if it exists as a phrase page and redirect
    const phrasePath = path.join(__dirname, 'public', 'phrase', baseName);
    if (fs.existsSync(phrasePath)) {
        console.log(`SEO Redirect: word/${baseName} not found, redirecting to phrase/${baseName}`);
        return res.redirect(301, `/phrase/${baseName}`);
    }

    // Fallback: a "-2"/"-3" page was a duplicate entry that has since been merged into the
    // base word (luau-2 → luau), so send it to the surviving page
    const suffixed = slugKey.match(/^([a-z0-9-]+?)-\d+$/);
    if (suffixed && fs.existsSync(path.join(__dirname, 'public', 'word', `${suffixed[1]}.html`))) {
        return res.redirect(301, `/word/${suffixed[1]}.html`);
    }

    next();
});

// SEO: Spelling Variant Redirects for Phrases
app.use('/phrase/:slug', pageLimiter, (req, res, next) => {
    if (!req.params.slug) return next();

    // Sanitize slug to prevent directory traversal
    const rawSlug = req.params.slug;
    const safeSlug = path.basename(rawSlug);

    const slugKey = safeSlug.replace('.html', '').toLowerCase();
    const correctSlug = spellingRedirects[slugKey];

    if (correctSlug && correctSlug !== slugKey) {
        // If the correct slug is a "what-does-*-mean" page or a root feature page, it's at the root
        if (correctSlug.startsWith('what-does-') || correctSlug === 'pidgin-bible') {
            return res.redirect(301, `/${correctSlug}.html`);
        }
        return res.redirect(301, `/phrase/${correctSlug}.html`);
    }
    // Explicitly check for file existence
    const baseName = safeSlug.endsWith('.html') ? safeSlug : `${safeSlug}.html`;
    const filePath = path.join(__dirname, 'public', 'phrase', baseName);
    if (fs.existsSync(filePath)) {
        return sendPublic(res, 'phrase', baseName);
    }

    // Fallback: check if it exists as a word page and redirect
    const wordPath = path.join(__dirname, 'public', 'word', baseName);
    if (fs.existsSync(wordPath)) {
        console.log(`SEO Redirect: phrase/${baseName} not found, redirecting to word/${baseName}`);
        return res.redirect(301, `/word/${baseName}`);
    }

    // Fallback: merged duplicate "-2"/"-3" phrase pages redirect to the surviving base phrase
    const suffixed = slugKey.match(/^([a-z0-9-]+?)-\d+$/);
    if (suffixed && fs.existsSync(path.join(__dirname, 'public', 'phrase', `${suffixed[1]}.html`))) {
        return res.redirect(301, `/phrase/${suffixed[1]}.html`);
    }

    next();
});

// SEO: Redirect retired "-2"/"-3" duplicate pickup pages to the surviving base pickup page
app.use('/pickup/:slug', pageLimiter, (req, res, next) => {
    if (!req.params.slug) return next();
    const safeSlug = path.basename(req.params.slug);
    const slugKey = safeSlug.replace('.html', '').toLowerCase();
    const baseName = safeSlug.endsWith('.html') ? safeSlug : `${safeSlug}.html`;
    const filePath = path.join(__dirname, 'public', 'pickup', baseName);

    if (fs.existsSync(filePath)) {
        return sendPublic(res, 'pickup', baseName);
    }

    const suffixed = slugKey.match(/^([a-z0-9-]+?)-\d+$/);
    if (suffixed && fs.existsSync(path.join(__dirname, 'public', 'pickup', `${suffixed[1]}.html`))) {
        return res.redirect(301, `/pickup/${suffixed[1]}.html`);
    }

    next();
});

// Initialize settings manager at startup
(async () => {
    if (supabaseAdmin) {
        try {
            await settingsManager.initialize(supabaseAdmin);
        } catch (error) {
            console.error('Failed to initialize settings manager:', error.message);
        }
    }
})();

// ============================================
// SEO: Redirect index.html to /
// ============================================
app.get(['/index.html', '/index'], pageLimiter, (req, res) => {
    res.redirect(301, '/');
});

// ============================================
// SEO: Redirect 'is-haole-a-slur' queries to what-does-haole-mean guide
// ============================================
app.get(['/is-haole-a-slur', '/is-haole-a-slur.html', '/is-haole-offensive', '/is-haole-offensive.html'], pageLimiter, (req, res) => {
    res.redirect(301, '/what-does-haole-mean.html#is-haole-a-slur');
});

// ============================================
// SEO: Redirect common 'pidgin' search typos to /dictionary.html
// ============================================
app.get(['/pigdin', '/pigdin.html', '/pigin', '/pigin.html'], pageLimiter, (req, res) => {
    res.redirect(301, '/dictionary.html');
});

// ============================================
// SEO: Redirect legacy 'what-does-X-mean.html' to '/word/X.html'
// ============================================
app.get(['/what-does-:word-mean.html', '/what-is-:word-mean.html', '/what-does-:word.html', '/what-is-:word.html'], (req, res, next) => {
    const word = req.params.word;

    // Only allow safe slug characters to avoid path traversal
    if (!/^[a-z0-9-]+$/i.test(word)) {
        return res.redirect(301, '/');
    }

    const publicDir = path.join(__dirname, 'public');
    const legacyFile = path.basename(req.path); // strip any directory components
    const legacyFilePath = path.join(publicDir, legacyFile);

    // Ensure resolved path stays within publicDir
    if (legacyFilePath.startsWith(publicDir + path.sep) && fs.existsSync(legacyFilePath)) {
        return sendPublic(res, legacyFile);
    }

    console.log(`SEO: Redirecting legacy URL ${req.path} to /word/${word}.html`);
    return res.redirect(301, `/word/${word}.html`);
});

// Serve static files from public directory with smarter caching
app.use(express.static(path.join(__dirname, 'public'), {
    maxAge: '1h', // Default 1 hour for assets
    etag: true,
    dotfiles: 'deny',
    setHeaders: (res, filePath, stat) => {
        // sw.js must NEVER be cached by HTTP caches so updates are immediately detected
        if (filePath.endsWith('sw.js')) {
            res.set('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
            res.set('Pragma', 'no-cache');
            res.set('Expires', '0');
        } else if (filePath.endsWith('.html')) {
            // HTML files should always be revalidated (Cache-Busting)
            res.set('Cache-Control', 'public, no-cache, must-revalidate');
        } else if (filePath.endsWith('.css') || filePath.endsWith('.js')) {
            // Build stamps ?v=<10-hex md5> onto CSS/JS URLs. Versioned URLs are cached
            // as immutable ONLY when v matches the served file's real hash; a mismatch
            // (deploy cutover, pre-deploy probe) gets no-cache so stale bytes can't be
            // pinned under the new key. Unversioned URLs keep 1h.
            const rawUrl = (res.req && (res.req.originalUrl || res.req.url)) || '';
            res.set('Cache-Control', assetCacheControl(filePath, rawUrl, stat));
        } else if (/\.(jpg|jpeg|png|gif|ico|svg|webp)$/.test(filePath)) {
            // Images can stay cached longer
            res.set('Cache-Control', 'public, max-age=86400');
        }
    }
}));

// Everything unmatched: tidy up clean URLs, then a real 404
// Use app.use() without a path to avoid path-to-regexp issues in Express 5
app.use(pageLimiter, (req, res, next) => {
    // Only handle GET requests that haven't been handled by static/api
    if (req.method !== 'GET') return next();
    
    // If it looks like a file (has an extension), it's a 404
    if (path.extname(req.path)) {
        return sendNotFound(req, res);
    }

    // Clean URL for a page that exists (/dictionary, /word/pau): send it to the real one
    const cleanPath = req.path.replace(/\/+$/, '');
    const cleanFile = path.resolve(PUBLIC_DIR, `.${cleanPath}.html`);
    if (/^(\/[a-z0-9-]+)+$/i.test(cleanPath) && cleanFile.startsWith(PUBLIC_DIR + path.sep) && fs.existsSync(cleanFile)) {
        return res.redirect(301, `${cleanPath}.html`);
    }

    // Anything else used to get the homepage with a 200, which hid broken links from
    // visitors and looked like duplicate homepages to search engines
    sendNotFound(req, res);
});

// Start server
const server = app.listen(PORT, () => {
    console.log(`🌺 ChokePidgin server running on port ${PORT}`);
    console.log(`🌐 Local: http://localhost:${PORT}`);
    console.log(`📁 Serving files from: ${path.join(__dirname, 'public')}`);
});

// Server timeouts
server.setTimeout(30000);
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

// Graceful shutdown
const gracefulShutdown = (signal) => {
    console.log(`\n🛑 Received ${signal}, starting graceful shutdown...`);

    server.close(() => {
        console.log('✅ HTTP server closed');
        process.exit(0);
    });

    setTimeout(() => {
        console.error('⚠️ Could not close connections in time, forcefully shutting down');
        process.exit(1);
    }, 10000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('uncaughtException', (err) => {
    console.error('⚠️ Uncaught Exception:', err);
    gracefulShutdown('UNCAUGHT_EXCEPTION');
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('⚠️ Unhandled Rejection at:', promise, 'reason:', reason);
});
