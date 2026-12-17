/**
 * 生成 Android 原生资源：桌面图标（自适应 / 圆形 / 传统）、启动图、通知栏小图标。
 * 依赖本机 Chrome / Edge + playwright-core（与 tools/make-icons.mjs 相同）。
 * 用法：node tools/make-android-assets.mjs
 * 仅覆盖 android/ 工程中的资源文件，不修改业务代码。
 */
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RES = path.resolve(__dirname, '../android/app/src/main/res');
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

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const LOGO = `
  <path d="M100 13 176 56.5v87L100 187 24 143.5v-87Z" fill="rgba(94,231,255,0.08)" stroke="url(#g1)" stroke-width="8.5"/>
  <path d="M100 31 160.5 66v70L100 169 39.5 136V66Z" stroke="rgba(94,231,255,0.28)" stroke-width="4" stroke-dasharray="10 12"/>
  <path d="M110 46c2.5 14-4.5 24.5-13.5 34-7.5 8-12.5 15-11.5 24.5 1 8.5 8.5 14 16.5 12.5 9.5-2 14-10.5 13-19.5 10.5 8 17 19 17 31 0 17.5-14.5 30.5-33 30.5-20 0-35-14.5-35-34.5 0-15.5 9-25.5 21-36 10.5-10 22-22 26-42.5Z" fill="url(#g2)"/>
  <circle cx="100" cy="133.5" r="10.5" fill="#f4fdff" fill-opacity="0.95"/>
`;

const DEFS = `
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
`;

/** 传统方形圆角图标（与 PWA icon-512 一致） */
function legacyIconSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200">${DEFS}
    <rect x="0" y="0" width="200" height="200" rx="44" fill="url(#bg)"/>
    <rect x="0" y="0" width="200" height="200" rx="44" fill="url(#halo)"/>
    <rect x="3" y="3" width="194" height="194" rx="41" fill="none" stroke="rgba(125,235,255,0.28)" stroke-width="1.6"/>
    <g filter="url(#glow)">${LOGO}</g>
  </svg>`;
}

/** 圆形图标 */
function roundIconSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200">${DEFS}
    <defs><clipPath id="c"><circle cx="100" cy="100" r="100"/></clipPath></defs>
    <g clip-path="url(#c)">
      <rect width="200" height="200" fill="url(#bg)"/>
      <rect width="200" height="200" fill="url(#halo)"/>
      <g transform="translate(100 100) scale(0.9) translate(-100 -100)" filter="url(#glow)">${LOGO}</g>
    </g>
    <circle cx="100" cy="100" r="98" fill="none" stroke="rgba(125,235,255,0.28)" stroke-width="2"/>
  </svg>`;
}

/** 自适应图标前景：透明底 + 居中 LOGO（安全区 66/108dp 内） */
function adaptiveForegroundSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 108 108">${DEFS.replace('x="-40%" y="-40%" width="180%" height="180%"', 'x="-60%" y="-60%" width="220%" height="220%"')}
    <g transform="translate(54 54) scale(0.4) translate(-100 -100)" filter="url(#glow)">${LOGO}</g>
  </svg>`;
}

/** 通知栏小图标：白色火焰剪影（Android 会按系统着色） */
function statIconSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="30 30 140 140">
    <path d="M110 46c2.5 14-4.5 24.5-13.5 34-7.5 8-12.5 15-11.5 24.5 1 8.5 8.5 14 16.5 12.5 9.5-2 14-10.5 13-19.5 10.5 8 17 19 17 31 0 17.5-14.5 30.5-33 30.5-20 0-35-14.5-35-34.5 0-15.5 9-25.5 21-36 10.5-10 22-22 26-42.5Z" fill="#ffffff"/>
  </svg>`;
}

