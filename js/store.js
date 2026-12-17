/**
 * 燃体系统 · 本地存储与数据校验
 * 所有数据只保存在宿主本机浏览器 / App 本地存储，不会上传到任何服务器。
 */
import {
  ACHIEVEMENTS,
  ATTR_ORDER,
  CONTRACTS,
  CUSTOM_KINDS,
  CUSTOM_LIMITS,
  DURATION_OPTIONS,
  EX_BY_ID,
  FITNESS_LEVELS,
  GOALS,
  INVENTORY_IDS,
  PERSONAS,
  SIDE_QUESTS,
  STORAGE_KEY,
  TITLES_CATALOG,
} from './data.js';
import {
  autoSchedule,
  clamp,
  customTaskPreview,
  dateStr,
  sanitizeAttrs,
  sanitizeCustomProject,
  sanitizeCustomTask,
  sanitizeName,
} from './core.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const LOG_KINDS = new Set([
  'task',
  'clear',
  'level',
  'achievement',
  'streak',
  'system',
  'punish',
  'contract',
  'event',
  'shop',
  'quest',
  'trial',
]);
const ANNOUNCE_KINDS = new Set([
  'system',
  'task',
  'clear',
  'level',
  'achievement',
  'streak',
  'punish',
  'contract',
  'event',
  'shop',
  'quest',
  'trial',
]);
const ACH_IDS = new Set(ACHIEVEMENTS.map((a) => a.id));
const TITLE_IDS = new Set(TITLES_CATALOG.map((t) => t.id));
const QUEST_IDS = new Set(SIDE_QUESTS.map((q) => q.id));
const CONTRACT_STATUS = new Set(['active', 'broken', 'done', 'failed']);

function toInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return clamp(Math.round(n), min, max);
}

