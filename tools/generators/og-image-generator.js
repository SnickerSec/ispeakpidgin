const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

/**
 * OG Image Generator Utility
 * Draws the 1200x630 social share cards in the site's look: flat colour, Paytone One, a wave.
 */

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const MARGIN = 80;
const TEXT_WIDTH = OG_WIDTH - MARGIN * 2;
const TITLE_MAX_HEIGHT = 270;
const TEXT_BOTTOM = 465; // the wave starts here
const TITLE_GAP = 46;
const SUBTITLE_MAX_CHARS = 100;

// Bundled, because the build image has only Liberation Sans
const DISPLAY_FONT = { name: 'Paytone One', file: path.join(__dirname, 'fonts/PaytoneOne-Regular.ttf') };
const LOGO_FONT = { name: 'Pacifico', file: path.join(__dirname, 'fonts/Pacifico-Regular.ttf') };
const BODY_FONT = { name: 'Arial, Liberation Sans, sans-serif bold' };

// Same palette as src/styles/tailwind.css
const LAGOON = { bg: '#08262b', wave: '#0f6070', title: '#ffc53d', subtitle: '#f7f3e8', logo: '#ffc53d' };
const HIBISCUS = { bg: '#a62a4e', wave: '#7d2440', title: '#fff0f3', subtitle: '#ffe0e6', logo: '#ffc53d' };
const LILIKOI = { bg: '#ffc53d', wave: '#08262b', title: '#08262b', subtitle: '#08262b', logo: '#ffc53d' };

const SCHEMES = { food: LILIKOI, slang: HIBISCUS, action: HIBISCUS };

function escapeMarkup(text) {
    return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

// Text is drawn with system fonts via fontconfig wherever the bundled fonts lack a glyph. A
// container without fonts (node:20-slim) draws those as boxes.
let fontCheckDone = false;
function warnIfNoFonts() {
    if (fontCheckDone || process.platform !== 'linux') return;
    fontCheckDone = true;
    try {
        const fonts = require('child_process').execSync('fc-list', { encoding: 'utf8' });
        if (fonts.trim()) return;
    } catch (_) { /* fc-list missing means fontconfig is missing */ }
    console.error('❌ No system fonts found: OG images will render as empty boxes. Install fonts-liberation2 (see Dockerfile).');
}

/** Renders word-wrapped text; returns { data, info } with its real pixel size */
function renderText(text, font, size, color, lineHeight = 1) {
    return sharp({
        text: {
            text: `<span foreground="${color}" line_height="${lineHeight}">${escapeMarkup(text)}</span>`,
            font: `${font.name} ${size}`,
            fontfile: font.file,
            width: TEXT_WIDTH,
            dpi: 72,
            rgba: true
        }
    }).png().toBuffer({ resolveWithObject: true });
}

/** Largest title that fits its box, measured rather than estimated */
async function renderTitle(title, color) {
    let rendered;
    for (const size of [200, 164, 132, 112, 96, 80, 68, 56, 46, 38]) {
        rendered = await renderText(title, DISPLAY_FONT, size, color, 0.8);
        if (rendered.info.width <= TEXT_WIDTH && rendered.info.height <= TITLE_MAX_HEIGHT) break;
    }
    return rendered;
}

function truncate(text, max) {
    if (text.length <= max) return text;
    return text.slice(0, max).replace(/\s+\S*$/, '') + '…';
}

const logos = new Map();
function renderLogo(color) {
    if (!logos.has(color)) logos.set(color, renderText('ChokePidgin.com', LOGO_FONT, 44, color));
    return logos.get(color);
}

/**
 * Generates an OG image and saves it to disk. An existing file is kept unless overwrite is set.
 */
async function generateOgImage(options) {
    const { title, subtitle, category = 'general', outputDir, filename, overwrite = false } = options;

    try {
        const outputPath = path.join(outputDir, filename);
        if (!overwrite && fs.existsSync(outputPath)) return true;
        fs.mkdirSync(outputDir, { recursive: true });
        warnIfNoFonts();

        const scheme = SCHEMES[category.toLowerCase()] || LAGOON;
        const layers = [];

        const titleImage = await renderTitle(title || 'ChokePidgin', scheme.title);
        const sub = subtitle
            ? await renderText(truncate(String(subtitle), SUBTITLE_MAX_CHARS), BODY_FONT, 38, scheme.subtitle)
            : null;
        const textHeight = titleImage.info.height + (sub ? TITLE_GAP + sub.info.height : 0);
        const top = Math.max(50, Math.round((TEXT_BOTTOM - textHeight) / 2));
        layers.push({ input: titleImage.data, left: MARGIN, top });
        if (sub) layers.push({ input: sub.data, left: MARGIN, top: top + titleImage.info.height + TITLE_GAP });

        const logo = await renderLogo(scheme.logo);
        layers.push({ input: logo.data, left: MARGIN, top: OG_HEIGHT - 32 - logo.info.height });

        const background = Buffer.from(`
    <svg width="${OG_WIDTH}" height="${OG_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="${scheme.bg}" />
        <path d="M0,505 Q150,465 300,505 T600,505 T900,505 T1200,505 V630 H0 Z" fill="${scheme.wave}" />
    </svg>`);

        const pipeline = sharp(background).composite(layers);
        const ext = path.extname(filename).toLowerCase();
        if (ext === '.png') {
            await pipeline.png({ quality: 80, compressionLevel: 9 }).toFile(outputPath);
        } else if (ext === '.jpg' || ext === '.jpeg') {
            await pipeline.jpeg({ quality: 85 }).toFile(outputPath);
        } else {
            await pipeline.webp({ quality: 80 }).toFile(outputPath);
        }

        return true;
    } catch (err) {
        console.error(`Error generating OG image for ${title}:`, err.message);
        return false;
    }
}

module.exports = {
    generateOgImage
};
