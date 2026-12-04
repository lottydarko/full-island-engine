// Gameplay recorder: drive the built game in headless Chromium and record video.
// Usage: node scripts/record-gameplay.mjs [url] [outDir] [seconds]
// Records WebM via Playwright context video; scripted keys can be added below.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const url = process.argv[2] || 'http://localhost:4173';
const dir = process.argv[3] || 'recordings';
const secs = Number(process.argv[4] || 8);
mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ headless: process.env.HEADLESS !== "0" });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir, size: { width: 1280, height: 720 } } });
const page = await ctx.newPage();
await page.goto(url, { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(secs * 1000);
const video = page.video();
await ctx.close();
await b.close();
console.log('recorded:', await video.path());
