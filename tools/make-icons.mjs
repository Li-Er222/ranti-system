/**
 * 生成 PWA 图标（依赖本机 Chrome + playwright-core）。
 * 用法：node tools/make-icons.mjs
 */
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../icons');
const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) {
  console.error('未找到可用的 Chrome / Edge 可执行文件');
  process.exit(1);
}

const LOGO = `
  <path d="M100 13 176 56.5v87L100 187 24 143.5v-87Z" fill="rgba(94,231,255,0.08)" stroke="url(#g1)" stroke-width="8.5"/>
  <path d="M100 31 160.5 66v70L100 169 39.5 136V66Z" stroke="rgba(94,231,255,0.28)" stroke-width="4" stroke-dasharray="10 12"/>
  <path d="M110 46c2.5 14-4.5 24.5-13.5 34-7.5 8-12.5 15-11.5 24.5 1 8.5 8.5 14 16.5 12.5 9.5-2 14-10.5 13-19.5 10.5 8 17 19 17 31 0 17.5-14.5 30.5-33 30.5-20 0-35-14.5-35-34.5 0-15.5 9-25.5 21-36 10.5-10 22-22 26-42.5Z" fill="url(#g2)"/>
  <circle cx="100" cy="133.5" r="10.5" fill="#f4fdff" fill-opacity="0.95"/>
`;

function iconSvg({ size = 512, fullBleed = false, safeScale = 1 }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0b1b33"/><stop offset="0.55" stop-color="#060d1c"/><stop offset="1" stop-color="#0a0f2a"/>
    </linearGradient>
    <radialGradient id="halo" cx="0.5" cy="0.42" r="0.55">
      <stop offset="0" stop-color="#20c8ff" stop-opacity="0.42"/>
      <stop offset="0.55" stop-color="#2a66ff" stop-opacity="0.14"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="g1" x1="20" y1="15" x2="180" y2="185" gradientUnits="userSpaceOnUse">
      <stop stop-color="#9df6ff"/><stop offset="0.55" stop-color="#4d9dff"/><stop offset="1" stop-color="#9a86ff"/>
    </linearGradient>
    <linearGradient id="g2" x1="70" y1="45" x2="130" y2="155" gradientUnits="userSpaceOnUse">
      <stop stop-color="#e2fdff"/><stop offset="0.5" stop-color="#5ee7ff"/><stop offset="1" stop-color="#6e8bff"/>
    </linearGradient>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="4" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect x="0" y="0" width="200" height="200" rx="${fullBleed ? 0 : 44}" fill="url(#bg)"/>
  <rect x="0" y="0" width="200" height="200" rx="${fullBleed ? 0 : 44}" fill="url(#halo)"/>
  <rect x="${fullBleed ? 0 : 3}" y="${fullBleed ? 0 : 3}" width="${fullBleed ? 200 : 194}" height="${fullBleed ? 200 : 194}" rx="${fullBleed ? 0 : 41}" fill="none" stroke="rgba(125,235,255,0.28)" stroke-width="1.6"/>
  <g ${fullBleed ? 'transform="translate(100 100) scale(0.66) translate(-100 -100)"' : safeScale !== 1 ? `transform="translate(100 100) scale(${safeScale}) translate(-100 -100)"` : ''} filter="url(#glow)">
    ${LOGO}
  </g>
</svg>`;
}

const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <defs>
    <linearGradient id="g1" x1="20" y1="15" x2="180" y2="185" gradientUnits="userSpaceOnUse"><stop stop-color="#9df6ff"/><stop offset="0.55" stop-color="#4d9dff"/><stop offset="1" stop-color="#9a86ff"/></linearGradient>
    <linearGradient id="g2" x1="70" y1="45" x2="130" y2="155" gradientUnits="userSpaceOnUse"><stop stop-color="#e2fdff"/><stop offset="0.5" stop-color="#5ee7ff"/><stop offset="1" stop-color="#6e8bff"/></linearGradient>
  </defs>
  <rect width="200" height="200" rx="44" fill="#07101f"/>
  <g>${LOGO}</g>
</svg>`;

const targets = [
  { file: 'icon-512.png', size: 512, fullBleed: false },
  { file: 'icon-192.png', size: 192, fullBleed: false },
  { file: 'icon-maskable-512.png', size: 512, fullBleed: true },
  { file: 'apple-touch-icon.png', size: 180, fullBleed: true },
  { file: 'favicon-32.png', size: 32, fullBleed: false, plain: true },
];

await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, 'favicon.svg'), FAVICON, 'utf8');

const browser = await chromium.launch({ executablePath, headless: true });
for (const t of targets) {
  const page = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
  const svg = iconSvg({ size: t.size, fullBleed: !!t.fullBleed });
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`,
    { waitUntil: 'load' },
  );
  const png = await page.screenshot({
    omitBackground: !t.fullBleed && !t.plain,
    clip: { x: 0, y: 0, width: t.size, height: t.size },
  });
  await writeFile(path.join(OUT, t.file), png);
  await page.close();
  console.log('generated', t.file);
}
await browser.close();
