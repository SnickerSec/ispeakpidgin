#!/usr/bin/env node
/**
 * Phonetic transform regression tests.
 *
 * These are the defects that survived to production because the pronunciation audit only ever
 * ran against 88 mock fixtures and reported "Problematic: 0". Each case below was observed on
 * real dictionary content.
 */
const {
    applyPronunciationCorrections: f,
    PIDGIN_PRONUNCIATION_MAP: map
} = require('../../src/components/speech/elevenlabs-speech.js');

const cases = [
    // --- English words must not be run through Hawaiian vowel rules -----------------
    // "our" hit the `ou` trigger and the u->oo rule, becoming "ooor".
    ['our', 'our'], ['Our', 'our'], ['sour', 'sour'], ['hour', 'hour'],
    ['flour', 'flour'], ['tour', 'tour'], ['four', 'four'], ['pour', 'pour'],
    ['your', 'your'],

    // --- Hawaiian words carrying a diacritic must be syllabified, not passed through -
    // These reached ElevenLabs with macrons intact, or with the okina simply deleted.
    ["'āina", 'ah-ee-nah'], ["'ōkole", 'oh-koh-leh'], ["'ahi", 'ah-hee'],
    ["'ae", 'eye'], ["'aumakua", 'ow-mah-koo-ah'],

    // --- The vocative pause must not lead with a comma or stack on re-application ----
    ['brah', 'brah'],
    ['shoots brah', 'shoots, brah'],

    // --- Multi-word map entries must survive the per-word rules ---------------------
    // The word-level pass ran before the multi-word sweep, so by the time a phrase key was
    // looked up its own words had already been rewritten and it no longer matched itself.
    // 15 of the 65 multi-word entries were unreachable: the map said one thing, users heard
    // another.
    ['pau hana', 'pow hah-nah'], ['hana hou', 'hah-nah hoh'],
    ['kau kau', 'cow-cow'], ['a hui hou', 'ah-hoo-ee-hoh'],
    ['broke da mouth', 'broke dah mowt'], ['kanak attack', 'kah-nahk ah-tack'],
    ['no ka oi', 'noh kah oy'], ['shred da gnar', 'shred dah nahr'],
    ['poke bowl', 'poh-kay bohl'], ['tūtū kāne', 'too-too kah-nay'],

    // --- A map value must never be re-substituted by a later pass -------------------
    // These stacked their own tail on every sweep, and 'hoaloha' had the 'ho' inside its own
    // replacement rewritten to 'hoh'.
    ['chee hu', 'chee-hoo!'], ['chee-hoo', 'chee-hoo!'], ['cheehoo', 'chee-hoo!'],
    ['kay den', 'kay den...'], ['hoaloha', 'ho-ah-low-hah'],

    // --- Terms whose only pronunciation guide carried no phonetic information --------
    // Authored guides that just restate the spelling in capitals ("MAKA PIAPIA") are dropped
    // as no-ops, which left these Hawaiian words going to ElevenLabs as raw English spelling.
    ['braddah', 'brah-dah'], ['okole', 'oh-koh-leh'],
    // English 'ai' stays English; Hawaiian-spelled 'ai' and 'ai' before y / at the end -> eye.
    ['she said', 'she said'], ['again?', 'again?'], ['rain', 'rain'], ['training', 'training'],
    ['mainland', 'mainland'], ['daily', 'daily'], ['raise', 'raise'],
    ['makai', 'mah-kye'], ['lanai', 'lah-nye'], ['Waikiki', 'wye-kee-kee'], ['aiyah', 'eye-yah'],
    ['saimin', 'sigh-min'], ['chai', 'cheye'],
    // Map words next to punctuation must still hit the map (were "eyenokea." / "ookoolele?").
    ['Ainokea, let her be.', 'eye-no-keh-ah, let hah be.'], ['Ainokea.', 'eye-no-keh-ah.'],
    ['ukulele?', 'oo-koo-leh-leh?'], ['He play ʻukulele!', 'he play oo-koo-leh-leh!'],
    ['"Kolohe," she yelled.', '"koh-low-hay," she yelled.'],
    ['okole hao', 'oh-koh-leh how'], ['maka piapia', 'mah-kah pee-ah-pee-ah'],
    // Cantonese 粉 is "foon"; read as the English word "fun" the dish is simply wrong.
    ['chow fun', 'chow foon'],
    // --- Pidgin, not classical Hawaiian ---------------------------------------------
    // This dictionary documents Hawaii Creole, so local cadence beats citation forms. These
    // were briefly "corrected" to Pukui-Elbert and are wrong for Pidgin: nobody at a backyard
    // jam draws "hana hou" out to "hoh-oo", "oe" really is heard as "oy", and the [v]
    // allophone marks a language-immersion teacher, not a local -- outside place names like
    // Ewa and Haleʻiwa, where "EH-vah" IS the local pronunciation and stays.
    ['nēnē', 'nay-nay'], ['laulau', 'laow-laow'], ['pāhoehoe', 'pah-hoy-hoy'],
    ['moemoe', 'moy-moy'], ['wahine', 'wah-hee-nay'], ['wikiwiki', 'wee-kee-wee-kee'],
    ['wana', 'wah-nah'], ['uwau', 'oo-wow'], ['poke', 'poh-kay'],
    ['ewa', 'eh-vah'], ['haleʻiwa', 'hah-lay-ee-vah'],
    // [au] must never be spelled "low": a reader takes "LOW-low" for high/low.
    ['pilau', 'pee-laow'], ['hukilau', 'hoo-kee-laow'], ['halau', 'hah-laow'],

    // Hawaiian ai/au. The page used to display these as "KAI"/"WAI"/"LAU", which an
    // English-first reader says "kay"/"way"/"law" -- the guide taught the wrong sound.
    ['kai', 'kye'], ['wai', 'wye'], ['lau', 'laow'], ['gai', 'guy'],
    ['uku pau', 'oo-koo pow'], ['pipi kaula', 'pee-pee kow-lah'],

    // --- Regressions guard: these were already correct and must stay correct ---------
    ['da kine', 'dah kyne'], ['pau', 'pow'], ['mauka', 'mow-kah'],
    ['keiki', 'kay-kee'], ['ono', 'oh-noh'],
    ["bust 'em up", 'bust em up'],

    // --- Sentences keep natural spelling --------------------------------------------
    // Respelling every word made the Talk Story voices halting: 173 audible gaps vs 116.
    ["Chee-hoo! Howzit brah, I stay Keanu! What's da scoops?", "Chee-hoo! Howzit brah, I stay Keanu! What's da scoops?"],
    ['We go holoholo mauka side after pau hana, yeah?', 'We go holoholo mauka side after pow hana, yeah?'],
    ['Shoots den, bumbye we go da beach.', 'Shoots den, bumbye we go da beach.'],
    ['Cousin Kaipo get da kine poke.', 'Cousin Kai-po get da kyne poke.'],
    ['The keiki went with their father.', 'Da keiki went wit dea faddah.'],
    ['Pau already, we going home now.', 'Pow already, we going home now.'],
    ...['aina', "'aina", '‘aina', 'ʻaina', 'ʻāina'].map(w => [`We gotta malama da ${w} today.`, 'We gotta malama da ʻāina today.']),
    // Not speech: emoji and markdown go, digits stay, mid-sentence ellipses become a comma.
    ['*Ho brah* 🤙🏽 take H-1 for 20 minutes... den exit.', 'Ho brah take H-1 for 20 minutes, den exit.'],
];

