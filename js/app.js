/**
 * 燃体系统 · 界面与交互
 */
import {
  ACHIEVEMENTS,
  APP_VERSION,
  ATTRS,
  ATTR_ORDER,
  BONUS_TASK_LIMIT,
  CATEGORIES,
  CIRCUIT_LIMITS,
  CLEAR_BONUS,
  CONTRACTS,
  CONTRACT_ORDER,
  CUSTOM_INTENSITIES,
  CUSTOM_INTENSITY_ORDER,
  CUSTOM_KINDS,
  CUSTOM_KIND_ORDER,
  CUSTOM_LIMITS,
  CUSTOM_MODES,
  CUSTOM_MODE_ORDER,
  CUSTOM_PROGRESSION,
  CUSTOM_PROGRESSION_ORDER,
  CYCLE_MODES,
  CYCLE_ORDER,
  CYCLE_WEEKS_MAX,
  CYCLE_WEEKS_MIN,
  DAY_OPTIONS,
  DURATION_OPTIONS,
  EQUIPMENT_SUGGESTIONS,
  EX_BY_ID,
  EXERCISES,
  FITNESS_LEVELS,
  FITNESS_ORDER,
  GOALS,
  GOAL_ORDER,
  INVENTORY_IDS,
  LATE_PENALTY_RATE,
  MAKEUP_COST,
  PERSONAS,
  PERSONA_ORDER,
  REFRESH_HOUR,
  SHOP_BY_ID,
  SHOP_ITEMS,
  TEMPLATES,
  TITLES_CATALOG,
  titleForLevel,
} from './data.js';
import {
  WEEK_LONG,
  WEEK_SHORT,
  WEEK_ORDER,
  abandonContract,
  acceptTrial,
  activeContract,
  addBonusTask,
  addDays,
  allocatePoint,
  analyticsCsv,
  announceCode,
  applyCustomProjectToday,
  attrLevel,
  attrProgress,
  attrRemaining,
  bonusTasks,
  buyShopItem,
  changePlan,
  claimDailyEvent,
  claimSideQuest,
  clamp,
  codexList,
  completeTask,
  createInitialState,
  customTaskPreview,
  dailyTasks,
  dateStr,
  dayAttrGain,
  dayEstimate,
  dayNumber,
  dayProgress,
  defaultCustomMode,
  defaultCustomTask,
  effectiveCustomTaskDef,
  encodeShareCode,
  ensureDailyEvent,
  ensureDay,
  equippedTitleInfo,
  equipTitle,
  findScheduledProject,
  fmtCountdown,
  fmtMD,
  generateDayPlan,
  getAnalytics,
  getBonusOptions,
  getDisplayStreak,
  getHeatmapDates,
  getWeekDates,
  hasTitle,
  importCustomFromCode,
  importTemplate,
  levelFromExp,
  markAnnouncementsRead,
  mmss,
  msUntilRefresh,
  parseDateStr,
  penaltyPreview,
  pickQuote,
  planSignature,
  projectActiveOnDate,
  projectDayConfig,
  projectManualConfig,
  projectTotalTasks,
  projectWeekdays,
  pushAnnouncement,
  questList,
  relTime,
  removeCustomProject,
  renameHost,
  sanitizeCustomProject,
  sanitizeName,
  saveCustomProject,
  settlePendingDays,
  sideQuestStats,
  signContract,
  systemDate,
  titleInfo,
  titleRequirementMet,
  totalAttrs,
  unreadAnnouncements,
  usePointsForMakeup,
  voice,
  weekdayName,
  weekdayOf,
} from './core.js';
import { icon, logoSvg } from './icons.js';
import { buildBackup, clearState, loadState, parseBackup, saveState } from './store.js';
import qrcode from './vendor/qrcode.js';

/* --------------------------------- 全局状态 -------------------------------- */

let state = null;
let today = systemDate();
let shellEl = null;
let wakeLock = null;
let onboardingTimer = null;
let rolloverCheckedAt = 0;
let notifyCheckedAt = 0;
let storageWarned = false;

const ui = {
  tab: 'home',
  customOpen: false,
  onboarding: null,
  training: null,
  sheet: null,
  modal: null,
  editor: null,
  pendingImport: null,
  flashAttr: null,
  toastQueue: [],
  toastBusy: false,
};

const TABS = [
  { id: 'home', label: '面板', icon: 'dashboard' },
  { id: 'tasks', label: '任务', icon: 'tasks' },
  { id: 'attrs', label: '属性', icon: 'radar' },
  { id: 'plan', label: '计划', icon: 'calendar' },
];

const REFRESH_TEXT = `${String(REFRESH_HOUR).padStart(2, '0')}:00`;
const nativePlatform = () => {
  try {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
};

/** 读取 Capacitor 原生插件（在浏览器 / PWA 中返回 null，所有调用点都做了降级） */
const nativePlugin = (name) => {
  try {
    return window.Capacitor?.Plugins?.[name] || null;
  } catch {
    return null;
  }
};

const RING_C = 2 * Math.PI * 104;

/* --------------------------------- 小工具 --------------------------------- */

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return ch;
    }
  });
}

function persist() {
  const ok = saveState(state);
  if (!ok && !storageWarned) {
    storageWarned = true;
    showToast('本地存储写入失败，请检查浏览器是否处于无痕模式', { icon: 'info', tone: 'danger' });
  }
  return ok;
}

/* --------------------------------- 音效 / 震动 ------------------------------ */

const AudioFX = (() => {
  let ctx = null;

  function getCtx() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch {
      return null;
    }
  }

  function tone(freq, start, dur, type = 'sine', vol = 0.04) {
    const c = getCtx();
    if (!c) return;
    try {
      const osc = c.createOscillator();
      const gain = c.createGain();
      const t0 = c.currentTime + start;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {
      /* ignore */
    }
  }

  const sounds = {
    tap() {
      tone(620, 0, 0.06, 'sine', 0.026);
    },
    set() {
      tone(520, 0, 0.09, 'sine', 0.04);
      tone(780, 0.08, 0.12, 'sine', 0.04);
    },
    restStart() {
      tone(440, 0, 0.12, 'triangle', 0.034);
    },
    restEnd() {
      tone(660, 0, 0.1, 'sine', 0.05);
      tone(880, 0.11, 0.16, 'sine', 0.05);
    },
    start() {
      tone(440, 0, 0.08, 'sine', 0.036);
      tone(660, 0.08, 0.13, 'sine', 0.036);
    },
    complete() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.24, 'sine', 0.05));
    },
    levelUp() {
      [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
        tone(f, i * 0.1, 0.32, 'triangle', 0.05),
      );
    },
  };

  function play(name) {
    if (!state?.settings?.sound) return;
    try {
      sounds[name]?.();
    } catch {
      /* ignore */
    }
  }

  function haptic(pattern) {
    if (!state?.settings?.haptics) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      /* ignore */
    }
  }

  return { play, haptic };
})();

/* --------------------------------- 系统提示 -------------------------------- */

function showToast(text, opts = {}) {
  ui.toastQueue.push({
    text,
    tone: opts.tone || 'cyan',
    icon: opts.icon || 'sparkles',
    duration: opts.duration || 2600,
  });
  if (!ui.toastBusy) nextToast();
}