function asIso(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function cleanRewards(raw, fallback, max) {
  const rewards = {};
  if (raw && typeof raw === 'object') {
    for (const key of ATTR_ORDER) {
      const v = toInt(raw[key], 0, 0, max);
      if (v > 0) rewards[key] = v;
    }
  }
  if (!Object.keys(rewards).length && fallback) {
    for (const [key, value] of Object.entries(fallback)) {
      if (ATTR_ORDER.includes(key) && value > 0) rewards[key] = Math.min(max, value);
    }
  }
  return rewards;
}

/** 校验并重建自定义任务快照（不依赖动作库） */
function cleanCustomTask(raw, index, usedUids) {
  const def = sanitizeCustomTask(
    {
      name: raw.name,
      kind: raw.kind,
      mode: raw.mode,
      sets: raw.sets,
      reps: raw.reps,
      secs: raw.secs,
      minutes: raw.minutes,
      rest: raw.rest,
      perSide: raw.perSide,
      intensity: raw.intensity,
      focus: raw.focus,
      equipment: raw.equipment,
      load: raw.load,
      target: raw.target,
      cues: raw.cues,
      progression: raw.progression,
      superset: raw.superset,
    },
    { id: raw.exerciseId },
  );
  if (!def) return null;

  const preview = customTaskPreview(def, 'beginner');
  if (!preview) return null;
  const kind = CUSTOM_KINDS[def.kind];

  let uid = String(raw.uid || '');
  if (!UID_RE.test(uid) || usedUids.has(uid)) {
    uid = `imp_${def.id.slice(0, 24)}_${index}_${Math.floor(Math.random() * 1e6).toString(36)}`.slice(0, 64);
  }
  usedUids.add(uid);

  const mode = def.mode;
  const sets = mode === 'duration' ? null : def.sets;
  const done = Boolean(raw.done);
  const setsDone = mode === 'duration' ? 0 : clamp(toInt(raw.setsDone, done ? sets : 0, 0, sets), 0, sets);
  const totalMs = mode === 'duration' ? def.minutes * 60000 : 0;

  const task = {
    uid,
    origin: 'custom',
    exerciseId: def.id,
    name: def.name,
    category: kind.category,
    mode,
    sets,
    reps: mode === 'reps' ? def.reps : null,
    repsList: mode === 'reps' ? preview.repsList : null,
    progression: def.progression,
    secs: mode === 'hold' ? def.secs : null,
    minutes: mode === 'duration' ? def.minutes : null,
    perSide: mode === 'reps' ? def.perSide : false,
    rest: mode === 'duration' ? 30 : def.rest,
    targetText: preview.targetText,
    estMin: toInt(raw.estMin, preview.estMin, 1, 600),
    rewards: cleanRewards(raw.rewards, preview.rewards, 99),
    exp: toInt(raw.exp, preview.exp, 1, 500),
    bonus: Boolean(raw.bonus),
    done,
    doneAt: done ? asIso(raw.doneAt) : null,
    setsDone,
    elapsedMs: mode === 'duration' ? clamp(toInt(raw.elapsedMs, 0, 0, totalMs), 0, totalMs) : 0,
    kind: def.kind,
    equipment: def.equipment,
    load: def.load,
    intensity: def.intensity,
    focus: def.focus,
    target: preview.target,
    cues: preview.cues,
    superset: def.superset,
    projectId: String(raw.projectId || '').slice(0, 48),
    projectName: String(raw.projectName || '').slice(0, 40),
  };
  if (typeof raw.supersetId === 'string' && raw.supersetId) task.supersetId = raw.supersetId.slice(0, 80);
  if (typeof raw.supersetWith === 'string' && raw.supersetWith) task.supersetWith = raw.supersetWith.slice(0, 30);
  if (raw.supersetPos === 0 || raw.supersetPos === 1) task.supersetPos = raw.supersetPos;
  if (UID_RE.test(String(raw.supersetWithUid || ''))) task.supersetWithUid = String(raw.supersetWithUid);
  if (typeof raw.circuitId === 'string' && raw.circuitId) task.circuitId = raw.circuitId.slice(0, 48);
  if (Number(raw.circuitRounds) > 0) task.circuitRounds = toInt(raw.circuitRounds, 3, 2, 10);
  if (Number(raw.circuitRest) > 0) task.circuitRest = toInt(raw.circuitRest, 60, 5, 300);
  if (Number(raw.circuitStation) > 0) task.circuitStation = toInt(raw.circuitStation, 1, 1, 24);
  if (Number(raw.circuitSize) > 0) task.circuitSize = toInt(raw.circuitSize, 1, 1, 24);
  if (typeof raw.circuitNext === 'string' && raw.circuitNext) task.circuitNext = raw.circuitNext.slice(0, 30);
  if (UID_RE.test(String(raw.circuitNextUid || ''))) task.circuitNextUid = String(raw.circuitNextUid);
  return task;
}

function cleanTask(raw, index, usedUids) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.origin === 'custom') return cleanCustomTask(raw, index, usedUids);

  const ex = EX_BY_ID[raw.exerciseId];
  if (!ex) return null;

  let uid = String(raw.uid || '');
  if (!UID_RE.test(uid) || usedUids.has(uid)) uid = `imp_${ex.id}_${index}_${Math.floor(Math.random() * 1e6).toString(36)}`;
  usedUids.add(uid);

  const mode = ex.mode;
  let sets = null;
  let reps = null;
  let secs = null;
  let minutes = null;
  let targetText = '';
  let estMin = toInt(raw.estMin, 4, 1, 180);
  let rest = toInt(raw.rest, ex.rest || 30, 5, 300);

  if (mode === 'reps') {
    sets = toInt(raw.sets, ex.sets.beginner, 1, 12);
    reps = toInt(raw.reps, ex.reps.beginner, 1, 300);
    targetText = `${sets} 组 × ${reps} 次${ex.perSide ? '/侧' : ''}`;
  } else if (mode === 'hold') {
    sets = toInt(raw.sets, ex.sets.beginner, 1, 12);
    secs = toInt(raw.secs, ex.secs.beginner, 5, 900);
    targetText = `${sets} 组 × ${secs} 秒`;
  } else {
    minutes = toInt(raw.minutes, ex.mins.beginner, 1, 180);
    targetText = `${minutes} 分钟`;
    rest = 30;
    estMin = minutes;
  }

  const rewards = cleanRewards(raw.rewards, ex.rewardBase, 99);
  const done = Boolean(raw.done);
  const setsDone =
    mode === 'duration'
      ? 0
      : clamp(toInt(raw.setsDone, done ? sets : 0, 0, sets), 0, sets);
  const totalMs = mode === 'duration' ? minutes * 60000 : 0;

  const task = {
    uid,
    exerciseId: ex.id,
    name: ex.name,
    category: ex.category,
    mode,
    sets,
    reps,
    secs,
    minutes,
    perSide: Boolean(ex.perSide),
    rest,
    targetText,
    estMin,
    rewards,
    exp: toInt(raw.exp, ex.expBase, 1, 500),
    bonus: Boolean(raw.bonus),
    done,
    doneAt: done ? asIso(raw.doneAt) : null,
    setsDone,
    elapsedMs: mode === 'duration' ? clamp(toInt(raw.elapsedMs, 0, 0, totalMs), 0, totalMs) : 0,
  };
  // 奇遇试炼 / 契约补签任务：保留特殊标记与原始名称
  if (raw.trial) {
    task.trial = true;
    task.bonus = true;
    if (typeof raw.name === 'string' && raw.name.trim()) task.name = raw.name.trim().slice(0, 40);
  }
  if (raw.makeup) {
    task.makeup = true;
    task.bonus = true;
    if (typeof raw.name === 'string' && raw.name.trim()) task.name = raw.name.trim().slice(0, 40);
  }
  return task;
}

