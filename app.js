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
    if (/^(mix|gen|gly|chart|rr|ver|map|s|mv|yt):|^(home|lastSearch|bad)$/.test(k)) { store.del(k); continue; } // left over from older versions
    if (!/^lrc:/.test(k)) continue;
    const age = /^lrc:/.test(k) ? 30 * DAY : maxAge;
    const v = store.get(k); if (!v || !v.at || Date.now() - v.at > age) store.del(k);
  }
}
const ta = document.createElement('textarea');
const decode = s => { ta.innerHTML = s; return ta.value; };
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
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
const S = Object.assign({ wifiOnly: true, preferLocal: true, mode: 'audio' }, store.get('settings', {}));
for (const k of ['cobaltUrl', 'cobaltKey', 'dlVia', 'geniusToken', 'ytKey', 'autoplay', 'ghToken', 'autoDl']) delete S[k];
// Settings are written to localStorage AND IndexedDB, and the browser is asked to keep storage persistent.
const saveS = () => { store.set('settings', S); try { idb.kvSet('settings', JSON.parse(JSON.stringify(S))).catch(() => {}); navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {} };
const META = store.get('meta', {});
let metaT; const saveMeta = () => { clearTimeout(metaT); metaT = setTimeout(() => { const use = inUse(); store.set('meta', Object.fromEntries(Object.entries(META).filter(([id, t]) => t && use.has(id)))); }, 400); }; // search results you didn't play or save aren't kept
const listed = () => new Set(Object.values(PL).flatMap(p => p.del ? [] : p.ids || []));
const inUse = () => new Set([...Object.keys(DLX), ...listed(), ...PS.q.map(t => t.id)]);
const PL = store.get('pl', {});                 // playlists
const DLX = store.get('dlx', {});               // downloads index {id:{audio:size,video:size}}

/* ───────────────────────── track metadata ───────────────────────── */
// No pictures anywhere: a song is its title, its maker and its length.
const by = t => [t.artist, t.dur ? fmt(t.dur) : ''].filter(Boolean).join(' · ');
function cleanChannel(c) { return String(c || '').replace(/\s*-\s*Topic$/i, '').replace(/\s*VEVO$/i, '').replace(/\s+(Official|Music|Official Channel)$/i, '').trim(); }
function parseTitle(raw, ch) {
  let artist = cleanChannel(ch);
  let s = decode(String(raw || ''));
  s = s.replace(/\s*[\(\[【][^\)\]】]*(official|video|audio|lyric|visuali[sz]er|4k|\bhd\b|\bhq\b|remaster|\bmv\b|m\/v|full song|explicit|clip)[^\)\]】]*[\)\]】]/gi, '');
  s = s.replace(/\s*\|.*$/, '').replace(/\s*#\S+/g, '').trim();
  const quoted = s.match(/^[^"“]{0,14}["“](.{2,60}?)["”]/); // "Tum Hi Ho" Aashiqui 2 Full Song With Lyrics → Tum Hi Ho
  if (quoted) return { title: quoted[1].trim(), artist: artist || 'Unknown artist' };
  s = s.replace(/^(lyrical|full (video|song|audio)|official|audio|video)\s*:\s*/i, '').replace(/\s*\b(full (video |audio )?song|full (video|audio)|(video|audio) song|with lyrics|lyrical|[48]k|hd)\b/gi, '').trim() || s;
  let title = s;
  const parts = s.split(/\s+[-–—~]\s+/);
  if (parts.length >= 2 && /^(t-?series|sony ?music|zee music|yrf|saregama|tips|aditya music|lahari|think music|speed records|eros|times music|shemaroo|venus|rajshri|ultra)/i.test(ch || '')) title = parts[0]; // labels put the song first
  else if (parts.length >= 2) {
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



/* ───────────────────────── YouTube players ───────────────────────── */
/* The player page comes from youtube-nocookie.com and is driven with messages, so no
   script from youtube.com is needed. One frame is kept for all songs. */
const YTC = 'https://www.youtube-nocookie.com';
const yt = (() => {
  let f = null, ready = false, info = {}, at = 0, last = null, hello = 0;
  const post = o => { try { f.contentWindow.postMessage(JSON.stringify(Object.assign({ id: 'echo', channel: 'widget' }, o)), YTC); } catch {} };
  const cmd = (func, ...args) => post({ event: 'command', func, args });
  const fresh = () => { info = { playerState: -1, currentTime: 0, duration: 0 }; at = Date.now(); };
  const state = n => { if (n === last) return; last = n; onYTState({ data: n }); };
  function mount(id, auto) {
    clearInterval(hello); ready = false; last = null;
    f = document.createElement('iframe'); f.allow = 'autoplay; encrypted-media; picture-in-picture'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = 'Player';
    f.src = `${YTC}/embed/${id}?` + new URLSearchParams({ enablejsapi: 1, autoplay: auto ? 1 : 0, playsinline: 1, controls: 0, rel: 0, iv_load_policy: 3, fs: 0, disablekb: 1, origin: location.origin });
    $('#yt').replaceChildren(f);
    hello = setInterval(() => post({ event: 'listening' }), 250); // until it answers
  }
  window.addEventListener('message', e => {
    if (e.origin !== YTC || !f || e.source !== f.contentWindow) return;
    let m; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (!ready) { ready = true; clearInterval(hello); for (const n of ['onStateChange', 'onError']) cmd('addEventListener', n); }
    if (m.event === 'onError') onYTError({ data: +m.info });
    else if (m.event === 'onStateChange') { info.playerState = +m.info; state(+m.info); }
    else if ((m.event === 'infoDelivery' || m.event === 'initialDelivery') && m.info) {
      const { playerState, currentTime, duration } = m.info;
      if (currentTime != null) { info.currentTime = currentTime; at = Date.now(); }
      if (duration) info.duration = duration;
      if (playerState != null) { info.playerState = playerState; state(playerState); }
    }
  });
  return {
    get ready() { return ready; },
    load(id, auto) { fresh(); if (ready) cmd(auto ? 'loadVideoById' : 'cueVideoById', id); else mount(id, auto); },
    playVideo: () => cmd('playVideo'), pauseVideo: () => cmd('pauseVideo'), mute: () => cmd('mute'),
    seekTo(t) { info.currentTime = t; at = Date.now(); cmd('seekTo', t, true); },
    getPlayerState: () => info.playerState,
    getDuration: () => info.duration || 0,
    getCurrentTime: () => Math.min((info.currentTime || 0) + (info.playerState === 1 ? Math.min(Date.now() - at, 1500) / 1000 : 0), info.duration || 1e9),
  };
})();
/* YouTube search, no key. The laptop answers fastest (yt-dlp); without it, the free
   Jina reader renders youtube.com/results and returns it as text. */
const parseDur = s => s ? String(s).split(':').reduce((a, b) => a * 60 + +b, 0) : 0;
async function jinaSearch(q) { const l = await jinaPage(q); return l.length ? l : jinaPage(q); } // it sometimes returns an empty page
async function jinaPage(q) {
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
  return out;
}

const laptopSearch = async q => {
  if (ONLAP) { const r = await fetch(`${HELPER}/search?q=${encodeURIComponent(q)}`); if (!r.ok) throw new Error('laptop ' + r.status); return (await r.json()).results; }
  if (!PAIR || store.get('syncErr')) throw new Error('no laptop');
  return (await Link.ask('search', { q }, 9000)).results;
};
const found = new Map(); // repeated searches are instant
async function ytSearch(q) {
  const k = q.toLowerCase(); if (found.has(k)) return found.get(k);
  let list; try { list = await Promise.any([laptopSearch(q).then(l => { if (!l.length) throw 0; return l; }), jinaSearch(q).then(l => { if (!l.length) throw 0; return l; })]); }
  catch (e) { if (e.errors && e.errors.every(x => x === 0 || x.message === 'no laptop')) return []; throw new Error('search unavailable'); }
  const ts = list.filter(v => !/^Mix\s*[-–]/.test(v.title)).map(v => Object.assign(trackFrom(v.id, v.title, v.ch), { dur: v.dur || 0, views: v.views || '' }));
  found.set(k, ts); return ts;
}

/* ───────────────────────── playback ───────────────────────── */
const lv = $('#lv');
const PS = { q: [], i: -1, ctx: '', ctxKey: '', src: null, playing: false, shuffle: false, repeat: 0, logged: false, startT: 0, orig: null, url: null };
const cur = () => PS.q[PS.i] || null;
function curTime() { if (PS.src === 'local') return lv.currentTime || 0; return yt.getCurrentTime(); }
function curDur() { if (PS.src === 'local') return isFinite(lv.duration) ? lv.duration : 0; return yt.getDuration(); }
function playQueue(tracks, i = 0, ctx = '', ctxKey = '') {
  PS.q = tracks.filter(Boolean).slice(); PS.i = Math.max(0, Math.min(i, PS.q.length - 1)); PS.ctx = ctx; PS.ctxKey = ctxKey; PS.orig = null;
  if (PS.shuffle) { const c = PS.q.splice(PS.i, 1)[0]; shuffleArr(PS.q); PS.q.unshift(c); PS.i = 0; }
  loadCur(true);
}
function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function dropCur(msg) { // this song can't be played: say so, carry on with your queue if there is one
  toast(msg, 4500); PS.q.splice(PS.i, 1);
  if (PS.i < PS.q.length) { loadCur(); return; }
  PS.i = PS.q.length - 1; pause(); PS.src = null; PS.playing = false; $('#tapHint').hidden = true; setMode('audio'); renderPlayer(); renderPP(); if (cur()) loadLyrics(cur());
}
async function loadCur(autoplay = true) {
  const t = cur(); if (!t) return;
  PS.logged = false; PS.startT = Date.now();
  $('#tapHint').hidden = true;
  const localKey = await pickLocal(t);
  if (PS.url) { URL.revokeObjectURL(PS.url); PS.url = null; }
  if (localKey) {
    yt.pauseVideo();
    const rec = await idb.get(localKey);
    if (rec) { PS.src = 'local'; PS.url = URL.createObjectURL(rec.blob); lv.src = PS.url; if (autoplay) lv.play().catch(() => toast('Tap play to start')); }
  } else if (String(t.id).startsWith('local:')) { toast('That local file is no longer on this device'); return; }
  else {
    lv.pause(); lv.removeAttribute('src'); lv.load();
    PS.src = 'yt';
    yt.load(t.id, autoplay);
    const n = PS.loads = (PS.loads || 0) + 1, mine = () => n === PS.loads && cur() === t && PS.src === 'yt';
    waitFor(() => yt.ready, 15000).then(() => autoplay && setTimeout(() => { const st = yt.getPlayerState(); if (mine() && st !== 1 && st !== 3) { $('#tapHint').hidden = false; if (!$('#np').classList.contains('open')) openNP(); setMode('video', true); } }, 3500),
      () => mine() && toast("YouTube didn't answer. Check your connection, or turn Brave Shields off for Echo", 6000));
  }
  renderPlayer(); loadLyrics(t); setMediaSession(t);
}
async function pickLocal(t) {
  const d = DLX[t.id]; if (!d) return null;
  if (!S.preferLocal && navigator.onLine && !String(t.id).startsWith('local:')) return null;
  const want = d.audio ? 'audio' : 'video';
  return d[want] ? t.id + ':' + want : null;
}
function onEnded() { if (PS.repeat === 2) { seekTo(0); play(); return; } next(false); }
// Plays what you queued (a playlist, or "Add to queue") and then stops.
function next(user = true) {
  if (PS.i < PS.q.length - 1) { PS.i++; loadCur(); }
  else if (PS.repeat === 1 && PS.q.length) { PS.i = 0; loadCur(); }
  else if (user) toast('That was the last song in your queue', 1600);
}
function prev() { if (curTime() > 3 || PS.i === 0) seekTo(0); else { PS.i--; loadCur(); } }
function play() { if (!PS.src) { if (cur()) loadCur(); } else if (PS.src === 'local') lv.play().catch(() => {}); else yt.playVideo(); }
function pause() { if (PS.src === 'local') lv.pause(); else yt.pauseVideo(); }
function toggle() { if (!cur()) return; PS.playing ? pause() : play(); }
function seekTo(s) { if (PS.src === 'local') lv.currentTime = s; else yt.seekTo(s); }
function onYTState(e) {
  if (PS.src !== 'yt') return;
  if (e.data === 1) {
    PS.playing = true; $('#tapHint').hidden = true;
  }
  else if (e.data === 2 || e.data === -1 || e.data === 5) PS.playing = false;
  else if (e.data === 0) { PS.playing = false; onEnded(); }
  renderPP();
}
function onYTError(e) {
  if (PS.src !== 'yt') return;
  const t = cur(); if (!t) return;
  dropCur(e.data === 101 || e.data === 150 ? `YouTube doesn't let “${t.title}” play here. Use ⋯ → Download, or pick another one` : `“${t.title}” isn't available on YouTube. Pick another one`);
}
lv.addEventListener('playing', () => { PS.playing = true; renderPP(); });
lv.addEventListener('pause', () => { PS.playing = false; renderPP(); });
lv.addEventListener('ended', () => { PS.playing = false; onEnded(); });


/* media session (lock screen / headphone controls) */
function setMediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: PS.ctx || 'Echo' });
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

    if ('mediaSession' in navigator && d && PS.playing) try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(c, d), playbackRate: 1 }); } catch {}
    if (PS.src === 'yt' && yt.ready) { const st = yt.getPlayerState(), pl = st === 1 || st === 3; if (pl !== PS.playing) { PS.playing = pl; renderPP(); } }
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
function renderPlayer() {
  const t = cur(); $('#mini').hidden = !t; if (!t) return;
  $('#miniTitle').textContent = t.title; $('#miniArtist').textContent = t.artist;
  $('#npTitle').textContent = t.title; $('#npArtist').textContent = t.artist;
  $('#npCtx').textContent = PS.ctx || 'Echo';
  $('#np').classList.toggle('local', PS.src === 'local');
  $('#shuf').classList.toggle('on', PS.shuffle);
  $('#rep').classList.toggle('on', PS.repeat > 0); $('#rep').classList.toggle('one', PS.repeat === 2);
  const d = DLX[t.id]; $('#npDl').innerHTML = ic(d ? 'dlDone' : 'dl'); $('#npDl').classList.toggle('on', !!d);
  renderPP(); setMode(S.mode);
}
function setMode(m, temp) {
  if (!temp) m = 'audio';   // audio-only app; video is shown only briefly when a phone needs one tap on the player to start
  $('#np').classList.toggle('video', m === 'video');

}
function openNP() { const np = $('#np'); if (np.classList.contains('open')) return; np.classList.add('open'); np.setAttribute('aria-hidden', 'false'); history.pushState({ np: 1 }, ''); }
function closeNP(fromPop) { const np = $('#np'); if (!np.classList.contains('open')) return; np.classList.remove('open'); np.setAttribute('aria-hidden', 'true'); if (!fromPop && history.state && history.state.np) history.back(); }
/* ───────────────────────── lyrics ─────────────────────────
   From lrclib.net (free, no key): time-synced lines that follow the song when
   available (tap a line to jump there), plain lyrics otherwise. */
