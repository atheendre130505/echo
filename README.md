# Echo

A phone-first music player (audio only) that uses YouTube for its catalog. It runs as a static site on GitHub Pages, on your phone and your laptop. Your data stays on your devices and in your own private GitHub storage.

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

The only key in Echo is one **GitHub token**. You enter it once per device in ⚙ Settings → Sync; the link there opens GitHub's token page with **gist** and **repo** pre-ticked, so just choose "No expiration". With it:

- **Sync:** likes, history, playlists and recently played merge between your phone and laptop through a private gist (*Echo sync (private)*).
- **Laptop downloads:** the **Echo laptop service** ([`echo_laptop.py`](echo_laptop.py)) runs in the background on the laptop and starts with Windows. It downloads every song you like, finish, or play without skipping, on any device, as MP3 into **Music/Echo** (yt-dlp + ffmpeg).
- **Phone copies:** songs your phone doesn't have yet go into an inbox in your private **echo-music** repo. Echo on the phone copies them into its own storage, by default only on Wi-Fi. Once the phone has a song, the laptop removes it from the inbox, so GitHub only ever holds songs on their way to your phone (at most ~400).
- **Download button:** tapping Download on the phone for a song you haven't played asks the laptop to fetch it, and it arrives a few minutes later.

The laptop has to be on for new songs to arrive. Songs already on the phone play without it, and without internet.

**Laptop setup** (already done on this laptop): Python with `yt-dlp`, ffmpeg, and the GitHub CLI (`gh`) logged in. Copy `echo_dl.py` and `echo_laptop.py` into `~/.echo/` and add a Startup shortcut that runs `pythonw ~/.echo/echo_laptop.py`. The log is `~/.echo/laptop.log`.

**Your token is kept for good.** It's saved in two places on each device, and the browser is asked to keep its storage permanently. If one copy is lost, the other restores it silently. If all site data is ever wiped, **Settings → Copy restore link** gives you a private link that brings it back.

Everything else (search, playback, lyrics) needs **no keys**. Keyless YouTube search goes through the free Jina reader (r.jina.ai), at about 20 searches a minute.

### Optional: downloading on the phone itself (Termux)

If you'd rather not depend on the laptop, the same downloader ([`echo_dl.py`](echo_dl.py)) can run on the phone in **Termux** (from F-Droid):
```bash
curl -fsSL https://atheendre130505.github.io/echo/setup.sh | bash
```
After that, tapping Download opens Termux for you when needed; press Back and the download continues.

## Brave tips

- Brave Shields blocks YouTube ads inside the player, so playback has no ads.
- **Background play / screen off:** YouTube's embedded player pauses when Brave goes to the background. Two fixes:
  - Turn on Brave's background video setting (Android: *Settings → Media → Background video playback*; on older versions it's the flag `brave://flags/#brave-background-video-playback`).
  - Or download a song: downloaded songs play through the phone's own media player, so they keep going with the screen locked, and lock-screen controls work.
- If a song won't start the first time, tap the player once. Some phones need a single tap inside the YouTube player before it is allowed to play.

## Limits

- Some official videos have playback outside YouTube turned off. Echo tries the next official upload; if there is none, that song can't be streamed.
- Downloading from YouTube is against YouTube's Terms of Service. Use it for your own personal listening.
- Storing music in a private GitHub repo is outside what GitHub is meant for. It's private, personal and kept small, but it's your call.
- Echo is not affiliated with YouTube or Spotify.