function nextToast() {
  if (!ui.toastQueue.length) {
    ui.toastBusy = false;
    return;
  }
  ui.toastBusy = true;
  const item = ui.toastQueue.shift();
  const root = document.getElementById('toast-root');
  if (!root) {
    ui.toastBusy = false;
    return;
  }
  const el = document.createElement('div');
  el.className = `toast toast-${item.tone}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `<span class="toast-badge">${icon(item.icon, 14)}</span><span class="toast-text">${item.text}</span>`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => {
      el.remove();
      nextToast();
    }, 300);
  }, item.duration);
}

/* --------------------------------- 彩带粒子 -------------------------------- */

function fireConfetti(kind = 'small') {
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = document.getElementById('fx-canvas');
    const shell = document.getElementById('app-shell');
    if (!canvas || !shell) return;
    const rect = shell.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ['#5ee7ff', '#ffd166', '#ff8ad8', '#8b7bff', '#6df0a4', '#ffffff'];
    const big = kind === 'big';
    const count = big ? 110 : 46;
    const originX = rect.width / 2;
    const originY = rect.height * (big ? 0.36 : 0.3);
    const parts = [];
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * (big ? 2.5 : 1.9);
      const speed = (big ? 5 : 3.4) + Math.random() * (big ? 8.5 : 5);
      parts.push({
        x: originX + (Math.random() - 0.5) * 70,
        y: originY + (Math.random() - 0.5) * 24,
        vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 2.6,
        vy: Math.sin(angle) * speed,
        w: 4 + Math.random() * 5,
        h: 6 + Math.random() * 7,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        color: colors[Math.floor(Math.random() * colors.length)],
        round: Math.random() > 0.72,
        sway: Math.random() * Math.PI * 2,
      });
    }
    const duration = big ? 2200 : 1500;
    let raf = 0;
    let start = null;

    function frame(now) {
      if (start == null) start = now;
      const elapsed = now - start;
      const fade = elapsed > duration - 450 ? Math.max(0, (duration - elapsed) / 450) : 1;
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.globalAlpha = fade;
      for (const p of parts) {
        p.vy += 0.2;
        p.vx *= 0.991;
        p.vy *= 0.995;
        p.x += p.vx + Math.sin(p.sway + elapsed * 0.004) * 0.55;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.55, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      if (elapsed < duration) {
        raf = requestAnimationFrame(frame);
      } else {
        cancelAnimationFrame(raf);
        ctx.clearRect(0, 0, rect.width, rect.height);
        ctx.globalAlpha = 1;
      }
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  } catch {
    /* ignore */
  }
}

/* --------------------------------- 首次绑定 -------------------------------- */

function defaultDraft() {
  return {
    name: '',
    goal: 'fat_loss',
    level: 'beginner',
    daysPerWeek: 4,
    dailyMinutes: 25,
  };
}

function renderOnboarding() {
  const root = document.getElementById('app-root');
  const ob = ui.onboarding;
  if (!root || !ob) return;
  root.innerHTML = onboardingHtml(ob);
  const scroll = root.querySelector('.ob-scroll');
  if (scroll) scroll.scrollTop = 0;
}

function onboardingHtml(ob) {
  if (ob.phase === 'boot') return onboardingBootHtml();
  if (ob.phase === 'generating') return onboardingGeneratingHtml(ob);
  if (ob.phase === 'result') return onboardingResultHtml(ob);
  return onboardingFormHtml(ob.draft);
}

function onboardingBootHtml() {
  return `<div class="onboard onboard-boot">
    <div class="ob-bg"></div>
    <div class="boot-top">${logoSvg(34)}<span>RANTI SYSTEM · BOOT SEQUENCE</span><em>v${APP_VERSION}</em></div>
    <div class="boot-core">
      <div class="boot-orb">
        <span class="boot-ring r1"></span><span class="boot-ring r2"></span><span class="boot-ring r3"></span>
        <span class="boot-logo">${logoSvg(88)}</span>
      </div>
      <div class="boot-lines">
        <p style="--d:.15s"><span>›</span> 检测宿主生命体征…… <b>稳定</b></p>
        <p style="--d:.7s"><span>›</span> 扫描肌群与体态数据…… <b>完成</b></p>
        <p style="--d:1.25s"><span>›</span> 匹配形体进化方案…… <b>就绪</b></p>
      </div>
      <div class="boot-success">
        <div class="boot-badge">${icon('check', 13)} 绑定就绪</div>
        <h1>系统绑定成功</h1>
        <p>检测到宿主拥有尚未开发的潜能。<br>从今天起，每一次训练都会变成看得见的成长。</p>
        <button type="button" class="btn-primary btn-lg" data-action="ob-start"><span>建立宿主档案</span>${icon('arrowRight', 18)}</button>
      </div>
    </div>
    <div class="boot-foot">${icon('shield', 12)} 数据仅保存在本机 · 无需注册账号</div>
  </div>`;
}

function onboardingFormHtml(draft) {
  const goals = GOAL_ORDER.map((id) => {
    const g = GOALS[id];
    const sel = draft.goal === id;
    return `<button type="button" class="goal-opt ${sel ? 'sel' : ''}" data-action="ob-set" data-key="goal" data-value="${id}" aria-pressed="${sel}">
      <span class="goal-ico tone-${g.tone}">${icon(g.icon, 20)}</span>
      <span class="goal-txt"><b>${g.name}</b><small>${g.desc}</small></span>
      <span class="opt-check">${icon('check', 11)}</span>
    </button>`;
  }).join('');

  const levels = FITNESS_ORDER.map((id) => {
    const l = FITNESS_LEVELS[id];
    const sel = draft.level === id;
    return `<button type="button" class="seg-btn ${sel ? 'sel' : ''}" data-action="ob-set" data-key="level" data-value="${id}" aria-pressed="${sel}">${l.name}</button>`;
  }).join('');

  const daySeg = DAY_OPTIONS.map((n) => {
    const sel = Number(draft.daysPerWeek) === n;
    return `<button type="button" class="seg-btn ${sel ? 'sel' : ''}" data-action="ob-set" data-key="daysPerWeek" data-value="${n}" aria-pressed="${sel}">${n} 天</button>`;
  }).join('');

  const durSeg = DURATION_OPTIONS.map((n) => {
    const sel = Number(draft.dailyMinutes) === n;
    return `<button type="button" class="seg-btn ${sel ? 'sel' : ''}" data-action="ob-set" data-key="dailyMinutes" data-value="${n}" aria-pressed="${sel}">${n} 分钟</button>`;
  }).join('');

  return `<div class="onboard onboard-form">
    <div class="ob-bg"></div>
    <div class="ob-head">
      <div class="ob-brand">${logoSvg(30)}<div><b>燃体系统</b><small>RANTI SYSTEM</small></div></div>
      <span class="ob-step">STEP 01 / 02</span>
    </div>
    <div class="ob-scroll">
      <div class="ob-title">
        <span class="eyebrow">HOST REGISTRATION</span>
        <h1>建立宿主档案</h1>
        <p>回答几个问题，系统将为你定制专属进化计划与每日任务。</p>
      </div>
      <div class="ob-field">
        <label for="ob-name">如何称呼宿主</label>
        <input id="ob-name" class="text-input" type="text" maxlength="8" placeholder="宿主（可留空）" value="${esc(draft.name)}" autocomplete="off" enterkeyhint="done">
      </div>
      <div class="ob-group">
        <div class="ob-label"><span>核心目标</span><small>决定每日任务的构成</small></div>
        <div class="goal-grid">${goals}</div>
      </div>
      <div class="ob-group">
        <div class="ob-label"><span>当前体能</span><small>影响动作难度与奖励系数</small></div>
        <div class="seg seg-3">${levels}</div>
        <p class="ob-hint">${icon('info', 13)} ${FITNESS_LEVELS[draft.level].desc} · 奖励系数 ×${FITNESS_LEVELS[draft.level].rewardMul}</p>
      </div>
      <div class="ob-group">
        <div class="ob-label"><span>每周训练</span><small>系统自动安排训练日与恢复日</small></div>
        <div class="seg seg-4">${daySeg}</div>
      </div>
      <div class="ob-group">
        <div class="ob-label"><span>单次时长</span><small>每天愿意投入的时间</small></div>
        <div class="seg seg-3">${durSeg}</div>
      </div>
      <p class="ob-privacy">${icon('shield', 13)} 无需注册，所有数据只保存在你的手机浏览器中。</p>
    </div>
    <div class="ob-footbar">
      <button type="button" class="btn-primary btn-lg btn-block" data-action="ob-generate"><span>生成专属进化计划</span>${icon('sparkles', 18)}</button>
    </div>
  </div>`;
}

function onboardingGeneratingHtml(ob) {
  return `<div class="onboard onboard-gen">
    <div class="ob-bg"></div>
    <div class="gen-wrap">
      <div class="gen-orb"><span class="gen-ring"></span><span class="gen-logo">${logoSvg(72)}</span></div>
      <span class="eyebrow">CALIBRATING</span>
      <h2>正在推演进化路径</h2>
      <p>分析目标 · 匹配动作 · 校准奖励系数</p>
      <div class="gen-bar"><i></i></div>
      <small>正在为「${esc(ob.draft.name || '宿主')}」生成专属计划…</small>
    </div>
  </div>`;
}

function onboardingResultHtml(ob) {
  const pending = ob.pending;
  const day = pending.days[ob.previewDate || today];
  const g = GOALS[pending.user.goal];
  const fit = FITNESS_LEVELS[pending.user.level];
  const tasks = day ? dailyTasks(day) : [];

  const attrBars = ATTR_ORDER.map((key) => {
    const a = ATTRS[key];
    const value = pending.attrs[key];
    return `<div class="ra-item" style="--tone:${a.color}">
      <div class="ra-top"><span>${a.name}</span><b class="num">${value}</b></div>
      <div class="ra-bar"><i style="width:${(attrProgress(value) * 100).toFixed(0)}%"></i></div>
    </div>`;
  }).join('');

  const preview = tasks
    .map((t) => {
      const cat = CATEGORIES[t.category] || CATEGORIES.strength;
      return `<div class="rp-row">
        <span class="rp-ico tone-${cat.tone}">${icon(cat.icon, 16)}</span>
        <span class="rp-mid"><b>${t.name}</b><small>${t.targetText}</small></span>
        <span class="rp-rewards">${rewardChips(t.rewards, 2)}</span>
      </div>`;
    })
    .join('');

  return `<div class="onboard onboard-result">
    <div class="ob-bg"></div>
    <div class="ob-head">
      <div class="ob-brand">${logoSvg(30)}<div><b>燃体系统</b><small>RANTI SYSTEM</small></div></div>
      <span class="ob-step">STEP 02 / 02</span>
    </div>
    <div class="ob-scroll">
      <div class="ob-title">
        <span class="eyebrow">PROFILE READY</span>
        <h1>宿主档案已建立</h1>
        <p>${esc(pending.user.name)}，你的专属进化协议已生成，今天就可以开始第一天的任务。</p>
      </div>
      <div class="result-card glass">
        <div class="result-host">
          <span class="result-avatar">${logoSvg(40)}</span>
          <div class="result-host-mid"><b>${esc(pending.user.name)}</b><span>Lv.1 · 凡人之躯</span></div>
          <span class="result-bound">SYS · 已绑定</span>
        </div>
        <div class="result-plan">
          <span class="rchip tone-${g.tone}">${icon(g.icon, 13)} ${g.name}</span>
          <span class="rchip">${fit.name}</span>
          <span class="rchip">每周 ${pending.user.schedule.length} 天</span>
          <span class="rchip">每次 ${pending.user.dailyMinutes} 分钟</span>
        </div>
        <div class="result-attrs">${attrBars}</div>
      </div>
      <div class="result-today">
        <div class="sec-head">
          <div><h2>今日任务预览</h2><p>${day?.type === 'recovery' ? '恢复日' : '训练日'} · 共 ${tasks.length} 项 · 约 ${dayEstimate(day)} 分钟</p></div>
        </div>
        <div class="result-tasks glass">${preview}</div>
      </div>
      <p class="result-note">${icon('shieldAlert', 13)} 每日 06:00 刷新任务：未完成的每日任务会按奖励的 50% 扣除属性；清空全部每日任务可开启「完美日宝箱」。</p>
    </div>
    <div class="ob-footbar">
      <button type="button" class="btn-primary btn-lg btn-block" data-action="ob-enter"><span>进入燃体系统</span>${icon('arrowRight', 18)}</button>
    </div>
  </div>`;
}

/* ------------------------------- 外壳与页面切换 ------------------------------ */

function renderShell() {
  const root = document.getElementById('app-root');
  if (!root) return;
  root.innerHTML = `<header class="topbar">
      <button type="button" class="brand" data-action="go-tab" data-tab="home" aria-label="回到面板">
        ${logoSvg(32)}
        <span class="brand-txt"><b>燃体系统</b><span>RANTI SYSTEM</span></span>
      </button>
      <div class="top-right">
        <span class="sys-status"><i></i>系统在线</span>
        <button type="button" class="icon-btn" data-action="open-settings" aria-label="系统设置">${icon('settings', 18)}</button>
      </div>
    </header>
    <main id="page" class="page" aria-live="polite"></main>
    <nav class="tabbar" aria-label="主导航">
      ${TABS.map(
        (t) => `<button type="button" class="tab ${ui.tab === t.id ? 'active' : ''}" data-action="go-tab" data-tab="${t.id}" aria-label="${t.label}" ${ui.tab === t.id ? 'aria-current="page"' : ''}>
          <span class="tab-ico">${icon(t.icon, 21)}</span><span class="tab-label">${t.label}</span>
        </button>`,
      ).join('')}
    </nav>`;
}

function updateTabbar() {
  document.querySelectorAll('.tabbar .tab').forEach((el) => {
    const active = el.dataset.tab === ui.tab;
    el.classList.toggle('active', active);
    if (active) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
}

function renderPage({ resetScroll = false, animate = false } = {}) {
  const page = document.getElementById('page');
  if (!page || !state?.onboarded) return;
  const prevScroll = page.scrollTop;

  let html = '';
  if (ui.customOpen) html = renderCustom();
  else if (ui.tab === 'home') html = renderHome();
  else if (ui.tab === 'tasks') html = renderTasks();
  else if (ui.tab === 'attrs') html = renderAttrs();
  else html = renderPlan();

  page.innerHTML = html;
  updateTabbar();

  if (animate) {
    page.classList.remove('is-entering');
    void page.offsetWidth;
    page.classList.add('is-entering');
    page.scrollTop = 0;
    setTimeout(() => page.classList.remove('is-entering'), 430);
  } else if (resetScroll) {
    page.scrollTop = 0;
  } else {
    page.scrollTop = prevScroll;
  }
}

function switchTab(tab) {
  if (!TABS.some((t) => t.id === tab)) return;
  const wasCustom = ui.customOpen;
  if (tab === ui.tab && !wasCustom) {
    document.getElementById('page')?.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  ui.customOpen = false;
  ui.tab = tab;
  renderPage({ resetScroll: wasCustom, animate: true });
  AudioFX.play('tap');
  AudioFX.haptic(6);
}

/** 打开高级设置 · 自定义训练（从计划页进入的子页面，不占底部标签） */
function openCustomPage() {
  ui.tab = 'plan';
  ui.customOpen = true;
  renderPage({ resetScroll: true, animate: true });
  AudioFX.play('tap');
  AudioFX.haptic(6);
}

function closeCustomPage() {
  if (!ui.customOpen) return;
  ui.customOpen = false;
  renderPage({ resetScroll: true, animate: true });
  AudioFX.play('tap');
  AudioFX.haptic(6);
}

/* --------------------------------- 通用片段 -------------------------------- */

function rewardChips(rewards, max = 4) {
  const entries = Object.entries(rewards || {});
  let html = entries
    .slice(0, max)
    .map(([key, value]) => {
      const a = ATTRS[key];
      if (!a) return '';
      return `<span class="chip attr-chip tone-${a.tone}"><i class="chip-dot"></i>${a.name} +${value}</span>`;
    })
    .join('');
  if (entries.length > max) html += `<span class="chip more-chip">+${entries.length - max}</span>`;
  return html;
}

function firstRewardChip(rewards) {
  const entry = Object.entries(rewards || {})[0];
  if (!entry) return '';
  const a = ATTRS[entry[0]];
  return `<span class="chip attr-chip tone-${a.tone}"><i class="chip-dot"></i>${a.name} +${entry[1]}</span>`;
}

function sectionHead(title, sub = '', actionHtml = '') {
  return `<div class="sec-head">
    <div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>
    ${actionHtml}
  </div>`;
}

function logIcon(kind) {
  return (
    {
      task: 'check',
      clear: 'gift',
      level: 'arrowUp',
      achievement: 'trophy',
      streak: 'flame',
      system: 'info',
      punish: 'alertTriangle',
      contract: 'contract',
      event: 'sparkles',
      shop: 'bag',
      quest: 'target',
      trial: 'zap',
    }[kind] || 'info'
  );
}

function penaltyChipsHtml(detail, max = 6) {
  return Object.entries(detail || {})
    .slice(0, max)
    .map(([key, value]) => {
      const a = ATTRS[key];
      if (!a) return '';
      return `<span class="pen-chip tone-${a.tone}"><i class="chip-dot"></i>${a.name}<b class="num">-${value}</b></span>`;
    })
    .join('');
}

/* --------------------------------- 面板页 --------------------------------- */

function scanStageHtml() {
  return `<div class="scan-stage" aria-hidden="true">
    <span class="scan-ring ring-c"></span>
    <span class="scan-ring ring-a"></span>
    <span class="scan-ring ring-b"></span>
    <span class="scan-grid"></span>
    <span class="scan-core">${icon('body', 96)}</span>
    <span class="scan-line"></span>
    <span class="scan-tag st1">SCAN 100%</span>
    <span class="scan-tag st2">BIO · SYNC</span>
  </div>`;
}

function noticeHtml(day, prog, remaining) {
  const refresh = REFRESH_TEXT;
  if (prog.total > 0 && remaining === 0) {
    return `<button type="button" class="notice notice-done" data-action="go-tab" data-tab="tasks">
      <span class="notice-ico">${icon('check', 14)}</span>
      <span class="notice-text">${esc(voice(state, 'done'))}</span>
      <span class="notice-cta">查看 ${icon('chevronRight', 12)}</span>
    </button>`;
  }
  if (day.type === 'recovery') {
    return `<button type="button" class="notice notice-rest" data-action="go-tab" data-tab="tasks">
      <span class="notice-ico">${icon('wind', 14)}</span>
      <span class="notice-text">${esc(voice(state, 'recovery'))}</span>
      <span class="notice-cta">查看 ${icon('chevronRight', 12)}</span>
    </button>`;
  }
  if (day.source === 'custom') {
    return `<button type="button" class="notice notice-custom" data-action="go-tab" data-tab="tasks">
      <span class="notice-ico">${icon('sliders', 14)}</span>
      <span class="notice-text">${esc(voice(state, 'custom', { name: day.customName || '我的训练' }))}</span>
      <span class="notice-cta">查看 ${icon('chevronRight', 12)}</span>
    </button>`;
  }
  return `<button type="button" class="notice" data-action="go-tab" data-tab="tasks">
    <span class="notice-ico">${icon('bell', 14)}</span>
    <span class="notice-text">${esc(voice(state, 'ready', { refresh, name: state.user.name }))}</span>
    <span class="notice-cta">查看 ${icon('chevronRight', 12)}</span>
  </button>`;
}

function annLabel(kind) {
  return (
    {
      system: '系统',
      task: '任务',
      clear: '完美日',
      level: '升级',
      achievement: '成就',
      streak: '连续打卡',
      punish: '处罚',
      contract: '契约',
      event: '奇遇',
      shop: '商店',
      quest: '支线',
      trial: '试炼',
    }[kind] || '系统'
  );
}

function annItemHtml(a) {
  return `<div class="ann-item kind-${a.kind}">
    <div class="ann-head">
      <span class="ann-code num">${announceCode(a.seq)}</span>
      <span class="ann-kind">${icon(logIcon(a.kind), 12)} ${annLabel(a.kind)}</span>
      <time>${relTime(a.at)}</time>
    </div>
    <b>${esc(a.title)}</b>
    <p>${esc(a.text)}</p>
  </div>`;
}

function eventCardHtml() {
  const ev = state.dailyEvent;
  if (!ev || ev.date !== today || ev.status === 'expired') return '';
  const meta =
    ev.type === 'supply'
      ? { icon: 'gift', tone: 'gold', tag: '奇遇 · 系统补给' }
      : ev.type === 'trial'
        ? { icon: 'zap', tone: 'strength', tag: '奇遇 · 隐藏试炼' }
        : { icon: 'sparkles', tone: 'vitality', tag: '奇遇 · 状态增益' };
  let action = '';
  if (ev.type === 'supply') {
    action =
      ev.status === 'active'
        ? `<button type="button" class="ev-btn" data-action="event-claim">${icon('gift', 14)}<span>领取补给</span></button>`
        : `<span class="ev-done">${icon('check', 13)} 已领取</span>`;
  } else if (ev.type === 'trial') {
    if (ev.status === 'active') action = `<button type="button" class="ev-btn" data-action="event-accept">${icon('zap', 14)}<span>接受试炼</span></button>`;
    else if (ev.status === 'accepted') action = `<button type="button" class="ev-btn ghost" data-action="go-tab" data-tab="tasks">${icon('play', 13)}<span>去完成试炼</span></button>`;
    else if (ev.status === 'done') action = `<span class="ev-done">${icon('check', 13)} 试炼完成</span>`;
  } else {
    action = `<span class="ev-done">${icon('sparkles', 13)} 生效中 · 经验 ×${ev.mul}</span>`;
  }
  return `<section class="event-card tone-${meta.tone}">
    <span class="ev-ico">${icon(meta.icon, 20)}</span>
    <div class="ev-mid">
      <span class="ev-tag">${meta.tag}</span>
      <b>${esc(ev.title)}</b>
      <p>${esc(ev.desc)}</p>
    </div>
    <div class="ev-act">${action}</div>
  </section>`;
}

function contractCardHtml() {
  const c = state.contract;
  const active = activeContract(state);
  let inner = '';
  if (active && c.status === 'broken') {
    const mk = c.makeup || {};
    const canPoints = (state.freePoints || 0) >= MAKEUP_COST;
    inner = `<div class="ct-top">
        <span class="ct-ico warn">${icon('alertTriangle', 20)}</span>
        <div><span class="eyebrow">CONTRACT BROKEN</span><h3>${esc(c.name)} · 补签窗口</h3></div>
        <span class="ct-badge warn">待补签</span>
      </div>
      <p class="ct-desc">${esc(voice(state, 'contractBroken', { date: fmtMD(mk.date || today), refresh: REFRESH_TEXT, name: c.name }))} 补签截止：下一个系统日 ${REFRESH_TEXT}（${fmtMD(mk.mustResolveBy || addDays(today, 1))}）。</p>
      <div class="ct-actions">
        <button type="button" class="ct-btn primary" data-action="contract-makeup-points" ${canPoints ? '' : 'disabled'}>${icon('star', 14)}<span>消耗 ${MAKEUP_COST} 自由点补签（现有 ${state.freePoints}）</span></button>
        <button type="button" class="ct-btn" data-action="start-task" data-uid="${esc(mk.taskUid || '')}">${icon('dumbbell', 14)}<span>去完成补签训练「${esc(mk.taskName || '补签训练')}」</span></button>
        <button type="button" class="ct-btn danger" data-action="contract-abandon">放弃契约</button>
      </div>`;
  } else if (active) {
    const def = CONTRACTS[c.days];
    const pct = clamp((c.done.length / c.days) * 100, 0, 100);
    const title = titleInfo(def.titleId);
    inner = `<div class="ct-top">
        <span class="ct-ico">${icon('contract', 20)}</span>
        <div><span class="eyebrow">ACTIVE CONTRACT</span><h3>${esc(c.name)}</h3></div>
        <span class="ct-badge">进行中</span>
      </div>
      <div class="ct-progress"><div class="ct-bar"><i style="width:${pct.toFixed(1)}%"></i></div><span class="num">${c.done.length} / ${c.days} 天</span></div>
      <p class="ct-desc">每日 ${REFRESH_TEXT} 结算时校验前一日是否全清；中断后有 1 次补签机会（${MAKEUP_COST} 自由点或补签训练）。达成奖励：称号「${esc(title?.name || '契约称号')}」· 自由属性点 +${def.freePoints} · 经验 +${def.exp}。</p>
      <button type="button" class="ct-link" data-action="open-contract-sheet">查看契约规则 ${icon('chevronRight', 13)}</button>`;
  } else {
    const last =
      c && c.status === 'done'
        ? `<p class="ct-last done">${icon('check', 12)} 上一份契约已达成${c.completedAt ? ` · ${fmtMD(dateStr(new Date(c.completedAt)))}` : ''}，可再次签订</p>`
        : c && c.status === 'failed'
          ? `<p class="ct-last failed">${icon('info', 12)} 上一份契约未完成，可重新签订</p>`
          : '';
    inner = `<div class="ct-top">
        <span class="ct-ico">${icon('contract', 20)}</span>
        <div><span class="eyebrow">BLOOD CONTRACT</span><h3>连续契约</h3></div>
        <span class="ct-badge ghost">未签订</span>
      </div>
      <p class="ct-desc">与系统签订 7 日或 30 日契约：每天完成全部每日任务即履约一天。中途断签会进入补签流程，达成可获得专属称号与自由属性点。</p>
      ${last}
      <div class="ct-actions"><button type="button" class="ct-btn primary" data-action="open-contract-sheet">${icon('contract', 14)}<span>签订契约</span></button></div>`;
  }
  return `<section class="contract-card glass ${active ? (c.status === 'broken' ? 'is-broken' : 'is-active') : ''}">${inner}</section>`;
}

function renderHome() {
  const day = ensureDay(state, today);
  const lv = levelFromExp(state.exp);
  const prog = dayProgress(day);
  const remaining = prog.total - prog.done;
  const allDone = prog.total > 0 && remaining === 0;
  const streak = getDisplayStreak(state, today);
  const dayNo = dayNumber(state, today);
  const expPct = clamp(lv.progress * 100, 0, 100);
  const gainMap = dayAttrGain(day);
  const todayGain = Object.values(gainMap).reduce((sum, n) => sum + n, 0);
  const quote = pickQuote(today);
  const eqTitle = equippedTitleInfo(state);
  const unread = unreadAnnouncements(state);
  const anns = (state.announcements || []).slice(0, 3);

  const sortedDaily = [...dailyTasks(day)].sort((a, b) => Number(a.done) - Number(b.done));
  const previewTasks = sortedDaily.slice(0, 3);
  const moreCount = sortedDaily.length - previewTasks.length;

  const previewHtml = previewTasks
    .map((t) => {
      const cat = CATEGORIES[t.category] || CATEGORIES.strength;
      return `<button type="button" class="mini-task ${t.done ? 'is-done' : ''}" data-action="start-task" data-uid="${esc(t.uid)}" ${t.done ? 'disabled' : ''}>
        <span class="mini-ico tone-${cat.tone}">${icon(cat.icon, 17)}</span>
        <span class="mini-mid"><b>${esc(t.name)}</b><small>${esc(t.targetText)} · 约 ${t.estMin} 分钟</small></span>
        <span class="mini-right">${t.done ? `<span class="mini-done">${icon('check', 13)} 已完成</span>` : firstRewardChip(t.rewards)}</span>
      </button>`;
    })
    .join('');

  const cta = allDone
    ? `<button type="button" class="btn-gold btn-block btn-lg hero-cta" data-action="go-tab" data-tab="attrs">${icon('check', 17)}<span>今日已完美收官 · 查看成长</span>${icon('arrowRight', 17)}</button>`
    : `<button type="button" class="btn-primary btn-block btn-lg hero-cta" data-action="go-tab" data-tab="tasks">${icon('play', 16)}<span>${prog.done > 0 ? `继续训练 · 还剩 ${remaining} 项` : `开始今日训练 · ${prog.total} 项任务`}</span>${icon('arrowRight', 17)}</button>`;

  const dockHtml = `<section class="home-dock" aria-label="系统入口">
    <button type="button" class="dock-item" data-action="open-terminal">
      <span class="dock-ico tone-physique">${icon('terminal', 19)}</span>
      <span class="dock-label">系统终端</span>
      ${unread > 0 ? `<i class="dock-badge">${unread > 99 ? '99+' : unread}</i>` : ''}
    </button>
    <button type="button" class="dock-item" data-action="open-shop">
      <span class="dock-ico tone-gold">${icon('bag', 19)}</span>
      <span class="dock-label">系统商店</span>
      ${state.freePoints > 0 ? `<i class="dock-badge gold">${state.freePoints}</i>` : ''}
    </button>
    <button type="button" class="dock-item" data-action="open-analytics">
      <span class="dock-ico tone-vitality">${icon('chart', 19)}</span>
      <span class="dock-label">数据面板</span>
    </button>
    <button type="button" class="dock-item" data-action="open-codex">
      <span class="dock-ico tone-flexibility">${icon('book', 19)}</span>
      <span class="dock-label">动作图鉴</span>
    </button>
  </section>`;

  const logs = (state.log || []).slice(0, 3);
  const logHtml = logs.length
    ? logs
        .map(
          (l) => `<div class="log-item">
            <span class="log-ico log-${l.kind}">${icon(logIcon(l.kind), 14)}</span>
            <div class="log-mid"><b>${esc(l.text)}</b>${l.detail ? `<small>${esc(l.detail)}</small>` : ''}</div>
            <time>${relTime(l.at)}</time>
          </div>`,
        )
        .join('')
    : `<div class="log-empty">完成第一个任务后，这里会记录你的每一次成长。</div>`;

  const terminalHtml = anns.length
    ? anns.map(annItemHtml).join('')
    : `<div class="log-empty">${esc(voice(state, 'emptyTerminal'))}</div>`;

  return `<div class="page-inner">
    ${noticeHtml(day, prog, remaining)}

    <section class="hero glass tech-card ${allDone ? 'hero-cleared' : ''}">
      <div class="hero-head">
        <span class="eyebrow">HOST STATUS</span>
        <span class="hero-date">${fmtMD(today)} · ${weekdayName(today)}</span>
      </div>
      <div class="hero-main">
        ${scanStageHtml()}
        <div class="hero-info">
          <div class="hero-name-row">
            <span class="host-name">${esc(state.user.name)}</span>
            <span class="lv-badge">Lv.${lv.level}</span>
          </div>
          <div class="host-title">${icon('star', 11)} ${eqTitle ? `<span class="eq-title tone-${eqTitle.tone}">${esc(eqTitle.name)}</span><span class="host-title-sub">· ${lv.title}</span>` : lv.title}<span class="host-day">第 ${dayNo} 日</span></div>
          <div class="exp-row">
            <div class="exp-meta"><span>经验</span><span class="num">${lv.gained} / ${lv.need}</span></div>
            <div class="bar"><i style="width:${expPct.toFixed(1)}%"></i></div>
          </div>
          <div class="score-row">
            <div class="score-main"><span>综合形体值</span><strong class="num">${totalAttrs(state.attrs)}</strong></div>
            ${todayGain > 0 ? `<span class="score-delta">今日 +${todayGain}</span>` : `<span class="score-delta dim">等待今日首胜</span>`}
          </div>
        </div>
      </div>
      <div class="hero-stats">
        <div class="hs-item">
          <span class="hs-ico tone-strength">${icon('flame', 15)}</span>
          <div><small>连续打卡</small><b class="num">${streak}<i>天</i></b></div>
        </div>
        <div class="hs-item">
          <span class="hs-ico tone-physique">${icon('target', 15)}</span>
          <div><small>今日进度</small><b class="num">${prog.done}<i>/${prog.total}</i></b></div>
        </div>
        <div class="hs-item">
          <span class="hs-ico tone-gold">${icon('star', 15)}</span>
          <div><small>自由属性点</small><b class="num ${state.freePoints > 0 ? 'gold' : ''}">${state.freePoints}</b></div>
        </div>
      </div>
      ${cta}
    </section>

    ${dockHtml}
    ${eventCardHtml()}
    ${contractCardHtml()}

    <section class="home-tasks">
      ${sectionHead(
        '今日任务',
        `${prog.done}/${prog.total} 已完成 · 预计 ${dayEstimate(day)} 分钟${day.type === 'recovery' ? ' · 恢复日' : day.source === 'custom' ? ' · 自定义课表' : ''}`,
        `<button type="button" class="link-btn" data-action="go-tab" data-tab="tasks">全部 ${icon('chevronRight', 14)}</button>`,
      )}
      <div class="mini-list glass">
        ${previewHtml}
        ${moreCount > 0 ? `<button type="button" class="mini-more" data-action="go-tab" data-tab="tasks">还有 ${moreCount} 项任务 · 查看全部 ${icon('arrowRight', 13)}</button>` : ''}
      </div>
    </section>

    <section class="quote-card glass">
      <span class="quote-mark">“</span>
      <p>${quote}</p>
      <div class="quote-src">${icon('sparkles', 12)} 系统寄语 · 第 ${dayNo} 日</div>
    </section>

    <section class="terminal-card glass">
      ${sectionHead(
        '系统终端',
        unread > 0 ? `${unread} 条公告未读` : 'SYSTEM ANNOUNCEMENTS · 全部已读',
        `<button type="button" class="link-btn" data-action="open-terminal">全部 ${icon('chevronRight', 14)}</button>`,
      )}
      <div class="ann-list">${terminalHtml}</div>
    </section>

    <section class="log-card glass">
      ${sectionHead('最近动态', 'SYSTEM LOG')}
      <div class="log-list">${logHtml}</div>
    </section>

    <p class="page-foot">${icon('shield', 12)} 数据保存在本机 · 燃体系统 v${APP_VERSION}</p>
  </div>`;
}

/* --------------------------------- 任务页 --------------------------------- */

function taskCardHtml(t) {
  const cat = CATEGORIES[t.category] || CATEGORIES.strength;
  const inProgress =
    !t.done &&
    ((t.mode === 'duration' && t.elapsedMs > 0) || (t.mode !== 'duration' && (t.setsDone || 0) > 0));
  const chips = `${rewardChips(t.rewards, 4)}<span class="chip exp-chip"><i class="chip-dot"></i>+${t.exp} EXP</span>`;
  const extraLoad = t.origin === 'custom' ? [t.equipment, t.load].filter(Boolean).join(' ') : '';
  const specialMeta = [t.supersetId ? `超级组 · 搭档「${t.supersetWith || ''}」` : '', t.circuitId ? `循环训练 ${t.circuitRounds} 轮` : '']
    .filter(Boolean)
    .join(' · ');

  return `<button type="button" class="task-card glass ${t.done ? 'is-done' : ''} ${inProgress ? 'is-progress' : ''} ${t.trial ? 'is-trial' : ''} ${t.makeup ? 'is-makeup' : ''}" data-action="start-task" data-uid="${esc(t.uid)}" ${t.done ? 'disabled' : ''} aria-label="${esc(t.name)}，${esc(t.targetText)}${t.done ? '，已完成' : ''}">
    <span class="task-ico tone-${cat.tone}">${icon(cat.icon, 21)}</span>
    <span class="task-main">
      <span class="task-title-row">
        <b class="task-name">${esc(t.name)}</b>
        ${t.trial ? '<em class="mini-tag trial">试炼</em>' : ''}
        ${t.makeup ? '<em class="mini-tag makeup">补签</em>' : ''}
        ${t.bonus && !t.trial && !t.makeup ? '<em class="mini-tag bonus">加练</em>' : ''}
        ${t.origin === 'custom' ? '<em class="mini-tag custom">自定义</em>' : ''}
        ${t.supersetId ? '<em class="mini-tag superset">超级组</em>' : ''}
        ${t.circuitId ? '<em class="mini-tag circuit">循环</em>' : ''}
        ${inProgress ? '<em class="mini-tag doing">进行中</em>' : ''}
      </span>
      <span class="task-meta">${esc(t.targetText)} · 约 ${t.estMin} 分钟${extraLoad ? ` · ${esc(extraLoad)}` : ''}${specialMeta ? ` · ${esc(specialMeta)}` : ''}</span>
      <span class="task-chips">${chips}</span>
    </span>
    <span class="task-side">
      ${t.done ? `<span class="task-done-ico">${icon('check', 15)}</span><small>已完成</small>` : `<span class="task-go">${icon('play', 14)}</span><small>${inProgress ? '继续' : '开始'}</small>`}
    </span>
  </button>`;
}

function ringSmallHtml(pct) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return `<svg class="qs-svg" viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="qsGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7ff3ff"/><stop offset="1" stop-color="#6c7dff"/></linearGradient></defs>
    <circle cx="32" cy="32" r="${r}" fill="none" stroke="rgba(94,231,255,.13)" stroke-width="5"/>
    <circle cx="32" cy="32" r="${r}" fill="none" stroke="url(#qsGrad)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - pct / 100)).toFixed(2)}" transform="rotate(-90 32 32)"/>
  </svg>`;
}

function renderTasks() {
  const day = ensureDay(state, today);
  const prog = dayProgress(day);
  const pct = Math.round(prog.ratio * 100);
  const remaining = prog.total - prog.done;
  const est = dayEstimate(day);
  const remainingMin = dailyTasks(day)
    .filter((t) => !t.done)
    .reduce((sum, t) => sum + t.estMin, 0);
  const bTasks = bonusTasks(day);
  const normalBonus = bTasks.filter((t) => !t.trial && !t.makeup).length;
  const bLeft = Math.max(0, BONUS_TASK_LIMIT - normalBonus);
  const isRecovery = day.type === 'recovery';
  const isCustom = day.source === 'custom';
  const pen = penaltyPreview(day);

  const weekDates = getWeekDates(today);
  const weekHtml = weekDates
    .map((d) => {
      const rec = state.days[d];
      let st = 'none';
      if (rec) {
        const p = dayProgress(rec);
        if (p.total > 0 && p.done >= p.total) st = 'clear';
        else if (p.done > 0) st = 'partial';
        else if (d === today) st = 'today';
        else st = 'miss';
      }
      const cls = [
        'wd',
        d === today ? 'is-today' : '',
        d > today ? 'is-future' : '',
        d === addDays(today, -1) ? 'is-yesterday' : '',
        st,
      ]
        .filter(Boolean)
        .join(' ');
      return `<div class="${cls}" title="${fmtMD(d)} ${weekdayName(d)}">
        <span class="wd-name">${WEEK_SHORT[weekdayOf(d)]}</span>
        <span class="wd-num num">${parseDateStr(d).getDate()}</span>
        <i class="wd-dot"></i>
      </div>`;
    })
    .join('');

  const chestHtml = `<div class="bonus-chest ${day.bonusClaimed ? 'unlocked' : ''}">
    <span class="chest-ico">${icon(day.bonusClaimed ? 'gift' : 'lock', 18)}</span>
    <span class="chest-txt"><b>完美日宝箱 ${day.bonusClaimed ? '· 已开启' : '· 未解锁'}</b><small>${day.bonusClaimed ? '今日全清奖励已发放到账' : `清空全部 ${prog.total} 项每日任务即可开启`}</small></span>
    <span class="chest-rewards"><em class="num">${icon('star', 11)} 自由属性点 +${CLEAR_BONUS.freePoints}</em><em class="num">经验 +${CLEAR_BONUS.exp}</em></span>
  </div>`;

  const penaltyHtml =
    remaining > 0 && pen.points > 0
      ? `<div class="penalty-warn">
          <span class="pw-ico">${icon('alertTriangle', 16)}</span>
          <div class="pw-mid">
            <b>${esc(voice(state, 'penaltyWarn', { refresh: REFRESH_TEXT, points: pen.points, name: state.user.name }))}</b>
            <span class="pen-chips">${penaltyChipsHtml(pen.detail)}</span>
          </div>
        </div>`
      : pen.points === 0 && prog.total > 0
        ? `<div class="penalty-safe">${icon('shield', 14)}<span>${esc(voice(state, 'penaltySafe', { refresh: REFRESH_TEXT, name: state.user.name }))}</span></div>`
        : '';

  const dailyHtml = dailyTasks(day).map(taskCardHtml).join('');
  const bonusHtml = bTasks.length
    ? `<section class="bonus-section">
        ${sectionHead('加练任务', normalBonus !== bTasks.length ? `今日已加练 ${normalBonus}/${BONUS_TASK_LIMIT} · 试炼与补签另计` : `今日已加练 ${normalBonus}/${BONUS_TASK_LIMIT} · 额外属性与经验`)}
        <div class="task-list">${bTasks.map(taskCardHtml).join('')}</div>
      </section>`
    : '';

  const addBonusHtml =
    bLeft > 0
      ? `<button type="button" class="add-bonus" data-action="open-bonus-sheet">
          <span class="add-plus">${icon('plus', 19)}</span>
          <span class="add-mid"><b>加练任务</b><small>状态不错？额外训练可获得更多属性（今日还可加练 ${bLeft} 次）</small></span>
          ${icon('chevronRight', 16)}
        </button>`
      : `<div class="add-bonus is-full">
          <span class="add-plus">${icon('check', 17)}</span>
          <span class="add-mid"><b>今日加练已完成</b><small>每天最多加练 ${BONUS_TASK_LIMIT} 次，适度训练、好好恢复。</small></span>
        </div>`;

  return `<div class="page-inner">
    <div class="page-head">
      <div>
        <span class="eyebrow">DAILY QUESTS</span>
        <h1>每日任务</h1>
        <p class="page-sub">${fmtMD(today)} ${weekdayName(today)} · 距 ${String(REFRESH_HOUR).padStart(2, '0')}:00 刷新 <span class="num" id="refresh-countdown">${fmtCountdown(msUntilRefresh())}</span></p>
      </div>
      <span class="day-chip ${isRecovery ? 'recovery' : isCustom ? 'custom' : ''}">${icon(isRecovery ? 'wind' : isCustom ? 'sliders' : 'flame', 14)} ${isRecovery ? '恢复日' : isCustom ? '自定义' : '训练日'}</span>
    </div>

    <div class="week-strip glass">${weekHtml}</div>

    <section class="quest-summary glass tech-card">
      <div class="qs-top">
        <div class="qs-left">
          <span class="eyebrow">TODAY'S PROGRESS</span>
          <div class="qs-count"><b class="num">${prog.done}</b><span class="num">/ ${prog.total}</span><em>已完成</em></div>
          <p class="qs-sub">${remaining > 0 ? `还剩 ${remaining} 项 · 预计约 ${remainingMin} 分钟` : '今日任务已全部完成，做得漂亮。'}</p>
        </div>
        <div class="qs-ring">
          ${ringSmallHtml(pct)}
          <div class="qs-ring-txt"><b class="num">${pct}%</b><span>完成度</span></div>
        </div>
      </div>
      ${chestHtml}
      ${penaltyHtml}
    </section>

    ${
      isRecovery
        ? `<div class="recovery-note">${icon('wind', 17)}<div><b>今天是恢复日</b><span>修复也是进化的一部分。完成轻柔拉伸与放松，同样计入连续打卡；未完成也会在 06:00 触发属性处罚。</span></div></div>`
        : isCustom
          ? `<div class="recovery-note custom-note">${icon('sliders', 17)}<div><b>自定义训练日${day.customName ? ` · ${esc(day.customName)}` : ''}</b><span>${day.manual ? '今日课表由你手动切换。' : '今日课表来自固定排期的自定义项目。'}跨过 ${REFRESH_TEXT} 未完成，同样按奖励的 50% 扣除属性；调整或新建请到「计划 → 高级设置 · 自定义训练」。</span></div></div>`
          : ''
    }

    <section class="daily-section">
      ${sectionHead('今日课表', `${prog.total} 项 · 预计约 ${est} 分钟`, `<span class="sec-tag">${isCustom ? 'CUSTOM SCHEDULE' : 'SYSTEM SCHEDULED'}</span>`)}
      <div class="task-list">${dailyHtml}</div>
      ${addBonusHtml}
    </section>

    ${bonusHtml}

    <p class="page-foot">${icon('shieldAlert', 12)} 每日 ${String(REFRESH_HOUR).padStart(2, '0')}:00 结算：未完成的每日任务按奖励的 50%（向上取整）扣除属性；加练不参与处罚</p>
  </div>`;
}

/* --------------------------------- 属性页 --------------------------------- */

function radarSvg(attrs) {
  const W = 340;
  const H = 304;
  const cx = 170;
  const cy = 152;
  const R = 92;
  const labelR = 124;
  const maxVal = Math.max(...ATTR_ORDER.map((k) => attrs[k] || 0), 1);
  const cap = Math.max(100, Math.ceil(maxVal / 20) * 20);
  const angles = ATTR_ORDER.map((_, i) => ((-90 + i * 60) * Math.PI) / 180);
  const pt = (i, r) => [cx + Math.cos(angles[i]) * r, cy + Math.sin(angles[i]) * r];

  let grid = '';
  for (const f of [0.25, 0.5, 0.75, 1]) {
    const pts = ATTR_ORDER.map((_, i) => pt(i, R * f).map((n) => n.toFixed(1)).join(',')).join(' ');
    grid += `<polygon points="${pts}" fill="${f === 1 ? 'rgba(10,26,50,.35)' : 'none'}" stroke="rgba(125,211,252,${f === 1 ? 0.3 : 0.13})" stroke-width="${f === 1 ? 1.2 : 1}"/>`;
  }
  const axes = ATTR_ORDER.map((_, i) => {
    const [x, y] = pt(i, R);
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(125,211,252,.14)" stroke-width="1"/>`;
  }).join('');

  const ratios = ATTR_ORDER.map((k) => clamp((attrs[k] || 0) / cap, 0, 1));
  const poly = ratios
    .map((v, i) => pt(i, R * Math.max(v, 0.035)).map((n) => n.toFixed(1)).join(','))
    .join(' ');
  const dots = ratios
    .map((v, i) => {
      const [x, y] = pt(i, R * Math.max(v, 0.035));
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.4" fill="${ATTRS[ATTR_ORDER[i]].color}" stroke="#071120" stroke-width="1.6"/>`;
    })
    .join('');
  const labels = ATTR_ORDER.map((k, i) => {
    const [x, y] = pt(i, labelR);
    const a = ATTRS[k];
    const anchor = Math.abs(x - cx) < 8 ? 'middle' : x > cx ? 'start' : 'end';
    return `<text x="${x.toFixed(1)}" y="${(y - 3).toFixed(1)}" text-anchor="${anchor}" fill="${a.color}" class="radar-name">${a.name}</text>
      <text x="${x.toFixed(1)}" y="${(y + 14).toFixed(1)}" text-anchor="${anchor}" fill="#eef8ff" class="radar-val">${attrs[k]}</text>`;
  }).join('');

  return `<svg class="radar-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="六维属性雷达图：综合形体值 ${totalAttrs(attrs)}">
    <defs>
      <linearGradient id="radarFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5ee7ff" stop-opacity=".48"/><stop offset="1" stop-color="#8b7bff" stop-opacity=".3"/></linearGradient>
      <filter id="radarGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <radialGradient id="radarCore" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#5ee7ff" stop-opacity=".16"/><stop offset="1" stop-color="#5ee7ff" stop-opacity="0"/></radialGradient>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#radarCore)"/>
    ${grid}${axes}
    <polygon points="${poly}" fill="url(#radarFill)" stroke="#6fe9ff" stroke-width="2.2" stroke-linejoin="round" filter="url(#radarGlow)"/>
    ${dots}${labels}
  </svg>`;
}

function attrItemHtml(key) {
  const a = ATTRS[key];
  const value = state.attrs[key] || 0;
  const lv = attrLevel(value);
  const pct = clamp(attrProgress(value) * 100, 0, 100);
  const rem = attrRemaining(value);
  const can = state.freePoints > 0;
  return `<div class="attr-item glass ${ui.flashAttr === key ? 'just-flash' : ''}" style="--tone:${a.color}">
    <div class="attr-ico">${icon(a.icon, 20)}</div>
    <div class="attr-mid">
      <div class="attr-top">
        <b>${a.name}</b><span class="attr-lv">Lv.${lv}</span>
        <span class="attr-next">还需 ${rem} 点</span>
      </div>
      <div class="attr-bar"><i style="width:${pct.toFixed(0)}%"></i></div>
      <div class="attr-desc" title="${a.desc} · 主要来源：${a.sources}">${a.desc}</div>
    </div>
    <div class="attr-right">
      <strong class="attr-val num">${value}</strong>
      <button type="button" class="attr-add" data-action="allocate" data-attr="${key}" ${can ? '' : 'disabled'} aria-label="分配 1 点自由属性点到${a.name}">${icon('plus', 15)}</button>
    </div>
  </div>`;
}

function renderAttrs() {
  const total = totalAttrs(state.attrs);
  const maxVal = Math.max(...ATTR_ORDER.map((k) => state.attrs[k] || 0), 1);
  const cap = Math.max(100, Math.ceil(maxVal / 20) * 20);
  const free = state.freePoints || 0;

  const freeBanner =
    free > 0
      ? `<div class="free-banner has-points">
          <span class="fb-ico">${icon('star', 18)}</span>
          <span class="fb-mid"><b>待分配自由属性点 <em class="num">${free}</em></b><small>点击下方属性右侧的「+」即可立即分配</small></span>
          <span class="fb-pulse"></span>
        </div>`
      : `<div class="free-banner">
          <span class="fb-ico">${icon('star', 17)}</span>
          <span class="fb-mid"><b>自由属性点 <em class="num">0</em></b><small>完成每日全清（+1）或宿主升级（+1）可获得</small></span>
        </div>`;

  return `<div class="page-inner">
    <div class="page-head">
      <div>
        <span class="eyebrow">HOST ATTRIBUTES</span>
        <h1>宿主属性</h1>
        <p class="page-sub">六维数据实时同步 · 每 10 点提升 1 级</p>
      </div>
      <span class="day-chip gold">${icon('sparkles', 14)} 六维成长</span>
    </div>

    <section class="radar-card glass tech-card">
      <div class="radar-top">
        <span class="eyebrow">SIX-DIMENSION RADAR</span>
        <span class="radar-total">综合形体值 <b class="num">${total}</b></span>
      </div>
      <div class="radar-wrap">${radarSvg(state.attrs)}</div>
      <div class="radar-foot">${icon('info', 13)} 刻度上限 ${cap} · 数值越高，雷达覆盖面积越大</div>
    </section>

    ${freeBanner}

    <section class="attr-list">
      ${ATTR_ORDER.map(attrItemHtml).join('')}
    </section>

    <p class="page-foot">${icon('info', 12)} 属性来自任务奖励与自由分配，记录的是坚持，不是焦虑</p>
  </div>`;
}

/* --------------------------------- 计划页 --------------------------------- */

function questsCardHtml() {
  const list = questList(state).sort((a, b) => {
    const rank = (q) => (q.done && !q.claimed ? 0 : q.claimed ? 2 : 1);
    return rank(a) - rank(b);
  });
  const claimable = list.filter((q) => q.done && !q.claimed).length;
  const doneCount = list.filter((q) => q.claimed).length;
  const items = list
    .map((q) => {
      const pct = clamp((q.value / q.target) * 100, 0, 100);
      const rewardText = [q.reward.exp ? `经验 +${q.reward.exp}` : '', q.reward.freePoints ? `自由属性点 +${q.reward.freePoints}` : '']
        .filter(Boolean)
        .join(' · ');
      let action = '';
      if (q.claimed) action = `<span class="sq-state done">${icon('check', 12)} 已领取</span>`;
      else if (q.done) action = `<button type="button" class="sq-claim" data-action="quest-claim" data-id="${q.id}">${icon('gift', 12)}<span>领取</span></button>`;
      else action = `<span class="sq-state num">${q.value}/${q.target}</span>`;
      return `<div class="sq-item ${q.claimed ? 'is-claimed' : q.done ? 'is-ready' : ''}">
        <span class="sq-ico tone-${q.tone}">${icon(q.icon, 16)}</span>
        <div class="sq-mid">
          <div class="sq-top"><b>${q.name}</b><small>${q.desc}</small></div>
          <div class="sq-bar"><i style="width:${pct.toFixed(0)}%"></i></div>
          <div class="sq-foot"><span>${rewardText}</span>${action}</div>
        </div>
      </div>`;
    })
    .join('');
  return `<section class="quest-card glass" id="sec-quests">
    ${sectionHead(
      '支线任务',
      claimable > 0 ? `${claimable} 项可领取 · 已完成 ${doneCount}/${list.length}` : `已完成 ${doneCount}/${list.length} · 探索更多玩法`,
      `<span class="sec-tag">SIDE QUESTS</span>`,
    )}
    <div class="sq-list">${items}</div>
  </section>`;
}

