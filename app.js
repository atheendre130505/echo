/* Echo — a phone-first music + video player on top of YouTube.
   Static site: runs on GitHub Pages, everything is stored on the device. */
'use strict';

/* ───────────────────────── utilities ───────────────────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY = 864e5;
const store = {
  get(k, d) { try { const v = localStorage.getItem('echo:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('echo:' + k, JSON.stringify(v)); } catch (e) { pruneCache(); try { localStorage.setItem('echo:' + k, JSON.stringify(v)); } catch {} } },
  del(k) { try { localStorage.removeItem('echo:' + k); } catch {} },
  keys() { try { return Object.keys(localStorage).filter(k => k.startsWith('echo:')).map(k => k.slice(5)); } catch { return []; } }
};
function pruneCache(maxAge = 3 * DAY) {
  for (const k of store.keys()) {
    if (/^(mix|gen|gly|chart|rr|ver|map|s):|^(home|lastSearch)$/.test(k)) { store.del(k); continue; } // left over from older versions
    if (!/^(yt|lrc):/.test(k)) continue;
    const age = /^lrc:/.test(k) ? 30 * DAY : maxAge;
    const v = store.get(k); if (!v || !v.at || Date.now() - v.at > age) store.del(k);
  }
}
const ta = document.createElement('textarea');
const decode = s => { ta.innerHTML = s; return ta.value; };
const norm = Match.norm; // same normalisation as the matcher
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function waitFor(fn, ms = 10000) { return new Promise((res, rej) => { const t0 = Date.now(); (function chk() { if (fn()) return res(); if (Date.now() - t0 > ms) return rej(new Error('timeout')); setTimeout(chk, 100); })(); }); }
const dayKey = () => new Date().toISOString().slice(0, 10);
async function pool(items, n, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch { out[k] = null; } } })); return out; }

/* ───────────────────────── icons ───────────────────────── */
const P = {
  home: ['f', 'M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z'],
  search: ['f', 'M10 3a7 7 0 015.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1110 3zm0 2a5 5 0 100 10 5 5 0 000-10z'],
  lib: ['f', 'M4 3h2v18H4zM9 3h2v18H9zM14.3 3.7l1.9-.6 5.1 17.3-1.9.6z'],
  play: ['f', 'M8 5.1v13.8L19 12z'],
  pause: ['f', 'M6.5 5h3.5v14H6.5zM14 5h3.5v14H14z'],
  next: ['f', 'M5.5 6l9 6-9 6zM16 6h2.5v12H16z'],
  prev: ['f', 'M18.5 6l-9 6 9 6zM5.5 6H8v12H5.5z'],
  shuffle: ['s', 'M16 4h4v4M4 20L20 4M20 16v4h-4M14.5 14.5L20 20M4 4l5 5'],
  repeat: ['s', 'M17 2l3 3-3 3M3 11V9a4 4 0 014-4h13M7 22l-3-3 3-3M21 13v2a4 4 0 01-4 4H4'],
  heart: ['s', 'M12 20.5l-1.4-1.3C5.4 14.5 2 11.4 2 7.6 2 4.5 4.4 2 7.5 2c1.7 0 3.4.8 4.5 2.1C13.1 2.8 14.8 2 16.5 2 19.6 2 22 4.5 22 7.6c0 3.8-3.4 6.9-8.6 11.6z'],
  heartF: ['f', 'M12 20.5l-1.4-1.3C5.4 14.5 2 11.4 2 7.6 2 4.5 4.4 2 7.5 2c1.7 0 3.4.8 4.5 2.1C13.1 2.8 14.8 2 16.5 2 19.6 2 22 4.5 22 7.6c0 3.8-3.4 6.9-8.6 11.6z'],
  more: ['f', 'M5 10a2 2 0 110 4 2 2 0 010-4zm7 0a2 2 0 110 4 2 2 0 010-4zm7 0a2 2 0 110 4 2 2 0 010-4z'],
  down: ['s', 'M6 9l6 6 6-6'],
  back: ['s', 'M15 5l-7 7 7 7'],
  dl: ['s', 'M12 3v12M7 10l5 5 5-5M5 21h14'],
  dlDone: ['f', 'M12 2a10 10 0 110 20 10 10 0 010-20zm-1 5v6.6l-2.3-2.3-1.4 1.4 4.7 4.7 4.7-4.7-1.4-1.4-2.3 2.3V7z'],
  queue: ['s', 'M3 6h13M3 12h13M3 18h8M16 15v6l5-3z'],
  share: ['s', 'M4 12v8h16v-8M12 3v13M7 8l5-5 5 5'],
  gear: ['s', 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z'],
  plus: ['s', 'M12 5v14M5 12h14'],
  radio: ['s', 'M12 14a2 2 0 100-4 2 2 0 000 4zM16.2 7.8a6 6 0 010 8.4M7.8 16.2a6 6 0 010-8.4M19 5a10 10 0 010 14M5 19A10 10 0 015 5'],
  next2: ['s', 'M3 6h13M3 12h9M3 18h9M17 11v8M13 15h8'],
  yt: ['s', 'M22 12s0-3.5-.4-5.1a2.6 2.6 0 00-1.9-1.9C18 4.6 12 4.6 12 4.6s-6 0-7.7.4a2.6 2.6 0 00-1.9 1.9C2 8.5 2 12 2 12s0 3.5.4 5.1a2.6 2.6 0 001.9 1.9c1.7.4 7.7.4 7.7.4s6 0 7.7-.4a2.6 2.6 0 001.9-1.9c.4-1.6.4-5.1.4-5.1zM10 15V9l5 3z'],
  trash: ['s', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'],
  music: ['s', 'M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z'],
  clock: ['s', 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2'],
  film: ['s', 'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4'],
  upload: ['s', 'M12 21V9M7 14l5-5 5 5M5 3h14'],
  refresh: ['s', 'M21 12a9 9 0 01-15.5 6.3L3 16M3 12a9 9 0 0115.5-6.3L21 8M21 3v5h-5M3 21v-5h5'],
  x: ['s', 'M6 6l12 12M18 6L6 18'],
};
const ic = n => { const [k, d] = P[n]; return `<svg class="${k}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; };

/* ───────────────────────── state ───────────────────────── */
const S = Object.assign({ ghToken: '', wifiOnly: true, preferLocal: true, autoDl: true, mode: 'audio' }, store.get('settings', {}));
for (const k of ['cobaltUrl', 'cobaltKey', 'dlVia', 'geniusToken', 'ytKey', 'autoplay']) delete S[k];
// Settings (incl. keys) are written to localStorage AND IndexedDB, and the browser is asked to keep storage persistent.
const saveS = () => { store.set('settings', S); try { idb.kvSet('settings', JSON.parse(JSON.stringify(S))).catch(() => {}); navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {} };
const META = store.get('meta', {});
let metaT; const saveMeta = () => { clearTimeout(metaT); metaT = setTimeout(() => store.set('meta', Object.fromEntries(Object.entries(META).filter(([, t]) => t && !t.pending))), 400); }; // search results aren't kept
const LIKES = store.get('likes', []);           // ordered ids, newest last
const likeSet = new Set(LIKES);
const EV = store.get('ev', []);                 // listening events
const PL = store.get('pl', {});                 // playlists
const DLX = store.get('dlx', {});               // downloads index {id:{audio:size,video:size}}

/* ───────────────────────── track metadata ───────────────────────── */
const thumb = (id, q = 'mqdefault') => META[id]?.art || (String(id).startsWith('local:') ? 'icon.svg' : `https://i.ytimg.com/vi/${id}/${q}.jpg`);
function cleanChannel(c) { return String(c || '').replace(/\s*-\s*Topic$/i, '').replace(/\s*VEVO$/i, '').replace(/\s+(Official|Music|Official Channel)$/i, '').trim(); }
function parseTitle(raw, ch) {
  let artist = cleanChannel(ch);
  let s = decode(String(raw || ''));
  s = s.replace(/\s*[\(\[【][^\)\]】]*(official|video|audio|lyric|visuali[sz]er|4k|\bhd\b|\bhq\b|remaster|\bmv\b|m\/v|full song|explicit|clip)[^\)\]】]*[\)\]】]/gi, '');
  s = s.replace(/\s*\|.*$/, '').replace(/\s*#\S+/g, '').trim();
  let title = s;
  const parts = s.split(/\s+[-–—~]\s+/);
  if (parts.length >= 2) {
    const a = parts[0].trim(), b = parts.slice(1).join(' - ').trim();
    const na = norm(a), nb = norm(b), nc = norm(artist);
    if (nb && nc && (nb === nc || nc.includes(nb) || nb.includes(nc)) && !(na && nc.includes(na))) { title = a; artist = b; }
    else { artist = a; title = b; }
  }
  title = title.replace(/\s*(official\s*)?(music\s*)?video\s*$/i, '').replace(/\s*(lyrics?|audio)\s*$/i, '').trim();
  return { title: title || decode(raw), artist: artist || 'Unknown artist' };
}
function trackFrom(id, rawTitle, channel) {
  const p = parseTitle(rawTitle, channel);
  const t = META[id] && META[id].fixed ? { raw: decode(rawTitle), ch: channel } : { id, title: p.title, artist: p.artist, raw: decode(rawTitle), ch: channel };
  META[id] = Object.assign(META[id] || {}, t); saveMeta(); return META[id];
}
const metaInflight = {};
async function meta(id) {
  if (META[id]) return META[id];
  if (metaInflight[id]) return metaInflight[id];
  return metaInflight[id] = (async () => {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    if (!r.ok) throw new Error('meta ' + r.status);
    const j = await r.json();
    return trackFrom(id, j.title, j.author_name);
  })().finally(() => delete metaInflight[id]);
}
const metas = ids => pool(ids, 6, meta).then(a => a.filter(Boolean));
const primaryArtist = a => String(a || '').split(/\s*(?:,|&|\bx\b|\bfeat\.?|\bft\.?|\bwith\b|\band\b)\s*/i)[0].trim();
const akey = a => norm(primaryArtist(a)) || norm(a);


/* ───────────────────────── listening history ─────────────────────────
   Only used for "Recently played" and to decide which songs the laptop
   should download. Nothing is ever recommended or queued from it. */
function logEv(k, t) {
  if (!t || String(t.id).startsWith('local:')) return;
  EV.push({ i: t.id, a: akey(t.artist), k, t: Date.now() });
  if (EV.length > 5000) EV.splice(0, EV.length - 5000);
  store.set('ev', EV); scheduleSync(20000);
}

/* ───────────────────────── YouTube players ───────────────────────── */
let yt = null, ytReady = false;
window.onYouTubeIframeAPIReady = () => {
  const pv = { playsinline: 1, controls: 0, rel: 0, iv_load_policy: 3, fs: 0, disablekb: 1, modestbranding: 1, origin: location.origin };
  yt = new YT.Player('yt', { width: '100%', height: '100%', playerVars: pv, events: { onReady: () => { ytReady = true; }, onStateChange: onYTState, onError: onYTError } });
};
/* Keyless YouTube search: the Jina reader renders youtube.com/results and returns it as text. */
const parseDur = s => s ? String(s).split(':').reduce((a, b) => a * 60 + +b, 0) : 0;
async function jinaSearch(q) {
  const r = await fetch('https://r.jina.ai/https://www.youtube.com/results?search_query=' + encodeURIComponent(q), { headers: { 'X-Timeout': '12', 'X-Wait-For-Selector': 'ytd-video-renderer' } });
  if (!r.ok) throw new Error(r.status === 429 ? 'Too many searches, wait a minute' : 'search service ' + r.status);
  const md = await r.text(), out = [], seen = new Set();
  const re = /^### \[(.+?)\]\(https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})[^)]*\)/gm; let m;
  while ((m = re.exec(md))) {
    const id = m[2], title = m[1].replace(/\\([\[\]()_*#])/g, '$1');
    if (seen.has(id) || /^Mix\s*[-–]/.test(title)) continue; seen.add(id);
    const after = md.slice(re.lastIndex, re.lastIndex + 600), before = md.slice(Math.max(0, m.index - 800), m.index);
    const ch = after.match(/\[([^\]]+)\]\(https:\/\/www\.youtube\.com\/(?:channel\/|@)/);
    const vw = after.match(/\n\s*([\d.]+[KMB]?) (?:views )?\d+\s?\w+ ago/);
    const seg = before.slice(before.lastIndexOf('[![Image')), d = seg.match(/\)\s+(\d{1,2}(?::\d{2}){1,2})\s/);
    out.push({ id, title, ch: ch ? ch[1].trim() : '', dur: d ? parseDur(d[1]) : 0, views: vw ? vw[1] : '' });
  }
  if (!out.length) throw new Error('no results');
  return out;
}

/* Search runs on Apple Music's catalog, so every result is a real released song
   with its exact title, artists, film/album and length. The matching YouTube
   upload is found when you play it. */
const CC = () => (S.country || ((navigator.language || 'en-US').split('-')[1] || 'us')).toLowerCase().slice(0, 2);
const amArt = u => String(u || '').replace(/\/\d+x\d+(bb)?\.(jpg|png)$/, '/600x600bb.jpg');
function amTrack(o) {
  const t = { id: 'am:' + o.id, title: o.title, artist: o.artist, art: amArt(o.art), dur: o.dur || 0, album: o.album || '', rel: o.rel || '', pending: true };
  META[t.id] = Object.assign(META[t.id] || {}, t); return META[t.id];
}
const amFromApi = x => amTrack({ id: x.trackId, title: x.trackName, artist: x.artistName, art: x.artworkUrl100, dur: (x.trackTimeMillis || 0) / 1000, album: x.collectionName, rel: x.releaseDate });
async function itunesSearch(q) {
  const r = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=25&country=${CC()}&term=${encodeURIComponent(q)}`);
  const j = await r.json(); const seen = new Set(), asked = Match.versions(q);
  const special = t => Match.versions(t.title) && Match.versions(t.title) !== asked ? 1 : 0; // originals before live/remix/cover versions
  return (j.results || []).filter(x => x.trackId && x.kind === 'song').map(amFromApi)
    .filter(t => { const k = Match.full(t.title) + '|' + akey(t.artist); return !seen.has(k) && seen.add(k); }) // the same song on several albums: once
    .sort((a, b) => special(a) - special(b));
}
/* ───────── The right upload for a song ─────────
   match.js decides what counts: the official studio audio or the official music
   video, nothing else. Candidates come from data/songs.tsv (instant, then checked
   against YouTube's own title and channel) and from a YouTube search. If no
   official upload is found, Echo says so instead of playing something else. */
let DSP = null;
function loadDS() {  // song name → [[id, artist, seconds]]
  return DSP || (DSP = fetch('data/meta.json', { cache: 'no-cache' }).then(r => r.json()).catch(() => ({}))
    .then(m => fetch('data/songs.tsv?u=' + (m.updated || ''))).then(r => r.ok ? r.text() : '')
    .then(text => {
      const by = new Map();
      for (const line of text.split('\n')) { const p = line.split('\t'); if (p.length < 3 || p[0] === 'id') continue; const k = norm(Match.core(p[1])); if (!by.has(k)) by.set(k, []); by.get(k).push([p[0], p[2], +p[6] || 0]); }
      return by;
    }).catch(() => new Map()));
}
const BAD = new Set(store.get('bad', []));   // uploads that turned out wrong, or can't be played outside YouTube
const markBad = id => { BAD.add(id); store.set('bad', [...BAD].slice(-500)); };
async function fromCatalog(song) {
  const rows = (await loadDS()).get(norm(Match.core(song.title))) || [], as = Match.artists(song);
  const c = rows.filter(([id, a, d]) => !BAD.has(id) && as.some(x => norm(a).includes(x)) && Match.videoLength(song, d)).slice(0, 5);
  const seen = await pool(c, 5, async ([id, , d]) => {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    if (!r.ok) return null;                  // deleted, private or not playable here
    const j = await r.json(); return { id, title: j.title, ch: j.author_name, dur: d, views: '?' };
  });
  return Match.rank(song, seen.filter(Boolean), BAD);
}
async function fromYouTube(song) {
  const name = Match.core(song.title), by = primaryArtist(song.artist), ver = Match.versions(song.title);
  const film = (String(song.title).match(/[\(\[]\s*from\s+["“”']?(.+?)["“”']?\s*[\)\]]/i) || [])[1] || (Match.film(song) ? Match.core(song.album).replace(/\s+-\s+(single|ep)$/i, '') : '');
  let best = [], err = null;
  for (const q of [[name, ver, by], [name, ver, film || by, 'official']]) {
    try { best = Match.rank(song, await jinaSearch(q.filter(Boolean).join(' ')), BAD); err = null; } catch (e) { if (e.message !== 'no results') err = e; }
    if (best.length) return best;
  }
  if (err) throw err;
  return best;
}
// The song's details live on the upload's id, so likes, playlists and downloads keep working.
function adopt(song, hits) {
  const id = hits[0].v.id;
  META[id] = Object.assign(META[id] || {}, { id, title: song.title, artist: song.artist, art: song.art, album: song.album, dur: song.dur || 0, kind: hits[0].m.kind, alts: hits.slice(1, 4).map(h => h.v.id), fixed: true });
  saveMeta(); return META[id];
}
const resolving = {};
function resolveYT(t) {
  if (!t || !t.pending) return Promise.resolve(t);
  const m = store.get('mv:' + t.id);
  if (m && META[m] && !BAD.has(m)) return Promise.resolve(META[m]);
  return resolving[t.id] || (resolving[t.id] = (async () => {
    let hits = await fromCatalog(t).catch(() => []);
    if (!hits.length || !hits[0].m.sure) { const more = await fromYouTube(t).catch(e => { if (!hits.length) throw e; return []; }); if (more.length) hits = [...more, ...hits.filter(h => !more.some(x => x.v.id === h.v.id))].sort((a, b) => b.m.score - a.m.score); }
    if (!hits.length) throw new Error('no official upload');
    const r = adopt(t, hits); store.set('mv:' + t.id, r.id); return r;
  })().finally(() => delete resolving[t.id]));
}
// This upload is wrong (bad length, blocked, or you said so): find the song's next official upload.
async function findAnother(t) {
  markBad(t.id);
  let song = { title: t.title, artist: t.artist, album: t.album || '', dur: t.dur || 0, art: t.art };
  const next = (t.alts || []).filter(id => !BAD.has(id));
  let r;
  if (next.length) r = adopt(song, next.map(id => ({ v: { id }, m: { kind: 'video' } })));
  else {
    if (!song.dur || !song.album) { // saved by an older version without Apple's details: look the song up first
      const want = Match.full(song.title), as = Match.artists(song);
      const hit = (await itunesSearch(Match.core(song.title) + ' ' + primaryArtist(song.artist))).find(x => Match.full(x.title) === want || (norm(Match.core(x.title)) === norm(Match.core(song.title)) && Match.artists(x).some(a => as.includes(a))));
      if (!hit) throw new Error('not in Apple Music');
      song = hit;
    }
    const hits = await fromYouTube(song); if (!hits.length) throw new Error('no official upload');
    r = adopt(song, hits);
  }
  swapId(t.id, r.id); return r;
}
function swapId(from, to) { // keep likes and playlists pointing at the right upload
  if (from === to) return;
  const i = LIKES.indexOf(from);
  if (i >= 0) { likeSet.delete(from); if (likeSet.has(to)) LIKES.splice(i, 1); else { LIKES[i] = to; likeSet.add(to); } store.set('likes', LIKES); noteLike(from, false); noteLike(to, true); }
  let ch = false;
  for (const p of Object.values(PL)) { const k = (p.ids || []).indexOf(from); if (k >= 0) { if (p.ids.includes(to)) p.ids.splice(k, 1); else p.ids[k] = to; p.at = Date.now(); ch = true; } }
  if (ch) { store.set('pl', PL); scheduleSync(); }
  store.set('recent', [...new Set(store.get('recent', []).map(x => x === from ? to : x))]);
}
const wrongLength = (t, d) => !!d && (t.dur ? !Match.videoLength(t, d) : d < 60 || d > 900);

/* ───────────────────────── playback ───────────────────────── */
const lv = $('#lv');
const PS = { q: [], i: -1, ctx: '', ctxKey: '', src: null, playing: false, shuffle: false, repeat: 0, logged: false, startT: 0, orig: null, url: null };
const cur = () => PS.q[PS.i] || null;
function curTime() { if (PS.src === 'local') return lv.currentTime || 0; try { return yt && yt.getCurrentTime ? yt.getCurrentTime() || 0 : 0; } catch { return 0; } }
function curDur() { if (PS.src === 'local') return isFinite(lv.duration) ? lv.duration : 0; try { return yt && yt.getDuration ? yt.getDuration() || 0 : 0; } catch { return 0; } }
function playQueue(tracks, i = 0, ctx = '', ctxKey = '') {
  noteSkip();
  PS.q = tracks.filter(Boolean).slice(); PS.i = Math.max(0, Math.min(i, PS.q.length - 1)); PS.ctx = ctx; PS.ctxKey = ctxKey; PS.orig = null;
  if (PS.shuffle) { const c = PS.q.splice(PS.i, 1)[0]; shuffleArr(PS.q); PS.q.unshift(c); PS.i = 0; }
  loadCur(true);
}
function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function dropCur(msg) { // this song can't be played: say so, carry on with your queue if there is one
  toast(msg, 4500); PS.q.splice(PS.i, 1);
  if (PS.i < PS.q.length) { loadCur(); return; }
  PS.i = PS.q.length - 1; pause(); renderPlayer(); renderPP();
}
async function replaceCur(t) {
  if (!navigator.onLine) { toast('You are offline'); return; }
  pause(); $('#miniArtist').textContent = 'Finding the official upload…';
  try { const r = await findAnother(t); if (cur() !== t) return; PS.q[PS.i] = r; loadCur(); }
  catch { if (cur() === t) dropCur(`No other official upload of “${t.title}” found`); }
}
async function loadCur(autoplay = true) {
  let t = cur(); if (!t) return;
  if (t.pending) {
    pause(); renderPlayer(); $('#miniArtist').textContent = 'Finding the official upload…';
    try { const r = await resolveYT(t); if (cur() !== t) return; PS.q[PS.i] = r; t = r; }
    catch (e) {
      if (cur() !== t) return;
      dropCur(/no official/.test(e.message) ? `No official upload of “${t.title}” found on YouTube` : `Couldn't reach YouTube search for “${t.title}”. Try again in a moment`); return;
    }
  }
  PS.logged = false; PS.startT = Date.now(); PS.dlAsked = false; PS.lenChecked = false;
  $('#tapHint').hidden = true;
  const localKey = await pickLocal(t);
  if (PS.url) { URL.revokeObjectURL(PS.url); PS.url = null; }
  if (localKey) {
    try { yt && yt.pauseVideo && yt.pauseVideo(); } catch {}
    const rec = await idb.get(localKey);
    if (rec) { PS.src = 'local'; PS.url = URL.createObjectURL(rec.blob); lv.src = PS.url; if (autoplay) lv.play().catch(() => toast('Tap play to start')); }
  } else if (String(t.id).startsWith('local:')) { toast('That local file is no longer on this device'); return; }
  else {
    lv.pause(); lv.removeAttribute('src'); lv.load();
    PS.src = 'yt';
    try { await waitFor(() => ytReady, 15000); } catch { toast('YouTube player failed to load — check your connection'); return; }
    if (autoplay) yt.loadVideoById(t.id); else yt.cueVideoById(t.id);
    if (autoplay) setTimeout(() => { if (cur() === t && PS.src === 'yt') { let st; try { st = yt.getPlayerState(); } catch {} if (st !== 1 && st !== 3) { $('#tapHint').hidden = false; if (!$('#np').classList.contains('open')) openNP(); setMode('video', true); } } }, 3500);
  }
  renderPlayer(); loadLyrics(t); setMediaSession(t); paintColor(t);
  const nx = PS.q[PS.i + 1]; if (nx) resolveYT(nx).catch(() => {});
}
async function pickLocal(t) {
  const d = DLX[t.id]; if (!d) return null;
  if (!S.preferLocal && navigator.onLine && !String(t.id).startsWith('local:')) return null;
  const want = d.audio ? 'audio' : 'video';
  return d[want] ? t.id + ':' + want : null;
}
function onStarted() {
  const t = cur(); if (!t || PS.logged) return; PS.logged = true; logEv('play', t); bumpRecent(t.id);
}
// left within the first 30 seconds: not a song to keep, so it isn't downloaded
function noteSkip() { const t = cur(); if (t && !t.pending && PS.logged && curTime() < 30 && curDur() > 45) logEv('skip', t); }
function onEnded() { logEv('done', cur()); PS.logged = false; if (PS.repeat === 2) { seekTo(0); play(); return; } next(false); }
// Plays what you queued (playlist, liked songs, "Add to queue") and then stops.
function next(user = true) {
  if (user) noteSkip();
  if (PS.i < PS.q.length - 1) { PS.i++; loadCur(); }
  else if (PS.repeat === 1 && PS.q.length) { PS.i = 0; loadCur(); }
  else if (user) toast('That was the last song in your queue', 1600);
}
function prev() { if (curTime() > 3 || PS.i === 0) seekTo(0); else { PS.i--; loadCur(); } }
function play() { if (PS.src === 'local') lv.play().catch(() => {}); else try { yt.playVideo(); } catch {} }
function pause() { if (PS.src === 'local') lv.pause(); else try { yt.pauseVideo(); } catch {} }
function toggle() { if (!cur()) return; PS.playing ? pause() : play(); }
function seekTo(s) { if (PS.src === 'local') lv.currentTime = s; else try { yt.seekTo(s, true); } catch {} }
function onYTState(e) {
  if (PS.src !== 'yt') return;
  if (e.data === 1) {
    PS.playing = true; $('#tapHint').hidden = true;
    const t = cur(), d = curDur();
    if (!PS.lenChecked && d) { PS.lenChecked = true; if (wrongLength(t, d)) { replaceCur(t); return; } }
    onStarted();
  }
  else if (e.data === 2 || e.data === -1 || e.data === 5) PS.playing = false;
  else if (e.data === 0) { PS.playing = false; onEnded(); }
  renderPP();
}
function onYTError(e) {
  if (PS.src !== 'yt') return;
  const t = cur(); if (t) replaceCur(t); // removed, or not playable outside YouTube
}
lv.addEventListener('playing', () => { PS.playing = true; onStarted(); renderPP(); });
lv.addEventListener('pause', () => { PS.playing = false; renderPP(); });
lv.addEventListener('ended', () => { PS.playing = false; onEnded(); });
function bumpRecent(id) { const r = store.get('recent', []).filter(x => x !== id); r.unshift(id); store.set('recent', r.slice(0, 60)); }

/* media session (lock screen / headphone controls) */
function setMediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: PS.ctx || 'Echo', artwork: [{ src: thumb(t.id, 'hqdefault'), sizes: '480x360', type: 'image/jpeg' }] });
    const h = { play, pause, nexttrack: () => next(true), previoustrack: prev, seekto: d => seekTo(d.seekTime), seekbackward: () => seekTo(curTime() - 10), seekforward: () => seekTo(curTime() + 10) };
    for (const [k, f] of Object.entries(h)) navigator.mediaSession.setActionHandler(k, f);
  } catch {}
}
setInterval(() => {
  const d = curDur(), c = curTime();
  if (cur()) {
    const pct = d ? c / d * 100 : 0;
    $('#miniBar').style.width = pct + '%';
    if (!seeking) { $('#seek').value = d ? Math.round(c / d * 1000) : 0; $('#seek').style.setProperty('--p', pct + '%'); $('#tCur').textContent = fmt(c); }
    $('#tDur').textContent = fmt(d);
    syncLyrics(c);
    if (S.autoDl && PS.playing && !PS.dlAsked && c > 30 && PS.src === 'yt') { PS.dlAsked = true; queueDl(cur()); }
    if ('mediaSession' in navigator && d && PS.playing) try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(c, d), playbackRate: 1 }); } catch {}
    if (PS.src === 'yt' && ytReady) { try { const st = yt.getPlayerState(); const pl = st === 1 || st === 3; if (pl !== PS.playing) { PS.playing = pl; renderPP(); } } catch {} }
  }
}, 400);

