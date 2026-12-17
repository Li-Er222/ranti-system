/**
 * 燃体系统 · 核心逻辑（不依赖 DOM，可在 Node 中直接测试）
 */
import {
  ATTR_ORDER,
  ATTRS,
  ACHIEVEMENTS,
  BASE_ATTRS,
  BONUS_BY_LEVEL,
  BONUS_TASK_LIMIT,
  CATEGORIES,
  CATEGORY_ORDER,
  CIRCUIT_LIMITS,
  CLEAR_BONUS,
  CONTRACTS,
  CUSTOM_INTENSITIES,
  CUSTOM_KINDS,
  CUSTOM_LIMITS,
  CUSTOM_PROGRESSION,
  CYCLE_MODES,
  CYCLE_WEEKS_MAX,
  CYCLE_WEEKS_MIN,
  DAY_OPTIONS,
  DURATION_OPTIONS,
  EXERCISES,
  EX_BY_ID,
  FITNESS_LEVELS,
  GOALS,
  INVENTORY_IDS,
  LATE_PENALTY_RATE,
  LEVEL_UP_FREE_POINTS,
  MAKEUP_COST,
  PERSONAS,
  PLAN_TASK_COUNT,
  QUOTES,
  RECOVERY_CALM,
  RECOVERY_MOBILITY,
  REFRESH_HOUR,
  SHARE_PREFIX,
  SHARE_VERSION,
  SHOP_BY_ID,
  SHOP_ITEMS,
  SIDE_QUESTS,
  STREAK_MILESTONE,
  TEMPLATE_BY_ID,
  TITLES_CATALOG,
  cumulativeExp,
  titleForLevel,
} from './data.js';
import { deflateRaw, inflateRaw } from './vendor/pako.js';

/* --------------------------------- 基础工具 -------------------------------- */

export const WEEK_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
export const WEEK_LONG = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
/** 一周展示顺序：周一到周日 */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function dateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseDateStr(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(s, n) {
  const d = parseDateStr(s);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}

export function weekdayOf(s) {
  return parseDateStr(s).getDay();
}

export function fmtMD(s) {
  const d = parseDateStr(s);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function fmtYMD(s) {
  const d = parseDateStr(s);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function weekdayName(s) {
  return WEEK_LONG[weekdayOf(s)];
}

export function msUntilMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next.getTime() - now.getTime());
}

/**
 * 系统日期：每天 06:00 刷新。
 * 凌晨 00:00–05:59 仍属于前一个系统日，避免熬夜训练被算到第二天。
 */
export function systemDate(now = new Date()) {
  const d = new Date(now.getTime());
  if (d.getHours() < REFRESH_HOUR) d.setDate(d.getDate() - 1);
  return dateStr(d);
}

export function nextRefreshTime(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), REFRESH_HOUR, 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next;
}

export function msUntilRefresh(now = new Date()) {
  return Math.max(0, nextRefreshTime(now).getTime() - now.getTime());
}

export function fmtCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

export function mmss(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${pad2(m)}:${pad2(s)}`;
}

export function relTime(iso, now = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = systemDate(now);
  const dd = systemDate(d);
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (dd === today) return `今天 ${hm}`;
  if (dd === addDays(today, -1)) return `昨天 ${hm}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}

