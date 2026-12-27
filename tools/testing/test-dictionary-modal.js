#!/usr/bin/env node
/**
 * The dictionary word pop-up shows escaped text but must speak and link the raw text.
 * It used to send its escaped copy to the voice, so 'ono went out as "&#039;ono" and was
 * recorded and cached that way.
 */
const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '../../src/components/dictionary/dictionary-page.js'), 'utf8');

/** Opens the pop-up for `entry` and returns its markup and a click(selector) function. */
function openPopup(entry) {
    const spoken = [];
    const buttons = {};
    const modal = {
        addEventListener() {},
        querySelector(selector) {
            // Like the DOM: null unless the markup has an element with that class.
            if (!new RegExp(`class="[^"]*(?<![\\w-])${selector.slice(1)}(?![\\w-])`).test(this.innerHTML)) return null;
            return (buttons[selector] ||= { addEventListener(type, handler) { this[type] = handler; } });
        }
    };
    const location = { href: '' };
    const sandbox = {
        console,
        window: { addEventListener() {}, favoritesManager: { isFavorite: () => false }, location },
        document: { addEventListener() {}, createElement: () => modal, body: { appendChild() {}, removeChild() {} } },
        pidginDictionary: { isNewSystem: true, dataLoader: { getById: () => entry } },
        pidginSpeech: { speak: async text => { spoken.push(text); } }
    };
    vm.runInNewContext(`${source}\n;showWordDetails('x');`, sandbox);
    return { html: modal.innerHTML, spoken, location, click: selector => buttons[selector].click() };
}

const popup = openPopup({
    pidgin: "'ono", english: ['delicious'], pronunciation: 'OH-noh', category: 'food',
    examples: ['Not this one'], audioExample: 'Dis "poke" & rice stay \'ono <3'
});
popup.click('.speak-word');
popup.click('.speak-example');
assert.deepEqual(popup.spoken, ["'ono", 'Dis "poke" & rice stay \'ono <3']);
popup.click('.translate-word');
assert.equal(popup.location.href, "index.html#translator?word='ono");
assert.ok(popup.html.includes('&#039;ono'), 'the markup itself stays escaped');
assert.ok(!popup.html.includes('rice stay \'ono <3'), 'the markup itself stays escaped');

// Without an audio example the first example is spoken.
const fallback = openPopup({ pidgin: 'pau', english: 'done', pronunciation: 'pow', examples: ["I pau fo' today"] });
fallback.click('.speak-example');
assert.deepEqual(fallback.spoken, ["I pau fo' today"]);

// No pronunciation or examples means no speech buttons; the others must still work.
const bare = openPopup({ pidgin: "a'u", english: 'swordfish' });
bare.click('.translate-word');
assert.equal(bare.location.href, "index.html#translator?word=a'u");

console.log('✅ Dictionary pop-up speaks and links unescaped text');