/* ───────────────────────── player UI ───────────────────────── */
let seeking = false;
function renderPP() {
  const h = ic(PS.playing ? 'pause' : 'play');
  $('#pp').innerHTML = h; $('#miniPP').innerHTML = h;
  if ('mediaSession' in navigator) try { navigator.mediaSession.playbackState = PS.playing ? 'playing' : 'paused'; } catch {}
  $$('.row').forEach(r => r.classList.toggle('cur', !!cur() && r.dataset.id === cur().id));
}
function renderLike() {
  const t = cur(), on = t && likeSet.has(t.id);
  for (const b of [$('#npLike'), $('#miniLike')]) { b.innerHTML = ic(on ? 'heartF' : 'heart'); b.classList.toggle('on', !!on); }
}
function renderPlayer() {
  const t = cur(); $('#mini').hidden = !t; if (!t) return;
  $('#miniArt').src = thumb(t.id); $('#miniTitle').textContent = t.title; $('#miniArtist').textContent = t.artist;
  $('#npArt').src = thumb(t.id, 'hqdefault'); $('#npTitle').textContent = t.title; $('#npArtist').textContent = t.artist;
  $('#npCtx').textContent = PS.ctx || 'Echo';
  $('#np').classList.toggle('local', PS.src === 'local');
  $('#shuf').classList.toggle('on', PS.shuffle);
  $('#rep').classList.toggle('on', PS.repeat > 0); $('#rep').classList.toggle('one', PS.repeat === 2);
  const d = DLX[t.id]; $('#npDl').innerHTML = ic(d ? 'dlDone' : 'dl'); $('#npDl').classList.toggle('on', !!d);
  renderLike(); renderPP(); setMode(S.mode);
}
function setMode(m, temp) {
  if (!temp) m = 'audio';   // audio-only app; video is shown only briefly when a phone needs one tap on the player to start
  $('#np').classList.toggle('video', m === 'video');

}
function openNP() { const np = $('#np'); if (np.classList.contains('open')) return; np.classList.add('open'); np.setAttribute('aria-hidden', 'false'); history.pushState({ np: 1 }, ''); }
function closeNP(fromPop) { const np = $('#np'); if (!np.classList.contains('open')) return; np.classList.remove('open'); np.setAttribute('aria-hidden', 'true'); if (!fromPop && history.state && history.state.np) history.back(); }
function paintColor(t) {
  const img = new Image(); img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 16, 16);
      const d = x.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const s = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); const w = 1 + s / 40; r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; n += w; }
      r /= n; g /= n; b /= n; const L = 0.299 * r + 0.587 * g + 0.114 * b, k = L > 120 ? 120 / L : L < 50 ? 60 / Math.max(L, 1) : 1;
      const col = `rgb(${Math.min(255, r * k) | 0},${Math.min(255, g * k) | 0},${Math.min(255, b * k) | 0})`;
      document.documentElement.style.setProperty('--npc', col);
      $('#lyr').style.setProperty('--lc', `rgb(${Math.min(255, r * k * .8) | 0},${Math.min(255, g * k * .8) | 0},${Math.min(255, b * k * .8) | 0})`);
    } catch {}
  };
  img.src = thumb(t.id);
}
function toggleLike(t) {
  if (!t) return;
  if (likeSet.has(t.id)) { likeSet.delete(t.id); LIKES.splice(LIKES.indexOf(t.id), 1); toast('Removed from Liked Songs'); }
  else { likeSet.add(t.id); LIKES.push(t.id); toast('Added to Liked Songs'); }
  store.set('likes', LIKES); noteLike(t.id, likeSet.has(t.id)); renderLike();
  if (route().name === 'list' && route().arg === 'liked') renderView();
}