function cleanPenalty(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const detail = cleanRewards(raw.detail, null, 999);
  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks
        .slice(0, 24)
        .map((t) => ({ name: String(t?.name || '').slice(0, 30), points: toInt(t?.points, 0, 0, 999) }))
        .filter((t) => t.name)
    : [];
  const out = {
    at: asIso(raw.at) || new Date().toISOString(),
    planned: toInt(raw.planned, 0, 0, 9999),
    points: toInt(raw.points, 0, 0, 9999),
    detail,
    tasks,
  };
  if (raw.item === 'charm' || raw.item === 'potion') out.item = raw.item;
  return out;
}

function cleanDay(raw, dateKey) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) return null;
  const tasks = [];
  const usedUids = new Set();
  raw.tasks.forEach((t, i) => {
    const clean = cleanTask(t, i, usedUids);
    if (clean) tasks.push(clean);
  });
  if (!tasks.length) return null;
  const day = {
    date: dateKey,
    type: raw.type === 'recovery' ? 'recovery' : 'training',
    tasks,
    bonusClaimed: Boolean(raw.bonusClaimed),
    createdAt: asIso(raw.createdAt) || new Date().toISOString(),
    regeneratedAt: asIso(raw.regeneratedAt) || undefined,
    signature: typeof raw.signature === 'string' ? raw.signature.slice(0, 120) : undefined,
    settled: Boolean(raw.settled),
    settledAt: asIso(raw.settledAt) || undefined,
    penalty: cleanPenalty(raw.penalty),
  };
  if (raw.source === 'custom') {
    day.source = 'custom';
    day.customProjectId = String(raw.customProjectId || '').slice(0, 48) || undefined;
    day.customName = String(raw.customName || '').slice(0, 40) || undefined;
    day.manual = Boolean(raw.manual);
  }
  return day;
}

function cleanAnnouncements(raw) {
  if (!Array.isArray(raw)) return { list: [], maxSeq: 0 };
  const out = [];
  const usedSeq = new Set();
  for (const item of raw.slice(0, 60)) {
    if (!item || typeof item !== 'object') continue;
    let seq = toInt(item.seq, 0, 1, 999999);
    if (!seq || usedSeq.has(seq)) seq = 0;
    if (seq) usedSeq.add(seq);
    out.push({
      seq,
      at: asIso(item.at) || new Date().toISOString(),
      kind: ANNOUNCE_KINDS.has(item.kind) ? item.kind : 'system',
      title: String(item.title || '系统公告').slice(0, 36),
      text: String(item.text || '').slice(0, 150),
    });
  }
  // 补齐缺失 / 重复编号
  let maxSeq = 0;
  for (const a of out) if (a.seq > maxSeq) maxSeq = a.seq;
  out.forEach((a) => {
    if (!a.seq) {
      maxSeq += 1;
      a.seq = maxSeq;
    }
  });
  out.sort((a, b) => b.seq - a.seq);
  return { list: out, maxSeq };
}

