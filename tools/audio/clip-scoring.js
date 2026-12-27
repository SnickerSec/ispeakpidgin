/**
 * Scores the phonemes heard in a clip against the phonemes its respelling should produce.
 *
 * Only differences a listener would notice should cost much. The recogniser swaps near vowels
 * (ah/aw, ih/ee) and voicing (b/p) on good clips, so those are cheap; an added syllable
 * ("kine" as "ky-nee") or a different vowel ("kine" as "keen") is not.
 */

const VOWEL_CLASSES = {
    I: ['i', 'iː', 'ɪ', 'ᵻ', 'ɨ'],
    E: ['e', 'eː', 'ɛ', 'ɛː', 'eɪ', 'œ', 'ø'],
    A: ['a', 'aː', 'ɑ', 'ɑː', 'ɐ', 'ʌ', 'æ', 'ɒ'],
    O: ['o', 'oː', 'oʊ', 'əʊ', 'ɔ', 'ɔː'],
    U: ['u', 'uː', 'ʊ', 'ʉ', 'ɯ', 'y'],
    AI: ['aɪ', 'ai', 'ɑɪ'],
    AU: ['aʊ', 'au'],
    OI: ['ɔɪ', 'oɪ', 'ɔø'],
    R: ['ɚ', 'ɝ', 'ɜː', 'ɜ'],
    X: ['ə']
};
const CONSONANT_CLASSES = {
    P: ['p', 'b', 'pʰ'], T: ['t', 'd', 'ɾ', 'ʔ', 'tʰ', 'θ', 'ð'], K: ['k', 'ɡ', 'kʰ', 'x'],
    F: ['f', 'v', 'β'], S: ['s', 'z', 'ts', 'dz'], SH: ['ʃ', 'ʒ', 'tʃ', 'dʒ', 'ɕ', 'tɕ'],
    N: ['n', 'ŋ', 'ɲ', 'm'], L: ['l', 'ɹ', 'r', 'ɫ', 'ʎ'], W: ['w', 'ʋ'], J: ['j'], H: ['h', 'ç']
};
// One symbol for two sounds.
const SPLITS = {
    'ju': ['j', 'u'], 'ja': ['j', 'a'], 'ɐɐ': ['ɐ'],
    'iə': ['i', 'ə'], 'əl': ['ə', 'l'], 'n̩': ['ə', 'n'], 'aɪə': ['aɪ', 'ə'], 'aɪɚ': ['aɪ', 'ɚ'],
    'ɔːɹ': ['ɔː', 'ɹ'], 'oːɹ': ['oː', 'ɹ'], 'ɑːɹ': ['ɑː', 'ɹ'], 'ɛɹ': ['ɛ', 'ɹ'], 'ɪɹ': ['ɪ', 'ɹ'], 'ʊɹ': ['ʊ', 'ɹ']
};

const NEAR = 0.3;
const NEAR_VOWELS = new Set([
    'A-O', 'A-E', 'E-I', 'O-U', 'A-AI', 'A-AU', 'AU-O', 'AI-OI', 'O-OI', 'A-R', 'E-R', 'O-R'
]);
// A diphthong and its two halves in a row are the same sound: "eye" and "ah-ee".
const HALVES = { AI: ['A', 'IE'], AU: ['AO', 'UO'], OI: ['O', 'IE'], E: ['E', 'I'], O: ['O', 'U'] };
const DELETE_CONSONANT = 0.4;

const classOf = {};
for (const [name, list] of Object.entries(VOWEL_CLASSES)) list.forEach(p => { classOf[p] = { vowel: true, name }; });
for (const [name, list] of Object.entries(CONSONANT_CLASSES)) list.forEach(p => { classOf[p] = { vowel: false, name }; });

function toUnits(phonemes) {
    return phonemes.flatMap(p => SPLITS[p] || [p]).map(p => ({ p, ...(classOf[p] || { vowel: false, name: p }) }));
}

function swapCost(a, b) {
    if (a.vowel !== b.vowel) return Infinity;
    if (a.p === b.p || a.name === b.name) return 0;
    if (!a.vowel) return 0.6;
    if (a.name === 'X' || b.name === 'X') return NEAR;
    return NEAR_VOWELS.has([a.name, b.name].sort().join('-')) ? NEAR : 1;
}