/* ───────────────────────── lyrics ─────────────────────────
   From lrclib.net (free, no key): time-synced lines that follow the song when
   available (tap a line to jump there), plain lyrics otherwise. */
const LY = { id: null, synced: null, plain: null, status: 'loading' };
const cleanForSearch = Match.core;
async function loadLyrics(t) {
  Object.assign(LY, { id: t.id, synced: null, plain: null, status: 'loading' }); renderLyrics();
  if (String(t.id).startsWith('local:')) { LY.status = 'none'; renderLyrics(); return; }
  const id = t.id;
  try { const r = await lrclib(t); if (LY.id !== id) return; LY.synced = r.synced; LY.plain = r.plain; LY.status = r.synced || r.plain ? 'ok' : 'none'; }
  catch { if (LY.id !== id) return; LY.status = 'none'; }
  renderLyrics();
}
async function lrclib(t) {
  const ck = 'lrc:' + t.id, c = store.get(ck);
  if (c && Date.now() - c.at < 30 * DAY) return c;
  const title = cleanForSearch(t.title), artist = primaryArtist(t.artist);
  let j = null;
  try { const r = await fetch('https://lrclib.net/api/get?track_name=' + encodeURIComponent(title) + '&artist_name=' + encodeURIComponent(artist)); if (r.ok) j = await r.json(); } catch {}
  if (!j || !(j.syncedLyrics || j.plainLyrics)) {
    const r = await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(title + ' ' + artist));
    const arr = r.ok ? await r.json() : [];
    j = arr.find(x => x.syncedLyrics && norm(x.trackName).includes(norm(title))) || arr.find(x => x.plainLyrics && norm(x.trackName).includes(norm(title))) || null;
  }
  const out = { at: Date.now(), synced: j && j.syncedLyrics ? parseLRC(j.syncedLyrics) : null, plain: j && j.plainLyrics ? j.plainLyrics.split('\n') : null };
  store.set(ck, out); return out;
}
function parseLRC(s) {
  const out = [];
  for (const line of s.split('\n')) { const m = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]; const txt = line.replace(/\[[^\]]*\]/g, '').trim(); for (const x of m) out.push({ t: +x[1] * 60 + +x[2], s: txt }); }
  return out.sort((a, b) => a.t - b.t);
}
function renderLyrics() {
  const b = $('#lyrBody'); b.className = 'lyr-body';
  if (LY.status === 'loading') { b.innerHTML = '<span class="ln" style="opacity:.6">Loading…</span>'; return; }
  if (LY.synced && LY.synced.length) {
    b.innerHTML = LY.synced.map((l, i) => `<span class="sy" data-i="${i}" data-t="${l.t}">${esc(l.s) || '♪'}</span>`).join('') + '<span class="src">Lyrics: lrclib.net · tap a line to jump there</span>';
    $$('.sy', b).forEach(x => x.onclick = () => seekTo(+x.dataset.t));
    lastSy = -1; syncLyrics(curTime(), true);
  } else if (LY.plain) {
    b.innerHTML = LY.plain.map(l => l.trim() ? `<span class="ln">${esc(l)}</span>` : '<span class="ln">&nbsp;</span>').join('') + '<span class="src">Lyrics: lrclib.net</span>';
  } else b.innerHTML = '<span class="ln" style="opacity:.7">No lyrics found for this song.</span>';
}
let lastSy = -1;
function syncLyrics(t, force) {
  if (!LY.synced || !LY.synced.length) return;
  let k = -1; for (let i = 0; i < LY.synced.length; i++) { if (LY.synced[i].t <= t + 0.25) k = i; else break; }
  if (k === lastSy && !force) return; lastSy = k;
  $$('#lyrBody .sy').forEach((el, i) => { el.classList.toggle('now', i === k); el.classList.toggle('past', i < k); });
  const el = $(`#lyrBody .sy[data-i="${k}"]`), np = $('#np');
  if (el && np.classList.contains('open')) { const r = el.getBoundingClientRect(); if (r.top < 80 || r.bottom > innerHeight - 120) np.scrollBy({ top: r.top - innerHeight * 0.4, behavior: 'smooth' }); }
}