function cleanContract(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const def = CONTRACTS[Number(raw.days)];
  if (!def) return null;
  if (!DATE_RE.test(String(raw.startedAt))) return null;
  const startedAt = String(raw.startedAt);
  const endsAt = DATE_RE.test(String(raw.endsAt)) ? String(raw.endsAt) : new Date(new Date(`${startedAt}T12:00:00`).getTime() + (def.days - 1) * 86400000).toISOString().slice(0, 10);
  const done = Array.isArray(raw.done)
    ? [...new Set(raw.done.filter((d) => DATE_RE.test(String(d)) && d >= startedAt && d <= endsAt))].sort()
    : [];
  const status = CONTRACT_STATUS.has(raw.status) ? raw.status : 'active';
  const out = {
    id: UID_RE.test(String(raw.id || '')) ? String(raw.id) : `ct_imp_${Math.floor(Math.random() * 1e9).toString(36)}`,
    days: def.days,
    name: def.name,
    startedAt,
    endsAt,
    done: done.slice(0, def.days),
    status,
    signedAt: asIso(raw.signedAt) || new Date().toISOString(),
    brokenAt: DATE_RE.test(String(raw.brokenAt || '')) ? raw.brokenAt : null,
    failedAt: asIso(raw.failedAt) || null,
    failedAtDate: DATE_RE.test(String(raw.failedAtDate || '')) ? raw.failedAtDate : raw.failedAtDate === 'abandoned' ? 'abandoned' : null,
    completedAt: asIso(raw.completedAt) || null,
    makeup: null,
  };
  if (raw.makeup && typeof raw.makeup === 'object') {
    const mk = raw.makeup;
    if (DATE_RE.test(String(mk.date || ''))) {
      const cleaned = {
        date: String(mk.date),
        offeredAt: asIso(mk.offeredAt) || new Date().toISOString(),
        mustResolveBy: DATE_RE.test(String(mk.mustResolveBy || '')) ? String(mk.mustResolveBy) : addDayStr(startedAt, def.days),
        taskDate: DATE_RE.test(String(mk.taskDate || '')) ? String(mk.taskDate) : null,
        pointsCost: toInt(mk.pointsCost, 3, 0, 99),
        taskUid: UID_RE.test(String(mk.taskUid || '')) ? String(mk.taskUid) : '',
        taskName: String(mk.taskName || '补签训练').slice(0, 40),
        resolved: Boolean(mk.resolved),
        resolvedBy: mk.resolvedBy === 'points' || mk.resolvedBy === 'training' ? mk.resolvedBy : null,
      };
      if (mk.task && typeof mk.task === 'object') {
        const task = cleanTask({ ...mk.task, bonus: true, makeup: true }, 0, new Set());
        if (task && cleaned.taskUid && task.uid !== cleaned.taskUid) cleaned.taskUid = task.uid;
        if (task) cleaned.task = task;
      }
      out.makeup = cleaned;
    }
  }
  return out;
}

