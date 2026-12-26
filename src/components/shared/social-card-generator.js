/**
 * Social Card Generator
 * Creates square word cards for Instagram/TikTok sharing, matching the link-preview cards
 * drawn by tools/generators/og-image-generator.js
 */
const SOCIAL_CARD_COLORS = {
    default: { bg: '#08262b', wave: '#0f6070', title: '#ffc53d', text: '#f7f3e8' },
    slang: { bg: '#a62a4e', wave: '#7d2440', title: '#fff0f3', text: '#ffe0e6' },
    food: { bg: '#ffc53d', wave: '#08262b', title: '#08262b', text: '#08262b' }
};

class SocialCardGenerator {
    constructor() {
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.size = 1080; // Instagram Square
        this.canvas.width = this.size;
        this.canvas.height = this.size;
    }

    async generate(options) {
        const {
            title,
            subtitle,
            category = 'general'
        } = options;

        const ctx = this.ctx;
        const s = this.size;
        const margin = 90;
        const maxWidth = s - margin * 2;
        const colors = SOCIAL_CARD_COLORS[category] || SOCIAL_CARD_COLORS.default;

        // The canvas draws a fallback font unless the page's webfonts are ready first
        if (document.fonts) {
            await Promise.all(['120px "Paytone One"', '60px Pacifico', '600 52px Inter']
                .map(font => document.fonts.load(font, title).catch(() => null)));
        }

        // Background and wave
        ctx.fillStyle = colors.bg;
        ctx.fillRect(0, 0, s, s);
        ctx.fillStyle = colors.wave;
        ctx.beginPath();
        ctx.moveTo(0, 870);
        ctx.quadraticCurveTo(s / 8, 820, s / 4, 870);
        ctx.quadraticCurveTo(s * 3 / 8, 920, s / 2, 870);
        ctx.quadraticCurveTo(s * 5 / 8, 820, s * 3 / 4, 870);
        ctx.quadraticCurveTo(s * 7 / 8, 920, s, 870);
        ctx.lineTo(s, s);
        ctx.lineTo(0, s);
        ctx.fill();

        // Title: shrink until it fits in three lines
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        let size = 220;
        let lines;
        do {
            size -= 10;
            ctx.font = `${size}px "Paytone One", Inter, sans-serif`;
            lines = this.wrapText(ctx, title, maxWidth);
        } while (size > 50 && (lines.length > 3 || lines.some(l => ctx.measureText(l).width > maxWidth)));

        const titleLine = size * 1.05;
        ctx.font = '600 52px Inter, sans-serif';
        const meaning = this.wrapText(ctx, subtitle || '', maxWidth).slice(0, 4);
        let y = (850 - lines.length * titleLine - meaning.length * 68 - 30) / 2 + size * 0.85;

        ctx.fillStyle = colors.title;
        ctx.font = `${size}px "Paytone One", Inter, sans-serif`;
        lines.forEach(line => { ctx.fillText(line, margin, y); y += titleLine; });

        // Meaning
        y += 30 - size * 0.25;
        ctx.fillStyle = colors.text;
        ctx.font = '600 52px Inter, sans-serif';
        meaning.forEach(line => { ctx.fillText(line, margin, y); y += 68; });

        // Logo
        ctx.fillStyle = '#ffc53d';
        ctx.font = '60px Pacifico, cursive';
        ctx.fillText('ChokePidgin.com', margin, s - 65);

        return this.canvas.toDataURL('image/png');
    }

    wrapText(ctx, text, maxWidth) {
        const lines = [];
        let line = '';
        for (const word of text.split(/\s+/).filter(Boolean)) {
            const next = line ? `${line} ${word}` : word;
            if (line && ctx.measureText(next).width > maxWidth) {
                lines.push(line);
                line = word;
            } else {
                line = next;
            }
        }
        if (line) lines.push(line);
        return lines;
    }

    download(dataUrl, filename) {
        const link = document.createElement('a');
        link.download = filename;
        link.href = dataUrl;
        link.click();
    }
}

window.socialCardGenerator = new SocialCardGenerator();