/* ───────────────────────── sync: phone ⇄ laptop ─────────────────────────
   Likes, history and playlists are merged through a private GitHub gist.
   The laptop service downloads your songs and puts the ones this phone doesn't
   have yet into an "inbox" in your private echo-music repo; Echo copies them
   from there into its own storage so they play offline, reports what it has,
   and the laptop clears them from the inbox. Needs one GitHub token (gist + repo). */
const SYNC_DESC = 'Echo sync (private)', SYNC_FILE = 'echo-sync.json';
const LIKE_TS = store.get('likeTs', {});            // id -> [liked 1/0, time changed]
let LAPTOP = store.get('laptop', null);              // { name, at } — when the laptop service last checked in
let STORE = store.get('inboxStore', null);           // { repo, inbox: { videoId: blobSha } }
const DEV = store.get('dev') || (() => { const d = 'd' + Math.random().toString(36).slice(2, 10); store.set('dev', d); return d; })();
const REQ = new Set(store.get('dlReq', []));          // songs this device asked the laptop to download
let syncT = null, syncing = null;
function noteLike(id, on) { LIKE_TS[id] = [on ? 1 : 0, Date.now()]; store.set('likeTs', LIKE_TS); scheduleSync(); }
function scheduleSync(ms = 5000) { if (!S.ghToken) return; clearTimeout(syncT); syncT = setTimeout(syncNow, ms); }
async function ghApi(path, opt = {}) {
  const r = await fetch('https://api.github.com' + path, Object.assign({}, opt, { headers: Object.assign({ Authorization: 'Bearer ' + S.ghToken, Accept: 'application/vnd.github+json' }, opt.body ? { 'Content-Type': 'application/json' } : {}) }));
  if (r.status === 401) throw new Error('GitHub token was rejected');
  if (!r.ok) throw new Error('GitHub ' + r.status);
  return r.json();
}
async function syncGist() {
  let id = store.get('syncGist'); if (id) return id;
  const g = (await ghApi('/gists?per_page=100')).find(x => x.description === SYNC_DESC && x.files[SYNC_FILE]);
  id = g ? g.id : (await ghApi('/gists', { method: 'POST', body: JSON.stringify({ description: SYNC_DESC, public: false, files: { [SYNC_FILE]: { content: '{"v":1}' } } }) })).id;
  store.set('syncGist', id); return id;
}
function syncNow() {
  if (!S.ghToken) return Promise.resolve();
  return syncing || (syncing = (async () => {
    const gid = await syncGist();
    const g = await ghApi('/gists/' + gid);
    const f = g.files[SYNC_FILE] || {};
    let text = f.content || '{}'; if (f.truncated && f.raw_url) text = await (await fetch(f.raw_url)).text();
    let R = {}; try { R = JSON.parse(text); } catch {}
    const before = JSON.stringify(R);
    // likes: the newest change wins on both devices
    for (const id of LIKES) if (!LIKE_TS[id]) LIKE_TS[id] = [1, 0];
    for (const [id, v] of Object.entries(R.likes || {})) if (!LIKE_TS[id] || v[1] > LIKE_TS[id][1]) LIKE_TS[id] = v;
    LIKES.length = 0; likeSet.clear();
    Object.entries(LIKE_TS).filter(([, v]) => v[0]).sort((a, b) => a[1][1] - b[1][1]).forEach(([id]) => { LIKES.push(id); likeSet.add(id); });
    store.set('likes', LIKES); store.set('likeTs', LIKE_TS); R.likes = LIKE_TS;
    // history: everything from both devices
    const key = e => e.i + '|' + e.k + '|' + e.t, have = new Set(EV.map(key));
    for (const r of R.ev || []) { const e = { i: r[0], a: r[1], k: r[2], t: r[3] }; if (!have.has(key(e))) { EV.push(e); have.add(key(e)); } }
    EV.sort((a, b) => a.t - b.t); if (EV.length > 5000) EV.splice(0, EV.length - 5000);
    store.set('ev', EV); R.ev = EV.map(e => [e.i, e.a, e.k, e.t]);
    // playlists: newest version of each wins (deleted ones are kept as a marker)
    for (const [id, pl] of Object.entries(R.pl || {})) if (!PL[id] || (pl.at || 0) > (PL[id].at || 0)) PL[id] = pl;
    store.set('pl', PL); R.pl = PL;
    // song names so the other device can show them
    R.meta = R.meta || {};
    for (const [id, m] of Object.entries(R.meta)) if (!META[id]) META[id] = { id, title: m[0], artist: m[1], art: m[2] || undefined, fixed: true };
    for (const id of new Set([...LIKES, ...EV.map(e => e.i), ...Object.values(PL).flatMap(x => x.ids || [])])) {
      const m = META[id]; if (m && m.title && !R.meta[id] && !String(id).startsWith('local:') && !m.pending) R.meta[id] = [m.title, m.artist || '', m.art || ''];
    }
    saveMeta();
    const rec = [...new Set([...store.get('recent', []), ...(R.recent || [])])].slice(0, 60); store.set('recent', rec); R.recent = rec;
    if (R.laptop) { LAPTOP = R.laptop; store.set('laptop', LAPTOP); }
    if (R.store) { STORE = R.store; store.set('inboxStore', STORE); }
    // what this device already has (so the laptop can clear its inbox) and what it asked for
    for (const id of [...REQ]) if (DLX[id]) REQ.delete(id);
    store.set('dlReq', [...REQ]);
    const local = await helperUp();
    R.have = R.have || {}; R.have[DEV] = { ids: Object.keys(DLX).filter(i => /^[\w-]{11}$/.test(i)).sort(), local, at: (R.have[DEV] && R.have[DEV].at) || 0 };
    R.req = R.req || {}; if (REQ.size) R.req[DEV] = [...REQ]; else delete R.req[DEV];
    if (JSON.stringify(R) !== before) R.have[DEV].at = Date.now();
    R.v = 1;
    if (JSON.stringify(R) !== before) await ghApi('/gists/' + gid, { method: 'PATCH', body: JSON.stringify({ files: { [SYNC_FILE]: { content: JSON.stringify(R) } } }) });
    store.set('lastSync', Date.now()); store.del('syncErr');
    pullFromLaptop();
  })().catch(e => { store.set('syncErr', e.message); }).finally(() => { syncing = null; }));
}
// songs worth keeping: liked, finished, or played without skipping (newest first)
function wantedIds() {
  const skipped = new Set(), played = [];
  for (const e of EV) { if (e.k === 'skip') skipped.add(e.i); else if (e.k === 'done') { skipped.delete(e.i); played.push(e.i); } else if (e.k === 'play' || e.k === 'pick') played.push(e.i); }
  return [...new Set([...LIKES.slice().reverse(), ...played.reverse().filter(i => !skipped.has(i))])].filter(i => /^[\w-]{11}$/.test(i));
}
const onWifi = () => { const c = navigator.connection; return !c || !c.type || c.type === 'wifi' || c.type === 'ethernet'; };
const inInbox = id => !!(STORE && STORE.inbox && STORE.inbox[id]);
async function pullFromLaptop() {
  if (!S.autoDl || (S.wifiOnly && !onWifi())) return;
  const local = await helperUp();
  let n = 0;
  for (const id of new Set([...REQ, ...wantedIds()])) {
    if (DLX[id]) continue;
    const t = META[id] || { id, title: 'Song', artist: '' };
    if (local ? queueDl(t) : inInbox(id) && queueInbox(t)) n++;
    if (n >= 300) break;
  }
  if (n && !store.get('pullNoted')) { store.set('pullNoted', 1); toast(`Copying ${n} songs ${local ? 'from your downloader' : 'from your laptop'} so they play offline`); }
}
// Songs from the laptop's inbox in your private GitHub repo, one at a time, into Echo's storage.
const inQ = []; let inBusy = false;
function queueInbox(t) {
  if (!t || DLX[t.id] || !inInbox(t.id) || inQ.some(x => x.id === t.id)) return false;
  inQ.push(t); runInbox(); return true;
}
async function runInbox() {
  if (inBusy) return; inBusy = true; let got = 0;
  try {
    while (inQ.length) {
      const t = inQ.shift(); if (DLX[t.id] || !inInbox(t.id)) continue;
      try {
        const r = await fetch(`https://api.github.com/repos/${STORE.repo}/git/blobs/${STORE.inbox[t.id]}`, { headers: { Authorization: 'Bearer ' + S.ghToken, Accept: 'application/vnd.github.raw+json' } });
        if (!r.ok) continue;
        await saveLocal(t, 'audio', new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }));
        got++;
      } catch {}
    }
  } finally {
    inBusy = false;
    if (got) { scheduleSync(3000); if (route().arg === 'dl') renderView(); }
  }
}