export function hashStr(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sanitizeName(name) {
  const clean = String(name ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(clean).slice(0, 8).join('');
  return chars || '宿主';
}

export function pickQuote(date) {
  return QUOTES[hashStr(date) % QUOTES.length];
}

export function getWeekDates(s) {
  const dow = weekdayOf(s);
  const diff = dow === 0 ? -6 : 1 - dow;
  const monday = addDays(s, diff);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function getHeatmapDates(s) {
  const monday = getWeekDates(s)[0];
  const start = addDays(monday, -21);
  return Array.from({ length: 28 }, (_, i) => addDays(start, i));
}

/* --------------------------------- 等级 / 属性 ------------------------------ */

export function levelFromExp(totalExp) {
  let level = 1;
  while (totalExp >= cumulativeExp(level + 1)) level += 1;
  const base = cumulativeExp(level);
  const next = cumulativeExp(level + 1);
  return {
    level,
    title: titleForLevel(level),
    base,
    next,
    need: next - base,
    gained: Math.max(0, totalExp - base),
    progress: clamp((totalExp - base) / (next - base), 0, 1),
  };
}

export function attrLevel(value) {
  return Math.floor(value / 10) + 1;
}

export function attrProgress(value) {
  return (value % 10) / 10;
}

export function attrRemaining(value) {
  const mod = value % 10;
  return mod === 0 ? 10 : 10 - mod;
}

export function totalAttrs(attrs) {
  return ATTR_ORDER.reduce((sum, key) => sum + (attrs[key] || 0), 0);
}

export function sanitizeAttrs(attrs) {
  const out = {};
  for (const key of ATTR_ORDER) {
    const n = Number(attrs?.[key]);
    out[key] = Number.isFinite(n) ? clamp(Math.round(n), 0, 999) : 0;
  }
  return out;
}

/* ---------------------------------- 成就 ---------------------------------- */

export function achievementMet(state, ach) {
  const rule = ach.rule;
  switch (rule.type) {
    case 'tasks':
      return (state.totals?.completedTasks || 0) >= rule.value;
    case 'clears':
      return (state.totals?.clears || 0) >= rule.value;
    case 'streak':
      return (state.streak?.best || 0) >= rule.value;
    case 'attr_all':
      return ATTR_ORDER.every((key) => (state.attrs?.[key] || 0) >= rule.value);
    case 'attr':
      return (state.attrs?.[rule.attr] || 0) >= rule.value;
    case 'level':
      return levelFromExp(state.exp || 0).level >= rule.value;
    case 'codex': {
      const done = new Set();
      for (const day of Object.values(state.days || {})) {
        for (const t of day.tasks || []) {
          if (t.done && t.exerciseId && EX_BY_ID[t.exerciseId]) done.add(t.exerciseId);
        }
      }
      return done.size >= rule.value;
    }
    case 'contracts':
      return (state.totals?.contractsDone || 0) >= rule.value;
    default:
      return false;
  }
}

export function applyAchievements(state, nowIso) {
  if (!state.achievements) state.achievements = {};
  const unlocked = [];
  for (const ach of ACHIEVEMENTS) {
    if (state.achievements[ach.id]) continue;
    if (achievementMet(state, ach)) {
      state.achievements[ach.id] = nowIso;
      unlocked.push(ach);
      addLog(
        state,
        {
          kind: 'achievement',
          text: `解锁成就「${ach.name}」`,
          detail: ach.desc,
        },
        nowIso,
      );
    }
  }
  return unlocked;
}

export function addLog(state, entry, nowIso) {
  if (!Array.isArray(state.log)) state.log = [];
  state.log.unshift({ at: nowIso, ...entry });
  if (state.log.length > 40) state.log.length = 40;
}

/* --------------------------------- 初始状态 -------------------------------- */

export function autoSchedule(daysPerWeek) {
  const map = {
    3: [1, 3, 5],
    4: [1, 2, 4, 6],
    5: [1, 2, 3, 4, 5],
    6: [1, 2, 3, 4, 5, 6],
  };
  return [...(map[Number(daysPerWeek)] || map[4])];
}

export function createInitialState(input = {}, now = new Date()) {
  const goal = GOALS[input.goal] ? input.goal : 'fat_loss';
  const level = FITNESS_LEVELS[input.level] ? input.level : 'beginner';
  const daysPerWeek = DAY_OPTIONS.includes(Number(input.daysPerWeek)) ? Number(input.daysPerWeek) : 4;
  const dailyMinutes = DURATION_OPTIONS.includes(Number(input.dailyMinutes))
    ? Number(input.dailyMinutes)
    : 25;
  const name = sanitizeName(input.name);
  const schedule = autoSchedule(daysPerWeek);

  const attrs = { ...BASE_ATTRS };
  for (const [key, value] of Object.entries(GOALS[goal].attrBonus)) {
    attrs[key] = (attrs[key] || 0) + value;
  }

  const joinedAt = systemDate(now);
  const state = {
    version: 3,
    onboarded: true,
    user: {
      name,
      goal,
      level,
      schedule,
      dailyMinutes,
      joinedAt,
    },
    exp: 0,
    attrs,
    freePoints: 0,
    streak: { count: 0, best: 0, lastDate: null },
    totals: {
      completedTasks: 0,
      workoutMinutes: 0,
      expEarned: 0,
      clears: 0,
      penalties: 0,
      penaltyPoints: 0,
      trials: 0,
      shopPurchases: 0,
      contractsDone: 0,
    },
    days: {},
    settledThrough: addDays(joinedAt, -1),
    customProjects: [],
    achievements: {},
    log: [],
    settings: { sound: true, haptics: true, persona: 'calm', notify: false, notifySent: {} },
    announcements: [],
    announceSeq: 0,
    announceReadSeq: 0,
    contract: null,
    dailyEvent: null,
    lastEventDate: null,
    inventory: { potion: 0, charm: 0, double_exp: 0 },
    titles: [],
    equippedTitle: null,
    quests: { claimed: {} },
    lastNoticeDate: null,
    createdAt: now.toISOString(),
  };

  addLog(
    state,
    {
      kind: 'system',
      text: '系统绑定成功，初始形体数据已生成',
      detail: `${GOALS[goal].name} · ${FITNESS_LEVELS[level].name} · 每周 ${daysPerWeek} 天`,
    },
    now.toISOString(),
  );
  return state;
}

/* --------------------------------- 任务生成 -------------------------------- */

export function planSignature(user) {
  const schedule = [...(user.schedule || [])].sort((a, b) => a - b).join('-');
  return [user.goal, user.level, schedule, user.dailyMinutes].join('|');
}

/* ------------------------------- 自定义训练项目 ------------------------------ */

const ID_RE = /^[A-Za-z0-9_-]{1,48}$/;

function cleanText(value, max) {
  const clean = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, max).join('').trim();
}

function toIntRange(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return clamp(Math.round(n), min, max);
}

function isoOr(value, fallback) {
  if (!value) return fallback;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1679616)
    .toString(36)
    .padStart(4, '0')}`;
}

function cleanCues(value) {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\r?\n/) : [];
  const out = [];
  for (const item of list) {
    const text = cleanText(item, CUSTOM_LIMITS.cueLen);
    if (text) out.push(text);
    if (out.length >= CUSTOM_LIMITS.cueCount) break;
  }
  return out;
}

export function defaultCustomMode(kind) {
  return kind === 'cardio' || kind === 'stretch' ? 'duration' : 'reps';
}

export function defaultCustomTask(kind = 'bodyweight') {
  const k = CUSTOM_KINDS[kind] ? kind : 'bodyweight';
  return {
    id: makeId('ci'),
    name: '',
    kind: k,
    mode: defaultCustomMode(k),
    sets: 3,
    reps: 12,
    secs: 30,
    minutes: k === 'cardio' ? 10 : 5,
    rest: k === 'stretch' ? 30 : 45,
    perSide: false,
    intensity: 'medium',
    focus: 'auto',
    equipment: k === 'equipment' ? '哑铃' : '',
    load: '',
    target: '',
    cues: [],
    progression: 'flat',
    superset: false,
  };
}

/**
 * 规范化单个自定义训练项目（缺失字段补默认值，越界数值收敛）。
 * 兼容完整字段与分享码短字段（n/k/m/s/r/h/u/e/p/i/f/q/l/g/c）。
 */
export function sanitizeCustomTask(raw, opts = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const name = cleanText(raw.name ?? raw.n, CUSTOM_LIMITS.taskName);
  if (!name) return null;

  const kindRaw = raw.kind ?? raw.k;
  const kind = CUSTOM_KINDS[kindRaw] ? kindRaw : CUSTOM_KINDS[opts.kind] ? opts.kind : 'bodyweight';
  const modeRaw = raw.mode ?? raw.m;
  const mode = ['reps', 'hold', 'duration'].includes(modeRaw) ? modeRaw : defaultCustomMode(kind);
  const intensityRaw = raw.intensity ?? raw.i;
  const intensity = CUSTOM_INTENSITIES[intensityRaw] ? intensityRaw : 'medium';
  const focusRaw = raw.focus ?? raw.f;
  const focus = focusRaw === 'auto' || focusRaw === undefined || focusRaw === null ? 'auto' : ATTR_ORDER.includes(focusRaw) ? focusRaw : 'auto';

  const rawId = String(raw.id ?? raw.exerciseId ?? opts.id ?? '');
  let id = ID_RE.test(rawId) ? rawId : '';
  if (!id && !opts.allowEmptyId) id = makeId('ci');

  const progRaw = raw.progression ?? raw.z;
  const progression = mode === 'reps' && CUSTOM_PROGRESSION[progRaw] ? progRaw : 'flat';

  return {
    id,
    name,
    kind,
    mode,
    sets: toIntRange(raw.sets ?? raw.s, 3, CUSTOM_LIMITS.setsMin, CUSTOM_LIMITS.setsMax),
    reps: toIntRange(raw.reps ?? raw.r, 12, CUSTOM_LIMITS.repsMin, CUSTOM_LIMITS.repsMax),
    secs: toIntRange(raw.secs ?? raw.h, 30, CUSTOM_LIMITS.secsMin, CUSTOM_LIMITS.secsMax),
    minutes: toIntRange(raw.minutes ?? raw.u, kind === 'cardio' ? 10 : 5, CUSTOM_LIMITS.minutesMin, CUSTOM_LIMITS.minutesMax),
    rest: toIntRange(raw.rest ?? raw.e, kind === 'stretch' ? 30 : 45, CUSTOM_LIMITS.restMin, CUSTOM_LIMITS.restMax),
    perSide: mode === 'reps' ? Boolean(raw.perSide ?? raw.p) : false,
    intensity,
    focus,
    equipment: cleanText(raw.equipment ?? raw.q, CUSTOM_LIMITS.equipment),
    load: cleanText(raw.load ?? raw.l, CUSTOM_LIMITS.load),
    target: cleanText(raw.target ?? raw.g, CUSTOM_LIMITS.target),
    cues: cleanCues(raw.cues ?? raw.c),
    progression,
    superset: Boolean(raw.superset ?? raw.ss),
  };
}

/** 规范化某一天的循环训练配置 */
function sanitizeCircuitConfig(raw, fallback = null) {
  const c = raw && typeof raw === 'object' ? raw : fallback && typeof fallback === 'object' ? fallback : {};
  return {
    enabled: Boolean(c.enabled),
    rounds: toIntRange(c.rounds, 3, CIRCUIT_LIMITS.roundsMin, CIRCUIT_LIMITS.roundsMax),
    rest: toIntRange(c.rest, 60, CIRCUIT_LIMITS.restMin, CIRCUIT_LIMITS.restMax),
  };
}

/**
 * 规范化整个自定义训练项目。
 * 新结构：plan[星期] = { tasks: [...], circuit: { enabled, rounds, rest } }，一个项目就能编排一整周；
 * 兼容旧结构（days + tasks：同一套动作排到所选星期，days 为空则收进 plan['*'] 仅手动使用）
 * 以及分享码短字段。
 * opts.freshIds = true 时忽略原有 id 与时间戳（用于导入分享码 / 模板）。
 */
export function sanitizeCustomProject(raw, opts = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const name = cleanText(raw.name ?? raw.n, CUSTOM_LIMITS.projectName);
  if (!name) return null;

  const usedIds = new Set();
  const cleanTaskList = (list) => {
    const out = [];
    for (const item of (Array.isArray(list) ? list : []).slice(0, CUSTOM_LIMITS.maxTasks + 8)) {
      const def = sanitizeCustomTask(item, { allowEmptyId: true });
      if (!def) continue;
      if (opts.freshIds || !def.id || usedIds.has(def.id)) def.id = makeId('ci');
      usedIds.add(def.id);
      out.push(def);
      if (out.length >= CUSTOM_LIMITS.maxTasks) break;
    }
    return out;
  };

  const plan = {};
  const rawPlan = raw.plan ?? raw.p;
  if (rawPlan && typeof rawPlan === 'object' && !Array.isArray(rawPlan)) {
    const legacyCircuit = raw.circuit ?? raw.x;
    for (const key of ['1', '2', '3', '4', '5', '6', '0', '*']) {
      const entry = rawPlan[key];
      if (!entry) continue;
      const isArr = Array.isArray(entry);
      const tasks = cleanTaskList(isArr ? entry : entry.tasks);
      if (!tasks.length) continue;
      plan[key] = {
        tasks,
        circuit: sanitizeCircuitConfig(isArr ? legacyCircuit : entry.circuit ?? legacyCircuit, legacyCircuit),
      };
    }
  } else {
    const rawDays = raw.days ?? raw.w;
    const days = Array.isArray(rawDays)
      ? [...new Set(rawDays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
      : [];
    const tasks = cleanTaskList(raw.tasks ?? raw.t);
    if (tasks.length) {
      const legacyCircuit = sanitizeCircuitConfig(raw.circuit ?? raw.x);
      if (days.length) {
        for (const d of days) {
          const copy = d === days[0] ? tasks : tasks.map((t) => ({ ...t, id: makeId('ci'), cues: [...t.cues] }));
          plan[String(d)] = { tasks: copy, circuit: { ...legacyCircuit } };
        }
      } else {
        plan['*'] = { tasks, circuit: legacyCircuit };
      }
    }
  }
  const dayKeys = Object.keys(plan).filter((k) => k !== '*');
  if (!dayKeys.length && !plan['*']) return null;
  const days = dayKeys.map(Number).sort((a, b) => a - b);

  const fallbackNow = opts.nowIso || new Date().toISOString();
  const rawId = String(raw.id || '');
  const id = opts.freshIds || !ID_RE.test(rawId) ? makeId('cp') : rawId;

  const cycleIn = (() => {
    const c = raw.cycle ?? raw.y;
    return c && typeof c === 'object' ? c : {};
  })();
  const cycleMode = CYCLE_MODES[cycleIn.mode] ? cycleIn.mode : 'every';
  const startRaw = String(cycleIn.startDate || '');
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(startRaw)
    ? startRaw
    : (opts.freshIds ? fallbackNow : isoOr(raw.createdAt, fallbackNow)).slice(0, 10);

  return {
    id,
    name,
    note: cleanText(raw.note ?? raw.d, CUSTOM_LIMITS.projectNote),
    plan,
    days,
    cycle: {
      mode: cycleMode,
      weeks: toIntRange(cycleIn.weeks, 4, CYCLE_WEEKS_MIN, CYCLE_WEEKS_MAX),
      startDate,
    },
    createdAt: opts.freshIds ? fallbackNow : isoOr(raw.createdAt, fallbackNow),
    updatedAt: opts.freshIds ? fallbackNow : isoOr(raw.updatedAt, fallbackNow),
  };
}

/** 某天该项目的配置（未排期返回 null）；兼容未规范化的旧对象（days + tasks） */
export function projectDayConfig(project, weekday) {
  if (!project || typeof project !== 'object') return null;
  const wd = Number(weekday);
  if (!Number.isInteger(wd) || wd < 0 || wd > 6) return null;
  if (project.plan && typeof project.plan === 'object') {
    const entry = project.plan[String(wd)];
    return entry && Array.isArray(entry.tasks) && entry.tasks.length ? entry : null;
  }
  if (
    Array.isArray(project.days) &&
    Array.isArray(project.tasks) &&
    project.tasks.length &&
    project.days.map(Number).includes(wd)
  ) {
    return { tasks: project.tasks, circuit: sanitizeCircuitConfig(project.circuit) };
  }
  return null;
}

/** 仅手动使用的动作（旧数据「未固定排期」） */
export function projectManualConfig(project) {
  if (!project || typeof project !== 'object') return null;
  if (project.plan && typeof project.plan === 'object') {
    const entry = project.plan['*'];
    return entry && Array.isArray(entry.tasks) && entry.tasks.length ? entry : null;
  }
  if (!project.plan && Array.isArray(project.days) && !project.days.length && Array.isArray(project.tasks) && project.tasks.length) {
    return { tasks: project.tasks, circuit: sanitizeCircuitConfig(project.circuit) };
  }
  return null;
}

/** 项目里安排了动作的星期（升序，不含手动动作） */
export function projectWeekdays(project) {
  if (!project || typeof project !== 'object') return [];
  if (project.plan && typeof project.plan === 'object') {
    return Object.keys(project.plan)
      .filter((k) => /^[0-6]$/.test(k) && project.plan[k]?.tasks?.length)
      .map(Number)
      .sort((a, b) => a - b);
  }
  if (!Array.isArray(project.days)) return [];
  return [...new Set(project.days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => a - b);
}

/** 项目动作总数（一周各天 + 手动动作） */
export function projectTotalTasks(project) {
  if (!project || typeof project !== 'object') return 0;
  if (project.plan && typeof project.plan === 'object') {
    return Object.values(project.plan).reduce((sum, e) => sum + (Array.isArray(e?.tasks) ? e.tasks.length : 0), 0);
  }
  const perDay = Array.isArray(project.tasks) ? project.tasks.length : 0;
  const days = Array.isArray(project.days) && project.days.length ? new Set(project.days.map(Number)).size : 1;
  return perDay * days;
}

function customFallbackCues(def, kind) {
  const rest = def.rest;
  if (def.mode === 'reps') {
    return [
      `按 ${kind.name}动作要求完成每组 ${def.reps} 次${def.perSide ? '（每侧）' : ''}，保持动作稳定可控`,
      `组间休息 ${rest} 秒，呼吸平稳后再开始下一组`,
      '如出现明显疼痛、头晕或动作严重变形，请立即停止',
    ];
  }
  if (def.mode === 'hold') {
    return [
      `每组保持 ${def.secs} 秒，身体稳定、均匀呼吸不憋气`,
      `组间休息 ${rest} 秒，动作明显变形时提前结束本组`,
      '如出现明显疼痛或不适，请立即停止',
    ];
  }
  return [
    `持续训练 ${def.minutes} 分钟，保持能稳定完成的节奏`,
    '过程中注意呼吸与补水，可随时暂停，计时不会丢失',
    '如出现明显不适，请立即停止训练',
  ];
}

/** 每组次数列表：逐组递减 / 递增时返回每一组实际次数，否则全部相同 */
export function customRepsList(defLike) {
  const def = defLike && defLike.progression !== undefined && defLike.mode ? defLike : sanitizeCustomTask(defLike, { allowEmptyId: true });
  if (!def) return [];
  const sets = toIntRange(def.sets, 3, CUSTOM_LIMITS.setsMin, CUSTOM_LIMITS.setsMax);
  const base = toIntRange(def.reps, 12, CUSTOM_LIMITS.repsMin, CUSTOM_LIMITS.repsMax);
  if (def.progression === 'flat' || sets <= 1) return Array.from({ length: sets }, () => base);
  const step = Math.max(1, Math.round(base * 0.2));
  if (def.progression === 'drop') {
    return Array.from({ length: sets }, (_, i) => Math.max(1, base - step * i));
  }
  return Array.from({ length: sets }, (_, i) => Math.max(1, base - step * (sets - 1 - i)));
}

/** 循环训练：把项目的每个动作组数替换为循环轮数，组间休息替换为轮间休息 */
export function effectiveCustomTaskDef(def, project) {
  if (!def) return def;
  const circuit = project?.circuit;
  if (!circuit?.enabled) return def;
  if (def.mode !== 'reps' && def.mode !== 'hold') return def;
  const rounds = clamp(Number(circuit.rounds) || 3, CIRCUIT_LIMITS.roundsMin, CIRCUIT_LIMITS.roundsMax);
  const rest = clamp(Number(circuit.rest) || 60, CIRCUIT_LIMITS.restMin, CIRCUIT_LIMITS.restMax);
  return { ...def, sets: rounds, rest };
}

function buildCustomPreview(def, level) {
  const fit = FITNESS_LEVELS[level] || FITNESS_LEVELS.beginner;
  const kind = CUSTOM_KINDS[def.kind];
  const intensity = CUSTOM_INTENSITIES[def.intensity] || CUSTOM_INTENSITIES.medium;
  let baseExp = 0;
  let estMin = 1;
  let targetText = '';
  let repsList = null;

  if (def.mode === 'reps') {
    const list = customRepsList(def);
    const totalRepsOneSide = list.reduce((sum, n) => sum + n, 0);
    const totalReps = totalRepsOneSide * (def.perSide ? 2 : 1);
    baseExp = totalReps * 0.42;
    estMin = Math.max(1, Math.round((totalRepsOneSide * 3.5 + def.sets * def.rest) / 60));
    if (def.progression === 'flat') {
      targetText = `${def.sets} 组 × ${def.reps} 次${def.perSide ? '/侧' : ''}`;
    } else {
      targetText = `${def.sets} 组 × ${list.join('/')} 次${def.perSide ? '/侧' : ''}`;
      repsList = list;
    }
  } else if (def.mode === 'hold') {
    const totalSecs = def.sets * def.secs;
    baseExp = totalSecs * 0.16;
    estMin = Math.max(1, Math.round((def.sets * (def.secs + def.rest)) / 60));
    targetText = `${def.sets} 组 × ${def.secs} 秒`;
  } else {
    baseExp = def.minutes * 1.9;
    estMin = def.minutes;
    targetText = `${def.minutes} 分钟`;
  }

  const exp = clamp(Math.round(baseExp * kind.factor * intensity.mul * fit.rewardMul), 8, 120);
  const tier = clamp(Math.round(exp / 11), 1, 8);

  // 奖励属性：主属性吃满，其余按 50% 分摊；有氧额外附带颜值
  const primary = def.focus !== 'auto' ? def.focus : kind.attrs[0];
  const attrs = [...new Set([primary, ...kind.attrs])];
  const rewards = { [attrs[0]]: tier };
  if (attrs[1]) rewards[attrs[1]] = Math.max(1, Math.ceil(tier / 2));
  if (kind.third && !attrs.includes(kind.third)) rewards[kind.third] = Math.max(1, Math.floor(tier / 2));

  const cues = def.cues.length ? def.cues : customFallbackCues(def, kind);
  return {
    def,
    targetText,
    estMin,
    exp,
    rewards,
    cues,
    target: def.target || kind.target,
    category: kind.category,
    tier,
    repsList,
  };
}

/** 根据自定义定义与体能等级，计算目标文案、预计时长、奖励与经验 */
export function customTaskPreview(defLike, level = 'beginner') {
  const def = sanitizeCustomTask(defLike, { allowEmptyId: true });
  if (!def) return null;
  return buildCustomPreview(def, level);
}

/** 把自定义训练项目中的动作构造成可训练、可结算的任务 */
export function buildCustomTask(defLike, user, project = null) {
  const preview = customTaskPreview(effectiveCustomTaskDef(defLike, project), user?.level || 'beginner');
  if (!preview) return null;
  const def = preview.def;
  const k = CUSTOM_KINDS[def.kind];
  const id = def.id || makeId('ci');
  const circuit = project?.circuit?.enabled ? project.circuit : null;
  return {
    uid: `c_${id}`,
    origin: 'custom',
    exerciseId: id,
    name: def.name,
    category: k.category,
    mode: def.mode,
    sets: def.mode === 'duration' ? null : def.sets,
    reps: def.mode === 'reps' ? def.reps : null,
    repsList: def.mode === 'reps' ? preview.repsList : null,
    progression: def.progression || 'flat',
    secs: def.mode === 'hold' ? def.secs : null,
    minutes: def.mode === 'duration' ? def.minutes : null,
    perSide: def.mode === 'reps' ? def.perSide : false,
    rest: def.mode === 'duration' ? 30 : def.rest,
    targetText: preview.targetText,
    estMin: preview.estMin,
    rewards: { ...preview.rewards },
    exp: preview.exp,
    bonus: false,
    done: false,
    doneAt: null,
    setsDone: 0,
    elapsedMs: 0,
    kind: def.kind,
    equipment: def.equipment,
    load: def.load,
    intensity: def.intensity,
    focus: def.focus,
    target: preview.target,
    cues: [...preview.cues],
    projectId: project?.id || '',
    projectName: project?.name || '',
    superset: Boolean(def.superset),
    circuitId: circuit ? project.id : '',
    circuitRounds: circuit ? circuit.rounds : null,
    circuitRest: circuit ? circuit.rest : null,
  };
}

function isDayDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
}

/** 自定义项目的周期排期在某一天是否生效（单双周 / 循环 N 周） */
export function projectActiveOnDate(project, dateStrValue) {
  if (!project || typeof project !== 'object') return false;
  const cycle = project.cycle && CYCLE_MODES[project.cycle.mode] ? project.cycle : { mode: 'every' };
  if (cycle.mode === 'every' || !dateStrValue) return true;
  const start = isDayDate(cycle.startDate)
    ? cycle.startDate
    : isDayDate(String(project.createdAt || '').slice(0, 10))
      ? String(project.createdAt).slice(0, 10)
      : dateStrValue;
  const diff = Math.round((parseDateStr(dateStrValue).getTime() - parseDateStr(start).getTime()) / 86400000);
  if (diff < 0) return false;
  const weekIndex = Math.floor(diff / 7) + 1;
  if (cycle.mode === 'odd') return weekIndex % 2 === 1;
  if (cycle.mode === 'even') return weekIndex % 2 === 0;
  if (cycle.mode === 'cycle') {
    const n = clamp(Number(cycle.weeks) || 4, CYCLE_WEEKS_MIN, CYCLE_WEEKS_MAX);
    return ((weekIndex - 1) % n + n) % n === 0;
  }
  return true;
}

/** 找到某一天（星期几 + 日期）生效的自定义项目；冲突时取最近更新的项目 */
export function findScheduledProject(projects, weekday, dateStrValue = null) {
  if (!Array.isArray(projects)) return null;
  const matches = projects.filter((p) => p && projectDayConfig(p, weekday) && projectActiveOnDate(p, dateStrValue));
  if (!matches.length) return null;
  matches.sort((a, b) => {
    const diff = String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    return diff !== 0 ? diff : String(b.id).localeCompare(String(a.id));
  });
  return matches[0];
}

function generateCustomPlan(dateStrValue, user, project) {
  const weekday = weekdayOf(dateStrValue);
  const entry = projectDayConfig(project, weekday) || projectManualConfig(project);
  const circuit = sanitizeCircuitConfig(entry?.circuit);
  const ctx = { id: project.id, name: project.name, updatedAt: project.updatedAt || '', circuit };
  const tasks = [];
  for (const def of entry?.tasks || []) {
    const task = buildCustomTask(def, user, ctx);
    if (task) tasks.push(task);
  }
  // 超级组：相邻两项配对（仅非循环训练时），训练时可交替进行
  if (!circuit.enabled) {
    let i = 0;
    while (i + 1 < tasks.length) {
      if (tasks[i].superset) {
        const a = tasks[i];
        const b = tasks[i + 1];
        const sid = `sg_${project.id}_${i}`;
        a.supersetId = sid;
        b.supersetId = sid;
        a.supersetWith = b.name;
        b.supersetWith = a.name;
        a.supersetPos = 0;
        b.supersetPos = 1;
        a.supersetWithUid = b.uid;
        b.supersetWithUid = a.uid;
        i += 2;
      } else {
        i += 1;
      }
    }
  }
  if (circuit.enabled && tasks.length) {
    tasks.forEach((task, idx) => {
      const next = tasks[(idx + 1) % tasks.length];
      task.circuitStation = idx + 1;
      task.circuitSize = tasks.length;
      task.circuitNext = next.name;
      task.circuitNextUid = next.uid;
    });
  }
  return {
    date: dateStrValue,
    type: 'training',
    tasks,
    signature: `custom|${project.id}|${project.updatedAt || ''}`,
    source: 'custom',
    customProjectId: project.id,
    customName: project.name,
  };
}

/* ------------------------------- 自定义分享码 -------------------------------- */

const SHARE2_PREFIX = 'RT2';
const SHARE2_PAYLOAD_VERSION = 2;
const SHARE2_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const SHARE2_KINDS = ['bodyweight', 'equipment', 'cardio', 'stretch'];
const SHARE2_MODES = ['reps', 'hold', 'duration'];
const SHARE2_INTENSITIES = ['low', 'medium', 'high'];
const SHARE2_PROGRESSIONS = ['flat', 'drop', 'climb'];
const SHARE2_FOCUS = ['appearance', 'physique', 'vitality', 'strength', 'endurance', 'flexibility'];
const SHARE2_CYCLE = ['every', 'odd', 'even', 'cycle'];
const SHARE2_MAX_BYTES = 6000;
const SHARE2_MAX_RAW = 200000;

const SHARE_TE = new TextEncoder();
const SHARE_TD = new TextDecoder();

function bytesToBase64Url(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(text) {
  const pad = text.length % 4 === 0 ? '' : '='.repeat(4 - (text.length % 4));
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function pushVarint(out, value) {
  let n = Math.max(0, Math.floor(Number(value) || 0));
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
}

function pushShareString(out, text) {
  const bytes = SHARE_TE.encode(String(text ?? ''));
  pushVarint(out, bytes.length);
  for (let i = 0; i < bytes.length; i++) out.push(bytes[i]);
}

function shareDecodeError(code) {
  const err = new Error(code);
  err.shareError = code;
  return err;
}

function readShareByte(bytes, st) {
  if (st.i >= bytes.length) throw shareDecodeError('decode');
  return bytes[st.i++];
}

function readShareVarint(bytes, st) {
  let value = 0;
  let mul = 1;
  for (let n = 0; n < 4; n++) {
    const b = readShareByte(bytes, st);
    value += (b & 0x7f) * mul;
    if (!(b & 0x80)) return value;
    mul *= 128;
  }
  throw shareDecodeError('decode');
}

function readShareString(bytes, st) {
  const len = readShareVarint(bytes, st);
  if (len > 1200 || st.i + len > bytes.length) throw shareDecodeError('decode');
  const slice = bytes.subarray(st.i, st.i + len);
  st.i += len;
  try {
    return SHARE_TD.decode(slice);
  } catch {
    throw shareDecodeError('decode');
  }
}

function writeShareTask(out, def, includeCues) {
  const kind = Math.max(0, SHARE2_KINDS.indexOf(def.kind));
  const mode = Math.max(0, SHARE2_MODES.indexOf(def.mode));
  const intensity = SHARE2_INTENSITIES.indexOf(def.intensity);
  const progression = SHARE2_PROGRESSIONS.indexOf(def.progression);
  const b0 = kind | (mode << 2) | ((intensity < 0 ? 1 : intensity) << 4) | ((progression < 0 ? 0 : progression) << 6);
  const focus = SHARE2_FOCUS.indexOf(def.focus);
  const cues = includeCues && def.cues?.length ? def.cues : [];
  let b1 = 0;
  if (def.perSide) b1 |= 1;
  if (def.superset) b1 |= 2;
  if (focus >= 0) b1 |= 4;
  if (def.equipment) b1 |= 8;
  if (def.load) b1 |= 16;
  if (def.target) b1 |= 32;
  if (cues.length) b1 |= 64;
  out.push(b0, b1);
  if (focus >= 0) out.push(focus);
  pushShareString(out, def.name);
  if (def.mode === 'hold') {
    pushVarint(out, def.sets);
    pushVarint(out, def.secs);
    pushVarint(out, def.rest);
  } else if (def.mode === 'duration') {
    pushVarint(out, def.minutes);
    pushVarint(out, def.rest);
  } else {
    pushVarint(out, def.sets);
    pushVarint(out, def.reps);
    pushVarint(out, def.rest);
  }
  if (def.equipment) pushShareString(out, def.equipment);
  if (def.load) pushShareString(out, def.load);
  if (def.target) pushShareString(out, def.target);
  if (cues.length) {
    pushVarint(out, cues.length);
    for (const cue of cues) pushShareString(out, cue);
  }
}

function writeShareDay(out, entry, includeCues) {
  const circuit = sanitizeCircuitConfig(entry?.circuit);
  out.push(circuit.enabled ? 1 : 0);
  if (circuit.enabled) {
    pushVarint(out, circuit.rounds);
    pushVarint(out, circuit.rest);
  }
  const tasks = entry?.tasks || [];
  pushVarint(out, tasks.length);
  for (const def of tasks) writeShareTask(out, def, includeCues);
}

function encodeSharePayload(project, includeCues) {
  const out = [SHARE2_PAYLOAD_VERSION];
  pushShareString(out, project.name);
  pushShareString(out, project.note || '');
  const cycle = project.cycle || { mode: 'every' };
  const ci = Math.max(0, SHARE2_CYCLE.indexOf(cycle.mode));
  out.push(ci);
  if (ci > 0) {
    const [y, m, d] = String(cycle.startDate || '2026-01-01').split('-').map(Number);
    pushVarint(out, Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86400000));
    if (ci === 3) pushVarint(out, cycle.weeks || 4);
  }
  let mask = 0;
  SHARE2_DAY_ORDER.forEach((wd, idx) => {
    if (project.plan?.[String(wd)]?.tasks?.length) mask |= 1 << idx;
  });
  if (project.plan?.['*']?.tasks?.length) mask |= 128;
  out.push(mask);
  SHARE2_DAY_ORDER.forEach((wd, idx) => {
    if (mask & (1 << idx)) writeShareDay(out, project.plan[String(wd)], includeCues);
  });
  if (mask & 128) {
    const tasks = project.plan['*'].tasks;
    pushVarint(out, tasks.length);
    for (const def of tasks) writeShareTask(out, def, includeCues);
  }
  return Uint8Array.from(out);
}

function readShareTask(bytes, st) {
  const b0 = readShareByte(bytes, st);
  const b1 = readShareByte(bytes, st);
  const kind = SHARE2_KINDS[b0 & 3] || 'bodyweight';
  const modeIdx = (b0 >> 2) & 3;
  const intenIdx = (b0 >> 4) & 3;
  const progIdx = (b0 >> 6) & 3;
  if (modeIdx > 2 || intenIdx > 2 || progIdx > 2) throw shareDecodeError('decode');
  const def = {
    kind,
    mode: SHARE2_MODES[modeIdx],
    intensity: SHARE2_INTENSITIES[intenIdx],
    progression: SHARE2_PROGRESSIONS[progIdx],
    perSide: Boolean(b1 & 1) && SHARE2_MODES[modeIdx] === 'reps',
    superset: Boolean(b1 & 2),
    focus: 'auto',
    equipment: '',
    load: '',
    target: '',
    cues: [],
  };
  if (b1 & 4) {
    const f = readShareByte(bytes, st);
    if (f >= SHARE2_FOCUS.length) throw shareDecodeError('decode');
    def.focus = SHARE2_FOCUS[f];
  }
  def.name = readShareString(bytes, st);
  if (def.mode === 'hold') {
    def.sets = readShareVarint(bytes, st);
    def.secs = readShareVarint(bytes, st);
    def.rest = readShareVarint(bytes, st);
  } else if (def.mode === 'duration') {
    def.minutes = readShareVarint(bytes, st);
    def.rest = readShareVarint(bytes, st);
  } else {
    def.sets = readShareVarint(bytes, st);
    def.reps = readShareVarint(bytes, st);
    def.rest = readShareVarint(bytes, st);
  }
  if (b1 & 8) def.equipment = readShareString(bytes, st);
  if (b1 & 16) def.load = readShareString(bytes, st);
  if (b1 & 32) def.target = readShareString(bytes, st);
  if (b1 & 64) {
    const count = readShareByte(bytes, st);
    if (count > CUSTOM_LIMITS.cueCount) throw shareDecodeError('decode');
    for (let i = 0; i < count; i++) def.cues.push(readShareString(bytes, st));
  }
  return def;
}

function readShareDay(bytes, st) {
  const flag = readShareByte(bytes, st);
  if (flag > 1) throw shareDecodeError('decode');
  const circuit = { enabled: flag === 1, rounds: 3, rest: 60 };
  if (circuit.enabled) {
    circuit.rounds = readShareVarint(bytes, st);
    circuit.rest = readShareVarint(bytes, st);
  }
  const count = readShareVarint(bytes, st);
  if (count < 1 || count > CUSTOM_LIMITS.maxTasks) throw shareDecodeError('content');
  const tasks = [];
  for (let i = 0; i < count; i++) tasks.push(readShareTask(bytes, st));
  return { tasks, circuit };
}

function readShareProject(bytes) {
  const st = { i: 0 };
  const version = readShareByte(bytes, st);
  if (version !== SHARE2_PAYLOAD_VERSION) return { error: 'version' };
  const name = readShareString(bytes, st);
  const note = readShareString(bytes, st);
  const ci = readShareByte(bytes, st);
  if (ci > 3) throw shareDecodeError('decode');
  const cycle = { mode: SHARE2_CYCLE[ci], weeks: 4, startDate: '2026-01-01' };
  if (ci > 0) {
    const dayNum = readShareVarint(bytes, st);
    const date = new Date(dayNum * 86400000);
    if (Number.isNaN(date.getTime())) throw shareDecodeError('decode');
    const y = date.getUTCFullYear();
    if (y < 2000 || y > 2100) throw shareDecodeError('decode');
    cycle.startDate = `${y}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
    if (ci === 3) cycle.weeks = readShareVarint(bytes, st);
  }
  const mask = readShareByte(bytes, st);
  const plan = {};
  SHARE2_DAY_ORDER.forEach((wd, idx) => {
    if (mask & (1 << idx)) plan[String(wd)] = readShareDay(bytes, st);
  });
  if (mask & 128) {
    const count = readShareVarint(bytes, st);
    if (count < 1 || count > CUSTOM_LIMITS.maxTasks) throw shareDecodeError('content');
    const tasks = [];
    for (let i = 0; i < count; i++) tasks.push(readShareTask(bytes, st));
    plan['*'] = { tasks, circuit: { enabled: false, rounds: 3, rest: 60 } };
  }
  if (st.i !== bytes.length) throw shareDecodeError('decode');
  return { name, note, plan, cycle };
}

function taskFromLegacySharePayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    name: raw.n,
    kind: raw.k,
    mode: raw.m,
    sets: raw.s,
    reps: raw.r,
    secs: raw.h,
    minutes: raw.u,
    rest: raw.e,
    perSide: Boolean(raw.p),
    intensity: raw.i || 'medium',
    focus: raw.f || 'auto',
    equipment: raw.q || '',
    load: raw.l || '',
    target: raw.g || '',
    cues: raw.c || [],
    progression: raw.z || 'flat',
    superset: Boolean(raw.ss),
  };
}

/** 旧版（v1.2 的 RTX1）JSON 分享码：仍可导入，统一转换为按星期分组的周计划结构 */
function decodeLegacyShareCode(text) {
  const m = /^RTX1\.([A-Za-z0-9_-]+)\.([0-9a-z]+)$/.exec(text);
  if (!m) return { ok: false, error: 'format', message: '分享码格式不正确，应以 RT2. 开头' };
  if (hashStr(m[1]).toString(36) !== m[2]) {
    return { ok: false, error: 'checksum', message: '分享码校验失败，可能复制不完整或被修改' };
  }
  let payload = null;
  try {
    const json = base64UrlToUtf8Compat(m[1]);
    if (json.length > CUSTOM_LIMITS.shareText) {
      return { ok: false, error: 'size', message: '分享码内容过长，无法识别' };
    }
    payload = JSON.parse(json);
  } catch {
    return { ok: false, error: 'decode', message: '分享码内容无法解析，请确认复制完整' };
  }
  if (!payload || payload.v !== 1) {
    return { ok: false, error: 'version', message: '分享码版本不受支持，请更新应用后再试' };
  }
  const rawTasks = Array.isArray(payload.t) ? payload.t : [];
  const project = sanitizeCustomProject(
    {
      name: payload.n,
      note: payload.d,
      days: payload.w,
      tasks: rawTasks.slice(0, CUSTOM_LIMITS.maxTasks + 8).map(taskFromLegacySharePayload).filter(Boolean),
      cycle: payload.y,
      circuit: payload.x,
    },
    { freshIds: true, nowIso: new Date().toISOString() },
  );
  if (!project) return { ok: false, error: 'content', message: '分享码里没有可用的训练项目' };
  return { ok: true, project };
}