function codexPreviewHtml() {
  const list = codexList(state);
  const unlocked = list.filter((x) => x.unlocked).length;
  const items = list
    .map((ex) => {
      const cat = CATEGORIES[ex.category] || CATEGORIES.strength;
      return `<button type="button" class="cx-cell ${ex.unlocked ? 'is-on' : ''}" data-action="codex-open" data-id="${ex.id}" aria-label="${esc(ex.name)}${ex.unlocked ? `，已完成 ${ex.doneCount} 次` : '，未解锁'}">
        <span class="cx-ico tone-${cat.tone}">${icon(ex.unlocked ? cat.icon : 'lock', 14)}</span>
        <span class="cx-name">${esc(ex.name)}</span>
      </button>`;
    })
    .join('');
  return `<section class="codex-card glass" id="sec-codex">
    ${sectionHead(
      '动作图鉴',
      `已解锁 ${unlocked} / ${list.length} · 完成过的动作会点亮`,
      `<button type="button" class="link-btn" data-action="open-codex">图鉴详情 ${icon('chevronRight', 14)}</button>`,
    )}
    <div class="cx-grid">${items}</div>
  </section>`;
}

function renderPlan() {
  const user = state.user;
  const g = GOALS[user.goal];
  const fit = FITNESS_LEVELS[user.level];
  const streak = getDisplayStreak(state, today);
  // 今日已完成过任务后又调整了计划：今日课表沿用旧计划，下一个系统日 06:00 生效
  const dayRec = state.days?.[today];
  const expectedPlan = generateDayPlan(today, user, state.customProjects || []);
  const planPending = Boolean(dayRec?.signature && !dayRec.manual && dayRec.signature !== expectedPlan.signature);

  let customDayCount = 0;
  const weekDateByDow = {};
  for (const d of getWeekDates(today)) weekDateByDow[weekdayOf(d)] = d;
  const weekDays = WEEK_ORDER.map((d) => {
    const on = user.schedule.includes(d);
    const cp = findScheduledProject(state.customProjects || [], d, weekDateByDow[d]);
    if (cp) customDayCount += 1;
    return `<div class="pw-day ${cp ? 'custom' : on ? 'train' : 'rest'}" title="${cp ? `自定义项目：${esc(cp.name)}${cp.cycle?.mode && cp.cycle.mode !== 'every' ? `（${CYCLE_MODES[cp.cycle.mode].name}）` : ''}` : on ? '系统训练日' : '恢复日'}"><span>${WEEK_SHORT[d]}</span><b>${cp ? '自' : on ? '练' : '休'}</b></div>`;
  }).join('');
  const penaltyNote =
    (state.totals.penalties || 0) > 0
      ? `<div class="penalty-stat has"><span class="ps-ico">${icon('alertTriangle', 13)}</span><span>系统已触发 <b>${state.totals.penalties}</b> 次违约处罚，累计扣除 <b class="num">${state.totals.penaltyPoints || 0}</b> 点属性</span></div>`
      : `<div class="penalty-stat">${icon('shield', 13)}<span>尚未触发违约处罚。每日 06:00 结算，保持全清。</span></div>`;

  const heat = getHeatmapDates(today);
  const cells = heat
    .map((d) => {
      let cls = 'l0';
      let title = `${fmtMD(d)} ${weekdayName(d)}`;
      if (d > today) {
        cls = 'future';
        title += ' · 尚未到来';
      } else if (d < user.joinedAt) {
        cls = 'before';
        title += ' · 尚未启程';
      } else {
        const rec = state.days[d];
        if (rec) {
          const p = dayProgress(rec);
          cls = p.ratio >= 1 ? 'l3' : p.ratio >= 0.5 ? 'l2' : p.ratio > 0 ? 'l1' : 'l0';
          title += ` · 完成 ${p.done}/${p.total} 项${rec.bonusClaimed ? ' · 完美日' : ''}${rec.penalty ? ` · 违约处罚 -${rec.penalty.points}` : ''}`;
        } else {
          title += ' · 无记录';
        }
      }
      return `<span class="hm-cell ${cls} ${d === today ? 'today' : ''}" title="${title}"></span>`;
    })
    .join('');

  const unlockedCount = ACHIEVEMENTS.filter((a) => state.achievements?.[a.id]).length;
  const achHtml = ACHIEVEMENTS.map((a) => {
    const on = Boolean(state.achievements?.[a.id]);
    return `<div class="ach tone-${a.tone} ${on ? 'on' : ''}">
      <span class="ach-medal tone-${a.tone}">${icon(a.icon, 19)}${on ? '' : `<i class="ach-lock">${icon('lock', 9)}</i>`}</span>
      <b>${a.name}</b>
      <small>${a.desc}</small>
    </div>`;
  }).join('');

  const stats = [
    { label: '连续打卡', value: streak, unit: '天', icon: 'flame', tone: 'strength' },
    { label: '最长连续', value: state.streak.best || 0, unit: '天', icon: 'trophy', tone: 'gold' },
    { label: '累计任务', value: state.totals.completedTasks || 0, unit: '项', icon: 'check', tone: 'physique' },
    { label: '完美日', value: state.totals.clears || 0, unit: '天', icon: 'gift', tone: 'vitality' },
  ]
    .map(
      (s) => `<div class="stat-tile">
        <span class="st-ico tone-${s.tone}">${icon(s.icon, 15)}</span>
        <div><b class="num">${s.value}<i>${s.unit}</i></b><small>${s.label}</small></div>
      </div>`,
    )
    .join('');

  return `<div class="page-inner">
    <div class="page-head">
      <div>
        <span class="eyebrow">EVOLUTION PROTOCOL</span>
        <h1>进化计划</h1>
        <p class="page-sub">系统根据你的目标与体能，动态校准每日节奏</p>
      </div>
      <span class="day-chip">${icon('shield', 14)} 专属协议</span>
    </div>

    <section class="plan-card glass tech-card">
      <div class="plan-head">
        <span class="plan-goal-ico tone-${g.tone}">${icon(g.icon, 24)}</span>
        <div class="plan-head-txt">
          <span class="eyebrow">CURRENT GOAL</span>
          <h2>${g.name}</h2>
          <p>${g.long}</p>
        </div>
      </div>
      <div class="plan-tags">
        <span>${icon('dumbbell', 13)} ${fit.name}强度</span>
        <span>${icon('calendar', 13)} 每周 ${user.schedule.length} 天</span>
        <span>${icon('clock', 13)} 每次 ${user.dailyMinutes} 分钟</span>
        <span>${icon('check', 13)} 徒手训练</span>
        ${customDayCount ? `<span class="tag-custom">${icon('sliders', 13)} 自定义排期 ${customDayCount} 天</span>` : ''}
      </div>
      <div class="plan-week">${weekDays}</div>
      <div class="plan-week-legend"><span><i class="dot train"></i>训练日</span><span><i class="dot rest"></i>恢复日</span>${customDayCount ? '<span><i class="dot custom"></i>自定义</span>' : ''}<em>启程于 ${fmtMD(user.joinedAt)}</em></div>
      <button type="button" class="btn-ghost btn-block" data-action="open-plan-sheet">${icon('edit', 15)}<span>调整计划</span></button>
      <button type="button" class="btn-ghost btn-block plan-custom-btn" data-action="open-custom">${icon('sliders', 15)}<span>高级设置 · 自定义训练</span>${icon('chevronRight', 14)}</button>
      ${planPending ? `<p class="plan-note">${icon('info', 13)}<span>今日任务保持不变，下一个系统日 ${REFRESH_TEXT} 起按新计划生成。</span></p>` : ''}
    </section>

    <section class="growth-card glass">
      ${sectionHead('修行记录', `近 4 周热力图 · 累计训练 ${state.totals.workoutMinutes || 0} 分钟`, `<button type="button" class="link-btn" data-action="open-analytics">${icon('chart', 13)} 数据面板 ${icon('chevronRight', 13)}</button>`)}
      <div class="stat-grid">${stats}</div>
      ${penaltyNote}
      <div class="heatmap-wrap">
        <div class="hm-head">${WEEK_ORDER.map((d) => `<span>${WEEK_SHORT[d]}</span>`).join('')}</div>
        <div class="hm-grid">${cells}</div>
        <div class="hm-legend"><span>少</span><i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><span>多</span><em>${icon('flame', 11)} 坚持比强度更重要</em></div>
      </div>
    </section>

    ${questsCardHtml()}

    <section class="ach-card glass">
      ${sectionHead('成就徽章', `${unlockedCount} / ${ACHIEVEMENTS.length} 已解锁`, `<span class="sec-tag">TROPHIES</span>`)}
      <div class="ach-grid">${achHtml}</div>
    </section>

    ${codexPreviewHtml()}

    <p class="page-foot">${icon('shield', 12)} 所有数据仅保存在本机 · 燃体系统 v${APP_VERSION}</p>
  </div>`;
}

/* --------------------------------- 自定义页 -------------------------------- */

function projectEntryMap(project) {
  const out = {};
  for (const dw of WEEK_ORDER) {
    const entry = projectDayConfig(project, dw);
    if (entry && entry.tasks?.length) out[String(dw)] = entry;
  }
  const manual = projectManualConfig(project);
  if (manual && manual.tasks?.length) out['*'] = manual;
  return out;
}

function customProjectMetrics(project) {
  let totalMin = 0;
  let count = 0;
  const perDay = {};
  for (const [key, entry] of Object.entries(projectEntryMap(project))) {
    const circuit = entry.circuit || { enabled: false, rounds: 3, rest: 60 };
    let min = 0;
    for (const def of entry.tasks) {
      const pv = customTaskPreview({ ...effectiveCustomTaskDef(def, { circuit }), name: def.name || '未命名项目' }, state.user.level);
      min += pv?.estMin || 0;
      count += 1;
    }
    perDay[key] = { count: entry.tasks.length, min, circuit };
    totalMin += min;
  }
  return { totalMin, count, perDay };
}

function customTaskLine(def, ctx = null) {
  const circuit = ctx?.circuit || { enabled: false };
  const pv = customTaskPreview({ ...effectiveCustomTaskDef(def, { circuit }), name: def.name || '未命名项目' }, state.user.level);
  if (!pv) return { pv: null, kind: CUSTOM_KINDS[def.kind], text: '' };
  const kind = CUSTOM_KINDS[pv.def.kind];
  const extras = [pv.def.equipment, pv.def.load].filter(Boolean).join(' ');
  const rest = pv.def.mode === 'duration' ? '' : ` · 休 ${pv.def.rest}s`;
  const tags = [circuit?.enabled ? `循环 ${circuit.rounds} 轮` : '', def.superset && !circuit?.enabled ? '超级组' : ''].filter(Boolean).join(' · ');
  return {
    pv,
    kind,
    text: `${kind.name} · ${pv.targetText}${extras ? ` · ${extras}` : ''}${rest}${tags ? ` · ${tags}` : ''} · 约 ${pv.estMin} 分钟`,
  };
}

function customProjectCardHtml(p, ctx) {
  const meta = customProjectMetrics(p);
  const active = ctx.day.source === 'custom' && ctx.day.customProjectId === p.id;
  const scheduledToday = ctx.scheduledTodayId === p.id;
  const weekdays = projectWeekdays(p);
  const dayKeys = [...WEEK_ORDER.map(String).filter((k) => meta.perDay[k]), ...(meta.perDay['*'] ? ['*'] : [])];

  const dayBlocks = dayKeys
    .map((key) => {
      const entry = key === '*' ? projectManualConfig(p) : projectDayConfig(p, Number(key));
      if (!entry) return '';
      const isManual = key === '*';
      const isToday = key === String(ctx.wd);
      const info = meta.perDay[key];
      const circuit = info.circuit || { enabled: false };
      const tasksHtml = entry.tasks
        .map((def) => {
          const line = customTaskLine(def, { circuit });
          const pv = line.pv;
          if (!pv) return '';
          const extras = [pv.def.equipment, pv.def.load].filter(Boolean).join(' ');
          const tags = [def.superset && !circuit.enabled ? '超级组' : ''].filter(Boolean).join(' · ');
          return `<li class="cu-task-row">
            <span class="cu-kind tone-${line.kind.category}">${icon(line.kind.icon, 12)}<span>${line.kind.name}</span></span>
            <span class="cu-task-mid"><b>${esc(def.name)}${tags ? `<em class="cu-mini-tag">${tags}</em>` : ''}</b><small>${esc(pv.targetText)} · ${esc(pv.target || line.kind.target)}${extras ? ` · ${esc(extras)}` : ''} · ${pv.estMin} 分钟</small></span>
            <span class="cu-task-exp num">+${pv.exp}</span>
          </li>`;
        })
        .join('');
      const circuitTag = circuit.enabled
        ? `<span class="cu-cycle circuit">${icon('refresh', 11)} 循环训练 · ${circuit.rounds} 轮 · 轮间休 ${circuit.rest}s</span>`
        : '';
      const open = isToday || dayKeys.length === 1;
      return `<details class="cu-day-fold ${isToday ? 'is-today' : ''} ${circuit.enabled ? 'is-circuit' : ''}" ${open ? 'open' : ''}>
        <summary class="cu-day-sum">
          <span class="cu-day ${isToday ? 'is-today' : ''}">${isManual ? '手动' : WEEK_LONG[Number(key)]}</span>
          ${isManual ? '<span class="cu-day-note">未安排对应星期时手动使用</span>' : ''}
          <span class="cu-day-meta">${info.count} 项 · 约 ${info.min} 分钟</span>
          ${circuitTag}
          ${icon('chevronDown', 15)}
        </summary>
        <ul class="cu-task-list">${tasksHtml}</ul>
      </details>`;
    })
    .join('');

  const cycle = p.cycle && p.cycle.mode !== 'every' ? p.cycle : null;
  const cycleText = cycle
    ? `<span class="cu-cycle">${icon('refresh', 11)} ${CYCLE_MODES[cycle.mode].name}${cycle.mode === 'cycle' ? ` · 每 ${cycle.weeks} 周` : ''}</span>`
    : '';
  const daysHtml = weekdays.length
    ? weekdays.map((d) => `<span class="cu-day ${d === ctx.wd ? 'is-today' : ''}">${WEEK_LONG[d]}</span>`).join('') + cycleText
    : '<span class="cu-day none">未固定排期 · 仅手动使用</span>';
  const scheduleText = weekdays.length ? `每周 ${weekdays.length} 天` : '仅手动使用';
  const cycleNote =
    cycle && !projectActiveOnDate(p, ctx.today)
      ? `<p class="cu-cycle-note">${icon('info', 11)} 当前处于休息周，本周期内不会自动排期（${cycle.mode === 'cycle' ? `每 ${cycle.weeks} 周执行 1 周` : CYCLE_MODES[cycle.mode].desc}）。</p>`
      : '';

  let primaryBtn = '';
  if (active) {
    primaryBtn = `<button type="button" class="cu-act primary" data-action="go-tab" data-tab="tasks">${icon('play', 15)}<span>今日已生效 · 去训练</span>${icon('arrowRight', 14)}</button>`;
  } else if (ctx.dailyDone) {
    primaryBtn = `<button type="button" class="cu-act primary" disabled title="今日已开始训练，可在下一个系统日 06:00 后使用，或设置固定排期">${icon('lock', 14)}<span>今日已开练 · 明日可用</span></button>`;
  } else {
    primaryBtn = `<button type="button" class="cu-act primary" data-action="custom-use-today" data-id="${p.id}">${icon('zap', 15)}<span>应用到今日课表</span></button>`;
  }

  return `<article class="cu-card glass tech-card ${active ? 'is-active' : ''}" data-project="${p.id}">
    <div class="cu-card-head">
      <span class="cu-card-ico">${icon('clipboard', 20)}</span>
      <div class="cu-card-title">
        <div class="cu-card-name"><h3>${esc(p.name)}</h3>${active ? '<em class="cu-badge live">今日生效</em>' : scheduledToday ? '<em class="cu-badge">今日排期</em>' : ''}</div>
        <p>${p.note ? esc(p.note) : '暂无说明'} · ${scheduleText} · 共 ${meta.count} 项 · 约 ${meta.totalMin} 分钟</p>
      </div>
    </div>
    <div class="cu-days">${daysHtml}</div>
    ${cycleNote}
    <div class="cu-week">${dayBlocks}</div>
    <div class="cu-actions">
      ${primaryBtn}
      <button type="button" class="cu-act" data-action="open-custom-editor" data-id="${p.id}">${icon('edit', 14)}<span>编辑</span></button>
      <button type="button" class="cu-act" data-action="open-share-sheet" data-id="${p.id}">${icon('share', 14)}<span>分享码</span></button>
      <button type="button" class="cu-act danger" data-action="delete-custom-project" data-id="${p.id}">${icon('trash', 14)}<span>删除</span></button>
    </div>
  </article>`;
}

function templateMarketHtml() {
  const cards = TEMPLATES.map((t) => {
    const dayText = t.days.length ? t.days.map((d) => WEEK_SHORT[d]).join('/') : '手动';
    return `<article class="tpl-item" data-template="${t.id}">
      <div class="tpl-top"><span class="tpl-ico">${icon(t.circuit?.enabled ? 'refresh' : 'clipboard', 17)}</span><span class="tpl-tag">${t.circuit?.enabled ? `循环 ${t.circuit.rounds} 轮` : `${t.tasks.length} 项`} · ${dayText}</span></div>
      <b>${esc(t.name)}</b>
      <small>${esc(t.note)}</small>
      <button type="button" class="tpl-use" data-action="use-template" data-id="${t.id}">${icon('plus', 13)}<span>使用模板</span></button>
    </article>`;
  }).join('');
  return `<section class="tpl-market glass">
    ${sectionHead('模板市场', '一键加入训练库，可继续编辑或分享', '<span class="sec-tag">TEMPLATE MARKET</span>')}
    <div class="tpl-scroll">${cards}</div>
    <p class="tpl-note">${icon('share', 12)} 模板与自定义项目共用同一套数据格式，也可以通过分享码 / 二维码在朋友之间互相传播。</p>
  </section>`;
}

function renderCustom() {
  const projects = state.customProjects || [];
  const day = ensureDay(state, today);
  const prog = dayProgress(day);
  const dailyDone = dailyTasks(day).some((t) => t.done);
  const wd = weekdayOf(today);
  const scheduled = findScheduledProject(projects, wd, today);
  const ctx = { day, wd, dailyDone, prog, today, scheduledTodayId: scheduled?.id || null };
  const cards = projects.map((p) => customProjectCardHtml(p, ctx)).join('');

  return `<div class="page-inner cu-page">
    <div class="subpage-bar">
      <button type="button" class="back-btn" data-action="back-plan">${icon('chevronLeft', 17)}<span>返回计划</span></button>
      <span class="subpage-crumb">计划 / 高级设置</span>
    </div>
    <div class="page-head">
      <div>
        <span class="eyebrow">ADVANCED SETTINGS</span>
        <h1>自定义训练</h1>
        <p class="page-sub">一周一个项目 · 分享码导入导出 · 周期排期与循环训练</p>
      </div>
      <span class="day-chip custom">${icon('sliders', 14)} ${projects.length} 个项目</span>
    </div>

    <section class="cu-hero glass tech-card">
      <span class="eyebrow">CUSTOM PROTOCOL</span>
      <h2>打造属于你的训练协议</h2>
      <p>一个项目就能编排周一到周日每天的动作：自重、器械、有氧、拉伸自由组合，组数、每组次数、保持秒数、持续时长、休息间隔、强度、负重、部位与动作要点全部可调；每一天还能单独设置循环训练。保存后只需一个分享码就能把整周计划传给朋友。</p>
      <div class="cu-hero-actions">
        <button type="button" class="btn-primary" data-action="open-custom-editor-create">${icon('plus', 16)}<span>新建自定义项目</span></button>
        <button type="button" class="btn-ghost" data-action="open-share-import">${icon('upload', 16)}<span>导入分享码</span></button>
      </div>
      <div class="cu-rules">
        <span>${icon('calendar', 12)} 排期到日自动替换课表</span>
        <span>${icon('alertTriangle', 12)} 未完成按 50% 扣属性</span>
        <span>${icon('refresh', 12)} 每日 ${REFRESH_TEXT} 刷新</span>
      </div>
    </section>

    ${templateMarketHtml()}

    ${
      projects.length
        ? `<section class="cu-list">
            ${sectionHead('我的训练项目', `${projects.length} / ${CUSTOM_LIMITS.maxProjects} 个 · 冲突时以最近更新的项目为准`, '<span class="sec-tag">ROUTINE LIBRARY</span>')}
            ${cards}
          </section>`
        : `<section class="cu-empty glass">
            <span class="cu-empty-ico">${icon('sliders', 30)}</span>
            <b>还没有自定义训练项目</b>
            <p>把教练的计划、健身房器械课表或自己的跑步安排搬进来。保存后可固定到每周几天，也可以随时一键替换今日课表；也可以先从上方模板市场挑一个改一改。</p>
            <div class="cu-empty-actions">
              <button type="button" class="btn-primary" data-action="open-custom-editor-create">${icon('plus', 16)}<span>新建第一个项目</span></button>
              <button type="button" class="btn-ghost" data-action="open-share-import">${icon('upload', 16)}<span>导入分享码</span></button>
            </div>
          </section>`
    }

    <p class="page-foot">${icon('info', 12)} 自定义项目只保存在本机；一个项目包含整周计划，只生成一个压缩分享码（RT2），不包含宿主档案与训练记录</p>
  </div>`;
}

/* ------------------------------ 自定义项目编辑器 ----------------------------- */

function newProjectDraft() {
  return {
    id: '',
    name: '',
    note: '',
    plan: {},
    cycle: { mode: 'every', weeks: 4, startDate: today },
    createdAt: '',
    updatedAt: '',
  };
}

/** 把已有项目（含旧版 days + tasks 数据）整理成编辑器草稿：plan[星期] = { tasks, circuit } */
function normalizeProjectDraft(project) {
  if (!project) return newProjectDraft();
  const clean = sanitizeCustomProject(project);
  const src = clean || project;
  const draft = newProjectDraft();
  draft.id = src.id || '';
  draft.name = src.name || '';
  draft.note = src.note || '';
  draft.createdAt = src.createdAt || '';
  draft.updatedAt = src.updatedAt || '';
  if (src.cycle && typeof src.cycle === 'object') {
    draft.cycle = {
      mode: CYCLE_MODES[src.cycle.mode] ? src.cycle.mode : 'every',
      weeks: clamp(Number(src.cycle.weeks) || 4, CYCLE_WEEKS_MIN, CYCLE_WEEKS_MAX),
      startDate: src.cycle.startDate || today,
    };
  }
  for (const key of [...WEEK_ORDER.map(String), '*']) {
    const entry = key === '*' ? projectManualConfig(src) : projectDayConfig(src, Number(key));
    const raw = src.plan && typeof src.plan === 'object' ? src.plan[key] : null;
    const tasks = entry?.tasks || (raw && Array.isArray(raw.tasks) ? raw.tasks : null);
    if (!Array.isArray(tasks) || !tasks.length) continue;
    const circuit = (raw && raw.circuit) || entry?.circuit || {};
    draft.plan[key] = {
      tasks: JSON.parse(JSON.stringify(tasks)),
      circuit: {
        enabled: Boolean(circuit.enabled),
        rounds: clamp(Number(circuit.rounds) || 3, CIRCUIT_LIMITS.roundsMin, CIRCUIT_LIMITS.roundsMax),
        rest: clamp(Number(circuit.rest) || 60, CIRCUIT_LIMITS.restMin, CIRCUIT_LIMITS.restMax),
      },
    };
  }
  return draft;
}

function defaultCircuit() {
  return { enabled: false, rounds: 3, rest: 60 };
}

function editorEntry(ed, key = ed?.activeDay) {
  const entry = ed?.draft?.plan?.[key];
  if (entry && Array.isArray(entry.tasks)) {
    if (!entry.circuit) entry.circuit = defaultCircuit();
    return entry;
  }
  return null;
}

function ensureEditorEntry(ed, key = ed.activeDay) {
  const plan = ed.draft.plan || (ed.draft.plan = {});
  let entry = plan[key];
  if (!entry || typeof entry !== 'object') {
    entry = plan[key] = { tasks: [], circuit: defaultCircuit() };
  }
  if (!Array.isArray(entry.tasks)) entry.tasks = [];
  if (!entry.circuit) entry.circuit = defaultCircuit();
  entry.circuit.enabled = Boolean(entry.circuit.enabled);
  entry.circuit.rounds = clamp(Number(entry.circuit.rounds) || 3, CIRCUIT_LIMITS.roundsMin, CIRCUIT_LIMITS.roundsMax);
  entry.circuit.rest = clamp(Number(entry.circuit.rest) || 60, CIRCUIT_LIMITS.restMin, CIRCUIT_LIMITS.restMax);
  return entry;
}

function draftPlanSummary(draft) {
  const plan = draft?.plan || {};
  const weekdays = WEEK_ORDER.filter((dw) => plan[String(dw)]?.tasks?.length);
  const manual = plan['*']?.tasks?.length || 0;
  const count = weekdays.reduce((sum, dw) => sum + plan[String(dw)].tasks.length, 0) + manual;
  return { weekdays, manual, count };
}

function openCustomEditor(project) {
  const draft = normalizeProjectDraft(project);
  const wdKey = String(weekdayOf(today));
  let activeDay = wdKey;
  if (!draft.plan[wdKey]?.tasks?.length) {
    const first = [...WEEK_ORDER.map(String), '*'].find((k) => draft.plan[k]?.tasks?.length);
    if (first) activeDay = first;
  }
  ui.editor = {
    draft,
    isNew: !project,
    activeDay,
    openId: null,
    dirty: false,
  };
  if (ui.sheet) {
    ui.sheet = null;
    renderSheet();
  }
  renderEditor(false);
  AudioFX.play('tap');
  AudioFX.haptic(8);
}

function closeEditor() {
  ui.editor = null;
  renderEditor(false);
}

