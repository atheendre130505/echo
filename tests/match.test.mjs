// Run: node --test tests/match.test.mjs     Real YouTube results for real songs; `want` is the official upload (or null).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../match.js');
const v = (id, dur, views, ch, title) => ({ id, dur, views, ch, title });

const CASES = [
  ['lyric channels and the making-of lose to the label', { title: 'Chammak Challo', artist: 'Akon & Hamsika Iyer', album: 'Ra-One (Original Motion Picture Soundtrack)', dur: 227 }, 'label', [
    v('lyric', 228, '3.8M', 'Music Lyrics', 'Akon - Chammak Challo (Lyrics)'),
    v('making', 439, '49M', 'T-Series', '"Chammak Challo Song Making" Feat. Akon, Vishal & Shekhar'),
    v('live', 0, '1.1M', 'Mamzy', 'Akon Performs "Chammak Challo" LIVE at the Cherry Blossom Festival'),
    v('label', 246, '782M', 'T-Series', 'Lyrical: Chammak Challo | Ra One | ShahRukh Khan | Kareena Kapoor')]],
  ['official studio audio wins', { title: 'Tum Hi Ho', artist: 'Mithoon & Arijit Singh', album: 'Aashiqui 2 (Original Motion Picture Soundtrack)', dur: 262 }, 'audio', [
    v('video', 268, '516M', 'T-Series', '"Tum Hi Ho" Aashiqui 2 Full Song With Lyrics | Aditya Roy Kapur'),
    v('inst', 415, '', 'Mithoon - Topic', 'Tum Hi Ho (Instrumental)'),
    v('audio', 263, '', 'Mithoon - Topic', 'Tum Hi Ho')]],
  ['unplugged is not the song', { title: 'Channa Mereya', artist: 'Pritam & Arijit Singh', album: 'Ae Dil Hai Mushkil (Original Motion Picture Soundtrack)', dur: 289 }, 'ok', [
    v('unpl', 0, '12M', 'SonyMusicIndiaVEVO', 'Channa Mereya Unplugged Lyric Video - ADHM | Ranbir, Anushka | Arijit Singh'),
    v('fan', 291, '18M', 'seventyskye', 'Arijit Singh - Channa Mereya (lyrics) Ae Dil Hai Mushkil'),
    v('ok', 346, '432M', 'Sony Music India', 'Channa Mereya - Lyric Video | Ae Dil Hai Mushkil | Karan Johar | Ranbir')]],
  ['a short clip from the label is refused', { title: 'Señorita', artist: 'Farhan Akhtar, Hrithik Roshan & Abhay Deol', album: 'Zindagi Na Milegi Dobara (Original Motion Picture Soundtrack)', dur: 230 }, 'full', [
    v('clip', 91, '2.3M', 'T-Series', "'Senorita' (Official video song) 'Zindagi Na Milegi Dobara'"),
    v('other', 205, '2B', 'Shawn Mendes', 'Shawn Mendes, Camila Cabello - Señorita'),
    v('full', 249, '95M', 'T-Series', 'Lyrical : Senorita | Zindagi Na Milegi Dobara | Farhan Akhtar, Hrithik Roshan')]],
  ['same name from another film is refused', { title: 'Tere Bina', artist: 'Arijit Singh & Aakanksha Sharma', album: '1921 (Original Motion Picture Soundtrack)', dur: 252 }, null, [
    v('shorgul', 0, '1M', 'Zee Music Company', 'Tere Bina - FULL SONG | SHORGUL | Arijit Singh | Niladri Kumar'),
    v('cut', 167, '17M', 'Zee Music Company', 'Tere Bina | 1921 |Zareen Khan & Karan Kundrra|Arijit Singh & Aakanksha Sharma'),
    v('fan', 252, '6M', 'Musicroo', 'Arijit Singh: Tere Bina (Lyrics) | 1921 | Aakanksha Sharma')]],
  ['a remix needs the remix', { title: 'Blinding Lights (Remix)', artist: 'The Weeknd & ROSALÍA', album: 'Blinding Lights (Remix) - Single', dur: 216 }, 'remix', [
    v('orig', 204, '887M', 'The Weeknd', 'The Weeknd - Blinding Lights (Official Audio)'),
    v('remix', 215, '40M', 'The Weeknd', 'The Weeknd ft. ROSALÍA - Blinding Lights [Remix] (Official Lyric Video)')]],
  ['a different live recording is refused', { title: 'Someone Like You (Live from the BRITs)', artist: 'Adele', album: 'Someone Like You', dur: 311 }, null, [
    v('largo', 0, '60M', 'Adele', 'Adele - Someone Like You (Live at Largo)')]],
  ['fan channels named after the artist are refused', { title: 'Hello', artist: 'Adele', album: '25', dur: 296 }, 'official', [
    v('fan', 296, '7.4M', 'Adele fasbrasil', 'Adele - Hello'),
    v('cover', 296, '1.6K', 'Isabella Ramos', 'Hello - Adele (Lyrics)'),
    v('nrj', 0, '110M', 'Adele', 'Adele - Hello (Live at the NRJ Awards)'),
    v('official', 367, '3.2B', 'Adele', 'Adele - Hello (Official Music Video)')]],
  ['a label upload titled in Hindi counts when the length is exact', { title: 'Agar Tum Saath Ho', artist: 'Alka Yagnik & Arijit Singh', album: 'Tamasha (Original Motion Picture Soundtrack)', dur: 341 }, 'audio', [
    v('fan', 342, '53M', 'Sankalp', 'Agar Tum Saath Ho | Tamasha | Alka Yagnik Arijit Singh | Lyrics Song'),
    v('cut', 192, '184M', 'T-Series', "अगर तुम साथ हो 'पूरा वीडियो गाना | तमाशा | रणबीर कपूर, दीपिका पादुकोण"),
    v('audio', 342, '465M', 'T-Series', 'अगर तुम साथ हो पूरा ऑडियो गाना | तमाशा | रणबीर कपूर, दीपिका पादुकोण | टी-सीरिज')]],
  ['loops and compilations are refused', { title: 'Husn', artist: 'Anuv Jain', album: 'Husn - Single', dur: 218 }, 'mv', [
    v('loop', 3831, '2.5K', 'HOUR LOOP EVERYDAY', 'Anuv Jain - HUSN (Official Video) | 1 HOUR LOOP'),
    v('mash', 239, '77M', 'Gravero', 'Let Her Go x Husn (Gravero Mashup) | Anuv Jain'),
    v('concert', 262, '57K', 'TheDubaiLifeVlogs', 'Husn | Anuv Jain | Dubai Concert | Live 2025'),
    v('mv', 240, '309M', 'Anuv Jain', 'Anuv Jain - HUSN (Official Video)')]],
];
for (const [name, song, want, list] of CASES) test(name, () => assert.equal(M.rank(song, list)[0]?.v.id ?? null, want));
