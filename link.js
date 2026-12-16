/* Echo — the phone's line to the laptop. No accounts, no tokens.
   Both devices share one random pairing key. Small messages (playlists,
   searches) go through a public MQTT relay, encrypted with AES-256-GCM, so the
   relay can't read them. Songs come straight from the laptop over WebRTC.
   The laptop's half is echo_laptop.py. */
'use strict';
const Link = (() => {
  const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const PART = 40000, te = new TextEncoder(), td = new TextDecoder();
  const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(16).padStart(2, '0')).join('');
  const join = list => { const out = new Uint8Array(list.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of list) { out.set(a, o); o += a.length; } return out; };
  const pipe = async (data, s) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(s)).arrayBuffer());
  const sha = async (tag, raw) => new Uint8Array(await crypto.subtle.digest('SHA-256', join([te.encode(tag), raw])));

  let secret = null, keys = null, dev = 'd' + rid().slice(0, 12);
  const wait = new Map();          // request id → { parts, done }
  const relays = new Map();        // url → Promise of a connected relay

  function use(s) { if (s === secret) return; secret = s; keys = null; close(); }
  async function ready() {
    if (keys) return keys;
    const raw = b64(secret), t = await sha('topic', raw);
    return keys = { topic: 'echo/' + Array.from(t, b => b.toString(16).padStart(2, '0')).join('').slice(0, 40), aes: await crypto.subtle.importKey('raw', await sha('key', raw), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  async function seal(hdr, body) {
    const h = te.encode(JSON.stringify(hdr)), iv = crypto.getRandomValues(new Uint8Array(12));
    return join([iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, keys.aes, join([new Uint8Array([h.length >> 8, h.length & 255]), h, body])))]);
  }
  async function receive(data) {
    try {
      const p = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, keys.aes, data.slice(12)));
      const n = p[0] * 256 + p[1], h = JSON.parse(td.decode(p.subarray(2, 2 + n))), w = wait.get(h.id); if (!w) return;
      w.parts[h.i] = p.slice(2 + n);
      if (Object.keys(w.parts).length === h.n) { wait.delete(h.id); w.done(JSON.parse(td.decode(await pipe(join(Array.from({ length: h.n }, (_, i) => w.parts[i])), new DecompressionStream('gzip'))))); }
    } catch {} // not ours
  }

  /* Just enough MQTT 3.1.1: connect, subscribe, publish, ping. */
  function relay(url) {
    if (relays.has(url)) return relays.get(url);
    const p = new Promise((res, rej) => {
      const str = s => { const b = te.encode(s); return join([new Uint8Array([b.length >> 8, b.length & 255]), b]); };
      const packet = (type, body) => { const l = []; let n = body.length; do { let d = n % 128; n = n >> 7; if (n) d |= 128; l.push(d); } while (n); return join([new Uint8Array([type, ...l]), body]); };
      const ws = new WebSocket(url, 'mqtt'); ws.binaryType = 'arraybuffer';
      let buf = new Uint8Array(0), ping;
      const api = { publish: (topic, data) => ws.send(packet(0x30, join([str(topic), data]))), close: () => ws.close() };
      const to = setTimeout(() => ws.close(), 9000);
      ws.onopen = () => ws.send(packet(0x10, join([str('MQTT'), new Uint8Array([4, 2, 0, 60]), str('e' + rid())])));
      ws.onclose = () => { clearTimeout(to); clearInterval(ping); relays.delete(url); rej(new Error('relay unreachable')); };
      ws.onmessage = e => {
        buf = join([buf, new Uint8Array(e.data)]);
        for (;;) {
          let n = 0, m = 1, i = 1, d; do { if (i >= buf.length) return; d = buf[i++]; n += (d & 127) * m; m *= 128; } while (d & 128);
          if (buf.length < i + n) return;
          const type = buf[0] >> 4, body = buf.slice(i, i + n); buf = buf.slice(i + n);
          if (type === 2) { if (body[1]) { ws.close(); return; } ws.send(packet(0x82, join([new Uint8Array([0, 1]), str(keys.topic + '/c/' + dev), new Uint8Array([0])]))); }
          else if (type === 9) { clearTimeout(to); ping = setInterval(() => { try { ws.send(new Uint8Array([0xc0, 0])); } catch {} }, 30000); res(api); }
          else if (type === 3) receive(body.slice(2 + body[0] * 256 + body[1]));
        }
      };
    });
    relays.set(url, p); p.catch(() => {}); return p;
  }
  function close() { for (const p of relays.values()) p.then(r => r.close()).catch(() => {}); relays.clear(); if (pc) { pc.close(); pc = dc = null; } }

  /* Ask the laptop something. Tries the second relay if the first gets no answer. */
  async function ask(op, msg, ms = 12000) {
    if (!secret) throw new Error('not paired');
    await ready();
    const z = await pipe(te.encode(JSON.stringify(msg || {})), new CompressionStream('gzip')), n = Math.max(1, Math.ceil(z.length / PART));
    let err = new Error('laptop not reachable');
    for (const url of RELAYS) {
      const id = rid();
      try {
        const r = await relay(url), answer = new Promise((res, rej) => { wait.set(id, { parts: {}, done: res }); setTimeout(() => { wait.delete(id); rej(new Error('laptop not reachable')); }, ms); });
        for (let i = 0; i < n; i++) r.publish(keys.topic + '/l', await seal({ id, from: dev, op, i, n }, z.slice(i * PART, (i + 1) * PART)));
        const a = await answer; if (a.error) throw Object.assign(new Error(a.error), { final: true }); return a;
      } catch (e) { err = e; if (e.final) break; }
    }
    throw err;
  }

  /* First connection: the phone knows only the short code on the laptop's screen. Both sides
     stretch it into a temporary key, and the real key is sent inside a one-time key exchange,
     so a recording of the messages is useless even to someone who later learns the code. */
  async function pair(code) {
    const u64 = a => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('echo-pair-v1'), iterations: 600000 }, await crypto.subtle.importKey('raw', te.encode(code), 'PBKDF2', false, ['deriveBits']), 256));
    const me = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    use(u64(raw));
    try {
      const a = await ask('pair', { pub: u64(new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey))) }, 8000);
      const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', b64(a.pub), { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, me.privateKey, 256));
      const k = await crypto.subtle.importKey('raw', await sha('pair', join([shared, raw])), 'AES-GCM', false, ['decrypt']), box = b64(a.box);
      return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.slice(0, 12) }, k, box.slice(12)));
    } finally { use(null); }
  }

  /* Direct connection for songs. */
  let pc = null, dc = null, opening = null;
  function connect() {
    if (dc && dc.readyState === 'open') return Promise.resolve(dc);
    return opening || (opening = (async () => {
      if (pc) pc.close();
      const p = pc = new RTCPeerConnection({ iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] });
      const c = p.createDataChannel('songs'); c.binaryType = 'arraybuffer';
      await p.setLocalDescription(await p.createOffer());
      await new Promise(r => { if (p.iceGatheringState === 'complete') return r(); p.onicegatheringstatechange = () => p.iceGatheringState === 'complete' && r(); setTimeout(r, 3000); });
      const a = await ask('offer', { sdp: p.localDescription.sdp }, 20000);
      const open = new Promise((res, rej) => { c.onopen = res; setTimeout(() => rej(new Error('no direct connection')), 20000); p.onconnectionstatechange = () => p.connectionState === 'failed' && rej(new Error('no direct connection')); });
      await p.setRemoteDescription({ type: 'answer', sdp: a.sdp }); await open;
      return dc = c;
    })().catch(e => { if (pc) pc.close(); pc = dc = null; throw e; }).finally(() => { opening = null; }));
  }
  let line = Promise.resolve();
  function song(id, onProgress) { // one at a time
    const run = line.then(async () => {
      const c = await connect();
      return new Promise((res, rej) => {
        let head = null, got = 0, parts = [], idle;
        const end = (e, v) => { clearTimeout(idle); c.onmessage = c.onclose = null; e ? rej(e) : res(v); };
        const alive = () => { clearTimeout(idle); idle = setTimeout(() => { end(new Error('connection lost')); try { pc.close(); } catch {} pc = dc = null; }, 15000); };
        c.onclose = () => end(new Error('connection lost'));
        c.onmessage = e => {
          alive();
          if (typeof e.data === 'string') { head = JSON.parse(e.data); if (!head.size) end(new Error('not on the laptop yet')); return; }
          if (!head) return; parts.push(e.data); got += e.data.byteLength; if (onProgress) onProgress(got / head.size);
          if (got >= head.size) end(null, new Blob(parts, { type: head.type }));
        };
        alive(); c.send(JSON.stringify({ get: id }));
      });
    });
    line = run.catch(() => {}); return run;
  }
  return { use, ask, pair, song, close, get paired() { return !!secret; } };
})();