/* ───────────────────────── downloads ─────────────────────────
   Downloads run through echo_dl.py (yt-dlp) on your own phone or computer.
   The script listens on 127.0.0.1:8977, saves the file to Downloads/Echo,
   and streams it back so the app can also keep it for offline playback. */
const idb = (() => {
  let dbp; const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('echo', 2);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('dl')) db.createObjectStore('dl', { keyPath: 'key' }); if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (store_, mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(store_, mode); const q = fn(t.objectStore(store_)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return {
    put: v => tx('dl', 'readwrite', s => s.put(v)), get: k => tx('dl', 'readonly', s => s.get(k)), del: k => tx('dl', 'readwrite', s => s.delete(k)), all: () => tx('dl', 'readonly', s => s.getAll()),
    kvGet: k => tx('kv', 'readonly', s => s.get(k)), kvSet: (k, v) => tx('kv', 'readwrite', s => s.put(v, k)),
  };
})();
const HELPER = 'http://127.0.0.1:8977';
const SETUP_CMD = `curl -fsSL ${location.origin}${location.pathname.replace(/[^/]*$/, '')}setup.sh | bash`;
async function helperUp() {
  try {
    const c = new AbortController(); setTimeout(() => c.abort(), 1500);
    const r = await fetch(HELPER + '/ping', { signal: c.signal });
    const ok = r.ok && (await r.json()).app === 'echo-dl';
    if (ok) store.set('helperSeen', 1);
    return ok;
  } catch { return false; }
}
/* Starting the downloader for you: a web page can't run commands, but it can open an app.
   Echo opens Termux; the line the setup added to Termux's startup starts the downloader.
   Press Back and Echo carries on as soon as the downloader answers. It then keeps running
   in the background (Termux holds a wake lock) until the phone restarts. */
const IS_ANDROID = /Android/i.test(navigator.userAgent);
const TERMUX_INTENT = 'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.termux;S.browser_fallback_url=' + encodeURIComponent('https://f-droid.org/packages/com.termux/') + ';end';
// Downloads on this device go through its own downloader (Termux on the phone, the laptop service on the laptop).
async function helperBase() {
  return (await helperUp()) ? { base: HELPER, key: '', remote: false } : null;
}
// No downloader here but a laptop is synced: ask the laptop to fetch it; it arrives through the inbox.
function askLaptop(t) {
  if (inInbox(t.id)) { queueInbox(t); toast(`Copying “${t.title}” from your laptop…`); return; }
  REQ.add(t.id); store.set('dlReq', [...REQ]); scheduleSync(500);
  toast(`Your laptop will download “${t.title}”. It'll be here in a few minutes, playable offline.`, 4500);
}
let starting = null;
function startHelper() {
  return starting || (starting = (async () => {
    if (await helperUp()) return true;
    if (!IS_ANDROID || !store.get('helperSeen')) return false;   // not set up on this phone yet
    const tn = toast('Opening Termux to start the downloader. Press Back to return.', 0);
    location.href = TERMUX_INTENT;
    for (let i = 0; i < 60; i++) {
      await sleep(1000);
      if (await helperUp()) { tn.set('Downloader is running'); tn.hide(1500); return true; }
    }
    tn.set("The downloader didn't start. Open Termux once, then try again."); tn.hide(5000);
    return false;
  })().finally(() => { starting = null; }));
}
function helperSetup(t, kind) {
  const s = sheet(`<div class="grab"></div><h3>Turn on downloads (one time)</h3>
    <p class="muted small">A website can't save YouTube audio by itself, so a small Python downloader (yt-dlp) runs inside <b>Termux</b> on your phone and saves each song as MP3 to <b>Downloads/Echo</b>. Songs also play offline here.</p>
    <ol class="steps">
      <li>Install <b>Termux</b> from <a href="https://f-droid.org/packages/com.termux/" target="_blank" rel="noopener">F-Droid</a> (the Play Store version is outdated).</li>
      <li>Open Termux, paste this, press Enter, and tap Allow when it asks for storage:<pre id="cmd">${esc(SETUP_CMD)}</pre><button class="btn ghost" id="cpy">Copy command</button></li>
      <li>Come back here and tap <b>Try again</b>.</li>
    </ol>
    <p class="muted small">That's the only setup. After this, when you tap Download and the downloader isn't running, Echo opens Termux for you. It starts by itself: just press Back.</p>
    <p class="muted small"><b>Easier: use your laptop.</b> If your laptop runs the Echo laptop service, just add your GitHub token in Settings → Sync on this phone. The laptop downloads everything you like or play, and the phone copies the songs in by itself.</p>
    <div class="bar"><button class="btn acc" id="retry">Try again</button></div>`);
  $('#cpy', s).onclick = () => navigator.clipboard.writeText(SETUP_CMD).then(() => toast('Copied — paste it in Termux'));
  $('#retry', s).onclick = () => { closeSheet(); if (t && t.id) download(t, kind); else downloadHistory(); };
}
async function download(t, kind, quiet) {
  let hb = await helperBase();
  if (!hb) { if (quiet) return; if (S.ghToken && LAPTOP) { askLaptop(t); return; } if (await startHelper()) hb = { base: HELPER, key: '' }; else { helperSetup(t, kind); return; } }
  const tn = quiet ? { set() {}, hide() {} } : toast(hb.remote ? `Getting “${t.title}” from your laptop…` : `Downloading “${t.title}” on your phone…`, 0);
  try {
    const r = await fetch(`${hb.base}/download?id=${encodeURIComponent(t.id)}&kind=${kind}${hb.key ? '&key=' + encodeURIComponent(hb.key) : ''}`);
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'helper ' + r.status); }
    const total = +r.headers.get('content-length') || 0, reader = r.body.getReader(), chunks = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; tn.set(`Saving into Echo · ${total ? Math.round(got / total * 100) + '%' : (got / 1048576).toFixed(1) + ' MB'}`, total ? got / total : null); }
    const blob = new Blob(chunks, { type: r.headers.get('content-type') || (kind === 'audio' ? 'audio/mpeg' : 'video/mp4') });
    await saveLocal(t, kind, blob);
    tn.set(`Downloaded “${t.title}” — in Downloads/Echo and playable offline`); tn.hide(4000);
  } catch (e) { tn.set('Download failed: ' + String(e.message).replace(/^ERROR:\s*/, '').slice(0, 160)); tn.hide(6000); }
}
// Every song you listen to is saved through the helper in the background, one at a time.
const dlQ = []; let dlBusy = false;
function queueDl(t) {
  if (!t || t.pending || DLX[t.id] || String(t.id).startsWith('local:') || dlQ.some(x => x.id === t.id)) return false;
  dlQ.push(t); runDl(); return true;
}
async function runDl() {
  if (dlBusy) return; dlBusy = true;
  try {
    while (dlQ.length) {
      if (!(await helperBase())) { dlQ.length = 0; break; }
      const t = dlQ.shift(); if (!DLX[t.id]) await download(t, 'audio', true).catch(() => {});
    }
  } finally { dlBusy = false; if (route().arg === 'dl') renderView(); }
}
async function downloadHistory() {
  if (!(await helperBase())) {
    if (S.ghToken && LAPTOP) { await syncNow(); pullFromLaptop(); toast('Copying everything from your laptop. New songs arrive as the laptop downloads them.', 4500); return; }
    if (!(await startHelper())) { helperSetup(null, 'audio'); return; }
  }
  const ids = wantedIds();
  let n = 0; for (const id of ids) { const t = META[id]; if (t && queueDl(t)) n++; }
  toast(n ? `Downloading ${n} songs in the background` : 'Everything you listened to is already downloaded');
}
async function saveLocal(t, kind, blob) {
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
  await idb.put({ key: t.id + ':' + kind, id: t.id, kind, blob, size: blob.size, at: Date.now() });
  DLX[t.id] = Object.assign(DLX[t.id] || {}, { [kind]: blob.size, at: Date.now() }); store.set('dlx', DLX);
  if (!META[t.id]) { META[t.id] = t; saveMeta(); }
  if (cur() && cur().id === t.id) renderPlayer();
}
async function removeLocal(id) {
  for (const k of ['audio', 'video']) await idb.del(id + ':' + k).catch(() => {});
  delete DLX[id]; store.set('dlx', DLX); toast('Removed download'); renderView(); if (cur() && cur().id === id) renderPlayer();
}
function importFiles(files) {
  [...files].forEach(async f => {
    const kind = f.type.startsWith('video') ? 'video' : 'audio';
    const base = f.name.replace(/\.[^.]+$/, ''); const p = base.split(/\s+-\s+/);
    const t = { id: 'local:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), title: p[1] || base, artist: p[1] ? p[0] : 'Local file', raw: base };
    META[t.id] = t; saveMeta(); await saveLocal(t, kind, f); toast('Imported ' + f.name); renderView();
  });
}

/* ───────────────────────── sheets, toast ───────────────────────── */
function sheet(html) { $('#sheet').innerHTML = html; $('#sheetWrap').hidden = false; return $('#sheet'); }
function closeSheet() { $('#sheetWrap').hidden = true; $('#sheet').innerHTML = ''; }
$('.sheet-scrim').onclick = closeSheet;
let toastT;
function toast(msg, ms = 2600) {
  const el = $('#toast'); el.hidden = false; el.innerHTML = esc(msg); clearTimeout(toastT);
  if (ms) toastT = setTimeout(() => el.hidden = true, ms);
  return { set(m, p) { el.hidden = false; el.innerHTML = esc(m) + (p != null ? `<div class="prog"><i style="width:${p * 100}%"></i></div>` : ''); }, hide(after = 0) { clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, after); } };
}
function trackMenu(t, opts = {}) {
  const s = sheet(`<div class="grab"></div>
    <div class="sh-head"><img src="${esc(thumb(t.id))}" alt=""><div><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></div></div>
    <button class="mi" data-a="like">${ic(likeSet.has(t.id) ? 'heartF' : 'heart')}${likeSet.has(t.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</button>
    <button class="mi" data-a="pl">${ic('plus')}Add to playlist</button>
    ${opts.plId ? `<button class="mi" data-a="rmpl">${ic('x')}Remove from this playlist</button>` : ''}
    <button class="mi" data-a="next">${ic('next2')}Play next</button>
    <button class="mi" data-a="queue">${ic('queue')}Add to queue</button>
    ${String(t.id).startsWith('local:') ? '' : `<button class="mi" data-a="dla">${ic('dl')}Download</button>`}
    ${String(t.id).startsWith('local:') || t.pending ? '' : `<button class="mi" data-a="fix">${ic('refresh')}Wrong song? Find the right one</button>`}
    ${DLX[t.id] ? `<button class="mi" data-a="rmdl">${ic('trash')}Remove download</button>` : ''}
    ${String(t.id).startsWith('local:') || t.pending ? '' : `<button class="mi" data-a="share">${ic('share')}Share</button><a class="mi" href="https://www.youtube.com/watch?v=${esc(t.id)}" target="_blank" rel="noopener">${ic('yt')}Open on YouTube</a>`}`);
  s.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; closeSheet();
    if (t.pending && !['next', 'queue'].includes(a)) { const tn = toast('Finding on YouTube…', 0); try { t = await resolveYT(t); tn.hide(); } catch { tn.set('No official upload found on YouTube'); tn.hide(2500); return; } }
    if (a === 'like') toggleLike(t);
    else if (a === 'pl') addToPlaylist(t);
    else if (a === 'rmpl') { const p = PL[opts.plId]; p.ids = p.ids.filter(x => x !== t.id); p.at = Date.now(); store.set('pl', PL); scheduleSync(); renderView(); }
    else if (a === 'next') { if (!cur()) playQueue([t], 0, 'Queue'); else { PS.q.splice(PS.i + 1, 0, t); toast('Playing next'); } }
    else if (a === 'queue') { if (!cur()) playQueue([t], 0, 'Queue'); else { PS.q.push(t); toast('Added to queue'); } }
    else if (a === 'fix') {
      if (cur() && cur().id === t.id) { replaceCur(cur()); return; }
      const tn = toast('Finding the right one…', 0);
      try { await findAnother(t); tn.set('Replaced with another official upload'); renderView(); } catch { tn.set('No other official upload found'); } tn.hide(2500);
    }
    else if (a === 'dla') download(t, 'audio');
    else if (a === 'rmdl') removeLocal(t.id);
    else if (a === 'share') shareTrack(t);
  };
}
function shareTrack(t) { const url = 'https://www.youtube.com/watch?v=' + t.id; if (navigator.share) navigator.share({ title: t.title + ' — ' + t.artist, url }).catch(() => {}); else navigator.clipboard.writeText(url).then(() => toast('Link copied')); }
function addToPlaylist(t) {
  const items = Object.entries(PL).filter(([, p]) => !p.del).sort((a, b) => b[1].at - a[1].at);
  const s = sheet(`<div class="grab"></div><h3>Add to playlist</h3><button class="mi" data-new="1">${ic('plus')}New playlist</button>` + items.map(([id, p]) => `<button class="mi" data-id="${esc(id)}">${ic('music')}${esc(p.name)} <span class="muted small">· ${p.ids.length}</span></button>`).join(''));
  s.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.new) { const n = prompt('Playlist name', 'My playlist #' + (items.length + 1)); if (!n) return; const id = 'p' + Date.now().toString(36); PL[id] = { name: n, ids: [t.id], at: Date.now() }; store.set('pl', PL); scheduleSync(); closeSheet(); toast('Added to ' + n); }
    else if (b.dataset.id) { const p = PL[b.dataset.id]; if (!p.ids.includes(t.id)) p.ids.push(t.id); p.at = Date.now(); store.set('pl', PL); scheduleSync(); closeSheet(); toast('Added to ' + p.name); }
  };
}
function openQueue() {
  const s = sheet(''); renderQueueSheet(s);
  s.onclick = e => {
    const rm = e.target.closest('[data-rm]'); if (rm) { e.stopPropagation(); PS.q.splice(+rm.dataset.rm, 1); renderQueueSheet(s); return; }
    const r = e.target.closest('[data-qi]'); if (r) { PS.i = +r.dataset.qi; loadCur(); closeSheet(); }
  };
}
function renderQueueSheet(s) {
  const t = cur();
  s.innerHTML = `<div class="grab"></div><h3>Queue</h3>` + (t ? `<p class="muted small">NOW PLAYING</p>${rowHTML(t, -1, true)}` : '') +
    `<p class="muted small" style="margin-top:14px">NEXT FROM: ${esc(PS.ctx || 'Queue')}</p>` +
    PS.q.slice(PS.i + 1).map((x, k) => `<div class="row" data-qi="${PS.i + 1 + k}"><img src="${esc(thumb(x.id))}" alt="" loading="lazy"><div class="rm"><b>${esc(x.title)}</b><span>${esc(x.artist)}</span></div><button class="ib" data-rm="${PS.i + 1 + k}" aria-label="Remove">${ic('x')}</button></div>`).join('') +
    (PS.q.length - PS.i - 1 === 0 ? '<p class="muted small">Nothing queued. Use ⋯ → Add to queue on any song.</p>' : '');
}