function editorPreviewHtml(def, entry = null) {
  const current = entry || editorEntry(ui.editor) || { circuit: defaultCircuit() };
  const circuit = current.circuit || defaultCircuit();
  const effective = effectiveCustomTaskDef({ ...def, name: def.name || '未命名项目' }, { circuit });
  const pv = customTaskPreview(effective, state.user.level);
  if (!pv) return '';
  const kind = CUSTOM_KINDS[pv.def.kind];
  const fit = FITNESS_LEVELS[state.user.level] || FITNESS_LEVELS.beginner;
  const prog = def.progression && def.progression !== 'flat' ? CUSTOM_PROGRESSION[def.progression] : null;
  const notes = [
    prog && def.mode === 'reps' ? `次数递变：${prog.name}` : '',
    circuit.enabled && def.mode !== 'duration' ? `循环训练：${circuit.rounds} 轮 · 轮间休 ${circuit.rest}s` : '',
    def.superset && !circuit.enabled ? `超级组：与下一项交替` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return `<div class="ce-pv-top">
      <span class="ce-pv-label">${icon('sparkles', 12)} 系统预估</span>
      <span class="ce-pv-main">${esc(pv.targetText)} · 约 ${pv.estMin} 分钟</span>
    </div>
    <div class="ce-pv-chips">${rewardChips(pv.rewards, 4)}<span class="chip exp-chip"><i class="chip-dot"></i>+${pv.exp} EXP</span></div>
    <p class="ce-pv-note">${kind.name} · ${CUSTOM_INTENSITIES[pv.def.intensity].name}强度 · 按当前体能「${fit.name}」系数 ×${fit.rewardMul} 估算，实际以完成为准${notes ? ` · ${notes}` : ''}</p>`;
}

function editorTaskHtml(def, index, total, entry = null) {
  const open = ui.editor.openId === def.id;
  const current = entry || editorEntry(ui.editor) || { circuit: defaultCircuit() };
  const circuit = current.circuit || defaultCircuit();
  const info = customTaskLine(def, { circuit });
  const kind = CUSTOM_KINDS[def.kind];
  const tid = def.id;
  const circuitOn = Boolean(circuit.enabled);
  const progression = def.progression || 'flat';
  const numField = (label, field, value, min, max, unit) => `<label class="ce-num">
      <span>${label}</span>
      <span class="ce-input-wrap"><input type="number" inputmode="numeric" step="1" min="${min}" max="${max}" value="${value == null ? '' : esc(value)}" data-cfield="${field}" data-tid="${tid}" aria-label="${label}"><em>${unit}</em></span>
    </label>`;

  let fieldsHtml = '';
  if (def.mode === 'reps') {
    fieldsHtml = `<div class="ce-num-grid">
        ${numField('组数', 'sets', def.sets, CUSTOM_LIMITS.setsMin, CUSTOM_LIMITS.setsMax, '组')}
        ${numField('每组次数', 'reps', def.reps, CUSTOM_LIMITS.repsMin, CUSTOM_LIMITS.repsMax, '次')}
        ${numField('组间休息', 'rest', def.rest, CUSTOM_LIMITS.restMin, CUSTOM_LIMITS.restMax, '秒')}
      </div>
      <div class="ce-switch-row">
        <div><b>每侧分别计数</b><small>单侧动作（如箭步蹲、单臂划船）开启后，左右各完成一组</small></div>
        <button type="button" class="switch ${def.perSide ? 'on' : ''}" role="switch" aria-checked="${def.perSide}" aria-label="每侧分别计数" data-action="ce-task-set" data-tid="${tid}" data-field="perSide" data-value="${def.perSide ? '0' : '1'}"><i></i></button>
      </div>`;
  } else if (def.mode === 'hold') {
    fieldsHtml = `<div class="ce-num-grid">
        ${numField('组数', 'sets', def.sets, CUSTOM_LIMITS.setsMin, CUSTOM_LIMITS.setsMax, '组')}
        ${numField('每组保持', 'secs', def.secs, CUSTOM_LIMITS.secsMin, CUSTOM_LIMITS.secsMax, '秒')}
        ${numField('组间休息', 'rest', def.rest, CUSTOM_LIMITS.restMin, CUSTOM_LIMITS.restMax, '秒')}
      </div>
      <p class="ce-hint">${icon('info', 12)} 静力保持模式：每组倒计时结束自动进入休息，可暂停与重置本组。</p>`;
  } else {
    fieldsHtml = `<div class="ce-num-grid one">
        ${numField('持续时长', 'minutes', def.minutes, CUSTOM_LIMITS.minutesMin, CUSTOM_LIMITS.minutesMax, '分钟')}
      </div>
      <p class="ce-hint">${icon('info', 12)} 持续计时模式：中途可暂停、保存退出，计时不会丢失。</p>`;
  }

  const equipChips =
    def.kind === 'equipment'
      ? ['哑铃', '杠铃', '壶铃', '弹力带', '拉力器', '固定器械']
      : def.kind === 'cardio'
        ? ['跑步机', '动感单车', '划船机', '椭圆机', '跳绳', '户外']
        : [];
  const loadLabels = {
    bodyweight: ['附加负重 / 难度', '如：负重 5kg / 单臂进阶'],
    equipment: ['负重 / 阻力', '如：8kg / 中等阻力'],
    cardio: ['坡度 / 阻力 / 配速', '如：坡度 6% / 配速 6:00'],
    stretch: ['辅助工具 / 难度', '如：瑜伽砖 / 深度拉伸'],
  };

  const kindBtns = CUSTOM_KIND_ORDER.map(
    (k) => `<button type="button" class="ce-kind ${def.kind === k ? 'sel' : ''}" data-action="ce-task-set" data-tid="${tid}" data-field="kind" data-value="${k}" aria-pressed="${def.kind === k}">
      ${icon(CUSTOM_KINDS[k].icon, 17)}<span>${CUSTOM_KINDS[k].name}</span>
    </button>`,
  ).join('');

  const modeBtns = CUSTOM_MODE_ORDER.map(
    (m) => `<button type="button" class="seg-btn ${def.mode === m ? 'sel' : ''}" data-action="ce-task-set" data-tid="${tid}" data-field="mode" data-value="${m}" aria-pressed="${def.mode === m}">${CUSTOM_MODES[m].name}</button>`,
  ).join('');

  const intensityBtns = CUSTOM_INTENSITY_ORDER.map(
    (i) => `<button type="button" class="seg-btn ${def.intensity === i ? 'sel' : ''}" data-action="ce-task-set" data-tid="${tid}" data-field="intensity" data-value="${i}" aria-pressed="${def.intensity === i}">${CUSTOM_INTENSITIES[i].name}</button>`,
  ).join('');

  const focusBtns = ['auto', ...ATTR_ORDER]
    .map((f) => {
      const label = f === 'auto' ? '自动' : ATTRS[f].name;
      const tone = f === 'auto' ? 'gold' : ATTRS[f].tone;
      return `<button type="button" class="ce-focus tone-${tone} ${def.focus === f ? 'sel' : ''}" data-action="ce-task-set" data-tid="${tid}" data-field="focus" data-value="${f}" aria-pressed="${def.focus === f}"><i></i>${label}</button>`;
    })
    .join('');

  const progressionBtns = CUSTOM_PROGRESSION_ORDER.map(
    (p) =>
      `<button type="button" class="seg-btn ${progression === p ? 'sel' : ''}" data-action="ce-task-set" data-tid="${tid}" data-field="progression" data-value="${p}" aria-pressed="${progression === p}">${CUSTOM_PROGRESSION[p].name}</button>`,
  ).join('');
  const progressionHtml =
    def.mode === 'reps'
      ? `<div class="ed-field">
          <span>次数递变 <small>组间递减 / 递增</small></span>
          <div class="seg seg-3">${progressionBtns}</div>
          <p class="ce-hint">${CUSTOM_PROGRESSION[progression].desc}</p>
        </div>`
      : '';
  const supersetHtml =
    def.mode !== 'duration'
      ? `<div class="ce-switch-row ${circuitOn ? 'is-disabled' : ''}">
          <div><b>超级组</b><small>${circuitOn ? '循环训练开启时，所有训练项目自动按轮次循环，无需单独设置超级组。' : index === total - 1 ? '最后一个训练项目无法与下一项组成超级组，可先添加新项目或上移。' : '与下一个训练项目组成超级组：训练时完成本项一组后切换到搭档动作交替进行。'}</small></div>
          <button type="button" class="switch ${def.superset && !circuitOn ? 'on' : ''}" role="switch" aria-checked="${Boolean(def.superset) && !circuitOn}" aria-label="超级组" data-action="ce-task-set" data-tid="${tid}" data-field="superset" data-value="${def.superset ? '0' : '1'}" ${circuitOn || index === total - 1 ? 'disabled' : ''}><i></i></button>
        </div>`
      : '';

  return `<div class="ce-item ${open ? 'open' : ''}" data-tid="${tid}">
    <div class="ce-item-head">
      <button type="button" class="ce-item-toggle" data-action="ce-toggle-task" data-tid="${tid}" aria-expanded="${open}">
        <span class="ce-idx num">${String(index + 1).padStart(2, '0')}</span>
        <span class="ce-item-mid">
          <b>${esc(def.name || '未命名训练项目')}</b>
          <small>${esc(info.text || '填写参数后自动生成预估')}</small>
        </span>
        ${icon(open ? 'chevronUp' : 'chevronDown', 16)}
      </button>
      <button type="button" class="ce-mini-del" data-action="ce-del-task" data-tid="${tid}" aria-label="删除这个训练项目">${icon('trash', 15)}</button>
    </div>
    ${
      open
        ? `<div class="ce-form">
            <label class="ed-field">
              <span>训练项目名称 <em>*</em></span>
              <input class="text-input" type="text" maxlength="${CUSTOM_LIMITS.taskName}" value="${esc(def.name)}" placeholder="${esc(kind.placeholder)}" data-cfield="name" data-tid="${tid}" autocomplete="off">
            </label>

            <div class="ed-field">
              <span>训练类型</span>
              <div class="ce-kind-grid">${kindBtns}</div>
              <p class="ce-hint">${kind.desc} · 默认侧重 ${kind.attrs.map((a) => ATTRS[a].name).join('、')}${kind.third ? `、${ATTRS[kind.third].name}` : ''}</p>
            </div>

            <div class="ed-field">
              <span>训练模式</span>
              <div class="seg seg-3">${modeBtns}</div>
              <p class="ce-hint">${CUSTOM_MODES[def.mode].desc}</p>
            </div>

            ${fieldsHtml}
            ${progressionHtml}

            <div class="ed-field">
              <span>训练强度</span>
              <div class="seg seg-3">${intensityBtns}</div>
              <p class="ce-hint">${CUSTOM_INTENSITIES[def.intensity].desc} · 奖励与经验系数 ×${CUSTOM_INTENSITIES[def.intensity].mul}</p>
            </div>

            ${supersetHtml}

            ${
              def.kind === 'equipment' || def.kind === 'cardio'
                ? `<div class="ed-field">
                    <span>${def.kind === 'equipment' ? '器械名称' : '设备 / 场景'} <small>可自定义输入</small></span>
                    <input class="text-input" type="text" maxlength="${CUSTOM_LIMITS.equipment}" value="${esc(def.equipment)}" placeholder="${def.kind === 'equipment' ? '如：哑铃 / 龙门架' : '如：跑步机 / 户外'}" data-cfield="equipment" data-tid="${tid}" autocomplete="off">
                    <div class="ce-suggest">${equipChips.map((name) => `<button type="button" class="ce-suggest-chip ${def.equipment === name ? 'sel' : ''}" data-action="ce-task-set" data-tid="${tid}" data-field="equipment" data-value="${name}">${name}</button>`).join('')}</div>
                  </div>`
                : ''
            }

            <div class="ce-two">
              <label class="ed-field">
                <span>${loadLabels[def.kind][0]} <small>选填</small></span>
                <input class="text-input" type="text" maxlength="${CUSTOM_LIMITS.load}" value="${esc(def.load)}" placeholder="${loadLabels[def.kind][1]}" data-cfield="load" data-tid="${tid}" autocomplete="off">
              </label>
              <label class="ed-field">
                <span>锻炼部位 <small>选填</small></span>
                <input class="text-input" type="text" maxlength="${CUSTOM_LIMITS.target}" value="${esc(def.target)}" placeholder="${esc(kind.target)}" data-cfield="target" data-tid="${tid}" autocomplete="off">
              </label>
            </div>

            <div class="ed-field">
              <span>成长侧重 <small>决定主要提升哪项属性</small></span>
              <div class="ce-focus-grid">${focusBtns}</div>
            </div>

            <label class="ed-field">
              <span>动作要点 <small>选填 · 每行一条，最多 ${CUSTOM_LIMITS.cueCount} 条</small></span>
              <textarea class="text-input ce-textarea" rows="3" maxlength="${CUSTOM_LIMITS.cueLen * CUSTOM_LIMITS.cueCount}" placeholder="每行一条，例如：&#10;沉肩收紧核心，肘部贴近身体&#10;推起时呼气，下放时控制速度" data-cfield="cues" data-tid="${tid}">${esc(def.cues.join('\n'))}</textarea>
            </label>

            <div class="ce-preview" id="ce-preview-${tid}">${editorPreviewHtml(def, current)}</div>

            <div class="ce-item-foot">
              <button type="button" class="ce-foot-btn" data-action="ce-move-task" data-tid="${tid}" data-dir="-1" ${index === 0 ? 'disabled' : ''}>${icon('arrowUp', 14)}<span>上移</span></button>
              <button type="button" class="ce-foot-btn" data-action="ce-move-task" data-tid="${tid}" data-dir="1" ${index === total - 1 ? 'disabled' : ''}>${icon('arrowDown', 14)}<span>下移</span></button>
              <button type="button" class="ce-foot-btn danger" data-action="ce-del-task" data-tid="${tid}">${icon('trash', 14)}<span>删除</span></button>
            </div>
          </div>`
        : ''
    }
  </div>`;
}

function renderEditor(preserveScroll = true) {
  const root = document.getElementById('editor-root');
  if (!root) return;
  const ed = ui.editor;
  if (!ed) {
    root.innerHTML = '';
    return;
  }
  const prevScroll = preserveScroll ? root.querySelector('.ed-body')?.scrollTop || 0 : 0;
  const d = ed.draft;
  if (!d.plan || typeof d.plan !== 'object') d.plan = {};
  const wd = weekdayOf(today);
  const day = ensureDay(state, today);
  const startedToday = dailyTasks(day).some((t) => t.done);

  if (!ed.activeDay || (ed.activeDay !== '*' && !/^[0-6]$/.test(String(ed.activeDay)))) ed.activeDay = String(wd);
  const key = ed.activeDay;
  const isManual = key === '*';
  const entry = editorEntry(ed, key);
  const tasks = entry?.tasks || [];
  const cir = entry?.circuit || defaultCircuit();
  const summary = draftPlanSummary(d);

  const weekTabs = WEEK_ORDER.map((dw) => {
    const k = String(dw);
    const n = d.plan[k]?.tasks?.length || 0;
    return `<button type="button" class="dow-btn day-tab ${key === k ? 'on' : ''} ${n ? 'has-tasks' : ''}" data-action="ce-proj-day" data-day="${k}" aria-pressed="${key === k}">
      <span class="day-tab-name">${WEEK_SHORT[dw]}</span>${dw === wd ? '<em class="day-tab-today">今</em>' : ''}${n ? `<b class="day-tab-count num">${n}</b>` : ''}
    </button>`;
  }).join('');

  const todayEntry = d.plan[String(wd)];
  const hasToday = Boolean(todayEntry?.tasks?.length);
  let dayHint = '';
  if (hasToday) {
    dayHint = startedToday
      ? `今日（${WEEK_LONG[wd]}）已开始训练：保存后今日课表不变，下一个系统日 ${REFRESH_TEXT} 起按本项目生成。`
      : `今日（${WEEK_LONG[wd]}）已安排训练：保存后今日课表将立即按本项目生成，已加入的加练会保留。`;
  } else if (summary.count) {
    dayHint = `今日（${WEEK_LONG[wd]}）没有安排训练：保存后不会改动今日课表，到下一个排期日 ${REFRESH_TEXT} 自动生效。`;
  } else {
    dayHint = '还没有安排任何星期的训练：仅保存到训练库，可随时在自定义训练页点「应用到今日课表」。';
  }

  const scheduleChips = WEEK_ORDER.map((dw) => {
    const n = d.plan[String(dw)]?.tasks?.length || 0;
    return `<span class="cu-day ${n ? '' : 'none'} ${dw === wd ? 'is-today' : ''}">${WEEK_SHORT[dw]}${n ? `·${n}` : ''}</span>`;
  }).join('');

  const cyc = d.cycle || { mode: 'every', weeks: 4, startDate: today };
  const cycleBtns = CYCLE_ORDER.map(
    (m) =>
      `<button type="button" class="seg-btn ${cyc.mode === m ? 'sel' : ''}" data-action="ce-proj-set" data-field="cycleMode" data-value="${m}" aria-pressed="${cyc.mode === m}">${CYCLE_MODES[m].name}</button>`,
  ).join('');
  const cycleField = `<div class="ed-field">
        <span>排期周期 <small>每周 / 单周 / 双周 / 循环 N 周${summary.weekdays.length ? '' : ' · 安排动作后生效'}</small></span>
        <div class="seg seg-4">${cycleBtns}</div>
        <p class="ce-hint">${icon('info', 12)} ${CYCLE_MODES[cyc.mode].desc}${cyc.mode !== 'every' ? ` · 以 ${cyc.startDate || today} 所在周为第 1 周` : ''}</p>
        ${
          cyc.mode === 'cycle'
            ? `<div class="ce-num-grid one"><label class="ce-num"><span>循环周期</span><span class="ce-input-wrap"><input type="number" inputmode="numeric" step="1" min="${CYCLE_WEEKS_MIN}" max="${CYCLE_WEEKS_MAX}" value="${cyc.weeks}" data-pnum="cycleWeeks" aria-label="循环周期"><em>周</em></span></label></div>`
            : ''
        }
      </div>`;

  const dayTitle = isManual ? '手动动作组' : `${WEEK_LONG[Number(key)]}课表`;
  const dayIntro = isManual
    ? '未安排对应星期时，点「应用到今日课表」会使用这里的动作'
    : `${tasks.length ? `已安排 ${tasks.length} 个训练动作` : '本日暂无训练动作（休息日）'}${cir.enabled && tasks.length ? ` · 循环训练 ${cir.rounds} 轮` : ''}${Number(key) === wd ? ' · 今天' : ''}`;

  const circuitField = `<div class="ed-field ce-day-circuit">
      <span>本日训练结构 <small>${isManual ? '手动动作组' : `${WEEK_LONG[Number(key)]}课表`} · 循环训练（超级组）</small></span>
      <div class="ce-switch-row">
        <div><b>循环训练</b><small>开启后本日所有动作组成一个循环：每个动作做 1 组算一轮，按轮数循环，轮间统一休息；动作的组数与组间休息会被循环参数覆盖。</small></div>
        <button type="button" class="switch ${cir.enabled ? 'on' : ''}" role="switch" aria-checked="${cir.enabled}" aria-label="循环训练" data-action="ce-proj-set" data-field="circuitEnabled" data-value="${cir.enabled ? '0' : '1'}"><i></i></button>
      </div>
      ${
        cir.enabled
          ? `<div class="ce-num-grid two">
              <label class="ce-num"><span>循环轮数</span><span class="ce-input-wrap"><input type="number" inputmode="numeric" step="1" min="${CIRCUIT_LIMITS.roundsMin}" max="${CIRCUIT_LIMITS.roundsMax}" value="${cir.rounds}" data-pnum="circuitRounds" aria-label="循环轮数"><em>轮</em></span></label>
              <label class="ce-num"><span>轮间休息</span><span class="ce-input-wrap"><input type="number" inputmode="numeric" step="1" min="${CIRCUIT_LIMITS.restMin}" max="${CIRCUIT_LIMITS.restMax}" value="${cir.rest}" data-pnum="circuitRest" aria-label="轮间休息"><em>秒</em></span></label>
            </div>`
          : ''
      }
    </div>`;

  const takeovers = [];
  for (const dw of summary.weekdays) {
    const owner = findScheduledProject((state.customProjects || []).filter((p) => p.id !== d.id), dw);
    if (owner) takeovers.push(`${WEEK_LONG[dw]} 原为「${owner.name}」`);
  }

  const tasksHtml = tasks.map((def, i) => editorTaskHtml(def, i, tasks.length, { circuit: cir })).join('');

  root.innerHTML = `<div class="editor-layer">
    <section class="editor-screen" role="dialog" aria-modal="true" aria-label="${ed.isNew ? '新建自定义项目' : '编辑自定义项目'}">
      <div class="ed-top">
        <button type="button" class="icon-btn" data-action="ce-close" aria-label="关闭编辑器">${icon('x', 19)}</button>
        <div class="ed-top-mid">
          <span class="eyebrow">ROUTINE BUILDER</span>
          <h2>${ed.isNew ? '新建自定义项目' : '编辑自定义项目'}</h2>
        </div>
        <button type="button" class="ed-top-save" data-action="ce-save">保存</button>
      </div>
      <div class="ed-body">
        <div class="ed-card glass">
          <div class="ed-card-title">${icon('edit', 15)}<b>项目信息</b></div>
          <label class="ed-field">
            <span>项目名称 <em>*</em></span>
            <input class="text-input" id="ce-name" type="text" maxlength="${CUSTOM_LIMITS.projectName}" value="${esc(d.name)}" placeholder="如：五分化增肌周计划 / 宿舍哑铃增肌" data-pfield="name" autocomplete="off">
          </label>
          <label class="ed-field">
            <span>项目说明 <small>选填</small></span>
            <input class="text-input" type="text" maxlength="${CUSTOM_LIMITS.projectNote}" value="${esc(d.note)}" placeholder="如：周一三五练上肢与核心，每次约 30 分钟" data-pfield="note" autocomplete="off">
          </label>
          <div class="ed-field">
            <span>固定排期 <small>一个项目编排一整周 · 有动作的星期会自动替换系统课表</small></span>
            <div class="cu-days ed-week-chips">${scheduleChips}${summary.manual ? `<span class="cu-day">手动·${summary.manual}</span>` : ''}</div>
            <p class="ce-hint">${icon('info', 12)} ${dayHint}</p>
            ${takeovers.length ? `<p class="ce-hint warn">${icon('alertTriangle', 12)} 保存后将接管：${takeovers.map((t) => esc(t)).join('；')}</p>` : ''}
          </div>
          ${cycleField}
        </div>

        <div class="ed-day-card glass">
          <div class="ed-card-title">${icon('calendar', 15)}<b>周计划</b><small>共 ${summary.count} 个动作 · 切换星期分别编排</small></div>
          <div class="dow-row day-tabs">${weekTabs}</div>
          <div class="day-plan-head">
            <div class="day-plan-title">
              <span><b>${dayTitle}</b>${key === String(wd) ? '<em class="day-today-tag">今天</em>' : ''}</span>
              <small>${dayIntro}</small>
            </div>
            <div class="day-plan-tools">
              <button type="button" class="day-tool ${isManual ? 'on' : ''}" data-action="ce-proj-day" data-day="*" aria-pressed="${isManual}">${icon('sliders', 13)}<span>手动${summary.manual ? ` ${summary.manual}` : ''}</span></button>
              ${tasks.length ? `<button type="button" class="day-tool danger" data-action="ce-clear-day">${icon('trash', 13)}<span>清空本日</span></button>` : ''}
            </div>
          </div>
          ${circuitField}
        </div>

        <div class="ed-sec-head">
          <div><b>${isManual ? '手动动作' : `${WEEK_LONG[Number(key)]}训练动作`}</b><small>${tasks.length} / ${CUSTOM_LIMITS.maxTasks} 个 · 顺序即训练顺序${summary.weekdays.length ? ` · 全周共 ${summary.count} 个动作` : ''}</small></div>
          <button type="button" class="btn-ghost btn-sm" data-action="ce-add-task">${icon('plus', 15)}<span>添加动作</span></button>
        </div>

        <div class="ce-list">
          ${tasksHtml || `<div class="ce-empty glass"><span>${icon('dumbbell', 24)}</span><b>${isManual ? '还没有手动动作' : `${WEEK_LONG[Number(key)]}还没有训练动作`}</b><p>点击「添加动作」，把动作加入${isManual ? '手动动作组' : `${WEEK_LONG[Number(key)]}（${Number(key) === wd ? '今天' : '这一天'}）`}；切换上方星期标签可以分别编排一周里的每一天。</p></div>`}
        </div>

        ${
          tasks.length < CUSTOM_LIMITS.maxTasks
            ? `<button type="button" class="ce-add-big" data-action="ce-add-task">${icon('plus', 18)}<span>添加训练动作</span><small>${isManual ? '手动动作组' : WEEK_LONG[Number(key)]} · 自重 · 器械 · 有氧 · 拉伸</small></button>`
            : `<p class="ce-limit">${icon('info', 12)} ${isManual ? '手动动作组' : WEEK_LONG[Number(key)]}最多 ${CUSTOM_LIMITS.maxTasks} 个训练动作</p>`
        }
      </div>
      <div class="ed-foot">
        <button type="button" class="btn-ghost" data-action="ce-close">取消</button>
        <button type="button" class="btn-primary btn-lg" data-action="ce-save">${icon('check', 17)}<span>保存项目</span></button>
      </div>
    </section>
  </div>`;

  const body = root.querySelector('.ed-body');
  if (body) body.scrollTop = preserveScroll ? prevScroll : 0;
}

function updateEditorPreview(tid) {
  const ed = ui.editor;
  if (!ed) return;
  const entry = editorEntry(ed);
  const def = entry?.tasks.find((t) => t.id === tid);
  const box = document.getElementById(`ce-preview-${tid}`);
  if (!def || !box) return;
  box.innerHTML = editorPreviewHtml(def, entry);
}

/* --------------------------------- 分享码 UI -------------------------------- */

function qrSvgHtml(text) {
  const build = (level) => {
    const qr = qrcode(0, level);
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({
      cellSize: 3,
      margin: 12,
      scalable: true,
      alt: { text: '自定义训练项目分享二维码' },
    });
  };
  try {
    return build('M');
  } catch {
    try {
      return build('L');
    } catch {
      return '';
    }
  }
}

function shareSheet(s) {
  const project = (state.customProjects || []).find((p) => p.id === s.projectId);
  if (!project) return { eyebrow: 'SHARE ROUTINE', title: '分享自定义项目', body: '<div class="sheet-empty"><b>项目已不存在</b><button type="button" class="btn-primary btn-block" data-action="close-sheet">知道了</button></div>' };
  const includeCues = Boolean(s.includeCues);
  const code = s.code || '';
  const QR_MAX_CHARS = 1200;
  const qrHtml = code && code.length <= QR_MAX_CHARS ? qrSvgHtml(code) : '';
  const weekdays = projectWeekdays(project);
  const total = projectTotalTasks(project);
  return {
    eyebrow: 'SHARE ROUTINE',
    title: '分享自定义项目',
    body: `<p class="sheet-intro">「${esc(project.name)}」包含 ${weekdays.length ? `每周 ${weekdays.length} 天` : '手动使用'} · 共 ${total} 个动作，只生成 <b>1</b> 个 <code>RT2.</code> 压缩分享码：同一份配置永远得到同一个码，不加密，也不包含宿主档案与训练记录。</p>
      <div class="share-opt-row">
        <div><b>包含动作要点</b><small>${includeCues ? '已包含你填写的动作要点，分享码会明显变长' : '默认不含动作要点，分享码更短；导入后自动使用系统通用要点'}</small></div>
        <button type="button" class="switch ${includeCues ? 'on' : ''}" role="switch" aria-checked="${includeCues}" aria-label="包含动作要点" data-action="share-toggle-cues"><i></i></button>
      </div>
      ${
        qrHtml
          ? `<div class="qr-box">${qrHtml}</div>
             <p class="qr-hint">${icon('qr', 12)} 对方用手机扫码即可复制分享码，或直接在「自定义训练 → 导入分享码」粘贴。</p>`
          : `<div class="qr-fallback">${icon('info', 16)}<span>${code.length > QR_MAX_CHARS ? `分享码约 ${code.length} 字符，较长不便扫码，请直接复制下方文字分享码发送给对方${includeCues ? '；关闭「包含动作要点」可明显缩短' : ''}。` : '暂时无法生成二维码，请直接复制下方文字分享码发送给对方。'}</span></div>`
      }
      <div class="share-code-label"><span>分享码</span><small class="num">${code.length} 字符</small></div>
      <textarea class="text-input share-code-text" id="share-code-text" readonly rows="4" aria-label="分享码">${esc(code)}</textarea>
      <button type="button" class="btn-primary btn-block btn-lg share-copy-btn" data-action="copy-share-code">${icon('copy', 17)}<span>复制分享码</span></button>
      <p class="sheet-note">${icon('shield', 13)} 分享码仅包含这一个自定义项目的周计划（名称、说明、各天动作参数、循环与周期设置${includeCues ? '、动作要点' : ''}），经过本地压缩与校验，不经任何服务器；旧版 <code>RTX1.</code> 分享码也仍然可以导入。</p>`,
  };
}

function shareImportSheet(s) {
  return {
    eyebrow: 'IMPORT SHARE CODE',
    title: '导入分享码',
    body: `<p class="sheet-intro">粘贴以 <code>RT2.</code> 开头的压缩分享码（也兼容旧版 <code>RTX1.</code> 码）。系统会在本地解压并校验格式、校验和与内容，导入为一个全新的自定义项目，并打开编辑器供你继续修改。</p>
      <textarea class="text-input share-import-text" id="share-import-text" rows="5" placeholder="在此粘贴分享码…" spellcheck="false" autocomplete="off" aria-label="分享码">${esc(s.draft || '')}</textarea>
      ${s.error ? `<p class="share-error" role="alert">${icon('alertTriangle', 13)}<span>${esc(s.error)}</span></p>` : ''}
      <button type="button" class="btn-primary btn-block btn-lg" data-action="confirm-import-share">${icon('download', 17)}<span>校验并导入</span></button>
      <p class="sheet-note">${icon('info', 13)} 导入不会立刻替换今日课表：一个项目包含整周安排，可编辑后保存，或在项目卡片上点「应用到今日课表」。</p>`,
  };
}

/* --------------------------------- 训练浮层 -------------------------------- */

async function acquireWakeLock() {
  if (wakeLock) return;
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') {
      const lock = await navigator.wakeLock.request('screen');
      wakeLock = lock;
      lock.addEventListener?.('release', () => {
        if (wakeLock === lock) wakeLock = null;
      });
    }
  } catch {
    /* 部分浏览器不支持或电量过低时会拒绝，忽略即可 */
  }
}

function releaseWakeLock() {
  const lock = wakeLock;
  wakeLock = null;
  try {
    lock?.release?.();
  } catch {
    /* ignore */
  }
}

function getTrainingTask(t = ui.training) {
  if (!t) return null;
  return state?.days?.[t.date]?.tasks?.find((x) => x.uid === t.uid) || null;
}

function getDurationElapsed(t, task, now) {
  const total = task.minutes * 60000;
  if (t.endsAt != null) return clamp(total - (t.endsAt - now), 0, total);
  return clamp(t.elapsedBaseMs || 0, 0, total);
}

function trainingPhase(t, task, now) {
  if (t.mode === 'reps') {
    if (t.setDone >= task.sets) return 'finished';
    if (t.restEndsAt) return 'rest';
    return 'ready';
  }
  if (t.mode === 'hold') {
    if (t.setDone >= task.sets) return 'finished';
    if (t.endsAt != null) return 'running';
    if (t.pausedRemainingMs != null) return 'paused';
    if (t.restEndsAt) return 'rest';
    return 'ready';
  }
  const total = task.minutes * 60000;
  const elapsed = getDurationElapsed(t, task, now);
  if (elapsed >= total) return 'finished';
  if (t.endsAt != null) return 'running';
  if (elapsed > 0) return 'paused';
  return 'ready';
}

function openTraining(uid) {
  if (ui.training) return;
  const day = ensureDay(state, today);
  const task = day.tasks.find((t) => t.uid === uid);
  if (!task || task.done) return;
  ui.training = {
    date: today,
    uid,
    mode: task.mode,
    setDone: task.setsDone || 0,
    restEndsAt: null,
    endsAt: null,
    pausedRemainingMs: null,
    pendingSwitch: null,
    elapsedBaseMs:
      task.mode === 'duration' ? clamp(task.elapsedMs || 0, 0, (task.minutes || 0) * 60000) : 0,
  };
  if (ui.sheet) {
    ui.sheet = null;
    renderSheet();
  }
  renderTraining(false);
  acquireWakeLock();
  AudioFX.play('tap');
  AudioFX.haptic(8);
}