let failed = 0;
console.log('🔤 Phonetic transform regression\n');
for (const [input, expected] of cases) {
    const actual = f(input);
    const ok = actual === expected;
    if (!ok) failed++;
    console.log(`  ${ok ? '✅' : '❌'} ${JSON.stringify(input).padEnd(16)} -> ${JSON.stringify(actual)}${ok ? '' : `  (expected ${JSON.stringify(expected)})`}`);
}

// The transform runs once at the TTS boundary, but a caller that double-applies must not
// compound damage -- that is what the old `brah` rule did.
const idempotent = ['We go eat kaukau after pau hana wit da ʻohana.', 'shoots brah', 'eh brah', 'da kine', "'āina"];
console.log('\n  idempotency (f(f(x)) === f(x)):');
for (const t of idempotent) {
    const once = f(t), twice = f(once);
    const ok = once === twice;
    if (!ok) failed++;
    console.log(`  ${ok ? '✅' : '❌'} ${JSON.stringify(t).padEnd(16)} ${JSON.stringify(once)}${ok ? '' : ` -> ${JSON.stringify(twice)}`}`);
}

// Structural invariant, worth more than any list of examples above: every key in the map must
// transform to exactly the value the map gives it. An entry that cannot reach the output is a
// silent lie about what users hear, and enumerated cases only ever catch the ones somebody
// happened to notice.
const unreachable = Object.keys(map).filter(key => f(key) !== map[key]);
console.log(`\n  map round-trip (${Object.keys(map).length} keys):`);
if (unreachable.length) {
    failed += unreachable.length;
    unreachable.forEach(key => console.log(
        `  ❌ ${JSON.stringify(key).padEnd(16)} -> ${JSON.stringify(f(key))}  (map says ${JSON.stringify(map[key])})`));
} else {
    console.log('  ✅ every map entry reaches the output unchanged');
}

console.log(failed ? `\n❌ ${failed} failing\n` : '\n🎉 All phonetic regression cases passed\n');
process.exit(failed ? 1 : 0);
