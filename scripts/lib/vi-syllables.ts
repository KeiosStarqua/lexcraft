/**
 * Generates the set of toneless Vietnamese syllables from the orthography
 * (onset x rime), so the vi word list needs no third-party data.
 *
 * Vietnamese is written one syllable per space-separated word and Lexcraft
 * tiles are toneless letters, so a playable vi word is a toneless syllable.
 * The rules are a documented approximation: they encode which onsets can meet
 * which rimes (c/k, g/gh, ng/ngh, gi, qu, y/i) but not every historical gap,
 * so a few combinations that no word uses are accepted. They do not reject
 * real syllables.
 */

/** Rimes by final consonant, toneless (modifiers ă â ê ô ơ ư kept). */
const RIMES = [
  // open
  'a e ê i o ô ơ u ư y ia ua ưa ai ay ây ao au âu eo êu iu oi ôi ơi ui ưi ưu',
  'oa oe uê uy uơ oai oay oeo uây uôi ươi ươu iêu',
  // -m
  'am ăm âm em êm im om ôm ơm um iêm uôm ươm oam',
  // -n
  'an ăn ân en ên in on ôn ơn un ưn iên uôn ươn oan oăn uân uyên oen',
  // -ng
  'ang ăng âng eng ong ông ung ưng iêng uông ương oang oăng uâng oong',
  // -nh
  'anh ênh inh uynh oanh uênh',
  // -c
  'ac ăc âc ec oc ôc uc ưc iêc uôc ươc oac oăc',
  // -ch
  'ach êch ich uych oach uêch',
  // -p
  'ap ăp âp ep êp ip op ôp ơp up iêp ươp',
  // -t
  'at ăt ât et êt it ot ôt ơt ut ưt iêt uôt ươt oat oăt uât uyêt uyt oet uêt',
]
  .join(' ')
  .split(' ')

const FRONT_START = /^(e|ê|i|y)/
const GLIDE_START = /^(oa|oe|oă|uê|uy|uâ|uơ)/

/** Onsets that accept any rime. */
const FREE_ONSETS = 'b ch d đ h kh l m n nh ph r s t th tr v x'.split(' ')
const Y_ONSETS = new Set(['', 'h', 'k', 'l', 'm', 's', 't', 'th', 'qu'])
/** Loanword onset p: only these rimes. */
const P_RIMES = 'a ê i ô o u in inh'.split(' ')
/** Rimes that spell `qu` + rime (the u belongs to the onset). */
const QU_EXTRA = 'y yên yêt ynh ych yt'.split(' ')
const QU_RIME_START = /^(a|ă|â|e|ê|ơ|ô)/
const QU_I_RIMES = new Set(['i', 'in', 'inh', 'it', 'ich'])
const GLIDE_ONLY_ONSETS = new Set(['kh'])
const GLIDE_ONLY_RIMES = new Set(['uya', 'uyu'])

function addRime(out: Set<string>, onset: string, rime: string): void {
  const syllable = onset + rime
  if (syllable.length >= 2) out.add(syllable)
}

export function generateViSyllables(): string[] {
  const out = new Set<string>()
  const rimes = RIMES.filter((rime) => rime !== '')

  for (const onset of FREE_ONSETS) {
    for (const rime of rimes) {
      if (rime === 'y' && !Y_ONSETS.has(onset)) continue
      addRime(out, onset, rime)
    }
  }
  // khuya, khuỷu
  for (const onset of GLIDE_ONLY_ONSETS) for (const rime of GLIDE_ONLY_RIMES) addRime(out, onset, rime)

  // k / gh / ngh before front vowels; c / g / ng before the rest.
  for (const onset of ['k', 'gh', 'ngh']) {
    for (const rime of rimes) {
      if (FRONT_START.test(rime) && (rime !== 'y' || Y_ONSETS.has(onset))) addRime(out, onset, rime)
    }
  }
  for (const onset of ['c', 'g', 'ng']) {
    for (const rime of rimes) {
      if (FRONT_START.test(rime)) continue
      if (onset !== 'ng' && GLIDE_START.test(rime)) continue
      addRime(out, onset, rime)
    }
  }
  // Bare `ia`, `iê...` after k/gh/ngh are covered above; `ng` takes uy: nguy.

  // gi: the i of gi absorbs a leading i of the rime (gia, giêng, gin).
  for (const rime of rimes) {
    if (rime === 'y') continue
    addRime(out, 'gi', rime.startsWith('i') ? rime.slice(1) : rime)
  }

  // qu + rime (the u is part of the onset).
  for (const rime of rimes) {
    const ok =
      QU_I_RIMES.has(rime) || (QU_RIME_START.test(rime) && !rime.startsWith('ia')) || rime === 'y'
    if (ok && !GLIDE_START.test(rime)) addRime(out, 'qu', rime)
  }
  for (const rime of QU_EXTRA) addRime(out, 'qu', rime)

  // p: loanwords only.
  for (const rime of P_RIMES) addRime(out, 'p', rime)

  // No onset: iê is written yê.
  for (const rime of rimes) {
    if (rime.startsWith('iê')) addRime(out, '', `y${rime.slice(1)}`)
    else addRime(out, '', rime)
  }

  return [...out].sort((a, b) => a.localeCompare(b, 'vi'))
}