/** 切换训练浮层到同一日课表中的另一个任务（超级组搭档 / 循环训练下一站） */
function switchTrainingTask(uid) {
  const t = ui.training;
  if (!t || !uid || uid === t.uid) return false;
  const next = findDayTaskByUid(uid, t.date);
  if (!next || next.done) return false;
  t.uid = next.uid;
  t.mode = next.mode;
  t.setDone = next.setsDone || 0;
  t.restEndsAt = null;
  t.endsAt = null;
  t.pausedRemainingMs = null;
  t.pendingSwitch = null;
  t.elapsedBaseMs =
    next.mode === 'duration' ? clamp(next.elapsedMs || 0, 0, (next.minutes || 0) * 60000) : 0;
  persist();
  renderTraining(true);
  AudioFX.play('tap');
  AudioFX.haptic(8);
  return true;
}

function findDayTaskByUid(uid, date = ui.training?.date || today) {
  return state.days?.[date]?.tasks?.find((x) => x.uid === uid) || null;
}

function taskNeedsSets(task) {
  return Boolean(task) && !task.done && (task.mode === 'duration' || (task.setsDone || 0) < (task.sets || 0));
}

/** 循环训练：按站点顺序找到下一个仍需完成的任务 */
function nextCircuitStation(task, date = ui.training?.date || today) {
  if (!task?.circuitId) return null;
  const day = state.days?.[date];
  if (!day) return null;
  const size = task.circuitSize || day.tasks.filter((x) => x.circuitId === task.circuitId).length;
  let cur = task;
  for (let i = 0; i < size; i += 1) {
    const nx = day.tasks.find((x) => x.uid === cur.circuitNextUid);
    if (!nx || !nx.circuitId) return null;
    if (taskNeedsSets(nx)) return nx;
    cur = nx;
  }
  return null;
}

/** 超级组搭档（未完成且还有剩余组数） */
function supersetPartner(task, date = ui.training?.date || today) {
  if (!task?.supersetId || !task.supersetWithUid) return null;
  const p = findDayTaskByUid(task.supersetWithUid, date);
  return taskNeedsSets(p) ? p : null;
}

/** 休息结束后将要切换到的任务 */
function switchTargetInfo(t, date = t?.date || today) {
  if (!t?.pendingSwitch) return null;
  const target = findDayTaskByUid(t.pendingSwitch, date);
  if (!target) return null;
  return { uid: target.uid, name: target.name, done: Boolean(target.done) };
}

/** 一组完成后：循环训练立即前往下一站，轮末休息；超级组休息后切换搭档 */
function handleSetCompleted(t, task, now) {
  const date = t.date;
  if (task.circuitId) {
    const next = nextCircuitStation(task, date);
    if (next) {
      const atRoundEnd = (task.circuitStation || 0) >= (task.circuitSize || 1);
      if (!atRoundEnd) {
        if (switchTrainingTask(next.uid)) return 'switched';
      } else {
        t.restEndsAt = now + (task.circuitRest || task.rest || 60) * 1000;
        t.pendingSwitch = next.uid;
        persist();
        AudioFX.play('restStart');
        AudioFX.haptic([16, 30, 16]);
        renderTraining(true);
        return 'rest';
      }
    }
  }
  const partner = supersetPartner(task, date);
  t.restEndsAt = now + (task.rest || 0) * 1000;
  t.pendingSwitch = partner ? partner.uid : null;
  persist();
  AudioFX.play('set');
  AudioFX.haptic(16);
  renderTraining(true);
  return 'rest';
}

/** 休息结束：若存在待切换目标（超级组搭档 / 循环下一站）则自动切换 */
function finishRest(t) {
  t.restEndsAt = null;
  const target = t.pendingSwitch;
  t.pendingSwitch = null;
  AudioFX.play('restEnd');
  AudioFX.haptic([20, 40, 20]);
  if (target && switchTrainingTask(target)) return;
  renderTraining(true);
}

function trBtn(label, action, cls = 'btn-primary', iconName = '') {
  return `<button type="button" class="btn-block tr-btn ${cls}" data-action="${action}">${iconName ? icon(iconName, 16) : ''}<span>${label}</span></button>`;
}

function trainingView(t, task, phase, now) {
  const mode = t.mode;
  let fraction = 0;
  let k1 = '';
  let time = '';
  let k2 = '';
  let note = '';
  let actions = '';
  let small = false;
  let tone = '';

  const partner = supersetPartner(task);
  const switchTarget = switchTargetInfo(t);
  const structTag = task.supersetId
    ? ` · 超级组搭档「${task.supersetWith || ''}」`
    : task.circuitId
      ? ` · 循环第 ${task.circuitStation || 1}/${task.circuitSize || 1} 站`
      : '';
  const trNext = task.circuitId ? nextCircuitStation(task) : null;
  const altTarget = partner || trNext;
  const altBtn = altTarget
    ? `<button type="button" class="tr-text-btn" data-action="tr-switch" data-uid="${esc(altTarget.uid)}">切换到「${esc(altTarget.name)}」</button>`
    : '';

  if (mode === 'reps') {
    const repsNow = Array.isArray(task.repsList) && task.repsList.length
      ? task.repsList[Math.min(t.setDone, task.repsList.length - 1)]
      : task.reps;
    if (phase === 'finished') {
      fraction = 1;
      k1 = '全部组数';
      time = '完成';
      k2 = `${task.sets} 组 × ${task.reps} 次`;
      note = task.trial
        ? '试炼全部组数已完成。领取奖励后，隐藏试炼的额外奖励会自动发放。'
        : task.makeup
          ? '补签训练已完成。领取奖励后，中断的契约会自动修复。'
          : '全部组数已完成。领取奖励，让系统记录这次成长。';
      actions = trBtn('完成任务 · 领取奖励', 'training-primary', 'btn-gold', 'gift');
      small = true;
      tone = 'done';
    } else if (phase === 'rest') {
      const total = task.rest * 1000;
      const rem = Math.max(0, t.restEndsAt - now);
      fraction = clamp(rem / total, 0, 1);
      k1 = '组间休息';
      time = mmss(rem);
      k2 = `下一组 ${t.setDone + 1} / ${task.sets}${structTag}`;
      note = switchTarget
        ? `休息结束后自动切换到「${switchTarget.name}」；也可以直接跳过休息。`
        : '调整呼吸，休息结束会自动进入下一组。';
      actions = trBtn(
        switchTarget ? `跳过休息，切换到「${switchTarget.name}」` : `跳过休息，开始第 ${t.setDone + 1} 组`,
        'skip-rest',
        'btn-ghost',
        'skip',
      );
      tone = 'rest';
    } else {
      fraction = task.sets ? t.setDone / task.sets : 0;
      k1 = `第 ${t.setDone + 1} / ${task.sets} 组`;
      time = `${repsNow}<small>次</small>`;
      k2 = `已完成 ${t.setDone} / ${task.sets} 组${task.perSide ? ' · 每侧计次' : ''}${structTag}`;
      if (task.circuitId && trNext && (task.circuitStation || 0) < (task.circuitSize || 1)) {
        note = `完成本组后不休息，立即前往下一站「${task.circuitNext || trNext.name}」。`;
      } else if (task.circuitId && trNext) {
        note = `完成本组后轮间休息 ${task.circuitRest || task.rest} 秒，再回到「${trNext.name}」。`;
      } else if (partner) {
        note = `完成本组后休息 ${task.rest} 秒，然后切换到搭档「${partner.name}」交替进行。`;
      } else {
        note = `完成当前组后自动进入 ${task.rest} 秒组间休息。`;
      }
      actions = trBtn(`完成第 ${t.setDone + 1} 组`, 'training-primary', 'btn-primary', 'check') + altBtn;
    }
  } else if (mode === 'hold') {
    const setMs = task.secs * 1000;
    if (phase === 'finished') {
      fraction = 1;
      k1 = '全部组数';
      time = '完成';
      k2 = `${task.sets} 组 × ${task.secs} 秒`;
      note = task.trial
        ? '试炼全部组数已完成。领取奖励后，隐藏试炼的额外奖励会自动发放。'
        : task.makeup
          ? '补签训练已完成。领取奖励后，中断的契约会自动修复。'
          : '全部组数已完成。领取奖励，让系统记录这次成长。';
      actions = trBtn('完成任务 · 领取奖励', 'training-primary', 'btn-gold', 'gift');
      small = true;
      tone = 'done';
    } else if (phase === 'rest') {
      const rem = Math.max(0, t.restEndsAt - now);
      fraction = clamp(rem / (task.rest * 1000), 0, 1);
      k1 = '组间休息';
      time = mmss(rem);
      k2 = `下一组 ${t.setDone + 1} / ${task.sets}${structTag}`;
      note = switchTarget
        ? `休息结束后自动切换到「${switchTarget.name}」；也可以直接跳过休息。`
        : '甩甩手臂、调整呼吸，休息结束自动开始下一组。';
      actions = trBtn(
        switchTarget ? `跳过休息，切换到「${switchTarget.name}」` : `跳过休息，开始第 ${t.setDone + 1} 组`,
        'skip-rest',
        'btn-ghost',
        'skip',
      );
      tone = 'rest';
    } else if (phase === 'running') {
      const rem = Math.max(0, t.endsAt - now);
      fraction = clamp((t.setDone + (1 - rem / setMs)) / task.sets, 0, 1);
      k1 = `第 ${t.setDone + 1} / ${task.sets} 组 · 保持`;
      time = mmss(rem);
      k2 = `保持标准姿势${structTag}`;
      note = '腰腹收紧，均匀呼吸，不要憋气。';
      actions = trBtn('暂停', 'training-primary', 'btn-ghost', 'pause');
    } else if (phase === 'paused') {
      const rem = Math.max(0, t.pausedRemainingMs);
      fraction = clamp((t.setDone + (1 - rem / setMs)) / task.sets, 0, 1);
      k1 = '已暂停';
      time = mmss(rem);
      k2 = `第 ${t.setDone + 1} / ${task.sets} 组剩余`;
      note = '倒计时已暂停，继续后会从当前秒数接上。';
      actions =
        trBtn('继续计时', 'training-primary', 'btn-primary', 'play') +
        '<button type="button" class="tr-text-btn" data-action="reset-step">重置本组</button>';
    } else {
      fraction = task.sets ? t.setDone / task.sets : 0;
      k1 = `第 ${t.setDone + 1} / ${task.sets} 组`;
      time = `${task.secs}<small>秒</small>`;
      k2 = `点击开始，保持标准姿势${structTag}`;
      note = task.circuitId && trNext && (task.circuitStation || 0) < (task.circuitSize || 1)
        ? `本组计时 ${task.secs} 秒，完成后不休息，立即前往下一站「${task.circuitNext || trNext.name}」。`
        : partner
          ? `本组计时 ${task.secs} 秒，完成后休息 ${task.rest} 秒并切换到搭档「${partner.name}」。`
          : `本组计时 ${task.secs} 秒，完成后自动进入 ${task.rest} 秒休息。`;
      actions = trBtn(`开始第 ${t.setDone + 1} 组`, 'training-primary', 'btn-primary', 'play') + altBtn;
    }
  } else {
    const total = task.minutes * 60000;
    const elapsed = getDurationElapsed(t, task, now);
    const remain = Math.max(0, total - elapsed);
    if (phase === 'finished') {
      fraction = 1;
      k1 = '训练结束';
      time = '完成';
      k2 = `已训练 ${task.minutes} 分钟`;
      note = '训练完成，身体正在分泌多巴胺。去领取属于你的奖励吧。';
      actions = trBtn('完成任务 · 领取奖励', 'training-primary', 'btn-gold', 'gift');
      small = true;
      tone = 'done';
    } else if (phase === 'running') {
      fraction = elapsed / total;
      k1 = '剩余时间';
      time = mmss(remain);
      k2 = `已训练 ${mmss(elapsed)} / ${mmss(total)}`;
      note = '保持自己的节奏，中途可随时暂停，计时不会丢失。';
      actions = trBtn('暂停', 'training-primary', 'btn-ghost', 'pause');
    } else if (phase === 'paused') {
      fraction = elapsed / total;
      k1 = '剩余时间';
      time = mmss(remain);
      k2 = `已暂停 · 已完成 ${Math.round((elapsed / total) * 100)}%`;
      note = '计时已暂停，继续后接着当前进度。';
      actions =
        trBtn('继续训练', 'training-primary', 'btn-primary', 'play') +
        '<button type="button" class="tr-text-btn" data-action="reset-timer">重置计时</button>';
    } else {
      fraction = 0;
      k1 = '总时长';
      time = `${task.minutes}<small>分钟</small>`;
      k2 = '准备好后点击开始';
      note = `完成 ${task.minutes} 分钟训练后即可领取奖励，期间可以暂停。`;
      actions = trBtn('开始训练', 'training-primary', 'btn-primary', 'play');
    }
  }

  return { fraction, k1, time, k2, note, actions, small, tone };
}

function renderTraining(preserveScroll = true) {
  const root = document.getElementById('training-root');
  if (!root) return;
  const t = ui.training;
  if (!t) {
    root.innerHTML = '';
    return;
  }
  const task = getTrainingTask(t);
  if (!task) {
    ui.training = null;
    root.innerHTML = '';
    return;
  }
  const ex = EX_BY_ID[task.exerciseId];
  const isCustom = task.origin === 'custom';
  const customKind = isCustom ? CUSTOM_KINDS[task.kind] : null;
  const cat = CATEGORIES[task.category] || CATEGORIES.strength;
  const cues = isCustom ? (task.cues?.length ? task.cues : []) : ex?.cues || [];
  const trCatLabel = isCustom
    ? `${customKind ? customKind.name : cat.name}${task.equipment ? ` · ${task.equipment}` : ''}`
    : cat.name;
  const trTargetLabel = isCustom ? task.target || '自定义训练' : ex?.target || '';
  const trExtra = isCustom
    ? [task.load, task.intensity ? `${CUSTOM_INTENSITIES[task.intensity]?.name || ''}强度` : ''].filter(Boolean).join(' · ')
    : '';
  const trStruct = task.supersetId
    ? `超级组 · 搭档「${task.supersetWith || ''}」`
    : task.circuitId
      ? `循环训练 · 第 ${task.circuitStation || 1}/${task.circuitSize || 1} 站 · 共 ${task.circuitRounds || task.sets} 轮`
      : '';
  const prevScroll = preserveScroll
    ? root.querySelector('.training-screen')?.scrollTop || 0
    : 0;
  const now = Date.now();
  const phase = trainingPhase(t, task, now);
  const view = trainingView(t, task, phase, now);
  const offset = (RING_C * (1 - clamp(view.fraction, 0, 1))).toFixed(2);

  root.innerHTML = `<div class="training-screen ${task.bonus ? 'is-bonus' : ''} ${isCustom ? 'is-custom' : ''}" role="dialog" aria-modal="true" aria-label="${esc(task.name)} 训练">
    <div class="tr-bg"></div>
    <div class="tr-top">
      <button type="button" class="icon-btn tr-close" data-action="close-training" aria-label="保存并退出训练">${icon('x', 20)}</button>
      <div class="tr-top-mid">
        <span class="eyebrow">${task.bonus ? 'BONUS TRAINING' : isCustom ? 'CUSTOM TRAINING' : 'TRAINING IN PROGRESS'}</span>
        <span class="tr-cat tone-${cat.tone}"><i></i>${esc(trCatLabel)} · ${esc(trTargetLabel)}</span>
      </div>
      <span class="tr-flag ${task.bonus ? 'bonus' : isCustom ? 'custom' : ''}">${task.bonus ? '加练' : isCustom ? '自定义' : '每日'}</span>
    </div>
    <div class="tr-body">
      <div class="tr-heading">
        <h2>${esc(task.name)}</h2>
        <p>${esc(task.targetText)} · 约 ${task.estMin} 分钟${trExtra ? ` · ${esc(trExtra)}` : ''}${trStruct ? ` · ${esc(trStruct)}` : ''}</p>
      </div>
      <div class="tr-ring-wrap ${phase === 'finished' ? 'is-finished' : ''}">
        <span class="tr-ring-halo"></span>
        <span class="tr-ring-outer"></span>
        <svg class="tr-ring" viewBox="0 0 240 240" aria-hidden="true">
          <defs>
            <linearGradient id="trGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8ff5ff"/><stop offset="0.55" stop-color="#4d9dff"/><stop offset="1" stop-color="#9b7bff"/></linearGradient>
          </defs>
          <circle class="tr-ring-bg" cx="120" cy="120" r="104"/>
          <circle class="tr-ring-prog" id="tr-ring-prog" cx="120" cy="120" r="104" stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${offset}" transform="rotate(-90 120 120)"/>
        </svg>
        <div class="tr-center">
          <span class="tr-kicker">${view.k1}</span>
          <strong class="tr-big num ${view.small ? 'small' : ''} ${view.tone || ''}" id="tr-time">${view.time}</strong>
          <span class="tr-kicker sub" id="tr-sub">${view.k2}</span>
        </div>
      </div>
      <p class="tr-note">${view.note}</p>
      <div class="tr-actions">${view.actions}</div>
      <div class="tr-cues">
        <div class="tr-cues-title">${icon('target', 13)} ${isCustom ? '动作要点' : '动作要领'}</div>
        <ol>${cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
      </div>
    </div>
  </div>`;

  const screen = root.querySelector('.training-screen');
  if (screen) screen.scrollTop = preserveScroll ? prevScroll : 0;
}

function updateTrainingTickUI(t, task, now) {
  const ring = document.getElementById('tr-ring-prog');
  const timeEl = document.getElementById('tr-time');
  const subEl = document.getElementById('tr-sub');
  if (!ring || !timeEl) return;

  let fraction = null;
  let timeText = null;
  let subText = null;

  if (t.mode === 'reps' && t.restEndsAt) {
    const rem = Math.max(0, t.restEndsAt - now);
    fraction = clamp(rem / (task.rest * 1000), 0, 1);
    timeText = mmss(rem);
  } else if (t.mode === 'hold' && t.endsAt != null) {
    const rem = Math.max(0, t.endsAt - now);
    fraction = clamp((t.setDone + (1 - rem / (task.secs * 1000))) / task.sets, 0, 1);
    timeText = mmss(rem);
  } else if (t.mode === 'hold' && t.restEndsAt) {
    const rem = Math.max(0, t.restEndsAt - now);
    fraction = clamp(rem / (task.rest * 1000), 0, 1);
    timeText = mmss(rem);
  } else if (t.mode === 'duration' && t.endsAt != null) {
    const total = task.minutes * 60000;
    const elapsed = getDurationElapsed(t, task, now);
    fraction = clamp(elapsed / total, 0, 1);
    timeText = mmss(Math.max(0, total - elapsed));
    subText = `已训练 ${mmss(elapsed)} / ${mmss(total)}`;
  }

  if (fraction != null) ring.style.strokeDashoffset = (RING_C * (1 - fraction)).toFixed(2);
  if (timeText != null) timeEl.textContent = timeText;
  if (subText != null && subEl) subEl.textContent = subText;
}

function tickTraining(now) {
  const t = ui.training;
  if (!t) return;
  const task = getTrainingTask(t);
  if (!task) {
    ui.training = null;
    renderTraining(false);
    return;
  }

  if (t.mode === 'reps') {
    if (t.restEndsAt) {
      if (now >= t.restEndsAt) {
        finishRest(t);
      } else {
        updateTrainingTickUI(t, task, now);
      }
    }
    return;
  }

  if (t.mode === 'hold') {
    if (t.endsAt != null) {
      if (now >= t.endsAt) {
        t.setDone = Math.min(task.sets, t.setDone + 1);
        task.setsDone = t.setDone;
        t.endsAt = null;
        t.pausedRemainingMs = null;
        if (t.setDone >= task.sets) {
          persist();
          AudioFX.play('complete');
          AudioFX.haptic([24, 50, 24, 50]);
          renderTraining(true);
        } else {
          handleSetCompleted(t, task, now);
        }
      } else {
        updateTrainingTickUI(t, task, now);
      }
    } else if (t.restEndsAt) {
      if (now >= t.restEndsAt) {
        finishRest(t);
      } else {
        updateTrainingTickUI(t, task, now);
      }
    }
    return;
  }

  if (t.mode === 'duration' && t.endsAt != null) {
    const total = task.minutes * 60000;
    if (now >= t.endsAt) {
      t.elapsedBaseMs = total;
      t.endsAt = null;
      task.elapsedMs = total;
      persist();
      AudioFX.play('complete');
      AudioFX.haptic([24, 50, 24, 50]);
      renderTraining(true);
    } else {
      updateTrainingTickUI(t, task, now);
    }
  }
}

function handleTrainingPrimary() {
  const t = ui.training;
  if (!t) return;
  const task = getTrainingTask(t);
  if (!task) return;
  const now = Date.now();
  const phase = trainingPhase(t, task, now);

  if (phase === 'finished') {
    claimTraining();
    return;
  }

  if (t.mode === 'reps') {
    if (phase !== 'ready') return;
    t.setDone += 1;
    task.setsDone = t.setDone;
    if (t.setDone >= task.sets) {
      t.restEndsAt = null;
      t.pendingSwitch = null;
      persist();
      AudioFX.play('set');
      AudioFX.haptic([16, 30, 16]);
      renderTraining(true);
    } else {
      handleSetCompleted(t, task, now);
    }
    return;
  }

  if (t.mode === 'hold') {
    if (phase === 'ready') {
      t.endsAt = now + task.secs * 1000;
      t.pausedRemainingMs = null;
      AudioFX.play('start');
      AudioFX.haptic(10);
      renderTraining(true);
    } else if (phase === 'running') {
      t.pausedRemainingMs = Math.max(0, t.endsAt - now);
      t.endsAt = null;
      AudioFX.play('restStart');
      AudioFX.haptic(8);
      renderTraining(true);
    } else if (phase === 'paused') {
      t.endsAt = now + Math.max(1000, t.pausedRemainingMs || 0);
      t.pausedRemainingMs = null;
      AudioFX.play('start');
      AudioFX.haptic(8);
      renderTraining(true);
    }
    return;
  }

  const total = task.minutes * 60000;
  if (phase === 'ready') {
    t.elapsedBaseMs = 0;
    t.endsAt = now + total;
    AudioFX.play('start');
    AudioFX.haptic(10);
    renderTraining(true);
  } else if (phase === 'running') {
    t.elapsedBaseMs = getDurationElapsed(t, task, now);
    t.endsAt = null;
    task.elapsedMs = t.elapsedBaseMs;
    persist();
    AudioFX.play('restStart');
    AudioFX.haptic(8);
    renderTraining(true);
  } else if (phase === 'paused') {
    const remaining = Math.max(1000, total - t.elapsedBaseMs);
    t.endsAt = now + remaining;
    AudioFX.play('start');
    AudioFX.haptic(8);
    renderTraining(true);
  }
}

function skipRest() {
  const t = ui.training;
  if (!t || !t.restEndsAt) return;
  finishRest(t);
}

function resetHoldStep() {
  const t = ui.training;
  if (!t || t.mode !== 'hold') return;
  const task = getTrainingTask(t);
  if (!task) return;
  const phase = trainingPhase(t, task, Date.now());
  if (phase !== 'paused') return;
  t.pausedRemainingMs = null;
  t.endsAt = null;
  AudioFX.play('tap');
  renderTraining(true);
}

function resetDurationTimer() {
  const t = ui.training;
  if (!t || t.mode !== 'duration') return;
  const task = getTrainingTask(t);
  if (!task) return;
  const phase = trainingPhase(t, task, Date.now());
  if (phase !== 'paused') return;
  t.elapsedBaseMs = 0;
  t.endsAt = null;
  task.elapsedMs = 0;
  persist();
  AudioFX.play('tap');
  renderTraining(true);
}

function claimTraining() {
  const t = ui.training;
  if (!t) return;
  const result = completeTask(state, t.date, t.uid, new Date());
  if (!result) {
    ui.training = null;
    releaseWakeLock();
    renderTraining(false);
    return;
  }
  ui.training = null;
  releaseWakeLock();
  persist();
  renderTraining(false);
  renderPage();
  ui.modal = { type: 'reward', result };
  renderModal();

  const big =
    result.levelUps.length > 0 ||
    Boolean(result.clearBonus) ||
    result.unlocked.length > 0 ||
    Boolean(result.contractReward) ||
    Boolean(result.trialReward);
  fireConfetti(big ? 'big' : 'small');
  AudioFX.haptic(big ? [20, 50, 20, 50, 40] : [18, 35, 18]);
  setTimeout(() => AudioFX.play(result.levelUps.length ? 'levelUp' : 'complete'), 60);
}

function closeTrainingOverlay() {
  const t = ui.training;
  if (!t) return;
  const task = getTrainingTask(t);
  const now = Date.now();
  let saved = false;
  let pendingReward = false;

  if (task) {
    const phase = trainingPhase(t, task, now);
    if (phase === 'finished' && !task.done) pendingReward = true;
    if (t.mode === 'duration') {
      const total = task.minutes * 60000;
      const elapsed = clamp(getDurationElapsed(t, task, now), 0, total);
      if (elapsed > 0) {
        task.elapsedMs = elapsed;
        saved = elapsed > 0 && !task.done;
      }
    } else if (phase === 'running' || phase === 'paused' || phase === 'rest') {
      saved = true;
    } else if (phase === 'ready' && t.setDone > 0) {
      saved = true;
    }
  }

  ui.training = null;
  releaseWakeLock();
  persist();
  renderTraining(false);
  renderPage();

  if (pendingReward) showToast('任务已完成，奖励待领取', { icon: 'gift', tone: 'gold' });
  else if (saved) showToast('已保存当前进度，可随时继续', { icon: 'check' });
}

/* --------------------------------- 底部面板 -------------------------------- */

function openSheet(sheet) {
  ui.sheet = sheet;
  renderSheet();
  AudioFX.play('tap');
  AudioFX.haptic(6);
}

function closeSheet() {
  ui.sheet = null;
  renderSheet();
}

function settingsSheet() {
  const sound = Boolean(state.settings?.sound);
  const haptics = Boolean(state.settings?.haptics);
  const notify = Boolean(state.settings?.notify);
  const currentPersona = PERSONAS[state.settings?.persona] ? state.settings.persona : 'calm';
  const personaBtns = PERSONA_ORDER.map((id) => {
    const p = PERSONAS[id];
    const sel = currentPersona === id;
    return `<button type="button" class="persona-opt tone-${p.tone} ${sel ? 'sel' : ''}" data-action="persona-set" data-id="${id}" aria-pressed="${sel}">
      <span class="po-ico tone-${p.tone}">${icon(p.icon, 17)}</span>
      <span class="po-mid"><b>${p.name}<em>${p.short}</em></b><small>${p.desc}</small><q>${esc(p.sample)}</q></span>
      <span class="opt-check">${icon('check', 11)}</span>
    </button>`;
  }).join('');
  const notifySupported = nativePlatform() || typeof Notification !== 'undefined';
  const notifyHint = !notifySupported
    ? '当前环境不支持系统通知'
    : notify
      ? `已开启 · 每天 ${REFRESH_TEXT} 任务发布提醒、21:00 结算预警`
      : `开启后每天 ${REFRESH_TEXT} 提醒任务已发布，21:00 预警尚未完成的任务`;
  const envLabel = nativePlatform() ? 'Android APP 原生容器' : '浏览器 / PWA';
  return {
    eyebrow: 'SYSTEM SETTINGS',
    title: '系统设置',
    body: `<div class="set-row set-name-row">
        <div class="set-info"><b>宿主称呼</b><small>系统将以这个称呼与你对话（最多 8 个字，修改后自动保存）</small></div>
        <input class="text-input set-name-input" id="settings-name" type="text" maxlength="8" value="${esc(state.user.name)}" autocomplete="off" aria-label="宿主称呼">
      </div>
      <div class="set-group-title">系统人格</div>
      <div class="persona-list">${personaBtns}</div>
      <div class="set-group-title">体验</div>
      <div class="set-row">
        <div class="set-info"><b>系统音效</b><small>计时结束、任务完成与升级时的提示音</small></div>
        <button type="button" class="switch ${sound ? 'on' : ''}" role="switch" aria-checked="${sound}" aria-label="系统音效" data-action="toggle-setting" data-key="sound"><i></i></button>
      </div>
      <div class="set-row">
        <div class="set-info"><b>触感反馈</b><small>在支持的设备上提供轻微震动</small></div>
        <button type="button" class="switch ${haptics ? 'on' : ''}" role="switch" aria-checked="${haptics}" aria-label="触感反馈" data-action="toggle-setting" data-key="haptics"><i></i></button>
      </div>
      <div class="set-row">
        <div class="set-info"><b>每日提醒</b><small>${notifyHint}</small></div>
        <button type="button" class="switch ${notify ? 'on' : ''}" role="switch" aria-checked="${notify}" aria-label="每日提醒" data-action="toggle-setting" data-key="notify" ${notifySupported ? '' : 'disabled'}><i></i></button>
      </div>
      <div class="set-group-title">高级设置</div>
      <div class="set-actions">
        <button type="button" class="set-action" data-action="open-custom-from-settings">
          <span class="sa-ico tone-flexibility">${icon('sliders', 17)}</span>
          <span class="sa-mid"><b>自定义训练项目</b><small>器械 / 有氧 / 自重深度编排 · 周期排期 · 分享码导入导出</small></span>
          ${icon('chevronRight', 15)}
        </button>
        <div class="set-row set-rule-row">
          <div class="set-info"><b>每日刷新与违约处罚</b><small>每天 06:00 刷新系统日；前一日未完成的每日任务按奖励属性 50%（向上取整）扣除</small></div>
          <span class="rule-fixed">${icon('lock', 12)} 固定</span>
        </div>
      </div>
      <div class="set-group-title">数据管理</div>
      <div class="set-actions">
        <button type="button" class="set-action" data-action="export-data">
          <span class="sa-ico tone-physique">${icon('download', 17)}</span>
          <span class="sa-mid"><b>导出数据备份</b><small>导出 JSON 文件，换机也不丢进度</small></span>
          ${icon('chevronRight', 15)}
        </button>
        <button type="button" class="set-action" data-action="import-data">
          <span class="sa-ico tone-endurance">${icon('upload', 17)}</span>
          <span class="sa-mid"><b>导入数据备份</b><small>从之前导出的 JSON 文件恢复</small></span>
          ${icon('chevronRight', 15)}
        </button>
        <input type="file" id="import-file" accept=".json,application/json" hidden>
        <button type="button" class="set-action danger" data-action="reset-data">
          <span class="sa-ico tone-cardio">${icon('trash', 17)}</span>
          <span class="sa-mid"><b>解除系统绑定</b><small>清空全部本机数据并重新开始</small></span>
          ${icon('chevronRight', 15)}
        </button>
      </div>
      <div class="set-env">
        <span>${icon('shield', 13)} 燃体系统 v${APP_VERSION} · ${envLabel}</span>
        <span>数据仅保存在本机</span>
      </div>
      <div class="privacy-note">${icon('shield', 14)}<span>隐私说明：本应用不注册账号、不上传数据。你的任务记录、属性与设置全部保存在当前设备本地，清除应用数据前请先导出备份。</span></div>`,
  };
}