/** 启动图 HTML：深色底 + 光晕 + 图标 + 标题 */
function splashHtml(w, h) {
  const min = Math.min(w, h);
  const icon = Math.round(min * 0.3);
  const title = Math.round(min * 0.09);
  const subtitle = Math.max(9, Math.round(min * 0.026));
  const gap = Math.round(min * 0.055);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:#060d1a;
      font-family:"Microsoft YaHei","PingFang SC","Noto Sans SC",system-ui,sans-serif}
    .stage{position:relative;width:${w}px;height:${h}px;display:flex;flex-direction:column;align-items:center;justify-content:center}
    .glow{position:absolute;left:50%;top:50%;width:${Math.round(min * 0.95)}px;height:${Math.round(min * 0.95)}px;
      transform:translate(-50%,-58%);border-radius:50%;
      background:radial-gradient(circle,rgba(32,200,255,.30) 0%,rgba(42,102,255,.12) 42%,rgba(6,13,26,0) 70%)}
    .grid{position:absolute;inset:0;opacity:.35;
      background-image:linear-gradient(rgba(94,231,255,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(94,231,255,.05) 1px,transparent 1px);
      background-size:${Math.round(min * 0.09)}px ${Math.round(min * 0.09)}px;
      -webkit-mask-image:radial-gradient(circle at 50% 46%,#000 0%,transparent 72%)}
    .icon{position:relative;width:${icon}px;height:${icon}px;margin-top:-${Math.round(gap * 0.9)}px;
      filter:drop-shadow(0 0 ${Math.round(icon * 0.16)}px rgba(60,180,255,.45))}
    .icon svg{display:block;width:100%;height:100%}
    .title{position:relative;margin-top:${gap}px;font-size:${title}px;font-weight:800;letter-spacing:.2em;
      padding-left:.2em;color:#eafcff;text-shadow:0 0 ${Math.round(title * 0.5)}px rgba(80,210,255,.55)}
    .sub{position:relative;margin-top:${Math.round(gap * 0.42)}px;font-size:${subtitle}px;font-weight:600;
      letter-spacing:.44em;padding-left:.44em;color:#5cc8ff}
    .tag{position:absolute;left:0;right:0;bottom:${Math.round(min * 0.07)}px;text-align:center;
      font-size:${Math.max(8, Math.round(min * 0.021))}px;letter-spacing:.2em;color:rgba(150,190,215,.62)}
  </style></head><body><div class="stage">
    <div class="grid"></div><div class="glow"></div>
    <div class="icon">${legacyIconSvg(icon)}</div>
    <div class="title">燃体系统</div>
    <div class="sub">RANTI SYSTEM</div>
    <div class="tag">每日 06:00 系统刷新 · 把健身练成一场升级</div>
  </div></body></html>`;
}

async function shotSvg(page, svg, size, outFile, transparent = true) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`, { waitUntil: 'load' });
  const png = await page.screenshot({ omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, png);
}

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 });
let count = 0;

// 1) 图标
for (const [d, k] of Object.entries(DENSITIES)) {
  const dir = path.join(RES, `mipmap-${d}`);
  const legacy = Math.round(48 * k);
  await shotSvg(page, legacyIconSvg(legacy), legacy, path.join(dir, 'ic_launcher.png'), true);
  await shotSvg(page, roundIconSvg(legacy), legacy, path.join(dir, 'ic_launcher_round.png'), true);
  const fg = Math.round(108 * k);
  await shotSvg(page, adaptiveForegroundSvg(fg), fg, path.join(dir, 'ic_launcher_foreground.png'), true);
  count += 3;
}

// 2) 通知栏小图标
for (const [d, k] of Object.entries(DENSITIES)) {
  const dir = path.join(RES, `drawable-${d}`);
  const s = Math.round(24 * k);
  await shotSvg(page, statIconSvg(s), s, path.join(dir, 'ic_stat_ranti.png'), true);
  count += 1;
}

// 3) 启动图（按原尺寸覆盖）
const splashTargets = [
  ['drawable', 480, 320],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
];
for (const [dirName, w, h] of splashTargets) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(splashHtml(w, h), { waitUntil: 'load' });
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: h } });
  const out = path.join(RES, dirName, 'splash.png');
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, png);
  count += 1;
}

await browser.close();
console.log(`[android-assets] 已生成 ${count} 张原生资源（图标 / 启动图 / 通知图标）`);
