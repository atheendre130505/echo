#!/usr/bin/env python3
"""Echo laptop service. No accounts, no tokens.

Runs in the background on the laptop (starts with Windows) and:
  1. Keeps the shared copy of your playlists (~/.echo/state.json).
  2. Downloads the songs you tap Download on, and only those, as MP3 into Music/Echo.
  3. Syncs with your phone. Both hold one random pairing key (the phone gets it once,
     by typing the short code shown in Echo's settings on the laptop). Messages travel through a public MQTT relay,
     encrypted with that key (AES-256-GCM), so the relay only ever sees noise.
  4. Sends songs straight to the phone over an encrypted WebRTC connection,
     device to device. Music never passes through the relay or any server.
  5. Serves Echo itself at http://127.0.0.1:8977 for this laptop's browser (browsers
     don't let the public site talk to programs on the same computer). The page is
     fetched from the live site, so it stays up to date, and works offline too.

Needs: Python with yt-dlp, aiortc, cryptography and paho-mqtt, plus ffmpeg for MP3.
Log: ~/.echo/laptop.log.   The browser half of the protocol is link.js.
"""
import asyncio
import base64
import gzip
import hashlib
import json
import os
import re
import secrets
import shutil
import struct
import sys
import threading
import time
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import echo_dl  # noqa: E402

HOME = Path(os.environ.get('ECHO_HOME') or Path.home() / '.echo')
MUSIC = Path(os.environ.get('ECHO_MUSIC') or Path.home() / 'Music' / 'Echo')
PORT = int(os.environ.get('ECHO_PORT') or 8977)
CFG, STATE, LOG = HOME / 'config.json', HOME / 'state.json', HOME / 'laptop.log'
SITE = 'https://atheendre130505.github.io'
BROKERS = [('broker.emqx.io', 8084, '/mqtt'), ('broker.hivemq.com', 8884, '/mqtt')]
STUN = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478']
PAGES = {'/': ('index.html', 'text/html; charset=utf-8'), '/app.js': ('app.js', 'text/javascript; charset=utf-8'), '/link.js': ('link.js', 'text/javascript; charset=utf-8'),
         '/style.css': ('style.css', 'text/css; charset=utf-8'), '/icon.svg': ('icon.svg', 'image/svg+xml'), '/manifest.webmanifest': ('manifest.webmanifest', 'application/manifest+json')}
PART = 40_000                      # bytes per relay message
LOCK = threading.RLock()
WAKE = threading.Event()           # new state: look for songs to download now


def log(*a):
    line = time.strftime('%Y-%m-%d %H:%M:%S ') + ' '.join(str(x) for x in a)
    try:
        if LOG.exists() and LOG.stat().st_size > 2_000_000:
            LOG.replace(LOG.with_suffix('.old.log'))
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    except Exception:
        pass