function planSheet(s) {
  const d = s.draft;
  const fit = FITNESS_LEVELS[d.level];
  const goals = GOAL_ORDER.map((id) => {
    const g = GOALS[id];
    const sel = d.goal === id;
    return `<button type="button" class="goal-opt ${sel ? 'sel' : ''}" data-action="draft-set" data-key="goal" data-value="${id}" aria-pressed="${sel}">
      <span class="goal-ico tone-${g.tone}">${icon(g.icon, 19)}</span>
      <span class="goal-txt"><b>${g.name}</b><small>${g.desc}</small></span>
      <span class="opt-check">${icon('check', 11)}</span>
    </button>`;
  }).join('');
  const levels = FITNESS_ORDER.map(
    (id) =>
      `<button type="button" class="seg-btn ${d.level === id ? 'sel' : ''}" data-action="draft-set" data-key="level" data-value="${id}" aria-pressed="${d.level === id}">${FITNESS_LEVELS[id].name}</button>`,
  ).join('');
  const durations = DURATION_OPTIONS.map(
    (m) =>
      `<button type="button" class="seg-btn ${d.dailyMinutes === m ? 'sel' : ''}" data-action="draft-set" data-key="dailyMinutes" data-value="${m}" aria-pressed="${d.dailyMinutes === m}">${m} 分钟</button>`,
  ).join('');
  const week = WEEK_ORDER.map((dw) => {
    const on = d.schedule.includes(dw);
    return `<button type="button" class="dow-btn ${on ? 'on' : ''}" data-action="draft-day" data-day="${dw}" aria-pressed="${on}">${WEEK_SHORT[dw]}</button>`;
  }).join('');

  return {
    eyebrow: 'EVOLUTION PROTOCOL',
    title: '调整进化计划',
    body: `<div class="sheet-block">
        <div class="sheet-label">核心目标</div>
        <div class="goal-grid compact">${goals}</div>
      </div>
      <div class="sheet-block">
        <div class="sheet-label">当前体能</div>
        <div class="seg seg-3">${levels}</div>
        <p class="sheet-hint">${fit.desc} · 奖励系数 ×${fit.rewardMul}</p>
      </div>
      <div class="sheet-block">
        <div class="sheet-label">单次时长</div>
        <div class="seg seg-3">${durations}</div>
      </div>
      <div class="sheet-block">
        <div class="sheet-label"><span>训练日</span><small>至少 3 天，最多 6 天</small></div>
        <div class="dow-row">${week}</div>
        <p class="sheet-hint">已选 ${d.schedule.length} 天训练日，其余为恢复日。</p>
      </div>
      <p class="sheet-note">${icon('info', 13)} 若今日已完成任意每日任务，新计划将于下一个系统日 06:00 生效；否则今日任务会立即按新计划刷新（已加入的加练任务会保留）。固定排期的自定义项目优先于系统自动课表。</p>
      <button type="button" class="btn-primary btn-block btn-lg" data-action="save-plan">${icon('check', 17)}<span>保存并重新校准</span></button>`,
  };
}

function bonusSheet() {
  const day = ensureDay(state, today);
  const current = bonusTasks(day).length;
  const left = Math.max(0, BONUS_TASK_LIMIT - current);
  const options = getBonusOptions(state, today);

  let body = '';
  if (left <= 0) {
    body = `<div class="sheet-empty">
      <span class="se-ico">${icon('check', 26)}</span>
      <b>今日加练次数已用完</b>
      <p>每天最多加练 ${BONUS_TASK_LIMIT} 次。适度训练、好好恢复，肌肉在休息时才真正生长。</p>
      <button type="button" class="btn-primary btn-block" data-action="close-sheet">知道了</button>
    </div>`;
  } else if (!options.length) {
    body = `<div class="sheet-empty">
      <span class="se-ico">${icon('check', 26)}</span>
      <b>可选加练动作已全部加入</b>
      <p>完成它们，或者好好休息，等待明天的系统任务。</p>
      <button type="button" class="btn-primary btn-block" data-action="close-sheet">知道了</button>
    </div>`;
  } else {
    const list = options
      .map(({ exercise, preview }) => {
        const cat = CATEGORIES[exercise.category] || CATEGORIES.strength;
        return `<button type="button" class="bonus-opt" data-action="add-bonus" data-ex="${exercise.id}">
          <span class="task-ico tone-${cat.tone}">${icon(cat.icon, 20)}</span>
          <span class="bonus-mid">
            <b>${exercise.name}</b>
            <small>${preview.targetText} · 约 ${preview.estMin} 分钟</small>
            <span class="task-chips">${rewardChips(preview.rewards, 3)}<span class="chip exp-chip"><i class="chip-dot"></i>+${preview.exp} EXP</span></span>
          </span>
          <span class="bonus-add">${icon('plus', 16)}</span>
        </button>`;
      })
      .join('');
    body = `<p class="sheet-intro">今日还可加练 <b>${left}</b> 次。加练不占用每日任务进度，完成后同样获得属性与经验，并计入连续打卡。</p>
      <div class="bonus-list">${list}</div>
      <p class="sheet-note">${icon('info', 13)} 完美日宝箱只统计每日任务；加练是给自己的额外奖励，量力而行。</p>`;
  }

  return { eyebrow: 'EXTRA TRAINING', title: '加练任务', body };
}

function terminalSheet() {
  const anns = state.announcements || [];
  const unread = unreadAnnouncements(state);
  const persona = PERSONAS[state.settings?.persona] || PERSONAS.calm;
  const items = anns.length
    ? anns.map(annItemHtml).join('')
    : `<div class="sheet-empty"><span class="se-ico">${icon('terminal', 26)}</span><b>终端暂无公告</b><p>${esc(voice(state, 'emptyTerminal'))}</p></div>`;
  return {
    eyebrow: 'SYSTEM TERMINAL',
    title: '系统终端',
    body: `<div class="term-summary">
        <span class="term-total"><b class="num">${anns.length}</b> 条公告</span>
        <span class="term-unread ${unread > 0 ? 'has' : ''}">${unread > 0 ? `${unread} 条未读` : '全部已读'}</span>
        <span class="term-persona">${icon(persona.icon, 12)} ${persona.name}</span>
      </div>
      <div class="ann-list term-list">${items}</div>
      <p class="sheet-note">${icon('info', 13)} 公告按时间倒序编号（从 ANN-0001 起）。升级、完美日、处罚、契约、奇遇与商店兑换都会记录在这里，可随时回看。</p>`,
  };
}

function shopSheet() {
  const points = state.freePoints || 0;
  const equipped = state.equippedTitle;
  const itemList = SHOP_ITEMS.filter((i) => i.type !== 'title');
  const titleRow = (t) => {
    const item = SHOP_ITEMS.find((i) => i.type === 'title' && i.titleId === t.id) || null;
    const owned = hasTitle(state, t.id);
    const reqOk = item ? titleRequirementMet(state, t.id) : false;
    const isEq = equipped === t.id;
    let btn = '';
    if (owned) {
      btn = isEq
        ? `<button type="button" class="shop-btn ghost" data-action="shop-equip" data-title="none">卸下</button>`
        : `<button type="button" class="shop-btn" data-action="shop-equip" data-title="${t.id}">装备</button>`;
    } else if (!item) {
      btn = `<span class="shop-lock">${icon('lock', 12)} ${t.contract ? `达成${CONTRACTS[t.contract]?.name || '契约'}后获得` : '暂未获得'}</span>`;
    } else if (!reqOk) {
      btn = `<span class="shop-lock">${icon('lock', 12)} 条件未达成</span>`;
    } else {
      btn = `<button type="button" class="shop-btn gold" data-action="shop-buy" data-id="${item.id}" ${points < item.cost ? 'disabled' : ''}>${icon('star', 12)} ${item.cost} 兑换</button>`;
    }
    return `<div class="shop-item ${owned ? 'is-owned' : ''} ${isEq ? 'is-equipped' : ''}" data-title="${t.id}">
      <span class="shop-ico tone-${t.tone}">${icon(item?.icon || (t.contract ? 'medal' : 'star'), 18)}</span>
      <div class="shop-mid">
        <b>${esc(t.name)}${isEq ? '<em class="shop-tag">装备中</em>' : owned ? '<em class="shop-tag soft">已拥有</em>' : ''}</b>
        <small>${esc(t.desc)}</small>
      </div>
      <div class="shop-act">${btn}</div>
    </div>`;
  };
  const itemRow = (item) => {
    const count = Number(state.inventory?.[item.id]) || 0;
    return `<div class="shop-item ${count > 0 ? 'is-owned' : ''}">
      <span class="shop-ico tone-${item.tone}">${icon(item.icon, 18)}</span>
      <div class="shop-mid">
        <b>${esc(item.name)}${count > 0 ? `<em class="shop-tag soft">持有 ${count}</em>` : ''}</b>
        <small>${esc(item.desc)}</small>
      </div>
      <div class="shop-act">
        <button type="button" class="shop-btn gold" data-action="shop-buy" data-id="${item.id}" ${points < item.cost ? 'disabled' : ''}>${icon('star', 12)} ${item.cost} 兑换</button>
      </div>
    </div>`;
  };
  const eqName = equipped ? titleInfo(equipped)?.name : '';
  return {
    eyebrow: 'SYSTEM SHOP',
    title: '系统商店',
    body: `<div class="shop-wallet">
        <span class="sw-ico">${icon('star', 20)}</span>
        <div><small>自由属性点余额</small><b class="num">${points}</b></div>
        <span class="sw-hint">${eqName ? `当前称号「${esc(eqName)}」` : '尚未装备称号'}</span>
      </div>
      <div class="sheet-label">称号 <small>兑换或达成契约获得，点击装备</small></div>
      <div class="shop-list">${TITLES_CATALOG.map(titleRow).join('')}</div>
      <div class="sheet-label">道具 <small>结算与完成任务时自动使用</small></div>
      <div class="shop-list">${itemList.map(itemRow).join('')}</div>
      <p class="sheet-note">${icon('info', 13)} 自由属性点来自每日全清（+1）、升级（+1）与连续契约奖励。属性点可以点进「属性」页分配，也可以在商店兑换称号与道具。</p>`,
  };
}

