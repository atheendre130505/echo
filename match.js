/* Echo — which YouTube upload IS the song?
   Pure functions (no network, no page), shared by the app and tests/match.test.mjs.

   `song` is Apple Music's entry: { title, artist, album, dur }.
   `v` is a YouTube upload:       { id, title, ch, dur, views } (dur 0 = unknown, views '' = none shown).

   Only two kinds of upload are accepted:
     audio — the official studio recording: exactly the song's title, and its exact length.
     video — the official music video: on the artist's or the label's own channel, naming
             the song plus its singer or film, the same version, and a sensible length.
   Lyric channels, re-uploads, covers, live takes, other versions, clips and
   making-of videos are never accepted, even when nothing else is found. */
'use strict';
const Match = (() => {
  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9ऀ-ॿ؀-ۿ぀-ヿ一-鿿]+/g, '');
  const words = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’`]/g, '').split(/[^a-z0-9ऀ-ॿ؀-ۿ぀-ヿ一-鿿]+/).filter(Boolean);
  // the song's own name: no "(From …)", no "feat. …"
  const core = s => String(s || '').replace(/\s*[\(\[].*?[\)\]]/g, '').replace(/\s+(ft|feat|featuring)\.?\s.*$/i, '').trim() || String(s || '');
  // like core, but keeps brackets that name a version: "Raabta (Siyaah Raatein)"
  const full = s => norm(String(s || '').replace(/\s*[\(\[]\s*(from|feat|ft|featuring|with)\b.*?[\)\]]/gi, '').replace(/\s+(ft|feat|featuring)\.?\s.*$/i, ''));

  // Words that make it a different recording. Both sides must agree on them.
  const VERSIONS = ['live', 'unplugged', 'remix', 'mix', 'mixtape', 'instrumental', 'duet', 'reprise', 'encore', 'female', 'male', 'acoustic', 'cover', 'karaoke', 'lofi', 'slowed', 'reverb', 'mashup', 'medley', 'extended', 'loop', 'demo', 'symphony', 'orchestral', 'nightcore', '8d', 'trending', 'multilingual', 'sad', 'clean', 'recreated', 'rendition', 'flip', 'edit', 'filmversion'];
  const versions = s => {
    s = s.replace(/lo-fi/gi, 'lofi').replace(/\bfilm version\b/gi, 'filmversion'); const w = new Set(words(s)); return VERSIONS.filter(x => w.has(x)).join(' '); };
  // Videos about a song, not the song.
  const JUNK = /\b(making|behind the scenes|bts|teaser|trailer|promo|interview|reacts?|reaction|review|explained|performs?|performance|performing|concert|tour|awards?|karaoke|jukebox|full album|full movie|playlist|top songs|greatest hits|dialogue|scene|status|ringtone|whatsapp|minutes?|hours?|episode|vlog|tutorial|lesson|choreography|dance (cover|video|practice)|shorts|sped up|bass boosted|lyrics? (meaning|translation))\b|#shorts/i;
  const INDIC = /[\u0900-\u0dff]/, INDIC_JUNK = /मेकिंग|टीज़र|टीजर|ट्रेलर|लाइव|रीमिक्स|अनप्लग्ड|इंटरव्यू|कवर|जूकबॉक्स|स्टेटस/;
  const LABEL = /^(t-?series|yrf|yash raj|saregama|sony ?music|zee music|tips|speed records|eros now|venus|shemaroo|times music|desi music factory|desi melodies|white hill|aditya music|lahari|think music|sun ?tv|sun music|muzik ?247|mango music|universal music|warner (music|records)|red chillies|rajshri|ultra (music|bollywood)|vyrl|play dmf|geet mp3|jass records|humble music|rehaan records|coke studio|junglee music|divo|jjust music|nh studioz|excel|dharma|maddock|atlantic records|republic records|interscope|columbia records|rhino)/i;

  const artists = song => String(song.artist || '').split(/,|&|\bx\b|\bfeat\.?|\bft\.?|\bwith\b/i).map(norm).filter(a => a.length > 1);
  const film = song => {
    const m = String(song.title || '').match(/[\(\[]\s*from\s+["“”']?(.+?)["“”']?\s*[\)\]]/i);
    const f = norm((m ? m[1] : String(song.album || '').replace(/\s*[\(\[].*?[\)\]]/g, '')).replace(/\s+-\s+(single|ep)$/i, ''));
    return f.length > 2 && f !== norm(core(song.title)) ? f : '';
  };
  function isArtistChannel(song, ch) {
    const c = norm(String(ch || '').replace(/\s+-\s+topic$/i, '').replace(/vevo$/i, '')); if (!c) return false;
    const c2 = c.replace(/(official|music|channel|band|tv)+$/g, '').replace(/^(official)/, '');
    return artists(song).some(a => a === c || a === c2 || 'the' + a === c2 || a === 'the' + c2);
  }
  // is the song's name in the title as whole words, in order?
  function namesSong(song, title) {
    const a = words(core(song.title)), b = words(title); if (!a.length) return false;
    for (let i = 0; i + a.length <= b.length; i++) if (a.every((w, k) => w === b[i + k])) return true;
    const n = norm(core(song.title)); return n.length >= 7 && norm(title).includes(n);
  }
  // a music video may run a little short or add an intro/outro; a clip or a compilation doesn't fit
  const videoLength = (song, d) => !d || !song.dur || (d - song.dur >= -20 && d - song.dur <= 100);

  /* → null (not the song) or { kind: 'audio' | 'video', score, sure } */
  function classify(song, v) {
    const title = String(v.title || ''), ch = String(v.ch || '');
    if (!namesSong(song, title)) {
      // Labels also title uploads in Hindi, Tamil, Telugu…, which Apple's English name can't match.
      // Then the label's own channel and the song's exact length have to agree instead.
      const local = INDIC.test(title) && !/[a-z]{3,}.*[a-z]{3,}.*[a-z]{3,}/i.test(title), gap = v.dur && song.dur ? Math.abs(v.dur - song.dur) : 99;
      return local && gap <= 2 && !versions(song.title) && !INDIC_JUNK.test(title) && (LABEL.test(ch) || isArtistChannel(song, ch)) ? { kind: 'video', score: 50 - gap, sure: true } : null;
    }
    if (JUNK.test(title) && !JUNK.test(song.title)) return null;
    if (versions(title) !== versions(song.title)) return null;
    const d = v.dur && song.dur ? v.dur - song.dur : null;
    if (versions(song.title) && (d === null || Math.abs(d) > 15)) return null; // which live/remix version? only the length tells
    const topic = /\s-\stopic$/i.test(ch), mine = isArtistChannel(song, ch), label = LABEL.test(ch);
    // studio audio: uploaded by YouTube for the label. Title is exactly the song, no view count is shown.
    if (full(title) === full(song.title) && (topic || (mine && !v.views))) {
      if (d === null) return { kind: 'audio', score: 55, sure: false };
      if (Math.abs(d) <= 4) return { kind: 'audio', score: 100 - Math.abs(d), sure: true };
      return null;
    }
    if (full(title) === full(song.title) && !v.views && d !== null && Math.abs(d) <= 2 && ch) return { kind: 'audio', score: 85, sure: true };
    if (!mine && !label) return null;
    const nt = norm(title), f = film(song), hasFilm = !!f && nt.includes(f), hasArtist = artists(song).some(a => a.length > 2 && nt.includes(a));
    if (label && !mine && !hasFilm && !(hasArtist && (d === null ? !f : Math.abs(d) <= 25))) return null; // same name, other film
    if (!videoLength(song, v.dur)) return null;
    let score = 60 - (d === null ? 25 : Math.abs(d) / 4) + (hasFilm ? 8 : 0) + (hasArtist || mine ? 4 : 0);
    if (/\baudio\b/i.test(title)) score += 10;
    return { kind: 'video', score, sure: d !== null };
  }
  /* Acceptable uploads only, best first. */
  const rank = (song, list, skip = new Set()) => list.filter(v => !skip.has(v.id)).map(v => ({ v, m: classify(song, v) })).filter(x => x.m).sort((a, b) => b.m.score - a.m.score);

  return { norm, words, core, full, versions, film, artists, classify, rank, videoLength, namesSong };
})();
if (typeof module !== 'undefined') module.exports = Match;
