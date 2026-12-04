// Proof-shot: load the built game in headless Chromium and capture a frame.
// Usage: node scripts/proof-shot.mjs [url] [out.png] [waitMs]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://localhost:4173';
const out = process.argv[3] || 'proof-shot.png';
const wait = Number(process.argv[4] || 6000);
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(url, { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(wait);
await page.screenshot({ path: out });
console.log('captured:', out, '| title:', await page.title());
await b.close();