function base64UrlToUtf8Compat(text) {
  const bytes = base64UrlToBytes(text);
  return SHARE_TD.decode(bytes);
}

/**
 * 导出自定义项目为分享码：RT2.<base64url(deflate(紧凑二进制))>.<4 位校验>
 * - 一个项目即包含整周各天的动作与循环设置，只生成一个码
 * - 纯函数、无加密：同一份配置永远得到同一个分享码
 * - opts.includeCues === false 时不写入动作要点，分享码更短
 */
export function encodeShareCode(projectLike, opts = {}) {
  const includeCues = opts.includeCues !== false;
  const project = sanitizeCustomProject(projectLike);
  if (!project) return '';
  try {
    const packed = deflateRaw(encodeSharePayload(project, includeCues), { level: 9 });
    const b64 = bytesToBase64Url(packed);
    const check = hashStr(b64).toString(36).padStart(4, '0').slice(0, 4);
    return `${SHARE2_PREFIX}.${b64}.${check}`;
  } catch {
    return '';
  }
}

/** 解析分享码（RT2 压缩码 / 旧版 RTX1 码）；成功返回 { ok: true, project }（全新 id，可直接编辑保存） */
export function decodeShareCode(code) {
  const text = String(code ?? '').replace(/\s+/g, '');
  if (!text) return { ok: false, error: 'empty', message: '请先粘贴分享码' };
  if (text.startsWith('RTX1.')) return decodeLegacyShareCode(text);
  const m = /^RT2\.([A-Za-z0-9_-]+)\.([0-9a-z]{1,8})$/.exec(text);
  if (!m) return { ok: false, error: 'format', message: '分享码格式不正确，应以 RT2. 开头' };
  if (text.length > CUSTOM_LIMITS.shareText) {
    return { ok: false, error: 'size', message: '分享码内容过长，无法识别' };
  }
  const expect = hashStr(m[1]).toString(36).padStart(4, '0').slice(0, 4);
  if (m[2] !== expect) {
    return { ok: false, error: 'checksum', message: '分享码校验失败，可能复制不完整或被修改' };
  }
  const decodeFail = { ok: false, error: 'decode', message: '分享码内容无法解析，请确认复制完整' };
  let raw = null;
  try {
    const bytes = base64UrlToBytes(m[1]);
    if (bytes.length > SHARE2_MAX_BYTES) return { ok: false, error: 'size', message: '分享码内容过长，无法识别' };
    raw = inflateRaw(bytes);
  } catch {
    return decodeFail;
  }
  if (!raw || raw.length > SHARE2_MAX_RAW) return { ok: false, error: 'size', message: '分享码内容过长，无法识别' };
  let parsed = null;
  try {
    parsed = readShareProject(raw);
  } catch (err) {
    if (err && err.shareError === 'content') {
      return { ok: false, error: 'content', message: '分享码里没有可用的训练项目' };
    }
    return decodeFail;
  }
  if (parsed.error === 'version') {
    return { ok: false, error: 'version', message: '分享码版本不受支持，请更新应用后再试' };
  }
  if (parsed.error === 'content') {
    return { ok: false, error: 'content', message: '分享码里没有可用的训练项目' };
  }
  const project = sanitizeCustomProject(
    { name: parsed.name, note: parsed.note, plan: parsed.plan, cycle: parsed.cycle },
    { freshIds: true, nowIso: new Date().toISOString() },
  );
  if (!project) return { ok: false, error: 'content', message: '分享码里没有可用的训练项目' };
  return { ok: true, project };
}

function countDraftTasks(draft) {
  if (!draft || typeof draft !== 'object') return 0;
  let total = 0;
  const plan = draft.plan && typeof draft.plan === 'object' ? draft.plan : null;
  if (plan) {
    for (const entry of Object.values(plan)) {
      if (Array.isArray(entry)) total += entry.length;
      else if (entry && Array.isArray(entry.tasks)) total += entry.tasks.length;
    }
  }
  if (!plan && Array.isArray(draft.tasks)) total += draft.tasks.length;
  return total;
}

/**
 * 保存新建 / 编辑的自定义项目（一个项目可分别编排周一到周日每天的动作）：
 * - 若勾选了已被其它项目占用的星期，自动把该星期移交给当前项目
 * - 若今日排期发生变化且今日尚未完成任何每日任务，则今日课表立即刷新（保留加练）
 * - 若今日已完成过每日任务，则今日课表不变，新排期从下一个系统日 06:00 起生效
 */
export function saveCustomProject(state, draft, today, nowIso = new Date().toISOString()) {
  if (!draft || typeof draft !== 'object') return { error: 'invalid' };
  const name = cleanText(draft.name, CUSTOM_LIMITS.projectName);
  if (!name) return { error: 'name' };
  if (!countDraftTasks(draft)) return { error: 'empty' };
  if (!Array.isArray(state.customProjects)) state.customProjects = [];

  const existing = draft.id ? state.customProjects.find((p) => p.id === draft.id) : null;
  if (!existing && state.customProjects.length >= CUSTOM_LIMITS.maxProjects) return { error: 'limit' };

  const clean = sanitizeCustomProject(
    {
      ...draft,
      name,
      id: existing ? existing.id : makeId('cp'),
      createdAt: existing ? existing.createdAt : nowIso,
      updatedAt: nowIso,
    },
    { nowIso },
  );
  if (!clean) return { error: 'invalid' };

  const beforePlan = generateDayPlan(today, state.user, state.customProjects);
  const took = [];
  const cleanDays = clean.days;
  for (const other of state.customProjects) {
    if (!other || other.id === clean.id) continue;
    if (other.plan && typeof other.plan === 'object') {
      const overlap = cleanDays.filter((d) => other.plan[String(d)]?.tasks?.length);
      if (overlap.length) {
        const moved = [];
        for (const d of overlap) {
          moved.push(...other.plan[String(d)].tasks);
          delete other.plan[String(d)];
        }
        other.days = projectWeekdays(other);
        // 其它项目被完全接管后，原有动作收进「手动动作组」，避免悄悄丢掉用户的数据
        if (!other.days.length && !other.plan['*']?.tasks?.length && moved.length) {
          other.plan['*'] = {
            tasks: moved.slice(0, CUSTOM_LIMITS.maxTasks),
            circuit: sanitizeCircuitConfig(null),
          };
        }
        took.push({ name: other.name, days: overlap });
      }
    } else if (Array.isArray(other.days)) {
      const overlap = other.days.filter((d) => cleanDays.includes(d));
      if (overlap.length) {
        other.days = other.days.filter((d) => !cleanDays.includes(d));
        took.push({ name: other.name, days: overlap });
      }
    }
  }
  if (existing) Object.assign(existing, clean);
  else state.customProjects.push(clean);
  // 被完全接管、已没有任何动作的项目不再保留
  state.customProjects = state.customProjects.filter((p) => p.id === clean.id || projectTotalTasks(p) > 0);

  const afterPlan = generateDayPlan(today, state.user, state.customProjects);
  const day = ensureDay(state, today);
  const hasDailyDone = day.tasks.some((t) => !t.bonus && t.done);
  let appliedToday = false;
  let pendingToday = false;

  if (beforePlan.signature !== afterPlan.signature) {
    if (hasDailyDone) {
      pendingToday = true;
    } else {
      const prevBonus = day.tasks.filter((t) => t.bonus);
      state.days[today] = {
        date: today,
        type: afterPlan.type,
        tasks: [...afterPlan.tasks, ...prevBonus],
        bonusClaimed: false,
        createdAt: day.createdAt || nowIso,
        regeneratedAt: nowIso,
        signature: afterPlan.signature,
        source: afterPlan.source || 'auto',
        customProjectId: afterPlan.customProjectId,
        customName: afterPlan.customName,
        manual: false,
      };
      appliedToday = true;
    }
  }

  const daysText = clean.days.length ? clean.days.map((d) => WEEK_LONG[d]).join('、') : '仅手动使用';
  addLog(
    state,
    {
      kind: 'system',
      text: `自定义项目「${clean.name}」已保存`,
      detail: `每周 ${clean.days.length} 天 · 共 ${projectTotalTasks(clean)} 个训练动作 · ${daysText}${
        appliedToday ? ' · 今日已生效' : pendingToday ? ' · 明日 06:00 生效' : ''
      }`,
    },
    nowIso,
  );
  return { project: clean, appliedToday, pendingToday, took };
}

/** 删除自定义项目：必要时刷新今日课表 */
export function removeCustomProject(state, projectId, today, nowIso = new Date().toISOString()) {
  if (!Array.isArray(state.customProjects)) state.customProjects = [];
  const target = state.customProjects.find((p) => p.id === projectId);
  if (!target) return { error: 'missing' };
  const beforePlan = generateDayPlan(today, state.user, state.customProjects);
  state.customProjects = state.customProjects.filter((p) => p.id !== projectId);
  const afterPlan = generateDayPlan(today, state.user, state.customProjects);
  const day = ensureDay(state, today);
  const hasDailyDone = day.tasks.some((t) => !t.bonus && t.done);
  const affectsToday = beforePlan.signature !== afterPlan.signature || day.customProjectId === projectId;
  let appliedToday = false;
  let pendingToday = false;
  if (affectsToday) {
    if (hasDailyDone) {
      pendingToday = true;
    } else {
      const prevBonus = day.tasks.filter((t) => t.bonus);
      state.days[today] = {
        date: today,
        type: afterPlan.type,
        tasks: [...afterPlan.tasks, ...prevBonus],
        bonusClaimed: false,
        createdAt: day.createdAt || nowIso,
        regeneratedAt: nowIso,
        signature: afterPlan.signature,
        source: afterPlan.source || 'auto',
        customProjectId: afterPlan.customProjectId,
        customName: afterPlan.customName,
        manual: false,
      };
      appliedToday = true;
    }
  }
  addLog(
    state,
    { kind: 'system', text: `已删除自定义项目「${target.name}」`, detail: appliedToday ? '今日课表已自动刷新' : pendingToday ? '今日课表保持不变，明日 06:00 起生效' : '' },
    nowIso,
  );
  return { appliedToday, pendingToday, name: target.name };
}

/**
 * 把自定义项目应用到今日（手动切换今日课表）：使用该项目「今天星期几」对应的动作，
 * 旧数据「未固定排期」的手动动作同样可用。今日已完成任意每日任务时不可替换，避免结算错乱。
 */
export function applyCustomProjectToday(state, projectId, today, nowIso = new Date().toISOString()) {
  const project = (state.customProjects || []).find((p) => p.id === projectId);
  if (!project) return { error: 'missing' };
  const wd = weekdayOf(today);
  const entry = projectDayConfig(project, wd) || projectManualConfig(project);
  if (!entry || !entry.tasks?.length) return { error: 'rest' };
  const day = ensureDay(state, today);
  if (day.tasks.some((t) => !t.bonus && t.done)) return { error: 'started' };
  const plan = generateCustomPlan(today, state.user, project);
  const tasks = plan.tasks;
  if (!tasks.length) return { error: 'empty' };
  const prevBonus = day.tasks.filter((t) => t.bonus);
  state.days[today] = {
    date: today,
    type: 'training',
    tasks: [...tasks, ...prevBonus],
    bonusClaimed: false,
    createdAt: day.createdAt || nowIso,
    regeneratedAt: nowIso,
    signature: `manual|${project.id}|${project.updatedAt || ''}`,
    source: 'custom',
    customProjectId: project.id,
    customName: project.name,
    manual: true,
  };
  addLog(
    state,
    {
      kind: 'system',
      text: `今日课表已切换为自定义项目「${project.name}」`,
      detail: `共 ${tasks.length} 项 · 预计约 ${tasks.reduce((sum, t) => sum + t.estMin, 0)} 分钟`,
    },
    nowIso,
  );
  return { day: state.days[today], count: tasks.length };
}

/** 从分享码导入自定义项目：保留完整内容，生成新 id 并追加到项目库 */
export function importCustomFromCode(state, code, nowIso = new Date().toISOString()) {
  if (!Array.isArray(state.customProjects)) state.customProjects = [];
  const decoded = decodeShareCode(code);
  if (!decoded.ok) return decoded;
  if (state.customProjects.length >= CUSTOM_LIMITS.maxProjects) {
    return { ok: false, error: 'limit', message: `自定义项目最多保存 ${CUSTOM_LIMITS.maxProjects} 个，请先删除不用的项目` };
  }
  const project = decoded.project;
  const baseName = project.name;
  const usedNames = new Set(state.customProjects.map((p) => p.name));
  if (usedNames.has(project.name)) {
    let i = 2;
    while (usedNames.has(`${Array.from(baseName).slice(0, 16).join('')}·${i}`)) i += 1;
    project.name = `${Array.from(baseName).slice(0, 16).join('')}·${i}`;
  }
  project.createdAt = nowIso;
  project.updatedAt = nowIso;
  state.customProjects.push(project);
  addLog(
    state,
    {
      kind: 'system',
      text: `已通过分享码导入自定义项目「${project.name}」`,
      detail: `${projectTotalTasks(project)} 个训练动作${
        project.days.length ? ` · 每周 ${project.days.length} 天（${project.days.map((d) => WEEK_LONG[d]).join('、')}）` : ' · 仅手动使用'
      }`,
    },
    nowIso,
  );
  return { ok: true, project };
}

/* ------------------------------- 违约处罚与结算 ------------------------------ */

/** 单项任务未完成时，各属性将扣除的点数 */
export function penaltyForRewards(rewards) {
  const out = {};
  for (const [key, value] of Object.entries(rewards || {})) {
    if (!ATTRS[key] || !(Number(value) > 0)) continue;
    out[key] = Math.max(1, Math.ceil(Number(value) * LATE_PENALTY_RATE));
  }
  return out;
}

/** 计算某天尚未完成的每日任务会触发多少处罚（不含加练） */
export function penaltyPreview(day) {
  const undone = dailyTasks(day).filter((t) => !t.done);
  const detail = {};
  const tasks = [];
  let points = 0;
  for (const t of undone) {
    const deductions = penaltyForRewards(t.rewards);
    const taskPoints = Object.values(deductions).reduce((sum, n) => sum + n, 0);
    if (!taskPoints) continue;
    tasks.push({ uid: t.uid, name: t.name, deductions, points: taskPoints });
    for (const [key, value] of Object.entries(deductions)) detail[key] = (detail[key] || 0) + value;
    points += taskPoints;
  }
  return { points, detail, tasks, remaining: undone.length };
}