/* ───────────────────────── settings ───────────────────────── */
function openSettings() {
  const s = sheet(`<div class="grab"></div><h3>Settings</h3>
    <label for="sCc">Country for search</label>
    <input type="text" id="sCc" value="${esc(CC())}" maxlength="2" placeholder="in" autocomplete="off">
    <div class="help">Two-letter code, e.g. in, us, gb.</div>
    <label for="sGh">Sync with your laptop (GitHub token)</label>
    <input type="password" id="sGh" value="${esc(S.ghToken)}" placeholder="ghp_…" autocomplete="off">
    <div class="help"><a href="https://github.com/settings/tokens/new?scopes=gist,repo&description=Echo" target="_blank" rel="noopener">Create a token</a> (the <b>gist</b> and <b>repo</b> boxes are pre-ticked; pick "No expiration"), then paste it here, once per device. Likes, history and playlists sync through a private gist, and songs your laptop downloads are copied onto this device so they play offline. <span id="syncSt"></span></div>
    <div class="tog"><span>Copy songs from the laptop only on Wi-Fi</span><input type="checkbox" id="sWifi" ${S.wifiOnly ? 'checked' : ''}></div>
    <label>Downloads</label>
    <div class="help" id="hlp">Checking the download helper…</div>
    <div class="tog"><span>Play downloaded copy when available (works offline and in background)</span><input type="checkbox" id="sLoc" ${S.preferLocal ? 'checked' : ''}></div>
    <div class="tog"><span>Download every song I listen to (past 30 seconds), using the download helper</span><input type="checkbox" id="sAdl" ${S.autoDl ? 'checked' : ''}></div>
    <div class="bar"><button class="btn acc" id="sSave">Save</button><button class="btn ghost" id="sExp">Back up data</button><label class="btn ghost" style="margin:0;color:var(--tx)">Restore<input type="file" id="sImp" accept="application/json" hidden></label></div>
    <div class="bar"><button class="btn ghost" id="sClr">Clear listening history</button></div>
    <label>Keep your keys safe</label>
    <div class="help">Your token is saved on this device permanently (in two places, and the browser is asked not to clear them). If the browser's data ever gets wiped, open your restore link once and everything comes back. It's a private link, so keep it to yourself (e.g. in your notes).</div>
    <div class="bar"><button class="btn ghost" id="sLink">Copy restore link</button></div>
    <p class="help" style="margin-top:18px">Your history, likes, playlists and keys stay on your devices and your own private gist. Echo is not affiliated with YouTube or Spotify.</p>`);
  helperUp().then(ok => { const h = $('#hlp'); if (h) h.innerHTML = ok ? '✓ Downloader is running on this device. Songs are saved to Downloads/Echo (Music/Echo on the laptop).' : S.ghToken && LAPTOP ? 'Songs come from your laptop: it downloads everything you like or play, and this device copies them in by itself. ' + '<a href="#" id="dlOpt">Other options</a>' : (store.get('helperSeen') ? 'Downloader not running right now. Tapping Download opens Termux to start it; press Back to return. ' : 'Downloads are not set up yet. ') + '<a href="#" id="dlOpt">Download setup</a>'; const o = $('#dlOpt'); if (o) o.onclick = e => { e.preventDefault(); helperSetup(null, 'audio'); }; });
  { const st = $('#syncSt'), last = store.get('lastSync'), err = store.get('syncErr');
    if (st && S.ghToken) st.innerHTML = '<br>' + (err ? '⚠ ' + esc(err) : last ? '✓ Synced ' + new Date(last).toLocaleString() : 'Not synced yet') + (LAPTOP ? ` · laptop ${esc(LAPTOP.name || '')} last checked in ${new Date(LAPTOP.at).toLocaleString()}` : '') + (STORE && STORE.inbox ? ` · ${Object.keys(STORE.inbox).filter(i => !DLX[i]).length} songs waiting to copy` : ''); }
  $('#sLink', s).onclick = () => { const keys = { ghToken: S.ghToken, country: S.country }; navigator.clipboard.writeText(location.origin + location.pathname + '#restore=' + btoa(unescape(encodeURIComponent(JSON.stringify(keys))))).then(() => toast('Restore link copied')); };
  $('#sSave', s).onclick = () => {
    S.country = ($('#sCc').value.trim().toLowerCase().match(/^[a-z]{2}$/) || [''])[0]; S.ghToken = $('#sGh').value.trim(); S.wifiOnly = $('#sWifi').checked;
    S.preferLocal = $('#sLoc').checked; S.autoDl = $('#sAdl').checked; saveS(); closeSheet(); toast('Saved'); if (S.ghToken) { store.del('syncErr'); syncNow().then(() => { const e = store.get('syncErr'); toast(e ? 'Sync: ' + e : 'Synced with your other devices'); renderView(); }); } renderView();
  };
  $('#sExp', s).onclick = () => {
    const data = {}; for (const k of store.keys()) if (!/^(yt|lrc):/.test(k)) data[k] = store.get(k);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = 'echo-backup-' + dayKey() + '.json'; a.click();
  };
  $('#sImp', s).onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); for (const [k, v] of Object.entries(d)) store.set(k, v); toast('Restored — reloading'); setTimeout(() => location.reload(), 800); } catch { toast('That file is not an Echo backup'); } };
  $('#sClr', s).onclick = () => { if (!confirm('Clear listening history? Likes, playlists and downloads are kept.')) return; EV.length = 0; store.set('ev', EV); store.set('recent', []); closeSheet(); renderView(); };
}

