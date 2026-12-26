/**
 * Redraws the favicon, home-screen icons and logo from one hibiscus drawing.
 * The results are committed; run this by hand after changing the drawing:
 *   node scripts/generate-icons.js
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SRC = path.join(__dirname, '../src');

// radius 0 fills the square, as home-screen icons need: the phone cuts its own corners
function icon({ radius, scale }) {
    const petals = [0, 72, 144, 216, 288]
        .map(a => `<path d="M0 0C-9 -5 -8.5 -14.5 0 -14C8.5 -14.5 9 -5 0 0Z" transform="rotate(${a})"/>`)
        .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="${radius}" fill="#08262b"/>
  <g transform="translate(16 16.8) scale(${scale})">
    <g fill="#ff879d" stroke="#08262b" stroke-width=".7">${petals}</g>
    <circle r="3.6" fill="#a62a4e"/>
    <path d="M0 0L4.6 -6.4" stroke="#ffc53d" stroke-width="2" stroke-linecap="round"/>
    <circle cx="4.8" cy="-6.7" r="1.9" fill="#ffc53d"/>
  </g>
</svg>
`;
}

const favicon = icon({ radius: 7, scale: 1 });
const homeScreen = icon({ radius: 0, scale: 0.82 });

const png = (svg, size) => sharp(Buffer.from(svg), { density: 72 * size / 32 })
    .resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/** An .ico is a small directory followed by ordinary PNGs */
function ico(images) {
    const header = Buffer.alloc(6 + 16 * images.length);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(images.length, 4);
    let offset = header.length;
    images.forEach(({ size, data }, i) => {
        const at = 6 + 16 * i;
        header.writeUInt8(size, at);
        header.writeUInt8(size, at + 1);
        header.writeUInt16LE(1, at + 4);
        header.writeUInt16LE(32, at + 6);
        header.writeUInt32LE(data.length, at + 8);
        header.writeUInt32LE(offset, at + 12);
        offset += data.length;
    });
    return Buffer.concat([header, ...images.map(i => i.data)]);
}

async function main() {
    const write = (file, data) => fs.writeFileSync(path.join(SRC, file), data);

    const small = await Promise.all([16, 32, 48].map(async size => ({ size, data: await png(favicon, size) })));
    small.forEach(({ size, data }) => write(`favicon-${size}x${size}.png`, data));
    write('favicon.ico', ico(small));
    write('assets/icons/favicon.ico', ico(small));
    write('assets/icons/favicon.svg', favicon);

    write('apple-touch-icon.png', await png(homeScreen, 180));
    write('android-chrome-192x192.png', await png(homeScreen, 192));
    write('android-chrome-512x512.png', await png(homeScreen, 512));
    write('assets/images/logo.png', await png(homeScreen, 512));
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