/**
 * 每日 06:00 结算：把 settledThrough 之后、today 之前的所有系统日逐个结算。
 * 未完成每日任务的日子按 penaltyPreview 扣除属性；已完成的日子仅标记 settled。
 * 兼容旧数据：settledThrough 缺失时视为从昨天开始生效，不追溯处罚。
 */
export function settlePendingDays(state, today, nowIso = new Date().toISOString()) {
  const result = {
    settledDays: 0,
    penalties: [],
    points: 0,
    planned: 0,
    from: null,
    to: null,
    itemsUsed: [],
    contractEvents: [],
  };
  if (!state.days) state.days = {};
  if (!state.settledThrough) {
    state.settledThrough = addDays(today, -1);
    return result;
  }
  const last = addDays(today, -1);
  if (state.settledThrough >= last) return result;

  const joined = state.user?.joinedAt || today;
  let cur = addDays(state.settledThrough, 1);
  if (cur < joined) cur = joined;
  result.from = cur <= last ? cur : null;
  result.to = last;

  let guard = 0;
  while (cur <= last && guard < 400) {
    const day = ensureDay(state, cur);
    const prog = dayProgress(day);
    const allClear = prog.total > 0 && prog.done >= prog.total;

    if (allClear) {
      day.settled = true;
      day.settledAt = day.settledAt || nowIso;
      const ev = contractOnSettledDay(state, cur, true, today, nowIso);
      if (ev) result.contractEvents.push(ev);
    } else {
      const preview = penaltyPreview(day);
      let sourceDetail = preview.detail;
      let usedItem = null;
      let shielded = false;
      if (preview.points > 0) {
        if (state.inventory?.charm > 0) {
          state.inventory.charm -= 1;
          usedItem = 'charm';
          shielded = true;
          sourceDetail = {};
        } else if (state.inventory?.potion > 0) {
          state.inventory.potion -= 1;
          usedItem = 'potion';
          sourceDetail = {};
          for (const [key, amount] of Object.entries(preview.detail)) {
            sourceDetail[key] = Math.max(1, Math.ceil(amount * 0.5));
          }
        }
      }
      const applied = {};
      let actual = 0;
      for (const [key, amount] of Object.entries(sourceDetail)) {
        const before = state.attrs[key] || 0;
        const after = Math.max(0, before - amount);
        state.attrs[key] = after;
        const diff = before - after;
        if (diff > 0) {
          applied[key] = diff;
          actual += diff;
        }
      }
      const detailText = Object.entries(applied)
        .map(([key, value]) => `${ATTRS[key]?.name || key} -${value}`)
        .join(' · ');
      const missing = preview.tasks.map((t) => ({ name: t.name, points: t.points }));
      day.settled = true;
      day.settledAt = nowIso;
      day.penalty = {
        at: nowIso,
        planned: preview.points,
        points: actual,
        detail: applied,
        tasks: missing,
        item: usedItem || undefined,
      };
      if (preview.points > 0) {
        state.totals.penalties = (state.totals.penalties || 0) + 1;
        state.totals.penaltyPoints = (state.totals.penaltyPoints || 0) + actual;
      }
      let logDetail = `${prog.done}/${prog.total} 项 · ${detailText || '属性已为 0，无法继续扣除'}`;
      if (usedItem === 'charm') logDetail = `免罚护符生效 · 本次处罚完全豁免（应扣 ${preview.points} 点）`;
      else if (usedItem === 'potion') logDetail = `恢复药剂生效 · 应扣 ${preview.points} 点，实际扣除 ${actual} 点${detailText ? `（${detailText}）` : ''}`;
      addLog(
        state,
        {
          kind: 'punish',
          text: `${fmtMD(cur)}课表未完成，触发系统处罚`,
          detail: logDetail,
        },
        nowIso,
      );
      result.penalties.push({
        date: cur,
        done: prog.done,
        total: prog.total,
        missing,
        detail: applied,
        points: actual,
        planned: preview.points,
        item: usedItem || null,
        shielded,
      });
      if (usedItem) result.itemsUsed.push({ item: usedItem, date: cur, saved: preview.points - actual });
      result.points += actual;
      result.planned += preview.points;
      const ev = contractOnSettledDay(state, cur, false, today, nowIso);
      if (ev) result.contractEvents.push(ev);
    }

    // 当日奇遇到期（未领取的补给 / 未完成的试炼 / 未使用完的增益）
    const de = state.dailyEvent;
    if (de && de.date === cur && (de.status === 'active' || de.status === 'accepted')) {
      de.status = 'expired';
    }

    result.settledDays += 1;
    state.settledThrough = cur;
    cur = addDays(cur, 1);
    guard += 1;
  }
  if (state.settledThrough < last) state.settledThrough = last;
  if (result.penalties.length) {
    pushAnnouncement(
      state,
      {
        kind: 'punish',
        title: '违约处罚已结算',
        text: `${result.penalties.length} 个系统日未完成每日任务，共扣除 ${result.points} 点属性${result.planned > result.points ? `（应扣 ${result.planned} 点）` : ''}。`,
      },
      nowIso,
    );
  }
  return result;
}

function buildTask(ex, user, rng, opts = {}) {
  const level = user.level;
  const fit = FITNESS_LEVELS[level] || FITNESS_LEVELS.beginner;
  const mul = fit.rewardMul;
  const mode = ex.mode;

  let sets = null;
  let reps = null;
  let secs = null;
  let minutes = null;
  let targetText = '';
  let estMin = 2;

  if (mode === 'reps') {
    sets = ex.sets[level];
    reps = ex.reps[level];
    targetText = `${sets} 组 × ${reps} 次${ex.perSide ? '/侧' : ''}`;
    estMin = Math.max(2, Math.round((sets * (reps * 3.5 + (ex.rest || 30))) / 60));
  } else if (mode === 'hold') {
    sets = ex.sets[level];
    secs = ex.secs[level];
    targetText = `${sets} 组 × ${secs} 秒`;
    estMin = Math.max(2, Math.round((sets * (secs + (ex.rest || 30))) / 60));
  } else {
    minutes = ex.mins[level];
    targetText = `${minutes} 分钟`;
    estMin = minutes;
  }

  const rewards = {};
  for (const [key, value] of Object.entries(ex.rewardBase)) {
    rewards[key] = Math.max(1, Math.round(value * mul));
  }
  const expMul = opts.expMul ?? 1;
  const exp = Math.max(8, Math.round(ex.expBase * mul * expMul));

  return {
    uid:
      opts.uid ||
      `${ex.id}_${Math.floor(rng() * 1e9)
        .toString(36)
        .padStart(6, '0')}`,
    exerciseId: ex.id,
    name: ex.name,
    category: ex.category,
    mode,
    sets,
    reps,
    secs,
    minutes,
    perSide: Boolean(ex.perSide),
    rest: ex.rest || 30,
    targetText,
    estMin,
    rewards,
    exp,
    bonus: Boolean(opts.bonus),
    done: false,
    doneAt: null,
    setsDone: 0,
    elapsedMs: 0,
  };
}

