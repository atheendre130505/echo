# Echo

A phone-first music player (audio only) that uses YouTube for its catalog. It runs as a static site on GitHub Pages, on your phone and your laptop. No account, no sign-in, no tokens. Your library stays on your own devices.

- **YouTube search, audio only.** Search YouTube, see each upload's title, maker and length, and tap the one you want. Echo plays exactly that one, as audio. Nothing is recommended, suggested, swapped or queued by itself.
- **Your playlists, nothing else.** You make them; they play in order, then stop. No liked songs, history or automatic lists.
- **Downloads only when you ask.** Tap Download on a song and pick the playlist it goes in, or download a whole playlist. Downloaded songs play offline.
- **Lyrics** from lrclib: time-synced lines that follow the song (tap one to jump there) when available, plain lyrics otherwise.

## Search

When your laptop is on, it does the YouTube search (about 1-2 seconds). Otherwise Echo uses the free Jina reader (r.jina.ai), which takes about 5 seconds and allows about 20 searches a minute. While you type, songs you already have show up first, offline too.

## Put it on GitHub Pages

1. Create a new **public** repo on github.com, for example `echo`.
2. Upload every file in this folder: `index.html`, `app.js`, `style.css`, `sw.js`, `manifest.webmanifest`, `icon.svg` and `.nojekyll`. You can drag them onto the repo page under "Add file → Upload files".
3. In the repo, go to **Settings → Pages → Build and deployment**, set **Source: Deploy from a branch**, choose **Branch: main / (root)**, and save.
4. After about a minute the site is live at `https://<your-username>.github.io/echo/`.
5. Open that URL in **Brave** on your phone, then use **⋮ → Add to Home screen** so it opens like an app.

When you change a file later, increase the `?v=2` in `index.html` so phones load the new version.

## Phone + laptop: sync and offline songs

**Connect once with a short code.** On the laptop, open Echo at **http://127.0.0.1:8977** (the Echo icon on the desktop) → ⚙ Settings. The laptop uses that address instead of the public site because browsers don't let a public site talk to programs on the same computer. It shows an 8-character code. On the phone, open Echo → ⚙ → **Connect** and type it, then use Brave's menu → **Add to Home screen**. Always open Echo from that icon.

- **Sync:** your playlists are the same on both devices, usually within seconds.
- **Downloads:** when you tap Download, the laptop fetches the song as MP3 into **Music/Echo** and the phone copies it into Echo, so it plays without internet and with the screen locked.
- **If the browser wipes Echo's data**, opening the home-screen icon brings everything back by itself.

The laptop has to be on for new songs and sync. Copying songs needs both on the same Wi-Fi in most homes; playlists sync from anywhere.

**How it works.** Both devices hold one random key, made on the laptop. The phone receives it once, encrypted, after you type the code (PBKDF2 plus a one-time ECDH exchange; each code works for one phone and 10 minutes). It is then kept after the `#` in the address, which browsers never send to a server. Playlists go through a free public message relay (EMQX, with HiveMQ as backup), encrypted with that key (AES-256-GCM), so the relay can't read them. Songs go straight from laptop to phone over an encrypted WebRTC connection and never through a server. The code is in [`link.js`](link.js) and [`echo_laptop.py`](echo_laptop.py). Anyone with that address can open your library, so don't share them.

**Laptop setup** (already done on this laptop): `pip install yt-dlp aiortc cryptography paho-mqtt`, install ffmpeg, copy `echo_dl.py` and `echo_laptop.py` into `~/.echo/`, and run `echo_laptop.py` at login. The log is `~/.echo/laptop.log`.

## Brave tips

- Brave Shields blocks YouTube ads inside the player, so playback has no ads.
- **Background play / screen off:** YouTube's embedded player pauses when Brave goes to the background. Two fixes:
  - Turn on Brave's background video setting (Android: *Settings → Media → Background video playback*; on older versions it's the flag `brave://flags/#brave-background-video-playback`).
  - Or download a song: downloaded songs play through the phone's own media player, so they keep going with the screen locked, and lock-screen controls work.
- If a song won't start the first time, tap the player once. Some phones need a single tap inside the YouTube player before it is allowed to play.

## Limits

- Some uploads can't be played outside YouTube. Pick another one, or use Download: the laptop can still fetch those.
- Downloading from YouTube is against YouTube's Terms of Service. Use it for your own personal listening.
- Echo is not affiliated with YouTube or Spotify.