const LY = { id: null, synced: null, plain: null, status: 'loading' };
const cleanForSearch = s => String(s).replace(/\s*[\(\[].*?[\)\]]/g, '').replace(/^(lyrical|full (video|song|audio)|official)\s*:\s*/i, '').replace(/\s+(ft|feat|featuring)\.?\s.*$/i, '').replace(/["“”]/g, '').trim();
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
  // the uploader is often a label ("T-Series"), so fall back to the title alone and let the length decide
  const ok = x => (x.syncedLyrics || x.plainLyrics) && norm(x.trackName).includes(norm(title)), gap = x => Math.abs((x.duration || 0) - t.dur);
  for (const q of [title + ' ' + artist, title]) {
    if (j && (j.syncedLyrics || j.plainLyrics)) break;
    const r = await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(q)), arr = (r.ok ? await r.json() : []).filter(ok);
    const near = t.dur ? arr.filter(x => gap(x) <= 12).sort((a, b) => !!b.syncedLyrics - !!a.syncedLyrics || gap(a) - gap(b)) : [];
    j = near[0] || (q === title ? null : arr.find(x => x.syncedLyrics) || arr[0]) || null;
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
   No account and no token. The laptop service (echo_laptop.py) keeps the shared
   copy of playlists and the list of songs to download. Echo in the laptop's own browser talks to
   it directly; the phone is paired once by typing a short code shown in the
   laptop's settings, and then uses link.js. The pairing key stays in the page's
   address after the #, which is never sent to any server, so a home-screen icon
   or bookmark keeps working even if the browser wipes Echo's saved data. */
const DLW = store.get('dlw', {});                     // songs you asked to download: id -> [1 wanted / 0 removed, time]
const wantDl = id => !!(DLW[id] && DLW[id][0]);
const setDl = (id, on) => { DLW[id] = [on ? 1 : 0, Date.now()]; store.set('dlw', DLW); };
let PAIR = store.get('pair', ''), LAP = store.get('lap', { name: '', files: [] });
const ONLAP_PAGE = location.port === '8977';
let ONLAP = ONLAP_PAGE;                                    // this browser runs on the laptop itself
let syncT = null, syncing = null;
const KEY = /~([\w-]{43})$/;
(() => { const m = location.hash.match(KEY); if (m && m[1] !== PAIR) { PAIR = m[1]; store.set('pair', PAIR); LAP = { name: '', files: [] }; } })();
function keepKey() { // the key stays in the address, and in the icon made by "Add to Home screen"
  if (!PAIR) return;
  Link.use(PAIR);
  if (!KEY.test(location.hash)) history.replaceState(history.state, '', (location.hash || '#search') + '~' + PAIR);
  if (!keepKey.done) {
    keepKey.done = true; const base = location.origin + location.pathname;
    fetch('manifest.webmanifest').then(r => r.json()).then(m => {
      m.id = base; m.start_url = base + '#search~' + PAIR; m.scope = base; m.icons.forEach(i => { i.src = base + i.src; });
      $('link[rel=manifest]').href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }));
    }).catch(() => {});
  }
}
function scheduleSync(ms = 4000) { clearTimeout(syncT); syncT = setTimeout(syncNow, ms); }
async function line_() { // how to reach the shared copy from here
  ONLAP = await onLaptop();
  const http = async body => { const r = await fetch(HELPER + '/state', body ? { method: 'POST', body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error('laptop service ' + r.status); return r.json(); };
  if (ONLAP) return { get: () => http(), put: b => http(b) };
  return PAIR ? { get: () => Link.ask('get'), put: b => Link.ask('put', b) } : null;
}
function syncNow() {
  return syncing || (syncing = (async () => {
    const L = await line_(); if (!L) return;
    for (let tries = 0; ; tries++) {
      const got = await L.get(), R = got.state || {};
      const changed = merge(R);
      LAP = { name: got.name || 'laptop', files: got.files || [], failed: got.failed || [] }; store.set('lap', LAP);
      if (!changed) break;
      const r = await L.put({ base: got.rev, state: R });
      if (!r.conflict) break;                        // another device wrote in between: take its changes first
      if (tries > 3) throw new Error('busy');
    }
    store.set('lastSync', Date.now()); store.del('syncErr');
    copyDownloads();
  })().catch(e => { store.set('syncErr', e.message); }).finally(() => { syncing = null; if (route().name === 'library') renderView(); }));
}
// Merges the shared copy R into this device and this device into R. → did R change?
function merge(R) {
    const before = JSON.stringify(R);
    // downloads: the newest choice wins on every device
    R.dl = R.dl || {};
    for (const [id, v] of Object.entries(R.dl)) if (!DLW[id] || v[1] > DLW[id][1]) DLW[id] = v;
    store.set('dlw', DLW); R.dl = DLW;
    for (const id of Object.keys(DLX)) if (!wantDl(id)) dropLocal(id);
    // playlists: newest version of each wins (deleted ones are kept as a marker)
    for (const [id, pl] of Object.entries(R.pl || {})) if (!PL[id] || (pl.at || 0) > (PL[id].at || 0)) PL[id] = pl;
    store.set('pl', PL); R.pl = PL;
    // song names so the other device can show them
    R.meta = R.meta || {};
    for (const [id, m] of Object.entries(R.meta)) if (!META[id]) META[id] = { id, title: m[0], artist: m[1], art: m[2] || undefined, album: m[3] || '', dur: m[4] || 0, fixed: true };
    for (const id of new Set([...listed(), ...Object.keys(DLW).filter(wantDl)])) {
      const m = META[id]; if (m && m.title && !String(id).startsWith('local:') && (!R.meta[id] || (!R.meta[id][4] && m.dur))) R.meta[id] = [m.title, m.artist || '', m.art || '', m.album || '', Math.round(m.dur || 0)];
    }
    saveMeta();
    R.v = 3;
    return JSON.stringify(R) !== before;
}
const onWifi = () => { const c = navigator.connection; return !c || !c.type || c.type === 'wifi' || c.type === 'ethernet'; };
const missing = () => Object.keys(DLW).filter(i => wantDl(i) && !DLX[i]);
let again = null;
function copyDownloads() { // only songs you asked for
  for (const id of missing()) if (LAP.failed.includes(id)) { setDl(id, 0); toast(`“${(META[id] || {}).title || 'That song'}” can't be downloaded. Try another upload`, 5000); scheduleSync(); }
  const left = missing(); if (!left.length) return;
  if (ONLAP || !S.wifiOnly || onWifi()) left.filter(i => LAP.files.includes(i)).forEach(i => queueDl(META[i] || { id: i, title: 'Song', artist: '' }));
  clearTimeout(again); again = setTimeout(syncNow, 15000); // the laptop is still downloading some
}

/* ───────────────────────── downloads ─────────────────────────
   The laptop service downloads songs as MP3 (yt-dlp). This device copies them
   into its own storage: directly on the laptop, over Wi-Fi on the phone. */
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
const HELPER = location.port === '8977' ? location.origin : 'http://127.0.0.1:8977'; // the laptop's own copy of Echo, or the live site
async function onLaptop() {
  if (/Android|iPhone|iPad/i.test(navigator.userAgent)) return false;
  try { const c = new AbortController(); setTimeout(() => c.abort(), 1500); const r = await fetch(HELPER + '/ping', { signal: c.signal }); return r.ok && !!(await r.json()).laptop; } catch { return false; }
}
async function fetchSong(id, onProgress) {
  if (!ONLAP) return Link.song(id, onProgress);
  const r = await fetch(`${HELPER}/download?id=${encodeURIComponent(id)}&kind=audio`);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'laptop service ' + r.status);
  return r.blob();
}
// Nothing is downloaded unless you ask: ⋯ → Download, the arrow in the player, or a playlist's download button.
async function download(t) {
  if (!ONLAP) ONLAP = await onLaptop();
  if (!ONLAP && !PAIR) { connectHelp(); return; }
  if (!listed().has(t.id)) { addToPlaylist(t, () => download(t)); return; } // downloads live in your playlists
  await downloadAll([t]);
}
async function downloadAll(ts) {
  if (!ONLAP) ONLAP = await onLaptop();
  if (!ONLAP && !PAIR) { connectHelp(); return; }
  const todo = ts.filter(t => !DLX[t.id] && !String(t.id).startsWith('local:')); if (!todo.length) { toast('Already downloaded'); return; }
  todo.forEach(t => { if (!META[t.id]) META[t.id] = t; setDl(t.id, 1); }); saveMeta();
  const name = todo.length === 1 ? `“${todo[0].title}”` : todo.length + ' songs';
  toast(`Downloading ${name}…`, 4000); await syncNow();
  if (store.get('syncErr')) toast(`${name} will download when your laptop is on`, 4500);
}
const dlQ = []; let dlBusy = false;
function queueDl(t) {
  if (!t || DLX[t.id] || !wantDl(t.id) || String(t.id).startsWith('local:') || dlQ.some(x => x.id === t.id)) return false;
  dlQ.push(t); runDl(); return true;
}
async function runDl() {
  if (dlBusy) return; dlBusy = true; let got = 0, fails = 0;
  try {
    while (dlQ.length && fails < 2) {
      const t = dlQ.shift(); if (DLX[t.id] || !wantDl(t.id)) continue;
      try { await saveLocal(t, 'audio', await fetchSong(t.id)); got++; fails = 0; store.del('copyErr'); } catch (e) { fails++; store.set('copyErr', e.message); }
    }
  } finally { dlQ.length = 0; dlBusy = false; if (got) { toast(got === 1 ? 'Downloaded. Plays offline now' : got + ' songs downloaded. They play offline now'); if (route().name === 'list') renderView(); } }
}
function connectHelp() {
  const s = sheet(`<div class="grab"></div><h3>Connect to your laptop</h3>
    <p class="muted small">On the laptop, open the <b>Echo</b> icon on the desktop and tap ⚙. Type the code you see there:</p>
    <form id="cf"><input class="code" id="cc" maxlength="9" placeholder="ABCD 2345" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Code from your laptop"><div class="bar"><button class="btn acc" id="cb">Connect</button></div></form><p class="help" id="ce" role="status"></p>`);
  $('#cf', s).onsubmit = async e => {
    e.preventDefault(); const b = $('#cb', s), msg = $('#ce', s), code = $('#cc', s).value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 8) { msg.textContent = 'The code has 8 letters and numbers.'; return; }
    b.disabled = true; msg.textContent = 'Connecting…';
    try { PAIR = await Link.pair(code); }
    catch (x) { b.disabled = false; msg.textContent = x.message === 'used' ? 'That code was already used. Reopen ⚙ on the laptop for a new one.' : 'No answer. Check the code, that the laptop is on, and that it shows this code right now.'; return; }
    store.set('pair', PAIR); LAP = { name: '', files: [], failed: [] }; keepKey(); await syncNow(); renderView();
    sheet(`<div class="grab"></div><h3>✓ Connected</h3><p class="muted">In Brave's menu, tap <b>Add to Home screen</b> and open Echo from that icon. It stays connected even if Brave clears its data.</p>`);
  };
}
async function showPairing(box) {
  const { code } = await (await fetch(HELPER + '/pair')).json();
  box.innerHTML = `<div class="code">${esc(code.slice(0, 4))} ${esc(code.slice(4))}</div><p class="help">To connect your phone, open Echo on it, go to ⚙ → <b>Connect</b> and type this code. It works once, for 10 minutes.</p>`;
}
async function saveLocal(t, kind, blob) {
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
  await idb.put({ key: t.id + ':' + kind, id: t.id, kind, blob, size: blob.size, at: Date.now() });
  DLX[t.id] = Object.assign(DLX[t.id] || {}, { [kind]: blob.size, at: Date.now() }); store.set('dlx', DLX);
  if (!META[t.id]) { META[t.id] = t; saveMeta(); }
  if (cur() && cur().id === t.id) renderPlayer();
}
function dropLocal(id) { for (const k of ['audio', 'video']) idb.del(id + ':' + k).catch(() => {}); delete DLX[id]; store.set('dlx', DLX); if (cur() && cur().id === id) renderPlayer(); }
function removeLocal(id) { setDl(id, 0); dropLocal(id); scheduleSync(); toast('Removed download'); renderView(); }
// a song that's in none of your playlists any more doesn't keep its download
function tidy(ids) { const keep = listed(); ids.forEach(id => { if (!keep.has(id) && (DLX[id] || wantDl(id))) { setDl(id, 0); dropLocal(id); } }); }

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
    <div class="sh-head"><div><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></div></div>
    <button class="mi" data-a="pl">${ic('plus')}Add to playlist</button>
    ${opts.plId ? `<button class="mi" data-a="rmpl">${ic('x')}Remove from this playlist</button>` : ''}
    <button class="mi" data-a="next">${ic('next2')}Play next</button>
    <button class="mi" data-a="queue">${ic('queue')}Add to queue</button>
    ${DLX[t.id] ? '' : `<button class="mi" data-a="dla">${ic('dl')}Download</button>`}
    ${DLX[t.id] ? `<button class="mi" data-a="rmdl">${ic('trash')}Remove download</button>` : ''}
    ${String(t.id).startsWith('local:') ? '' : `<button class="mi" data-a="share">${ic('share')}Share</button><a class="mi" href="https://www.youtube.com/watch?v=${esc(t.id)}" target="_blank" rel="noopener">${ic('yt')}Open on YouTube</a>`}`);
  s.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; closeSheet();
    if (a === 'pl') addToPlaylist(t);
    else if (a === 'rmpl') { const p = PL[opts.plId]; p.ids = p.ids.filter(x => x !== t.id); p.at = Date.now(); store.set('pl', PL); tidy([t.id]); scheduleSync(); renderView(); }
    else if (a === 'next') { if (!cur()) playQueue([t], 0, 'Queue'); else { PS.q.splice(PS.i + 1, 0, t); toast('Playing next'); } }
    else if (a === 'queue') { if (!cur()) playQueue([t], 0, 'Queue'); else { PS.q.push(t); toast('Added to queue'); } }
    else if (a === 'dla') download(t);
    else if (a === 'rmdl') removeLocal(t.id);
    else if (a === 'share') shareTrack(t);
  };
}
function shareTrack(t) { const url = 'https://www.youtube.com/watch?v=' + t.id; if (navigator.share) navigator.share({ title: t.title + ' — ' + t.artist, url }).catch(() => {}); else navigator.clipboard.writeText(url).then(() => toast('Link copied')); }
function addToPlaylist(t, then) {
  const items = Object.entries(PL).filter(([, p]) => !p.del).sort((a, b) => b[1].at - a[1].at);
  const s = sheet(`<div class="grab"></div><h3>${then ? 'Download into which playlist?' : 'Add to playlist'}</h3><button class="mi" data-new="1">${ic('plus')}New playlist</button>` + items.map(([id, p]) => `<button class="mi" data-id="${esc(id)}">${ic('music')}${esc(p.name)} <span class="muted small">· ${p.ids.length}</span></button>`).join(''));
  s.onclick = e => {
    const b = e.target.closest('button'); if (!b) return; META[t.id] = META[t.id] || t;
    if (b.dataset.new) { const n = prompt('Playlist name', 'My playlist #' + (items.length + 1)); if (!n) return; const id = 'p' + Date.now().toString(36); PL[id] = { name: n, ids: [t.id], at: Date.now() }; store.set('pl', PL); scheduleSync(); closeSheet(); toast('Added to ' + n); saveMeta(); if (then) then(); }
    else if (b.dataset.id) { const p = PL[b.dataset.id]; if (!p.ids.includes(t.id)) p.ids.push(t.id); p.at = Date.now(); store.set('pl', PL); scheduleSync(); closeSheet(); toast('Added to ' + p.name); saveMeta(); if (then) then(); }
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
    PS.q.slice(PS.i + 1).map((x, k) => `<div class="row" data-qi="${PS.i + 1 + k}"><div class="rm"><b>${esc(x.title)}</b><span>${esc(by(x))}</span></div><button class="ib" data-rm="${PS.i + 1 + k}" aria-label="Remove">${ic('x')}</button></div>`).join('') +
    (PS.q.length - PS.i - 1 === 0 ? '<p class="muted small">Nothing queued. Use ⋯ → Add to queue on any song.</p>' : '');
}

/* ───────────────────────── settings ───────────────────────── */
function openSettings() {
  const s = sheet(`<div class="grab"></div><h3>Settings</h3>
    <label>Your laptop</label>
    <div class="help" id="lapSt">Checking…</div><div id="pairBox"></div>
    <div class="tog"><span>Copy songs from the laptop only on Wi-Fi</span><input type="checkbox" id="sWifi" ${S.wifiOnly ? 'checked' : ''}></div>
    <div class="tog"><span>Play downloaded copy when available (works offline and in background)</span><input type="checkbox" id="sLoc" ${S.preferLocal ? 'checked' : ''}></div>
    <div class="bar"><button class="btn acc" id="sSave">Save</button><button class="btn ghost" id="sExp">Back up data</button><label class="btn ghost" style="margin:0;color:var(--tx)">Restore<input type="file" id="sImp" accept="application/json" hidden></label></div>
    
    <p class="help" style="margin-top:18px">Your playlists and music stay on your own devices. Echo is not affiliated with YouTube or Spotify.</p>`);
  const status = () => { const st = $('#lapSt'), last = store.get('lastSync'), err = store.get('syncErr'), ce = store.get('copyErr'); if (!st) return;
    const left = missing().length;
    st.innerHTML = ONLAP ? `✓ This is your laptop. Downloads are saved to Music/Echo.` : !PAIR ? 'Not connected. <button class="btn acc" id="howC">Connect</button>'
      : (err ? `Laptop not reachable right now (${esc(err)}). ` : '✓ Connected. ') + (last ? 'Last synced ' + new Date(last).toLocaleString() + '. ' : '') + (left ? left + (left === 1 ? ' song' : ' songs') + ' still downloading' + (ce ? ' (' + esc(ce) + ')' : '') + '.' : 'All your downloads are on this phone.');
    const h = $('#howC'); if (h) h.onclick = e => { e.preventDefault(); connectHelp(); }; };
  status(); onLaptop().then(ok => { ONLAP = ok; status(); const b = $('#pairBox'); if (ok && b) showPairing(b).catch(() => { b.innerHTML = '<p class="help">Couldn’t get a code. Restart the laptop and try again.</p>'; }); else if (PAIR) syncNow().then(status); });
  $('#sSave', s).onclick = () => {
    S.wifiOnly = $('#sWifi').checked;
    S.preferLocal = $('#sLoc').checked; saveS(); closeSheet(); toast('Saved'); renderView();
  };
  $('#sExp', s).onclick = () => {
    const data = {}; for (const k of store.keys()) if (!/^(yt|lrc):/.test(k)) data[k] = store.get(k);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = 'echo-backup-' + dayKey() + '.json'; a.click();
  };
  $('#sImp', s).onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); for (const [k, v] of Object.entries(d)) store.set(k, v); toast('Restored — reloading'); setTimeout(() => location.reload(), 800); } catch { toast('That file is not an Echo backup'); } };
}

/* ───────────────────────── views ───────────────────────── */
const route = () => { const h = decodeURIComponent(location.hash.replace(KEY, '').slice(1)) || 'search'; const [name, ...rest] = h.split('/'); return { name, arg: rest.join('/') }; };
const go = h => { if (location.hash.replace(KEY, '') === '#' + h) renderView(); else location.hash = h; };
window.addEventListener('hashchange', () => { closeSheet(); renderView(); });
window.addEventListener('popstate', () => { if ($('#np').classList.contains('open') && !(history.state && history.state.np)) closeNP(true); });
const V = $('#view');
function rowHTML(t, i, noMenu) {
  const d = DLX[t.id];
  return `<div class="row${cur() && cur().id === t.id ? ' cur' : ''}" data-id="${esc(t.id)}" data-i="${i}"><div class="rm"><b>${esc(t.title)}</b><span>${d ? ic('dlDone') : ''}${esc(by(t))}</span></div>${noMenu ? '' : `<button class="ib" data-menu="${i}" aria-label="More">${ic('more')}</button>`}</div>`;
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
    <div class="sbox"><form id="sf">${ic('search')}<input id="sq" type="search" enterkeyhint="search" placeholder="Search YouTube" value="${esc(q)}" autocomplete="off"></form></div>
    <div id="sr"></div>`;
  $('#gear').onclick = openSettings;
  const inp = $('#sq'), sr = $('#sr');
  const idle = () => {
    sr.innerHTML = recentQ.length ? `<h3 class="sh">Recent searches</h3><div class="recent-q">${recentQ.map(x => `<button class="chip" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>`
      : '<p class="empty">Search, then tap the one you want. It plays as audio.</p>';
  };
  // songs you already have: shown while you type, and offline
  const mine = s => { const w = s.split(/\s+/).map(norm).filter(Boolean); return w.length ? [...new Set([...Object.keys(DLX), ...listed()])].map(i => META[i]).filter(t => t && t.title && w.every(x => norm(t.title + ' ' + t.artist).includes(x))).slice(0, 5) : []; };
  const pick = t => rowHTML({ ...t, title: t.raw || t.title, artist: t.ch || t.artist }, '@').replace('class="row', 'class="row pick');
  let tok = 0;
  const lib = s => { const loc = mine(s); sr.innerHTML = (loc.length ? `<h3 class="sh">In your library</h3><div id="srl">${loc.map((t, i) => rowHTML(t, i)).join('')}</div>` : '') + '<div id="sra"></div>'; if (loc.length) bindRows($('#srl'), loc, 'Search', '', { single: true }); };
  const show = async s => {
    const my = ++tok; lib(s); $('#sra').innerHTML = '<p class="muted small" style="margin-top:16px">Searching YouTube…</p>';
    store.set('recentQ', [s, ...recentQ.filter(x => x.toLowerCase() !== s.toLowerCase())].slice(0, 10));
    let ts; try { ts = await ytSearch(s); } catch { if (my === tok) $('#sra').innerHTML = '<p class="empty">YouTube search didn’t answer. Wait a moment and try again.</p>'; return; }
    if (my !== tok) return; const el = $('#sra');
    el.innerHTML = ts.length ? '<h3 class="sh">YouTube</h3>' + ts.map((t, i) => pick(t).replace(/="@"/g, `="${i}"`)).join('') : '<p class="empty">Nothing found.</p>';
    bindRows(el, ts, 'Search', '', { single: true });
  };
  inp.oninput = () => { tok++; const s = inp.value.trim(); s ? lib(s) : idle(); };
  $('#sf').onsubmit = e => { e.preventDefault(); inp.blur(); const s = inp.value.trim(); if (s) { history.replaceState(null, '', '#search/' + encodeURIComponent(s)); keepKey(); show(s); } };
  sr.addEventListener('click', e => { const c = e.target.closest('[data-q]'); if (c) { inp.value = c.dataset.q; $('#sf').requestSubmit(); } });
  if (q) show(q); else idle();
}
function viewLibrary() {
  const pls = Object.entries(PL).filter(([, p]) => !p.del).sort((a, b) => b[1].at - a[1].at);
  V.innerHTML = `<div class="top"><h1>Playlists</h1><div><button class="ib" id="lNew" aria-label="New playlist">${ic('plus')}</button><button class="ib" id="gear" aria-label="Settings">${ic('gear')}</button></div></div>
    <div id="ll">
    ${pls.map(([id, p]) => `<div class="row" data-go="list/pl:${esc(id)}"><div class="cov pl-cov">${ic('music')}</div><div class="rm"><b>${esc(p.name)}</b><span>${count(p.ids)}${p.ids.length && p.ids.every(i => DLX[i]) ? ' · downloaded' : ''}</span></div></div>`).join('') || '<p class="empty">No playlists yet. Tap + to make one.</p>'}
    </div>${!PAIR && !ONLAP ? `<button class="note" id="lcon" style="width:100%;text-align:left"><b>Connect to your laptop</b><br>For downloads and sync. Once, no account.</button>` : ''}`;
  const lc = $('#lcon'); if (lc) lc.onclick = connectHelp;
  $('#gear').onclick = openSettings;
  $('#lNew').onclick = () => { const n = prompt('Playlist name', 'My playlist #' + (pls.length + 1)); if (!n) return; const id = 'p' + Date.now().toString(36); PL[id] = { name: n, ids: [], at: Date.now() }; store.set('pl', PL); scheduleSync(); go('list/pl:' + id); };
  $('#ll').onclick = e => { const r = e.target.closest('[data-go]'); if (r) go(r.dataset.go); };
}
const count = ids => ids.length + (ids.length === 1 ? ' song' : ' songs');
async function resolveList(key) {
  if (key.startsWith('pl:')) { const p = PL[key.slice(3)]; return p && !p.del ? { title: p.name, sub: count(p.ids), ids: p.ids.slice(), plId: key.slice(3) } : null; }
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
  const cover = `<div class="pl-cov">${ic('music')}</div>`;
  V.innerHTML = `<div class="lh" style="--hc:${esc(L.hc || '#3a3a3a')}"><button class="ib back" id="bk">${ic('back')}</button><div class="bigcov">${cover}</div>
    <div class="lh-info"><h2>${esc(L.title)}</h2><p>${esc(L.sub || '')}</p></div>
    <div class="lh-act">${tracks.length ? `<button class="ib${tracks.every(t => DLX[t.id]) ? ' on' : ''}" id="dlAll" aria-label="Download playlist">${ic(tracks.every(t => DLX[t.id]) ? 'dlDone' : 'dl')}</button>` : ''}${L.plId ? `<button class="ib" id="plDel" aria-label="Delete playlist">${ic('trash')}</button>` : ''}<span class="sp"></span>
      <button class="ib${PS.shuffle ? ' on' : ''}" id="lShuf" aria-label="Shuffle">${ic('shuffle')}</button><button class="playbig" id="lPlay" aria-label="Play">${ic('play')}</button></div></div>
    <div id="lt">${tracks.length ? tracks.map((t, i) => rowHTML(t, i)).join('') : `<p class="empty">${L.plId ? 'Empty playlist — add songs with ⋯ → Add to playlist.' : 'Nothing here yet.'}</p>`}</div>`;
  $('#bk').onclick = () => history.length > 1 ? history.back() : go('library');
  $('#lPlay').onclick = () => tracks.length && playQueue(tracks, 0, L.title, key);
  $('#lShuf').onclick = () => { PS.shuffle = !PS.shuffle; $('#lShuf').classList.toggle('on', PS.shuffle); renderPlayer(); if (PS.shuffle && tracks.length) playQueue(tracks, Math.floor(Math.random() * tracks.length), L.title, key); };
  bindRows($('#lt'), tracks, L.title, key, { plId: L.plId });
  const da = $('#dlAll'); if (da) da.onclick = () => downloadAll(tracks);
  const pd = $('#plDel'); if (pd) pd.onclick = () => { if (confirm('Delete “' + L.title + '”?')) { PL[L.plId] = { name: L.title, ids: [], at: Date.now(), del: true }; store.set('pl', PL); tidy(L.ids); scheduleSync(); go('library'); } };
}
function renderView() {
  keepKey();
  const r = route();
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (r.name === 'list' || r.name === 'library' ? 'library' : 'search')));
  V.onclick = null; scrollTo(0, 0);
  if (r.name === 'library') viewLibrary();
  else if (r.name === 'list' && r.arg) viewList(r.arg);
  else viewSearch(r.name === 'search' ? r.arg : '');
}

/* ───────────────────────── wiring ───────────────────────── */
$('#tabs').innerHTML = `<a href="#search" data-tab="search">${ic('search')}Search</a><a href="#library" data-tab="library">${ic('lib')}Playlists</a>`;
$('#npAdd').innerHTML = $('#miniAdd').innerHTML = ic('plus'); $('#npCover').innerHTML = ic('music'); $('#npClose').innerHTML = ic('down'); $('#npMore').innerHTML = ic('more');
$('#prev').innerHTML = ic('prev'); $('#next').innerHTML = ic('next'); $('#shuf').innerHTML = ic('shuffle'); $('#rep').innerHTML = ic('repeat');
$('#npShare').innerHTML = ic('share'); $('#npQueue').innerHTML = ic('queue'); $('#npDl').innerHTML = ic('dl');
$('#mini').onclick = e => { if (e.target.closest('#miniPP')) { toggle(); return; } if (e.target.closest('#miniAdd')) { if (cur()) addToPlaylist(cur()); return; } openNP(); };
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
$('#npAdd').onclick = () => cur() && addToPlaylist(cur());
$('#npDl').onclick = () => { const t = cur(); if (!t) return; if (String(t.id).startsWith('local:')) { toast('Already on your device'); return; } if (DLX[t.id]) { const sh = sheet(`<div class="grab"></div><h3>Downloaded</h3><button class="mi" data-k="rm">${ic('trash')}Remove download</button>`); sh.onclick = e => { if (e.target.closest('[data-k]')) { closeSheet(); removeLocal(t.id); } }; return; } download(t); };
$('#npShare').onclick = () => cur() && shareTrack(cur());
$('#npQueue').onclick = openQueue;
const seek = $('#seek');
seek.addEventListener('input', () => { seeking = true; const d = curDur(); $('#tCur').textContent = fmt(seek.value / 1000 * d); seek.style.setProperty('--p', seek.value / 10 + '%'); });
seek.addEventListener('change', () => { seekTo(seek.value / 1000 * curDur()); seeking = false; });
document.addEventListener('keydown', e => { if (e.target.matches('input')) return; if (e.code === 'Space') { e.preventDefault(); toggle(); } if (e.key === 'Escape') { closeSheet(); closeNP(); } });
// swipe down on the player header to close
(() => { let y0 = null; const np = $('#np'); np.addEventListener('touchstart', e => { y0 = np.scrollTop <= 0 && !e.target.closest('#seek,.np-media') ? e.touches[0].clientY : null; }, { passive: true }); np.addEventListener('touchend', e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 110) closeNP(); y0 = null; }, { passive: true }); })();

pruneCache();
if (!store.get('v3')) { // older versions liked, logged and downloaded on their own: start clean, keep playlists
  for (const k of ['likes', 'likeTs', 'ev', 'recent', 'swaps', 'dlReq', 'noKeep', 'dlx', 'lap']) store.del(k);
  for (const id of Object.keys(DLX)) delete DLX[id]; idb.all().then(l => l.forEach(x => idb.del(x.key))).catch(() => {}); LAP = { name: '', files: [], failed: [] }; store.set('v3', 1);
}
LAP.failed = LAP.failed || [];
idb.kvGet('settings').then(saved => { if (saved && !localStorage.getItem('echo:settings')) { Object.assign(S, saved); delete S.ghToken; } saveS(); }).catch(() => {});
for (const k of ['syncGist', 'inboxStore', 'laptop', 'helperSeen', 'pullNoted']) store.del(k);
renderView();
renderLyrics();
// sync on start, every 3 minutes while open, and when you come back to the app
if (ONLAP_PAGE && location.hash === '#connect') { history.replaceState(null, '', '#library'); renderView(); setTimeout(openSettings, 300); }
setTimeout(syncNow, 800); setInterval(() => { if (!document.hidden || PS.playing) syncNow(); }, 3 * 60e3);
document.addEventListener('visibilitychange', () => scheduleSync(document.hidden ? 0 : 500));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