function pickWeighted(items, weights, rng) {
  let sum = 0;
  for (const item of items) sum += Math.max(0, weights[item] || 0);
  if (sum <= 0) return items[Math.floor(rng() * items.length)];
  let roll = rng() * sum;
  for (const item of items) {
    roll -= Math.max(0, weights[item] || 0);
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

function generateTrainingPlan(dateStrValue, user, rng, signature) {
  const total = PLAN_TASK_COUNT[user.dailyMinutes] || 4;
  const mainCount = total - 1;

  const useYoga =
    total >= 4 &&
    ['vitality', 'endurance', 'fat_loss'].includes(user.goal) &&
    rng() < 0.42;
  const cooldownId = useYoga ? 'yoga_flow' : 'full_stretch';

  const pool = EXERCISES.filter(
    (ex) =>
      !ex.cooldown &&
      !ex.recovery &&
      (!ex.levels || ex.levels.includes(user.level)),
  );

  const baseWeights = new Map();
  for (const ex of pool) {
    let w = ex.goals[user.goal] || 0;
    if (w <= 0) {
      baseWeights.set(ex.id, 0);
      continue;
    }
    if (ex.levels && !ex.levels.includes('beginner')) {
      w *= user.level === 'advanced' ? 1.4 : 1.12;
    }
    baseWeights.set(ex.id, w);
  }

  const picked = [];
  const catCount = {};
  for (let n = 0; n < mainCount; n++) {
    const candidates = [];
    for (const ex of pool) {
      if (picked.includes(ex.id)) continue;
      const base = baseWeights.get(ex.id) || 0;
      if (base <= 0) continue;
      const cc = catCount[ex.category] || 0;
      let w = base;
      if (cc === 1) w *= 0.4;
      if (cc >= 2) w *= 0.06;
      w *= 0.4 + rng() * 0.85;
      candidates.push({ ex, w });
    }
    if (!candidates.length) break;

    let sum = 0;
    for (const c of candidates) sum += c.w;
    let roll = rng() * sum;
    let chosen = candidates[candidates.length - 1].ex;
    for (const c of candidates) {
      roll -= c.w;
      if (roll <= 0) {
        chosen = c.ex;
        break;
      }
    }
    picked.push(chosen.id);
    catCount[chosen.category] = (catCount[chosen.category] || 0) + 1;
  }

  picked.sort((a, b) => {
    const ca = CATEGORY_ORDER[EX_BY_ID[a].category] ?? 9;
    const cb = CATEGORY_ORDER[EX_BY_ID[b].category] ?? 9;
    return ca - cb;
  });

  const tasks = picked.map((id) => buildTask(EX_BY_ID[id], user, rng));
  tasks.push(buildTask(EX_BY_ID[cooldownId], user, rng));

  return { date: dateStrValue, type: 'training', tasks, signature };
}

function generateRecoveryPlan(dateStrValue, user, rng, signature) {
  const calmCount = user.dailyMinutes <= 15 ? 1 : 2;
  const mobilityId = pickWeighted(RECOVERY_MOBILITY, { cat_cow: 1, wall_angel: 1 }, rng);
  const calmWeights = {
    full_stretch: 3.2,
    brisk_walk: user.dailyMinutes >= 25 ? 2.4 : 1.2,
    neck_relax: 1.5,
    deep_breath: 1.4,
  };
  const calmLeft = [...RECOVERY_CALM];
  const calmPicked = [];
  for (let i = 0; i < calmCount; i++) {
    const pick = pickWeighted(calmLeft, calmWeights, rng);
    calmPicked.push(pick);
    calmLeft.splice(calmLeft.indexOf(pick), 1);
  }

  const ids = [mobilityId, ...calmPicked];
  const tasks = ids.map((id) => buildTask(EX_BY_ID[id], user, rng));

  return { date: dateStrValue, type: 'recovery', tasks, signature };
}

/**
 * 生成某一天的计划（确定性：同一天、同一份计划永远生成相同任务）
 */
export function generateDayPlan(dateStrValue, user, customProjects = []) {
  const weekday = weekdayOf(dateStrValue);
  const custom = findScheduledProject(customProjects, weekday, dateStrValue);
  if (custom) return generateCustomPlan(dateStrValue, user, custom);

  const signature = planSignature(user);
  const rng = mulberry32(hashStr(`${dateStrValue}#${signature}`));
  const isTrainingDay = (user.schedule || []).includes(weekday);
  if (!isTrainingDay) {
    return generateRecoveryPlan(dateStrValue, user, rng, signature);
  }
  return generateTrainingPlan(dateStrValue, user, rng, signature);
}

export function ensureDay(state, dateStrValue) {
  if (!state.days) state.days = {};
  if (state.days[dateStrValue]) return state.days[dateStrValue];
  const plan = generateDayPlan(dateStrValue, state.user, state.customProjects || []);
  const day = {
    date: dateStrValue,
    type: plan.type,
    tasks: plan.tasks,
    bonusClaimed: false,
    createdAt: new Date().toISOString(),
    signature: plan.signature,
  };
  if (plan.source === 'custom') {
    day.source = 'custom';
    day.customProjectId = plan.customProjectId;
    day.customName = plan.customName;
  }
  state.days[dateStrValue] = day;
  return day;
}

export function dailyTasks(day) {
  return day.tasks.filter((t) => !t.bonus);
}

export function bonusTasks(day) {
  return day.tasks.filter((t) => t.bonus);
}

export function dayProgress(day) {
  const list = dailyTasks(day);
  const done = list.filter((t) => t.done).length;
  return { done, total: list.length, ratio: list.length ? done / list.length : 0 };
}

export function dayEstimate(day) {
  return dailyTasks(day).reduce((sum, t) => sum + (t.estMin || 0), 0);
}

export function dayAttrGain(day) {
  const sum = {};
  for (const t of day.tasks) {
    if (!t.done) continue;
    for (const [key, value] of Object.entries(t.rewards || {})) {
      sum[key] = (sum[key] || 0) + value;
    }
  }
  return sum;
}

export function dayExpGain(day) {
  return day.tasks.reduce((sum, t) => sum + (t.done ? t.exp || 0 : 0), 0);
}

export function getBonusOptions(state, dateStrValue) {
  const day = ensureDay(state, dateStrValue);
  const used = new Set(bonusTasks(day).map((t) => t.exerciseId));
  const ids = BONUS_BY_LEVEL[state.user.level] || BONUS_BY_LEVEL.beginner;
  const rng = mulberry32(hashStr(`${dateStrValue}bonus${state.user.level}`));
  return ids
    .filter((id) => !used.has(id) && EX_BY_ID[id])
    .slice(0, 4)
    .map((id) => ({
      exercise: EX_BY_ID[id],
      preview: buildTask(EX_BY_ID[id], state.user, rng, {
        bonus: true,
        expMul: 0.8,
        uid: 'preview',
      }),
    }));
}

export function addBonusTask(state, dateStrValue, exerciseId) {
  const day = ensureDay(state, dateStrValue);
  const existing = bonusTasks(day);
  const normal = existing.filter((t) => !t.trial && !t.makeup);
  if (normal.length >= BONUS_TASK_LIMIT) return { error: 'limit' };
  const ids = BONUS_BY_LEVEL[state.user.level] || [];
  if (!ids.includes(exerciseId) || !EX_BY_ID[exerciseId]) return { error: 'unavailable' };
  if (existing.some((t) => t.exerciseId === exerciseId)) return { error: 'exists' };

  const rng = mulberry32(hashStr(`${dateStrValue}bonus${exerciseId}${Date.now()}`));
  const uid = `bonus_${exerciseId}_${Date.now().toString(36)}_${Math.floor(Math.random() * 46656)
    .toString(36)
    .padStart(3, '0')}`;
  const task = buildTask(EX_BY_ID[exerciseId], state.user, rng, {
    bonus: true,
    expMul: 0.8,
    uid,
  });
  day.tasks.push(task);
  addLog(
    state,
    {
      kind: 'system',
      text: `已加入加练任务「${task.name}」`,
      detail: `今日加练 ${normal.length + 1}/${BONUS_TASK_LIMIT} · ${task.targetText}`,
    },
    new Date().toISOString(),
  );
  return { task };
}

/* --------------------------------- 打卡 / 奖励 ------------------------------ */

export function getDisplayStreak(state, today) {
  const { lastDate, count } = state.streak || {};
  if (!lastDate) return 0;
  if (lastDate === today) return count || 0;
  if (lastDate === addDays(today, -1)) return count || 0;
  return 0;
}

export function trainedOn(state, dateStrValue) {
  return state.streak?.lastDate === dateStrValue;
}

/**
 * 完成任务：结算属性、经验、连续打卡、完美日宝箱、升级与成就
 */
export function completeTask(state, dateStrValue, uid, now = new Date()) {
  const day = ensureDay(state, dateStrValue);
  const task = day.tasks.find((t) => t.uid === uid);
  if (!task || task.done) return null;

  const nowIso = now.toISOString();
  const beforeLevel = levelFromExp(state.exp || 0).level;

  task.done = true;
  task.doneAt = nowIso;
  if (task.mode === 'reps' || task.mode === 'hold') task.setsDone = task.sets;
  if (task.mode === 'duration') task.elapsedMs = (task.minutes || 0) * 60000;

  const gains = { ...(task.rewards || {}) };
  for (const [key, value] of Object.entries(gains)) {
    state.attrs[key] = (state.attrs[key] || 0) + value;
  }

  // 经验结算：奇遇增益（×1.2）与双倍经验卡（×2）可叠加
  const baseExp = task.exp || 0;
  let expGain = baseExp;
  let eventBoost = 0;
  const de = state.dailyEvent;
  if (de && de.date === dateStrValue && de.type === 'buff' && de.status === 'active' && Number(de.mul) > 1) {
    eventBoost = Number(de.mul);
    expGain = Math.round(expGain * eventBoost);
  }
  let doubleExp = false;
  if (Number(state.inventory?.double_exp) > 0) {
    state.inventory.double_exp -= 1;
    doubleExp = true;
    expGain *= 2;
  }
  state.exp = (state.exp || 0) + expGain;
  state.totals.expEarned = (state.totals.expEarned || 0) + expGain;
  state.totals.completedTasks = (state.totals.completedTasks || 0) + 1;
  state.totals.workoutMinutes = (state.totals.workoutMinutes || 0) + (task.estMin || 0);

  const gainText = Object.entries(gains)
    .map(([key, value]) => `${ATTRS[key]?.name || key} +${value}`)
    .join(' · ');
  addLog(
    state,
    {
      kind: 'task',
      text: `完成「${task.name}」${task.bonus ? '（加练）' : ''}`,
      detail: `${gainText} · 经验 +${expGain}${doubleExp ? '（双倍经验卡）' : ''}${eventBoost ? `（${de.boostName || '状态增益'} ×${eventBoost}）` : ''}`,
    },
    nowIso,
  );

  // 连续打卡（当天完成任意任务即算打卡，含加练）
  let streakBonus = null;
  if (state.streak.lastDate !== dateStrValue) {
    const yesterday = addDays(dateStrValue, -1);
    state.streak.count = state.streak.lastDate === yesterday ? (state.streak.count || 0) + 1 : 1;
    state.streak.lastDate = dateStrValue;
    state.streak.best = Math.max(state.streak.best || 0, state.streak.count);
    if (state.streak.count > 0 && state.streak.count % STREAK_MILESTONE.every === 0) {
      state.freePoints = (state.freePoints || 0) + STREAK_MILESTONE.freePoints;
      state.exp += STREAK_MILESTONE.exp;
      state.totals.expEarned += STREAK_MILESTONE.exp;
      streakBonus = {
        days: state.streak.count,
        exp: STREAK_MILESTONE.exp,
        freePoints: STREAK_MILESTONE.freePoints,
      };
      addLog(
        state,
        {
          kind: 'streak',
          text: `连续打卡 ${state.streak.count} 天，触发阶段奖励`,
          detail: `自由属性点 +${STREAK_MILESTONE.freePoints} · 经验 +${STREAK_MILESTONE.exp}`,
        },
        nowIso,
      );
      pushAnnouncement(
        state,
        {
          kind: 'streak',
          title: `连续打卡 ${state.streak.count} 天`,
          text: `阶段奖励已发放：自由属性点 +${STREAK_MILESTONE.freePoints} · 经验 +${STREAK_MILESTONE.exp}。`,
        },
        nowIso,
      );
    }
  }

  // 每日全清宝箱（只统计每日任务，不含加练）
  const progressBefore = dayProgress(day);
  let clearBonus = null;
  const clearedNow =
    progressBefore.total > 0 && progressBefore.done >= progressBefore.total && !day.bonusClaimed;
  if (clearedNow) {
    day.bonusClaimed = true;
    state.freePoints = (state.freePoints || 0) + CLEAR_BONUS.freePoints;
    state.exp += CLEAR_BONUS.exp;
    state.totals.expEarned += CLEAR_BONUS.exp;
    state.totals.clears = (state.totals.clears || 0) + 1;
    clearBonus = { freePoints: CLEAR_BONUS.freePoints, exp: CLEAR_BONUS.exp };
    addLog(
      state,
      {
        kind: 'clear',
        text: '开启完美日宝箱：今日任务全部完成',
        detail: `自由属性点 +${CLEAR_BONUS.freePoints} · 经验 +${CLEAR_BONUS.exp}`,
      },
      nowIso,
    );
    pushAnnouncement(
      state,
      {
        kind: 'clear',
        title: '完美日宝箱已开启',
        text: `${fmtMD(dateStrValue)} 每日任务全部完成，自由属性点 +${CLEAR_BONUS.freePoints} · 经验 +${CLEAR_BONUS.exp}。`,
      },
      nowIso,
    );
  }

  // 连续契约：今日全清时推进进度（可能直接达成）
  let contractProgress = null;
  let contractReward = null;
  if (progressBefore.total > 0 && progressBefore.done >= progressBefore.total) {
    const cr = contractDayCleared(state, dateStrValue, nowIso);
    if (cr) {
      contractProgress = cr;
      if (cr.completed) contractReward = cr.completed;
    }
  }

  // 隐藏试炼任务完成
  let trialReward = null;
  if (task.trial) {
    const ev = state.dailyEvent;
    if (ev && ev.date === dateStrValue && ev.type === 'trial' && ev.status !== 'done') {
      ev.status = 'done';
      ev.doneAt = nowIso;
      state.totals.trials = (state.totals.trials || 0) + 1;
      const rw = ev.reward || { exp: 0, freePoints: 0 };
      if (rw.exp) {
        state.exp += rw.exp;
        state.totals.expEarned = (state.totals.expEarned || 0) + rw.exp;
      }
      if (rw.freePoints) state.freePoints = (state.freePoints || 0) + rw.freePoints;
      trialReward = { name: ev.exerciseName || task.name, exp: rw.exp || 0, freePoints: rw.freePoints || 0 };
      addLog(
        state,
        {
          kind: 'event',
          text: `完成隐藏试炼「${trialReward.name}」`,
          detail: `额外奖励：经验 +${trialReward.exp}${trialReward.freePoints ? ` · 自由属性点 +${trialReward.freePoints}` : ''}`,
        },
        nowIso,
      );
      pushAnnouncement(
        state,
        {
          kind: 'event',
          title: '隐藏试炼完成',
          text: `${voice(state, 'trialDone')} 额外奖励：经验 +${trialReward.exp}${trialReward.freePoints ? ` · 自由属性点 +${trialReward.freePoints}` : ''}。`,
        },
        nowIso,
      );
    }
  }

  // 补签训练任务完成：修复中断的契约
  let contractRepaired = false;
  if (task.makeup) {
    const c = state.contract;
    if (c && c.status === 'broken' && c.makeup && c.makeup.task && c.makeup.task.uid === task.uid) {
      const rep = repairContractMakeup(state, c, 'training', nowIso);
      if (rep) {
        contractRepaired = true;
        if (rep.completed) contractReward = rep.completed;
        contractProgress = { progress: c.done.length, days: c.days, completed: rep.completed || null };
      }
    }
  }

  // 结算升级
  const afterLevel = levelFromExp(state.exp).level;
  const levelUps = [];
  for (let lv = beforeLevel + 1; lv <= afterLevel; lv++) {
    levelUps.push({ level: lv, title: titleForLevel(lv) });
  }
  const levelFreePoints = levelUps.length * LEVEL_UP_FREE_POINTS;
  if (levelUps.length) {
    state.freePoints = (state.freePoints || 0) + levelFreePoints;
    const finalLv = levelUps[levelUps.length - 1];
    addLog(
      state,
      {
        kind: 'level',
        text: `宿主等级提升至 Lv.${finalLv.level} · ${finalLv.title}`,
        detail: `等级奖励：自由属性点 +${levelFreePoints}`,
      },
      nowIso,
    );
    pushAnnouncement(
      state,
      {
        kind: 'level',
        title: `宿主等级提升 Lv.${finalLv.level}`,
        text: `新称号「${finalLv.title}」，等级奖励：自由属性点 +${levelFreePoints}。`,
      },
      nowIso,
    );
  }

  const unlocked = applyAchievements(state, nowIso);
  unlocked.forEach((a) => {
    pushAnnouncement(state, { kind: 'achievement', title: `解锁成就「${a.name}」`, text: a.desc }, nowIso);
  });

  return {
    taskName: task.name,
    taskMode: task.mode,
    taskTarget: task.targetText,
    bonus: task.bonus,
    gains,
    exp: expGain,
    baseExp,
    doubleExp,
    eventBoost,
    clearBonus,
    streakBonus,
    levelBefore: beforeLevel,
    levelAfter: afterLevel,
    levelUps,
    levelFreePoints,
    unlocked,
    trialReward,
    contractProgress,
    contractReward,
    contractRepaired,
    today: dayProgress(day),
  };
}

export function allocatePoint(state, attrKey) {
  if (!ATTR_ORDER.includes(attrKey)) return null;
  if ((state.freePoints || 0) <= 0) return null;
  const before = state.attrs[attrKey] || 0;
  const beforeLv = attrLevel(before);
  state.attrs[attrKey] = before + 1;
  state.freePoints -= 1;
  const after = state.attrs[attrKey];
  const afterLv = attrLevel(after);
  const unlocked = applyAchievements(state, new Date().toISOString());
  return {
    attr: attrKey,
    name: ATTRS[attrKey].name,
    value: after,
    levelBefore: beforeLv,
    levelAfter: afterLv,
    leveledUp: afterLv > beforeLv,
    remaining: state.freePoints,
    unlocked,
  };
}

export function renameHost(state, name) {
  state.user.name = sanitizeName(name);
  return state.user.name;
}

export function dayNumber(state, dateStrValue) {
  const start = state.user?.joinedAt || dateStrValue;
  const diff = Math.round(
    (parseDateStr(dateStrValue).getTime() - parseDateStr(start).getTime()) / 86400000,
  );
  return Math.max(1, diff + 1);
}

/**
 * 修改计划：若今天还没有完成任何每日任务，则今日任务立即按新计划重新生成（保留加练任务）；
 * 否则今日保持原计划，新计划明日生效。
 */
export function changePlan(state, draft, today, customProjects = state.customProjects || []) {
  const schedule = [...new Set((draft.schedule || []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(
    (a, b) => a - b,
  );
  const nextUser = {
    ...state.user,
    goal: GOALS[draft.goal] ? draft.goal : state.user.goal,
    level: FITNESS_LEVELS[draft.level] ? draft.level : state.user.level,
    dailyMinutes: PLAN_TASK_COUNT[draft.dailyMinutes] ? Number(draft.dailyMinutes) : state.user.dailyMinutes,
    schedule,
  };

  const day = state.days[today] || ensureDay(state, today);
  const hasDailyDone = day.tasks.some((t) => !t.bonus && t.done);
  const nowIso = new Date().toISOString();

  if (!hasDailyDone) {
    const prevBonus = day.tasks.filter((t) => t.bonus);
    const gen = generateDayPlan(today, nextUser, customProjects);
    state.user = nextUser;
    state.days[today] = {
      date: today,
      type: gen.type,
      tasks: [...gen.tasks, ...prevBonus],
      bonusClaimed: false,
      createdAt: day.createdAt || nowIso,
      regeneratedAt: nowIso,
      signature: gen.signature,
      source: gen.source || 'auto',
      customProjectId: gen.customProjectId,
      customName: gen.customName,
      manual: false,
    };
    addLog(
      state,
      {
        kind: 'system',
        text: '计划已重新校准，今日任务已刷新',
        detail: `${GOALS[nextUser.goal].name} · ${FITNESS_LEVELS[nextUser.level].name} · 每周 ${schedule.length} 天 · 每次 ${nextUser.dailyMinutes} 分钟`,
      },
      nowIso,
    );
    return { appliedToday: true };
  }

  state.user = nextUser;
  addLog(
    state,
    {
      kind: 'system',
      text: '计划已重新校准，新计划将于明日生效',
      detail: `${GOALS[nextUser.goal].name} · ${FITNESS_LEVELS[nextUser.level].name} · 每周 ${schedule.length} 天 · 每次 ${nextUser.dailyMinutes} 分钟`,
    },
    nowIso,
  );
  return { appliedToday: false };
}

/* --------------------------------- 展示辅助 -------------------------------- */

export function categoryMeta(category) {
  return CATEGORIES[category] || CATEGORIES.strength;
}

export function rewardSummary(rewards) {
  return Object.entries(rewards || {})
    .map(([key, value]) => `${ATTRS[key]?.name || key} +${value}`)
    .join(' · ');
}

/* ========================================================================== */
/*              v1.2.0 · 系统人格 / 公告 / 契约 / 奇遇 / 商店 / 支线 / 面板       */
/* ========================================================================== */

/* ------------------------------- 系统公告终端 ------------------------------ */

export function announceCode(seq) {
  return `ANN-${String(seq || 0).padStart(4, '0')}`;
}

export function pushAnnouncement(state, entry, nowIso = new Date().toISOString()) {
  if (!Array.isArray(state.announcements)) state.announcements = [];
  state.announceSeq = Math.max(0, Number(state.announceSeq) || 0) + 1;
  const item = {
    seq: state.announceSeq,
    at: nowIso,
    kind: ['system', 'task', 'clear', 'level', 'achievement', 'streak', 'punish', 'contract', 'event', 'shop', 'quest', 'trial'].includes(entry.kind)
      ? entry.kind
      : 'system',
    title: cleanText(entry.title, 36) || '系统公告',
    text: cleanText(entry.text, 150),
  };
  state.announcements.unshift(item);
  if (state.announcements.length > 60) state.announcements.length = 60;
  return item;
}

export function unreadAnnouncements(state) {
  const read = Number(state.announceReadSeq) || 0;
  return (state.announcements || []).filter((a) => a.seq > read).length;
}

export function markAnnouncementsRead(state) {
  state.announceReadSeq = Number(state.announceSeq) || 0;
}

/** 系统人格语音：按当前人格返回对应文案，占位符用 vars 替换 */
export function voice(state, key, vars = {}) {
  const pid = PERSONAS[state?.settings?.persona] ? state.settings.persona : 'calm';
  const table = PERSONAS[pid].lines || PERSONAS.calm.lines;
  let text = table[key] ?? PERSONAS.calm.lines[key] ?? '';
  for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v ?? ''));
  return text;
}

/* ------------------------------- 连续契约 --------------------------------- */

const CONTRACT_TASK_EX = 'burpee';

function removeMakeupTaskFromDay(state, c) {
  const mk = c?.makeup;
  if (!mk || !mk.task) return;
  const day = state.days?.[mk.taskDate];
  if (!day) return;
  const task = day.tasks.find((t) => t.uid === mk.task.uid);
  if (task && !task.done) day.tasks = day.tasks.filter((t) => t !== task);
}

function completeContractIfDone(state, c, nowIso) {
  const def = CONTRACTS[c.days];
  if (!def || c.done.length < def.days) return null;
  if (c.status === 'done') return null;
  c.status = 'done';
  c.completedAt = nowIso;
  c.makeup = null;
  state.freePoints = (state.freePoints || 0) + def.freePoints;
  state.exp = (state.exp || 0) + def.exp;
  state.totals.expEarned = (state.totals.expEarned || 0) + def.exp;
  state.totals.contractsDone = (state.totals.contractsDone || 0) + 1;
  const title = TITLES_CATALOG.find((t) => t.id === def.titleId) || null;
  if (!Array.isArray(state.titles)) state.titles = [];
  if (title && !state.titles.includes(title.id)) state.titles.push(title.id);
  addLog(
    state,
    {
      kind: 'contract',
      text: `契约达成：${def.name}`,
      detail: `称号「${title?.name || '契约称号'}」· 自由属性点 +${def.freePoints} · 经验 +${def.exp}`,
    },
    nowIso,
  );
  pushAnnouncement(
    state,
    {
      kind: 'contract',
      title: `${def.name}达成`,
      text: `${voice(state, 'contractDone', { name: def.name })} 奖励：称号「${title?.name || '契约称号'}」、自由属性点 +${def.freePoints}、经验 +${def.exp}。`,
    },
    nowIso,
  );
  return {
    days: def.days,
    name: def.name,
    freePoints: def.freePoints,
    exp: def.exp,
    title: title ? { id: title.id, name: title.name, tone: title.tone } : null,
  };
}

/** 签订连续契约（7 天 / 30 天）；已有进行中或待补签的契约时不可重复签订 */
export function signContract(state, days, today, nowIso = new Date().toISOString()) {
  const active = activeContract(state);
  if (active) return { error: active.status === 'broken' ? 'broken' : 'active' };
  const def = CONTRACTS[Number(days)];
  if (!def) return { error: 'invalid' };
  const c = {
    id: makeId('ct'),
    days: def.days,
    name: def.name,
    startedAt: today,
    endsAt: addDays(today, def.days - 1),
    done: [],
    status: 'active',
    signedAt: nowIso,
    brokenAt: null,
    failedAt: null,
    completedAt: null,
    makeup: null,
  };
  state.contract = c;
  const day = state.days?.[today];
  if (day) {
    const p = dayProgress(day);
    if (p.total > 0 && p.done >= p.total) {
      c.done.push(today);
      completeContractIfDone(state, c, nowIso);
    }
  }
  addLog(
    state,
    {
      kind: 'contract',
      text: `签订契约：${def.name}`,
      detail: `连续 ${def.days} 天完成全部每日任务 · 奖励：自由属性点 +${def.freePoints} · 经验 +${def.exp}`,
    },
    nowIso,
  );
  pushAnnouncement(
    state,
    {
      kind: 'contract',
      title: `已签订${def.name}`,
      text: voice(state, 'contractStart', { name: def.name, days: def.days, refresh: `${String(REFRESH_HOUR).padStart(2, '0')}:00` }),
    },
    nowIso,
  );
  return { ok: true, contract: c };
}

/** 当前进行中 / 待补签的契约 */
export function activeContract(state) {
  const c = state.contract;
  if (!c) return null;
  return c.status === 'active' || c.status === 'broken' ? c : null;
}

/** 某天全清后推进契约（由 completeTask 调用） */
export function contractDayCleared(state, dateStrValue, nowIso = new Date().toISOString()) {
  const c = state.contract;
  if (!c || c.status !== 'active') return null;
  if (dateStrValue < c.startedAt || dateStrValue > c.endsAt) return null;
  if (c.done.includes(dateStrValue)) return null;
  c.done.push(dateStrValue);
  c.done.sort();
  const completed = completeContractIfDone(state, c, nowIso);
  return { progress: c.done.length, days: c.days, completed };
}

function offerContractMakeup(state, c, dateStrValue, today, nowIso) {
  const def = CONTRACTS[c.days];
  const refresh = `${String(REFRESH_HOUR).padStart(2, '0')}:00`;
  c.status = 'broken';
  c.brokenAt = dateStrValue;
  const taskDay = ensureDay(state, today);
  const uid = `makeup_${c.id}`;
  let task = taskDay.tasks.find((t) => t.uid === uid);
  if (!task) {
    const rng = mulberry32(hashStr(`${c.id}#${dateStrValue}#makeup`));
    task = buildTask(EX_BY_ID[CONTRACT_TASK_EX], state.user, rng, { bonus: true, expMul: 1, uid });
    task.makeup = true;
    task.name = '补签训练 · 波比跳';
    taskDay.tasks.push(task);
  }
  c.makeup = {
    date: dateStrValue,
    offeredAt: nowIso,
    mustResolveBy: addDays(today, 1),
    taskDate: today,
    pointsCost: MAKEUP_COST,
    taskUid: task.uid,
    taskName: task.name,
    task,
    resolved: false,
    resolvedBy: null,
  };
  addLog(
    state,
    {
      kind: 'contract',
      text: `契约中断：${fmtMD(dateStrValue)}未完成全部每日任务`,
      detail: `补签方式：消耗 ${MAKEUP_COST} 自由属性点，或在下一个 ${refresh} 前完成「${task.name}」`,
    },
    nowIso,
  );
  pushAnnouncement(
    state,
    {
      kind: 'contract',
      title: `${c.name}中断`,
      text: voice(state, 'contractBroken', { date: fmtMD(dateStrValue), refresh, name: c.name }),
    },
    nowIso,
  );
  return { type: 'broken', name: c.name, date: dateStrValue, deadline: c.makeup.mustResolveBy };
}

function repairContractMakeup(state, c, by, nowIso) {
  if (!c || c.status !== 'broken' || !c.makeup || c.makeup.resolved) return null;
  const mk = c.makeup;
  mk.resolved = true;
  mk.resolvedBy = by;
  mk.resolvedAt = nowIso;
  if (!c.done.includes(mk.date)) c.done.push(mk.date);
  c.done.sort();
  c.status = 'active';
  c.brokenAt = null;
  const completed = completeContractIfDone(state, c, nowIso);
  addLog(
    state,
    {
      kind: 'contract',
      text: `契约补签成功（${by === 'training' ? '完成补签训练' : `消耗 ${MAKEUP_COST} 自由属性点`}）`,
      detail: `${fmtMD(mk.date)} 已计入履约 · 进度 ${c.done.length}/${c.days}`,
    },
    nowIso,
  );
  pushAnnouncement(
    state,
    {
      kind: 'contract',
      title: '契约补签成功',
      text: `${voice(state, 'makeupDone')} 当前进度 ${c.done.length}/${c.days}。`,
    },
    nowIso,
  );
  return { completed, progress: c.done.length, days: c.days };
}

/** 消耗自由属性点补签 */
export function usePointsForMakeup(state, today, nowIso = new Date().toISOString()) {
  const c = state.contract;
  if (!c || c.status !== 'broken' || !c.makeup || c.makeup.resolved) return { error: 'none' };
  if ((state.freePoints || 0) < MAKEUP_COST) return { error: 'points' };
  state.freePoints -= MAKEUP_COST;
  removeMakeupTaskFromDay(state, c);
  const rep = repairContractMakeup(state, c, 'points', nowIso);
  return { ok: true, cost: MAKEUP_COST, completed: rep?.completed || null, progress: c.done.length, days: c.days };
}

/** 主动放弃当前契约 */
export function abandonContract(state, nowIso = new Date().toISOString()) {
  const c = activeContract(state);
  if (!c) return { error: 'none' };
  const def = CONTRACTS[c.days];
  removeMakeupTaskFromDay(state, c);
  c.status = 'failed';
  c.failedAt = nowIso;
  c.failedAtDate = 'abandoned';
  c.makeup = null;
  addLog(state, { kind: 'contract', text: `主动放弃契约：${c.name}`, detail: `已履约 ${c.done.length}/${c.days} 天` }, nowIso);
  pushAnnouncement(
    state,
    { kind: 'contract', title: `${c.name}已放弃`, text: voice(state, 'contractFail', { name: def?.name || c.name }) },
    nowIso,
  );
  return { ok: true, name: c.name };
}

/** 06:00 结算某个系统日时处理契约（由 settlePendingDays 调用） */
export function contractOnSettledDay(state, dateStrValue, allClear, today, nowIso = new Date().toISOString()) {
  const c = state.contract;
  if (!c) return null;
  const def = CONTRACTS[c.days];
  const refresh = `${String(REFRESH_HOUR).padStart(2, '0')}:00`;
  // 补签窗口已过期 → 契约失效
  if (c.status === 'broken' && c.makeup && !c.makeup.resolved && today >= c.makeup.mustResolveBy) {
    removeMakeupTaskFromDay(state, c);
    c.status = 'failed';
    c.failedAt = nowIso;
    c.failedAtDate = c.makeup.date;
    c.makeup = null;
    addLog(state, { kind: 'contract', text: `契约失效：${c.name}补签超时`, detail: `已履约 ${c.done.length}/${c.days} 天` }, nowIso);
    pushAnnouncement(
      state,
      { kind: 'contract', title: `${c.name}失效`, text: voice(state, 'contractFail', { name: c.name }) },
      nowIso,
    );
    return { type: 'failed', name: c.name, date: dateStrValue };
  }
  if (c.status !== 'active') return null;
  if (dateStrValue < c.startedAt || dateStrValue > c.endsAt) return null;
  if (allClear) {
    if (!c.done.includes(dateStrValue)) c.done.push(dateStrValue);
    c.done.sort();
    const completed = completeContractIfDone(state, c, nowIso);
    return completed ? { type: 'completed', ...completed } : null;
  }
  return offerContractMakeup(state, c, dateStrValue, today, nowIso);
}

/* ------------------------------- 每日奇遇 --------------------------------- */

const EVENT_TRIAL_POOL = ['burpee', 'mountain_climber', 'jump_rope', 'jumping_jack', 'wall_sit', 'plank'];
export const EVENT_BASE_CHANCE = 0.4;

function eventNoop() {
  return null;
}

/**
 * 生成当日奇遇（确定性：同一天、同一份档案结果固定）：
 * 约 40% 概率出现系统补给（15%）/ 隐藏试炼（15%）/ 状态增益（10%）。
 */
export function ensureDailyEvent(state, dateStrValue, now = new Date(), opts = {}) {
  if (state.lastEventDate === dateStrValue) {
    if (state.dailyEvent && state.dailyEvent.date === dateStrValue) return state.dailyEvent;
    if (state.dailyEvent === null) return null;
  }
  state.lastEventDate = dateStrValue;
  state.dailyEvent = null;
  if (opts.enabled === false) return null;
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowIso = nowDate.toISOString();
  let type = opts.forceType && ['supply', 'trial', 'buff'].includes(opts.forceType) ? opts.forceType : null;
  const rng = mulberry32(hashStr(`${dateStrValue}#event#${state.createdAt || state.user?.joinedAt || 'ranti'}`));
  if (!type) {
    const roll = rng();
    type = roll < 0.15 ? 'supply' : roll < 0.3 ? 'trial' : roll < EVENT_BASE_CHANCE ? 'buff' : null;
  }
  if (!type) return eventNoop();
  const rng2 = mulberry32(hashStr(`${dateStrValue}#${type}#detail`));
  const id = `ev_${type}_${dateStrValue}`;

  if (type === 'supply') {
    const exp = 20 + Math.floor(rng2() * 21);
    const points = rng2() < 0.35 ? 1 : 0;
    state.dailyEvent = {
      date: dateStrValue,
      id,
      type: 'supply',
      status: 'active',
      at: nowIso,
      title: '系统补给',
      desc: `今日补给已投递：经验 +${exp}${points ? ` · 自由属性点 +${points}` : ''}，点击领取后直接到账。`,
      reward: { exp, freePoints: points },
    };
    pushAnnouncement(
      state,
      {
        kind: 'event',
        title: '系统补给已送达',
        text: `${voice(state, 'eventSupply')} 补给内容：经验 +${exp}${points ? ` · 自由属性点 +${points}` : ''}。`,
      },
      nowIso,
    );
  } else if (type === 'trial') {
    const forceEx = opts.forceExercise && EX_BY_ID[opts.forceExercise] ? opts.forceExercise : null;
    const ex = EX_BY_ID[forceEx || EVENT_TRIAL_POOL[Math.floor(rng2() * EVENT_TRIAL_POOL.length)]];
    const task = buildTask(ex, state.user, rng2, { bonus: true, expMul: 1.15, uid: `trial_${dateStrValue}` });
    task.trial = true;
    task.bonus = true;
    state.dailyEvent = {
      date: dateStrValue,
      id,
      type: 'trial',
      status: 'active',
      at: nowIso,
      title: '隐藏试炼',
      desc: `试炼目标：${task.name} · ${task.targetText}（约 ${task.estMin} 分钟）。接受后会出现在今日加练中，完成可得额外奖励。`,
      taskUid: task.uid,
      task,
      exerciseId: ex.id,
      exerciseName: ex.name,
      reward: { exp: 30, freePoints: 1 },
    };
    pushAnnouncement(
      state,
      {
        kind: 'event',
        title: '隐藏试炼出现',
        text: `${voice(state, 'eventTrial')} 目标：${ex.name} · ${task.targetText}。`,
      },
      nowIso,
    );
  } else {
    const name = '肾上腺素';
    const mul = 1.2;
    state.dailyEvent = {
      date: dateStrValue,
      id,
      type: 'buff',
      status: 'active',
      at: nowIso,
      title: `状态增益 · ${name}`,
      desc: `今日完成任意任务获得的经验 ×${mul}（自动生效，${String(REFRESH_HOUR).padStart(2, '0')}:00 后消失）。`,
      mul,
      boostName: name,
      reward: null,
    };
    pushAnnouncement(
      state,
      {
        kind: 'event',
        title: '临时状态增益',
        text: `${voice(state, 'eventBuff', { name })} 今日任务经验 ×${mul}。`,
      },
      nowIso,
    );
  }
  return state.dailyEvent;
}

/** 领取「系统补给」 */
export function claimDailyEvent(state, today, nowIso = new Date().toISOString()) {
  const ev = state.dailyEvent;
  if (!ev || ev.date !== today) return { error: 'none' };
  if (ev.type !== 'supply') return { error: 'invalid' };
  if (ev.status !== 'active') return { error: 'done' };
  ev.status = 'claimed';
  ev.claimedAt = nowIso;
  const rw = ev.reward || { exp: 0, freePoints: 0 };
  if (rw.exp) {
    state.exp += rw.exp;
    state.totals.expEarned = (state.totals.expEarned || 0) + rw.exp;
  }
  if (rw.freePoints) state.freePoints = (state.freePoints || 0) + rw.freePoints;
  addLog(
    state,
    {
      kind: 'event',
      text: '领取系统补给',
      detail: `经验 +${rw.exp || 0}${rw.freePoints ? ` · 自由属性点 +${rw.freePoints}` : ''}`,
    },
    nowIso,
  );
  pushAnnouncement(
    state,
    {
      kind: 'event',
      title: '系统补给已领取',
      text: `补给到账：经验 +${rw.exp || 0}${rw.freePoints ? ` · 自由属性点 +${rw.freePoints}` : ''}。`,
    },
    nowIso,
  );
  return { ok: true, reward: rw };
}

/** 接受「隐藏试炼」：把试炼任务加入今日加练 */
export function acceptTrial(state, today, nowIso = new Date().toISOString()) {
  const ev = state.dailyEvent;
  if (!ev || ev.date !== today) return { error: 'none' };
  if (ev.type !== 'trial') return { error: 'invalid' };
  if (ev.status !== 'active') return { error: 'done' };
  const day = ensureDay(state, today);
  if (!day.tasks.some((t) => t.uid === ev.taskUid) && ev.task) {
    day.tasks.push({ ...ev.task, trial: true, bonus: true });
  }
  ev.status = 'accepted';
  ev.acceptedAt = nowIso;
  addLog(state, { kind: 'event', text: `接受隐藏试炼「${ev.exerciseName}」`, detail: `${ev.task.targetText} · 完成可得额外奖励` }, nowIso);
  return { ok: true, task: ev.task };
}

/* ------------------------------- 系统商店 --------------------------------- */

export function hasTitle(state, titleId) {
  return Array.isArray(state.titles) && state.titles.includes(titleId);
}

export function titleInfo(titleId) {
  return TITLES_CATALOG.find((t) => t.id === titleId) || null;
}

export function equippedTitleInfo(state) {
  return state.equippedTitle ? titleInfo(state.equippedTitle) : null;
}

export function titleRequirementMet(state, titleId) {
  const t = titleInfo(titleId);
  if (!t?.require) return true;
  if (t.require.type === 'streak') return (state.streak?.best || 0) >= t.require.value;
  if (t.require.type === 'level') return levelFromExp(state.exp || 0).level >= t.require.value;
  return true;
}

/** 在系统商店兑换称号或道具（消耗自由属性点） */
export function buyShopItem(state, itemId, nowIso = new Date().toISOString()) {
  const item = SHOP_BY_ID[itemId];
  if (!item) return { error: 'missing' };
  if (item.type === 'title') {
    if (hasTitle(state, item.titleId)) return { error: 'owned' };
    if (!titleRequirementMet(state, item.titleId)) return { error: 'locked' };
  }
  if ((state.freePoints || 0) < item.cost) return { error: 'points' };
  state.freePoints -= item.cost;
  if (item.type === 'title') {
    if (!Array.isArray(state.titles)) state.titles = [];
    state.titles.push(item.titleId);
  } else {
    if (!state.inventory) state.inventory = {};
    state.inventory[item.id] = (Number(state.inventory[item.id]) || 0) + 1;
  }
  state.totals.shopPurchases = (state.totals.shopPurchases || 0) + 1;
  addLog(state, { kind: 'shop', text: `系统商店兑换「${item.name}」`, detail: `自由属性点 -${item.cost} · 剩余 ${state.freePoints}` }, nowIso);
  pushAnnouncement(
    state,
    {
      kind: 'shop',
      title: '系统商店兑换成功',
      text: `${voice(state, 'shopBought', { name: item.name })} 消耗自由属性点 ${item.cost}，剩余 ${state.freePoints}。`,
    },
    nowIso,
  );
  return { ok: true, item, remaining: state.freePoints };
}

export function equipTitle(state, titleId) {
  if (titleId && !hasTitle(state, titleId)) return { error: 'missing' };
  state.equippedTitle = titleId || null;
  return { ok: true, title: titleId || null };
}

/* ------------------------------- 支线任务 --------------------------------- */

export function sideQuestStats(state) {
  let customTasks = 0;
  let cardioMinutes = 0;
  let flexTasks = 0;
  const doneEx = new Set();
  for (const day of Object.values(state.days || {})) {
    for (const t of day.tasks || []) {
      if (!t.done) continue;
      if (t.origin === 'custom') customTasks += 1;
      if (t.category === 'cardio' || t.kind === 'cardio') cardioMinutes += t.estMin || 0;
      if (t.category === 'flexibility' || t.category === 'recovery') flexTasks += 1;
      if (t.exerciseId && EX_BY_ID[t.exerciseId]) doneEx.add(t.exerciseId);
    }
  }
  return {
    customTasks,
    cardioMinutes,
    flexTasks,
    clears: state.totals?.clears || 0,
    minutes: state.totals?.workoutMinutes || 0,
    trials: state.totals?.trials || 0,
    codex: doneEx.size,
    purchases: state.totals?.shopPurchases || 0,
  };
}

export function questList(state) {
  const stats = sideQuestStats(state);
  return SIDE_QUESTS.map((q) => {
    const value = Math.min(q.target, stats[q.metric] || 0);
    return {
      ...q,
      value,
      done: value >= q.target,
      claimed: Boolean(state.quests?.claimed?.[q.id]),
      claimedAt: state.quests?.claimed?.[q.id] || null,
    };
  });
}

export function claimSideQuest(state, questId, nowIso = new Date().toISOString()) {
  const q = SIDE_QUESTS.find((x) => x.id === questId);
  if (!q) return { error: 'missing' };
  if (state.quests?.claimed?.[q.id]) return { error: 'claimed' };
  if ((sideQuestStats(state)[q.metric] || 0) < q.target) return { error: 'incomplete' };
  if (!state.quests) state.quests = { claimed: {} };
  if (!state.quests.claimed) state.quests.claimed = {};
  state.quests.claimed[q.id] = nowIso;
  const rw = q.reward || {};
  if (rw.exp) {
    state.exp += rw.exp;
    state.totals.expEarned = (state.totals.expEarned || 0) + rw.exp;
  }
  if (rw.freePoints) state.freePoints = (state.freePoints || 0) + rw.freePoints;
  const rewardText = [rw.exp ? `经验 +${rw.exp}` : '', rw.freePoints ? `自由属性点 +${rw.freePoints}` : ''].filter(Boolean).join(' · ');
  addLog(state, { kind: 'quest', text: `完成支线任务「${q.name}」`, detail: rewardText }, nowIso);
  pushAnnouncement(state, { kind: 'quest', title: `支线任务完成：${q.name}`, text: `${q.desc} · 奖励：${rewardText}。` }, nowIso);
  const unlocked = applyAchievements(state, nowIso);
  return { ok: true, quest: q, reward: rw, unlocked };
}

/* ------------------------------- 动作图鉴 --------------------------------- */

/** 动作图鉴：按是否完成过标注解锁状态与完成次数 */
export function codexList(state) {
  const count = {};
  const last = {};
  for (const day of Object.values(state.days || {})) {
    for (const t of day.tasks || []) {
      if (!t.done || !t.exerciseId || !EX_BY_ID[t.exerciseId]) continue;
      count[t.exerciseId] = (count[t.exerciseId] || 0) + 1;
      if (!last[t.exerciseId] || String(t.doneAt || '') > last[t.exerciseId]) last[t.exerciseId] = t.doneAt || '';
    }
  }
  return EXERCISES.map((ex) => ({
    id: ex.id,
    name: ex.name,
    category: ex.category,
    mode: ex.mode,
    target: ex.target,
    cues: ex.cues,
    doneCount: count[ex.id] || 0,
    unlocked: Boolean(count[ex.id]),
    lastDoneAt: last[ex.id] || null,
  }));
}

/* ------------------------------- 模板市场 --------------------------------- */

/** 从内置模板市场导入一个项目到项目库（生成新 id / 新排期起点），返回后可继续编辑 */
export function importTemplate(state, templateId, nowIso = new Date().toISOString()) {
  const tpl = TEMPLATE_BY_ID[templateId];
  if (!tpl) return { ok: false, error: 'missing', message: '模板不存在' };
  if (!Array.isArray(state.customProjects)) state.customProjects = [];
  if (state.customProjects.length >= CUSTOM_LIMITS.maxProjects) {
    return { ok: false, error: 'limit', message: `自定义项目最多保存 ${CUSTOM_LIMITS.maxProjects} 个，请先删除不用的项目` };
  }
  const project = sanitizeCustomProject(
    {
      ...tpl,
      id: undefined,
      cycle: tpl.cycle || { mode: 'every', weeks: 4, startDate: nowIso.slice(0, 10) },
      circuit: tpl.circuit || { enabled: false, rounds: 3, rest: 60 },
    },
    { freshIds: true, nowIso },
  );
  if (!project) return { ok: false, error: 'invalid', message: '模板内容无法识别' };
  project.cycle.startDate = nowIso.slice(0, 10);
  const baseName = project.name;
  const usedNames = new Set(state.customProjects.map((p) => p.name));
  if (usedNames.has(project.name)) {
    let i = 2;
    while (usedNames.has(`${Array.from(baseName).slice(0, 16).join('')}·${i}`)) i += 1;
    project.name = `${Array.from(baseName).slice(0, 16).join('')}·${i}`;
  }
  state.customProjects.push(project);
  addLog(
    state,
    {
      kind: 'system',
      text: `已从模板市场添加「${project.name}」`,
      detail: `${projectTotalTasks(project)} 个训练动作 · ${project.days.length ? `每周 ${project.days.length} 天` : '仅手动使用'}`,
    },
    nowIso,
  );
  pushAnnouncement(
    state,
    { kind: 'system', title: '模板已加入训练库', text: `「${project.name}」已加入自定义训练项目，可继续编辑或应用到今日课表。` },
    nowIso,
  );
  return { ok: true, project };
}

/* ------------------------------- 数据面板 --------------------------------- */

/** 数据面板：周/月训练量趋势、各属性成长曲线、自定义 vs 系统课表完成率对比 */
export function getAnalytics(state, today, period = 7) {
  const days = Number(period) === 30 ? 30 : 7;
  const dates = [];
  for (let i = days - 1; i >= 0; i--) dates.push(addDays(today, -i));

  const daily = dates.map((d) => {
    const rec = state.days?.[d];
    const prog = rec ? dayProgress(rec) : { done: 0, total: 0, ratio: 0 };
    let minutes = 0;
    let exp = 0;
    if (rec) {
      for (const t of rec.tasks || []) {
        if (!t.done) continue;
        minutes += t.estMin || 0;
        exp += t.exp || 0;
      }
    }
    return {
      date: d,
      weekday: weekdayOf(d),
      minutes,
      exp,
      completed: prog.done,
      total: prog.total,
      ratio: prog.ratio,
      source: rec?.source === 'custom' ? 'custom' : 'system',
      hasRecord: Boolean(rec),
    };
  });

  const summary = {
    minutes: daily.reduce((s, x) => s + x.minutes, 0),
    exp: daily.reduce((s, x) => s + x.exp, 0),
    tasks: daily.reduce((s, x) => s + x.completed, 0),
    activeDays: daily.filter((x) => x.minutes > 0).length,
    clearDays: daily.filter((x) => x.total > 0 && x.completed >= x.total).length,
    avgMinutes: Math.round(daily.reduce((s, x) => s + x.minutes, 0) / days),
  };

  const attrs = ATTR_ORDER.map((key) => {
    let run = 0;
    const series = [];
    for (const d of dates) {
      const rec = state.days?.[d];
      if (rec) {
        for (const t of rec.tasks || []) {
          if (t.done) run += t.rewards?.[key] || 0;
        }
      }
      series.push(run);
    }
    return { key, value: state.attrs?.[key] || 0, gained: run, series };
  });

  const compare = {
    custom: { days: 0, clears: 0, minutes: 0, ratioSum: 0, avgRatio: 0, clearRate: 0 },
    system: { days: 0, clears: 0, minutes: 0, ratioSum: 0, avgRatio: 0, clearRate: 0 },
  };
  for (const [d, rec] of Object.entries(state.days || {})) {
    if (d > today || !rec || !Array.isArray(rec.tasks) || !rec.tasks.length) continue;
    const p = dayProgress(rec);
    const bucket = compare[rec.source === 'custom' ? 'custom' : 'system'];
    bucket.days += 1;
    bucket.ratioSum += p.ratio;
    if (p.total > 0 && p.done >= p.total) bucket.clears += 1;
    for (const t of rec.tasks) if (t.done) bucket.minutes += t.estMin || 0;
  }
  for (const key of ['custom', 'system']) {
    const b = compare[key];
    b.avgRatio = b.days ? b.ratioSum / b.days : 0;
    b.clearRate = b.days ? b.clears / b.days : 0;
  }

  return { period: days, dates, daily, attrs, compare, summary };
}

/** 导出数据面板 CSV（含 BOM 便于 Excel 打开中文） */
export function analyticsCsv(state, today, period = 7) {
  const a = getAnalytics(state, today, period);
  const rows = [['日期', '星期', '课表来源', '已完成', '总任务', '完成率', '训练分钟', '训练经验', '违约扣点']];
  for (const d of a.daily) {
    const rec = state.days?.[d.date];
    rows.push([
      d.date,
      WEEK_LONG[d.weekday],
      d.source === 'custom' ? '自定义' : '系统',
      d.completed,
      d.total,
      `${Math.round(d.ratio * 100)}%`,
      d.minutes,
      d.exp,
      rec?.penalty ? `-${rec.penalty.points}` : '',
    ]);
  }
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