function gapCost(unit) {
    if (!unit.vowel) return DELETE_CONSONANT;
    return unit.name === 'X' ? 0.6 : 1;
}

function isHalves(whole, first, second) {
    const halves = HALVES[whole.name];
    return Boolean(halves && first.vowel && second.vowel &&
        halves[0].includes(first.name) && halves[1].includes(second.name));
}

/**
 * @param {string[]} expected
 * @param {string[]} heard
 * @returns {{ vowelCost: number, vowels: number, problems: string[] }} vowelCost is near 0 for a clean clip
 */
function scoreClip(expected, heard) {
    const e = toUnits(expected), h = toUnits(heard);
    const best = Array.from({ length: e.length + 1 }, () => new Array(h.length + 1).fill(null));
    best[0][0] = { cost: 0 };
    const offer = (i, j, from, step, problem, vowel) => {
        const cost = from.cost + step;
        if (!best[i][j] || cost < best[i][j].cost) best[i][j] = { cost, from, problem, vowelStep: vowel ? step : 0 };
    };
    for (let i = 0; i <= e.length; i++) {
        for (let j = 0; j <= h.length; j++) {
            if (i && best[i - 1][j]) {
                const u = e[i - 1];
                offer(i, j, best[i - 1][j], gapCost(u), u.vowel ? `missing syllable "${u.p}"` : `missing "${u.p}"`, u.vowel);
            }
            if (j && best[i][j - 1]) {
                const u = h[j - 1];
                offer(i, j, best[i][j - 1], gapCost(u), u.vowel ? `extra syllable "${u.p}"` : `extra "${u.p}"`, u.vowel);
            }
            if (i && j && best[i - 1][j - 1]) {
                const cost = swapCost(e[i - 1], h[j - 1]);
                offer(i, j, best[i - 1][j - 1], cost, cost > NEAR ? `"${h[j - 1].p}" for "${e[i - 1].p}"` : null, e[i - 1].vowel);
            }
            if (i && j > 1 && best[i - 1][j - 2] && isHalves(e[i - 1], h[j - 2], h[j - 1])) offer(i, j, best[i - 1][j - 2], 0.1, null);
            if (i > 1 && j && best[i - 2][j - 1] && isHalves(h[j - 1], e[i - 2], e[i - 1])) offer(i, j, best[i - 2][j - 1], 0.1, null);
            // The same vowel twice is often one long vowel to the recogniser ("poo-oo").
            if (i > 1 && best[i - 1][j] && e[i - 1].vowel && e[i - 1].name === e[i - 2].name) offer(i, j, best[i - 1][j], 0.2, null);
        }
    }
    const problems = [];
    let vowelCost = 0;
    for (let at = best[e.length][h.length]; at.from; at = at.from) {
        if (at.problem) problems.unshift(at.problem);
        vowelCost += at.vowelStep;
    }
    return { vowelCost: Math.round(vowelCost * 100) / 100, vowels: Math.max(1, e.filter(u => u.vowel).length), problems };
}

// Below this the audio fits the expected sounds nearly as well as the reported ones.
const MIN_MARGIN = 3;
// The "da kine" clip a user reported as "ky-nee" scored 4.3, so that must count as likely.
const SURE_MARGIN = 4;
// Share of the vowels that must be wrong. Words run together in a phrase, so one odd vowel in
// eight is normal speech, while one in two is "kine" as "ky-nee".
const VOWELS_WRONG = 0.3;

/**
 * "likely": wrong vowels or syllables, and the recording is clear about it.
 * "possible": the same, less clearly. Consonants alone never flag a clip: the recogniser
 * confuses them on good ones.
 */
function classify({ vowelCost, vowels }, margin) {
    if (vowelCost < 1 || vowelCost < vowels * VOWELS_WRONG || margin < MIN_MARGIN) return 'ok';
    return margin >= SURE_MARGIN ? 'likely' : 'possible';
}

/** What the recogniser may report, keyed by the symbol reported for the whole class. */
const PHONEME_CLASSES = Object.fromEntries([
    ...Object.values(VOWEL_CLASSES), ...Object.values(CONSONANT_CLASSES), ...Object.keys(SPLITS).map(p => [p])
].map(list => [list[0], list]));

module.exports = { scoreClip, classify, PHONEME_CLASSES };