function sparklineSvg(series, color) {
  const w = 120;
  const h = 30;
  const pad = 3;
  const max = Math.max(1, ...series);
  const pts = series
    .map((v, i) => {
      const x = series.length > 1 ? pad + (i * (w - pad * 2)) / (series.length - 1) : w / 2;
      const y = h - pad - (v / max) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return `<svg class="an-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function analyticsSheet(s) {
  const period = Number(s.period) === 30 ? 30 : 7;
  const a = getAnalytics(state, today, period);
  const maxMin = Math.max(1, ...a.daily.map((d) => d.minutes));
  const bars = a.daily
    .map((d) => {
      const h = d.minutes > 0 ? Math.max(8, Math.round((d.minutes / maxMin) * 100)) : 3;
      return `<div class="an-bar-col ${d.total > 0 && d.completed >= d.total ? 'is-clear' : ''} ${d.minutes ? '' : 'is-zero'} ${d.date === today ? 'is-today' : ''}" title="${fmtMD(d.date)} ${weekdayName(d.date)} · ${d.minutes} 分钟 · ${d.completed}/${d.total} 项">
        <span class="an-bar-val num">${d.minutes || ''}</span>
        <i style="height:${h}%"></i>
        <span class="an-bar-lbl">${period === 7 ? WEEK_SHORT[d.weekday] : parseDateStr(d.date).getDate()}</span>
      </div>`;
    })
    .join('');
  const attrRows = a.attrs
    .map((it) => {
      const meta = ATTRS[it.key];
      return `<div class="an-attr tone-${meta.tone}">
        <span class="an-attr-name"><i class="chip-dot"></i>${meta.name}</span>
        <b class="num">${it.value}</b>
        <small class="num">${it.gained > 0 ? `期间 +${it.gained}` : '期间 ±0'}</small>
        ${sparklineSvg(it.series, meta.color)}
      </div>`;
    })
    .join('');
  const cmpCard = (label, b, tone) => `<div class="cmp-col tone-${tone}">
      <span class="cmp-tag">${label}</span>
      <b class="num">${Math.round(b.clearRate * 100)}<i>%</i></b>
      <small>全清率 · ${b.clears}/${b.days} 天</small>
      <div class="cmp-bar"><i style="width:${clamp(b.avgRatio * 100, 0, 100).toFixed(0)}%"></i></div>
      <small>平均完成度 ${Math.round(b.avgRatio * 100)}% · 累计 ${b.minutes} 分钟</small>
    </div>`;
  return {
    eyebrow: 'HOST ANALYTICS',
    title: '数据面板',
    body: `<div class="an-period">
        <button type="button" class="seg-btn ${period === 7 ? 'sel' : ''}" data-action="analytics-period" data-period="7" aria-pressed="${period === 7}">近 7 天</button>
        <button type="button" class="seg-btn ${period === 30 ? 'sel' : ''}" data-action="analytics-period" data-period="30" aria-pressed="${period === 30}">近 30 天</button>
        <button type="button" class="an-export" data-action="export-csv" data-period="${period}">${icon('download', 13)} 导出 CSV</button>
      </div>
      <div class="an-stats">
        <div class="an-stat"><small>训练时长</small><b class="num">${a.summary.minutes}<i>分钟</i></b></div>
        <div class="an-stat"><small>训练经验</small><b class="num">${a.summary.exp}</b></div>
        <div class="an-stat"><small>完成任务</small><b class="num">${a.summary.tasks}<i>项</i></b></div>
        <div class="an-stat"><small>活跃天数</small><b class="num">${a.summary.activeDays}<i>天</i></b></div>
      </div>
      <section class="an-card">
        <div class="an-card-head"><b>${icon('chart', 14)} 训练量趋势</b><small>每日训练分钟数 · 均 ${a.summary.avgMinutes} 分钟/天</small></div>
        <div class="an-bars ${period === 30 ? 'is-30' : ''}">${bars}</div>
        <div class="an-bar-legend"><span><i class="dot clear"></i>全清日</span><span><i class="dot normal"></i>训练日</span><span>柱高 = 训练分钟</span></div>
      </section>
      <section class="an-card">
        <div class="an-card-head"><b>${icon('radar', 14)} 各属性成长曲线</b><small>${period} 天内累计获得 · 折线为累计趋势</small></div>
        <div class="an-attrs">${attrRows}</div>
      </section>
      <section class="an-card">
        <div class="an-card-head"><b>${icon('sliders', 14)} 自定义 vs 系统课表</b><small>全部历史记录对比</small></div>
        <div class="an-compare">
          ${cmpCard('自定义课表', a.compare.custom, 'flexibility')}
          ${cmpCard('系统课表', a.compare.system, 'physique')}
        </div>
      </section>
      <p class="sheet-note">${icon('info', 13)} CSV 包含日期、课表来源、完成率、训练分钟、经验与违约扣点，可直接用 Excel / WPS 打开。</p>`,
  };
}

function codexSheet(s) {
  const list = codexList(state);
  const unlocked = list.filter((x) => x.unlocked).length;
  const focus = s.focus ? list.find((x) => x.id === s.focus) : null;
  let detail = '';
  if (focus) {
    const cat = CATEGORIES[focus.category] || CATEGORIES.strength;
    const modeText = focus.mode === 'reps' ? '次数训练' : focus.mode === 'hold' ? '静力保持' : '持续计时';
    detail = `<div class="cx-detail glass ${focus.unlocked ? 'is-on' : 'is-off'}">
      <div class="cx-detail-head">
        <span class="cx-detail-ico tone-${cat.tone}">${icon(cat.icon, 22)}</span>
        <div>
          <span class="eyebrow">EXERCISE · ${esc(cat.name)}</span>
          <h3>${esc(focus.name)}</h3>
          <p>${esc(focus.target || cat.name)} · ${modeText}</p>
        </div>
        <span class="cx-detail-state">${focus.unlocked ? `${icon('check', 12)} 已完成 ${focus.doneCount} 次` : `${icon('lock', 12)} 未解锁`}</span>
      </div>
      <div class="cx-detail-meta">
        <span>${icon('clock', 12)} ${focus.lastDoneAt ? `最近完成 ${relTime(focus.lastDoneAt)}` : '尚未完成过'}</span>
        <span>${icon('sparkles', 12)} 完成任意难度即可点亮图鉴</span>
      </div>
      <ol class="cx-cues">${(focus.cues || []).map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
    </div>`;
  }
  const cells = list
    .map((ex) => {
      const cat = CATEGORIES[ex.category] || CATEGORIES.strength;
      const sel = focus && focus.id === ex.id;
      return `<button type="button" class="cx-cell ${ex.unlocked ? 'is-on' : ''} ${sel ? 'is-sel' : ''}" data-action="codex-select" data-id="${ex.id}" aria-label="${esc(ex.name)}${ex.unlocked ? `，已完成 ${ex.doneCount} 次` : '，未解锁'}">
        <span class="cx-ico tone-${cat.tone}">${icon(ex.unlocked ? cat.icon : 'lock', 14)}</span>
        <span class="cx-name">${esc(ex.name)}</span>
        ${ex.unlocked ? `<em class="cx-count num">×${ex.doneCount}</em>` : ''}
      </button>`;
    })
    .join('');
  return {
    eyebrow: 'EXERCISE CODEX',
    title: '动作图鉴',
    body: `<div class="cx-sum">
        ${icon('book', 14)} 已解锁 <b class="num">${unlocked}</b> / ${list.length} 个动作
        <small>完成过的动作会点亮图鉴并累计次数</small>
      </div>
      ${detail}
      <div class="cx-sheet-grid">${cells}</div>
      <p class="sheet-note">${icon('info', 13)} 图鉴解锁 10 个动作可达成成就「动作图鉴」与支线「动作收藏家」。</p>`,
  };
}

function contractSheet() {
  const active = activeContract(state);
  if (active) {
    const c = state.contract;
    const def = CONTRACTS[c.days];
    const title = titleInfo(def.titleId);
    const pct = clamp((c.done.length / c.days) * 100, 0, 100);
    return {
      eyebrow: 'ACTIVE CONTRACT',
      title: c.name,
      body: `<div class="ct-sheet-state">
          <div class="ct-sheet-prog"><b class="num">${c.done.length}<i>/${c.days} 天</i></b><span class="ct-bar"><i style="width:${pct.toFixed(1)}%"></i></span></div>
          <span class="ct-badge ${c.status === 'broken' ? 'warn' : ''}">${c.status === 'broken' ? '待补签' : '进行中'}</span>
        </div>
        <div class="ct-rule-list">
          <p>${icon('calendar', 13)} 有效期：${fmtMD(c.startedAt)} 起至 ${fmtMD(c.endsAt)}，每日 ${REFRESH_TEXT} 结算前一日是否全清。</p>
          <p>${icon('gift', 13)} 达成奖励：称号「${esc(title?.name || '契约称号')}」· 自由属性点 +${def.freePoints} · 经验 +${def.exp}。</p>
          <p>${icon('alertTriangle', 13)} 中途断签：进入补签窗口，可在下一个 ${REFRESH_TEXT} 前消耗 ${MAKEUP_COST} 自由属性点，或完成「补签训练 · 波比跳」挽回一次。</p>
          <p>${icon('info', 13)} 补签仅 1 次机会；超时未补签或主动放弃，契约失效，可重新签订。</p>
        </div>
        <button type="button" class="btn-danger btn-block" data-action="contract-abandon">${icon('x', 15)}<span>放弃当前契约</span></button>`,
    };
  }
  const cards = CONTRACT_ORDER.map((days) => {
    const def = CONTRACTS[days];
    const title = titleInfo(def.titleId);
    return `<button type="button" class="ct-opt" data-action="contract-sign" data-days="${days}">
      <span class="ct-opt-head"><b>${def.name}</b><em>${days} 天</em></span>
      <span class="ct-opt-reward">${icon('medal', 13)} 称号「${esc(title?.name || '契约称号')}」 · 自由属性点 +${def.freePoints} · 经验 +${def.exp}</span>
      <span class="ct-opt-desc">${def.desc}</span>
      <span class="ct-opt-cta">签订契约 ${icon('arrowRight', 13)}</span>
    </button>`;
  }).join('');
  return {
    eyebrow: 'BLOOD CONTRACT',
    title: '签订连续契约',
    body: `<p class="sheet-intro">与系统签订一份连续契约：每天 ${REFRESH_TEXT} 结算时校验前一日是否完成全部每日任务。履约满约定期限即可获得专属称号与自由属性点；中途断签有一次补签机会。</p>
      <div class="ct-opts">${cards}</div>
      <p class="sheet-note">${icon('info', 13)} 同一时间只能进行一份契约。签订当日若已完成全部每日任务，会直接计入第 1 天。</p>`,
  };
}

function renderSheet() {
  const root = document.getElementById('sheet-root');
  if (!root) return;
  const s = ui.sheet;
  if (!s) {
    root.innerHTML = '';
    return;
  }
  const prev = root.querySelector('.sheet-body')?.scrollTop || 0;
  let content;
  if (s.type === 'settings') content = settingsSheet();
  else if (s.type === 'plan') content = planSheet(s);
  else if (s.type === 'share') content = shareSheet(s);
  else if (s.type === 'shareImport') content = shareImportSheet(s);
  else if (s.type === 'terminal') content = terminalSheet();
  else if (s.type === 'shop') content = shopSheet();
  else if (s.type === 'analytics') content = analyticsSheet(s);
  else if (s.type === 'codex') content = codexSheet(s);
  else if (s.type === 'contract') content = contractSheet();
  else content = bonusSheet();

  root.innerHTML = `<div class="sheet-layer">
    <div class="sheet-backdrop" data-action="close-sheet"></div>
    <section class="sheet-panel" role="dialog" aria-modal="true" aria-label="${content.title}">
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <div><span class="eyebrow">${content.eyebrow}</span><h2>${content.title}</h2></div>
        <button type="button" class="icon-btn" data-action="close-sheet" aria-label="关闭">${icon('x', 18)}</button>
      </div>
      <div class="sheet-body">${content.body}</div>
    </section>
  </div>`;
  const body = root.querySelector('.sheet-body');
  if (body) body.scrollTop = prev;
}

/* --------------------------------- 弹窗层 --------------------------------- */

function rewardModalHtml(r) {
  const gainPills = Object.entries(r.gains || {})
    .map(([key, value]) => {
      const a = ATTRS[key];
      if (!a) return '';
      return `<span class="gain-pill tone-${a.tone}">${icon(a.icon, 15)}<b>${a.name}</b><strong class="num">+${value}</strong></span>`;
    })
    .join('');

  const leftover = Math.max(0, r.today.total - r.today.done);
  const nextLine =
    leftover > 0
      ? `<div class="reward-next">${icon('gift', 13)} 再完成 ${leftover} 项，即可开启「完美日宝箱」</div>`
      : '';

  const extras = [];
  if (r.streakBonus) {
    extras.push(`<div class="reward-extra streak">
      <span class="re-ico">${icon('flame', 18)}</span>
      <div><b>连续打卡 ${r.streakBonus.days} 天 · 阶段奖励</b><small>自由属性点 +${r.streakBonus.freePoints} · 经验 +${r.streakBonus.exp}</small></div>
    </div>`);
  }
  if (r.clearBonus) {
    extras.push(`<div class="reward-extra chest">
      <span class="re-ico">${icon('gift', 18)}</span>
      <div><b>${esc(voice(state, 'chestTitle'))}</b><small>今日任务全部清空 · 自由属性点 +${r.clearBonus.freePoints} · 经验 +${r.clearBonus.exp}</small></div>
    </div>`);
  }
  if (r.trialReward) {
    extras.push(`<div class="reward-extra trial">
      <span class="re-ico">${icon('zap', 18)}</span>
      <div><b>隐藏试炼完成 · ${esc(r.trialReward.name)}</b><small>额外奖励：经验 +${r.trialReward.exp}${r.trialReward.freePoints ? ` · 自由属性点 +${r.trialReward.freePoints}` : ''}</small></div>
    </div>`);
  }
  if (r.contractRepaired) {
    extras.push(`<div class="reward-extra contract">
      <span class="re-ico">${icon('contract', 18)}</span>
      <div><b>补签成功 · 契约已恢复</b><small>${esc(voice(state, 'makeupDone'))}${r.contractProgress ? ` 进度 ${r.contractProgress.progress}/${r.contractProgress.days} 天。` : ''}</small></div>
    </div>`);
  }
  if (r.contractReward) {
    extras.push(`<div class="reward-extra contract">
      <span class="re-ico">${icon('medal', 18)}</span>
      <div><b>契约达成 · ${esc(r.contractReward.name)}</b><small>称号「${esc(r.contractReward.title?.name || '契约称号')}」· 自由属性点 +${r.contractReward.freePoints} · 经验 +${r.contractReward.exp}</small></div>
    </div>`);
  } else if (r.contractProgress && !r.contractRepaired) {
    extras.push(`<div class="reward-extra contract">
      <span class="re-ico">${icon('contract', 18)}</span>
      <div><b>契约进度 ${r.contractProgress.progress}/${r.contractProgress.days} 天</b><small>今日已履约，继续保持每日全清。</small></div>
    </div>`);
  }
  const boostNotes = [];
  if (r.eventBoost > 1) boostNotes.push(`状态增益 ×${r.eventBoost}`);
  if (r.doubleExp) boostNotes.push('双倍经验卡 ×2');

  const levelHtml = r.levelUps.length
    ? `<div class="levelup-card">
        <div class="lu-eyebrow"><span>LEVEL UP</span><span class="lu-arrow num">Lv.${r.levelBefore} → Lv.${r.levelAfter}</span></div>
        <div class="lu-title">${icon('sparkles', 18)}<span>${titleForLevel(r.levelAfter)}</span></div>
        <div class="lu-sub">等级突破奖励：自由属性点 +${r.levelFreePoints}${r.levelUps.length > 1 ? `（连升 ${r.levelUps.length} 级）` : ''}</div>
      </div>`
    : '';

  const achHtml = r.unlocked.length
    ? `<div class="reward-achs">${r.unlocked
        .map(
          (a) => `<div class="reward-ach">
            <span class="ra-medal tone-${a.tone}">${icon(a.icon, 14)}</span>
            <div><small>解锁成就</small><b>${a.name}</b></div>
          </div>`,
        )
        .join('')}</div>`
    : '';

  const rewardTitle = esc(voice(state, 'rewardTitle'));
  return `<div class="modal-layer reward-layer" role="dialog" aria-modal="true" aria-label="${rewardTitle}">
    <div class="reward-rays" aria-hidden="true"></div>
    <div class="reward-modal ${r.levelUps.length ? 'has-levelup' : ''}">
      <div class="reward-top">
        <span class="reward-kicker">MISSION COMPLETE</span>
        <div class="reward-seal">${icon('check', 21)}</div>
        <h2>${rewardTitle}</h2>
        <p class="reward-task">${esc(r.taskName)} · ${esc(r.taskTarget)}${r.bonus ? ' · 加练' : ''}${r.taskMode === 'duration' ? '' : ''}</p>
      </div>
      <div class="reward-body">
        <div class="reward-gains">${gainPills}</div>
        <div class="reward-exp">
          ${icon('sparkles', 14)}<span>经验 <b class="num">+${r.exp}</b></span><i></i><span>今日进度 <b class="num">${r.today.done}/${r.today.total}</b></span>
        </div>
        ${boostNotes.length ? `<div class="reward-boosts">${boostNotes.map((t) => `<span class="rb-tag">${icon('zap', 11)} ${esc(t)}</span>`).join('')}<small>基础经验 ${r.baseExp || r.exp}</small></div>` : ''}
        ${nextLine}
        ${levelHtml}
        ${extras.join('')}
        ${achHtml}
        <button type="button" class="btn-primary btn-block btn-lg reward-btn" data-action="reward-close"><span>${esc(voice(state, 'rewardBtn'))}</span>${icon('arrowRight', 17)}</button>
      </div>
    </div>
  </div>`;
}

function penaltyModalHtml(r) {
  const items = (r.penalties || [])
    .map((p) => {
      const chips = penaltyChipsHtml(p.detail, 6);
      const missing = (p.missing || []).map((t) => esc(t.name)).join('、');
      const itemNote =
        p.item === 'charm'
          ? `<p class="pen-desc shield">${icon('shield', 12)} 免罚护符生效 · 本次处罚完全豁免</p>`
          : p.item === 'potion'
            ? `<p class="pen-desc potion">${icon('heartPulse', 12)} 恢复药剂生效 · 应扣 ${p.planned} 点，实际扣除 ${p.points} 点</p>`
            : '';
      return `<div class="pen-item ${p.item ? 'has-item' : ''}">
        <div class="pen-head">
          <b>${fmtMD(p.date)} ${weekdayName(p.date)}</b>
          <span class="num">${p.done}/${p.total} 项 · 未完成 ${p.total - p.done} 项</span>
        </div>
        ${p.item === 'charm' ? '' : `<div class="pen-chips">${chips || '<span class="pen-zero">属性已为 0，无法继续扣除</span>'}</div>`}
        ${itemNote}
        <p class="pen-desc">未完成：${missing || '—'}${!p.item && p.planned > p.points ? ` · 应扣 ${p.planned} 点，实际扣除 ${p.points} 点` : ''}</p>
      </div>`;
    })
    .join('');
  const count = (r.penalties || []).length;
  const itemsUsed = r.itemsUsed || [];
  const charmUsed = itemsUsed.filter((x) => x.item === 'charm').length;
  const potionUsed = itemsUsed.filter((x) => x.item === 'potion').length;
  return `<div class="modal-layer penalty-layer" role="dialog" aria-modal="true" aria-label="违约处罚结算">
    <div class="penalty-rays" aria-hidden="true"></div>
    <div class="penalty-modal">
      <div class="penalty-top">
        <span class="reward-kicker">CONTRACT BREACHED</span>
        <div class="penalty-seal">${icon('alertTriangle', 25)}</div>
        <h2>${esc(voice(state, 'penaltyTitle'))}</h2>
        <p>${r.penalties.some((p) => p.date) ? `${fmtMD(r.from || r.penalties[0].date)}${count > 1 ? ` 至 ${fmtMD(r.to || r.penalties[count - 1].date)}` : ''} · 共 ${count} 次违约` : `共 ${count} 次违约`}</p>
      </div>
      <div class="penalty-body">
        <div class="pen-list">${items}</div>
        ${itemsUsed.length ? `<div class="pen-items-used">${icon('bag', 13)}<span>本次自动使用道具：${charmUsed ? `免罚护符 ×${charmUsed}（豁免 ${r.planned - r.points} 点）` : ''}${charmUsed && potionUsed ? ' · ' : ''}${potionUsed ? `恢复药剂 ×${potionUsed}` : ''}</span></div>` : ''}
        <div class="pen-total">
          <span>本次合计扣除${r.planned > r.points ? `（应扣 ${r.planned} 点）` : ''}</span>
          <strong class="num">-${r.points}<i>属性点</i></strong>
        </div>
        <p class="pen-rule">${icon('info', 13)} 处罚规则：每日 06:00 刷新系统日，前一日未完成的每日任务按其属性奖励的 50%（向上取整，每项属性至少 1 点）扣除；属性最低扣至 0。加练不参与结算。免罚护符 / 恢复药剂会在结算时自动使用。</p>
        <p class="pen-encourage">${icon('flame', 13)} ${esc(voice(state, 'penaltyEncourage'))}</p>
        <button type="button" class="btn-primary btn-block btn-lg" data-action="penalty-close"><span>${esc(voice(state, 'penaltyBtn'))}</span>${icon('arrowRight', 17)}</button>
      </div>
    </div>
  </div>`;
}

function confirmModalHtml(m) {
  return `<div class="modal-layer confirm-layer" role="dialog" aria-modal="true" aria-label="${esc(m.title)}">
    <div class="confirm-card glass">
      <span class="confirm-ico ${m.danger ? 'danger' : ''}">${icon(m.icon || 'info', 22)}</span>
      <h3>${esc(m.title)}</h3>
      <p>${m.message}</p>
      <div class="confirm-actions">
        <button type="button" class="btn-ghost" data-action="confirm-no">取消</button>
        <button type="button" class="${m.danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm-yes">${esc(m.confirmText || '确定')}</button>
      </div>
    </div>
  </div>`;
}

function renderModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  const m = ui.modal;
  if (!m) {
    root.innerHTML = '';
    return;
  }
  if (m.type === 'reward') root.innerHTML = rewardModalHtml(m.result);
  else if (m.type === 'penalty') root.innerHTML = penaltyModalHtml(m.result);
  else if (m.type === 'confirm') root.innerHTML = confirmModalHtml(m);
}

/* ------------------------------- 数据导入 / 导出 ----------------------------- */

async function saveFile(filename, content, mime) {
  if (nativePlatform()) {
    const Filesystem = nativePlugin('Filesystem');
    const Share = nativePlugin('Share');
    if (Filesystem?.writeFile) {
      try {
        const res = await Filesystem.writeFile({
          path: filename,
          data: content,
          directory: 'CACHE',
          encoding: 'utf8',
        });
        if (Share?.share) {
          await Share.share({ title: filename, url: res.uri, dialogTitle: '分享或保存文件' });
          return true;
        }
        const uri = await Filesystem.getUri?.({ path: filename, directory: 'CACHE' });
        showToast(`文件已保存：${uri?.uri || filename}`, { icon: 'download', duration: 3600 });
        return true;
      } catch {
        return false;
      }
    }
  }
  try {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    return true;
  } catch {
    return false;
  }
}

async function exportData() {
  try {
    const backup = buildBackup(state);
    const ok = await saveFile(
      `ranti-system-backup-${today.replace(/-/g, '')}.json`,
      JSON.stringify(backup, null, 2),
      'application/json',
    );
    showToast(ok ? '备份文件已导出' : '导出失败，请检查存储权限后重试', {
      icon: ok ? 'download' : 'info',
      tone: ok ? undefined : 'danger',
    });
  } catch {
    showToast('导出失败，请更换浏览器后重试', { icon: 'info', tone: 'danger' });
  }
}

async function handleExportCsv(period) {
  try {
    const days = Number(period) === 30 ? 30 : 7;
    const csv = analyticsCsv(state, today, days);
    const ok = await saveFile(`ranti-system-analytics-${today.replace(/-/g, '')}-${days}d.csv`, csv, 'text/csv;charset=utf-8');
    showToast(ok ? `已导出近 ${days} 天训练数据 CSV` : '导出失败，请检查存储权限后重试', {
      icon: ok ? 'chart' : 'info',
      tone: ok ? undefined : 'danger',
    });
  } catch {
    showToast('导出失败，请稍后重试', { icon: 'info', tone: 'danger' });
  }
}

async function handleImportFile(file) {
  try {
    if (file.size > 5 * 1024 * 1024) {
      showToast('备份文件过大，无法识别', { icon: 'info', tone: 'danger' });
      return;
    }
    const text = await file.text();
    const imported = parseBackup(text);
    if (!imported) {
      showToast('无法识别这份备份文件，请确认选择了正确的 JSON 备份', {
        icon: 'info',
        tone: 'danger',
        duration: 3200,
      });
      return;
    }
    ui.pendingImport = imported;
    ui.modal = {
      type: 'confirm',
      action: 'import',
      danger: true,
      icon: 'upload',
      title: '导入这份备份？',
      message: `将恢复宿主「${esc(imported.user.name)}」的档案（Lv.${levelFromExp(imported.exp).level}，累计完成 ${imported.totals.completedTasks} 项任务）。<br><br>当前本机上的全部数据会被<b>覆盖</b>，且无法撤销。`,
      confirmText: '确认导入',
    };
    renderModal();
    AudioFX.play('tap');
  } catch {
    showToast('读取备份文件失败，请重试', { icon: 'info', tone: 'danger' });
  }
}

function handleConfirmYes() {
  const m = ui.modal;
  if (!m || m.type !== 'confirm') return;
  if (m.action === 'reset') {
    clearState();
    try {
      sessionStorage.clear();
    } catch {
      /* ignore */
    }
    location.reload();
    return;
  }
  if (m.action === 'import') {
    if (!ui.pendingImport) {
      ui.modal = null;
      renderModal();
      return;
    }
    state = ui.pendingImport;
    ui.pendingImport = null;
    today = systemDate();
    // 从备份恢复不追溯离线期间的违约处罚，从下一个 06:00 起按新规则结算
    state.settledThrough = addDays(today, -1);
    ensureDay(state, today);
    saveState(state);
    try {
      sessionStorage.setItem('ranti-just-imported', '1');
    } catch {
      /* ignore */
    }
    location.reload();
    return;
  }
  if (m.action === 'discard-editor') {
    ui.modal = null;
    renderModal();
    closeEditor();
    return;
  }
  if (m.action === 'abandon-contract') {
    ui.modal = null;
    renderModal();
    const res = abandonContract(state, new Date().toISOString());
    if (res.error) return;
    persist();
    renderPage();
    AudioFX.play('tap');
    AudioFX.haptic(10);
    showToast(`已放弃「${res.name}」，可随时重新签订`, { icon: 'contract' });
    return;
  }
  if (m.action === 'delete-custom') {
    const projectId = m.projectId;
    ui.modal = null;
    renderModal();
    const res = removeCustomProject(state, projectId, today, new Date().toISOString());
    if (res.error) {
      showToast('项目不存在或已被删除', { icon: 'info' });
      return;
    }
    persist();
    renderPage();
    AudioFX.play('tap');
    AudioFX.haptic(10);
    showToast(
      res.appliedToday
        ? `已删除「${res.name}」，今日课表已自动刷新`
        : res.pendingToday
          ? `已删除「${res.name}」，今日课表不变，明日 06:00 起生效`
          : `已删除「${res.name}」`,
      { icon: 'trash' },
    );
  }
}

/* --------------------------------- 交互动作 -------------------------------- */

function openResetConfirm() {
  ui.modal = {
    type: 'confirm',
    action: 'reset',
    danger: true,
    icon: 'trash',
    title: '解除系统绑定？',
    message:
      '此操作会清空本机上的宿主档案、任务记录、六维属性、成就与全部设置，且<b>无法恢复</b>。建议先在系统设置中导出数据备份。',
    confirmText: '确认解除绑定',
  };
  renderModal();
}

function handleAllocate(attr) {
  const res = allocatePoint(state, attr);
  if (!res) return;
  persist();
  ui.flashAttr = attr;
  AudioFX.play('tap');
  AudioFX.haptic(10);
  renderPage();
  showToast(`叮！${res.name} +1，剩余自由属性点 ${res.remaining}`, { icon: 'star', tone: 'gold' });
  if (res.leveledUp) {
    showToast(`${res.name}提升至 Lv.${res.levelAfter}`, { icon: 'arrowUp', tone: 'gold' });
  }
  res.unlocked.forEach((a) => {
    showToast(`解锁成就「${a.name}」`, { icon: 'trophy', tone: 'gold' });
  });
  setTimeout(() => {
    if (ui.flashAttr === attr) ui.flashAttr = null;
  }, 700);
}

function handleToggleSetting(key) {
  if (key === 'notify') {
    toggleNotifySetting();
    return;
  }
  if (!state?.settings || !['sound', 'haptics'].includes(key)) return;
  state.settings[key] = !state.settings[key];
  persist();
  if (key === 'sound' && state.settings.sound) AudioFX.play('tap');
  if (key === 'haptics' && state.settings.haptics) AudioFX.haptic(20);
  renderSheet();
}

/* --------------------------------- 系统通知 -------------------------------- */

async function toggleNotifySetting() {
  if (!state?.settings) return;
  if (state.settings.notify) {
    state.settings.notify = false;
    persist();
    renderSheet();
    showToast('已关闭每日提醒', { icon: 'bell' });
    return;
  }
  if (nativePlatform()) {
    const ok = await requestNativeNotify();
    if (!ok) {
      showToast('通知权限未开启，请在系统设置中允许「燃体系统」发送通知', { icon: 'info', tone: 'danger' });
      return;
    }
    state.settings.notify = true;
    persist();
    renderSheet();
    await scheduleNativeNotifications();
    showToast(`已开启每日 ${REFRESH_TEXT} 任务提醒与 21:00 结算预警`, { icon: 'bell', tone: 'gold' });
    return;
  }
  if (typeof Notification === 'undefined') {
    showToast('当前浏览器不支持系统通知', { icon: 'info', tone: 'danger' });
    return;
  }
  let perm = Notification.permission;
  if (perm === 'default') {
    try {
      perm = await Notification.requestPermission();
    } catch {
      perm = 'denied';
    }
  }
  if (perm !== 'granted') {
    showToast('通知权限未授予，请在浏览器设置中允许通知后重试', { icon: 'info', tone: 'danger' });
    return;
  }
  state.settings.notify = true;
  persist();
  renderSheet();
  showToast(`已开启每日 ${REFRESH_TEXT} 任务提醒与 21:00 结算预警`, { icon: 'bell', tone: 'gold' });
  checkNotifications(new Date());
}

async function requestNativeNotify() {
  const LN = nativePlugin('LocalNotifications');
  if (!LN) return true;
  try {
    let res = await LN.checkPermissions?.();
    if (res && res.display !== 'granted') res = await LN.requestPermissions?.();
    return !res || res.display === 'granted';
  } catch {
    return true;
  }
}

async function scheduleNativeNotifications() {
  const LN = nativePlugin('LocalNotifications');
  if (!LN?.schedule) return;
  try {
    await LN.cancel?.({ notifications: [{ id: 6001 }, { id: 6002 }] })?.catch?.(() => {});
    // allowWhileIdle + isExactNotification:false：Doze 下也能大致准点送达，
    // 同时避免 Android 12+ 首次排程时把用户拉到系统「闹钟和提醒」授权页
    const timer = { on: { hour: REFRESH_HOUR, minute: 0 }, allowWhileIdle: true, isExactNotification: false };
    await LN.schedule({
      notifications: [
        {
          id: 6001,
          title: '燃体系统 · 每日任务发布',
          body: `每日 ${REFRESH_TEXT} 系统刷新：新的一天任务已发布，完成后领取属性奖励。`,
          schedule: { ...timer, repeats: true },
        },
        {
          id: 6002,
          title: '燃体系统 · 结算预警',
          body: '距 06:00 系统结算还有 9 小时，尚未完成每日任务将扣除属性点。',
          schedule: { ...timer, on: { hour: 21, minute: 0 }, repeats: true },
        },
      ],
    });
  } catch {
    /* 原生通知排程失败时不影响 Web 端逻辑 */
  }
}

function fireWebNotification(title, body, tag) {
  try {
    const n = new Notification(title, {
      body,
      tag,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      lang: 'zh-CN',
    });
    n.onclick = () => {
      try {
        window.focus();
        n.close();
      } catch {
        /* ignore */
      }
    };
  } catch {
    /* ignore */
  }
}

/** 页面在前台时检查 06:00 / 21:00 两个提醒窗口（同一系统日只提醒一次） */
function checkNotifications(now = new Date()) {
  if (!state?.settings?.notify || nativePlatform()) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const d = systemDate(now);
  if (d !== today) return;
  const sent = state.settings.notifySent && typeof state.settings.notifySent === 'object' ? state.settings.notifySent : (state.settings.notifySent = {});
  const hour = now.getHours();
  const minute = now.getMinutes();
  let dirty = false;
  if (hour === REFRESH_HOUR && minute < 20 && !sent[`${d}:06`]) {
    sent[`${d}:06`] = now.toISOString();
    dirty = true;
    fireWebNotification(
      '燃体系统 · 每日任务已发布',
      voice(state, 'ready', { refresh: REFRESH_TEXT, name: state.user.name }),
      'ranti-0600',
    );
  }
  if (hour === 21 && minute < 20 && !sent[`${d}:21`]) {
    const day = ensureDay(state, d);
    const prog = dayProgress(day);
    if (prog.total > 0 && prog.done < prog.total) {
      sent[`${d}:21`] = now.toISOString();
      dirty = true;
      const pen = penaltyPreview(day);
      fireWebNotification(
        '燃体系统 · 距 06:00 结算还有 9 小时',
        `今日还剩 ${prog.total - prog.done} 项任务未完成${pen.points > 0 ? `，到 06:00 结算将扣除 ${pen.points} 点属性` : ''}。现在开始还来得及。`,
        'ranti-2100',
      );
    }
  }
  const keys = Object.keys(sent);
  for (const k of keys) {
    if (!k.startsWith(d)) {
      delete sent[k];
      dirty = true;
    }
  }
  if (dirty) persist();
}

/** 原生容器适配：返回键逐层关闭浮层，状态栏使用浅色图标，恢复前台时重新检查跨日 */
function initNative() {
  if (!nativePlatform()) return;
  document.documentElement.classList.add('is-native');
  const App = nativePlugin('App');
  try {
    App?.addListener?.('backButton', () => {
      if (ui.modal?.type === 'confirm') {
        ui.modal = null;
        ui.pendingImport = null;
        renderModal();
        return;
      }
      if (ui.modal) {
        ui.modal = null;
        renderModal();
        if (state?.onboarded) renderPage();
        return;
      }
      if (ui.sheet) {
        closeSheet();
        return;
      }
      if (ui.editor) {
        handleEditorClose();
        return;
      }
      if (ui.training) {
        closeTrainingOverlay();
        return;
      }
      if (ui.customOpen) {
        closeCustomPage();
        return;
      }
      if (ui.tab !== 'home' && state?.onboarded) {
        switchTab('home');
        return;
      }
      App.exitApp?.();
    });
    App?.addListener?.('appStateChange', ({ isActive }) => {
      if (isActive) onVisibilityChange();
    });
  } catch {
    /* ignore */
  }
  const SB = nativePlugin('StatusBar');
  try {
    SB?.setStyle?.({ style: 'DARK' });
    SB?.setBackgroundColor?.({ color: '#060d1a' });
  } catch {
    /* ignore */
  }
  if (state?.settings?.notify) scheduleNativeNotifications();
}

function handleAddBonus(exId) {
  const res = addBonusTask(state, today, exId);
  if (res.error) {
    const msg =
      res.error === 'limit'
        ? `今日加练次数已用完（${BONUS_TASK_LIMIT}/${BONUS_TASK_LIMIT}）`
        : res.error === 'exists'
          ? '这项加练已经在今日清单里了'
          : '当前计划暂不支持这个动作';
    showToast(msg, { icon: 'info' });
    return;
  }
  persist();
  renderPage();
  renderSheet();
  AudioFX.play('tap');
  AudioFX.haptic(10);
  showToast(`已加入加练：${res.task.name}`, { icon: 'plus' });
}

function handleSavePlan() {
  const s = ui.sheet;
  if (!s || s.type !== 'plan') return;
  if (s.draft.schedule.length < 3 || s.draft.schedule.length > 6) {
    showToast('每周需安排 3–6 天训练日', { icon: 'info' });
    return;
  }
  const res = changePlan(state, s.draft, today);
  persist();
  ui.sheet = null;
  renderSheet();
  renderPage();
  AudioFX.play('restEnd');
  AudioFX.haptic(14);
  showToast(res.appliedToday ? '新计划已生效，今日任务已刷新' : '新计划已保存，将于明日 06:00 生效', {
    icon: 'check',
  });
}

function handleDraftDay(day) {
  const s = ui.sheet;
  if (!s || s.type !== 'plan') return;
  const d = Number(day);
  const list = s.draft.schedule;
  if (list.includes(d)) {
    if (list.length <= 3) {
      showToast('每周至少安排 3 天训练，恢复同样重要', { icon: 'info' });
      return;
    }
    s.draft.schedule = list.filter((x) => x !== d);
  } else {
    if (list.length >= 6) {
      showToast('每周最多安排 6 天训练，至少留 1 天恢复日', { icon: 'info' });
      return;
    }
    s.draft.schedule = [...list, d].sort((a, b) => a - b);
  }
  renderSheet();
  AudioFX.play('tap');
  AudioFX.haptic(6);
}

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 降级到 execCommand */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function handleCopyShareCode() {
  const s = ui.sheet;
  if (!s || s.type !== 'share' || !s.code) return;
  const ok = await copyTextToClipboard(s.code);
  if (ok) {
    AudioFX.play('tap');
    AudioFX.haptic(10);
    showToast('分享码已复制，快发给朋友吧', { icon: 'copy', tone: 'gold' });
  } else {
    showToast('复制失败，请长按分享码手动复制', { icon: 'info', tone: 'danger' });
  }
}

function handleConfirmImportShare() {
  const s = ui.sheet;
  if (!s || s.type !== 'shareImport') return;
  const raw = String(s.draft || document.getElementById('share-import-text')?.value || '').trim();
  s.draft = raw;
  const res = importCustomFromCode(state, raw, new Date().toISOString());
  if (!res.ok) {
    s.error = res.message || '分享码无法识别';
    renderSheet();
    AudioFX.haptic(20);
    return;
  }
  persist();
  ui.sheet = null;
  renderSheet();
  ui.tab = 'plan';
  ui.customOpen = true;
  renderPage({ resetScroll: true });
  AudioFX.play('restEnd');
  AudioFX.haptic([16, 40, 16]);
  showToast(`已导入「${res.project.name}」，可继续编辑`, { icon: 'download', tone: 'gold' });
  openCustomEditor(res.project);
}

function handleUseCustomToday(projectId) {
  const project = (state.customProjects || []).find((p) => p.id === projectId);
  const res = applyCustomProjectToday(state, projectId, today, new Date().toISOString());
  if (res.error) {
    const msg =
      res.error === 'started'
        ? '今日已开始训练，无法替换今日课表；可设为固定排期，明日 06:00 起生效'
        : res.error === 'rest'
          ? `这个项目在${WEEK_LONG[weekdayOf(today)]}没有安排训练动作，也没有手动动作组可应用`
          : res.error === 'empty'
            ? '这个项目里还没有训练动作'
            : '自定义项目不存在';
    showToast(msg, { icon: 'info', tone: res.error === 'started' ? 'danger' : undefined });
    return;
  }
  persist();
  renderPage();
  AudioFX.play('restEnd');
  AudioFX.haptic(14);
  showToast(`今日课表已切换为「${project.name}」· 共 ${res.count} 项`, { icon: 'sliders', tone: 'gold' });
}

function openDeleteCustomConfirm(projectId) {
  const p = (state.customProjects || []).find((x) => x.id === projectId);
  if (!p) return;
  const weekdays = projectWeekdays(p);
  ui.modal = {
    type: 'confirm',
    action: 'delete-custom',
    projectId,
    danger: true,
    icon: 'trash',
    title: '删除这个自定义项目？',
    message: `将永久删除「${esc(p.name)}」及其 ${projectTotalTasks(p)} 个训练动作。${
      weekdays.length ? '如果其中包含今天且今日尚未训练，今日课表会自动恢复为系统计划；其它已排期的日子也会恢复。' : ''
    }`,
    confirmText: '确认删除',
  };
  renderModal();
}

/* ----------------------------- 自定义编辑器操作 ----------------------------- */

function handleEditorAddTask() {
  const ed = ui.editor;
  if (!ed) return;
  const entry = ensureEditorEntry(ed);
  if (entry.tasks.length >= CUSTOM_LIMITS.maxTasks) {
    showToast(`${ed.activeDay === '*' ? '手动动作组' : WEEK_LONG[Number(ed.activeDay)]}最多 ${CUSTOM_LIMITS.maxTasks} 个训练动作`, { icon: 'info' });
    return;
  }
  const def = defaultCustomTask('bodyweight');
  def.name = `训练动作 ${entry.tasks.length + 1}`;
  entry.tasks.push(def);
  ed.openId = def.id;
  ed.dirty = true;
  renderEditor(true);
  AudioFX.play('tap');
  AudioFX.haptic(8);
  requestAnimationFrame(() => {
    const el = document.querySelector(`.ce-item[data-tid="${def.id}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  });
}

function handleEditorToggleTask(tid) {
  const ed = ui.editor;
  if (!ed) return;
  ed.openId = ed.openId === tid ? null : tid;
  renderEditor(true);
}

function handleEditorTaskSet(el) {
  const ed = ui.editor;
  if (!ed) return;
  const entry = editorEntry(ed);
  const def = entry?.tasks.find((t) => t.id === el.dataset.tid);
  if (!def) return;
  const field = el.dataset.field;
  const value = el.dataset.value;
  if (field === 'perSide') {
    def.perSide = value === '1';
  } else if (field === 'kind') {
    if (!CUSTOM_KINDS[value] || def.kind === value) return;
    def.kind = value;
    def.mode = defaultCustomMode(value);
    def.perSide = false;
    def.equipment = value === 'equipment' ? '哑铃' : '';
    if (value === 'cardio' && (!def.minutes || def.minutes < 5)) def.minutes = 10;
    if (value === 'stretch' && def.cues.length && def.cues.every((c) => c.includes('保持'))) def.cues = [];
  } else if (field === 'mode') {
    if (!CUSTOM_MODES[value]) return;
    def.mode = value;
    if (value !== 'reps') def.perSide = false;
  } else if (field === 'intensity') {
    if (!CUSTOM_INTENSITIES[value]) return;
    def.intensity = value;
  } else if (field === 'focus') {
    if (value !== 'auto' && !ATTR_ORDER.includes(value)) return;
    def.focus = value;
  } else if (field === 'progression') {
    if (!CUSTOM_PROGRESSION[value]) return;
    def.progression = value;
  } else if (field === 'superset') {
    if (entry.circuit?.enabled) return;
    def.superset = value === '1';
  } else if (field === 'equipment') {
    def.equipment = value === def.equipment ? '' : value;
  } else {
    return;
  }
  ed.dirty = true;
  renderEditor(true);
  AudioFX.play('tap');
  AudioFX.haptic(6);
}

function handleEditorProjectDay(day) {
  const ed = ui.editor;
  if (!ed) return;
  const key = String(day);
  if (key !== '*' && !/^[0-6]$/.test(key)) return;
  if (ed.activeDay === key) return;
  ed.activeDay = key;
  ed.openId = null;
  renderEditor(true);
  AudioFX.play('tap');
  AudioFX.haptic(6);
}

function handleEditorClearDay() {
  const ed = ui.editor;
  if (!ed) return;
  const entry = editorEntry(ed);
  if (!entry || !entry.tasks.length) return;
  const key = ed.activeDay;
  const label = key === '*' ? '手动动作组' : `${WEEK_LONG[Number(key)]}课表`;
  entry.tasks = [];
  entry.circuit = defaultCircuit();
  delete ed.draft.plan[key];
  ed.openId = null;
  ed.dirty = true;
  renderEditor(true);
  AudioFX.play('tap');
  AudioFX.haptic(8);
  showToast(`已清空${label}`, { icon: 'trash' });
}

function handleEditorProjectSet(el) {
  const ed = ui.editor;
  if (!ed) return;
  const d = ed.draft;
  if (!d.cycle) d.cycle = { mode: 'every', weeks: 4, startDate: today };
  const field = el.dataset.field;
  const value = el.dataset.value;
  if (field === 'cycleMode') {
    if (!CYCLE_MODES[value]) return;
    d.cycle.mode = value;
    if (value === 'cycle') d.cycle.weeks = clamp(Number(d.cycle.weeks) || 4, CYCLE_WEEKS_MIN, CYCLE_WEEKS_MAX);
    if (!d.cycle.startDate) d.cycle.startDate = today;
  } else if (field === 'circuitEnabled') {
    const entry = ensureEditorEntry(ed);
    entry.circuit.enabled = value === '1';
    if (entry.circuit.enabled) {
      entry.circuit.rounds = clamp(Number(entry.circuit.rounds) || 3, CIRCUIT_LIMITS.roundsMin, CIRCUIT_LIMITS.roundsMax);
      entry.circuit.rest = clamp(Number(entry.circuit.rest) || 60, CIRCUIT_LIMITS.restMin, CIRCUIT_LIMITS.restMax);
    }
  } else {
    return;
  }
  ed.dirty = true;
  renderEditor(true);
  AudioFX.play('tap');
  AudioFX.haptic(6);
}

function handleEditorProjectNum(el, commit = false) {
  const ed = ui.editor;
  if (!ed) return;
  const d = ed.draft;
  const key = el.dataset.pnum;
  if (!d.cycle) d.cycle = { mode: 'every', weeks: 4, startDate: today };
  const n = Number(el.value);
  const fallback = {
    cycleWeeks: 4,
    circuitRounds: 3,
    circuitRest: 60,
  }[key];
  if (fallback == null) return;
  const limits = {
    cycleWeeks: [CYCLE_WEEKS_MIN, CYCLE_WEEKS_MAX],
    circuitRounds: [CIRCUIT_LIMITS.roundsMin, CIRCUIT_LIMITS.roundsMax],
    circuitRest: [CIRCUIT_LIMITS.restMin, CIRCUIT_LIMITS.restMax],
  }[key];
  const val = el.value === '' || !Number.isFinite(n) ? fallback : clamp(Math.round(n), limits[0], limits[1]);
  if (key === 'cycleWeeks') {
    d.cycle.weeks = val;
  } else {
    const entry = ensureEditorEntry(ed);
    if (key === 'circuitRounds') entry.circuit.rounds = val;
    else entry.circuit.rest = val;
  }
  ed.dirty = true;
  if (commit) {
    el.value = String(val);
    renderEditor(true);
  } else {
    const entry = editorEntry(ed);
    entry?.tasks.forEach((t) => updateEditorPreview(t.id));
  }
}

function handleEditorMoveTask(tid, dir) {
  const ed = ui.editor;
  if (!ed) return;
  const list = editorEntry(ed)?.tasks;
  if (!list) return;
  const i = list.findIndex((t) => t.id === tid);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  ed.dirty = true;
  renderEditor(true);
  AudioFX.play('tap');
  AudioFX.haptic(6);
}

function handleEditorDeleteTask(tid) {
  const ed = ui.editor;
  if (!ed) return;
  const entry = editorEntry(ed);
  const list = entry?.tasks;
  if (!list) return;
  const i = list.findIndex((t) => t.id === tid);
  if (i < 0) return;
  list.splice(i, 1);
  if (!list.length) delete ed.draft.plan[ed.activeDay];
  if (ed.openId === tid) ed.openId = list[Math.min(i, list.length - 1)]?.id || null;
  ed.dirty = true;
  renderEditor(true);
  AudioFX.play('tap');
  AudioFX.haptic(8);
}

function handleEditorClose() {
  const ed = ui.editor;
  if (!ed) return;
  if (ed.dirty) {
    ui.modal = {
      type: 'confirm',
      action: 'discard-editor',
      danger: true,
      icon: 'edit',
      title: '放弃未保存的修改？',
      message: '关闭后，这次在编辑器里做的修改将会丢失。',
      confirmText: '放弃修改',
    };
    renderModal();
    return;
  }
  closeEditor();
}

function handleEditorSave() {
  const ed = ui.editor;
  if (!ed) return;
  const d = ed.draft;
  if (!String(d.name || '').trim()) {
    showToast('请先填写项目名称', { icon: 'info' });
    document.getElementById('ce-name')?.focus();
    return;
  }
  if (!draftPlanSummary(d).count) {
    showToast('至少添加 1 个训练动作（任意星期或手动动作组都行）', { icon: 'info' });
    return;
  }
  for (const key of [...WEEK_ORDER.map(String), '*']) {
    const entry = d.plan[key];
    if (!entry?.tasks?.length) continue;
    const blank = entry.tasks.find((t) => !String(t.name || '').trim());
    if (blank) {
      ed.activeDay = key;
      ed.openId = blank.id;
      renderEditor(true);
      showToast('有训练动作还没填写名称', { icon: 'info' });
      requestAnimationFrame(() => {
        document.querySelector(`.ce-item[data-tid="${blank.id}"]`)?.scrollIntoView({ block: 'nearest' });
      });
      return;
    }
  }
  const res = saveCustomProject(state, d, today, new Date().toISOString());
  if (res.error) {
    const msg =
      res.error === 'limit'
        ? `自定义项目最多保存 ${CUSTOM_LIMITS.maxProjects} 个，请先删除不用的项目`
        : res.error === 'name'
          ? '请先填写项目名称'
          : res.error === 'empty'
            ? '至少添加 1 个训练动作'
            : '项目内容不完整，请检查后再保存';
    showToast(msg, { icon: 'info', tone: 'danger' });
    return;
  }
  persist();
  ui.editor = null;
  renderEditor(false);
  ui.tab = 'plan';
  ui.customOpen = true;
  renderPage({ resetScroll: true });
  AudioFX.play('restEnd');
  AudioFX.haptic([16, 40, 16]);
  const msg = res.appliedToday
    ? `已保存，今日课表已按「${res.project.name}」刷新`
    : res.pendingToday
      ? `已保存；今日课表不变，下一个 06:00 起生效`
      : `已保存自定义项目「${res.project.name}」`;
  showToast(msg, { icon: 'check', tone: res.appliedToday ? 'gold' : undefined });
  if (res.took.length) {
    const t = res.took[0];
    const days = t.days.map((x) => WEEK_LONG[x]).join('、');
    showToast(`${days}已由本项目接管${res.took.length > 1 ? `（共接管 ${res.took.length} 个项目）` : `，原为「${t.name}」`}`, {
      icon: 'calendar',
    });
  }
}

function handleObSet(el) {
  const ob = ui.onboarding;
  if (!ob || ob.phase !== 'form') return;
  const key = el.dataset.key;
  const raw = el.dataset.value;
  if (!['goal', 'level', 'daysPerWeek', 'dailyMinutes'].includes(key)) return;
  ob.draft[key] = key === 'daysPerWeek' || key === 'dailyMinutes' ? Number(raw) : raw;
  AudioFX.play('tap');
  AudioFX.haptic(6);
  renderOnboarding();
}

function handleObGenerate() {
  const ob = ui.onboarding;
  if (!ob || ob.phase !== 'form') return;
  ob.phase = 'generating';
  renderOnboarding();
  AudioFX.play('start');
  AudioFX.haptic(10);
  clearTimeout(onboardingTimer);
  onboardingTimer = setTimeout(() => {
    if (!ui.onboarding || ui.onboarding.phase !== 'generating') return;
    const pending = createInitialState(ui.onboarding.draft, new Date());
    const d = systemDate();
    ensureDay(pending, d);
    ui.onboarding.pending = pending;
    ui.onboarding.previewDate = d;
    ui.onboarding.phase = 'result';
    renderOnboarding();
    AudioFX.play('restEnd');
  }, 1700);
}

function enterAppFromOnboarding() {
  const ob = ui.onboarding;
  const pending = ob?.pending;
  if (!pending) return;
  clearTimeout(onboardingTimer);
  state = pending;
  today = systemDate();
  ensureDay(state, today);
  ensureDailyEvent(state, today, new Date());
  state.onboarded = true;
  persist();
  ui.onboarding = null;
  ui.tab = 'home';
  renderShell();
  renderPage({ resetScroll: true, animate: true });
  AudioFX.play('levelUp');
  AudioFX.haptic([16, 40, 16]);
  fireConfetti('small');
  showToast('叮！系统绑定成功，今日任务已发布', { icon: 'sparkles' });
}

function handleQuestClaim(id) {
  const res = claimSideQuest(state, id, new Date().toISOString());
  if (res.error) {
    const msg =
      res.error === 'claimed' ? '这项支线奖励已经领取过了' : res.error === 'incomplete' ? '支线目标尚未完成' : '支线任务不存在';
    showToast(msg, { icon: 'info' });
    return;
  }
  persist();
  renderPage();
  AudioFX.play('restEnd');
  AudioFX.haptic([14, 36, 14]);
  const rw = res.reward || {};
  const text = [rw.exp ? `经验 +${rw.exp}` : '', rw.freePoints ? `自由属性点 +${rw.freePoints}` : ''].filter(Boolean).join(' · ');
  showToast(`支线任务「${res.quest.name}」完成 · ${text}`, { icon: 'target', tone: 'gold' });
  (res.unlocked || []).forEach((a) => showToast(`解锁成就「${a.name}」`, { icon: 'trophy', tone: 'gold' }));
}

function handleUseTemplate(id) {
  const res = importTemplate(state, id, new Date().toISOString());
  if (!res.ok) {
    showToast(res.message || '模板无法导入', { icon: 'info', tone: 'danger' });
    return;
  }
  persist();
  renderPage();
  AudioFX.play('restEnd');
  AudioFX.haptic([16, 40, 16]);
  showToast(`已添加模板「${res.project.name}」，可继续编辑`, { icon: 'clipboard', tone: 'gold' });
  openCustomEditor(res.project);
}

function handleEventClaim() {
  const res = claimDailyEvent(state, today, new Date().toISOString());
  if (res.error) {
    showToast(res.error === 'done' ? '今日补给已经领取过了' : '当前没有可领取的补给', { icon: 'info' });
    return;
  }
  persist();
  renderPage();
  AudioFX.play('levelUp');
  AudioFX.haptic([16, 36, 16]);
  const rw = res.reward || {};
  const text = [rw.exp ? `经验 +${rw.exp}` : '', rw.freePoints ? `自由属性点 +${rw.freePoints}` : ''].filter(Boolean).join(' · ');
  showToast(`补给已领取 · ${text}`, { icon: 'gift', tone: 'gold' });
}

function handleEventAccept() {
  const res = acceptTrial(state, today, new Date().toISOString());
  if (res.error) {
    showToast(res.error === 'done' ? '今日试炼已接受或已结束' : '当前没有可接受的试炼', { icon: 'info' });
    return;
  }
  persist();
  renderPage();
  AudioFX.play('restEnd');
  AudioFX.haptic([14, 36, 14]);
  showToast(`已接受隐藏试炼：${res.task.name}，已加入今日加练`, { icon: 'zap', tone: 'gold' });
}

function handleShopBuy(id) {
  const res = buyShopItem(state, id, new Date().toISOString());
  if (res.error) {
    const msg =
      res.error === 'points'
        ? '自由属性点不足'
        : res.error === 'owned'
          ? '已经拥有这个称号了'
          : res.error === 'locked'
            ? '尚未满足兑换条件'
            : '商品不存在';
    showToast(msg, { icon: 'info', tone: 'danger' });
    AudioFX.haptic(16);
    return;
  }
  persist();
  renderSheet();
  renderPage();
  AudioFX.play(res.item.type === 'title' ? 'levelUp' : 'complete');
  AudioFX.haptic([14, 36, 14]);
  showToast(`兑换成功「${res.item.name}」· 剩余 ${res.remaining} 自由属性点`, { icon: 'bag', tone: 'gold' });
}

function handleShopEquip(titleId) {
  const id = titleId && titleId !== 'none' ? titleId : null;
  const res = equipTitle(state, id);
  if (res.error) {
    showToast('尚未拥有这个称号', { icon: 'info', tone: 'danger' });
    return;
  }
  persist();
  renderSheet();
  renderPage();
  AudioFX.play('tap');
  AudioFX.haptic(8);
  const info = id ? titleInfo(id) : null;
  showToast(info ? `已装备称号「${info.name}」` : '已卸下称号', { icon: 'star', tone: info ? 'gold' : undefined });
}

function handleContractSign(days) {
  const res = signContract(state, Number(days), today, new Date().toISOString());
  if (res.error) {
    const msg =
      res.error === 'active' ? '已有一份进行中的契约' : res.error === 'broken' ? '当前契约待补签，请先处理补签' : '契约类型不存在';
    showToast(msg, { icon: 'info', tone: 'danger' });
    return;
  }
  persist();
  ui.sheet = null;
  renderSheet();
  renderPage();
  AudioFX.play('levelUp');
  AudioFX.haptic([16, 40, 16]);
  showToast(`已签订「${res.contract.name}」· 每天 ${REFRESH_TEXT} 结算前一日是否全清`, { icon: 'contract', tone: 'gold' });
}

function handleContractMakeupPoints() {
  const res = usePointsForMakeup(state, today, new Date().toISOString());
  if (res.error) {
    showToast(res.error === 'points' ? `自由属性点不足（需要 ${MAKEUP_COST} 点）` : '当前没有待补签的契约', {
      icon: 'info',
      tone: 'danger',
    });
    return;
  }
  persist();
  renderPage();
  AudioFX.play('restEnd');
  AudioFX.haptic([14, 36, 14]);
  showToast(`已消耗 ${res.cost} 自由属性点完成补签 · 契约进度 ${res.progress}/${res.days}`, {
    icon: 'contract',
    tone: 'gold',
  });
  if (res.completed) showToast(`契约达成「${res.completed.name}」！`, { icon: 'medal', tone: 'gold' });
}

function openContractAbandonConfirm() {
  const c = activeContract(state);
  if (!c) return;
  if (ui.sheet) {
    ui.sheet = null;
    renderSheet();
  }
  ui.modal = {
    type: 'confirm',
    action: 'abandon-contract',
    danger: true,
    icon: 'contract',
    title: `放弃「${esc(c.name)}」？`,
    message: `当前已履约 ${c.done.length}/${c.days} 天。放弃后契约立即失效，已获得的进度不会保留，之后可以重新签订新的契约。`,
    confirmText: '确认放弃',
  };
  renderModal();
}

function handlePersonaSet(id) {
  if (!PERSONAS[id] || state.settings.persona === id) return;
  state.settings.persona = id;
  persist();
  renderSheet();
  renderPage();
  AudioFX.play('tap');
  AudioFX.haptic(8);
  showToast(`系统人格已切换为「${PERSONAS[id].name}」`, { icon: PERSONAS[id].icon, tone: 'gold' });
}

function handleAction(action, el) {
  switch (action) {
    /* onboarding */
    case 'ob-start': {
      if (!ui.onboarding) return;
      ui.onboarding.phase = 'form';
      renderOnboarding();
      AudioFX.play('tap');
      break;
    }
    case 'ob-set':
      handleObSet(el);
      break;
    case 'ob-generate':
      handleObGenerate();
      break;
    case 'ob-enter':
      enterAppFromOnboarding();
      break;

    /* navigation */
    case 'go-tab':
      switchTab(el.dataset.tab);
      break;
    case 'open-custom':
      openCustomPage();
      break;
    case 'back-plan':
      closeCustomPage();
      break;
    case 'open-settings':
      openSheet({ type: 'settings' });
      break;
    case 'close-sheet':
      closeSheet();
      break;
    case 'open-custom-from-settings':
      closeSheet();
      openCustomPage();
      break;

    /* system panels */
    case 'open-terminal':
      markAnnouncementsRead(state);
      persist();
      renderPage();
      openSheet({ type: 'terminal' });
      break;
    case 'open-shop':
      openSheet({ type: 'shop' });
      break;
    case 'open-analytics':
      openSheet({ type: 'analytics', period: 7 });
      break;
    case 'analytics-period':
      if (ui.sheet?.type === 'analytics') {
        ui.sheet.period = Number(el.dataset.period) === 30 ? 30 : 7;
        renderSheet();
        AudioFX.play('tap');
        AudioFX.haptic(6);
      }
      break;
    case 'export-csv':
      handleExportCsv(el.dataset.period || ui.sheet?.period || 7);
      break;
    case 'open-codex':
      openSheet({ type: 'codex', focus: null });
      break;
    case 'codex-open':
      openSheet({ type: 'codex', focus: el.dataset.id || null });
      break;
    case 'codex-select':
      if (ui.sheet?.type === 'codex') {
        ui.sheet.focus = el.dataset.id || null;
        renderSheet();
        AudioFX.play('tap');
        AudioFX.haptic(6);
      }
      break;
    case 'shop-buy':
      handleShopBuy(el.dataset.id);
      break;
    case 'shop-equip':
      handleShopEquip(el.dataset.title);
      break;
    case 'persona-set':
      handlePersonaSet(el.dataset.id);
      break;

    /* contract & events & side quests */
    case 'open-contract-sheet':
      openSheet({ type: 'contract' });
      break;
    case 'contract-sign':
      handleContractSign(el.dataset.days);
      break;
    case 'contract-abandon':
      openContractAbandonConfirm();
      break;
    case 'contract-makeup-points':
      handleContractMakeupPoints();
      break;
    case 'event-claim':
      handleEventClaim();
      break;
    case 'event-accept':
      handleEventAccept();
      break;
    case 'quest-claim':
      handleQuestClaim(el.dataset.id);
      break;
    case 'use-template':
      handleUseTemplate(el.dataset.id);
      break;

    /* tasks */
    case 'start-task':
      openTraining(el.dataset.uid);
      break;
    case 'open-bonus-sheet':
      openSheet({ type: 'bonus' });
      break;
    case 'add-bonus':
      handleAddBonus(el.dataset.ex);
      break;

    /* training */
    case 'close-training':
      closeTrainingOverlay();
      break;
    case 'training-primary':
      handleTrainingPrimary();
      break;
    case 'skip-rest':
      skipRest();
      break;
    case 'reset-step':
      resetHoldStep();
      break;
    case 'reset-timer':
      resetDurationTimer();
      break;
    case 'tr-switch':
      switchTrainingTask(el.dataset.uid);
      break;

    /* reward & confirm */
    case 'reward-close':
      ui.modal = null;
      renderModal();
      evaluateRollover(new Date());
      if (state?.onboarded) renderPage();
      break;
    case 'penalty-close':
      ui.modal = null;
      renderModal();
      if (state?.onboarded) renderPage();
      AudioFX.play('tap');
      AudioFX.haptic(8);
      break;
    case 'confirm-no':
      ui.modal = null;
      ui.pendingImport = null;
      renderModal();
      break;
    case 'confirm-yes':
      handleConfirmYes();
      break;

    /* custom training */
    case 'open-custom-editor-create':
      openCustomEditor(null);
      break;
    case 'open-custom-editor': {
      const project = (state.customProjects || []).find((p) => p.id === el.dataset.id);
      if (project) openCustomEditor(project);
      break;
    }
    case 'custom-use-today':
      handleUseCustomToday(el.dataset.id);
      break;
    case 'delete-custom-project':
      openDeleteCustomConfirm(el.dataset.id);
      break;
    case 'open-share-sheet': {
      const project = (state.customProjects || []).find((p) => p.id === el.dataset.id);
      if (!project) break;
      const includeCues = false;
      const code = encodeShareCode(project, { includeCues });
      openSheet({ type: 'share', projectId: project.id, includeCues, code });
      break;
    }
    case 'share-toggle-cues': {
      const s = ui.sheet;
      if (!s || s.type !== 'share') break;
      const project = (state.customProjects || []).find((p) => p.id === s.projectId);
      if (!project) break;
      s.includeCues = !s.includeCues;
      s.code = encodeShareCode(project, { includeCues: s.includeCues });
      renderSheet();
      AudioFX.play('tap');
      AudioFX.haptic(6);
      break;
    }
    case 'open-share-import':
      openSheet({ type: 'shareImport', draft: '', error: '' });
      break;
    case 'copy-share-code':
      handleCopyShareCode();
      break;
    case 'confirm-import-share':
      handleConfirmImportShare();
      break;
    case 'ce-close':
      handleEditorClose();
      break;
    case 'ce-save':
      handleEditorSave();
      break;
    case 'ce-add-task':
      handleEditorAddTask();
      break;
    case 'ce-toggle-task':
      handleEditorToggleTask(el.dataset.tid);
      break;
    case 'ce-task-set':
      handleEditorTaskSet(el);
      break;
    case 'ce-proj-day':
      handleEditorProjectDay(el.dataset.day);
      break;
    case 'ce-clear-day':
      handleEditorClearDay();
      break;
    case 'ce-proj-set':
      handleEditorProjectSet(el);
      break;
    case 'ce-move-task':
      handleEditorMoveTask(el.dataset.tid, Number(el.dataset.dir));
      break;
    case 'ce-del-task':
      handleEditorDeleteTask(el.dataset.tid);
      break;

    /* attrs */
    case 'allocate':
      handleAllocate(el.dataset.attr);
      break;

    /* plan */
    case 'open-plan-sheet': {
      const u = state.user;
      openSheet({
        type: 'plan',
        draft: {
          goal: u.goal,
          level: u.level,
          dailyMinutes: u.dailyMinutes,
          schedule: [...u.schedule],
        },
      });
      break;
    }
    case 'draft-set': {
      const s = ui.sheet;
      if (!s || s.type !== 'plan') return;
      const key = el.dataset.key;
      if (!['goal', 'level', 'dailyMinutes'].includes(key)) return;
      s.draft[key] = key === 'dailyMinutes' ? Number(el.dataset.value) : el.dataset.value;
      renderSheet();
      AudioFX.play('tap');
      AudioFX.haptic(6);
      break;
    }
    case 'draft-day':
      handleDraftDay(el.dataset.day);
      break;
    case 'save-plan':
      handleSavePlan();
      break;

    /* settings */
    case 'toggle-setting':
      handleToggleSetting(el.dataset.key);
      break;
    case 'export-data':
      exportData();
      break;
    case 'import-data':
      document.getElementById('import-file')?.click();
      break;
    case 'reset-data':
      openResetConfirm();
      break;
    default:
      break;
  }
}

function onClick(e) {
  const el = e.target.closest?.('[data-action]');
  if (!el || !shellEl.contains(el)) return;
  if (el.disabled) return;
  handleAction(el.dataset.action, el, e);
}

function onInput(e) {
  const t = e.target;
  if (!t) return;
  if (t.id === 'ob-name' && ui.onboarding?.draft) {
    ui.onboarding.draft.name = t.value;
    return;
  }
  if (t.id === 'share-import-text' && ui.sheet?.type === 'shareImport') {
    ui.sheet.draft = t.value;
    return;
  }
  const ed = ui.editor;
  if (!ed) return;
  if (t.dataset?.pnum) {
    handleEditorProjectNum(t, false);
    return;
  }
  if (t.dataset?.pfield) {
    const key = t.dataset.pfield;
    if (key === 'name' || key === 'note') {
      ed.draft[key] = t.value;
      ed.dirty = true;
    }
    return;
  }
  const tid = t.dataset?.tid;
  const field = t.dataset?.cfield;
  if (tid && field) {
    const def = editorEntry(ed)?.tasks.find((x) => x.id === tid);
    if (!def) return;
    ed.dirty = true;
    if (field === 'name') {
      def.name = t.value.slice(0, CUSTOM_LIMITS.taskName);
    } else if (field === 'cues') {
      def.cues = t.value
        .split(/\r?\n/)
        .map((x) => x.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(0, CUSTOM_LIMITS.cueCount)
        .map((x) => Array.from(x).slice(0, CUSTOM_LIMITS.cueLen).join(''));
    } else if (['sets', 'reps', 'secs', 'minutes', 'rest'].includes(field)) {
      const n = Number(t.value);
      if (t.value !== '' && Number.isFinite(n)) def[field] = Math.round(n);
    } else if (['equipment', 'load', 'target'].includes(field)) {
      def[field] = t.value;
    }
    updateEditorPreview(tid);
  }
}

function onChange(e) {
  const t = e.target;
  if (t?.id === 'settings-name') {
    const next = renameHost(state, t.value);
    t.value = next;
    persist();
    renderPage();
    AudioFX.play('tap');
    showToast('已更新宿主称呼', { icon: 'user' });
    return;
  }
  if (t?.id === 'import-file') {
    const file = t.files?.[0];
    t.value = '';
    if (file) handleImportFile(file);
    return;
  }
  const ed = ui.editor;
  if (ed && t?.dataset?.pnum) {
    handleEditorProjectNum(t, true);
    return;
  }
  if (ed && t?.dataset?.tid && t?.dataset?.cfield) {
    const def = editorEntry(ed)?.tasks.find((x) => x.id === t.dataset.tid);
    const field = t.dataset.cfield;
    if (!def) return;
    if (['sets', 'reps', 'secs', 'minutes', 'rest'].includes(field)) {
      const limits = {
        sets: [CUSTOM_LIMITS.setsMin, CUSTOM_LIMITS.setsMax],
        reps: [CUSTOM_LIMITS.repsMin, CUSTOM_LIMITS.repsMax],
        secs: [CUSTOM_LIMITS.secsMin, CUSTOM_LIMITS.secsMax],
        minutes: [CUSTOM_LIMITS.minutesMin, CUSTOM_LIMITS.minutesMax],
        rest: [CUSTOM_LIMITS.restMin, CUSTOM_LIMITS.restMax],
      }[field];
      const fallback = { sets: 3, reps: 12, secs: 30, minutes: 5, rest: 45 }[field];
      const n = Number(t.value);
      def[field] = t.value === '' || !Number.isFinite(n) ? fallback : clamp(Math.round(n), limits[0], limits[1]);
      t.value = String(def[field]);
      ed.dirty = true;
      updateEditorPreview(t.dataset.tid);
    }
  }
}

function onKeydown(e) {
  const t = e.target;
  if (e.key === 'Escape') {
    if (ui.modal?.type === 'confirm') {
      ui.modal = null;
      ui.pendingImport = null;
      renderModal();
      return;
    }
    if (ui.modal?.type === 'penalty') {
      ui.modal = null;
      renderModal();
      if (state?.onboarded) renderPage();
      return;
    }
    if (ui.sheet) {
      closeSheet();
      return;
    }
    if (ui.editor) {
      handleEditorClose();
      return;
    }
    if (ui.training) closeTrainingOverlay();
    return;
  }
  if (e.key === 'Enter') {
    if (t?.id === 'ob-name' && ui.onboarding?.phase === 'form') {
      e.preventDefault();
      document.querySelector('[data-action="ob-generate"]')?.click();
    } else if (t?.id === 'settings-name') {
      t.blur();
    }
  }
}

/* --------------------------------- 全局循环 -------------------------------- */

function evaluateRollover(now = new Date()) {
  const d = systemDate(now);
  if (!state?.onboarded || d === today) return false;
  // 训练、弹窗、编辑器进行中时延后结算；关闭后由对应动作或下一次 tick 触发
  if (ui.training || ui.modal || ui.editor) return false;
  today = d;
  const settled = settlePendingDays(state, today, now.toISOString());
  const day = ensureDay(state, today);
  const ev = ensureDailyEvent(state, today, now);
  persist();
  const contractEvents = settled.contractEvents || [];
  const itemToasts = (settled.itemsUsed || []).map((u) => ({
    text:
      u.item === 'charm'
        ? `${fmtMD(u.date)} 免罚护符生效 · 处罚完全豁免（应扣 ${u.saved} 点）`
        : `${fmtMD(u.date)} 恢复药剂生效 · 少扣 ${u.saved} 点属性`,
    icon: u.item === 'charm' ? 'shield' : 'heartPulse',
    tone: 'gold',
  }));
  const contractToasts = contractEvents.map((ce) => ({
    text:
      ce.type === 'broken'
        ? `契约中断：${fmtMD(ce.date)} 未全清，请在下一个 ${REFRESH_TEXT} 前补签`
        : ce.type === 'completed'
          ? `契约达成：${ce.name} · 称号「${ce.title?.name || '契约称号'}」已发放`
          : ce.type === 'failed'
            ? `契约失效：${ce.name} 补签超时`
            : `契约事件：${ce.name}`,
    icon: 'contract',
    tone: ce.type === 'failed' ? 'danger' : 'gold',
  }));
  if (settled.penalties.length) {
    ui.modal = { type: 'penalty', result: settled };
    renderPage();
    renderModal();
    AudioFX.play('restStart');
    AudioFX.haptic([30, 60, 30, 60]);
    [...itemToasts, ...contractToasts].forEach((t, i) => setTimeout(() => showToast(t.text, t), 400 + i * 500));
    return true;
  }
  renderPage();
  showToast(
    voice(state, 'rollover', {
      refresh: REFRESH_TEXT,
      dayType: voice(state, day.type === 'recovery' ? 'restDay' : 'trainDay'),
    }),
    { icon: 'refresh' },
  );
  if (ev) showToast(`今日奇遇：${ev.title} · 打开面板查看`, { icon: 'sparkles', tone: 'gold' });
  itemToasts.forEach((t, i) => setTimeout(() => showToast(t.text, t), 500 + i * 500));
  contractToasts.forEach((t, i) => setTimeout(() => showToast(t.text, t), 1100 + i * 500));
  AudioFX.play('tap');
  return true;
}

function onTick() {
  const nowMs = Date.now();
  if (ui.training) tickTraining(nowMs);
  const cd = document.getElementById('refresh-countdown');
  if (cd) cd.textContent = fmtCountdown(msUntilRefresh(new Date(nowMs)));
  if (nowMs - rolloverCheckedAt > 3000) {
    rolloverCheckedAt = nowMs;
    evaluateRollover(new Date(nowMs));
  }
  if (nowMs - notifyCheckedAt > 15000) {
    notifyCheckedAt = nowMs;
    checkNotifications(new Date(nowMs));
  }
}

function onVisibilityChange() {
  if (document.hidden) return;
  if (ui.training) acquireWakeLock();
  rolloverCheckedAt = 0;
  notifyCheckedAt = 0;
  evaluateRollover(new Date());
  checkNotifications(new Date());
}

/* --------------------------------- 启动 ---------------------------------- */

function bindEvents() {
  shellEl.addEventListener('click', onClick);
  shellEl.addEventListener('input', onInput);
  shellEl.addEventListener('change', onChange);
  shellEl.addEventListener('keydown', onKeydown);
  document.addEventListener('visibilitychange', onVisibilityChange);
}

function registerServiceWorker() {
  // 原生容器内资源随安装包离线可用，不需要也不应注册 Service Worker（避免更新后读到旧缓存）
  if (nativePlatform()) return;
  if (!('serviceWorker' in navigator)) return;
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (location.protocol !== 'https:' && !isLocal) return;
  const register = () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

function init() {
  shellEl = document.getElementById('app-shell');
  bindEvents();
  initNative();

  state = loadState();
  if (state) {
    today = systemDate();
    // 启动时结算离线期间跨过的系统日（旧数据 settledThrough 为空则从昨天起算，不追溯）
    const settled = settlePendingDays(state, today, new Date().toISOString());
    ensureDay(state, today);
    ensureDailyEvent(state, today, new Date());
    saveState(state);
    ui.tab = 'home';
    renderShell();
    renderPage({ resetScroll: true, animate: true });
    if (settled.penalties.length) {
      ui.modal = { type: 'penalty', result: settled };
      renderModal();
    }
    (settled.itemsUsed || []).forEach((u) => {
      setTimeout(
        () =>
          showToast(
            u.item === 'charm'
              ? `${fmtMD(u.date)} 免罚护符生效 · 处罚完全豁免（应扣 ${u.saved} 点）`
              : `${fmtMD(u.date)} 恢复药剂生效 · 少扣 ${u.saved} 点属性`,
            { icon: u.item === 'charm' ? 'shield' : 'heartPulse', tone: 'gold' },
          ),
        500,
      );
    });
    (settled.contractEvents || []).forEach((ce) => {
      if (ce.type === 'broken') {
        setTimeout(() => showToast(`契约中断：${fmtMD(ce.date)} 未全清，请在下一个 ${REFRESH_TEXT} 前补签`, { icon: 'contract', tone: 'gold' }), 900);
      } else if (ce.type === 'completed') {
        setTimeout(() => showToast(`契约达成：${ce.name}`, { icon: 'medal', tone: 'gold' }), 900);
      } else if (ce.type === 'failed') {
        setTimeout(() => showToast(`契约失效：${ce.name}`, { icon: 'contract', tone: 'danger' }), 900);
      }
    });
    checkNotifications(new Date());
    let justImported = false;
    try {
      justImported = sessionStorage.getItem('ranti-just-imported') === '1';
      if (justImported) sessionStorage.removeItem('ranti-just-imported');
    } catch {
      /* ignore */
    }
    if (justImported) {
      setTimeout(() => showToast('备份已恢复，欢迎回来', { icon: 'check' }), 260);
    }
  } else {
    state = null;
    ui.onboarding = { phase: 'boot', draft: defaultDraft(), pending: null, previewDate: null };
    renderOnboarding();
  }

  setInterval(onTick, 250);
  registerServiceWorker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}


