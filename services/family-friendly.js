/**
 * Decides which entries may be *featured*: picked by the site and put in front of someone who
 * did not ask for them (homepage phrase, Word of the Day). It hides nothing from the
 * dictionary, search or phrase lists, where looking up a crude word is legitimate.
 *
 * Only a few rows carry a 'vulgar' tag, so tags alone miss most of them ("Watch your boto" is
 * tagged slang/portuguese). Hence two checks: the Pidgin terms, and wording in the meaning.
 * Being gay or māhū is not vulgar, so neither is filtered.
 * Ordinary Pidgin that merely looks rude in English stays in ("ass why", "Kill dat B-52").
 */

// Sexual, profane, drug and slur terms, spelled without kahakō/ʻokina
const TERMS = new RegExp('\\b(' + [
    'alas', 'boto', 'punani', 'oof', 'sukebe', 'puinsai', 'panty', 'make ass', 'buss nuts',
    '(?:one)?faka\\w*', 'kefe', "f 'n",
    'batu', 'ganja', 'pakalolo', 'choom', 'chronic',
    'katonk', 'kotonk', 'bobora', 'flip(?![ -]flop)', 'popolo', 'sped'
].join('|') + ')\\b|\\bf\\.o\\.b\\.', 'i');

const MEANINGS = /vulgar|crude|profan|swear word|offensive|derogatory|\bsex|intercourse|penis|vagina|genital|private parts|testicle|condom|marijuana|\bmeth\b|\bdrug|fuck|f\*|\bshit|\bass\b/i;

function fold(value) {
    return [].concat(value || []).join(' ; ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[‘’ʻ`]/g, "'");
}

/** @param {{pidgin, english, context, tags, examples}} entry phrase or dictionary row */
function isFamilyFriendly(entry) {
    return !TERMS.test(fold([entry.pidgin].concat(entry.examples || [])))
        && !MEANINGS.test([entry.english, entry.context, entry.tags].map(fold).join(' ; '));
}

module.exports = { isFamilyFriendly };