def write_json(path, obj):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(obj, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    os.replace(tmp, path)          # never leaves a half-written file


_fetch, _busy = echo_dl.download, threading.Lock()


def fetch_whole(vid, kind, out):
    """Download and convert in a side folder; the song shows up in `out` only when it is complete."""
    with _busy:
        have = echo_dl.existing(vid, out, kind)
        if have:
            return have, vid
        side = HOME / 'part'
        shutil.rmtree(side, ignore_errors=True)
        path, title = _fetch(vid, kind, str(side))
        done = os.path.join(out, os.path.basename(path))
        shutil.move(path, done + '.part')        # may cross drives, so rename at the very end
        os.replace(done + '.part', done)
        return done, title


echo_dl.download = fetch_whole


# ---------- shared state ----------
class State:
    def __init__(self):
        HOME.mkdir(parents=True, exist_ok=True)
        MUSIC.mkdir(parents=True, exist_ok=True)
        self.cfg = json.loads(CFG.read_text(encoding='utf-8')) if CFG.exists() else {}
        if not self.cfg.get('pair'):
            self.cfg['pair'] = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode().rstrip('=')
            self.save_cfg()
        if STATE.exists():
            d = json.loads(STATE.read_text(encoding='utf-8'))
            self.rev, self.data = d['rev'], d['state']
        else:
            self.rev, self.data = 1, {'v': 3}
            self.save()

    def save(self):
        write_json(STATE, {'rev': self.rev, 'state': self.data})

    def save_cfg(self):
        write_json(CFG, self.cfg)

    def files(self):
        return sorted({m.group(1) for f in os.listdir(MUSIC) if (m := re.search(r'\[([\w-]{11})\]\.(mp3|m4a|webm|opus)$', f))})

    def get(self):
        with LOCK:
            return {'rev': self.rev, 'state': self.data, 'files': self.files(), 'failed': [i for i, f in self.cfg.get('fails', {}).items() if f[0] >= 3], 'name': os.environ.get('COMPUTERNAME', 'laptop')}

    def put(self, msg):
        """Devices merge on their side; a write based on an outdated copy is refused and retried."""
        with LOCK:
            if msg.get('base') != self.rev or not isinstance(msg.get('state'), dict):
                return {'conflict': True, 'rev': self.rev}
            for i, v in (msg['state'].get('dl') or {}).items():   # asked again: try again
                if v[0] and v != (self.data.get('dl') or {}).get(i):
                    self.cfg.get('fails', {}).pop(i, None)
            self.rev, self.data = self.rev + 1, msg['state']
            self.save()
        WAKE.set()
        return {'rev': self.rev}


# ---------- which songs to download ----------
def wanted(d):
    """Only songs you asked to download, newest request first."""
    return sorted((i for i, v in (d.get('dl') or {}).items() if v and v[0] and echo_dl.ID_RE.match(i)), key=lambda i: -d['dl'][i][1])


def download_loop(st):
    fails = st.cfg.setdefault('fails', {})   # deleted or blocked videos: 3 tries, then the app is told
    while True:
        WAKE.clear()
        try:
            todo = [i for i in wanted(st.get()['state']) if not echo_dl.existing(i, str(MUSIC))
                    and fails.get(i, [0, 0])[0] < 3]
            if todo:
                log(len(todo), 'songs to download')
            for i in todo[:10]:              # then look again, so new requests go first
                try:
                    log('downloaded', os.path.basename(echo_dl.download(i, 'audio', str(MUSIC))[0]))
                    fails.pop(i, None)
                except Exception as e:
                    log('download failed', i, str(e)[:160])
                    fails[i] = [fails.get(i, [0, 0])[0] + 1, time.time()]
                st.save_cfg()
                time.sleep(1)
            if todo:
                continue
        except Exception as e:
            log('download loop:', e)
        WAKE.wait(600)


def search(q):
    """YouTube search, as the phone or browser shows it."""
    import yt_dlp
    with yt_dlp.YoutubeDL({'quiet': True, 'no_warnings': True, 'extract_flat': True, 'skip_download': True}) as y:
        r = y.extract_info('ytsearch20:' + str(q)[:200], download=False)

    def short(n):
        return next((f'{n / d:.1f}'.rstrip('0').rstrip('.') + u for d, u in ((1e9, 'B'), (1e6, 'M'), (1e3, 'K')) if n >= d), str(n)) if n else ''
    return {'results': [{'id': e['id'], 'title': e.get('title') or '', 'ch': e.get('channel') or e.get('uploader') or '', 'dur': round(e.get('duration') or 0), 'views': short(e.get('view_count'))}
                        for e in r.get('entries') or [] if echo_dl.ID_RE.match(e.get('id') or '') and not e.get('live_status') == 'is_live']}


# ---------- Echo in this laptop's own browser ----------
class Handler(echo_dl.Handler):
    out = str(MUSIC)
    st = None

    def allowed(self):
        """Only Echo itself may talk to this service, not other websites open in the browser."""
        host = (self.headers.get('Host') or '').split(':')[0]
        origin = self.headers.get('Origin')
        if host not in ('127.0.0.1', 'localhost'):
            return False
        if not origin:                       # the page this service serves
            return self.headers.get('Sec-Fetch-Site') == 'same-origin'
        return bool(origin == SITE or bool(re.fullmatch(r'http://(localhost|127\.0\.0\.1)(:\d+)?', origin)))

    def _cors(self):
        if self.headers.get('Origin') and self.allowed():
            self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.send_header('Access-Control-Allow-Local-Network', 'true')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
            self.send_header('Access-Control-Expose-Headers', 'Content-Length')

    def do_GET(self):
        path = self.path.split('?')[0]
        if path in PAGES and (self.headers.get('Host') or '').split(':')[0] in ('127.0.0.1', 'localhost'):
            return self.page(*PAGES[path])
        if not self.allowed():
            return self._json(403, {'error': 'Echo only'})
        if path == '/ping':
            return self._json(200, {'ok': True, 'app': 'echo-dl', 'laptop': True})
        if path == '/state':
            return self._json(200, self.st.get())
        if path == '/search':
            try:
                return self._json(200, search(parse_qs(self.path.partition('?')[2]).get('q', [''])[0]))
            except Exception as e:
                return self._json(502, {'error': str(e)[:160]})
        if path == '/pair':
            return self._json(200, {'code': PAIRING.code()})
        return super().do_GET()

    def page(self, name, kind):
        local = HOME / 'site' / name
        try:
            req = urllib.request.Request(f'{SITE}/echo/{name}?t={int(time.time() // 60)}', headers={'User-Agent': 'Echo laptop'})
            body = urllib.request.urlopen(req, timeout=6).read()
            local.parent.mkdir(exist_ok=True)
            local.write_bytes(body)
        except Exception:
            if not local.exists():
                return self._json(503, {'error': 'offline, and no saved copy yet'})
            body = local.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if not self.allowed() or self.path != '/state':
            return self._json(403, {'error': 'Echo only'})
        try:
            body = self.rfile.read(min(int(self.headers.get('Content-Length') or 0), 20_000_000))
            return self._json(200, self.st.put(json.loads(body)))
        except Exception as e:
            return self._json(400, {'error': str(e)[:100]})

    def log_message(self, *a):
        pass


# ---------- the phone ----------
class Link:
    """Encrypted request/reply over MQTT relays, and songs over WebRTC."""

    def __init__(self, st, loop, raw=None):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        raw = raw or unb64(st.cfg['pair'])
        self.st, self.loop, self.clients = st, loop, []
        self.topic = 'echo/' + hashlib.sha256(b'topic' + raw).hexdigest()[:40]
        self.aes = AESGCM(hashlib.sha256(b'key' + raw).digest())
        self.parts, self.pcs = {}, set()

    def seal(self, hdr, body):
        h = json.dumps(hdr).encode()
        iv = secrets.token_bytes(12)
        return iv + self.aes.encrypt(iv, struct.pack('>H', len(h)) + h + body, None)

    def open(self, data):
        p = self.aes.decrypt(data[:12], data[12:], None)   # raises unless it was made with our key
        n = struct.unpack('>H', p[:2])[0]
        return json.loads(p[2:2 + n]), p[2 + n:]

    def start(self):
        import paho.mqtt.client as mqtt
        for host, port, path in BROKERS:
            c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, transport='websockets', client_id='e' + secrets.token_hex(8))
            c.ws_set_options(path=path)
            c.tls_set()
            c.reconnect_delay_set(2, 60)
            c.on_connect = lambda c, *a, h=host: (c.subscribe(self.topic + '/l'), log('relay ready:', h))
            c.on_message = lambda c, u, m: self.loop.call_soon_threadsafe(self.message, c, m.payload)
            c.connect_async(host, port, 45)
            c.loop_start()
            self.clients.append(c)

    def stop(self):
        for c in self.clients:
            c.disconnect()
            c.loop_stop()

    def message(self, client, payload):
        try:
            hdr, body = self.open(payload)
            dev, rid, i, n = str(hdr['from']), str(hdr['id']), int(hdr['i']), int(hdr['n'])
            if not re.fullmatch(r'\w{1,24}', dev) or not 0 <= i < n <= 500:
                return
        except Exception:
            return
        now = time.time()
        self.parts = {k: v for k, v in self.parts.items() if now - v[0] < 60}
        got = self.parts.setdefault((dev, rid), (now, {}))[1]
        got[i] = body
        if len(got) == n:
            del self.parts[(dev, rid)]
            msg = json.loads(gzip.decompress(b''.join(got[k] for k in range(n))))
            self.loop.create_task(self.answer(client, dev, rid, hdr.get('op'), msg))

    async def handle(self, op, msg):
        if op == 'get':
            return await asyncio.to_thread(self.st.get)
        if op == 'put':
            return await asyncio.to_thread(self.st.put, msg)
        if op == 'search':
            return await asyncio.to_thread(search, msg.get('q', ''))
        if op == 'offer':
            return await self.offer(msg)

    async def answer(self, client, dev, rid, op, msg):
        try:
            out = await self.handle(op, msg)
            if out is None:
                return
        except Exception as e:
            log('request', op, 'failed:', str(e)[:160])
            out = {'error': str(e)[:160]}
        z = gzip.compress(json.dumps(out, ensure_ascii=False).encode())
        n = max(1, -(-len(z) // PART))
        for i in range(n):
            client.publish(f'{self.topic}/c/{dev}', self.seal({'id': rid, 'i': i, 'n': n}, z[i * PART:(i + 1) * PART]))

    async def offer(self, msg):
        from aiortc import RTCConfiguration, RTCIceServer, RTCPeerConnection, RTCSessionDescription
        pc = RTCPeerConnection(RTCConfiguration([RTCIceServer(urls=STUN)]))
        self.pcs.add(pc)

        @pc.on('connectionstatechange')
        async def changed():
            if pc.connectionState in ('failed', 'closed', 'disconnected'):
                self.pcs.discard(pc)
                await pc.close()

        @pc.on('datachannel')
        def channel(ch):
            log('phone connected directly')
            q = asyncio.Queue()
            ch.on('message', lambda m: q.put_nowait(m))
            self.loop.create_task(self.send_songs(pc, ch, q))

        await pc.setRemoteDescription(RTCSessionDescription(msg['sdp'], 'offer'))
        await pc.setLocalDescription(await pc.createAnswer())
        return {'sdp': pc.localDescription.sdp}

    async def send_songs(self, pc, ch, q):
        while pc in self.pcs:
            try:
                m = await asyncio.wait_for(q.get(), 30)
            except asyncio.TimeoutError:
                continue
            try:
                vid = json.loads(m)['get']
                path = echo_dl.existing(vid, str(MUSIC)) if echo_dl.ID_RE.match(vid) else None
                if not path:
                    ch.send(json.dumps({'id': vid, 'size': 0}))
                    continue
                data = await asyncio.to_thread(Path(path).read_bytes)
                ch.send(json.dumps({'id': vid, 'size': len(data), 'type': echo_dl.MIME.get(os.path.splitext(path)[1].lower(), 'audio/mpeg')}))
                for o in range(0, len(data), 16384):
                    while ch.bufferedAmount > 1_000_000 and ch.readyState == 'open':
                        await asyncio.sleep(0.005)
                    if ch.readyState != 'open':
                        return
                    ch.send(data[o:o + 16384])
                log('sent to phone:', os.path.basename(path))
            except Exception as e:
                log('sending failed:', str(e)[:160])


def b64(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip('=')


def unb64(s):
    return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))


class PairLink(Link):
    """Listens under a short code and can do one thing: hand the pairing key to one phone."""

    def __init__(self, st, loop, code):
        self.raw = hashlib.pbkdf2_hmac('sha256', code.encode(), b'echo-pair-v1', 600_000)
        super().__init__(st, loop, self.raw)
        self.phone = None

    async def handle(self, op, msg):
        from cryptography.hazmat.primitives.asymmetric import ec
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
        if op != 'pair':
            return None
        if self.phone not in (None, msg['pub']):    # the same phone may ask again through the other relay
            return {'error': 'used'}
        theirs = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), unb64(msg['pub']))
        self.phone = msg['pub']
        mine = ec.generate_private_key(ec.SECP256R1())
        key = hashlib.sha256(b'pair' + mine.exchange(ec.ECDH(), theirs) + self.raw).digest()
        iv = secrets.token_bytes(12)
        log('a phone connected with the code')
        return {'pub': b64(mine.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)),
                'box': b64(iv + AESGCM(key).encrypt(iv, self.st.cfg['pair'].encode(), None))}


