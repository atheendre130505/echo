# Echo

A phone-first music player (audio only) that uses YouTube for its catalog. It runs as a static site on GitHub Pages, on your phone and your laptop. No account, no sign-in, no tokens. Your library stays on your own devices.

- **Search, tap, play.** You search, Echo plays exactly that song. Nothing is recommended, suggested or queued by itself.
- **The right upload, always.** Only official studio audio or the official music video is ever played (see below).
- **Your playlists.** You make them. Playlists, Liked Songs and "Add to queue" play in order, then stop.
- **Lyrics** from lrclib: time-synced lines that follow the song (tap one to jump there) when available, plain lyrics otherwise.
- **Phone + laptop**: likes, history and playlists sync between devices. Your laptop downloads every song you like or play as MP3, and Echo on your phone copies them into its own storage, so they **play offline, instantly, even with the screen locked**.
- **Library**: Liked Songs, playlists, Downloads (you can also import any audio/video file) and History. It also has backup and restore.

## How Echo picks the right video

Search runs on Apple Music's catalog, so every result is a real released song with its exact title, singers, film or album, and length. When you play one, [`match.js`](match.js) finds its YouTube upload and accepts only:

- **Official studio audio**: exactly the song's title and, when known, its exact length (within about 4 seconds).
- **The official music video**: on the artist's or the label's own channel, naming the song plus its singer or film, with a length that fits.

Labels sometimes title uploads in Hindi or other Indian scripts. Those count only on the label's own channel with the exact length.

Lyric channels, re-uploads, covers, live takes, remixes you didn't ask for, making-of clips, teasers and short cuts are refused. If no official upload is found, Echo says so instead of playing something else. If an upload turns out to have the wrong length or can't be played, Echo switches to the next official one. **⋯ → Wrong song? Find the right one** does the same on request. Either way your likes and playlists are updated too.

The rules are tested on real YouTube results: `node --test tests/match.test.mjs`.

[`data/songs.tsv`](data/songs.tsv) is a list of songs with likely YouTube IDs that makes most songs start faster. Every entry is checked against YouTube's own title and channel before it's used. [`dataset/build.py`](dataset/build.py) refreshes it every Monday through a GitHub Action.

## Put it on GitHub Pages

1. Create a new **public** repo on github.com, for example `echo`.
2. Upload every file in this folder: `index.html`, `app.js`, `style.css`, `sw.js`, `manifest.webmanifest`, `icon.svg` and `.nojekyll`. You can drag them onto the repo page under "Add file → Upload files".
3. In the repo, go to **Settings → Pages → Build and deployment**, set **Source: Deploy from a branch**, choose **Branch: main / (root)**, and save.
4. After about a minute the site is live at `https://<your-username>.github.io/echo/`.
5. Open that URL in **Brave** on your phone, then use **⋮ → Add to Home screen** so it opens like an app.

When you change a file later, increase the `?v=2` in `index.html` so phones load the new version.

## Phone + laptop: sync and offline songs

**Connect once, nothing to type.** On the laptop, open Echo → ⚙ Settings. Scan the QR code with the phone's camera, open the link in Brave, then use Brave's menu → **Add to Home screen**. Always open Echo from that icon.

- **Sync:** likes, playlists and history are the same on both devices, usually within seconds.
- **Downloads:** the laptop downloads every song you like, add to a playlist, listen to, or tap Download on, as MP3 into **Music/Echo**. The phone copies them into Echo, so they play without internet and with the screen locked.
- **If the browser wipes Echo's data**, opening the home-screen icon brings everything back by itself.

The laptop has to be on for new songs and sync. Copying songs needs both on the same Wi-Fi in most homes; likes and playlists sync from anywhere.

**How it works.** Both devices hold one random key, made on the laptop and carried in the QR code. It sits after the `#` in the address, which browsers never send to a server. Likes and playlists go through a free public message relay (EMQX, with HiveMQ as backup), encrypted with that key (AES-256-GCM), so the relay can't read them. Songs go straight from laptop to phone over an encrypted WebRTC connection and never through a server. The code is in [`link.js`](link.js) and [`echo_laptop.py`](echo_laptop.py). Anyone with the QR code or that address can open your library, so don't share them.

**Laptop setup** (already done on this laptop): `pip install yt-dlp aiortc cryptography paho-mqtt`, install ffmpeg, copy `echo_dl.py` and `echo_laptop.py` into `~/.echo/`, and run `echo_laptop.py` at login. The log is `~/.echo/laptop.log`.

## Brave tips

- Brave Shields blocks YouTube ads inside the player, so playback has no ads.
- **Background play / screen off:** YouTube's embedded player pauses when Brave goes to the background. Two fixes:
  - Turn on Brave's background video setting (Android: *Settings → Media → Background video playback*; on older versions it's the flag `brave://flags/#brave-background-video-playback`).
  - Or download a song: downloaded songs play through the phone's own media player, so they keep going with the screen locked, and lock-screen controls work.
- If a song won't start the first time, tap the player once. Some phones need a single tap inside the YouTube player before it is allowed to play.

## Limits

- Some official videos have playback outside YouTube turned off. Echo tries the next official upload; if there is none, that song can't be streamed.
- Downloading from YouTube is against YouTube's Terms of Service. Use it for your own personal listening.
- Echo is not affiliated with YouTube or Spotify.