function addDayStr(dateValue, n) {
  const d = new Date(`${dateValue}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function cleanDailyEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!DATE_RE.test(String(raw.date || ''))) return null;
  const type = ['supply', 'trial', 'buff'].includes(raw.type) ? raw.type : null;
  if (!type) return null;
  const status = ['active', 'claimed', 'accepted', 'done', 'expired'].includes(raw.status) ? raw.status : 'active';
  const out = {
    date: String(raw.date),
    id: String(raw.id || `ev_${type}_${raw.date}`).slice(0, 40),
    type,
    status,
    at: asIso(raw.at) || new Date().toISOString(),
    title: String(raw.title || '').slice(0, 30),
    desc: String(raw.desc || '').slice(0, 160),
  };
  if (type === 'supply') {
    out.reward = {
      exp: toInt(raw.reward?.exp, 20, 0, 999),
      freePoints: toInt(raw.reward?.freePoints, 0, 0, 99),
    };
    if (raw.claimedAt) out.claimedAt = asIso(raw.claimedAt) || undefined;
  } else if (type === 'trial') {
    if (raw.task && typeof raw.task === 'object') {
      const task = cleanTask({ ...raw.task, bonus: true, trial: true }, 0, new Set());
      if (task) {
        out.task = task;
        out.taskUid = task.uid;
        out.exerciseId = task.exerciseId;
        out.exerciseName = task.name;
      }
    }
    if (!out.task) return null;
    out.reward = {
      exp: toInt(raw.reward?.exp, 30, 0, 999),
      freePoints: toInt(raw.reward?.freePoints, 1, 0, 99),
    };
    if (raw.acceptedAt) out.acceptedAt = asIso(raw.acceptedAt) || undefined;
    if (raw.doneAt) out.doneAt = asIso(raw.doneAt) || undefined;
  } else {
    out.mul = clamp(Number(raw.mul) || 1.2, 1.05, 3);
    out.boostName = String(raw.boostName || '肾上腺素').slice(0, 20);
    out.reward = null;
  }
  return out;
}

/**
 * 把任意来源的数据整理为合法的 state；不合法时返回 null
 */
export function sanitizeState(raw) {
  if (!raw || typeof raw !== 'object' || raw.onboarded !== true) return null;
  if (!raw.user || typeof raw.user !== 'object') return null;
  if (!raw.attrs || typeof raw.attrs !== 'object') return null;
  if (!raw.days || typeof raw.days !== 'object' || Array.isArray(raw.days)) return null;
  if (!Number.isFinite(Number(raw.exp))) return null;

  const goal = GOALS[raw.user.goal] ? raw.user.goal : null;
  const level = FITNESS_LEVELS[raw.user.level] ? raw.user.level : 'beginner';
  if (!goal) return null;

  let schedule = Array.isArray(raw.user.schedule)
    ? [...new Set(raw.user.schedule.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    : [];
  if (schedule.length < 3 || schedule.length > 6) schedule = autoSchedule(4);
  schedule.sort((a, b) => a - b);

  const dailyMinutes = DURATION_OPTIONS.includes(Number(raw.user.dailyMinutes))
    ? Number(raw.user.dailyMinutes)
    : 25;

  const days = {};
  for (const [key, value] of Object.entries(raw.days)) {
    if (!DATE_RE.test(key)) continue;
    const day = cleanDay(value, key);
    if (day) days[key] = day;
  }

  const achievements = {};
  if (raw.achievements && typeof raw.achievements === 'object') {
    for (const [id, at] of Object.entries(raw.achievements)) {
      if (!ACH_IDS.has(id)) continue;
      achievements[id] = asIso(at) || new Date().toISOString();
    }
  }

  const customProjects = [];
  if (Array.isArray(raw.customProjects)) {
    const usedProjectIds = new Set();
    for (const item of raw.customProjects.slice(0, CUSTOM_LIMITS.maxProjects + 8)) {
      const project = sanitizeCustomProject(item);
      if (!project) continue;
      if (usedProjectIds.has(project.id)) {
        project.id = `cp_imp_${customProjects.length}_${Math.floor(Math.random() * 1e6).toString(36)}`;
      }
      usedProjectIds.add(project.id);
      customProjects.push(project);
      if (customProjects.length >= CUSTOM_LIMITS.maxProjects) break;
    }
  }

  const log = [];
  if (Array.isArray(raw.log)) {
    for (const item of raw.log.slice(0, 40)) {
      if (!item || typeof item !== 'object') continue;
      log.push({
        at: asIso(item.at) || new Date().toISOString(),
        kind: LOG_KINDS.has(item.kind) ? item.kind : 'system',
        text: String(item.text || '').slice(0, 120),
        detail: String(item.detail || '').slice(0, 160),
      });
    }
  }

  const totalsRaw = raw.totals && typeof raw.totals === 'object' ? raw.totals : {};
  const streakRaw = raw.streak && typeof raw.streak === 'object' ? raw.streak : {};
  const settingsRaw = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const persona = PERSONAS[settingsRaw.persona] ? settingsRaw.persona : 'calm';

  const notifySent = {};
  if (settingsRaw.notifySent && typeof settingsRaw.notifySent === 'object') {
    let n = 0;
    for (const [key, val] of Object.entries(settingsRaw.notifySent)) {
      if (n >= 40) break;
      if (/^\d{4}-\d{2}-\d{2}:(06|21)$/.test(key) && val) {
        notifySent[key] = true;
        n += 1;
      }
    }
  }

  const ann = cleanAnnouncements(raw.announcements);
  const announceSeq = Math.max(toInt(raw.announceSeq, 0, 0, 999999), ann.maxSeq);
  const announceReadSeq = clamp(toInt(raw.announceReadSeq, 0, 0, 999999), 0, announceSeq);

  const inventory = {};
  for (const id of INVENTORY_IDS) {
    inventory[id] = toInt(raw.inventory?.[id], 0, 0, 99);
  }

  const titles = [];
  if (Array.isArray(raw.titles)) {
    for (const id of raw.titles) {
      if (TITLE_IDS.has(id) && !titles.includes(id)) titles.push(id);
    }
  }
  const equippedTitle = TITLE_IDS.has(raw.equippedTitle) && titles.includes(raw.equippedTitle) ? raw.equippedTitle : null;

  const claimed = {};
  if (raw.quests?.claimed && typeof raw.quests.claimed === 'object') {
    for (const [id, at] of Object.entries(raw.quests.claimed)) {
      if (!QUEST_IDS.has(id)) continue;
      claimed[id] = asIso(at) || new Date().toISOString();
    }
  }

  return {
    version: 3,
    onboarded: true,
    user: {
      name: sanitizeName(raw.user.name),
      goal,
      level,
      schedule,
      dailyMinutes,
      joinedAt: DATE_RE.test(String(raw.user.joinedAt)) ? raw.user.joinedAt : dateStr(),
    },
    exp: toInt(raw.exp, 0, 0, 9999999),
    attrs: sanitizeAttrs(raw.attrs),
    freePoints: toInt(raw.freePoints, 0, 0, 9999),
    streak: {
      count: toInt(streakRaw.count, 0, 0, 99999),
      best: Math.max(
        toInt(streakRaw.best, 0, 0, 99999),
        toInt(streakRaw.count, 0, 0, 99999),
      ),
      lastDate: DATE_RE.test(String(streakRaw.lastDate)) ? streakRaw.lastDate : null,
    },
    totals: {
      completedTasks: toInt(totalsRaw.completedTasks, 0, 0, 999999),
      workoutMinutes: toInt(totalsRaw.workoutMinutes, 0, 0, 9999999),
      expEarned: toInt(totalsRaw.expEarned, 0, 0, 9999999),
      clears: toInt(totalsRaw.clears, 0, 0, 999999),
      penalties: toInt(totalsRaw.penalties, 0, 0, 999999),
      penaltyPoints: toInt(totalsRaw.penaltyPoints, 0, 0, 9999999),
      trials: toInt(totalsRaw.trials, 0, 0, 999999),
      shopPurchases: toInt(totalsRaw.shopPurchases, 0, 0, 999999),
      contractsDone: toInt(totalsRaw.contractsDone, 0, 0, 999999),
    },
    days,
    settledThrough: DATE_RE.test(String(raw.settledThrough)) ? raw.settledThrough : null,
    customProjects,
    achievements,
    log: log.length ? log : [{ at: new Date().toISOString(), kind: 'system', text: '系统数据已载入', detail: '' }],
    settings: {
      sound: settingsRaw.sound !== false,
      haptics: settingsRaw.haptics !== false,
      persona,
      notify: settingsRaw.notify === true,
      notifySent,
    },
    announcements: ann.list,
    announceSeq,
    announceReadSeq,
    contract: cleanContract(raw.contract),
    dailyEvent: cleanDailyEvent(raw.dailyEvent),
    lastEventDate: DATE_RE.test(String(raw.lastEventDate)) ? raw.lastEventDate : null,
    inventory,
    titles,
    equippedTitle,
    quests: { claimed },
    lastNoticeDate: DATE_RE.test(String(raw.lastNoticeDate)) ? raw.lastNoticeDate : null,
    createdAt: asIso(raw.createdAt) || new Date().toISOString(),
  };
}

/* ---------------------------------- 读写 ---------------------------------- */

export function loadState(storage) {
  const store = storage || globalThis.localStorage;
  if (!store) return null;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return null;
    return sanitizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveState(state, storage) {
  const store = storage || globalThis.localStorage;
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearState(storage) {
  const store = storage || globalThis.localStorage;
  if (!store) return;
  try {
    store.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function buildBackup(state) {
  return {
    app: 'ranti-system',
    version: 3,
    exportedAt: new Date().toISOString(),
    state,
  };
}

export function parseBackup(text) {
  try {
    const parsed = JSON.parse(text);
    const source = parsed && parsed.app === 'ranti-system' && parsed.state ? parsed.state : parsed;
    return sanitizeState(source);
  } catch {
    return null;
  }
}