class Pairing:
    """The code on the laptop's screen: 8 characters, one phone, 10 minutes."""
    CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'       # none that look alike

    def __init__(self, st, loop):
        self.st, self.loop, self.lock = st, loop, threading.Lock()
        self.now = self.link = None
        self.until = 0

    def code(self):
        with self.lock:
            if not self.link or self.link.phone or time.time() > self.until - 120:
                if self.link:
                    self.link.stop()
                self.now = ''.join(secrets.choice(self.CHARS) for _ in range(8))
                self.link, self.until = PairLink(self.st, self.loop, self.now), time.time() + 600
                self.link.start()
                t = threading.Timer(600, self.expire, [self.link])
                t.daemon = True
                t.start()
            return self.now

    def expire(self, link):
        with self.lock:
            if self.link is link:
                self.link = None
                link.stop()


PAIRING = None


async def main():
    global PAIRING
    try:
        server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    except OSError:
        return                               # already running
    st = Handler.st = State()
    PAIRING = Pairing(st, asyncio.get_running_loop())
    log('Echo laptop service started; music folder:', MUSIC)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    if not os.environ.get('ECHO_NO_DOWNLOADS'):
        threading.Thread(target=download_loop, args=(st,), daemon=True).start()
    Link(st, asyncio.get_running_loop()).start()
    await asyncio.Event().wait()


if __name__ == '__main__':
    asyncio.run(main())
