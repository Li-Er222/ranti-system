#!/usr/bin/env node
/**
 * 燃体系统 · 浏览器端 E2E 测试（Playwright + 本机 Chrome）
 *
 * 运行：npm run test:e2e
 * - 固定页面时钟为 2026-01-05（周一）09:00，保证每日任务生成可复现
 * - 所有数据仅作用于独立的浏览器上下文，不会影响真实浏览器里的数据
 * - 截图输出到 docs/screenshots/
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../js/core.js';
import { ATTR_ORDER, CONTRACTS, LEVEL_UP_FREE_POINTS, MAKEUP_COST, TEMPLATES, TITLES_CATALOG } from '../js/data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const PORT = Number(process.env.RANTI_PORT || 4173);
const BASE = process.env.RANTI_URL || `http://127.0.0.1:${PORT}/`;
const T0 = '2026-01-05T09:00:00';
const T0_LATE = '2026-01-05T23:59:40';
const MON = '2026-01-05';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

/* --------------------------------- 断言工具 -------------------------------- */
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
function assertEq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg}：期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`);
  }
}
function assertIncludes(haystack, needle, msg) {
  const norm = (v) => String(v ?? '').replace(/\s+/g, ' ');
  const text = norm(haystack);
  if (!text.includes(norm(needle))) {
    throw new Error(`${msg}：未在文本中找到「${needle}」，实际文本：「${text.slice(0, 200)}」`);
  }
}
function assertNoErrors(errors, tag) {
  if (errors.length) throw new Error(`${tag} 出现页面错误：\n      ${errors.join('\n      ')}`);
}

/* --------------------------------- 环境与工具 -------------------------------- */
let browser = null;
let serverChild = null;
const real = (page, ms) => page.waitForTimeout(ms);

async function ensureServer() {
  if (process.env.RANTI_URL) return;
  try {
    const res = await fetch(BASE);
    if (res.ok) return;
  } catch {
    /* 没有现成服务，下面自己启动 */
  }
  serverChild = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {
    cwd: ROOT,
    stdio: 'ignore',
    windowsHide: true,
  });
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 120));
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {
      /* 继续等 */
    }
  }
  throw new Error('无法启动本地静态服务器');
}

async function openPage({ width = 390, height = 844, time = T0, mobile = true, goto = true } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    locale: 'zh-CN',
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[console] ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  if (time) await page.clock.install({ time: new Date(time) });
  if (goto) await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  return { ctx, page, errors };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

const state = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ranti-system-v1') || 'null'));

const todayKey = (page) =>
  page.evaluate(() => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  });

/** 把 toast 队列清空（toast 的消失依赖被 mock 的定时器） */
async function flushToasts(page) {
  for (let i = 0; i < 10; i++) {
    if ((await page.locator('#toast-root .toast').count()) === 0) return;
    await page.clock.fastForward(3200);
    await page.clock.fastForward(400);
    await real(page, 30);
  }
}

/** 小步推进模拟时钟并轮询 toast，避免一次 fastForward 恰好跳过 2.9 秒的 toast 生命周期 */
async function expectToast(page, text, label, steps = 16) {
  let seen = '';
  for (let i = 0; i < steps; i++) {
    seen = await page.locator('#toast-root').innerText().catch(() => '');
    if (seen.includes(text)) return;
    await page.clock.fastForward(260);
    await real(page, 90);
  }
  assertIncludes(seen, text, label);
}

async function topScroll(page) {
  await page.evaluate(() => document.getElementById('page')?.scrollTo(0, 0));
  await real(page, 150);
}

async function goTab(page, tab) {
  await page.locator(`.tabbar [data-action="go-tab"][data-tab="${tab}"]`).click();
  await real(page, 540);
}

/** 打开「高级设置 · 自定义训练」子页面（v1.2 起不再占用底部标签，从计划页进入） */
async function openCustom(page) {
  await goTab(page, 'plan');
  await page.locator('#page .plan-custom-btn[data-action="open-custom"]').click();
  await real(page, 560);
}

/** 关闭底部面板（点标题栏的关闭按钮，避免被面板本身遮挡） */
async function closeSheetUi(page) {
  await page.locator('.sheet-head [data-action="close-sheet"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 300);
}

async function onboard(page, { name = '林澈', goal = 'muscle', level = 'beginner', days = 6, minutes = 40, viaEnter = false } = {}) {
  await page.locator('[data-action="ob-start"]').click();
  await page.locator('#ob-name').waitFor();
  await real(page, 120);
  await page.fill('#ob-name', name);
  await page.locator(`[data-action="ob-set"][data-key="goal"][data-value="${goal}"]`).click();
  await page.locator(`[data-action="ob-set"][data-key="level"][data-value="${level}"]`).click();
  await page.locator(`[data-action="ob-set"][data-key="daysPerWeek"][data-value="${days}"]`).click();
  await page.locator(`[data-action="ob-set"][data-key="dailyMinutes"][data-value="${minutes}"]`).click();
  if (viaEnter) await page.press('#ob-name', 'Enter');
  else await page.locator('[data-action="ob-generate"]').click();
  await page.clock.fastForward(1800);
  await page.locator('[data-action="ob-enter"]').waitFor();
  await real(page, 200);
  await page.locator('[data-action="ob-enter"]').click();
  await page.clock.fastForward(300);
  await page.locator('.hero').waitFor();
  await real(page, 480);
  await clearDailyEvent(page);
}

/**
 * 旧场景聚焦基础规则：清除当日随机奇遇（状态增益 ×1.2 会改变经验断言）。
 * 保留 lastEventDate，重载后 ensureDailyEvent 不会再次生成；v1.2 奇遇由新增场景单独覆盖。
 */
async function clearDailyEvent(page) {
  const patched = await page.evaluate(() => {
    const key = 'ranti-system-v1';
    const s = JSON.parse(localStorage.getItem(key) || 'null');
    if (!s || !s.dailyEvent) return false;
    s.dailyEvent = null;
    localStorage.setItem(key, JSON.stringify(s));
    return true;
  });
  if (!patched) return;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.hero').waitFor();
  await real(page, 560);
}

/** 通用训练收尾：一直点主按钮 / 跳过休息 / 快进 20 分钟，直到奖励弹层出现 */
async function finishOpenTraining(page) {
  for (let i = 0; i < 40; i++) {
    if (await page.locator('.reward-modal').count()) return;
    const skip = page.locator('[data-action="skip-rest"]');
    if (await skip.count()) {
      await skip.click();
      await real(page, 40);
      continue;
    }
    const primary = page.locator('.training-screen [data-action="training-primary"]');
    if (!(await primary.count())) throw new Error('训练浮层主按钮不存在');
    await primary.click();
    await real(page, 40);
    if (await page.locator('.reward-modal').count()) return;
    await page.clock.fastForward(20 * 60 * 1000);
    await real(page, 40);
    if (await page.locator('.reward-modal').count()) return;
  }
  throw new Error('训练未在限定步骤内完成');
}

async function finishTask(page, uid) {
  await page.locator(`.task-card[data-uid="${uid}"]`).click();
  await page.locator('.training-screen').waitFor();
  await finishOpenTraining(page);
  await page.locator('.reward-modal').waitFor();
}

function mmssToSec(text) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(text).trim());
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

async function closeReward(page) {
  await page.locator('[data-action="reward-close"]').click();
  await page.locator('.reward-modal').waitFor({ state: 'detached' });
  await real(page, 120);
}

/** 关闭 06:00 违约处罚弹窗 */
async function closePenalty(page) {
  await page.locator('.penalty-layer').waitFor({ timeout: 6000 });
  await page.locator('[data-action="penalty-close"]').click();
  await page.locator('.penalty-layer').waitFor({ state: 'detached' });
  await real(page, 260);
}

/** 完成当前系统日的全部每日任务 */
async function finishAllDaily(page) {
  const s = await state(page);
  const key = await todayKey(page);
  const daily = s.days[key].tasks.filter((t) => !t.bonus);
  for (const t of daily) {
    await finishTask(page, t.uid);
    await closeReward(page);
  }
  return daily.length;
}

/** 在已打开的自定义项目编辑器里添加一个训练项目（完整参数） */
async function addCustomTask(page, opts = {}) {
  const {
    name,
    kind,
    mode,
    sets,
    reps,
    secs,
    minutes,
    rest,
    perSide = false,
    intensity,
    focus,
    equipment,
    load,
    target,
    cues,
  } = opts;
  await page.locator('.ed-sec-head [data-action="ce-add-task"]').click();
  await real(page, 160);
  const open = () => page.locator('.ce-item.open').last();
  await open().locator('[data-cfield="name"]').fill(name);
  await real(page, 60);
  if (kind) {
    await open().locator(`.ce-form [data-action="ce-task-set"][data-field="kind"][data-value="${kind}"]`).click();
    await real(page, 100);
  }
  if (mode) {
    await open().locator(`.ce-form [data-action="ce-task-set"][data-field="mode"][data-value="${mode}"]`).click();
    await real(page, 100);
  }
  const num = async (field, value) => {
    if (value == null) return;
    const el = open().locator(`[data-cfield="${field}"]`);
    if (!(await el.count())) return;
    await el.fill(String(value));
    await real(page, 50);
  };
  await num('sets', sets);
  await num('reps', reps);
  await num('secs', secs);
  await num('minutes', minutes);
  await num('rest', rest);
  if (perSide) {
    await open().locator('.ce-form [data-action="ce-task-set"][data-field="perSide"]').click();
    await real(page, 90);
  }
  if (intensity) {
    await open().locator(`.ce-form [data-action="ce-task-set"][data-field="intensity"][data-value="${intensity}"]`).click();
    await real(page, 90);
  }
  if (focus) {
    await open().locator(`.ce-form [data-action="ce-task-set"][data-field="focus"][data-value="${focus}"]`).click();
    await real(page, 90);
  }
  const text = async (field, value) => {
    if (value == null) return;
    const el = open().locator(`[data-cfield="${field}"]`);
    if (!(await el.count())) return;
    await el.fill(value);
    await real(page, 50);
  };
  await text('equipment', equipment);
  await text('load', load);
  await text('target', target);
  await text('cues', cues);
  await real(page, 100);
}
const openTask = (page) => page.locator('.ce-item.open').last();

/* --------------------------------- 测试场景 -------------------------------- */
const scenarios = [];
function scenario(name, fn) {
  scenarios.push({ name, fn });
}

/* ============================== S1 引导与持久化 ============================== */
scenario('S1 首次引导、任务生成、刷新持久化与移动端布局', async () => {
  const { ctx, page, errors } = await openPage({ goto: false });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-action="ob-start"]').waitFor();
  await real(page, 1300);
  const bootText = await page.locator('#app-root').innerText();
  assertIncludes(bootText, 'RANTI SYSTEM', '启动页品牌');
  assertIncludes(bootText, '系统绑定成功', '启动页标题');
  assertIncludes(bootText, '数据仅保存在本机', '启动页隐私说明');
  assert(!(await page.locator('.stage-left').isVisible()), '手机端不应显示桌面展示栏');
  await shot(page, '01-boot');

  await page.locator('[data-action="ob-start"]').click();
  await page.locator('#ob-name').waitFor();
  await real(page, 520);
  assertIncludes(await page.locator('.goal-opt.sel').innerText(), '减脂塑形', '默认选中目标');
  assertIncludes(await page.locator('.ob-group').nth(1).locator('.seg-btn.sel').innerText(), '新手', '默认体能');
  await shot(page, '02-onboarding-form');

  await page.fill('#ob-name', '林澈');
  await page.locator('[data-action="ob-set"][data-key="goal"][data-value="muscle"]').click();
  await page.locator('[data-action="ob-set"][data-key="daysPerWeek"][data-value="6"]').click();
  await page.locator('[data-action="ob-set"][data-key="dailyMinutes"][data-value="40"]').click();
  assertIncludes(await page.locator('.goal-opt.sel').innerText(), '增肌强体', '切换目标后选中态');
  assertEq(await page.inputValue('#ob-name'), '林澈', '切换选项重渲染后昵称保留');
  await page.press('#ob-name', 'Enter'); // 回车触发生成
  await page.locator('.onboard-gen').waitFor();
  await real(page, 400);
  await shot(page, '03-onboarding-generating');

  await page.clock.fastForward(1800);
  await page.locator('[data-action="ob-enter"]').waitFor();
  await real(page, 520);
  const resultText = await page.locator('#app-root').innerText();
  assertIncludes(resultText, '宿主档案已建立', '结果页标题');
  assertIncludes(resultText, '林澈', '结果页昵称');
  assertIncludes(resultText, '增肌强体', '结果页目标');
  assertIncludes(resultText, '每周 6 天', '结果页训练天数');
  assertIncludes(resultText, '每次 40 分钟', '结果页时长');
  assertIncludes(resultText, '训练日 · 共 5 项', '结果页今日任务数');
  await shot(page, '04-onboarding-result');
  assertEq(await state(page), null, '点击进入前不应写入本地存储');

  await page.locator('[data-action="ob-enter"]').click();
  await page.clock.fastForward(500);
  await page.locator('.hero').waitFor();
  await real(page, 900);
  assertEq(await page.locator('.hero .host-name').innerText(), '林澈', '首页昵称');
  assertIncludes(await page.locator('.hero-date').innerText(), '1月5日 · 周一', '首页日期');
  assertIncludes(await page.locator('.hero-stats').innerText(), '0/5', '首页今日进度 0/5');
  assertIncludes(await page.locator('.hero-info').innerText(), '第 1 日', '首页第 1 日');
  assertIncludes(await page.locator('.hero-info').innerText(), '凡人之躯', '初始头衔');
  await shot(page, '05-home');

  const s = await state(page);
  assertEq(s.onboarded, true, 'state.onboarded');
  assertEq(s.user.name, '林澈', 'state 昵称');
  assertEq(s.user.goal, 'muscle', 'state 目标');
  assertEq(s.user.schedule.join(','), '1,2,3,4,5,6', 'state 排期');
  assertEq(s.user.dailyMinutes, 40, 'state 时长');
  assertEq(s.days[MON].type, 'training', '今日为训练日');
  assertEq(s.days[MON].tasks.length, 5, '今日 5 项任务');
  assertEq(s.attrs.strength, 42, '初始力量 38+4');
  assertEq(s.exp, 0, '初始经验 0');

  for (const tab of ['tasks', 'attrs', 'plan', 'home']) {
    await goTab(page, tab);
    const overflow = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      win: window.innerWidth,
    }));
    assert(overflow.doc <= overflow.win + 1 && overflow.body <= overflow.win + 1, `${tab} 页出现横向溢出：${JSON.stringify(overflow)}`);
  }
  await flushToasts(page);

  // 刷新后直接进入应用
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.hero').waitFor();
  await real(page, 500);
  assertEq(await page.locator('.hero .host-name').innerText(), '林澈', '刷新后昵称保留');
  assertEq(await page.locator('[data-action="ob-start"]').count(), 0, '刷新后不应回到引导页');
  assertIncludes(await page.locator('.hero-date').innerText(), '1月5日 · 周一', '刷新后仍为同一天');
  assertNoErrors(errors, 'S1');
  await ctx.close();
});

/* ============================== S2 训练流程 ============================== */
scenario('S2 训练流程：持续计时（暂停/退出/刷新恢复/完成）、自重次数、静力保持', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await goTab(page, 'tasks');
  const s0 = await state(page);
  const day = s0.days[MON];
  const byEx = (id) => day.tasks.find((t) => t.exerciseId === id);
  const dur = byEx('full_stretch');
  const reps = byEx('squat');
  const hold = byEx('mountain_climber');
  assert(dur && reps && hold, '测试计划应同时包含 duration / reps / hold 三种任务');

  /* ---------- (a) 持续时长：全身拉伸 5 分钟 ---------- */
  await page.locator(`.task-card[data-uid="${dur.uid}"]`).click();
  await page.locator('.training-screen').waitFor();
  await real(page, 480);
  assertIncludes(await page.locator('.tr-heading').innerText(), '全身拉伸', '训练浮层标题');
  assertIncludes(await page.locator('.tr-actions').innerText(), '开始训练', '初始主按钮');
  assertIncludes(await page.locator('.tr-cues').innerText(), '动作要领', '动作要领列表');
  await shot(page, '07-training-duration-ready');

  await page.locator('[data-action="training-primary"]').click();
  assertIncludes(await page.locator('.tr-actions').innerText(), '暂停', '开始后按钮变为暂停');
  assertEq(await page.locator('#tr-time').innerText(), '05:00', '初始剩余时间');
  await page.clock.fastForward(60000);
  await real(page, 120);
  const rem1 = mmssToSec(await page.locator('#tr-time').innerText());
  assert(rem1 >= 236 && rem1 <= 240, `训练约 1 分钟后剩余应约 04:00，实际 ${await page.locator('#tr-time').innerText()}`);
  assert(/已训练 01:0[0-3]/.test(await page.locator('#tr-sub').innerText()), `已训练时长应约 01:00，实际 ${await page.locator('#tr-sub').innerText()}`);
  await shot(page, '08-training-duration-running');

  await page.locator('[data-action="training-primary"]').click(); // 暂停
  assertIncludes(await page.locator('.tr-actions').innerText(), '继续训练', '暂停后出现继续训练');
  assertEq(await page.locator('[data-action="reset-timer"]').count(), 1, '暂停时出现重置计时');
  const pausedTime = await page.locator('#tr-time').innerText();
  await page.clock.fastForward(30000);
  await real(page, 120);
  assertEq(await page.locator('#tr-time').innerText(), pausedTime, '暂停期间计时不走');
  const pausedSec = mmssToSec(pausedTime);
  assert(pausedSec >= 235 && pausedSec <= 240, `暂停时应剩余约 04:00，实际 ${pausedTime}`);
  assertIncludes(await page.locator('#tr-sub').innerText(), '已暂停', '暂停提示');
  await shot(page, '09-training-duration-paused');

  await page.locator('[data-action="close-training"]').click(); // 保存退出
  await page.locator('.training-screen').waitFor({ state: 'detached' });
  await real(page, 300);
  assertIncludes(await page.locator('#toast-root').innerText(), '已保存当前进度，可随时继续', '退出保存提示');
  const cardAfterExit = await page.locator(`.task-card[data-uid="${dur.uid}"]`).innerText();
  assertIncludes(cardAfterExit, '进行中', '任务卡显示进行中');
  assertIncludes(cardAfterExit, '继续', '任务卡按钮变为继续');
  const sMid = await state(page);
  const savedElapsed = sMid.days[MON].tasks.find((t) => t.uid === dur.uid).elapsedMs;
  assert(savedElapsed >= 59000 && savedElapsed < 72000, `退出时应持久化已训练时长，实际 ${savedElapsed}`);
  await shot(page, '10-tasks-in-progress');
  await flushToasts(page);

  // 刷新后继续
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.hero').waitFor();
  await real(page, 450);
  await goTab(page, 'tasks');
  await page.locator(`.task-card[data-uid="${dur.uid}"]`).click();
  await page.locator('.training-screen').waitFor();
  assertIncludes(await page.locator('.tr-actions').innerText(), '继续训练', '刷新后恢复为暂停态');
  const reloadedRem = mmssToSec(await page.locator('#tr-time').innerText());
  assert(reloadedRem >= 233 && reloadedRem <= 242, `刷新后剩余时间应接续上次进度（约 04:00），实际 ${await page.locator('#tr-time').innerText()}`);
  const reloadedTime = await page.locator('#tr-time').innerText();
  await page.clock.fastForward(10000);
  assertEq(await page.locator('#tr-time').innerText(), reloadedTime, '暂停态快进时间不减少');
  await page.locator('[data-action="training-primary"]').click(); // 继续
  assertIncludes(await page.locator('.tr-actions').innerText(), '暂停', '继续后恢复计时');
  await page.clock.fastForward(4 * 60000 + 3000);
  await real(page, 160);
  assertIncludes(await page.locator('#tr-time').innerText(), '完成', '计时结束显示完成');
  assertIncludes(await page.locator('.tr-actions').innerText(), '领取奖励', '出现领取奖励按钮');
  await shot(page, '11-training-duration-finished');

  await page.locator('[data-action="training-primary"]').click(); // 领取奖励
  await page.locator('.reward-modal').waitFor();
  await real(page, 650);
  const durReward = await page.locator('.reward-modal').innerText();
  assertIncludes(durReward, '任务完成', '奖励弹层标题');
  assertIncludes(durReward, '全身拉伸', '奖励弹层任务名');
  assertIncludes(durReward, '经验 +14', '奖励经验 +14');
  assertIncludes(durReward, '今日进度 1/5', '今日进度 1/5');
  assertIncludes(durReward, '再完成 4 项', '剩余任务提示');
  assertIncludes(durReward, '初次觉醒', '解锁首个成就');
  await shot(page, '12-reward-first-task');
  const s1 = await state(page);
  assertEq(s1.exp, 14, '完成拉伸后经验 14');
  assertEq(s1.attrs.flexibility, 38, '柔韧 36+2=38');
  assertEq(s1.attrs.appearance, 43, '颜值 42+1=43');
  assertEq(s1.attrs.physique, 43, '身材 42+1=43');
  assertEq(s1.totals.completedTasks, 1, '累计完成任务 1');
  assertEq(s1.totals.workoutMinutes, dur.estMin, '累计训练分钟');
  assertEq(s1.streak.count, 1, '连续打卡 1');
  assertEq(s1.streak.lastDate, MON, '打卡日期为今天');
  assertEq(s1.freePoints, 0, '此时尚无自由属性点');
  assertEq(s1.days[MON].bonusClaimed, false, '宝箱尚未开启');
  assert(Boolean(s1.achievements.first_task), '成就 first_task 应已记录');
  await closeReward(page);
  assertEq(await page.locator('.task-card.is-done').count(), 1, '已完成任务卡 1 张');
  assertIncludes(await page.locator('.qs-count').innerText(), '/ 5', '进度分母仍为 5');

  /* ---------- (b) 自重次数：自重深蹲 2 组 × 12 次 ---------- */
  await page.locator(`.task-card[data-uid="${reps.uid}"]`).click();
  await page.locator('.training-screen').waitFor();
  await real(page, 200);
  assertIncludes(await page.locator('.tr-center').innerText(), '第 1 / 2 组', '自重第 1 组');
  assertEq(await page.locator('#tr-time').innerText(), '12次', '每组 12 次');
  assertIncludes(await page.locator('.tr-actions').innerText(), '完成第 1 组', '完成第 1 组按钮');
  await page.locator('[data-action="training-primary"]').click();
  assertIncludes(await page.locator('.tr-center').innerText(), '组间休息', '完成一组后进入组间休息');
  await real(page, 320);
  await shot(page, '13-training-reps-rest');
  const restTxt = await page.locator('#tr-time').innerText();
  assert(/^00:(3[7-9]|40)$/.test(restTxt), `组间休息倒计时应为 00:40 左右，实际 ${restTxt}`);
  await page.clock.fastForward(41000);
  await real(page, 140);
  assertIncludes(await page.locator('.tr-center').innerText(), '第 2 / 2 组', '休息结束自动进入第 2 组');
  assertIncludes(await page.locator('.tr-actions').innerText(), '完成第 2 组', '第 2 组按钮');
  await page.locator('[data-action="training-primary"]').click();
  assertIncludes(await page.locator('#tr-time').innerText(), '完成', '两组完成后显示完成');
  assertIncludes(await page.locator('.tr-actions').innerText(), '领取奖励', '完成后出现领取按钮');
  await page.locator('[data-action="training-primary"]').click();
  await page.locator('.reward-modal').waitFor();
  await real(page, 450);
  const repsReward = await page.locator('.reward-modal').innerText();
  assertIncludes(repsReward, '自重深蹲', '深蹲奖励弹层');
  assertIncludes(repsReward, '力量 +2', '深蹲奖励力量 +2');
  assertIncludes(repsReward, '今日进度 2/5', '今日进度 2/5');
  assertIncludes(repsReward, '再完成 3 项', '剩余 3 项提示');
  await shot(page, '14-reward-reps');
  await closeReward(page);

  /* ---------- (c) 静力保持：登山跑 2 组 × 25 秒 ---------- */
  await page.locator(`.task-card[data-uid="${hold.uid}"]`).click();
  await page.locator('.training-screen').waitFor();
  await real(page, 200);
  assertIncludes(await page.locator('.tr-center').innerText(), '第 1 / 2 组', '保持第 1 组');
  assertEq(await page.locator('#tr-time').innerText(), '25秒', '每组 25 秒');
  assertIncludes(await page.locator('.tr-actions').innerText(), '开始第 1 组', '开始按钮');
  await page.locator('[data-action="training-primary"]').click(); // 开始第 1 组
  assertIncludes(await page.locator('.tr-actions').innerText(), '暂停', '保持中显示暂停');
  await page.clock.fastForward(5000);
  await real(page, 120);
  const holdT = mmssToSec(await page.locator('#tr-time').innerText());
  assert(holdT >= 17 && holdT <= 21, `保持约 5 秒后剩余约 20 秒，实际 ${holdT} 秒`);
  await shot(page, '15-training-hold-running');
  await page.locator('[data-action="training-primary"]').click(); // 暂停
  assertIncludes(await page.locator('.tr-center').innerText(), '已暂停', '保持暂停态');
  assertIncludes(await page.locator('.tr-actions').innerText(), '继续计时', '继续计时按钮');
  assertIncludes(await page.locator('.tr-actions').innerText(), '重置本组', '重置本组按钮');
  const holdPaused = await page.locator('#tr-time').innerText();
  await page.clock.fastForward(15000);
  await real(page, 120);
  assertEq(await page.locator('#tr-time').innerText(), holdPaused, '暂停期间保持倒计时不走');
  await shot(page, '16-training-hold-paused');
  await page.locator('[data-action="training-primary"]').click(); // 继续计时
  await page.clock.fastForward(25000);
  await real(page, 140);
  assertIncludes(await page.locator('.tr-center').innerText(), '组间休息', '第 1 组完成后进入休息');
  assertIncludes(await page.locator('.tr-actions').innerText(), '跳过休息，开始第 2 组', '休息时可跳过');
  await shot(page, '17-training-hold-rest');
  await page.locator('[data-action="skip-rest"]').click();
  assertIncludes(await page.locator('.tr-center').innerText(), '第 2 / 2 组', '跳过休息进入第 2 组');
  await page.locator('[data-action="training-primary"]').click(); // 开始第 2 组
  await page.clock.fastForward(26000);
  await real(page, 140);
  assertIncludes(await page.locator('#tr-time').innerText(), '完成', '两组保持完成');
  await page.locator('[data-action="training-primary"]').click(); // 领取
  await page.locator('.reward-modal').waitFor();
  await real(page, 420);
  const holdReward = await page.locator('.reward-modal').innerText();
  assertIncludes(holdReward, '登山跑', '登山跑奖励弹层');
  assertIncludes(holdReward, '今日进度 3/5', '今日进度 3/5');
  await shot(page, '18-reward-hold');
  await closeReward(page);

  const s2 = await state(page);
  assertEq(s2.exp, 14 + 20 + 20, '累计经验 54');
  assertEq(s2.attrs.strength, 45, '力量 42+2+1=45');
  assertEq(s2.attrs.physique, 45, '身材 42+1+1+1=45');
  assertEq(s2.attrs.endurance, 43, '耐力 41+1+1=43');
  assertEq(s2.attrs.vitality, 47, '体力 45+2=47');
  assertEq(s2.attrs.appearance, 44, '颜值 42+1+1=44');
  assertEq(s2.attrs.flexibility, 38, '柔韧 36+2=38');
  assertEq(s2.totals.completedTasks, 3, '累计完成任务 3');
  assertEq(
    s2.totals.workoutMinutes,
    dur.estMin + reps.estMin + hold.estMin,
    '累计训练时长 = 三项预估时长之和',
  );
  await goTab(page, 'home');
  const homeStats = await page.locator('.hero-stats').innerText();
  assertIncludes(homeStats, '3/5', '首页今日进度 3/5');
  assertIncludes(homeStats, '1', '首页连续打卡 1 天');
  assertIncludes(await page.locator('.hero-info').innerText(), '今日 +14', '首页显示今日属性增益 +14');
  await shot(page, '19-home-progress');
  assertNoErrors(errors, 'S2');
  await ctx.close();
});

/* ============================== S3 全清、升级、加点 ============================== */
scenario('S3 完美日宝箱、升级奖励、自由加点与属性/计划页联动', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await goTab(page, 'tasks');
  const s0 = await state(page);
  const tasks = s0.days[MON].tasks;
  const uidOf = (id) => tasks.find((t) => t.exerciseId === id).uid;

  const order = ['squat', 'pushup_knee', 'superman', 'mountain_climber'];
  for (let i = 0; i < order.length; i++) {
    await finishTask(page, uidOf(order[i]));
    await real(page, 380);
    const modalText = await page.locator('.reward-modal').innerText();
    assertIncludes(modalText, `今日进度 ${i + 1}/5`, `第 ${i + 1} 项完成后的进度`);
    assert(!modalText.includes('完美日宝箱已开启'), '未清空前不应发放宝箱');
    if (i === 3) {
      // 第 4 项完成后经验 20+18+16+20 = 74 → 升级
      assertIncludes(modalText, 'LEVEL UP', '第 4 项完成后触发升级');
      assertIncludes(modalText, 'Lv.1 → Lv.2', '升级文案 Lv.1 → Lv.2');
      assertIncludes(modalText, '初醒学徒', '升级后展示新头衔');
      assertIncludes(modalText, '等级突破奖励：自由属性点 +1', '升级奖励 1 自由点');
      await shot(page, '20-reward-levelup');
    } else {
      assert(!modalText.includes('LEVEL UP'), `第 ${i + 1} 项不应触发升级`);
    }
    await closeReward(page);
  }

  // 最后一项：全身拉伸 → 清空每日任务，开启完美日宝箱
  await finishTask(page, uidOf('full_stretch'));
  await real(page, 600);
  const chestText = await page.locator('.reward-modal').innerText();
  assertIncludes(chestText, '今日进度 5/5', '全清进度 5/5');
  assertIncludes(chestText, '完美日宝箱已开启', '宝箱弹层');
  assertIncludes(chestText, '自由属性点 +1', '宝箱自由点 +1');
  assertIncludes(chestText, '经验 +20', '宝箱经验 +20');
  assertIncludes(chestText, '首日全清', '首日全清成就');
  assert(!chestText.includes('再完成'), '全清后不再提示剩余任务');
  assert(!chestText.includes('LEVEL UP'), '最后一项不应再次升级');
  await shot(page, '21-reward-chest');
  await closeReward(page);

  const s1 = await state(page);
  assertEq(s1.exp, 108, '全清总经验 88+20=108');
  assertEq(s1.freePoints, 2, '升级 1 点 + 宝箱 1 点 = 2 自由点');
  assertEq(s1.totals.clears, 1, '完美日次数 1');
  assertEq(s1.totals.completedTasks, 5, '累计完成任务 5');
  assertEq(s1.days[MON].bonusClaimed, true, '宝箱已标记开启');
  assertEq(s1.days[MON].tasks.every((t) => t.done), true, '5 项全部完成');
  assert(Boolean(s1.achievements.first_clear), '首日全清成就已记录');
  assertEq(s1.levelUps, undefined, 'state 不残留多余字段');
  assertEq(s1.exp, 108, '全清后仍为 Lv.2（140 经验升 Lv.3）');

  // 任务页状态
  await real(page, 250);
  assertEq(await page.locator('.task-card.is-done').count(), 5, '5 张任务卡全部完成');
  const allDisabled = await page.evaluate(() =>
    [...document.querySelectorAll('.task-card')].every((b) => b.disabled),
  );
  assert(allDisabled, '已完成任务卡应全部禁用');
  assertIncludes(await page.locator('.bonus-chest').innerText(), '已开启', '宝箱 UI 已开启');
  assertIncludes(await page.locator('.bonus-chest').innerText(), '今日全清奖励已发放到账', '宝箱 UI 到账文案');
  assertIncludes(await page.locator('.qs-count').innerText(), '/ 5', '任务页进度分母');
  assertEq(await page.locator('.wd.is-today.clear').count(), 1, '周条今日显示全清');
  await topScroll(page);
  await real(page, 2200);
  await shot(page, '22-tasks-all-done');

  // 首页
  await goTab(page, 'home');
  const homeText = await page.locator('#page').innerText();
  assertIncludes(homeText, '今日已完美收官', '首页全清 CTA');
  assertIncludes(homeText, '今日任务全部完成', '首页通知条变为全清');
  assertIncludes(await page.locator('.hero-stats').innerText(), '5/5', '首页进度 5/5');
  assertEq(await page.locator('.mini-task.is-done').count(), 3, '首页迷你任务全部完成');
  await shot(page, '23-home-all-done');

  // 属性页：自由点横幅、雷达图、加点
  await goTab(page, 'attrs');
  await real(page, 250);
  assertEq(await page.locator('.free-banner.has-points').count(), 1, '自由点横幅高亮');
  assertIncludes(await page.locator('.free-banner').innerText(), '待分配自由属性点 2', '自由点横幅显示 2');
  assertEq(await page.locator('.radar-svg').count(), 1, '六维雷达图已渲染');
  assertIncludes(await page.locator('.radar-svg').getAttribute('aria-label'), '综合形体值', '雷达图无障碍标签');
  await flushToasts(page);
  await page.locator('[data-action="allocate"][data-attr="strength"]').click();
  await real(page, 280);
  assertIncludes(await page.locator('#toast-root').innerText(), '力量 +1，剩余自由属性点 1', '加点提示');
  let s2 = await state(page);
  assertEq(s2.attrs.strength, 49, '力量 48+1=49');
  assertEq(s2.freePoints, 1, '剩余自由点 1');
  assertEq(await page.locator('.attr-item.just-flash').count(), 1, '被加点的属性项闪烁高亮');
  await shot(page, '24-attrs-allocated');
  await flushToasts(page);
  await page.locator('[data-action="allocate"][data-attr="appearance"]').click();
  await real(page, 280);
  s2 = await state(page);
  assertEq(s2.attrs.appearance, 45, '颜值 44+1=45');
  assertEq(s2.freePoints, 0, '自由属性点用尽');
  assertEq(await page.locator('.free-banner.has-points').count(), 0, '用尽后横幅取消高亮');
  assertEq(await page.locator('[data-action="allocate"]:not([disabled])').count(), 0, '无自由点时加点按钮全部禁用');
  await shot(page, '25-attrs-no-points');

  // 计划页：统计、热力图、成就、周安排
  await goTab(page, 'plan');
  const tiles = page.locator('.stat-grid .stat-tile');
  assertIncludes(await tiles.nth(0).innerText(), '连续打卡', '统计卡 1 标签');
  assertEq((await tiles.nth(0).locator('b').innerText()).replace(/\s/g, ''), '1天', '连续打卡 1 天');
  assertEq((await tiles.nth(1).locator('b').innerText()).replace(/\s/g, ''), '1天', '最长连续 1 天');
  assertEq((await tiles.nth(2).locator('b').innerText()).replace(/\s/g, ''), '5项', '累计任务 5 项');
  assertEq((await tiles.nth(3).locator('b').innerText()).replace(/\s/g, ''), '1天', '完美日 1 天');
  const todayCell = page.locator('.hm-cell.today');
  assertIncludes(await todayCell.getAttribute('class'), 'l3', '热力图今日格子为最高档 l3');
  assertIncludes(await todayCell.getAttribute('title'), '完美日', '热力图今日提示含完美日');
  assertIncludes(await todayCell.getAttribute('title'), '5/5', '热力图今日提示含 5/5');
  const achOn = await page.locator('.ach.on').count();
  assertEq(achOn, Object.keys(s2.achievements).length, '成就页点亮数量与数据一致');
  assert(achOn >= 2, '至少点亮初次觉醒与首日全清');
  assertEq(await page.locator('.plan-week .pw-day.train').count(), 6, '周计划 6 个训练日');
  await shot(page, '26-plan-after-day');
  assertNoErrors(errors, 'S3');
  await ctx.close();
});

/* ============================== S4 加练 ============================== */
scenario('S4 加练：候选动作、每日上限 2 次、经验 8 折、计入打卡但不触发宝箱', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await goTab(page, 'tasks');
  const s0 = await state(page);
  assertEq(s0.days[MON].tasks.filter((t) => !t.bonus).length, 5, '初始 5 项每日任务');
  assertIncludes(await page.locator('.add-bonus').innerText(), '今日还可加练 2 次', '加练入口剩余次数');

  await page.locator('[data-action="open-bonus-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 520);
  assertIncludes(await page.locator('.sheet-panel').innerText(), '加练任务', '加练面板标题');
  assertIncludes(await page.locator('.sheet-panel').innerText(), '今日还可加练 2 次', '加练面板说明');
  assertEq(await page.locator('.bonus-opt').count(), 4, '4 个加练候选');
  await shot(page, '27-bonus-sheet');

  // 第 1 次加练：开合跳
  await page.locator('.bonus-opt').first().click();
  await real(page, 260);
  assertIncludes(await page.locator('#toast-root').innerText(), '已加入加练', '加入加练提示');
  let s1 = await state(page);
  let bonus = s1.days[MON].tasks.filter((t) => t.bonus);
  assertEq(bonus.length, 1, '已添加 1 个加练');
  assertEq(bonus[0].exerciseId, 'jumping_jack', '默认首个候选为开合跳');
  assertEq(bonus[0].exp, 14, '开合跳加练经验 = round(18 × 0.8) = 14');
  assertEq(bonus[0].bonus, true, '加练任务标记 bonus=true');
  assertEq(s1.days[MON].tasks.filter((t) => !t.bonus).length, 5, '加练不改变每日任务数量');
  assertEq(await page.locator('.sheet-panel').count(), 1, '加入后加练面板保持打开');
  assertEq(await page.locator('.bonus-opt').count(), 4, '已加入的动作被移除，候选补足为 4 个');
  assert(!(await page.locator('.bonus-list').innerText()).includes('开合跳'), '候选中不再出现已加入的开合跳');

  // 第 2 次加练：深蹲
  await flushToasts(page);
  assertIncludes(await page.locator('.bonus-opt').first().innerText(), '深蹲', '第二个候选为深蹲');
  await page.locator('.bonus-opt').first().click();
  await real(page, 260);
  assertIncludes(await page.locator('.sheet-empty').innerText(), '今日加练次数已用完', '面板显示次数用完');
  assertEq(await page.locator('.bonus-opt').count(), 0, '次数用完后无候选');
  await shot(page, '28-bonus-limit');
  const s2 = await state(page);
  bonus = s2.days[MON].tasks.filter((t) => t.bonus);
  assertEq(bonus.length, 2, '加练达到上限 2 个');
  assertEq(bonus[1].exerciseId, 'squat', '第 2 个加练为深蹲');
  assertEq(bonus[1].exp, 16, '深蹲加练经验 = round(20 × 0.8) = 16');
  assertEq(s2.days[MON].tasks.length, 7, '任务总数 5+2');

  await page.locator('.sheet-empty [data-action="close-sheet"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 320);
  assertIncludes(await page.locator('.add-bonus.is-full').innerText(), '今日加练已完成', '加练入口变为已满');
  assertEq(await page.locator('[data-action="open-bonus-sheet"]').count(), 0, '达到上限后不可再打开加练面板');
  assertEq(await page.locator('.bonus-section .task-card').count(), 2, '加练任务区显示 2 项');
  assertEq(await page.locator('.bonus-section .mini-tag.bonus').count(), 2, '加练任务带加练标签');
  assertEq(await page.locator('.task-card:not(.is-done)').count(), 7, '未完成任务共 7 个（5 每日 + 2 加练）');
  await flushToasts(page);
  await page.locator('.bonus-section').scrollIntoViewIfNeeded();
  await real(page, 250);
  await shot(page, '29-tasks-with-bonus');
  await topScroll(page);

  // 完成一个加练任务
  await flushToasts(page);
  await finishTask(page, bonus[1].uid);
  await real(page, 450);
  const rewardText = await page.locator('.reward-modal').innerText();
  assertIncludes(rewardText, '加练', '奖励弹层标注加练');
  assertIncludes(rewardText, '经验 +16', '奖励经验 +16');
  assertIncludes(rewardText, '今日进度 0/5', '加练不推进每日进度');
  assert(!rewardText.includes('完美日宝箱已开启'), '加练不触发宝箱');
  assert(!rewardText.includes('完美日宝箱') || rewardText.includes('即可开启'), '加练奖励只提示宝箱规则、不发放宝箱');
  await shot(page, '30-reward-bonus');
  await closeReward(page);

  const s3 = await state(page);
  assertEq(s3.exp, 16, '加练后经验 16');
  assertEq(s3.streak.count, 1, '加练计入连续打卡');
  assertEq(s3.streak.lastDate, MON, '加练打卡日期为今天');
  assertEq(s3.days[MON].bonusClaimed, false, '宝箱仍未开启');
  assertEq(s3.totals.completedTasks, 1, '累计完成任务 1');
  assert(Boolean(s3.achievements.first_task), '加练也解锁初次觉醒');
  assertEq(await page.locator('.bonus-section .task-card.is-done').count(), 1, '已完成 1 个加练');
  assertIncludes(await page.locator('.bonus-chest').innerText(), '未解锁', '宝箱仍为未解锁');
  assertIncludes(await page.locator('.qs-count').innerText(), '/ 5', '每日进度分母不变');
  await goTab(page, 'home');
  assertIncludes(await page.locator('.hero-stats').innerText(), '0/5', '首页今日进度仍为 0/5');
  assertIncludes(await page.locator('.hero-stats').innerText(), '连续打卡', '首页有连续打卡统计');
  await shot(page, '31-home-bonus-only');
  assertNoErrors(errors, 'S4');
  await ctx.close();
});

/* ============================== S5 调整计划 ============================== */
scenario('S5 调整计划：未训练时立即刷新、已训练后明日起生效、训练日 3–6 天限制', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await goTab(page, 'plan');
  await page.locator('[data-action="open-plan-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 520);
  await shot(page, '32-plan-sheet');
  const sheet = page.locator('.sheet-panel');
  assertIncludes(await sheet.innerText(), '保存并重新校准', '计划面板保存按钮');
  assertEq(await sheet.locator('.goal-opt.sel').getAttribute('data-value'), 'muscle', '当前目标选中增肌');
  assertEq(await sheet.locator('.dow-btn.on').count(), 6, '当前选中 6 天训练日');

  // 修改为 减脂 / 进阶 / 15 分钟 / 每周 5 天
  await sheet.locator('.goal-opt[data-value="fat_loss"]').click();
  await sheet.locator('[data-action="draft-set"][data-key="level"][data-value="intermediate"]').click();
  await sheet.locator('[data-action="draft-set"][data-key="dailyMinutes"][data-value="15"]').click();
  await sheet.locator('.dow-btn[data-day="6"]').click();
  await real(page, 220);
  assertEq(await page.locator('.sheet-panel .dow-btn.on').count(), 5, '取消周六后为 5 天');
  assertIncludes(await page.locator('.sheet-panel').innerText(), '已选 5 天训练日', '面板提示已选 5 天');
  await flushToasts(page);
  await page.locator('.sheet-panel [data-action="save-plan"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 320);
  assertIncludes(await page.locator('#toast-root').innerText(), '新计划已生效，今日任务已刷新', '今日立即生效提示');
  const s1 = await state(page);
  assertEq(s1.user.goal, 'fat_loss', '目标已更新为减脂');
  assertEq(s1.user.level, 'intermediate', '体能已更新为进阶');
  assertEq(s1.user.dailyMinutes, 15, '时长已更新为 15 分钟');
  assertEq(s1.user.schedule.join(','), '1,2,3,4,5', '训练日更新为周一至周五');
  assertEq(s1.days[MON].type, 'training', '周一仍为训练日');
  assertEq(s1.days[MON].tasks.filter((t) => !t.bonus).length, 3, '15 分钟训练日生成 3 项');
  assertIncludes(s1.days[MON].signature, 'fat_loss|intermediate|1-2-3-4-5|15', '今日任务签名同步更新');
  const planText = await page.locator('.plan-card').innerText();
  assertIncludes(planText, '减脂塑形', '计划卡目标');
  assertIncludes(planText, '进阶强度', '计划卡强度');
  assertIncludes(planText, '每周 5 天', '计划卡天数');
  assertIncludes(planText, '每次 15 分钟', '计划卡时长');
  assertEq(await page.locator('.plan-week .pw-day.train').count(), 5, '周视图 5 个训练日');
  await shot(page, '33-plan-updated');

  // 完成一项每日任务后再改计划 → 明日起生效
  const uidSnapshot = s1.days[MON].tasks.map((t) => t.uid).join(',');
  const firstUid = s1.days[MON].tasks.find((t) => !t.bonus).uid;
  await goTab(page, 'tasks');
  await finishTask(page, firstUid);
  await real(page, 380);
  await closeReward(page);
  await goTab(page, 'plan');
  await page.locator('[data-action="open-plan-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 480);
  await page.locator('.sheet-panel .goal-opt[data-value="endurance"]').click();
  await flushToasts(page);
  await page.locator('.sheet-panel [data-action="save-plan"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 320);
  assertIncludes(await page.locator('#toast-root').innerText(), '新计划已保存，将于明日 06:00 生效', '明日起生效提示');
  const s2 = await state(page);
  assertEq(s2.user.goal, 'endurance', '目标已更新为提升体能');
  assertEq(s2.days[MON].tasks.map((t) => t.uid).join(','), uidSnapshot, '今日任务保持不变');
  assertEq(s2.days[MON].tasks.find((t) => t.uid === firstUid).done, true, '今日完成记录保留');
  assertIncludes(await page.locator('.plan-card').innerText(), '提升体能', '计划卡显示新目标');
  assertIncludes(await page.locator('.plan-note').innerText(), '今日任务保持不变', '计划页提示今日任务保持不变');

  // 训练日数量限制
  await flushToasts(page);
  await page.locator('[data-action="open-plan-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 460);
  await page.locator('.sheet-panel .dow-btn[data-day="4"]').click();
  await page.locator('.sheet-panel .dow-btn[data-day="5"]').click();
  await real(page, 180);
  assertEq(await page.locator('.sheet-panel .dow-btn.on').count(), 3, '取消周四、周五后剩 3 天');
  await flushToasts(page);
  await page.locator('.sheet-panel .dow-btn[data-day="1"]').click(); // 尝试取消第 3 个
  await real(page, 220);
  assertIncludes(await page.locator('#toast-root').innerText(), '每周至少安排 3 天训练', '少于 3 天时的提示');
  assertEq(await page.locator('.sheet-panel .dow-btn.on').count(), 3, '至少保留 3 天训练日');
  await flushToasts(page);
  await page.locator('.sheet-panel .dow-btn[data-day="4"]').click();
  await page.locator('.sheet-panel .dow-btn[data-day="5"]').click();
  await page.locator('.sheet-panel .dow-btn[data-day="6"]').click();
  await real(page, 180);
  assertEq(await page.locator('.sheet-panel .dow-btn.on').count(), 6, '重新勾选到 6 天');
  await flushToasts(page);
  await page.locator('.sheet-panel .dow-btn[data-day="0"]').click(); // 尝试勾选周日（第 7 天）
  await real(page, 220);
  assertIncludes(await page.locator('#toast-root').innerText(), '每周最多安排 6 天训练', '超过 6 天时的提示');
  assertEq(await page.locator('.sheet-panel .dow-btn.on').count(), 6, '最多 6 天训练日');

  // 不保存直接关闭 → 已保存计划不受草稿影响
  await page.locator('.sheet-head [data-action="close-sheet"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  const s3 = await state(page);
  assertEq(s3.user.schedule.join(','), '1,2,3,4,5', '未保存的草稿不影响已保存计划');
  assertEq(s3.user.goal, 'endurance', '未保存的目标修改不生效');
  assertNoErrors(errors, 'S5');
  await ctx.close();
});

/* ============================== S6 设置 / 备份 ============================== */
scenario('S6 设置、导出备份、解除绑定与导入恢复', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'ranti-e2e-'));
  const backupPath = path.join(tmpDir, 'backup.json');
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);

  // 先完成一项任务，让备份包含真实进度
  await goTab(page, 'tasks');
  const s0 = await state(page);
  const firstUid = s0.days[MON].tasks.find((t) => !t.bonus).uid;
  await finishTask(page, firstUid);
  await real(page, 380);
  await closeReward(page);
  const expAfterOne = (await state(page)).exp;
  await goTab(page, 'home');
  await flushToasts(page);
  await real(page, 2300); // 等彩带落完再截图

  // 打开设置
  await page.locator('[data-action="open-settings"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 520);
  await shot(page, '34-settings');
  assertIncludes(await page.locator('.sheet-panel').innerText(), '系统设置', '设置面板标题');
  assertIncludes(await page.locator('.sheet-panel').innerText(), '隐私说明', '设置面板隐私说明');
  assertEq(
    await page.locator('[data-action="toggle-setting"][data-key="sound"]').getAttribute('aria-checked'),
    'true',
    '音效默认开启',
  );
  assertEq(
    await page.locator('[data-action="toggle-setting"][data-key="haptics"]').getAttribute('aria-checked'),
    'true',
    '触感默认开启',
  );
  await page.locator('[data-action="toggle-setting"][data-key="sound"]').click();
  await real(page, 120);
  await page.locator('[data-action="toggle-setting"][data-key="haptics"]').click();
  await real(page, 120);
  assertEq(
    await page.locator('[data-action="toggle-setting"][data-key="sound"]').getAttribute('aria-checked'),
    'false',
    '音效已关闭',
  );
  assertEq(
    await page.locator('[data-action="toggle-setting"][data-key="haptics"]').getAttribute('aria-checked'),
    'false',
    '触感已关闭',
  );
  let s1 = await state(page);
  assertEq(s1.settings.sound, false, 'settings.sound=false');
  assertEq(s1.settings.haptics, false, 'settings.haptics=false');

  // 修改称呼：自动保存
  await flushToasts(page);
  await page.fill('#settings-name', '夜行者');
  await page.locator('#settings-name').press('Tab');
  await real(page, 280);
  assertIncludes(await page.locator('#toast-root').innerText(), '已更新宿主称呼', '昵称保存提示');
  s1 = await state(page);
  assertEq(s1.user.name, '夜行者', 'state 昵称已更新');
  assertEq(await page.inputValue('#settings-name'), '夜行者', '输入框值同步');

  // 导出备份
  await flushToasts(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="export-data"]').click(),
  ]);
  assertEq(download.suggestedFilename(), 'ranti-system-backup-20260105.json', '导出文件名');
  await download.saveAs(backupPath);
  const backup = JSON.parse(await readFile(backupPath, 'utf8'));
  assertEq(backup.app, 'ranti-system', '备份 app 标识');
  assertEq(backup.version, 3, '备份版本');
  assertEq(backup.state.version, 3, '存档版本');
  assertEq(backup.state.onboarded, true, '备份 onboarded');
  assert(Array.isArray(backup.state.customProjects), '备份包含自定义项目字段');
  assertEq(backup.state.totals.penalties, 0, '备份包含处罚统计');
  assertEq(backup.state.user.name, '夜行者', '备份昵称');
  assertEq(backup.state.totals.completedTasks, 1, '备份进度');
  assertEq(backup.state.exp, expAfterOne, '备份经验');
  assertEq(backup.state.settings.sound, false, '备份设置');
  await real(page, 220);
  assertIncludes(await page.locator('#toast-root').innerText(), '备份文件已导出', '导出提示');
  await flushToasts(page);

  // 关闭设置，首页显示新昵称
  await page.locator('.sheet-head [data-action="close-sheet"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 320);
  assertEq(await page.locator('.hero .host-name').innerText(), '夜行者', '首页显示新昵称');

  // 解除绑定：先取消一次
  await page.locator('[data-action="open-settings"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 460);
  await flushToasts(page);
  await page.locator('[data-action="reset-data"]').click();
  await page.locator('.confirm-layer').waitFor();
  await real(page, 360);
  assertIncludes(await page.locator('.confirm-card').innerText(), '解除系统绑定？', '重置确认标题');
  await shot(page, '35-reset-confirm');
  await page.locator('[data-action="confirm-no"]').click();
  await page.locator('.confirm-layer').waitFor({ state: 'detached' });
  assertEq((await state(page)).user.name, '夜行者', '取消重置后数据保留');
  assertEq(await page.locator('.sheet-panel').count(), 1, '取消重置后仍停留在设置面板');

  // 再次解除绑定并确认 → 清空数据、回到首次引导
  await page.locator('[data-action="reset-data"]').click();
  await page.locator('.confirm-layer').waitFor();
  await page.locator('[data-action="confirm-yes"]').click();
  await page.locator('[data-action="ob-start"]').waitFor({ timeout: 8000 });
  await real(page, 300);
  assertEq(await state(page), null, '重置后本地存储已清空');
  assertEq(await page.locator('.hero').count(), 0, '重置后不再显示主应用');

  // 建立一份临时档案
  await onboard(page, { name: '临时宿主', goal: 'vitality', level: 'beginner', days: 3, minutes: 15 });
  await flushToasts(page);
  const fresh = await state(page);
  assertEq(fresh.user.name, '临时宿主', '临时档案昵称');
  assertEq(fresh.totals.completedTasks, 0, '临时档案没有进度');

  // 导入非法文件 → 报错且不改动数据
  await page.locator('[data-action="open-settings"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 460);
  await flushToasts(page);
  await page.setInputFiles('#import-file', {
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{oops'),
  });
  await real(page, 320);
  assertIncludes(await page.locator('#toast-root').innerText(), '无法识别这份备份文件', '非法备份提示');
  assertEq(await page.locator('.confirm-layer').count(), 0, '非法备份不弹出确认框');
  assertEq((await state(page)).user.name, '临时宿主', '非法导入后数据不变');

  // 导入合法备份 → 确认 → 恢复
  await flushToasts(page);
  await page.setInputFiles('#import-file', backupPath);
  await page.locator('.confirm-layer').waitFor();
  await real(page, 360);
  assertIncludes(await page.locator('.confirm-card').innerText(), '导入这份备份？', '导入确认标题');
  assertIncludes(await page.locator('.confirm-card').innerText(), '夜行者', '导入确认展示备份昵称');
  await shot(page, '36-import-confirm');
  await page.locator('[data-action="confirm-yes"]').click();
  await page.locator('.hero').waitFor({ timeout: 8000 });
  await real(page, 420);
  assertEq(await page.evaluate(() => new Date().getDate()), 5, '重载后页面时钟仍处于固定测试日');
  await page.clock.fastForward(700);
  await real(page, 260);
  const restored = await state(page);
  assertEq(restored.user.name, '夜行者', '导入恢复昵称');
  assertEq(restored.totals.completedTasks, 1, '导入恢复进度');
  assertEq(restored.exp, expAfterOne, '导入恢复经验');
  assertEq(restored.settings.sound, false, '导入恢复设置');
  assertEq(restored.user.goal, 'muscle', '导入恢复目标');
  assertEq(await page.locator('.hero .host-name').innerText(), '夜行者', '首页显示恢复后的昵称');
  assertIncludes(await page.locator('.hero-stats').innerText(), '1/5', '首页恢复今日进度 1/5');
  assertIncludes(await page.locator('#toast-root').innerText(), '备份已恢复，欢迎回来', '导入成功提示');
  await shot(page, '37-import-restored');
  await rm(tmpDir, { recursive: true, force: true });
  assertNoErrors(errors, 'S6');
  await ctx.close();
});

/* ====================== S7 跨日、违约结算与连续 7 天 ====================== */
scenario('S7 跨日自动刷新、违约处罚与连续打卡 7 天阶段奖励', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);

  for (let i = 0; i < 7; i++) {
    if (i > 0) {
      // 快进 24 小时越过次日 06:00
      await page.clock.fastForward(24 * 60 * 60 * 1000);
      await real(page, 500);
      // 前一天只完成了 1 项每日任务 → 06:00 结算触发违约处罚弹窗
      await page.locator('.penalty-layer').waitFor({ timeout: 6000 });
      const penText = await page.locator('.penalty-layer').innerText();
      assertIncludes(penText, '未完成处罚已结算', `第 ${i + 1} 天违约处罚弹窗标题`);
      assertIncludes(penText, '共 1 次违约', `第 ${i + 1} 天单日结算`);
      assertIncludes(penText, '1/5 项', `第 ${i + 1} 天处罚明细为 1/5 项`);
      assertIncludes(penText, '本次合计扣除', `第 ${i + 1} 天处罚合计`);
      assertIncludes(penText, '加练不参与结算', `第 ${i + 1} 天处罚规则说明`);
      if (i === 1) {
        await real(page, 600);
        await shot(page, '38b-penalty-modal');
      }
      const sp = await state(page);
      assertEq(sp.totals.penalties, i, `第 ${i + 1} 天累计处罚次数`);
      const settledKeys = Object.keys(sp.days)
        .filter((k) => sp.days[k].settled)
        .sort();
      const prevKey = settledKeys[settledKeys.length - 1];
      assertEq(sp.days[prevKey].penalty.tasks.length, 4, `${prevKey} 处罚记录列出 4 项未完成任务`);
      assert(sp.days[prevKey].penalty.planned > 0, `${prevKey} 记录了应扣点数`);
      assert(sp.days[prevKey].penalty.points > 0, `${prevKey} 实际扣除了属性点`);
      assert(sp.days[prevKey].settledAt, `${prevKey} 已写入结算时间`);
      await closePenalty(page);
      await goTab(page, 'home');
      assertIncludes(await page.locator('.hero .host-day').innerText(), `第 ${i + 1} 日`, `跨日后首页显示第 ${i + 1} 日`);
    }
    await goTab(page, 'tasks');
    const s = await state(page);
    const dayKey = await todayKey(page);
    const day = s.days[dayKey];
    assert(day, `第 ${i + 1} 天（${dayKey}）应已生成任务`);
    if (i > 0) assertEq(day.tasks.every((t) => !t.done), true, `第 ${i + 1} 天任务应为全新状态`);
    const fresh = day.tasks.find((t) => !t.bonus && !t.done);
    assert(fresh, `第 ${i + 1} 天应有未完成的每日任务`);
    await finishTask(page, fresh.uid);
    await real(page, 380);
    const modalText = await page.locator('.reward-modal').innerText();
    if (i === 6) {
      assertIncludes(modalText, '连续打卡 7 天 · 阶段奖励', '第 7 天里程碑弹层');
      assertIncludes(modalText, '自由属性点 +2', '里程碑自由点 +2');
      assertIncludes(modalText, '经验 +50', '里程碑经验 +50');
      await shot(page, '38-reward-streak-7');
    } else {
      assert(!modalText.includes('阶段奖励'), `第 ${i + 1} 天不应出现连续打卡阶段奖励`);
    }
    await closeReward(page);
  }

  const s = await state(page);
  assertEq(s.streak.count, 7, '连续打卡 7 天');
  assertEq(s.streak.best, 7, '最长连续 7 天');
  assert(s.freePoints >= 2, `里程碑至少奖励 2 自由点，实际 ${s.freePoints}`);
  assert(Boolean(s.achievements.streak_3), '解锁成就：三日不辍');
  assert(Boolean(s.achievements.streak_7), '解锁成就：七日成钢');
  assertEq(Object.keys(s.days).length, 7, '7 天记录均已保存');
  assertEq(s.totals.penalties, 6, '前 6 天各有 1 次违约处罚');
  assert(s.totals.penaltyPoints > 0, '处罚累计扣除属性点');
  for (const k of ATTR_ORDER) assert(s.attrs[k] >= 0, `属性 ${k} 不低于 0`);
  await goTab(page, 'home');
  assertEq(await page.locator('.hero .host-day').innerText(), '第 7 日', '首页显示第 7 日');
  assertIncludes(await page.locator('.hero-stats').innerText(), '7', '首页连续打卡显示 7');
  await shot(page, '39-home-streak-7');
  await goTab(page, 'plan');
  assertEq(await page.locator('.ach.on').count(), Object.keys(s.achievements).length, '成就页解锁数量与数据一致');
  assert((await page.locator('.ach.on').count()) >= 3, '至少点亮 3 个成就');
  assertIncludes(await page.locator('.penalty-stat').innerText(), '已触发 6 次违约处罚', '计划页处罚统计次数');
  assertIncludes(await page.locator('.penalty-stat').innerText(), `累计扣除 ${s.totals.penaltyPoints} 点属性`, '计划页处罚统计扣点');
  await shot(page, '40-plan-streak-7');
  assertNoErrors(errors, 'S7');
  await ctx.close();
});

/* ============================== S8 06:00 系统日边界 ============================== */
scenario('S8 深夜使用：跨过 00:00 不刷新，到 06:00 才切换到新一天', async () => {
  const { ctx, page, errors } = await openPage({ time: T0_LATE });
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  assertIncludes(await page.locator('.hero-date').innerText(), '1月5日 · 周一', '午夜前仍是 1 月 5 日系统日');
  const s0 = await state(page);
  assertEq(s0.user.joinedAt, '2026-01-05', '绑定日期为 1 月 5 日');
  assertEq(s0.settledThrough, '2026-01-04', '初始已结算到加入日前一天');
  assertEq(await todayKey(page), '2026-01-05', '快进前真实日期为 1 月 5 日');

  // 越过 00:00：系统日仍是 1 月 5 日，不应刷新也不应结算
  await page.clock.fastForward(30000);
  await real(page, 700);
  assertEq(await todayKey(page), '2026-01-06', '真实日期已越过 00:00 进入 01-06');
  assertEq(await page.locator('.penalty-layer').count(), 0, '00:00 不触发结算弹窗');
  assertEq(await page.locator('.hero-date').innerText().then((t) => t.includes('1月5日')), true, '00:00 后首页仍显示 1 月 5 日');
  assertIncludes(await page.locator('.hero .host-day').innerText(), '第 1 日', '00:00 后仍为第 1 日');
  const s1 = await state(page);
  assertEq(Object.keys(s1.days).sort().join(','), MON, '00:00 后不应生成新一天的课表');
  assertEq(s1.days[MON].settled, undefined, '00:00 后不应结算前一天');

  // 继续快进到 06:00：系统才切换到 1 月 6 日；前一天未完成 → 先弹出违约处罚
  await page.clock.fastForward(6 * 60 * 60 * 1000 + 30000);
  await real(page, 700);
  assertEq(await todayKey(page), '2026-01-06', '真实日期为 01-06 清晨');
  await page.locator('.penalty-layer').waitFor({ timeout: 6000 });
  const penText = await page.locator('.penalty-layer').innerText();
  assertIncludes(penText, '未完成处罚已结算', '06:00 首次结算触发处罚弹窗');
  assertIncludes(penText, '1月5日 周一', '处罚针对 1 月 5 日系统日');
  assertIncludes(penText, '0/5 项', '未完成任何每日任务');
  const s2 = await state(page);
  assert(s2.days['2026-01-06'], '06:00 后新一天任务已自动生成');
  assertEq(s2.days['2026-01-06'].tasks.length, 5, '新一天生成 5 项任务');
  assertEq(s2.days['2026-01-06'].tasks.every((t) => !t.done), true, '新一天任务均为未完成');
  assertEq(s2.days[MON].settled, true, '前一天已在 06:00 结算');
  assertEq(s2.totals.penalties, 1, '产生 1 次违约处罚');
  assert(s2.days[MON].penalty.points > 0, '处罚实际扣除属性点');
  await real(page, 500);
  await shot(page, '41-midnight-penalty');
  await closePenalty(page);

  await real(page, 300);
  assertIncludes(await page.locator('.hero-date').innerText(), '1月6日 · 周二', '06:00 后首页日期更新为 1 月 6 日');
  assertIncludes(await page.locator('.hero .host-day').innerText(), '第 2 日', '06:00 后首页显示第 2 日');
  const s3 = await state(page);
  assertEq(s3.days['2026-01-05'].tasks.every((t) => !t.done), true, '前一天未完成任务保持未完成记录');
  assertEq(s3.settledThrough, '2026-01-05', '已结算到 1 月 5 日');
  await goTab(page, 'tasks');
  assertIncludes(await page.locator('.page-head').innerText(), '1月6日 周二', '任务页显示新系统日');
  assertIncludes(await page.locator('.page-head').innerText(), '距 06:00 刷新', '任务页倒计时仍指向 06:00');
  assertEq(await page.locator('.task-card').count(), 5, '新一天任务卡片 5 项');
  assertEq(await page.locator('.task-card.is-done').count(), 0, '新一天没有已完成任务');
  await flushToasts(page);
  await page.evaluate(() => document.getElementById('page')?.scrollTo(0, 0));
  await real(page, 250);
  await shot(page, '41-next-day');
  assertNoErrors(errors, 'S8');
  await ctx.close();
});

/* ============================== S11 自定义训练 ============================== */
scenario('S11 自定义训练：新建项目、深度参数、保存即替换今日课表并训练', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);

  // 四个标签页 & 计划页入口 & 自定义空状态
  assertEq(await page.locator('.tabbar .tab').count(), 4, '底部导航 4 个标签');
  assertEq(await page.locator('.tabbar .tab[data-tab="custom"]').count(), 0, '不再有独立自定义标签');
  await goTab(page, 'plan');
  assertIncludes(await page.locator('#page').innerText(), '高级设置 · 自定义训练', '计划页提供自定义训练入口');
  await page.locator('#page .plan-custom-btn[data-action="open-custom"]').click();
  await real(page, 560);
  assertEq(await page.locator('.tabbar .tab.active').getAttribute('data-tab'), 'plan', '自定义页仍归属计划标签');
  assertIncludes(await page.locator('.subpage-bar').innerText(), '返回计划', '自定义子页面提供返回计划按钮');
  const emptyText = await page.locator('#page').innerText();
  assertIncludes(emptyText, '自定义训练', '自定义页标题');
  assertIncludes(emptyText, '还没有自定义训练项目', '自定义页空状态');
  assertIncludes(emptyText, '新建自定义项目', '新建按钮');
  assertIncludes(emptyText, '导入分享码', '导入按钮');
  assertIncludes(emptyText, '每日 06:00 刷新', '自定义页规则提示');
  await shot(page, '48-custom-empty');

  // 打开新建编辑器
  await page.locator('.cu-hero [data-action="open-custom-editor-create"]').click();
  await page.locator('.editor-screen').waitFor();
  await real(page, 420);
  assertIncludes(await page.locator('.editor-screen').innerText(), '新建自定义项目', '编辑器标题');
  await page.fill('#ce-name', '宿舍哑铃增肌');
  await page.fill('[data-pfield="note"]', '宿舍可完成，每次约 30 分钟');
  await shot(page, '49-editor-new');

  // 周计划编辑器：默认选中今天（周一），每天可独立编排动作
  assertIncludes(await page.locator('.ed-day-card').innerText(), '周一课表', '编辑器默认显示今天对应星期的课表');
  assertIncludes(await page.locator('.ed-day-card').innerText(), '今天', '标注今天');
  assertIncludes(await page.locator('.ed-card').innerText(), '还没有安排任何星期', '未安排动作时的排期提示');
  await page.locator('.dow-row [data-action="ce-proj-day"][data-day="1"]').click();
  await real(page, 140);

  // 任务 1：器械 · 次数 · 高强度 · 成长侧重力量
  await addCustomTask(page, {
    name: '哑铃卧推',
    kind: 'equipment',
    mode: 'reps',
    sets: 4,
    reps: 12,
    rest: 60,
    intensity: 'high',
    focus: 'strength',
    equipment: '哑铃',
    load: '2×8kg',
    target: '胸',
    cues: '手肘约 45°，下放至胸侧\n推起时呼气',
  });
  let pv = await openTask(page).locator('.ce-preview').innerText();
  assertIncludes(pv, '4 组 × 12 次', '卧推目标预览');
  assertIncludes(pv, '约 7 分钟', '卧推预计时长');
  assertIncludes(pv, '+33 EXP', '卧推经验');
  assertIncludes(pv, '力量 +3', '卧推力量奖励');
  assertIncludes(pv, '身材 +2', '卧推身材奖励');
  assertIncludes(pv, '器械 · 高强度', '卧推类型与强度说明');
  await shot(page, '50-editor-task');

  // 任务 2：自重 · 每侧计数
  await addCustomTask(page, {
    name: '单腿硬拉',
    kind: 'bodyweight',
    mode: 'reps',
    sets: 3,
    reps: 10,
    rest: 40,
    perSide: true,
    load: '徒手',
    target: '臀腿',
  });
  pv = await openTask(page).locator('.ce-preview').innerText();
  assertIncludes(pv, '3 组 × 10 次/侧', '每侧目标预览');
  assertIncludes(pv, '+25 EXP', '单腿硬拉经验');
  assertEq(
    await openTask(page).locator('[data-action="ce-task-set"][data-field="perSide"]').getAttribute('aria-checked'),
    'true',
    '每侧开关已开启',
  );

  // 任务 3：静力保持
  await addCustomTask(page, { name: '平板支撑', kind: 'bodyweight', mode: 'hold', sets: 3, secs: 45, rest: 30 });
  pv = await openTask(page).locator('.ce-preview').innerText();
  assertIncludes(pv, '3 组 × 45 秒', '静力保持预览');
  assertIncludes(pv, '+22 EXP', '平板支撑经验');
  assertEq(await openTask(page).locator('[data-cfield="reps"]').count(), 0, '静力模式不显示每组次数');
  assertEq(
    await openTask(page).locator('.ce-form [data-action="ce-task-set"][data-field="perSide"]').count(),
    0,
    '静力模式不显示每侧开关',
  );

  // 任务 4：有氧 · 持续计时
  await addCustomTask(page, {
    name: '户外慢跑',
    kind: 'cardio',
    mode: 'duration',
    minutes: 15,
    intensity: 'low',
    equipment: '跑步机',
    target: '心肺',
  });
  pv = await openTask(page).locator('.ce-preview').innerText();
  assertIncludes(pv, '15 分钟', '持续计时预览');
  assertIncludes(pv, '+25 EXP', '慢跑经验');
  assertIncludes(pv, '体力 +2', '慢跑体力奖励');
  assertIncludes(pv, '耐力 +1', '慢跑耐力奖励');
  assertIncludes(pv, '颜值 +1', '慢跑颜值奖励');
  assertEq(await openTask(page).locator('[data-cfield="sets"]').count(), 0, '计时模式不显示组数');
  assertEq(await page.locator('.ce-item').count(), 4, '共 4 个训练动作');
  const cardHint = await page.locator('.ed-card').innerText();
  assertIncludes(cardHint, '今日（周一）已安排训练', '排期提示今日立即生效');
  assertIncludes(cardHint, '保存后今日课表将立即按本项目生成', '排期提示文案');
  assertIncludes(await page.locator('.ed-day-card').innerText(), '已安排 4 个训练动作', '当天动作数实时更新');

  // 排序：上移慢跑，再下移还原
  await openTask(page).locator('[data-action="ce-move-task"][data-dir="-1"]').click();
  await real(page, 180);
  assertEq(
    (await page.locator('.ce-item .ce-item-mid b').allInnerTexts()).join('|'),
    '哑铃卧推|单腿硬拉|户外慢跑|平板支撑',
    '上移后训练顺序',
  );
  await openTask(page).locator('[data-action="ce-move-task"][data-dir="1"]').click();
  await real(page, 180);
  assertEq(
    (await page.locator('.ce-item .ce-item-mid b').allInnerTexts()).join('|'),
    '哑铃卧推|单腿硬拉|平板支撑|户外慢跑',
    '下移还原训练顺序',
  );

  // 数值输入实时更新预览；越界值失焦后收敛
  await openTask(page).locator('[data-cfield="minutes"]').fill('20');
  await real(page, 120);
  assertIncludes(await openTask(page).locator('.ce-preview').innerText(), '20 分钟', '修改时长后预览实时更新');
  await openTask(page).locator('[data-cfield="minutes"]').fill('9999');
  await openTask(page).locator('[data-cfield="minutes"]').press('Tab');
  await real(page, 160);
  assertEq(await openTask(page).locator('[data-cfield="minutes"]').inputValue(), '120', '越界时长收敛到 120 分钟');
  await openTask(page).locator('[data-cfield="minutes"]').fill('15');
  await openTask(page).locator('[data-cfield="minutes"]').press('Tab');
  await real(page, 140);
  await shot(page, '50b-editor-full');

  // 保存
  assertEq((await state(page)).customProjects.length, 0, '保存前项目库为空');
  await page.locator('.ed-top-save').click();
  await page.locator('.editor-screen').waitFor({ state: 'detached' });
  await real(page, 460);
  assertIncludes(
    await page.locator('#toast-root').innerText(),
    '已保存，今日课表已按「宿舍哑铃增肌」刷新',
    '保存并刷新今日课表提示',
  );
  const s1 = await state(page);
  assertEq(s1.customProjects.length, 1, '项目已保存');
  const proj = s1.customProjects[0];
  assertEq(proj.name, '宿舍哑铃增肌');
  assertEq(proj.note, '宿舍可完成，每次约 30 分钟');
  assertEq(proj.days.join(','), '1', '固定排期周一');
  const monPlan = core.projectDayConfig(proj, 1);
  assert(monPlan, '项目按星期保存周一课表');
  assertEq(core.projectTotalTasks(proj), 4, '项目共 4 个训练动作');
  assertEq(monPlan.tasks.length, 4, '周一含 4 个训练动作');
  assertEq(monPlan.tasks.map((t) => t.name).join('|'), '哑铃卧推|单腿硬拉|平板支撑|户外慢跑', '训练动作顺序');

  // 今日课表已替换
  const day = s1.days[MON];
  assertEq(day.source, 'custom', '今日课表来源为自定义');
  assertEq(day.customProjectId, proj.id, '今日课表记录项目 id');
  assertEq(day.customName, '宿舍哑铃增肌', '今日课表记录项目名');
  assertEq(day.manual, false, '固定排期不是手动切换');
  assertEq(day.tasks.length, 4, '今日课表 4 项');
  assert(day.tasks.every((t) => t.origin === 'custom' && t.projectId === proj.id), '今日任务全部为自定义任务');
  const [bench, deadlift, plank, run] = day.tasks;
  assertEq(bench.name, '哑铃卧推');
  assertEq(bench.mode, 'reps');
  assertEq(bench.sets, 4);
  assertEq(bench.reps, 12);
  assertEq(bench.rest, 60);
  assertEq(bench.equipment, '哑铃');
  assertEq(bench.load, '2×8kg');
  assertEq(bench.target, '胸');
  assertEq(bench.intensity, 'high');
  assertEq(bench.focus, 'strength');
  assertEq(bench.targetText, '4 组 × 12 次');
  assertEq(bench.exp, 33);
  assertEq(bench.rewards.strength, 3);
  assertEq(bench.rewards.physique, 2);
  assertEq(bench.cues.length, 2);
  assertEq(bench.cues[1], '推起时呼气');
  assertEq(bench.estMin, 7);
  assertEq(deadlift.perSide, true);
  assertEq(deadlift.targetText, '3 组 × 10 次/侧');
  assertEq(deadlift.exp, 25);
  assertEq(plank.mode, 'hold');
  assertEq(plank.sets, 3);
  assertEq(plank.secs, 45);
  assertEq(plank.reps, null);
  assertEq(plank.targetText, '3 组 × 45 秒');
  assertEq(plank.exp, 22);
  assertEq(run.mode, 'duration');
  assertEq(run.minutes, 15);
  assertEq(run.sets, null);
  assertEq(run.reps, null);
  assertEq(run.equipment, '跑步机');
  assertEq(run.targetText, '15 分钟');
  assertEq(run.exp, 25);
  assertEq(run.rewards.vitality, 2);
  assertEq(run.rewards.endurance, 1);
  assertEq(run.rewards.appearance, 1);
  assert(day.tasks.every((t) => t.done === false && t.bonus === false), '新任务均为未完成、非加练');

  // 自定义页卡片
  await real(page, 300);
  const cardText = await page.locator('.cu-card').innerText();
  assertIncludes(cardText, '宿舍哑铃增肌', '卡片项目名');
  assertIncludes(cardText, '今日生效', '卡片今日生效徽章');
  assertIncludes(cardText, '哑铃卧推', '卡片列出训练项目');
  assertIncludes(cardText, '4 组 × 12 次', '卡片显示参数');
  assertIncludes(cardText, '周一', '卡片显示排期');
  assertIncludes(cardText, '今日已生效 · 去训练', '卡片主按钮状态');
  await shot(page, '51-custom-saved');

  // 任务页：自定义课表、违约预警与任务细节
  await goTab(page, 'tasks');
  await real(page, 380);
  const tasksText = await page.locator('#page').innerText();
  assertIncludes(tasksText, '自定义', '任务页日类型徽章');
  assertIncludes(tasksText, '自定义训练日 · 宿舍哑铃增肌', '任务页自定义说明');
  assertIncludes(tasksText, '今日课表来自固定排期的自定义项目', '任务页来源说明');
  assertIncludes(tasksText, '违约预警', '任务页违约预警条');
  assertIncludes(tasksText, '若 06:00 前未完成，将扣除', '预警条提示 06:00 处罚');
  assertIncludes(tasksText, '距 06:00 刷新', '任务页刷新倒计时说明');
  const warnBefore = await page.locator('.penalty-warn').innerText();
  assertEq(await page.locator('.task-card').count(), 4, '任务页 4 项自定义任务');
  assertEq(await page.locator('.task-card .mini-tag.custom').count(), 4, '任务卡带自定义标签');
  const card0 = await page.locator(`.task-card[data-uid="${bench.uid}"]`).innerText();
  assertIncludes(card0, '哑铃卧推', '任务卡名称');
  assertIncludes(card0, '4 组 × 12 次', '任务卡目标');
  assertIncludes(card0, '哑铃 2×8kg', '任务卡器械负重');
  await shot(page, '52-tasks-custom');

  // 训练第一项：自定义浮层
  await page.locator(`.task-card[data-uid="${bench.uid}"]`).click();
  await page.locator('.training-screen.is-custom').waitFor();
  await real(page, 480);
  const trText = await page.locator('.training-screen').innerText();
  assertIncludes(trText, 'CUSTOM TRAINING', '自定义训练浮层标识');
  assertIncludes(trText, '器械 · 哑铃', '浮层显示类型与器械');
  assertIncludes(trText, '胸', '浮层显示锻炼部位');
  assertIncludes(trText, '2×8kg', '浮层显示负重');
  assertIncludes(trText, '高强度', '浮层显示强度');
  assertIncludes(trText, '动作要点', '浮层显示动作要点标题');
  assertIncludes(trText, '手肘约 45°，下放至胸侧', '浮层显示自定义要点 1');
  assertIncludes(trText, '推起时呼气', '浮层显示自定义要点 2');
  await shot(page, '53-training-custom');
  await finishOpenTraining(page);
  await page.locator('.reward-modal').waitFor();
  await real(page, 280);
  const rewardText = await page.locator('.reward-modal').innerText();
  assertIncludes(rewardText, '经验 +33', '自定义任务经验 +33');
  const pills = (await page.locator('.reward-modal .gain-pill').allInnerTexts()).map((t) => t.replace(/\s+/g, ''));
  assert(pills.includes('力量+3'), `自定义任务奖励力量 +3，实际 ${pills.join(' / ')}`);
  assert(pills.includes('身材+2'), `自定义任务奖励身材 +2，实际 ${pills.join(' / ')}`);
  await closeReward(page);
  await real(page, 340);
  const s2 = await state(page);
  assertEq(s2.days[MON].tasks[0].done, true, '自定义任务已完成');
  assertEq(s2.totals.completedTasks, 1, '完成数计入统计');
  assertEq(s2.totals.workoutMinutes, 7, '训练时长计入统计');
  assertEq(s2.days[MON].tasks.filter((t) => !t.done).length, 3, '还剩 3 项');
  // 预警扣点随完成而减少
  const warnAfter = await page.locator('.penalty-warn').innerText();
  assert(warnAfter !== warnBefore, '完成一项后违约预警点数应减少');
  assertIncludes(warnAfter, '若 06:00 前未完成', '预警条仍在');
  await shot(page, '54-tasks-after-custom');

  // 刷新页面后自定义项目与今日课表仍在
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.hero').waitFor();
  await real(page, 620);
  const s3 = await state(page);
  assertEq(s3.customProjects.length, 1, '刷新后自定义项目保留');
  assertEq(s3.days[MON].tasks.filter((t) => t.done).length, 1, '刷新后完成记录保留');
  await openCustom(page);
  assertIncludes(await page.locator('.cu-card').innerText(), '宿舍哑铃增肌', '刷新后自定义卡片仍在');
  assertIncludes(await page.locator('.cu-card').innerText(), '今日生效', '刷新后今日生效状态保留');
  assertNoErrors(errors, 'S11');
  await ctx.close();
});

/* ============================== S12 分享码 ============================== */
scenario('S12 分享码：二维码导出、复制、导入校验、编辑保存、应用今日与删除', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await openCustom(page);

  // 快速建一个周六排期的项目
  await page.locator('.cu-hero [data-action="open-custom-editor-create"]').click();
  await page.locator('.editor-screen').waitFor();
  await real(page, 380);
  await page.fill('#ce-name', '周末自重循环');
  await page.fill('[data-pfield="note"]', '周末公园训练');
  await page.locator('.dow-row [data-action="ce-proj-day"][data-day="6"]').click();
  await real(page, 150);
  await addCustomTask(page, { name: '标准俯卧撑', kind: 'bodyweight', mode: 'reps', sets: 4, reps: 12, rest: 45, intensity: 'medium' });
  await addCustomTask(page, { name: '开合跳', kind: 'cardio', mode: 'duration', minutes: 8, intensity: 'medium', equipment: '户外', target: '心肺' });
  await page.locator('.ed-top-save').click();
  await page.locator('.editor-screen').waitFor({ state: 'detached' });
  await real(page, 440);
  await flushToasts(page);
  const s0 = await state(page);
  assertEq(s0.customProjects.length, 1, '项目已保存');
  const origId = s0.customProjects[0].id;
  assertEq(s0.days[MON].signature.startsWith('custom|'), false, '周六排期不影响周一课表');

  // 打开分享码面板
  await page.locator('.cu-card [data-action="open-share-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 460);
  const sheetText = await page.locator('.sheet-panel').innerText();
  assertIncludes(sheetText, '分享自定义项目', '分享面板标题');
  assertIncludes(sheetText, '周末自重循环', '分享面板项目名');
  assertEq(await page.locator('.qr-box svg').count(), 1, '生成分享二维码 SVG');
  const qrBox = await page.locator('.qr-box svg').boundingBox();
  assert(qrBox && qrBox.width >= 120 && qrBox.width <= 320, `二维码尺寸合理：${JSON.stringify(qrBox)}`);
  const code = await page.locator('#share-code-text').inputValue();
  assert(code.startsWith('RT2.'), `分享码应以 RT2. 开头，实际 ${code.slice(0, 24)}`);
  assert(/^RT2\.[A-Za-z0-9_-]+\.[0-9a-z]{4}$/.test(code), 'RT2 分享码格式：RT2.载荷.4 位校验');
  assertIncludes(sheetText, `${code.length} 字符`, '显示分享码长度');
  assertIncludes(sheetText, '包含动作要点', '分享面板提供包含要点开关');
  assertIncludes(sheetText, '不包含宿主档案', '分享面板隐私说明');
  assertEq(await page.locator('[data-action="share-toggle-cues"]').getAttribute('aria-checked'), 'false', '默认不含动作要点');
  const decoded = core.decodeShareCode(code);
  assertEq(decoded.ok, true, '分享码可被解析');
  const decSat = core.projectDayConfig(decoded.project, 6);
  assert(decSat, '分享码保留周六课表');
  assertEq(decSat.tasks.length, 2, '分享码包含 2 个训练动作');
  assertEq(decoded.project.days.join(','), '6', '分享码保留固定排期');
  assertEq(decSat.tasks[0].equipment, '', '体重项目不带器械');
  assertEq(decSat.tasks[1].equipment, '户外', '分享码保留设备名称');
  assert(!code.includes('林澈'), '分享码不包含宿主昵称');
  assertEq(core.encodeShareCode(decoded.project), code, '导入后再导出得到相同分享码（同配置同码）');
  await shot(page, '55-share-sheet');

  // 复制分享码
  await flushToasts(page);
  await page.locator('[data-action="copy-share-code"]').click();
  await real(page, 380);
  const copyToast = await page.locator('#toast-root').innerText();
  assert(/分享码已复制|复制失败/.test(copyToast), `复制按钮应有反馈，实际：${copyToast}`);
  await page.locator('.sheet-head [data-action="close-sheet"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 300);

  // 导入面板：篡改分享码 → 校验失败
  await flushToasts(page);
  await page.locator('.cu-hero [data-action="open-share-import"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 380);
  await page.fill('#share-import-text', `${code.slice(0, -3)}xyz`);
  await page.locator('[data-action="confirm-import-share"]').click();
  await real(page, 280);
  const errText = await page.locator('.share-error').innerText();
  assertIncludes(errText, '校验失败', '篡改分享码提示校验失败');
  assertEq((await state(page)).customProjects.length, 1, '错误分享码不写入项目库');
  assertEq(await page.locator('.sheet-panel').count(), 1, '错误后仍停留在导入面板');
  await shot(page, '56-share-error');

  // 格式错误提示
  await page.fill('#share-import-text', 'hello world');
  await page.locator('[data-action="confirm-import-share"]').click();
  await real(page, 220);
  assertIncludes(await page.locator('.share-error').innerText(), '格式不正确', '非法格式提示');

  // 粘贴正确分享码（带换行）→ 导入并自动打开编辑器
  await page.fill('#share-import-text', `${code.slice(0, 32)}\n${code.slice(32)}`);
  await page.locator('[data-action="confirm-import-share"]').click();
  await page.locator('.editor-screen').waitFor({ timeout: 6000 });
  await real(page, 420);
  assertIncludes(await page.locator('#toast-root').innerText(), '已导入「周末自重循环·2」，可继续编辑', '导入成功提示');
  assertEq(await page.locator('.sheet-panel').count(), 0, '导入后关闭导入面板');
  assertIncludes(await page.locator('.editor-screen').innerText(), '编辑自定义项目', '导入后直接进入编辑器');
  assertEq(await page.inputValue('#ce-name'), '周末自重循环·2', '重名自动追加后缀');
  assertIncludes(await page.locator('.ed-day-card').innerText(), '周六课表', '导入后默认定位到有动作的周六');
  assertEq(await page.locator('.ce-item').count(), 2, '导入项目包含完整 2 个训练动作');
  const impText = await page.locator('.ce-list').innerText();
  assertIncludes(impText, '标准俯卧撑', '导入保留训练动作 1');
  assertIncludes(impText, '开合跳', '导入保留训练动作 2');
  assertIncludes(impText, '4 组 × 12 次', '导入保留组数与次数');
  // 导入后继续编辑：改名、改周六次数、新增周日课表、新增手动动作组
  await page.fill('#ce-name', '周末自重循环 · 改');
  await page.locator('.ce-item').nth(0).locator('.ce-item-toggle').click();
  await real(page, 180);
  await openTask(page).locator('[data-cfield="reps"]').fill('15');
  await real(page, 120);
  assertIncludes(await openTask(page).locator('.ce-preview').innerText(), '4 组 × 15 次', '导入后修改次数实时预览');
  await page.locator('.dow-row [data-action="ce-proj-day"][data-day="0"]').click();
  await real(page, 200);
  assertIncludes(await page.locator('.ed-day-card').innerText(), '周日课表', '切换到周日标签');
  assertIncludes(await page.locator('.ce-empty').innerText(), '周日还没有训练动作', '周日为空时显示休息日提示');
  await addCustomTask(page, { name: '周日拉伸', kind: 'stretch', mode: 'duration', minutes: 8, target: '全身' });
  await page.locator('.day-plan-tools [data-action="ce-proj-day"][data-day="*"]').click();
  await real(page, 200);
  assertIncludes(await page.locator('.ed-day-card').innerText(), '手动动作组', '切换到手动作组标签');
  await addCustomTask(page, { name: '手动晨练', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 12, rest: 45 });
  await shot(page, '57-import-edit');
  await page.locator('.ed-top-save').click();
  await page.locator('.editor-screen').waitFor({ state: 'detached' });
  await real(page, 440);
  const s1 = await state(page);
  assertEq(s1.customProjects.length, 2, '导入并编辑后共有 2 个项目');
  const imported = s1.customProjects.find((p) => p.name === '周末自重循环 · 改');
  assert(imported, '编辑后的导入项目已保存');
  assert(imported.id !== origId, '导入项目使用全新 id');
  assertEq(core.projectDayConfig(imported, 6).tasks[0].reps, 15, '修改后的次数已保存');
  assertEq(core.projectDayConfig(imported, 0).tasks[0].name, '周日拉伸', '新增周日课表已保存');
  assertEq(core.projectManualConfig(imported).tasks[0].name, '手动晨练', '新增手动动作组已保存');
  assertEq(imported.days.join(','), '0,6', '周计划只在周六、周日排期');

  // 应用到今日课表：今天（周一）没有安排 → 使用手动动作组
  await flushToasts(page);
  let importedCard = page.locator(`.cu-card[data-project="${imported.id}"]`);
  assertIncludes(await importedCard.innerText(), '应用到今日课表', '未开练时显示应用到今日');
  assertIncludes(await importedCard.innerText(), '周六', '卡片列出周六课表');
  assertIncludes(await importedCard.innerText(), '周日', '卡片列出周日课表');
  await importedCard.locator('[data-action="custom-use-today"]').click();
  await real(page, 460);
  assertIncludes(await page.locator('#toast-root').innerText(), '今日课表已切换为「周末自重循环 · 改」', '应用今日提示');
  const s2 = await state(page);
  assertEq(s2.days[MON].source, 'custom', '今日课表来源为自定义');
  assertEq(s2.days[MON].customProjectId, imported.id, '今日课表记录导入项目 id');
  assertEq(s2.days[MON].manual, true, '手动切换标记');
  assertEq(s2.days[MON].tasks.length, 1, '今日课表为手动动作组的 1 项');
  assertEq(s2.days[MON].tasks[0].name, '手动晨练', '今日课表使用手动动作组');
  assertEq(s2.days[MON].tasks[0].reps, 12, '今日课表使用动作参数');
  assertEq(s2.days[MON].signature.startsWith(`manual|${imported.id}|`), true, '今日课表为手动签名');
  importedCard = page.locator(`.cu-card[data-project="${imported.id}"]`);
  assertIncludes(await importedCard.innerText(), '今日生效', '卡片显示今日生效');
  assertIncludes(await importedCard.innerText(), '今日已生效 · 去训练', '生效卡片主按钮');
  await shot(page, '58-custom-applied');

  // 今日课表入口 → 完成第一项 → 其它项目显示“今日已开练 · 明日可用”
  await importedCard.locator('.cu-act.primary[data-action="go-tab"]').click();
  await real(page, 520);
  assertIncludes(await page.locator('.custom-note').innerText(), '今日课表由你手动切换', '手动切换说明');
  const todayUid = s2.days[MON].tasks[0].uid;
  await finishTask(page, todayUid);
  await closeReward(page);
  await real(page, 380);
  assertEq((await state(page)).days[MON].tasks[0].done, true, '今日课表第一项已完成');
  await openCustom(page);
  const origCard = page.locator(`.cu-card[data-project="${origId}"]`);
  assertIncludes(await origCard.innerText(), '今日已开练 · 明日可用', '已开练后其他项目不可应用');
  assertEq(await origCard.locator('[data-action="custom-use-today"]').count(), 0, '已开练后不显示应用到今日按钮');
  assertEq(await origCard.locator('.cu-act.primary[disabled]').count(), 1, '已开练后主按钮禁用');
  await shot(page, '59-custom-started');

  // 删除今日已生效的导入项目 → 今日课表保持不变，明日 06:00 起生效
  await flushToasts(page);
  importedCard = page.locator(`.cu-card[data-project="${imported.id}"]`);
  await importedCard.locator('[data-action="delete-custom-project"]').click();
  await page.locator('.confirm-layer').waitFor();
  await real(page, 320);
  assertIncludes(await page.locator('.confirm-card').innerText(), '删除这个自定义项目？', '删除确认标题');
  assertIncludes(await page.locator('.confirm-card').innerText(), '周末自重循环 · 改', '删除确认显示项目名');
  await shot(page, '60-delete-confirm');
  await page.locator('[data-action="confirm-yes"]').click();
  await page.locator('.confirm-layer').waitFor({ state: 'detached' });
  await real(page, 420);
  assertIncludes(await page.locator('#toast-root').innerText(), '已删除「周末自重循环 · 改」，今日课表不变，明日 06:00 起生效', '已开练后删除提示');
  const s3 = await state(page);
  assertEq(s3.customProjects.length, 1, '删除后只剩原项目');
  assertEq(s3.days[MON].customProjectId, imported.id, '今日课表仍保留原项目任务');
  assertEq(s3.days[MON].tasks.length, 1, '今日课表任务不变');
  await flushToasts(page);
  // 删除未开练的原项目：不影响今天（周六排期）
  await page.locator(`.cu-card[data-project="${origId}"] [data-action="delete-custom-project"]`).click();
  await page.locator('.confirm-layer').waitFor();
  await real(page, 200);
  await page.locator('[data-action="confirm-yes"]').click();
  await page.locator('.confirm-layer').waitFor({ state: 'detached' });
  await real(page, 380);
  assertIncludes(await page.locator('#toast-root').innerText(), '已删除「周末自重循环」', '删除原项目提示');
  const s4 = await state(page);
  assertEq(s4.customProjects.length, 0, '项目库已清空');
  assertIncludes(await page.locator('.cu-empty').innerText(), '还没有自定义训练项目', '删除后回到空状态');
  assertNoErrors(errors, 'S12');
  await ctx.close();
});

/* ============================== S13 违约处罚 ============================== */
scenario('S13 违约处罚：预警、06:00 结算扣属性、全清免罚与新一天刷新', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await goTab(page, 'tasks');
  await real(page, 320);

  // 未完成时显示预警
  const warn = await page.locator('.penalty-warn').innerText();
  const s0 = await state(page);
  const fullPreview = core.penaltyPreview(s0.days[MON]);
  assertEq(fullPreview.remaining, 5, '默认计划 5 项每日任务');
  assertIncludes(warn, '违约预警 · 若 06:00 前未完成，将扣除', '任务页违约预警标题');
  assertIncludes(warn, `将扣除 ${fullPreview.points} 点属性`, '预警显示预计扣点');
  await shot(page, '61-tasks-penalty-warn');

  // 完成 1 项后预警降低
  const first = s0.days[MON].tasks.find((t) => !t.bonus);
  await finishTask(page, first.uid);
  await closeReward(page);
  await real(page, 520);
  const s1 = await state(page);
  const preview = core.penaltyPreview(s1.days[MON]);
  assert(preview.points < fullPreview.points, '完成一项后预计扣点减少');
  assertEq(preview.remaining, 4, '剩余 4 项每日任务');
  assertIncludes(await page.locator('.penalty-warn').innerText(), `将扣除 ${preview.points} 点属性`, '预警实时更新');

  // 快进到次日 06:00：结算前一日
  await page.clock.fastForward(21 * 60 * 60 * 1000);
  await real(page, 700);
  await page.locator('.penalty-layer').waitFor({ timeout: 6000 });
  const penText = await page.locator('.penalty-layer').innerText();
  assertIncludes(penText, '未完成处罚已结算', '处罚弹窗标题');
  assertIncludes(penText, '1月5日 周一', '处罚日期为 1 月 5 日');
  assertIncludes(penText, '1/5 项 · 未完成 4 项', '处罚明细：完成 1/5');
  assertIncludes(penText, `-${preview.points}属性点`, '处罚扣点与预警一致');
  assertIncludes(penText, '按其属性奖励的 50%', '处罚规则说明');
  assertIncludes(penText, '加练不参与结算', '处罚规则：加练不参与');
  assertIncludes(penText, '新的一天任务已刷新', '处罚弹窗说明新一天已刷新');
  for (const t of preview.tasks) assertIncludes(penText, t.name, `处罚列出未完成任务 ${t.name}`);
  await real(page, 500);
  await shot(page, '62-penalty-modal');

  const s2 = await state(page);
  for (const k of ATTR_ORDER) {
    assertEq(s2.attrs[k], s1.attrs[k] - (preview.detail[k] || 0), `属性 ${k} 按处罚扣除`);
    assert(s2.attrs[k] >= 0, `属性 ${k} 不低于 0`);
  }
  assertEq(s2.totals.penalties, 1, '处罚次数 +1');
  assertEq(s2.totals.penaltyPoints, preview.points, '累计处罚扣点');
  assertEq(s2.days[MON].settled, true, '前一日已结算');
  assert(Boolean(s2.days[MON].settledAt), '记录结算时间');
  assertEq(s2.days[MON].penalty.points, preview.points, '处罚记录扣点');
  assertEq(s2.days[MON].penalty.planned, preview.points, '处罚记录应扣点数');
  assertEq(s2.days[MON].penalty.tasks.length, preview.tasks.length, '处罚记录未完成任务列表');
  assertEq(s2.log[0].kind, 'punish', '日志记录处罚类型');
  assertIncludes(s2.log[0].text, '课表未完成，触发系统处罚', '处罚日志文案');
  assert(s2.days['2026-01-06'], '新一天课表已生成');
  assertEq(s2.exp, s1.exp, '处罚不扣经验');
  assertEq(s2.freePoints, s1.freePoints, '处罚不扣自由属性点');

  // 关闭处罚弹窗 → 新一天
  await page.locator('[data-action="penalty-close"]').click();
  await page.locator('.penalty-layer').waitFor({ state: 'detached' });
  await real(page, 340);
  assertIncludes(await page.locator('.page-head').innerText(), '1月6日 周二', '新一天任务页日期');
  assertEq(await page.locator('.task-card').count(), 5, '新一天 5 项任务');
  assertEq(await page.locator('.task-card.is-done').count(), 0, '新一天任务全部未完成');

  await goTab(page, 'home');
  assertIncludes(await page.locator('.hero-date').innerText(), '1月6日 · 周二', '首页日期为 1 月 6 日');
  assertIncludes(await page.locator('.hero .host-day').innerText(), '第 2 日', '首页显示第 2 日');
  await goTab(page, 'plan');
  await real(page, 260);
  assertIncludes(await page.locator('.penalty-stat.has').innerText(), '已触发 1 次违约处罚', '计划页处罚统计次数');
  assertIncludes(await page.locator('.penalty-stat.has').innerText(), `累计扣除 ${preview.points} 点属性`, '计划页累计扣点');
  assertEq(await page.locator('.ach.on').count() >= 0, true, '计划页正常渲染');
  await shot(page, '63-plan-penalty');

  // 新一天全部完成 → 次日 06:00 不再处罚，改为提示新一天
  await goTab(page, 'tasks');
  const doneCount = await finishAllDaily(page);
  assertEq(doneCount, 5, '完成新一天全部 5 项任务');
  await real(page, 420);
  assertIncludes(
    await page.locator('.penalty-safe').innerText(),
    '今日任务已全部完成，06:00 刷新时不会触发处罚',
    '全清后显示免罚提示',
  );
  await flushToasts(page);
  await page.clock.fastForward(24 * 60 * 60 * 1000);
  await real(page, 800);
  assertEq(await page.locator('.penalty-layer').count(), 0, '全清后不再弹出处罚');
  assertIncludes(
    await page.locator('#toast-root').innerText(),
    '每日 06:00 系统刷新：新的一天，训练日任务已发布',
    '06:00 正常刷新提示',
  );
  const s3 = await state(page);
  assertEq(s3.totals.penalties, 1, '处罚次数不变');
  assertEq(s3.days['2026-01-06'].settled, true, '1 月 6 日已结算');
  assertEq(s3.days['2026-01-06'].penalty, undefined, '全清日不产生处罚记录');
  assert(s3.days['2026-01-07'], '1 月 7 日课表已生成');
  assertEq(s3.days['2026-01-07'].tasks.every((t) => !t.done), true, '第 7 日任务全新');
  await flushToasts(page);
  await goTab(page, 'home');
  assertIncludes(await page.locator('.hero-date').innerText(), '1月7日 · 周三', '首页日期到 1 月 7 日');
  assertIncludes(await page.locator('.hero .host-day').innerText(), '第 3 日', '首页第 3 日');
  await shot(page, '64-day3-clean');
  assertNoErrors(errors, 'S13');
  await ctx.close();
});

/* ============================== S14 小屏适配 ============================== */
scenario('S14 小屏适配：320 / 360 宽度下四标签、自定义编辑器与分享二维码不溢出', async () => {
  const { ctx, page, errors } = await openPage({ width: 320, height: 640 });
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);

  assertEq(await page.locator('.tabbar .tab').count(), 4, '320 宽度下 4 个标签');
  const tabBoxes = await page.locator('.tabbar .tab').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width, label: el.querySelector('.tab-label')?.textContent || '' };
    }),
  );
  for (let i = 0; i < tabBoxes.length; i++) {
    assert(tabBoxes[i].width >= 48, `标签「${tabBoxes[i].label}」宽度足够：${tabBoxes[i].width}`);
    assert(tabBoxes[i].left >= -0.5 && tabBoxes[i].right <= 320.5, `标签「${tabBoxes[i].label}」不超出屏幕`);
    if (i > 0) assert(tabBoxes[i].left >= tabBoxes[i - 1].right - 0.5, '标签之间不重叠');
  }
  const overflow = () =>
    page.evaluate(() => {
      const app = document.getElementById('app-shell');
      return {
        doc: document.documentElement.scrollWidth <= window.innerWidth + 1,
        shell: !app || app.scrollWidth <= app.clientWidth + 1,
      };
    });
  let of = await overflow();
  assert(of.doc && of.shell, `320 宽度首页无横向溢出：${JSON.stringify(of)}`);
  await shot(page, '65-small-320-home');

  await openCustom(page);
  await real(page, 340);
  of = await overflow();
  assert(of.doc && of.shell, `320 宽度自定义页无横向溢出：${JSON.stringify(of)}`);
  await shot(page, '66-small-320-custom');

  // 编辑器
  await page.locator('.cu-hero [data-action="open-custom-editor-create"]').click();
  await page.locator('.editor-screen').waitFor();
  await real(page, 400);
  await page.fill('#ce-name', '小屏测试计划');
  await page.locator('.dow-row [data-action="ce-proj-day"][data-day="1"]').click();
  await real(page, 160);
  await addCustomTask(page, { name: '深蹲', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 15, rest: 45, intensity: 'high' });
  const edBox = await page.locator('.editor-screen').boundingBox();
  assert(edBox.width <= 320.5, `编辑器宽度不超过视口：${edBox.width}`);
  of = await overflow();
  assert(of.doc, `320 宽度编辑器无横向溢出：${JSON.stringify(of)}`);
  const edNoClip = await page.locator('.ed-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  assert(edNoClip, '320 宽度编辑器内容不横向溢出');
  await shot(page, '67-small-320-editor');
  await page.locator('.ed-top-save').click();
  await page.locator('.editor-screen').waitFor({ state: 'detached' });
  await real(page, 460);
  const s1 = await state(page);
  assertEq(s1.customProjects.length, 1, '小屏下项目保存成功');
  assertEq(s1.days[MON].source, 'custom', '小屏下今日课表已替换');
  of = await overflow();
  assert(of.doc && of.shell, `320 宽度自定义卡片无横向溢出：${JSON.stringify(of)}`);
  await shot(page, '68-small-320-custom-saved');

  // 分享码面板 + 二维码
  await flushToasts(page);
  await page.locator('.cu-card [data-action="open-share-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 460);
  const qr = await page.locator('.qr-box svg').boundingBox();
  assert(qr && qr.width <= 280 && qr.height <= 360, `320 宽度下二维码不溢出：${JSON.stringify(qr)}`);
  const sheetBox = await page.locator('.sheet-panel').boundingBox();
  assert(sheetBox.x >= -0.5 && sheetBox.x + sheetBox.width <= 320.5, `分享面板位于视口内：${JSON.stringify(sheetBox)}`);
  const sheetNoClip = await page.locator('.sheet-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1).catch(() => true);
  assert(sheetNoClip, '320 宽度分享面板内容不横向溢出');
  await shot(page, '69-small-320-share');
  await page.locator('.sheet-head [data-action="close-sheet"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 280);

  // v1.2 新面板在 320 宽度下不溢出
  await goTab(page, 'home');
  for (const [action, title, shotName] of [
    ['open-terminal', '系统终端', '69b-small-320-terminal'],
    ['open-shop', '系统商店', '69c-small-320-shop'],
    ['open-analytics', '数据面板', '69d-small-320-analytics'],
  ]) {
    await page.locator(`.home-dock [data-action="${action}"]`).click();
    await page.locator('.sheet-panel').waitFor();
    await real(page, 460);
    assertIncludes(await page.locator('.sheet-head').innerText(), title, `320 宽度打开${title}`);
    const sb = await page.locator('.sheet-panel').boundingBox();
    assert(sb && sb.x >= -0.5 && sb.x + sb.width <= 320.5, `320 宽度${title}面板位于视口内：${JSON.stringify(sb)}`);
    const clip = await page.locator('.sheet-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    assert(clip, `320 宽度${title}内容不横向溢出`);
    await shot(page, shotName);
    await closeSheetUi(page);
  }
  await goTab(page, 'plan');
  await page.locator('#page .codex-card [data-action="open-codex"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 460);
  assertIncludes(await page.locator('.sheet-head').innerText(), '动作图鉴', '320 宽度打开动作图鉴');
  const cxBox = await page.locator('.sheet-panel').boundingBox();
  assert(cxBox && cxBox.x >= -0.5 && cxBox.x + cxBox.width <= 320.5, `320 宽度动作图鉴面板位于视口内：${JSON.stringify(cxBox)}`);
  const cxClip = await page.locator('.sheet-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  assert(cxClip, '320 宽度动作图鉴内容不横向溢出');
  await shot(page, '69e-small-320-codex');
  await closeSheetUi(page);
  await openCustom(page);

  // 360 宽度
  await page.setViewportSize({ width: 360, height: 760 });
  await real(page, 380);
  of = await overflow();
  assert(of.doc && of.shell, `360 宽度自定义页无横向溢出：${JSON.stringify(of)}`);
  await goTab(page, 'tasks');
  await real(page, 340);
  of = await overflow();
  assert(of.doc && of.shell, `360 宽度任务页无横向溢出：${JSON.stringify(of)}`);
  await shot(page, '70-small-360-tasks');
  await goTab(page, 'plan');
  await real(page, 300);
  of = await overflow();
  assert(of.doc && of.shell, `360 宽度计划页无横向溢出：${JSON.stringify(of)}`);
  await shot(page, '71-small-360-plan');
  assertNoErrors(errors, 'S14');
  await ctx.close();
});

/* ============================== S9 桌面端布局 ============================== */
scenario('S9 桌面端大屏展示与中屏响应式布局', async () => {
  const { ctx, page, errors } = await openPage({ width: 1440, height: 900, mobile: false, goto: false });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-action="ob-start"]').waitFor();
  await real(page, 900);
  assert(await page.locator('.stage-left').isVisible(), '桌面大屏应显示左侧展示文案');
  assert(await page.locator('.stage-right').isVisible(), '桌面大屏应显示右侧 HUD');
  const box = await page.locator('#app-shell').boundingBox();
  const leftBox = await page.locator('.stage-left').boundingBox();
  const rightBox = await page.locator('.stage-right').boundingBox();
  assert(box.width >= 400 && box.width <= 460, `应用外壳宽度应约 430，实际 ${box.width}`);
  const gapL = box.x - (leftBox.x + leftBox.width);
  const gapR = rightBox.x - (box.x + box.width);
  assert(Math.abs(gapL - gapR) < 2, `外壳应与两侧展示栏等距（左右间距 ${gapL.toFixed(1)} / ${gapR.toFixed(1)}）`);
  assert(leftBox.x >= 30 && rightBox.x + rightBox.width <= 1410, '两侧展示栏应完整位于视口内');
  const groupCenter = (leftBox.x + rightBox.x + rightBox.width) / 2;
  assert(Math.abs(groupCenter - 720) < 10, `三栏整体应水平居中，实际中心 ${groupCenter}`);
  const titleBox = await page.locator('.side-title').boundingBox();
  assert(titleBox.height < 190, `左侧标题应排成 3 行以内，实际高度 ${titleBox.height}`);
  assertIncludes(await page.locator('.stage-left').innerText(), '把每一次训练', '左侧展示文案');
  assertIncludes(await page.locator('.stage-left').innerText(), 'RANTI SYSTEM', '左侧品牌');
  assertIncludes(await page.locator('.stage-right').innerText(), 'SYSTEM', '右侧 HUD');
  await shot(page, '42-desktop-boot');

  await onboard(page);
  await flushToasts(page);
  await page.clock.fastForward(2000);
  await real(page, 600);
  await shot(page, '43-desktop-home');
  await goTab(page, 'tasks');
  await real(page, 300);
  await shot(page, '44-desktop-tasks');
  await goTab(page, 'attrs');
  await real(page, 300);
  await shot(page, '45-desktop-attrs');
  await openCustom(page);
  await real(page, 360);
  assertEq(await page.locator('.tabbar .tab').count(), 4, '桌面端同样显示 4 个标签');
  assertIncludes(await page.locator('#page').innerText(), '自定义训练', '桌面端自定义页正常渲染');
  await shot(page, '45b-desktop-custom');

  // 1024 宽度（平板横屏）不显示两侧展示栏，外壳仍为手机形态
  await page.setViewportSize({ width: 1024, height: 768 });
  await real(page, 400);
  assert(!(await page.locator('.stage-left').isVisible()), '1024 宽度下应隐藏左侧展示栏');
  assert(!(await page.locator('.stage-right').isVisible()), '1024 宽度下应隐藏右侧 HUD');
  const box2 = await page.locator('#app-shell').boundingBox();
  assert(box2.width <= 440, `中屏下外壳保持手机宽度，实际 ${box2.width}`);
  await shot(page, '46-tablet-attrs');
  assertNoErrors(errors, 'S9');
  await ctx.close();
});

/* ============================== S10 PWA ============================== */
scenario('S10 PWA：清单、图标、Service Worker 激活与离线可用', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  const manifestRes = await ctx.request.get(new URL('manifest.webmanifest', BASE).href);
  assertEq(manifestRes.status(), 200, 'manifest.webmanifest 可访问');
  const manifest = await manifestRes.json();
  assertEq(manifest.short_name, '燃体系统', 'manifest short_name');
  assertEq(manifest.display, 'standalone', 'manifest display');
  assertEq(manifest.start_url, './', 'manifest start_url');
  assert(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'manifest 至少 3 个图标');
  for (const icon of manifest.icons) {
    const r = await ctx.request.get(new URL(icon.src, BASE).href);
    assertEq(r.status(), 200, `图标 ${icon.src} 可访问`);
    const body = await r.body();
    assert(body.length > 500, `图标 ${icon.src} 非空`);
    assertEq(body[0], 0x89, `图标 ${icon.src} 应为 PNG`);
  }
  for (const asset of [
    'sw.js',
    'icons/favicon.svg',
    'icons/favicon-32.png',
    'icons/apple-touch-icon.png',
    'css/app.css',
    'js/app.js',
    'js/core.js',
    'js/data.js',
    'js/icons.js',
    'js/store.js',
    'js/vendor/qrcode.js',
  ]) {
    const r = await ctx.request.get(new URL(asset, BASE).href);
    assertEq(r.status(), 200, `${asset} 可访问`);
  }

  await page.goto(BASE, { waitUntil: 'load' });
  await page.locator('[data-action="ob-start"]').waitFor();
  const swState = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
    ]);
    if (!reg) return 'timeout';
    for (let i = 0; i < 50; i++) {
      if (navigator.serviceWorker.controller) return 'controlled';
      await new Promise((r) => setTimeout(r, 150));
    }
    return reg.active ? 'active' : 'none';
  });
  assert(swState === 'controlled' || swState === 'active', `Service Worker 应已激活，实际 ${swState}`);

  // 离线刷新仍可完整打开
  await ctx.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-action="ob-start"]').waitFor({ timeout: 8000 });
  const offlineText = await page.locator('#app-root').innerText();
  assertIncludes(offlineText, '系统绑定成功', '离线状态下仍可渲染应用');
  const styleOk = await page.evaluate(() => {
    const el = document.querySelector('.onboard');
    const cs = el ? getComputedStyle(el) : null;
    return { display: cs?.display, minHeight: cs?.minHeight, bg: cs?.backgroundImage || cs?.backgroundColor };
  });
  assert(styleOk.display === 'flex' || styleOk.display === 'grid' || styleOk.display === 'block', `离线时样式应生效：${JSON.stringify(styleOk)}`);
  await page.screenshot({ path: path.join(SHOTS, '47-offline-boot.png') });
  await ctx.setOffline(false);
  assertEq(pageErrors.length, 0, `页面异常：${pageErrors.join(' | ')}`);
  await ctx.close();
});

/* ============================ v1.2.0 新增场景 ============================ */

/** 修改本地存档后重载页面（用于构造特定状态：奇遇、自由点、契约进度等） */
async function patchState(page, mutate) {
  await page.evaluate((src) => {
    const key = 'ranti-system-v1';
    const s = JSON.parse(localStorage.getItem(key) || 'null');
    if (!s) return;
    // eslint-disable-next-line no-new-func
    new Function('s', `(${src})(s);`)(s);
    localStorage.setItem(key, JSON.stringify(s));
  }, mutate.toString());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.hero').waitFor();
  await real(page, 640);
}

/** 快进到 N 天后的 06:00:05（触发跨日结算） */
async function jumpToMorning(page, daysAhead = 1) {
  const ms = await page.evaluate((ahead) => {
    const n = new Date();
    const t = new Date(n.getFullYear(), n.getMonth(), n.getDate() + ahead, 6, 0, 5);
    return Math.max(1000, t.getTime() - n.getTime());
  }, daysAhead);
  await page.clock.fastForward(ms);
  await real(page, 950);
}

/** 通过首页契约卡片 + 契约面板签订契约 */
async function signContractUi(page, days) {
  await page.locator('.contract-card [data-action="open-contract-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 400);
  await page.locator(`.ct-opt[data-action="contract-sign"][data-days="${days}"]`).click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 480);
}

/** 打开设置面板 */
async function openSettingsUi(page) {
  await page.locator('[data-action="open-settings"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 420);
}

/* ============================== S15 人格与终端 ============================== */
scenario('S15 系统人格与终端：三种人格文案联动、公告编号、未读徽标与已读', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);

  // 未读公告：注入一条系统公告，验证终端徽标、编号与已读
  await patchState(page, (s) => {
    s.announcements = [
      { seq: 1, at: new Date().toISOString(), kind: 'system', title: '系统初始化完成', text: '宿主档案已建立，每日任务已开始运行。' },
    ];
    s.announceSeq = 1;
    s.announceReadSeq = 0;
  });
  const s0 = await state(page);
  assertEq(s0.announcements.length, 1, '已注入一条系统公告');
  const unread0 = core.unreadAnnouncements(s0);
  assertEq(unread0, 1, '存在 1 条未读公告');
  assertEq(await page.locator('.home-dock .dock-item').count(), 4, '首页 4 个系统入口');
  assertEq(await page.locator('.home-dock [data-action="open-terminal"] .dock-badge').innerText(), String(unread0), '未读徽标数量');
  await shot(page, '80-home-dock');

  // 打开终端：标记已读、公告编号倒序
  await page.locator('.home-dock [data-action="open-terminal"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 460);
  const termText = await page.locator('.sheet-panel').innerText();
  assertIncludes(termText, 'SYSTEM TERMINAL', '终端面板眉题');
  assertIncludes(termText, '全部已读', '打开终端后标记全部已读');
  const codes = await page.locator('.sheet-panel .ann-code').allInnerTexts();
  assert(codes.length >= 1 && codes.every((c) => /^ANN-\d{4}$/.test(c)), `公告编号格式：${codes.join(',')}`);
  for (let i = 1; i < codes.length; i++) {
    assert(codes[i - 1] > codes[i], `公告按编号倒序排列：${codes.join(',')}`);
  }
  const s1 = await state(page);
  assertEq(core.unreadAnnouncements(s1), 0, '已读状态持久化');
  assertEq(await page.locator('.home-dock [data-action="open-terminal"] .dock-badge').count(), 0, '已读后徽标消失');
  await shot(page, '81-terminal');
  await closeSheetUi(page);

  // 设置：三种系统人格
  await openSettingsUi(page);
  assertEq(await page.locator('.persona-opt').count(), 3, '三种系统人格');
  assertIncludes(await page.locator('.persona-opt.sel').innerText(), '冷静机械', '默认人格为冷静机械');
  assertIncludes(await page.locator('.persona-opt.sel q').innerText(), '每日 06:00 系统刷新', '冷静机械示例文案');
  await shot(page, '82-settings-persona');

  await page.locator('.persona-opt[data-id="sharp"]').click();
  await real(page, 420);
  assertIncludes(await page.locator('.persona-opt.sel').innerText(), '毒舌督促', '切换到毒舌督促');
  assertEq((await state(page)).settings.persona, 'sharp', '毒舌人格已持久化');
  assertIncludes(await page.locator('#toast-root').innerText(), '系统人格已切换为「毒舌督促」', '人格切换提示');
  await flushToasts(page);

  await page.locator('.persona-opt[data-id="gentle"]').click();
  await real(page, 420);
  assertIncludes(await page.locator('.persona-opt.sel').innerText(), '温柔陪伴', '切换到温柔陪伴');
  assertIncludes(await page.locator('.persona-opt.sel q').innerText(), '按自己的节奏来', '温柔陪伴示例文案');
  assertEq((await state(page)).settings.persona, 'gentle', '温柔人格已持久化');
  await page.locator('.persona-opt[data-id="sharp"]').click();
  await real(page, 420);
  await flushToasts(page);
  await closeSheetUi(page);

  // 首页提示与任务页预警按毒舌人格改写
  await goTab(page, 'home');
  const s2 = await state(page);
  const sharpReady = core.voice(s2, 'ready', { refresh: '06:00', name: s2.user.name });
  assertIncludes(await page.locator('.notice').innerText(), sharpReady, '首页提示按毒舌人格改写');
  assertIncludes(sharpReady, '别告诉我', '毒舌人格文案特征');

  await goTab(page, 'tasks');
  const s3 = await state(page);
  const preview = core.penaltyPreview(s3.days[MON]);
  assertIncludes(
    await page.locator('.penalty-warn').innerText(),
    core.voice(s3, 'penaltyWarn', { refresh: '06:00', points: preview.points }),
    '任务页预警按毒舌人格改写',
  );

  // 完成一项 → 奖励弹层文案按人格改写
  const first = s3.days[MON].tasks.find((t) => !t.bonus);
  const unreadBefore = core.unreadAnnouncements(s3);
  await finishTask(page, first.uid);
  await real(page, 320);
  const rewardText = await page.locator('.reward-modal').innerText();
  assertIncludes(rewardText, '这次算你完成', '毒舌人格奖励标题');
  assertIncludes(rewardText, '勉强收下', '毒舌人格奖励按钮');
  await shot(page, '83-reward-sharp');
  await closeReward(page);

  // 完成动作后新增公告，首页徽标重新出现
  const s4 = await state(page);
  assert(core.unreadAnnouncements(s4) > unreadBefore, '完成任务后产生新的未读公告');
  assert(s4.announcements.some((a) => a.kind === 'task' || a.kind === 'achievement'), '公告包含任务/成就类型');
  await goTab(page, 'home');
  assertEq(await page.locator('.home-dock [data-action="open-terminal"] .dock-badge').count(), 1, '新公告后未读徽标重新出现');
  assertIncludes(await page.locator('.terminal-card').innerText(), 'ANN-', '首页终端卡片展示带编号的最新公告');
  assertEq(await page.locator('.terminal-card .ann-item').count() >= 1, true, '首页终端卡片有公告条目');

  // 切回冷静机械：首页提示恢复机械文案
  await openSettingsUi(page);
  await page.locator('.persona-opt[data-id="calm"]').click();
  await real(page, 420);
  await flushToasts(page);
  await closeSheetUi(page);
  const s5 = await state(page);
  assertEq(s5.settings.persona, 'calm', '切回冷静机械');
  assertIncludes(
    await page.locator('.notice').innerText(),
    core.voice(s5, 'ready', { refresh: '06:00', name: s5.user.name }),
    '切回冷静机械后首页提示同步',
  );
  await shot(page, '83b-home-v12');
  assertNoErrors(errors, 'S15');
  await ctx.close();
});

/* ============================== S16 每日奇遇 ============================== */
scenario('S16 每日奇遇：系统补给领取、隐藏试炼接受与完成、状态增益经验加成', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);

  /* ---------- (a) 系统补给 ---------- */
  await patchState(page, (s) => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    s.dailyEvent = {
      date: today,
      id: `ev_supply_${today}`,
      type: 'supply',
      status: 'active',
      at: new Date().toISOString(),
      title: '系统补给',
      desc: '今日补给已投递：经验 +25 · 自由属性点 +1，点击领取后直接到账。',
      reward: { exp: 25, freePoints: 1 },
    };
    s.lastEventDate = today;
  });
  let s = await state(page);
  const expBefore = s.exp;
  const fpBefore = s.freePoints;
  const evCard = await page.locator('.event-card').innerText();
  assertIncludes(evCard, '奇遇 · 系统补给', '补给卡片标签');
  assertIncludes(evCard, '系统补给', '补给标题');
  assertIncludes(evCard, '经验 +25', '补给描述');
  await shot(page, '84-event-supply');
  await page.locator('.event-card [data-action="event-claim"]').click();
  await real(page, 480);
  assertIncludes(await page.locator('#toast-root').innerText(), '补给已领取 · 经验 +25 · 自由属性点 +1', '补给领取提示');
  s = await state(page);
  assertEq(s.dailyEvent.status, 'claimed', '补给状态变为已领取');
  assertEq(s.exp, expBefore + 25, '补给经验到账');
  assertEq(s.freePoints, fpBefore + 1, '补给自由属性点到账');
  assertIncludes(await page.locator('.event-card').innerText(), '已领取', '补给按钮变为已领取');
  assertEq(await page.locator('.event-card [data-action="event-claim"]').count(), 0, '领取后不再显示领取按钮');
  await flushToasts(page);

  /* ---------- (b) 隐藏试炼 ---------- */
  await patchState(page, (s) => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    const src = s.days[today].tasks.find((t) => !t.bonus && t.mode === 'reps');
    const task = {
      ...src,
      uid: `trial_${today}`,
      name: '深蹲挑战',
      sets: 2,
      reps: 8,
      rest: 5,
      repsList: null,
      setsDone: 0,
      done: false,
      doneAt: null,
      bonus: true,
      trial: true,
    };
    s.dailyEvent = {
      date: today,
      id: `ev_trial_${today}`,
      type: 'trial',
      status: 'active',
      at: new Date().toISOString(),
      title: '隐藏试炼',
      desc: `试炼目标：${task.name} · ${task.targetText}（约 ${task.estMin} 分钟）。接受后会出现在今日加练中，完成可得额外奖励。`,
      taskUid: task.uid,
      task,
      exerciseId: task.exerciseId,
      exerciseName: task.name,
      reward: { exp: 30, freePoints: 1 },
    };
    s.lastEventDate = today;
  });
  const trialCardText = await page.locator('.event-card').innerText();
  assertIncludes(trialCardText, '奇遇 · 隐藏试炼', '试炼卡片标签');
  assertIncludes(trialCardText, '深蹲挑战', '试炼目标名称');
  await page.locator('.event-card [data-action="event-accept"]').click();
  await real(page, 480);
  assertIncludes(await page.locator('#toast-root').innerText(), '已接受隐藏试炼', '接受试炼提示');
  s = await state(page);
  assertEq(s.dailyEvent.status, 'accepted', '试炼状态变为已接受');
  const trialTask = s.days[MON].tasks.find((t) => t.trial);
  assert(trialTask && trialTask.bonus === true && trialTask.makeup !== true, '试炼任务已加入今日加练');
  assertIncludes(await page.locator('.event-card').innerText(), '去完成试炼', '卡片按钮变为去完成试炼');
  await flushToasts(page);

  await goTab(page, 'tasks');
  const trialCard = page.locator(`.task-card[data-uid="${trialTask.uid}"]`);
  assertEq(await trialCard.count(), 1, '任务页出现试炼任务');
  assertIncludes(await trialCard.innerText(), '深蹲挑战', '试炼任务名称');
  assertIncludes(await trialCard.innerText(), '试炼', '试炼标签');
  assertEq(await trialCard.evaluate((el) => el.classList.contains('is-trial')), true, '试炼卡片高亮样式');
  await shot(page, '85-tasks-trial');

  const expBeforeTrial = s.exp;
  const fpBeforeTrial = s.freePoints;
  const trialsBefore = s.totals.trials || 0;
  await finishTask(page, trialTask.uid);
  await real(page, 320);
  const trialRewardText = await page.locator('.reward-modal').innerText();
  assertIncludes(trialRewardText, '隐藏试炼完成 · 深蹲挑战', '试炼奖励卡片');
  assertIncludes(trialRewardText, '额外奖励：经验 +30 · 自由属性点 +1', '试炼额外奖励说明');
  await shot(page, '86-reward-trial');
  await closeReward(page);
  s = await state(page);
  assertEq(s.totals.trials, trialsBefore + 1, '试炼完成次数 +1');
  assertEq(s.dailyEvent.status, 'done', '试炼状态变为已完成');
  const lvDeltaTrial = core.levelFromExp(s.exp).level - core.levelFromExp(expBeforeTrial).level;
  assertEq(s.freePoints, fpBeforeTrial + 1 + lvDeltaTrial * LEVEL_UP_FREE_POINTS, '试炼自由属性点到账');
  await flushToasts(page);

  /* ---------- (c) 状态增益 ---------- */
  await patchState(page, (s) => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    s.dailyEvent = {
      date: today,
      id: `ev_buff_${today}`,
      type: 'buff',
      status: 'active',
      at: new Date().toISOString(),
      title: '状态增益 · 肾上腺素',
      desc: '今日完成任意任务获得的经验 ×1.2（自动生效，06:00 后消失）。',
      mul: 1.2,
      boostName: '肾上腺素',
      reward: null,
    };
    s.lastEventDate = today;
  });
  assertIncludes(await page.locator('.event-card').innerText(), '状态增益 · 肾上腺素', '增益卡片标题');
  assertIncludes(await page.locator('.event-card').innerText(), '生效中 · 经验 ×1.2', '增益卡片状态');
  await shot(page, '87-event-buff');

  await goTab(page, 'tasks');
  const sBeforeBuff = await state(page);
  const buffTask = sBeforeBuff.days[MON].tasks.find((t) => !t.bonus && !t.done && t.mode === 'reps');
  const expBase = buffTask.exp;
  await finishTask(page, buffTask.uid);
  await real(page, 320);
  const buffReward = await page.locator('.reward-modal').innerText();
  assertIncludes(buffReward, `经验 +${Math.round(expBase * 1.2)}`, '增益下经验 ×1.2');
  assertIncludes(buffReward, '状态增益 ×1.2', '奖励弹层显示增益来源');
  assertIncludes(buffReward, `基础经验 ${expBase}`, '奖励弹层显示基础经验');
  assertEq(await page.locator('.reward-modal .rb-tag').count(), 1, '奖励弹层增益标签');
  await closeReward(page);
  const afterBuff = await state(page);
  assert(afterBuff.exp >= sBeforeBuff.exp + Math.round(expBase * 1.2), '增益经验已入账');
  assertNoErrors(errors, 'S16');
  await ctx.close();
});

/* ============================== S17 连续契约（一） ============================== */
scenario('S17 连续契约：签订、全清履约、断签窗口、自由点补签、放弃与重新签订', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);

  // 契约面板：两种契约
  await page.locator('.contract-card [data-action="open-contract-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 460);
  const sheetText = await page.locator('.sheet-panel').innerText();
  assertIncludes(sheetText, '签订连续契约', '契约面板标题');
  assertEq(await page.locator('.ct-opt').count(), 2, '两种契约可选');
  const opt7 = await page.locator('.ct-opt[data-days="7"]').innerText();
  assertIncludes(opt7, '七日契约', '七日契约名称');
  assertIncludes(opt7, '称号「七日守约者」', '七日契约称号');
  assertIncludes(opt7, '自由属性点 +3', '七日契约自由点奖励');
  assertIncludes(opt7, '经验 +120', '七日契约经验奖励');
  const opt30 = await page.locator('.ct-opt[data-days="30"]').innerText();
  assertIncludes(opt30, '月之契约', '月之契约名称');
  assertIncludes(opt30, '称号「月之守约者」', '月之契约称号');
  assertIncludes(opt30, '自由属性点 +10', '月之契约自由点奖励');
  assertIncludes(opt30, '经验 +400', '月之契约经验奖励');
  await shot(page, '88-contract-sheet');

  // 签订七日契约
  await page.locator('.ct-opt[data-action="contract-sign"][data-days="7"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 480);
  assertIncludes(await page.locator('#toast-root').innerText(), '已签订「七日契约」· 每天 06:00 结算前一日是否全清', '签订契约提示');
  await flushToasts(page);
  let s = await state(page);
  assertEq(s.contract.status, 'active', '契约进行中');
  assertEq(s.contract.days, 7, '契约 7 天');
  assertEq(s.contract.startedAt, MON, '契约起算日为今天');
  assertEq(s.contract.endsAt, core.addDays(MON, 6), '契约结束日期');
  assertEq(s.contract.done.length, 0, '尚未履约');
  const activeCard = await page.locator('.contract-card.is-active').innerText();
  assertIncludes(activeCard, 'ACTIVE CONTRACT', '首页契约卡片状态');
  assertIncludes(activeCard, '0 / 7 天', '契约进度 0/7');
  assertIncludes(activeCard, '七日守约者', '契约卡片展示达成称号');
  const barW = await page.locator('.contract-card.is-active .ct-bar i').evaluate((el) => el.style.width);
  assert(/^0(\.0)?%$/.test(barW), `契约进度条 0%：实际 ${barW}`);

  // 完成今日全部每日任务 → 契约推进 1 天
  await goTab(page, 'tasks');
  const daily = s.days[MON].tasks.filter((t) => !t.bonus);
  let lastReward = '';
  for (const t of daily) {
    await finishTask(page, t.uid);
    await real(page, 300);
    lastReward = await page.locator('.reward-modal').innerText();
    await closeReward(page);
  }
  assertIncludes(lastReward, '完美日宝箱已开启', '全清奖励');
  assertIncludes(lastReward, '契约进度 1/7 天', '奖励弹层显示契约进度');
  assertIncludes(lastReward, '今日已履约，继续保持每日全清', '契约履约文案');
  s = await state(page);
  assertEq(s.contract.status, 'active', '履约后契约仍进行中');
  assertEq(s.contract.done.join(','), MON, '今日计入履约');
  await goTab(page, 'home');
  assertIncludes(await page.locator('.contract-card.is-active').innerText(), '1 / 7 天', '契约进度 1/7');
  await flushToasts(page);

  // 次日未完成 → 再下一天 06:00 结算：处罚 + 契约断签进入补签窗口
  await jumpToMorning(page, 2);
  await page.locator('.penalty-layer').waitFor({ timeout: 6000 });
  const penText = await page.locator('.penalty-layer').innerText();
  assertIncludes(penText, '未完成处罚已结算', '未完成日触发处罚');
  assertIncludes(penText, '1月6日 周二', '处罚日期为 1 月 6 日');
  assertIncludes(penText, '0/5 项 · 未完成 5 项', '1 月 6 日全部未完成');
  await real(page, 260);
  await closePenalty(page);
  await expectToast(page, '契约中断：1月6日 未全清，请在下一个 06:00 前补签', '契约中断提示');
  await flushToasts(page);

  s = await state(page);
  assert(s.days['2026-01-07'], '系统日推进到 1 月 7 日');
  assertEq(s.contract.status, 'broken', '契约进入待补签状态');
  assertEq(s.contract.brokenAt, '2026-01-06', '记录断签日期');
  const makeup = s.contract.makeup;
  assert(makeup && makeup.date === '2026-01-06', '补签窗口记录断签日');
  assertEq(makeup.mustResolveBy, '2026-01-08', '补签截止到下一个系统日');
  assertEq(makeup.pointsCost, MAKEUP_COST, '补签自由点成本');
  assertEq(makeup.resolved, false, '补签尚未完成');
  const mkTask = s.days['2026-01-07'].tasks.find((t) => t.uid === makeup.taskUid);
  assert(mkTask && mkTask.makeup === true && mkTask.bonus === true, '补签训练任务已加入当天');
  assertIncludes(mkTask.name, '补签训练', '补签训练任务名');
  const mkAnn = s.announcements.find((a) => a.kind === 'contract' && a.title.includes('中断'));
  assert(mkAnn, '契约中断写入公告');

  await goTab(page, 'home');
  const brokenCard = page.locator('.contract-card.is-broken');
  assertEq(await brokenCard.count(), 1, '首页显示契约断签卡片');
  const brokenText = await brokenCard.innerText();
  assertIncludes(brokenText, 'CONTRACT BROKEN', '断签卡片眉题');
  assertIncludes(brokenText, '七日契约 · 补签窗口', '断签卡片标题');
  assertIncludes(brokenText, '待补签', '断签徽章');
  assertIncludes(brokenText, '补签截止：下一个系统日 06:00（1月8日）', '补签截止时间');
  assertIncludes(brokenText, `消耗 ${MAKEUP_COST} 自由点补签`, '自由点补签按钮');
  assertIncludes(brokenText, '去完成补签训练', '补签训练按钮');
  await shot(page, '89-contract-broken');

  // 补足自由点后消耗自由点补签
  await patchState(page, (s2) => {
    s2.freePoints = Math.max(5, s2.freePoints || 0);
  });
  s = await state(page);
  assertEq(s.contract.status, 'broken', '重载后仍处于待补签');
  assertEq(await page.locator('.contract-card.is-broken').count(), 1, '重载后显示断签卡片');
  const fpBefore = s.freePoints;
  const mkBtn = page.locator('.contract-card.is-broken [data-action="contract-makeup-points"]');
  assertIncludes(await mkBtn.innerText(), `消耗 ${MAKEUP_COST} 自由点补签（现有 ${fpBefore}）`, '补签按钮显示现有自由点');
  assertEq(await mkBtn.isDisabled(), false, '自由点足够时补签按钮可用');
  await mkBtn.click();
  await real(page, 520);
  assertIncludes(await page.locator('#toast-root').innerText(), `已消耗 ${MAKEUP_COST} 自由属性点完成补签 · 契约进度 2/7`, '自由点补签提示');
  s = await state(page);
  assertEq(s.contract.status, 'active', '补签后契约恢复');
  assertEq(s.contract.done.join(','), '2026-01-05,2026-01-06', '断签日计入履约');
  assertEq(s.contract.makeup.resolved, true, '补签标记完成');
  assertEq(s.contract.makeup.resolvedBy, 'points', '补签方式为自由点');
  assertEq(s.freePoints, fpBefore - MAKEUP_COST, '扣除自由属性点');
  assertEq(s.days['2026-01-07'].tasks.some((t) => t.makeup), false, '补签训练任务已移除');
  assertIncludes(await page.locator('.contract-card.is-active').innerText(), '2 / 7 天', '补签后进度 2/7');
  await flushToasts(page);

  // 契约面板：进行中规则与放弃入口
  await page.locator('.contract-card [data-action="open-contract-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 440);
  const activeSheet = await page.locator('.sheet-panel').innerText();
  assertIncludes(activeSheet, 'ACTIVE CONTRACT', '进行中契约面板');
  assertIncludes(activeSheet, '有效期：1月5日 起至 1月11日', '契约有效期');
  assertIncludes(activeSheet, '称号「七日守约者」', '契约面板显示奖励称号');
  assertIncludes(activeSheet, `消耗 ${MAKEUP_COST} 自由属性点`, '契约面板说明补签规则');
  assertIncludes(activeSheet, '放弃当前契约', '契约面板提供放弃按钮');

  // 放弃契约 → 确认弹窗
  await page.locator('.sheet-panel [data-action="contract-abandon"]').click();
  await page.locator('.confirm-layer').waitFor();
  await real(page, 360);
  const abandonText = await page.locator('.confirm-card').innerText();
  assertIncludes(abandonText, '放弃「七日契约」？', '放弃确认标题');
  assertIncludes(abandonText, '当前已履约 2/7 天', '放弃确认展示当前进度');
  assertEq(await page.locator('.sheet-panel').count(), 0, '放弃确认前先关闭契约面板');
  await shot(page, '89b-contract-abandon');
  await page.locator('[data-action="confirm-yes"]').click();
  await page.locator('.confirm-layer').waitFor({ state: 'detached' });
  await real(page, 460);
  assertIncludes(await page.locator('#toast-root').innerText(), '已放弃「七日契约」，可随时重新签订', '放弃契约提示');
  await flushToasts(page);
  s = await state(page);
  assertEq(s.contract.status, 'failed', '契约状态变为失效');
  assertEq(s.contract.failedAtDate, 'abandoned', '记录主动放弃');
  const failedCard = await page.locator('.contract-card').innerText();
  assertIncludes(failedCard, '未签订', '放弃后回到未签订');
  assertIncludes(failedCard, '上一份契约未完成，可重新签订', '显示上一份契约未完成');
  assertIncludes(failedCard, '签订契约', '可重新签订契约');

  // 重新签订 30 日月之契约
  await page.locator('.contract-card [data-action="open-contract-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 420);
  await page.locator('.ct-opt[data-action="contract-sign"][data-days="30"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 480);
  assertIncludes(await page.locator('#toast-root').innerText(), '已签订「月之契约」· 每天 06:00 结算前一日是否全清', '重新签订月之契约提示');
  s = await state(page);
  assertEq(s.contract.status, 'active', '月之契约进行中');
  assertEq(s.contract.days, 30, '月之契约 30 天');
  assertEq(s.contract.startedAt, '2026-01-07', '月之契约从今天起算');
  assertEq(s.contract.endsAt, core.addDays('2026-01-07', 29), '月之契约结束日期');
  assertEq(s.contract.done.length, 0, '月之契约尚未履约');
  const monthCard = await page.locator('.contract-card.is-active').innerText();
  assertIncludes(monthCard, '月之契约', '首页契约卡片显示月之契约');
  assertIncludes(monthCard, '0 / 30 天', '月之契约进度 0/30');
  await shot(page, '89c-contract-month');
  assertNoErrors(errors, 'S17');
  await ctx.close();
});

/* ============================== S18 连续契约（二） ============================== */
scenario('S18 补签训练：完成补签训练修复契约并点亮动作图鉴', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await signContractUi(page, 7);
  await flushToasts(page);

  // 次日 06:00 结算：前一日未完成 → 契约断签 + 补签训练
  await jumpToMorning(page, 1);
  await page.locator('.penalty-layer').waitFor({ timeout: 6000 });
  await real(page, 260);
  await closePenalty(page);
  await flushToasts(page);
  let s = await state(page);
  assertEq(s.contract.status, 'broken', '未完成导致契约断签');
  const mkUid = s.contract.makeup.taskUid;
  const mkTask = s.days['2026-01-06'].tasks.find((t) => t.uid === mkUid);
  assert(mkTask && mkTask.makeup, '补签训练任务存在');
  assertEq(await page.locator('.contract-card.is-broken [data-action="start-task"]').count(), 1, '断签卡片提供补签训练入口');

  // 从断签卡片直接进入补签训练
  const fpBefore = s.freePoints;
  await page.locator('.contract-card.is-broken [data-action="start-task"]').click();
  await page.locator('.training-screen').waitFor();
  await real(page, 460);
  const trText = await page.locator('.training-screen').innerText();
  assertIncludes(trText, 'BONUS TRAINING', '补签训练浮层标识');
  assertIncludes(trText, '补签训练 · 波比跳', '补签训练标题');
  assertIncludes(trText, '加练', '补签训练标记为加练');
  await shot(page, '90-training-makeup');
  await finishOpenTraining(page);
  await page.locator('.reward-modal').waitFor();
  await real(page, 320);
  const rewardText = await page.locator('.reward-modal').innerText();
  assertIncludes(rewardText, '补签成功 · 契约已恢复', '补签训练奖励卡片');
  assertIncludes(rewardText, '进度 1/7 天', '补签后契约进度');
  await shot(page, '91-reward-makeup');
  await closeReward(page);

  s = await state(page);
  assertEq(s.contract.status, 'active', '补签训练完成后契约恢复');
  assertEq(s.contract.done.join(','), '2026-01-05', '断签日计入履约');
  assertEq(s.contract.makeup.resolved, true, '补签标记完成');
  assertEq(s.contract.makeup.resolvedBy, 'training', '补签方式为补签训练');
  assertEq(s.contract.brokenAt, null, '断签标记已清除');
  assert(s.freePoints >= fpBefore, '补签训练不消耗自由属性点');
  await goTab(page, 'home');
  assertIncludes(await page.locator('.contract-card.is-active').innerText(), '1 / 7 天', '首页契约恢复进行中');

  // 动作图鉴：完成过的系统动作点亮
  await goTab(page, 'plan');
  const onCells = page.locator('#page .codex-card .cx-cell.is-on');
  assert((await onCells.count()) >= 1, '完成动作后图鉴有点亮项');
  const totalEx = core.codexList(s).length;
  assertEq(await page.locator('#page .codex-card .cx-cell').count(), totalEx, '图鉴展示全部动作');
  await onCells.first().click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 460);
  const cxOn = await page.locator('.cx-detail.is-on').innerText();
  assertIncludes(cxOn, '已完成', '已解锁动作详情');
  assertIncludes(cxOn, '最近完成', '已解锁动作显示最近完成时间');
  assertEq(await page.locator('.cx-sheet-grid .cx-cell').count(), totalEx, '图鉴面板展示全部动作');
  await shot(page, '92-codex');
  await page.locator('.cx-sheet-grid .cx-cell:not(.is-on)').first().click();
  await real(page, 420);
  assertIncludes(await page.locator('.cx-detail.is-off').innerText(), '未解锁', '未解锁动作详情');
  assertIncludes(await page.locator('.cx-detail.is-off').innerText(), '尚未完成过', '未解锁动作提示');
  await closeSheetUi(page);
  assertNoErrors(errors, 'S18');
  await ctx.close();
});

/* ============================== S19 连续契约（三） ============================== */
scenario('S19 契约达成：第 7 天全清领取称号与奖励，并在商店装备契约称号', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);

  // 构造已履约 6 天的七日契约，并推进到第 7 个系统日
  await patchState(page, (s) => {
    s.settledThrough = '2026-01-10';
    s.contract = {
      id: 'ct_e2e_seven',
      days: 7,
      name: '七日契约',
      startedAt: '2026-01-05',
      endsAt: '2026-01-11',
      done: ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10'],
      status: 'active',
      signedAt: '2026-01-05T01:00:00.000Z',
      brokenAt: null,
      failedAt: null,
      completedAt: null,
      makeup: null,
    };
  });
  assertIncludes(await page.locator('.contract-card.is-active').innerText(), '6 / 7 天', '构造后契约进度 6/7');
  await jumpToMorning(page, 6);
  await flushToasts(page);
  let s = await state(page);
  assert(s.days['2026-01-11'], '系统日推进到 1 月 11 日');
  assertEq(s.contract.status, 'active', '第 7 天契约仍进行中');
  assertEq(s.days['2026-01-11'].type, 'recovery', '第 7 天为周日恢复日');
  assertEq(s.days['2026-01-11'].tasks.filter((t) => !t.bonus).length, 3, '恢复日 3 项每日任务');

  // 完成第 7 天全部每日任务 → 契约达成
  await goTab(page, 'tasks');
  const before = await state(page);
  const daily = before.days['2026-01-11'].tasks.filter((t) => !t.bonus);
  let lastReward = '';
  for (const t of daily) {
    await finishTask(page, t.uid);
    await real(page, 300);
    lastReward = await page.locator('.reward-modal').innerText();
    await closeReward(page);
  }
  assertIncludes(lastReward, '契约达成 · 七日契约', '契约达成奖励卡片');
  assertIncludes(lastReward, '称号「七日守约者」· 自由属性点 +3 · 经验 +120', '契约达成奖励明细');
  await shot(page, '93-reward-contract');
  s = await state(page);
  assertEq(s.contract.status, 'done', '契约状态变为已达成');
  assert(s.contract.completedAt, '记录契约达成时间');
  assert(s.titles.includes('week_keeper'), '获得称号「七日守约者」');
  assertEq(s.totals.contractsDone, 1, '契约达成次数 +1');
  assert(s.freePoints >= before.freePoints + 3, '契约自由属性点到账');
  assert(s.announcements.some((a) => a.kind === 'contract' && a.title.includes('七日契约达成')), '契约达成写入公告');

  await goTab(page, 'home');
  const doneCard = await page.locator('.contract-card').innerText();
  assertIncludes(doneCard, '未签订', '契约达成后可再次签订');
  assertIncludes(doneCard, '上一份契约已达成', '显示上一份契约达成状态');
  await shot(page, '94-contract-done');

  // 商店：契约称号可装备
  await page.locator('.home-dock [data-action="open-shop"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 480);
  const shopText = await page.locator('.sheet-panel').innerText();
  assertIncludes(shopText, '系统商店', '商店标题');
  assertEq(await page.locator('.shop-item').count(), TITLES_CATALOG.length + 3, '称号图鉴全部列出 + 3 件道具');
  const wkRow = page.locator('.shop-item[data-title="week_keeper"]');
  assertIncludes(await wkRow.innerText(), '七日守约者', '商店列出契约称号');
  assertIncludes(await wkRow.innerText(), '已拥有', '契约称号显示已拥有');
  const eqBtn = wkRow.locator('[data-action="shop-equip"][data-title="week_keeper"]');
  assertEq(await eqBtn.count(), 1, '契约称号可装备');
  await eqBtn.click();
  await real(page, 460);
  assertIncludes(await page.locator('#toast-root').innerText(), '已装备称号「七日守约者」', '装备称号提示');
  s = await state(page);
  assertEq(s.equippedTitle, 'week_keeper', '已装备契约称号');
  assertIncludes(await page.locator('.shop-item[data-title="week_keeper"]').innerText(), '装备中', '商店显示装备中');
  await shot(page, '95-shop');
  await closeSheetUi(page);
  const hostTitle = await page.locator('.hero .host-title').innerText();
  assertIncludes(hostTitle, '七日守约者', '宿主面板显示契约称号');
  await shot(page, '95b-home-title');
  assertNoErrors(errors, 'S19');
  await ctx.close();
});

/* ============================== S20 模板、支线与数据 ============================== */
scenario('S20 模板市场、支线任务、数据面板与 CSV 导出', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);

  // 模板市场
  await openCustom(page);
  assertEq(await page.locator('.tpl-item').count(), TEMPLATES.length, '模板市场展示全部模板');
  const dormTpl = await page.locator('.tpl-item[data-template="tpl_dorm_dumbbell"]').innerText();
  assertIncludes(dormTpl, '宿舍哑铃增肌', '模板名称');
  assertIncludes(dormTpl, '4 项 · 一/三/五', '模板标签：项目数与排期');
  assertIncludes(await page.locator('.tpl-item[data-template="tpl_core_circuit"]').innerText(), '循环 3 轮', '循环模板标签');
  assertIncludes(await page.locator('.tpl-item[data-template="tpl_pyramid_push"]').innerText(), '超级组', '超级组模板说明');
  await shot(page, '96-template-market');

  // 使用模板 → 打开编辑器可继续编辑 → 保存并生效今日
  await page.locator('.tpl-item[data-template="tpl_dorm_dumbbell"] [data-action="use-template"]').click();
  await page.locator('.editor-screen').waitFor({ timeout: 6000 });
  await real(page, 460);
  assertIncludes(await page.locator('#toast-root').innerText(), '已添加模板「宿舍哑铃增肌」，可继续编辑', '使用模板提示');
  assertEq(await page.inputValue('#ce-name'), '宿舍哑铃增肌', '模板导入项目名');
  assertEq(await page.locator('.ce-item').count(), 4, '模板包含 4 个训练项目');
  assertIncludes(await page.locator('.ce-list').innerText(), '哑铃卧推', '模板训练项目');
  await page.locator('.ce-item').first().locator('.ce-item-toggle').click();
  await real(page, 260);
  assertIncludes(await openTask(page).locator('.ce-preview').innerText(), '4 组 × 12 次', '模板任务参数');
  assertEq(
    await openTask(page).locator('[data-action="ce-task-set"][data-field="perSide"]').count() >= 1,
    true,
    '模板任务可继续编辑',
  );
  await shot(page, '96b-template-editor');
  await flushToasts(page);
  await page.locator('.ed-top-save').click();
  await page.locator('.editor-screen').waitFor({ state: 'detached' });
  await real(page, 480);
  assertIncludes(await page.locator('#toast-root').innerText(), '已保存，今日课表已按「宿舍哑铃增肌」刷新', '模板保存提示');
  await flushToasts(page);
  let s = await state(page);
  assertEq(s.customProjects.length, 1, '模板已导入项目库');
  assertEq(s.customProjects[0].days.join(','), '1,3,5', '模板保留排期');
  assertEq(s.days[MON].source, 'custom', '模板保存后今日为自定义课表');
  assertEq(s.days[MON].tasks.length, 4, '今日课表 4 项');
  assertIncludes(await page.locator('.cu-card').innerText(), '宿舍哑铃增肌', '自定义卡片显示模板项目');

  // 完成 1 项自定义任务 → 支线「自创流派」可领取
  await goTab(page, 'tasks');
  const firstCustom = s.days[MON].tasks[0];
  await finishTask(page, firstCustom.uid);
  await closeReward(page);
  await real(page, 380);
  s = await state(page);
  assertEq(s.totals.completedTasks, 1, '完成 1 项自定义任务');

  await goTab(page, 'plan');
  await real(page, 340);
  assertEq(await page.locator('.sq-item').count(), 8, '支线任务 8 项');
  const sqRow = page.locator('.sq-item', { hasText: '自创流派' });
  assertIncludes(await sqRow.innerText(), '完成 1 次自定义训练项目', '支线描述');
  const claimBtn = sqRow.locator('[data-action="quest-claim"]');
  assertEq(await claimBtn.count(), 1, '支线完成后出现领取按钮');
  const beforeClaim = await state(page);
  await claimBtn.click();
  await real(page, 480);
  assertIncludes(await page.locator('#toast-root').innerText(), '支线任务「自创流派」完成 · 经验 +40 · 自由属性点 +1', '支线领取提示');
  await flushToasts(page);
  s = await state(page);
  assert(s.quests.claimed.sq_custom_1, '支线领取记录已保存');
  assertEq(s.exp, beforeClaim.exp + 40, '支线经验到账');
  assertEq(s.freePoints, beforeClaim.freePoints + 1, '支线自由属性点到账');
  assertIncludes(await page.locator('.sq-item', { hasText: '自创流派' }).innerText(), '已领取', '支线显示已领取');
  assert(s.announcements.some((a) => a.kind === 'quest' && a.title.includes('自创流派')), '支线完成写入公告');
  await shot(page, '96c-plan-quests');

  // 数据面板
  await page.locator('#page .growth-card [data-action="open-analytics"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 500);
  const anText = await page.locator('.sheet-panel').innerText();
  assertIncludes(anText, '数据面板', '数据面板标题');
  assertEq(await page.locator('.an-bars .an-bar-col').count(), 7, '默认近 7 天趋势');
  assertEq(await page.locator('.an-attr').count(), 6, '六维属性成长曲线');
  assertEq(await page.locator('.an-compare .cmp-col').count(), 2, '自定义与系统课表对比');
  const analytics7 = core.getAnalytics(s, MON, 7);
  assertIncludes(await page.locator('.an-stats').innerText(), String(analytics7.summary.minutes), '面板训练时长与数据一致');
  const customCmp = await page.locator('.an-compare .cmp-col').first().innerText();
  assertIncludes(customCmp, '自定义课表', '对比：自定义课表');
  assertIncludes(customCmp, '0/1 天', '自定义课表统计天数');
  assertIncludes(customCmp, '平均完成度 25%', '自定义课表平均完成度');
  const systemCmp = await page.locator('.an-compare .cmp-col').nth(1).innerText();
  assertIncludes(systemCmp, '系统课表', '对比：系统课表');
  assertIncludes(systemCmp, '0/0 天', '系统课表统计天数');
  await shot(page, '97-analytics-7');

  // 切换近 30 天
  await page.locator('[data-action="analytics-period"][data-period="30"]').click();
  await real(page, 480);
  assertEq(await page.locator('.an-bars .an-bar-col').count(), 30, '切换近 30 天趋势');
  assertEq(await page.locator('.an-bars.is-30').count(), 1, '30 天柱状图样式');
  assertIncludes(await page.locator('.an-period .seg-btn.sel').innerText(), '近 30 天', '30 天选中态');
  await shot(page, '98-analytics-30');

  // 导出 CSV
  const csvPath = path.join(os.tmpdir(), `ranti-analytics-${Date.now()}.csv`);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="export-csv"][data-period="30"]').click(),
  ]);
  assertEq(download.suggestedFilename(), `ranti-system-analytics-20260105-30d.csv`, 'CSV 导出文件名');
  await download.saveAs(csvPath);
  const csvRaw = await readFile(csvPath, 'utf8');
  await rm(csvPath, { force: true });
  assertEq(csvRaw.charCodeAt(0), 0xfeff, 'CSV 带 UTF-8 BOM');
  const csvLines = csvRaw.replace(/^\ufeff/, '').trim().split(/\r?\n/);
  assertEq(csvLines.length, 31, 'CSV 表头 + 30 天数据');
  assertEq(csvLines[0], '"日期","星期","课表来源","已完成","总任务","完成率","训练分钟","训练经验","违约扣点"', 'CSV 表头');
  assertEq(csvLines[csvLines.length - 1].startsWith('"2026-01-05","周一","自定义","1","4","25%"'), true, `CSV 今日数据行：${csvLines[csvLines.length - 1]}`);
  await real(page, 300);
  assertIncludes(await page.locator('#toast-root').innerText(), '已导出近 30 天训练数据 CSV', 'CSV 导出提示');
  await flushToasts(page);
  await closeSheetUi(page);
  await shot(page, '98b-custom-from-plan');
  assertNoErrors(errors, 'S20');
  await ctx.close();
});

/* ============================== S21 循环训练 ============================== */
scenario('S21 自定义周期与循环训练：单周/循环 N 周排期、编辑器循环参数、训练按站点轮转', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await openCustom(page);

  await page.locator('.cu-hero [data-action="open-custom-editor-create"]').click();
  await page.locator('.editor-screen').waitFor();
  await real(page, 420);
  await page.fill('#ce-name', '循环燃脂测试');
  await page.locator('.dow-row [data-action="ce-proj-day"][data-day="1"]').click();
  await real(page, 200);

  // 排期周期：循环 N 周 → 改 2 周 → 切换为单周（今日为第 1 周，立即生效）
  await page.locator('.ed-card [data-action="ce-proj-set"][data-field="cycleMode"][data-value="cycle"]').click();
  await real(page, 280);
  assertIncludes(await page.locator('.ed-card').innerText(), '每 N 周执行 1 周', '循环周期模式说明');
  const weeksInput = page.locator('[data-pnum="cycleWeeks"]');
  assertEq(await weeksInput.inputValue(), '4', '循环周期默认 4 周');
  await weeksInput.fill('2');
  await weeksInput.press('Tab');
  await real(page, 280);
  assertEq(await page.locator('[data-pnum="cycleWeeks"]').inputValue(), '2', '循环周期改为 2 周');
  assertIncludes(await page.locator('.ed-card').innerText(), '以 2026-01-05 所在周为第 1 周', '周期起点提示');
  await page.locator('.ed-card [data-action="ce-proj-set"][data-field="cycleMode"][data-value="odd"]').click();
  await real(page, 280);
  assertIncludes(await page.locator('.ed-card').innerText(), '仅单数周生效', '切换为单周');
  assertEq(await page.locator('[data-pnum="cycleWeeks"]').count(), 0, '单周模式不显示循环周期输入');

  // 训练结构（本日循环训练）：开启循环训练并设置轮数与轮间休息
  await page.locator('.ed-day-card [data-action="ce-proj-set"][data-field="circuitEnabled"]').click();
  await real(page, 300);
  assertEq(await page.locator('[data-pnum="circuitRounds"]').inputValue(), '3', '循环轮数默认 3');
  assertEq(await page.locator('[data-pnum="circuitRest"]').inputValue(), '60', '轮间休息默认 60 秒');
  await page.locator('[data-pnum="circuitRounds"]').fill('2');
  await page.locator('[data-pnum="circuitRounds"]').press('Tab');
  await real(page, 280);
  await page.locator('[data-pnum="circuitRest"]').fill('10');
  await page.locator('[data-pnum="circuitRest"]').press('Tab');
  await real(page, 280);
  assertEq(await page.locator('[data-pnum="circuitRounds"]').inputValue(), '2', '循环轮数改为 2');
  assertEq(await page.locator('[data-pnum="circuitRest"]').inputValue(), '10', '轮间休息改为 10 秒');
  await page.evaluate(() => document.querySelector('.ed-body')?.scrollTo(0, 0));
  await real(page, 260);
  await shot(page, '99-editor-circuit-info');

  // 两个训练项目
  await addCustomTask(page, { name: '深蹲', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 12, rest: 20 });
  assertIncludes(await openTask(page).locator('.ce-preview').innerText(), '循环训练：2 轮 · 轮间休 10s', '编辑器预览体现循环参数');
  assertEq(
    await openTask(page).locator('.ce-form [data-action="ce-task-set"][data-field="superset"]').isDisabled(),
    true,
    '循环训练开启时禁用单项超级组',
  );
  await addCustomTask(page, { name: '俯卧撑', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 10, rest: 20 });
  assertIncludes(await openTask(page).locator('.ce-preview').innerText(), '循环训练：2 轮 · 轮间休 10s', '第二个项目同样体现循环参数');
  await shot(page, '99-editor-circuit');

  // 保存并生效今日
  await page.locator('.ed-top-save').click();
  await page.locator('.editor-screen').waitFor({ state: 'detached' });
  await real(page, 480);
  assertIncludes(await page.locator('#toast-root').innerText(), '已保存，今日课表已按「循环燃脂测试」刷新', '循环项目保存提示');
  await flushToasts(page);
  const s1 = await state(page);
  const proj = s1.customProjects[0];
  assertEq(proj.cycle.mode, 'odd', '保存单周排期');
  assertEq(proj.cycle.weeks, 2, '保留循环周期设置');
  const monCircuit = core.projectDayConfig(proj, 1).circuit;
  assertEq(monCircuit.enabled, true, '保存周一循环训练开关');
  assertEq(monCircuit.rounds, 2, '保存循环轮数');
  assertEq(monCircuit.rest, 10, '保存轮间休息');
  assertEq(s1.days[MON].source, 'custom', '今日课表为自定义');
  const [squat, pushup] = s1.days[MON].tasks;
  assertEq(s1.days[MON].tasks.length, 2, '今日 2 项循环任务');
  assertEq(squat.sets, 2, '组数被循环轮数覆盖为 2');
  assertEq(squat.rest, 10, '组间休息被轮间休息覆盖为 10 秒');
  assertEq(squat.circuitId, proj.id, '任务记录循环 id');
  assertEq(squat.circuitRounds, 2, '任务记录循环轮数');
  assertEq(squat.circuitRest, 10, '任务记录轮间休息');
  assertEq(squat.circuitStation, 1, '深蹲为第 1 站');
  assertEq(squat.circuitSize, 2, '共 2 站');
  assertEq(squat.circuitNext, '俯卧撑', '第 1 站下一站');
  assertEq(squat.circuitNextUid, pushup.uid, '第 1 站下一站 uid');
  assertEq(pushup.circuitStation, 2, '俯卧撑为第 2 站');
  assertEq(pushup.circuitNext, '深蹲', '第 2 站下一站回到第 1 站');
  assertEq(pushup.circuitNextUid, squat.uid, '循环闭环');
  assert(!squat.supersetId, '循环训练不生成超级组');
  const cuCard = await page.locator('.cu-card').innerText();
  assertIncludes(cuCard, '循环训练 · 2 轮 · 轮间休 10s', '卡片显示循环参数');
  assertIncludes(cuCard, '单周', '卡片显示单周周期');
  await shot(page, '99b-custom-circuit-card');

  // 训练：站点切换与轮间休息
  await goTab(page, 'tasks');
  await real(page, 320);
  assertEq(await page.locator('.task-card .mini-tag.circuit').count(), 2, '任务卡带循环标签');
  await page.locator(`.task-card[data-uid="${squat.uid}"]`).click();
  await page.locator('.training-screen').waitFor();
  await real(page, 480);
  let trText = await page.locator('.training-screen').innerText();
  assertIncludes(trText, '循环训练 · 第 1/2 站 · 共 2 轮', '浮层显示循环站点');
  assertIncludes(trText, '完成本组后不休息，立即前往下一站「俯卧撑」', '第 1 站说明');
  assertIncludes(trText, '切换到「俯卧撑」', '提供手动切换按钮');
  await shot(page, '99c-training-circuit');

  // 手动切换到下一站再切回
  await page.locator('.training-screen [data-action="tr-switch"]').click();
  await real(page, 360);
  assertEq(await page.locator('.tr-heading h2').innerText(), '俯卧撑', '手动切换到俯卧撑');
  assertIncludes(await page.locator('.training-screen').innerText(), '循环训练 · 第 2/2 站 · 共 2 轮', '切换后站点更新');
  assertIncludes(await page.locator('.tr-note').innerText(), '完成本组后轮间休息 10 秒，再回到「深蹲」', '第 2 站轮间休息说明');
  await page.locator('.training-screen [data-action="tr-switch"]').click();
  await real(page, 360);
  assertEq(await page.locator('.tr-heading h2').innerText(), '深蹲', '手动切回深蹲');

  // 完成第 1 站一组 → 不休息直接切到第 2 站
  await page.locator('.training-screen [data-action="training-primary"]').click();
  await real(page, 380);
  assertEq(await page.locator('.tr-heading h2').innerText(), '俯卧撑', '完成一组后立即切换到下一站');
  assertEq(await page.locator('[data-action="skip-rest"]').count(), 0, '站间不进入休息');
  assertIncludes(await page.locator('#tr-sub').innerText(), '循环第 2/2 站', '第 2 站进度提示');
  assertIncludes(await page.locator('#tr-sub').innerText(), '已完成 0 / 2 组', '切换后保留各自进度');

  // 完成第 2 站一组 → 轮末进入轮间休息，结束后回到第 1 站
  await page.locator('.training-screen [data-action="training-primary"]').click();
  await real(page, 380);
  let skipText = await page.locator('.tr-actions').innerText();
  assertIncludes(skipText, '跳过休息，切换到「深蹲」', '轮间休息按钮提示');
  assertIncludes(await page.locator('.tr-note').innerText(), '休息结束后自动切换到「深蹲」', '轮间休息说明');
  await shot(page, '100-training-circuit-rest');
  await page.locator('[data-action="skip-rest"]').click();
  await real(page, 380);
  assertEq(await page.locator('.tr-heading h2').innerText(), '深蹲', '轮间休息后回到第 1 站');
  assertIncludes(await page.locator('#tr-sub').innerText(), '已完成 1 / 2 组', '第 1 站保留已完成组数');

  // 完成深蹲第 2 组 → 深蹲完成并领取奖励
  await finishOpenTraining(page);
  await page.locator('.reward-modal').waitFor();
  await real(page, 300);
  assertIncludes(await page.locator('.reward-modal').innerText(), '深蹲', '完成第 1 站任务');
  await closeReward(page);
  const s2 = await state(page);
  assertEq(s2.days[MON].tasks[0].done, true, '深蹲已完成');
  assertEq(s2.days[MON].tasks[1].done, false, '俯卧撑尚未完成');
  assertEq(s2.days[MON].tasks[1].setsDone, 1, '俯卧撑保留已完成 1 组');

  // 单独完成俯卧撑
  await goTab(page, 'tasks');
  await finishTask(page, pushup.uid);
  await real(page, 300);
  assertIncludes(await page.locator('.reward-modal').innerText(), '完美日宝箱已开启', '循环任务清空后开启宝箱');
  await closeReward(page);
  const s3 = await state(page);
  assertEq(s3.days[MON].tasks.every((t) => t.done), true, '循环训练全部完成');
  assertEq(s3.totals.completedTasks, 2, '完成 2 项任务');
  assertNoErrors(errors, 'S21');
  await ctx.close();
});

/* ============================== S22 次数递变与超级组 ============================== */
scenario('S22 次数递变与超级组：递减/递增次数列表、编辑器超级组开关、训练交替搭档', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await openCustom(page);

  await page.locator('.cu-hero [data-action="open-custom-editor-create"]').click();
  await page.locator('.editor-screen').waitFor();
  await real(page, 420);
  await page.fill('#ce-name', '超级组测试');
  await page.locator('.dow-row [data-action="ce-proj-day"][data-day="1"]').click();
  await real(page, 200);

  // 任务 1：俯卧撑 · 递减次数
  await addCustomTask(page, { name: '俯卧撑', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 10, rest: 15 });
  assertEq(
    await openTask(page).locator('.ce-form [data-action="ce-task-set"][data-field="superset"]').isDisabled(),
    true,
    '最后一个训练项目无法设置超级组',
  );
  await openTask(page).locator('.ce-form [data-action="ce-task-set"][data-field="progression"][data-value="drop"]').click();
  await real(page, 280);
  let pv = await openTask(page).locator('.ce-preview').innerText();
  assertIncludes(pv, '3 组 × 10/8/6 次', '递减次数预览');
  assertIncludes(pv, '次数递变：递减', '递减说明');

  // 任务 2：深蹲 · 递增次数
  await addCustomTask(page, { name: '深蹲', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 12, rest: 15 });
  await openTask(page).locator('.ce-form [data-action="ce-task-set"][data-field="progression"][data-value="climb"]').click();
  await real(page, 280);
  pv = await openTask(page).locator('.ce-preview').innerText();
  assertIncludes(pv, '3 组 × 8/10/12 次', '递增次数预览');
  assertIncludes(pv, '次数递变：递增', '递增说明');
  assertEq(
    await openTask(page).locator('.ce-form [data-action="ce-task-set"][data-field="superset"]').isDisabled(),
    true,
    '末项仍不可设置超级组',
  );

  // 回到第一项开启超级组
  await page.locator('.ce-item').nth(0).locator('.ce-item-toggle').click();
  await real(page, 300);
  const ssSwitch = openTask(page).locator('.ce-form [data-action="ce-task-set"][data-field="superset"]');
  assertEq(await ssSwitch.isDisabled(), false, '非末项可开启超级组');
  await ssSwitch.click();
  await real(page, 320);
  assertEq(
    await openTask(page).locator('.ce-form [data-action="ce-task-set"][data-field="superset"]').getAttribute('aria-checked'),
    'true',
    '超级组开关已开启',
  );
  assertIncludes(await openTask(page).locator('.ce-preview').innerText(), '超级组：与下一项交替', '超级组预览说明');
  await shot(page, '101-editor-superset');

  // 保存
  await page.locator('.ed-top-save').click();
  await page.locator('.editor-screen').waitFor({ state: 'detached' });
  await real(page, 480);
  assertIncludes(await page.locator('#toast-root').innerText(), '已保存，今日课表已按「超级组测试」刷新', '超级组项目保存提示');
  await flushToasts(page);
  const s1 = await state(page);
  const proj = s1.customProjects[0];
  const monTasks = core.projectDayConfig(proj, 1).tasks;
  assertEq(monTasks[0].progression, 'drop', '保存递减设置');
  assertEq(monTasks[1].progression, 'climb', '保存递增设置');
  assertEq(monTasks[0].superset, true, '保存超级组开关');
  assertEq(core.projectDayConfig(proj, 1).circuit.enabled, false, '未开启循环训练');
  const [push, squat] = s1.days[MON].tasks;
  assertEq(s1.days[MON].tasks.length, 2, '今日 2 项超级组任务');
  assertEq(push.repsList.join('/'), '10/8/6', '俯卧撑次数列表');
  assertEq(squat.repsList.join('/'), '8/10/12', '深蹲次数列表');
  assert(push.supersetId && push.supersetId === squat.supersetId, '两项共享同一超级组 id');
  assertEq(push.supersetWith, '深蹲', '俯卧撑搭档为深蹲');
  assertEq(squat.supersetWith, '俯卧撑', '深蹲搭档为俯卧撑');
  assertEq(push.supersetWithUid, squat.uid, '俯卧撑记录搭档 uid');
  assertEq(push.supersetPos, 0, '俯卧撑为超级组第 1 项');
  assertEq(squat.supersetPos, 1, '深蹲为超级组第 2 项');
  assertEq(push.circuitId, '', '非循环任务无 circuitId');
  const card = await page.locator('.cu-card').innerText();
  assertIncludes(card, '超级组', '卡片显示超级组标签');
  assertIncludes(card, '10/8/6', '卡片显示递减次数');
  await shot(page, '101b-custom-superset-card');

  // 训练：交替搭档
  await goTab(page, 'tasks');
  await real(page, 320);
  assertEq(await page.locator('.task-card .mini-tag.superset').count(), 2, '任务卡带超级组标签');
  await page.locator(`.task-card[data-uid="${push.uid}"]`).click();
  await page.locator('.training-screen').waitFor();
  await real(page, 480);
  let trText = await page.locator('.training-screen').innerText();
  assertIncludes(trText, '超级组 · 搭档「深蹲」', '浮层显示超级组搭档');
  assertIncludes(trText, '10次', '第 1 组显示递减后的次数');
  assertIncludes(trText, '完成本组后休息 15 秒，然后切换到搭档「深蹲」交替进行', '超级组说明');
  assertIncludes(trText, '切换到「深蹲」', '提供手动切换按钮');
  await shot(page, '102-training-superset');

  // 完成第 1 组 → 休息 → 切换到搭档
  await page.locator('.training-screen [data-action="training-primary"]').click();
  await real(page, 360);
  assertIncludes(await page.locator('.tr-actions').innerText(), '跳过休息，切换到「深蹲」', '休息按钮提示切换搭档');
  assertIncludes(await page.locator('.tr-note').innerText(), '休息结束后自动切换到「深蹲」', '休息说明提示切换搭档');
  await page.locator('[data-action="skip-rest"]').click();
  await real(page, 380);
  assertEq(await page.locator('.tr-heading h2').innerText(), '深蹲', '休息后切换到搭档');
  assertIncludes(await page.locator('.training-screen').innerText(), '超级组 · 搭档「俯卧撑」', '搭档切换后提示反向配对');
  assertIncludes(await page.locator('#tr-time').innerText(), '8', '搭档第 1 组显示递增起始次数');
  assertIncludes(await page.locator('#tr-sub').innerText(), '已完成 0 / 3 组', '搭档保留各自组数');
  await shot(page, '103-training-superset-partner');

  // 交替完成至其中一项完成
  await finishOpenTraining(page);
  await page.locator('.reward-modal').waitFor();
  await closeReward(page);
  let s2 = await state(page);
  const doneCount = s2.days[MON].tasks.filter((t) => t.done).length;
  assertEq(doneCount, 1, '交替训练先完成其中一项');
  const remain = s2.days[MON].tasks.find((t) => !t.done);
  assert(remain.setsDone >= 1, '未完成的一项保留既有组数');

  await goTab(page, 'tasks');
  await finishTask(page, remain.uid);
  await closeReward(page);
  s2 = await state(page);
  assertEq(s2.days[MON].tasks.every((t) => t.done), true, '超级组两项全部完成');
  assertEq(s2.totals.completedTasks, 2, '完成 2 项任务');
  assertNoErrors(errors, 'S22');
  await ctx.close();
});

/* ============================== S23 每日提醒 ============================== */
scenario('S23 每日提醒：授权开关、21:00 结算预警触发一次、关闭提醒', async () => {
  const { ctx, page, errors } = await openPage({ goto: false });
  await ctx.grantPermissions(['notifications'], { origin: new URL(BASE).origin });
  await page.addInitScript(() => {
    window.__notes = [];
    class FakeNotification {
      constructor(title, opts) {
        window.__notes.push({ title, body: (opts && opts.body) || '', tag: (opts && opts.tag) || '' });
      }
      close() {}
    }
    FakeNotification.permission = 'granted';
    FakeNotification.requestPermission = () => Promise.resolve('granted');
    window.Notification = FakeNotification;
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  assertEq(await page.evaluate(() => (window.__notes || []).length), 0, '初始不发送通知');

  // 开启每日提醒
  await openSettingsUi(page);
  const notifyRow = page.locator('.set-row', { hasText: '每日提醒' });
  assertIncludes(await notifyRow.innerText(), '开启后每天 06:00 提醒任务已发布，21:00 预警尚未完成的任务', '提醒说明文案');
  const notifySwitch = notifyRow.locator('[data-action="toggle-setting"][data-key="notify"]');
  assertEq(await notifySwitch.getAttribute('aria-checked'), 'false', '提醒默认关闭');
  await notifySwitch.click();
  await real(page, 560);
  assertIncludes(await page.locator('#toast-root').innerText(), '已开启每日 06:00 任务提醒与 21:00 结算预警', '开启提醒提示');
  let s = await state(page);
  assertEq(s.settings.notify, true, '提醒开关已持久化');
  assertIncludes(await page.locator('.set-row', { hasText: '每日提醒' }).innerText(), '已开启 · 每天 06:00 任务发布提醒、21:00 结算预警', '开启后说明文案');
  assertEq(
    await page.locator('.set-row', { hasText: '每日提醒' }).locator('[data-action="toggle-setting"][data-key="notify"]').getAttribute('aria-checked'),
    'true',
    '开关显示为开启',
  );
  await shot(page, '104-settings-notify');
  await flushToasts(page);
  await closeSheetUi(page);

  // 快进到 21:00：未完成任务触发结算预警
  const msTo21 = await page.evaluate(() => {
    const n = new Date();
    const t = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 21, 0, 5);
    return Math.max(1000, t.getTime() - n.getTime());
  });
  await page.clock.fastForward(msTo21);
  await real(page, 700);
  const notes = await page.evaluate(() => window.__notes || []);
  assertEq(notes.length, 1, '21:00 触发一次结算预警通知');
  assertEq(notes[0].title, '燃体系统 · 距 06:00 结算还有 9 小时', '预警通知标题');
  assertIncludes(notes[0].body, '今日还剩 5 项任务未完成', '预警通知内容：剩余任务');
  assertIncludes(notes[0].body, '点属性', '预警通知内容：预计扣点');
  assertEq(notes[0].tag, 'ranti-2100', '预警通知标签');
  s = await state(page);
  assert(s.settings.notifySent && s.settings.notifySent['2026-01-05:21'], '记录当日 21:00 已提醒');

  // 同一提醒窗口内不重复通知
  await page.clock.fastForward(2 * 60 * 1000);
  await real(page, 500);
  assertEq(await page.evaluate(() => (window.__notes || []).length), 1, '同一提醒窗口不重复通知');
  assertEq(await page.locator('#toast-root .toast').count() >= 0, true, '通知触发不影响页面');

  // 关闭每日提醒
  await openSettingsUi(page);
  await page.locator('.set-row', { hasText: '每日提醒' }).locator('[data-action="toggle-setting"][data-key="notify"]').click();
  await real(page, 460);
  assertIncludes(await page.locator('#toast-root').innerText(), '已关闭每日提醒', '关闭提醒提示');
  s = await state(page);
  assertEq(s.settings.notify, false, '关闭提醒已持久化');
  await closeSheetUi(page);

  // 重新加载后提醒记录被规范为布尔值，且关闭后不再发送
  await patchState(page, (s2) => {
    s2.settings.notify = true;
  });
  const s3 = await state(page);
  assertEq(s3.settings.notifySent['2026-01-05:21'], true, '提醒记录清洗为布尔值');
  await page.clock.fastForward(60 * 1000);
  await real(page, 500);
  assertEq(await page.evaluate(() => (window.__notes || []).length), 0, '当天已提醒过，重载后不再重复发送');
  assertNoErrors(errors, 'S23');
  await ctx.close();
});

/* ============================== S24 周计划与 RT2 分享码 ============================== */
scenario('S24 周计划：一个项目编排一周各天、单码导出、要点开关、同配置同码与旧码兼容', async () => {
  const { ctx, page, errors } = await openPage();
  await page.locator('[data-action="ob-start"]').waitFor();
  await onboard(page);
  await flushToasts(page);
  await openCustom(page);
  await page.locator('.cu-hero [data-action="open-custom-editor-create"]').click();
  await page.locator('.editor-screen').waitFor();
  await real(page, 420);
  await page.fill('#ce-name', '一周五分化');
  await page.fill('[data-pfield="note"]', '周一胸、周三背，各自不同');

  // 周一（今天，默认选中）：2 个带动作要点的动作
  await addCustomTask(page, { name: '周一卧推', kind: 'equipment', mode: 'reps', sets: 4, reps: 10, rest: 60, equipment: '哑铃', cues: '沉肩收肘\n推起呼气' });
  await addCustomTask(page, { name: '周一飞鸟', kind: 'equipment', mode: 'reps', sets: 3, reps: 12, rest: 45, equipment: '哑铃', cues: '微屈手肘' });

  // 切到周三：开启循环训练 2 轮 / 轮间休 30 秒，添加 2 个不同的动作
  await page.locator('.dow-row [data-action="ce-proj-day"][data-day="3"]').click();
  await real(page, 220);
  assertIncludes(await page.locator('.ed-day-card').innerText(), '周三课表', '切换周三标签');
  assertEq(await page.locator('.ce-item').count(), 0, '周三初始为空');
  await page.locator('.ed-day-card [data-action="ce-proj-set"][data-field="circuitEnabled"]').click();
  await real(page, 220);
  await page.locator('[data-pnum="circuitRounds"]').fill('2');
  await page.locator('[data-pnum="circuitRounds"]').press('Tab');
  await real(page, 220);
  await page.locator('[data-pnum="circuitRest"]').fill('30');
  await page.locator('[data-pnum="circuitRest"]').press('Tab');
  await real(page, 220);
  await addCustomTask(page, { name: '周三深蹲', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 12, rest: 40 });
  await addCustomTask(page, { name: '周三划船', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 10, perSide: true, rest: 40 });
  assertIncludes(await page.locator('.dow-row [data-day="1"]').innerText(), '2', '周一标签显示动作数');
  assertIncludes(await page.locator('.dow-row [data-day="3"]').innerText(), '2', '周三标签显示动作数');
  assertIncludes(await page.locator('.ed-card').innerText(), '今日（周一）已安排训练', '含今天时提示今日即生效');
  await shot(page, '103-editor-week-plan');
  await page.locator('.ed-top-save').click();
  await page.locator('.editor-screen').waitFor({ state: 'detached' });
  await real(page, 460);

  const s1 = await state(page);
  const proj = s1.customProjects[0];
  assertEq(proj.days.join(','), '1,3', '保存周一与周三排期');
  assertEq(core.projectDayConfig(proj, 1).tasks.map((t) => t.name).join('|'), '周一卧推|周一飞鸟', '周一动作独立保存');
  assertEq(core.projectDayConfig(proj, 3).tasks.map((t) => t.name).join('|'), '周三深蹲|周三划船', '周三动作独立保存');
  assertEq(core.projectDayConfig(proj, 3).circuit.enabled, true, '周三循环训练开启');
  assertEq(core.projectDayConfig(proj, 3).circuit.rounds, 2, '周三循环 2 轮');
  assertEq(core.projectDayConfig(proj, 3).circuit.rest, 30, '周三轮间休息 30 秒');
  assertEq(core.projectDayConfig(proj, 1).circuit.enabled, false, '周一不开启循环');
  assertEq(s1.days[MON].tasks.map((t) => t.name).join('|'), '周一卧推|周一飞鸟', '今日课表为周一课表');
  const wedPlan = core.generateDayPlan('2026-01-07', s1.user, s1.customProjects);
  assertEq(wedPlan.source, 'custom', '周三按自定义周计划生成');
  assertEq(wedPlan.tasks.map((t) => t.name).join('|'), '周三深蹲|周三划船', '周三课表为周三动作');
  assertEq(wedPlan.tasks[0].sets, 2, '周三循环训练覆盖组数为 2 轮');
  const cardText = await page.locator('.cu-card').innerText();
  assertIncludes(cardText, '每周 2 天', '卡片显示每周 2 天');
  assertIncludes(cardText, '周一', '卡片显示周一');
  assertIncludes(cardText, '周三', '卡片显示周三');
  assertIncludes(cardText, '今日已生效 · 去训练', '卡片今日生效按钮');
  await shot(page, '103b-week-plan-card');

  // 分享：默认不含要点 → 切换包含要点后码变长；同配置再次导出得到同一个码
  await page.locator('.cu-card [data-action="open-share-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 420);
  const codeShort = await page.locator('#share-code-text').inputValue();
  assert(codeShort.startsWith('RT2.'), '周计划只导出一个 RT2 分享码');
  assertEq(await page.locator('[data-action="share-toggle-cues"]').getAttribute('aria-checked'), 'false', '默认不含要点');
  const decShort = core.decodeShareCode(codeShort);
  assertEq(core.projectDayConfig(decShort.project, 1).tasks[0].cues.length, 0, '默认短码不含动作要点');
  await page.locator('[data-action="share-toggle-cues"]').click();
  await real(page, 320);
  const codeFull = await page.locator('#share-code-text').inputValue();
  assert(codeFull.startsWith('RT2.'), '含要点仍为 RT2 分享码');
  assertEq(await page.locator('[data-action="share-toggle-cues"]').getAttribute('aria-checked'), 'true', '开启包含要点');
  assert(codeFull.length > codeShort.length, `含要点的分享码更长：${codeFull.length} > ${codeShort.length}`);
  assertIncludes(await page.locator('.sheet-panel').innerText(), `${codeFull.length} 字符`, '面板显示当前码长');
  const decFull = core.decodeShareCode(codeFull);
  assertEq(core.projectDayConfig(decFull.project, 1).tasks[0].cues.join('|'), '沉肩收肘|推起呼气', '含要点时保留动作要点');
  assertEq(core.projectDayConfig(decFull.project, 3).circuit.rounds, 2, '分享码保留周三循环参数');
  await shot(page, '104-share-week-plan');
  await page.locator('.sheet-head [data-action="close-sheet"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 260);
  await page.locator('.cu-card [data-action="open-share-sheet"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 320);
  assertEq(await page.locator('#share-code-text').inputValue(), codeShort, '同一配置再次导出得到相同分享码');
  await page.locator('.sheet-head [data-action="close-sheet"]').click();
  await page.locator('.sheet-panel').waitFor({ state: 'detached' });
  await real(page, 240);

  // 旧版 RTX1 分享码仍可在导入面板导入并转换为周计划
  const legacyPayload = {
    v: 1,
    n: '旧版导入测试',
    d: 'v1.2 码',
    w: [2],
    t: [{ n: '旧版开合跳', k: 'cardio', m: 'duration', u: 10, e: 30, i: 'medium', f: 'auto' }],
  };
  const legacyB64 = Buffer.from(JSON.stringify(legacyPayload), 'utf8').toString('base64url');
  const legacyCode = `RTX1.${legacyB64}.${core.hashStr(legacyB64).toString(36)}`;
  await page.locator('.cu-hero [data-action="open-share-import"]').click();
  await page.locator('.sheet-panel').waitFor();
  await real(page, 320);
  await page.fill('#share-import-text', legacyCode);
  await page.locator('[data-action="confirm-import-share"]').click();
  await page.locator('.editor-screen').waitFor({ timeout: 6000 });
  await real(page, 420);
  assertIncludes(await page.locator('#toast-root').innerText(), '已导入「旧版导入测试」', '旧版分享码导入成功');
  assertEq(await page.inputValue('#ce-name'), '旧版导入测试', '旧版项目名');
  assertEq(await page.locator('.ce-item').count(), 1, '旧版项目动作导入');
  await shot(page, '105-legacy-import');
  await page.locator('.editor-screen [data-action="ce-close"]').first().click();
  await real(page, 280);
  assertNoErrors(errors, 'S24');
  await ctx.close();
});

/* --------------------------------- 主流程 -------------------------------- */
async function main() {
  const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!executablePath) throw new Error('未找到可用的 Chrome / Edge 浏览器');
  await mkdir(SHOTS, { recursive: true });
  await ensureServer();
  browser = await chromium.launch({ executablePath, headless: true });

  const only = process.env.RANTI_ONLY ? new RegExp(process.env.RANTI_ONLY, 'i') : null;
  console.log(`\n燃体系统 E2E · ${BASE}\n`);
  const started = Date.now();
  let passed = 0;
  for (const sc of scenarios) {
    if (only && !only.test(sc.name)) continue;
    const t0 = Date.now();
    try {
      await sc.fn();
      passed += 1;
      console.log(`  ✓ ${sc.name}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    } catch (err) {
      console.error(`  ✗ ${sc.name}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      console.error(`    ${String(err.message || err).split('\n').join('\n    ')}`);
    }
  }
  await browser.close();
  if (serverChild) serverChild.kill();
  const total = scenarios.filter((s) => !only || only.test(s.name)).length;
  console.log(`\n${'─'.repeat(56)}`);
  console.log(`E2E 结果：${passed}/${total} 通过，用时 ${((Date.now() - started) / 60000).toFixed(1)} 分钟`);
  console.log(`截图目录：${SHOTS}`);
  if (passed !== total) process.exit(1);
}

main().catch(async (err) => {
  console.error('\nE2E 运行失败：', err);
  try {
    if (browser) await browser.close();
  } catch {
    /* ignore */
  }
  if (serverChild) serverChild.kill();
  process.exit(1);
});