/* ───────────────────────── views ───────────────────────── */
const route = () => { const h = decodeURIComponent(location.hash.slice(1)) || 'search'; const [name, ...rest] = h.split('/'); return { name, arg: rest.join('/') }; };
const go = h => { if (location.hash === '#' + h) renderView(); else location.hash = h; };
window.addEventListener('hashchange', () => { closeSheet(); renderView(); });
window.addEventListener('popstate', () => { if ($('#np').classList.contains('open') && !(history.state && history.state.np)) closeNP(true); });
const V = $('#view');
function rowHTML(t, i, noMenu) {
  const d = DLX[t.id];
  return `<div class="row${cur() && cur().id === t.id ? ' cur' : ''}" data-id="${esc(t.id)}" data-i="${i}"><img src="${esc(thumb(t.id))}" alt="" loading="lazy"><div class="rm"><b>${esc(t.title)}</b><span>${d ? ic('dlDone') : ''}${esc(t.artist)}</span></div>${noMenu ? '' : `<button class="ib" data-menu="${i}" aria-label="More">${ic('more')}</button>`}</div>`;
}
function bindRows(root, tracks, ctx, ctxKey, opts = {}) {
  root.onclick = e => {
    const m = e.target.closest('[data-menu]'); if (m) { e.stopPropagation(); trackMenu(tracks[+m.dataset.menu], opts); return; }
    const r = e.target.closest('.row[data-i]'); if (r) { const i = +r.dataset.i; if (cur() && cur().id === tracks[i].id) { openNP(); return; } opts.single ? playQueue([tracks[i]], 0, ctx, ctxKey) : playQueue(tracks, i, ctx, ctxKey); }
  };
}
function viewSearch(q = '') {
  const recentQ = store.get('recentQ', []);
  V.innerHTML = `<div class="top"><h1>Search</h1><button class="ib" id="gear" aria-label="Settings">${ic('gear')}</button></div>
    <div class="sbox"><form id="sf">${ic('search')}<input id="sq" type="search" enterkeyhint="search" placeholder="Song, artist or film" value="${esc(q)}" autocomplete="off"></form></div>
    <div id="sr"></div>`;
  $('#gear').onclick = openSettings;
  const inp = $('#sq'), sr = $('#sr');
  const idle = () => {
    sr.innerHTML = recentQ.length ? `<h3 class="sh">Recent searches</h3><div class="recent-q">${recentQ.map(x => `<button class="chip" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>`
      : '<p class="empty">Search for a song, tap it, and it plays.</p>';
  };
  // songs you already have, so they're found offline too
  const mine = s => { const w = Match.words(s); return w.length ? [...new Set([...Object.keys(DLX), ...LIKES, ...Object.values(PL).flatMap(p => p.ids || [])])].map(i => META[i]).filter(t => t && t.title && w.every(x => norm(t.title + ' ' + t.artist).includes(x))).slice(0, 5) : []; };
  let tok = 0;
  const show = async (s, entered) => {
    const my = ++tok, loc = mine(s);
    sr.innerHTML = (loc.length ? `<h3 class="sh">In your library</h3><div id="srl">${loc.map((t, i) => rowHTML(t, i)).join('')}</div>` : '') + '<div id="sra"><p class="muted small" style="margin-top:16px">Searching…</p></div>';
    if (loc.length) bindRows($('#srl'), loc, 'Search', '', { single: true });
    if (entered) store.set('recentQ', [s, ...recentQ.filter(x => x.toLowerCase() !== s.toLowerCase())].slice(0, 10));
    let ts; try { ts = await itunesSearch(s); } catch { if (my === tok) $('#sra').innerHTML = '<p class="empty">Search didn’t answer. Check your connection and try again.</p>'; return; }
    if (my !== tok) return; const el = $('#sra');
    el.innerHTML = ts.length ? '<h3 class="sh">Songs</h3>' + ts.map((t, i) => rowHTML(t, i)).join('') : '<p class="empty">No songs found.</p>';
    bindRows(el, ts, 'Search', '', { single: true });
    if (entered && ts[0]) resolveYT(ts[0]).catch(() => {}); // get the top result ready so it starts quickly
  };
  let deb; inp.oninput = () => { clearTimeout(deb); deb = setTimeout(() => { const s = inp.value.trim(); if (s) show(s, false); else { tok++; idle(); } }, 450); };
  $('#sf').onsubmit = e => { e.preventDefault(); clearTimeout(deb); inp.blur(); const s = inp.value.trim(); if (s) { history.replaceState(null, '', '#search/' + encodeURIComponent(s)); show(s, true); } };
  sr.addEventListener('click', e => { const c = e.target.closest('[data-q]'); if (c) { inp.value = c.dataset.q; $('#sf').requestSubmit(); } });
  if (q) show(q, true); else idle();
}
function viewLibrary() {
  const pls = Object.entries(PL).filter(([, p]) => !p.del).sort((a, b) => b[1].at - a[1].at);
  const nd = Object.keys(DLX).length;
  V.innerHTML = `<div class="top"><h1>Your Library</h1><div><button class="ib" id="lNew" aria-label="New playlist">${ic('plus')}</button><button class="ib" id="gear" aria-label="Settings">${ic('gear')}</button></div></div>
    <div id="ll">
    <div class="row" data-go="list/liked"><div class="cov liked-cov">${ic('heartF')}</div><div class="rm"><b>Liked Songs</b><span>Playlist · ${LIKES.length} songs</span></div></div>
    <div class="row" data-go="list/dl"><div class="cov dl-cov">${ic('dl')}</div><div class="rm"><b>Downloads</b><span>Available offline · ${nd} ${nd === 1 ? 'item' : 'items'}</span></div></div>
    <div class="row" data-go="list/recent"><div class="cov hist-cov">${ic('clock')}</div><div class="rm"><b>Recently played</b><span>History</span></div></div>
    ${pls.map(([id, p]) => `<div class="row" data-go="list/pl:${esc(id)}">${p.ids[0] ? `<img src="${esc(thumb(p.ids[0]))}" alt="">` : `<div class="cov pl-cov">${ic('music')}</div>`}<div class="rm"><b>${esc(p.name)}</b><span>Playlist · ${p.ids.length} songs</span></div></div>`).join('')}
    </div>`;
  $('#gear').onclick = openSettings;
  $('#lNew').onclick = () => { const n = prompt('Playlist name', 'My playlist #' + (pls.length + 1)); if (!n) return; const id = 'p' + Date.now().toString(36); PL[id] = { name: n, ids: [], at: Date.now() }; store.set('pl', PL); go('list/pl:' + id); };
  $('#ll').onclick = e => { const r = e.target.closest('[data-go]'); if (r) go(r.dataset.go); };
}
async function resolveList(key) {
  if (key === 'liked') return { title: 'Liked Songs', sub: LIKES.length + ' songs', ids: LIKES.slice().reverse(), kind: 'liked', hc: '#4a2bd4' };
  if (key === 'recent') return { title: 'Recently played', sub: 'Your listening history', ids: store.get('recent', []), hc: '#7a3b00' };
  if (key === 'dl') return { title: 'Downloads', sub: 'Plays offline, even in the background', ids: Object.entries(DLX).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).map(x => x[0]), kind: 'dl', hc: '#0d6b3a' };
  if (key.startsWith('pl:')) { const p = PL[key.slice(3)]; return p && !p.del ? { title: p.name, sub: p.ids.length + ' songs', ids: p.ids.slice(), plId: key.slice(3) } : null; }
  return null;
}
async function viewList(key) {
  V.innerHTML = `<div class="lh"><button class="ib back" id="bk">${ic('back')}</button><div class="bigcov skel"></div><div class="lh-info"><h2>&nbsp;</h2><p>&nbsp;</p></div></div>`;
  $('#bk').onclick = () => history.length > 1 ? history.back() : go('library');
  const L = await resolveList(key).catch(() => null);
  if (route().arg !== key) return;
  if (!L) { V.innerHTML += '<p class="empty">This list doesn’t exist any more.</p>'; return; }
  const tracks = (await metas(L.ids)).filter(Boolean);
  if (route().arg !== key) return;
  const cover = L.kind === 'liked' ? `<div class="liked-cov">${ic('heartF')}</div>` : L.kind === 'dl' ? `<div class="dl-cov">${ic('dl')}</div>` : tracks.length >= 4 ? `<div class="collage">${tracks.slice(0, 4).map(t => `<img src="${esc(thumb(t.id))}" alt="">`).join('')}</div>` : tracks[0] ? `<img src="${esc(thumb(tracks[0].id, 'hqdefault'))}" alt="">` : `<div class="pl-cov">${ic('music')}</div>`;
  V.innerHTML = `<div class="lh" style="--hc:${esc(L.hc || '#3a3a3a')}"><button class="ib back" id="bk">${ic('back')}</button><div class="bigcov">${cover}</div>
    <div class="lh-info"><h2>${esc(L.title)}</h2><p>${esc(L.sub || '')}</p></div>
    <div class="lh-act">${L.kind === 'dl' ? `<button class="btn ghost" id="dlAll">Download all I've listened to</button><label class="ib" title="Import file">${ic('upload')}<input type="file" id="imp" accept="audio/*,video/*" multiple hidden></label>` : ''}${L.plId ? `<button class="ib" id="plDel" aria-label="Delete playlist">${ic('trash')}</button>` : ''}<span class="sp"></span>
      <button class="ib${PS.shuffle ? ' on' : ''}" id="lShuf" aria-label="Shuffle">${ic('shuffle')}</button><button class="playbig" id="lPlay" aria-label="Play">${ic('play')}</button></div></div>
    <div id="lt">${tracks.length ? tracks.map((t, i) => rowHTML(t, i)).join('') : `<p class="empty">${L.kind === 'dl' ? 'No downloads yet. Use ⋯ → Download on any song, or import a file with the upload button.' : L.plId ? 'Empty playlist — add songs with ⋯ → Add to playlist.' : 'Nothing here yet.'}</p>`}</div>`;
  $('#bk').onclick = () => history.length > 1 ? history.back() : go('library');
  $('#lPlay').onclick = () => tracks.length && playQueue(tracks, 0, L.title, key);
  $('#lShuf').onclick = () => { PS.shuffle = !PS.shuffle; $('#lShuf').classList.toggle('on', PS.shuffle); renderPlayer(); if (PS.shuffle && tracks.length) playQueue(tracks, Math.floor(Math.random() * tracks.length), L.title, key); };
  bindRows($('#lt'), tracks, L.title, key, { plId: L.plId });
  const imp = $('#imp'); if (imp) imp.onchange = e => importFiles(e.target.files);
  const da = $('#dlAll'); if (da) da.onclick = downloadHistory;
  const pd = $('#plDel'); if (pd) pd.onclick = () => { if (confirm('Delete “' + L.title + '”?')) { PL[L.plId] = { name: L.title, ids: [], at: Date.now(), del: true }; store.set('pl', PL); scheduleSync(); go('library'); } };
}
function renderView() {
  const r = route();
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (r.name === 'list' || r.name === 'library' ? 'library' : 'search')));
  V.onclick = null; scrollTo(0, 0);
  if (r.name === 'library') viewLibrary();
  else if (r.name === 'list' && r.arg) viewList(r.arg);
  else viewSearch(r.name === 'search' ? r.arg : '');
}

/* ───────────────────────── wiring ───────────────────────── */
$('#tabs').innerHTML = `<a href="#search" data-tab="search">${ic('search')}Search</a><a href="#library" data-tab="library">${ic('lib')}Your Library</a>`;
$('#npClose').innerHTML = ic('down'); $('#npMore').innerHTML = ic('more');
$('#prev').innerHTML = ic('prev'); $('#next').innerHTML = ic('next'); $('#shuf').innerHTML = ic('shuffle'); $('#rep').innerHTML = ic('repeat');
$('#npShare').innerHTML = ic('share'); $('#npQueue').innerHTML = ic('queue'); $('#npDl').innerHTML = ic('dl');
$('#mini').onclick = e => { if (e.target.closest('#miniPP')) { toggle(); return; } if (e.target.closest('#miniLike')) { toggleLike(cur()); return; } openNP(); };
$('#npClose').onclick = () => closeNP();
$('#npMore').onclick = () => cur() && trackMenu(cur());
$('#pp').onclick = toggle; $('#next').onclick = () => next(true); $('#prev').onclick = prev;
$('#shuf').onclick = () => {
  PS.shuffle = !PS.shuffle;
  if (PS.shuffle) { PS.orig = PS.q.slice(); const rest = PS.q.splice(PS.i + 1); PS.q.push(...shuffleArr(rest)); }
  else if (PS.orig) { const c = cur(); PS.q = PS.orig; PS.i = Math.max(0, PS.q.findIndex(x => x.id === c.id)); PS.orig = null; }
  renderPlayer();
};
$('#rep').onclick = () => { PS.repeat = (PS.repeat + 1) % 3; renderPlayer(); toast(['Repeat off', 'Repeat all', 'Repeat one'][PS.repeat], 1200); };
$('#npLike').onclick = () => toggleLike(cur());
$('#npDl').onclick = () => { const t = cur(); if (!t) return; if (String(t.id).startsWith('local:')) { toast('Already on your device'); return; } if (DLX[t.id]) { const sh = sheet(`<div class="grab"></div><h3>Downloaded</h3><button class="mi" data-k="rm">${ic('trash')}Remove download</button>`); sh.onclick = e => { if (e.target.closest('[data-k]')) { closeSheet(); removeLocal(t.id); } }; return; } download(t, 'audio'); };
$('#npShare').onclick = () => cur() && shareTrack(cur());
$('#npQueue').onclick = openQueue;
const seek = $('#seek');
seek.addEventListener('input', () => { seeking = true; const d = curDur(); $('#tCur').textContent = fmt(seek.value / 1000 * d); seek.style.setProperty('--p', seek.value / 10 + '%'); });
seek.addEventListener('change', () => { seekTo(seek.value / 1000 * curDur()); seeking = false; });
document.addEventListener('keydown', e => { if (e.target.matches('input')) return; if (e.code === 'Space') { e.preventDefault(); toggle(); } if (e.key === 'Escape') { closeSheet(); closeNP(); } });
// swipe down on the player header to close
(() => { let y0 = null; const np = $('#np'); np.addEventListener('touchstart', e => { y0 = np.scrollTop <= 0 && !e.target.closest('#seek,.np-media') ? e.touches[0].clientY : null; }, { passive: true }); np.addEventListener('touchend', e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 110) closeNP(); y0 = null; }, { passive: true }); })();

pruneCache();
// Keys never need re-entering: restore from a restore link, or from the IndexedDB copy if localStorage was cleared.
(() => {
  const m = location.hash.match(/^#restore=(.+)$/);
  if (m) {
    try { const k = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1]))))); for (const f of ['ghToken', 'country']) if (k[f]) S[f] = k[f]; saveS(); setTimeout(() => toast('Your keys are restored'), 300); } catch {}
    history.replaceState(null, '', location.pathname + '#search');
  }
})();
idb.kvGet('settings').then(saved => {
  const hasLocal = !!localStorage.getItem('echo:settings');
  if (saved && (!hasLocal || (!S.ghToken && saved.ghToken))) {
    for (const f of ['ghToken', 'country']) if (!S[f] && saved[f]) S[f] = saved[f];
    store.set('settings', S); if (cur()) loadLyrics(cur()); renderView();
  } else if (hasLocal) saveS();
}).catch(() => {});
renderView();
renderLyrics();
// sync on start, every 3 minutes, and when the app goes to the background
setTimeout(syncNow, 1500); setInterval(syncNow, 3 * 60e3);
document.addEventListener('visibilitychange', () => { if (document.hidden) syncNow(); else scheduleSync(500); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
