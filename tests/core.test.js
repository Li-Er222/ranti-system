/**
 * 燃体系统 · 核心逻辑单测（Node 直接运行，无第三方依赖）
 * 运行：npm test  或  node tests/core.test.js
 */
import assert from 'node:assert/strict';
import {
  ATTR_ORDER,
  ATTRS,
  ACHIEVEMENTS,
  BASE_ATTRS,
  BONUS_TASK_LIMIT,
  CLEAR_BONUS,
  CUSTOM_LIMITS,
  DAY_OPTIONS,
  DURATION_OPTIONS,
  EXERCISES,
  EX_BY_ID,
  FITNESS_ORDER,
  GOALS,
  GOAL_ORDER,
  LATE_PENALTY_RATE,
  LEVEL_UP_FREE_POINTS,
  PLAN_TASK_COUNT,
  RECOVERY_CALM,
  RECOVERY_MOBILITY,
  REFRESH_HOUR,
  STREAK_MILESTONE,
  STORAGE_KEY,
  cumulativeExp,
} from '../js/data.js';
import * as core from '../js/core.js';
import { deflateRaw, inflateRaw } from '../js/vendor/pako.js';
import {
  buildBackup,
  clearState,
  loadState,
  parseBackup,
  sanitizeState,
  saveState,
} from '../js/store.js';

/* --------------------------------- 迷你测试框架 -------------------------------- */
let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`  ✗ ${name}\n    ${String(err.message || err).split('\n').join('\n    ')}`);
  }
}
function group(title) {
  console.log(`\n${title}`);
}

function makeState(overrides = {}) {
  const s = core.createInitialState(
    { name: '测试者', goal: 'fat_loss', level: 'beginner', daysPerWeek: 4, dailyMinutes: 25, ...overrides },
    new Date(2026, 0, 5, 9, 0, 0),
  );
  return s;
}
/** 2026-01-05 是周一；周一/二/四/六为训练日 */
const MON = '2026-01-05';
const TUE = '2026-01-06';
const WED = '2026-01-07';
const THU = '2026-01-08';
const FRI = '2026-01-09';
const SAT = '2026-01-10';
const SUN = '2026-01-11';

/* --------------------------------- 1. 基础工具 -------------------------------- */
group('1. 日期与随机工具');

test('dateStr 使用本地日期并补零', () => {
  assert.equal(core.dateStr(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(core.dateStr(new Date(2026, 11, 31)), '2026-12-31');
});
test('addDays 跨月、跨年、闰年正确', () => {
  assert.equal(core.addDays('2026-01-31', 1), '2026-02-01');
  assert.equal(core.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(core.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(core.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(core.addDays('2026-01-05', -6), '2025-12-30');
});
test('weekdayOf 与 dateStr 对应', () => {
  assert.equal(core.weekdayOf(MON), 1);
  assert.equal(core.weekdayOf(SUN), 0);
  assert.equal(core.weekdayName(MON), '周一');
  assert.equal(core.weekdayName(SUN), '周日');
});
test('getWeekDates 以周一为一周开始，跨年也正确', () => {
  const week = core.getWeekDates('2026-01-08'); // 周四
  assert.deepEqual(week, [MON, TUE, WED, THU, FRI, SAT, SUN]);
  assert.deepEqual(core.getWeekDates(SUN), [MON, TUE, WED, THU, FRI, SAT, SUN]);
  assert.equal(core.getWeekDates('2025-12-31')[0], '2025-12-29');
});
test('getHeatmapDates 返回 28 天，最后一天为本周周日', () => {
  const hm = core.getHeatmapDates(THU);
  assert.equal(hm.length, 28);
  assert.equal(hm[27], SUN);
  assert.equal(hm[0], core.addDays(MON, -21));
  for (let i = 1; i < hm.length; i++) assert.equal(hm[i], core.addDays(hm[i - 1], 1));
});
test('倒计时与 mm:ss 格式化', () => {
  const now = new Date(2026, 0, 5, 23, 0, 0);
  assert.equal(core.msUntilMidnight(now), 3600 * 1000);
  assert.equal(core.fmtCountdown(3600 * 1000), '01:00:00');
  assert.equal(core.fmtCountdown(90061000), '25:01:01');
  assert.equal(core.fmtCountdown(-5), '00:00:00');
  assert.equal(core.mmss(60000), '01:00');
  assert.equal(core.mmss(59400), '01:00');
  assert.equal(core.mmss(59000), '00:59');
  assert.equal(core.mmss(0), '00:00');
});
test('relTime 输出今天/昨天/日期', () => {
  const now = new Date(2026, 0, 5, 10, 30, 0);
  assert.equal(core.relTime(new Date(2026, 0, 5, 8, 5).toISOString(), now), '今天 08:05');
  assert.equal(core.relTime(new Date(2026, 0, 4, 21, 0).toISOString(), now), '昨天 21:00');
  assert.equal(core.relTime(new Date(2025, 11, 30, 7, 9).toISOString(), now), '12月30日 07:09');
  assert.equal(core.relTime('not-a-date', now), '');
});
test('hashStr 稳定、mulberry32 可复现且落在 [0,1)', () => {
  assert.equal(core.hashStr('ranti'), core.hashStr('ranti'));
  assert.notEqual(core.hashStr('a'), core.hashStr('b'));
  const a = core.mulberry32(42);
  const b = core.mulberry32(42);
  const seqA = Array.from({ length: 20 }, () => a());
  const seqB = Array.from({ length: 20 }, () => b());
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  assert.ok(new Set(seqA).size > 15);
});
test('sanitizeName 去空白、截断 8 字符、空值回退宿主', () => {
  assert.equal(core.sanitizeName('  林  克  '), '林 克');
  assert.equal(core.sanitizeName('一二三四五六七八九十'), '一二三四五六七八');
  assert.equal(core.sanitizeName(''), '宿主');
  assert.equal(core.sanitizeName(null), '宿主');
});
test('pickQuote 同日稳定且为有效寄语', () => {
  assert.equal(core.pickQuote(MON), core.pickQuote(MON));
  assert.equal(typeof core.pickQuote(MON), 'string');
  assert.ok(core.pickQuote(MON).length > 0);
});

/* --------------------------------- 2. 等级与属性 -------------------------------- */
group('2. 等级、属性与初始状态');

test('经验曲线 10*(L-1)*(L+4)：1→0, 2→60, 3→140, 5→360', () => {
  assert.equal(cumulativeExp(1), 0);
  assert.equal(cumulativeExp(2), 60);
  assert.equal(cumulativeExp(3), 140);
  assert.equal(cumulativeExp(5), 360);
});
test('levelFromExp 边界值', () => {
  assert.deepEqual(
    [0, 59, 60, 139, 140, 359, 360].map((e) => core.levelFromExp(e).level),
    [1, 1, 2, 2, 3, 4, 5],
  );
  const lv = core.levelFromExp(100);
  assert.equal(lv.level, 2);
  assert.equal(lv.base, 60);
  assert.equal(lv.next, 140);
  assert.equal(lv.need, 80);
  assert.equal(lv.gained, 40);
  assert.equal(lv.progress, 0.5);
  assert.equal(lv.title, core.levelFromExp(100).title);
  assert.equal(core.levelFromExp(999999).progress <= 1, true);
});
test('属性等级每 10 点提升一级', () => {
  assert.equal(core.attrLevel(0), 1);
  assert.equal(core.attrLevel(9), 1);
  assert.equal(core.attrLevel(10), 2);
  assert.equal(core.attrLevel(45), 5);
  assert.equal(core.attrProgress(45), 0.5);
  assert.equal(core.attrRemaining(45), 5);
  assert.equal(core.attrRemaining(40), 10);
});
test('totalAttrs 汇总六维', () => {
  assert.equal(core.totalAttrs(BASE_ATTRS), 42 + 40 + 45 + 38 + 41 + 36);
  assert.equal(core.totalAttrs({}), 0);
});
test('createInitialState 应用目标加成、自动排期、写入日志', () => {
  const s = makeState({ goal: 'muscle', level: 'advanced', daysPerWeek: 5, dailyMinutes: 40 });
  assert.equal(s.onboarded, true);
  assert.equal(s.user.name, '测试者');
  assert.equal(s.user.goal, 'muscle');
  assert.equal(s.user.level, 'advanced');
  assert.equal(s.user.dailyMinutes, 40);
  assert.deepEqual(s.user.schedule, [1, 2, 3, 4, 5]);
  assert.equal(s.attrs.strength, BASE_ATTRS.strength + GOALS.muscle.attrBonus.strength);
  assert.equal(s.attrs.physique, BASE_ATTRS.physique + GOALS.muscle.attrBonus.physique);
  assert.equal(s.attrs.appearance, BASE_ATTRS.appearance);
  assert.equal(s.exp, 0);
  assert.equal(s.freePoints, 0);
  assert.equal(s.streak.count, 0);
  assert.equal(s.streak.lastDate, null);
  assert.equal(s.log.length, 1);
  assert.equal(s.log[0].kind, 'system');
  assert.equal(s.user.joinedAt, core.dateStr(new Date(2026, 0, 5, 9)));
  assert.equal(s.settings.sound, true);
  assert.equal(s.settings.haptics, true);
});
test('createInitialState 对非法输入回退默认值', () => {
  const s = makeState({ goal: 'nope', level: 'x', daysPerWeek: 99, dailyMinutes: 7, name: '   ' });
  assert.equal(s.user.goal, 'fat_loss');
  assert.equal(s.user.level, 'beginner');
  assert.equal(s.user.dailyMinutes, 25);
  assert.equal(s.user.schedule.length, 4);
  assert.equal(s.user.name, '宿主');
});
test('autoSchedule 覆盖 3–6 天且都在周一至周六', () => {
  for (const n of DAY_OPTIONS) {
    const sc = core.autoSchedule(n);
    assert.equal(sc.length, n);
    assert.ok(sc.every((d) => d >= 1 && d <= 6));
    assert.equal(new Set(sc).size, n);
  }
});

/* --------------------------------- 3. 计划生成 -------------------------------- */
group('3. 每日任务生成');

test('动作库数据完整：23 个动作、字段齐全、模式自洽', () => {
  assert.equal(EXERCISES.length, 23);
  assert.equal(new Set(EXERCISES.map((e) => e.id)).size, 23);
  const modes = new Set(['reps', 'hold', 'duration']);
  for (const ex of EXERCISES) {
    assert.ok(EX_BY_ID[ex.id], ex.id);
    assert.ok(modes.has(ex.mode), ex.id);
    assert.ok(['strength', 'cardio', 'core', 'flexibility', 'recovery'].includes(ex.category), ex.id);
    assert.ok(ex.rewardBase && Object.keys(ex.rewardBase).length > 0, ex.id);
    assert.ok(Object.keys(ex.rewardBase).every((k) => ATTR_ORDER.includes(k)), ex.id);
    assert.ok(ex.expBase > 0, ex.id);
    assert.ok(ex.cues.length >= 2, ex.id);
    for (const lv of FITNESS_ORDER) {
      if (ex.mode === 'reps') {
        assert.ok(ex.sets[lv] >= 1 && ex.reps[lv] >= 1, ex.id);
      } else if (ex.mode === 'hold') {
        assert.ok(ex.sets[lv] >= 1 && ex.secs[lv] >= 5, ex.id);
      } else {
        assert.ok(ex.mins[lv] >= 1, ex.id);
      }
    }
  }
});
test('同一日期 + 同一计划：任务确定性完全一致', () => {
  const s = makeState();
  const a = core.generateDayPlan(MON, s.user);
  const b = core.generateDayPlan(MON, { ...s.user });
  assert.deepEqual(
    a.tasks.map((t) => [t.exerciseId, t.uid, t.exp, t.targetText, t.rewards]),
    b.tasks.map((t) => [t.exerciseId, t.uid, t.exp, t.targetText, t.rewards]),
  );
});
test('不同日期生成不同课表（不会每天一模一样）', () => {
  const s = makeState();
  const sigs = new Set();
  for (let i = 0; i < 28; i++) {
    const d = core.addDays(MON, i);
    const plan = core.generateDayPlan(d, s.user);
    sigs.add(plan.tasks.map((t) => t.exerciseId).join(','));
  }
  assert.ok(sigs.size >= 12, `28 天只生成了 ${sigs.size} 种课表`);
});
test('训练日：任务数量随时长变化，最后一项为收尾拉伸/瑜伽', () => {
  for (const goal of GOAL_ORDER) {
    for (const level of FITNESS_ORDER) {
      for (const dailyMinutes of DURATION_OPTIONS) {
        const s = makeState({ goal, level, dailyMinutes, daysPerWeek: 4 });
        // 周一必为训练日
        const plan = core.generateDayPlan(MON, s.user);
        assert.equal(plan.type, 'training', `${goal}/${level}/${dailyMinutes}`);
        assert.equal(plan.tasks.length, PLAN_TASK_COUNT[dailyMinutes], `${goal}/${level}/${dailyMinutes}`);
        const last = plan.tasks[plan.tasks.length - 1];
        assert.ok(['full_stretch', 'yoga_flow'].includes(last.exerciseId), `${goal}/${level}/${dailyMinutes} → ${last.exerciseId}`);
        for (const t of plan.tasks) {
          assert.equal(t.bonus, false);
          assert.equal(t.done, false);
          assert.ok(t.exp > 0);
          assert.ok(Object.keys(t.rewards).length > 0);
          assert.ok(Object.values(t.rewards).every((v) => Number.isInteger(v) && v > 0));
          assert.ok(t.targetText.length > 0);
          if (t.mode === 'reps') assert.match(t.targetText, /^\d+ 组 × \d+ 次(\/侧)?$/);
          if (t.mode === 'hold') assert.match(t.targetText, /^\d+ 组 × \d+ 秒$/);
          if (t.mode === 'duration') assert.match(t.targetText, /^\d+ 分钟$/);
        }
        const ids = plan.tasks.map((t) => t.exerciseId);
        assert.equal(new Set(ids).size, ids.length, '同一天不应出现重复动作');
      }
    }
  }
});
test('恢复日：不排力量/有氧主项，只包含恢复与拉伸动作', () => {
  const s = makeState({ dailyMinutes: 25 });
  const plan = core.generateDayPlan(WED, s.user); // 周三为恢复日
  assert.equal(plan.type, 'recovery');
  assert.equal(plan.tasks.length, 3);
  assert.ok(RECOVERY_MOBILITY.includes(plan.tasks[0].exerciseId));
  assert.ok(plan.tasks.slice(1).every((t) => RECOVERY_CALM.includes(t.exerciseId)));
  const short = core.generateDayPlan(WED, { ...s.user, dailyMinutes: 15 });
  assert.equal(short.tasks.length, 2);
  assert.equal(short.type, 'recovery');
});
test('入门等级不会抽到仅限进阶/硬核的动作', () => {
  const s = makeState({ level: 'beginner', goal: 'muscle', daysPerWeek: 6, dailyMinutes: 40 });
  for (let i = 0; i < 60; i++) {
    const d = core.addDays(MON, i);
    if (!s.user.schedule.includes(core.weekdayOf(d))) continue;
    const plan = core.generateDayPlan(d, s.user);
    for (const t of plan.tasks) {
      const ex = EX_BY_ID[t.exerciseId];
      if (ex.levels) assert.ok(ex.levels.includes('beginner'), `${d} 抽到 ${ex.id}`);
    }
  }
});
test('训练日主力动作遵循目标权重（增肌目标少见纯有氧，减脂目标常见有氧）', () => {
  const count = (goal) => {
    const s = makeState({ goal, level: 'intermediate', daysPerWeek: 6, dailyMinutes: 40 });
    let cardio = 0;
    let total = 0;
    for (let i = 0; i < 120; i++) {
      const d = core.addDays(MON, i);
      if (!s.user.schedule.includes(core.weekdayOf(d))) continue;
      const plan = core.generateDayPlan(d, s.user);
      for (const t of plan.tasks) {
        if (EX_BY_ID[t.exerciseId].cooldown) continue;
        total += 1;
        if (t.category === 'cardio') cardio += 1;
      }
    }
    return cardio / total;
  };
  const fat = count('fat_loss');
  const muscle = count('muscle');
  assert.ok(fat > muscle, `减脂有氧占比 ${fat.toFixed(2)} 应高于增肌 ${muscle.toFixed(2)}`);
});
test('体能等级影响任务量与奖励倍率', () => {
  const b = core.generateDayPlan(MON, makeState({ level: 'beginner' }).user);
  const a = core.generateDayPlan(MON, makeState({ level: 'advanced' }).user);
  assert.ok(a.tasks.length === b.tasks.length);
  // 硬核等级不会抽到仅限新手的动作
  for (const t of a.tasks) {
    const ex = EX_BY_ID[t.exerciseId];
    if (ex.levels) assert.ok(ex.levels.includes('advanced'), ex.id);
  }
  // 奖励倍率：1.5 倍于基础值时四舍五入
  const advState = makeState({ level: 'advanced' });
  const task = core.generateDayPlan(MON, advState.user).tasks.find((t) => t.exerciseId === 'jumping_jack');
  if (task) {
    const base = EX_BY_ID.jumping_jack.rewardBase;
    for (const [k, v] of Object.entries(task.rewards)) assert.equal(v, Math.max(1, Math.round(base[k] * 1.5)));
    assert.equal(task.exp, Math.max(8, Math.round(EX_BY_ID.jumping_jack.expBase * 1.5)));
  }
});
test('ensureDay 幂等：同一天重复调用返回同一对象', () => {
  const s = makeState();
  const d1 = core.ensureDay(s, MON);
  const count = d1.tasks.length;
  d1.tasks[0].done = true;
  const d2 = core.ensureDay(s, MON);
  assert.equal(d2, d1);
  assert.equal(d2.tasks.length, count);
  assert.equal(d2.tasks[0].done, true);
});
test('所有目标/等级/时长/排期在 35 天内均能生成合法计划', () => {
  for (const goal of GOAL_ORDER) {
    for (const level of FITNESS_ORDER) {
      for (const dailyMinutes of DURATION_OPTIONS) {
        const s = makeState({ goal, level, dailyMinutes, daysPerWeek: 6 });
        for (let i = 0; i < 35; i++) {
          const d = core.addDays(MON, i);
          const plan = core.generateDayPlan(d, s.user);
          assert.ok(plan.tasks.length >= 2);
          assert.ok(core.dayEstimate({ tasks: plan.tasks }) >= 5, `${goal}/${level}/${dailyMinutes} ${d}`);
        }
      }
    }
  }
});

/* --------------------------------- 4. 加练 -------------------------------- */
group('4. 加练任务');

test('getBonusOptions 返回 4 个不重复候选，且不与今日已加练重复', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const opts = core.getBonusOptions(s, MON);
  assert.equal(opts.length, 4);
  assert.equal(new Set(opts.map((o) => o.exercise.id)).size, 4);
  for (const o of opts) {
    assert.equal(o.preview.bonus, true);
    assert.equal(o.preview.exerciseId, o.exercise.id);
    assert.equal(o.preview.done, false);
  }
  const added = core.addBonusTask(s, MON, opts[0].exercise.id);
  assert.ok(added.task);
  assert.equal(day.tasks.filter((t) => t.bonus).length, 1);
  const opts2 = core.getBonusOptions(s, MON);
  assert.ok(!opts2.some((o) => o.exercise.id === opts[0].exercise.id));
});
test('加练经验打 8 折、每天最多 2 项、不可重复、不可用未开放动作', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const baseCount = day.tasks.length;
  const first = core.addBonusTask(s, MON, 'jumping_jack');
  assert.ok(first.task);
  const ex = EX_BY_ID.jumping_jack;
  assert.equal(first.task.bonus, true);
  assert.equal(first.task.exp, Math.max(8, Math.round(ex.expBase * 1 * 0.8)));
  assert.equal(core.addBonusTask(s, MON, 'jumping_jack').error, 'exists');
  assert.equal(core.addBonusTask(s, MON, 'burpee').error, 'unavailable'); // 新手未开放
  assert.equal(core.addBonusTask(s, MON, 'not_exist').error, 'unavailable');
  const second = core.addBonusTask(s, MON, 'squat');
  assert.ok(second.task);
  assert.equal(core.addBonusTask(s, MON, 'plank').error, 'limit');
  assert.equal(day.tasks.length, baseCount + BONUS_TASK_LIMIT);
  assert.equal(core.bonusTasks(day).length, 2);
  assert.equal(core.dailyTasks(day).length, baseCount);
  // 加练不影响每日进度分母
  assert.equal(core.dayProgress(day).total, baseCount);
});
test('加练可计入连续打卡，但不会触发完美日宝箱', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const add = core.addBonusTask(s, MON, 'jumping_jack');
  const r = core.completeTask(s, MON, add.task.uid, new Date(2026, 0, 5, 20, 0));
  assert.equal(r.bonus, true);
  assert.equal(r.clearBonus, null);
  assert.equal(day.bonusClaimed, false);
  assert.equal(s.streak.count, 1);
  assert.equal(s.streak.lastDate, MON);
  // 每日任务一个没做，进度仍为 0
  assert.equal(core.dayProgress(day).done, 0);
});

/* --------------------------------- 5. 完成任务与奖励 -------------------------------- */
group('5. 完成任务、连续打卡、宝箱、升级、成就');

test('完成单个任务：属性、经验、统计、日志、连续打卡', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const task = core.dailyTasks(day)[0];
  const expBefore = s.exp;
  const attrBefore = { ...s.attrs };
  const r = core.completeTask(s, MON, task.uid, new Date(2026, 0, 5, 10, 0));
  assert.ok(r);
  assert.equal(task.done, true);
  assert.ok(task.doneAt);
  assert.equal(r.taskName, task.name);
  assert.deepEqual(r.gains, task.rewards);
  for (const [k, v] of Object.entries(task.rewards)) assert.equal(s.attrs[k], attrBefore[k] + v);
  assert.equal(s.exp, expBefore + task.exp);
  assert.equal(s.totals.completedTasks, 1);
  assert.equal(s.totals.workoutMinutes, task.estMin);
  assert.equal(s.totals.expEarned, task.exp);
  assert.equal(s.streak.count, 1);
  assert.equal(s.streak.lastDate, MON);
  assert.equal(r.today.done, 1);
  assert.equal(r.today.total, day.tasks.length);
  assert.ok(s.log.some((l) => l.kind === 'task'));
  assert.ok(r.unlocked.some((a) => a.id === 'first_task'));
  assert.equal(typeof s.achievements.first_task, 'string');
  // 重复完成无效
  assert.equal(core.completeTask(s, MON, task.uid, new Date(2026, 0, 5, 11, 0)), null);
  assert.equal(core.completeTask(s, MON, 'no-such-uid'), null);
});
test('reps/hold 任务在完成时补满组数，duration 补满时长', () => {
  const s = makeState({ goal: 'muscle', dailyMinutes: 40 });
  const day = core.ensureDay(s, MON);
  let sawReps = false;
  let sawDuration = false;
  day.tasks.forEach((t, i) => {
    core.completeTask(s, MON, t.uid, new Date(2026, 0, 5, 10, i));
    if (t.mode === 'reps' || t.mode === 'hold') {
      sawReps = true;
      assert.equal(t.setsDone, t.sets);
    } else if (t.mode === 'duration') {
      sawDuration = true;
      assert.equal(t.elapsedMs, t.minutes * 60000);
      assert.equal(t.setsDone, 0);
    }
  });
  assert.ok(sawReps && sawDuration);
});
test('清空每日任务触发完美日宝箱（仅一次），加练不触发', () => {
  const s = makeState();
  // 先把经验调到 0 附近，避免升级干扰：清理已有成就
  const day = core.ensureDay(s, MON);
  const daily = core.dailyTasks(day);
  let chest = null;
  let chestCount = 0;
  daily.forEach((t, i) => {
    const r = core.completeTask(s, MON, t.uid, new Date(2026, 0, 5, 10, i));
    if (r.clearBonus) {
      chest = r.clearBonus;
      chestCount += 1;
      assert.equal(r.clearBonus.freePoints, CLEAR_BONUS.freePoints);
      assert.equal(r.clearBonus.exp, CLEAR_BONUS.exp);
      assert.equal(i, daily.length - 1, '宝箱应在最后一个每日任务完成时发放');
    }
  });
  assert.ok(chest);
  assert.equal(chestCount, 1);
  assert.equal(day.bonusClaimed, true);
  assert.equal(s.totals.clears, 1);
  assert.ok(s.log.some((l) => l.kind === 'clear'));
  // 之后再完成加练也不会重复发宝箱
  const add = core.addBonusTask(s, MON, 'jumping_jack');
  const r2 = core.completeTask(s, MON, add.task.uid, new Date(2026, 0, 5, 21, 0));
  assert.equal(r2.clearBonus, null);
  assert.equal(s.totals.clears, 1);
});
test('只完成加练再完成每日任务仍只发一次宝箱', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const add = core.addBonusTask(s, MON, 'jumping_jack');
  core.completeTask(s, MON, add.task.uid, new Date(2026, 0, 5, 9, 0));
  const daily = core.dailyTasks(day);
  const results = daily.map((t, i) => core.completeTask(s, MON, t.uid, new Date(2026, 0, 5, 10, i)));
  assert.equal(results.filter((r) => r.clearBonus).length, 1);
  assert.equal(results[results.length - 1].clearBonus !== null, true);
  assert.equal(s.totals.clears, 1);
});
test('连续打卡：隔天 +1，断签重置为 1，最佳记录保留', () => {
  const s = makeState();
  const completeFirst = (d, hour = 10) => {
    const day = core.ensureDay(s, d);
    const t = core.dailyTasks(day)[0];
    return core.completeTask(s, d, t.uid, new Date(`${d}T${String(hour).padStart(2, '0')}:00:00`));
  };
  completeFirst(MON);
  completeFirst(TUE);
  assert.equal(s.streak.count, 2);
  assert.equal(s.streak.best, 2);
  // 中断一天
  completeFirst(THU);
  assert.equal(s.streak.count, 1);
  assert.equal(s.streak.best, 2);
  assert.equal(s.streak.lastDate, THU);
  // 同一天完成第二个任务不重复累加
  const day = core.ensureDay(s, THU);
  const second = core.dailyTasks(day)[1];
  core.completeTask(s, THU, second.uid, new Date(2026, 0, 8, 12, 0));
  assert.equal(s.streak.count, 1);
});
test('连续 7 天里程碑：第 7 天发自由点 +2 与经验 +50，并解锁成就', () => {
  const s = makeState();
  assert.equal(STREAK_MILESTONE.every, 7);
  for (let i = 0; i < 7; i++) {
    const d = core.addDays(MON, i);
    const day = core.ensureDay(s, d);
    const t = core.dailyTasks(day)[0];
    const beforeExp = s.exp;
    const beforeFree = s.freePoints;
    const r = core.completeTask(s, d, t.uid, new Date(`${d}T10:00:00`));
    if (i < 6) {
      assert.equal(r.streakBonus, null, `第 ${i + 1} 天不应触发里程碑`);
    } else {
      assert.ok(r.streakBonus, '第 7 天应触发里程碑');
      assert.equal(r.streakBonus.days, 7);
      assert.equal(r.streakBonus.exp, STREAK_MILESTONE.exp);
      assert.equal(r.streakBonus.freePoints, STREAK_MILESTONE.freePoints);
      // 经验 = 任务经验 + 里程碑 50 + 宝箱 20（如果当日全清则不会在这里，因为只做 1 个）+ 升级无关
      assert.equal(s.exp - beforeExp, t.exp + STREAK_MILESTONE.exp + (r.clearBonus ? r.clearBonus.exp : 0));
      // 自由点 = 宝箱/升级/里程碑之和
      const expectFree =
        (r.clearBonus ? r.clearBonus.freePoints : 0) + r.levelFreePoints + STREAK_MILESTONE.freePoints;
      assert.equal(s.freePoints - beforeFree, expectFree);
    }
  }
  assert.equal(s.streak.count, 7);
  assert.equal(s.streak.best, 7);
  assert.ok(s.achievements.streak_3);
  assert.ok(s.achievements.streak_7);
});
test('getDisplayStreak：今天/昨天有记录才显示连续，否则归零', () => {
  const s = makeState();
  s.streak = { count: 4, best: 6, lastDate: MON };
  assert.equal(core.getDisplayStreak(s, MON), 4);
  assert.equal(core.getDisplayStreak(s, TUE), 4);
  assert.equal(core.getDisplayStreak(s, WED), 0);
  s.streak = { count: 0, best: 0, lastDate: null };
  assert.equal(core.getDisplayStreak(s, MON), 0);
});
test('升级：跨级时补发自由点、记录升级日志、解锁等级成就', () => {
  const s = makeState();
  s.exp = cumulativeExp(2) - 1; // 差 1 点升到 Lv.2
  s.totals.completedTasks = 0;
  const day = core.ensureDay(s, MON);
  const t = core.dailyTasks(day)[0];
  const r = core.completeTask(s, MON, t.uid, new Date(2026, 0, 5, 10, 0));
  assert.equal(r.levelBefore, 1);
  assert.ok(r.levelAfter >= 2);
  assert.equal(r.levelUps.length, r.levelAfter - 1);
  assert.equal(r.levelUps[0].level, 2);
  assert.equal(r.levelFreePoints, (r.levelAfter - 1) * LEVEL_UP_FREE_POINTS);
  assert.ok(s.log.some((l) => l.kind === 'level'));
});
test('一次完成跨越多级：Lv.1 → Lv.5 一次补 4 点并解锁「淬炼者」', () => {
  const s = makeState();
  s.exp = 55; // Lv.1，差 5 点升级
  const day = core.ensureDay(s, MON);
  const t = core.dailyTasks(day)[0];
  t.exp = 400; // 模拟一次性获得大量经验
  const r = core.completeTask(s, MON, t.uid, new Date(2026, 0, 5, 10, 0));
  assert.equal(r.levelBefore, 1);
  assert.equal(r.levelAfter, 5);
  assert.equal(r.levelUps.length, 4);
  assert.deepEqual(r.levelUps.map((l) => l.level), [2, 3, 4, 5]);
  assert.equal(r.levelFreePoints, 4 * LEVEL_UP_FREE_POINTS);
  assert.ok(r.unlocked.some((a) => a.id === 'level_5'));
});
test('成就：累计 20 个任务解锁「自律初成」，等级 5 以上不重复解锁', () => {
  const s = makeState();
  s.totals.completedTasks = 19;
  const day = core.ensureDay(s, MON);
  const t = core.dailyTasks(day)[0];
  const r = core.completeTask(s, MON, t.uid, new Date(2026, 0, 5, 10, 0));
  assert.ok(r.unlocked.some((a) => a.id === 'tasks_20'));
  const r2 = core.completeTask(s, MON, core.dailyTasks(day)[1].uid, new Date(2026, 0, 5, 10, 5));
  assert.ok(!r2.unlocked.some((a) => a.id === 'tasks_20'));
  // 成就表共 11 项（v1.2.0 新增动作图鉴与契约成就）
  assert.equal(ACHIEVEMENTS.length, 11);
});
test('日志最多保留 40 条，最新在前', () => {
  const s = makeState();
  for (let i = 0; i < 60; i++) core.addLog(s, { kind: 'system', text: `log ${i}`, detail: '' }, new Date().toISOString());
  assert.equal(s.log.length, 40);
  assert.equal(s.log[0].text, 'log 59');
  assert.equal(s.log[39].text, 'log 20');
});

/* --------------------------------- 6. 加点 -------------------------------- */
group('6. 自由加点');

test('没有自由点时无法加点', () => {
  const s = makeState();
  assert.equal(core.allocatePoint(s, 'strength'), null);
  assert.equal(s.attrs.strength, BASE_ATTRS.strength);
});
test('加点消耗 1 自由点、属性 +1、每 10 点升小级并返回变化', () => {
  const s = makeState({ goal: 'muscle' });
  s.freePoints = 3;
  s.attrs.strength = 49; // 再 +1 正好跨过 50
  const r1 = core.allocatePoint(s, 'strength');
  assert.equal(r1.attr, 'strength');
  assert.equal(r1.name, ATTRS.strength.name);
  assert.equal(r1.value, 50);
  assert.equal(r1.levelBefore, 5);
  assert.equal(r1.levelAfter, 6);
  assert.equal(r1.leveledUp, true);
  assert.equal(r1.remaining, 2);
  assert.equal(s.freePoints, 2);
  assert.equal(s.attrs.strength, 50);
  assert.ok(r1.unlocked.some((a) => a.id === 'strength_50'));
  // 未跨级时 leveledUp 为 false
  const r2 = core.allocatePoint(s, 'strength');
  assert.equal(r2.value, 51);
  assert.equal(r2.leveledUp, false);
  assert.equal(r2.levelBefore, 6);
  assert.equal(r2.levelAfter, 6);
  // 非法属性不消耗点数
  assert.equal(core.allocatePoint(s, 'luck'), null);
  assert.equal(s.freePoints, 1);
  // 用光点数
  assert.ok(core.allocatePoint(s, 'strength'));
  assert.equal(s.freePoints, 0);
  assert.equal(core.allocatePoint(s, 'strength'), null);
});
test('加点达到 50 力量解锁「力量新星」，六维全 45 解锁「六维均衡」', () => {
  const s = makeState({ goal: 'muscle' });
  s.attrs.strength = 49;
  s.attrs.appearance = 45;
  s.attrs.physique = 45;
  s.attrs.vitality = 45;
  s.attrs.endurance = 45;
  s.attrs.flexibility = 44;
  s.freePoints = 2;
  const r = core.allocatePoint(s, 'strength');
  assert.ok(r.unlocked.some((a) => a.id === 'strength_50'));
  assert.ok(!r.unlocked.some((a) => a.id === 'all_round'));
  const r2 = core.allocatePoint(s, 'flexibility');
  assert.ok(r2.unlocked.some((a) => a.id === 'all_round'));
});

/* --------------------------------- 7. 修改计划 -------------------------------- */
group('7. 修改计划与今日刷新');

test('今日尚无每日任务完成：立即按新计划重生成，保留加练', () => {
  const s = makeState();
  const before = core.ensureDay(s, MON);
  const beforeIds = before.tasks.map((t) => t.exerciseId).join(',');
  const added = core.addBonusTask(s, MON, 'jumping_jack');
  const beforeBonusUid = added.task.uid;
  const res = core.changePlan(s, { goal: 'muscle', level: 'advanced', dailyMinutes: 40, schedule: [1, 2, 3, 4, 5, 6] }, MON);
  assert.equal(res.appliedToday, true);
  assert.equal(s.user.goal, 'muscle');
  assert.equal(s.user.level, 'advanced');
  assert.equal(s.user.dailyMinutes, 40);
  assert.deepEqual(s.user.schedule, [1, 2, 3, 4, 5, 6]);
  const after = s.days[MON];
  assert.equal(core.dailyTasks(after).length, PLAN_TASK_COUNT[40]);
  assert.ok(after.signature.includes('muscle|advanced|1-2-3-4-5-6|40'));
  const bonus = core.bonusTasks(after);
  assert.equal(bonus.length, 1);
  assert.equal(bonus[0].uid, beforeBonusUid);
  assert.equal(after.bonusClaimed, false);
  assert.ok(after.regeneratedAt);
  assert.ok(s.log[0].text.includes('今日任务已刷新'));
  // 新任务与旧任务应不同（大概率；即使相同也仍合规）
  const afterIds = core.dailyTasks(after).map((t) => t.exerciseId).join(',');
  assert.equal(typeof afterIds, 'string');
  assert.ok(beforeIds.length > 0);
});
test('今日已完成每日任务：今日保持不变，新计划明日生效', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const t = core.dailyTasks(day)[0];
  core.completeTask(s, MON, t.uid, new Date(2026, 0, 5, 10, 0));
  const snapshot = day.tasks.map((x) => x.uid).join(',');
  const res = core.changePlan(s, { goal: 'endurance', level: 'beginner', dailyMinutes: 15, schedule: [1, 3, 5] }, MON);
  assert.equal(res.appliedToday, false);
  assert.equal(s.user.goal, 'endurance');
  assert.equal(s.days[MON].tasks.map((x) => x.uid).join(','), snapshot);
  assert.equal(core.dailyTasks(s.days[MON])[0].done, true);
  // 明天（恢复日，周二不在新排期内）按新计划生成：15 分钟恢复日 2 项
  const tue = core.ensureDay(s, TUE);
  assert.equal(tue.type, 'recovery');
  assert.equal(core.dailyTasks(tue).length, 2);
  assert.ok(tue.signature.includes('endurance|beginner|1-3-5|15'));
  // 周三为训练日：15 分钟训练日 3 项
  const wed = core.ensureDay(s, WED);
  assert.equal(wed.type, 'training');
  assert.equal(core.dailyTasks(wed).length, PLAN_TASK_COUNT[15]);
});
test('changePlan 过滤非法参数：未知目标/等级/时长保留原值，排期去重排序', () => {
  const s = makeState({ goal: 'fat_loss', level: 'beginner', dailyMinutes: 25, daysPerWeek: 4 });
  const oldSchedule = [...s.user.schedule];
  const res = core.changePlan(s, { goal: 'xxx', level: 'yyy', dailyMinutes: 99, schedule: [5, 1, 5, 9, -1, 3, 1] }, WED);
  assert.equal(res.appliedToday, true);
  assert.equal(s.user.goal, 'fat_loss');
  assert.equal(s.user.level, 'beginner');
  assert.equal(s.user.dailyMinutes, 25);
  assert.deepEqual(s.user.schedule, [1, 3, 5]);
  assert.notDeepEqual(s.user.schedule, oldSchedule);
});
test('changePlan 在当天尚未创建 day 时也会先生成再刷新', () => {
  const s = makeState();
  assert.equal(s.days[MON], undefined);
  const res = core.changePlan(s, { ...s.user, schedule: [1, 3, 5] }, MON);
  assert.equal(res.appliedToday, true);
  assert.ok(s.days[MON]);
  assert.equal(core.dailyTasks(s.days[MON]).length, PLAN_TASK_COUNT[25]);
});

/* --------------------------------- 8. 其他辅助 -------------------------------- */
group('8. 展示辅助与日志');

test('dayNumber 从绑定当天算第 1 天，跨月正确', () => {
  const s = makeState();
  assert.equal(core.dayNumber(s, MON), 1);
  assert.equal(core.dayNumber(s, TUE), 2);
  assert.equal(core.dayNumber(s, core.addDays(MON, 40)), 41);
  assert.equal(core.dayNumber(s, '2026-01-01'), 1);
});
test('renameHost 清洗并截断昵称', () => {
  const s = makeState();
  assert.equal(core.renameHost(s, '  新  名字  '), '新 名字');
  assert.equal(core.renameHost(s, ''), '宿主');
});
test('categoryMeta 与 rewardSummary', () => {
  assert.equal(core.categoryMeta('strength').name, '力量');
  assert.equal(core.categoryMeta('unknown').name, '力量');
  assert.equal(core.rewardSummary({ strength: 2, vitality: 1 }), '力量 +2 · 体力 +1');
});
test('dayAttrGain / dayExpGain 只统计已完成任务', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  assert.deepEqual(core.dayAttrGain(day), {});
  assert.equal(core.dayExpGain(day), 0);
  core.completeTask(s, MON, day.tasks[0].uid, new Date(2026, 0, 5, 10, 0));
  assert.deepEqual(core.dayAttrGain(day), day.tasks[0].rewards);
  assert.equal(core.dayExpGain(day), day.tasks[0].exp);
});

/* --------------------------------- 9. 存储与备份 -------------------------------- */
group('9. 本地存储、校验与备份');

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

test('saveState / loadState 往返一致，clearState 清空', () => {
  const storage = fakeStorage();
  const s = makeState();
  core.ensureDay(s, MON);
  assert.equal(saveState(s, storage), true);
  assert.ok(storage.getItem(STORAGE_KEY));
  const loaded = loadState(storage);
  assert.deepEqual(loaded.user, s.user);
  assert.deepEqual(loaded.attrs, s.attrs);
  assert.deepEqual(Object.keys(loaded.days), Object.keys(s.days));
  assert.deepEqual(loaded.days[MON].tasks, s.days[MON].tasks);
  clearState(storage);
  assert.equal(loadState(storage), null);
});
test('loadState 对损坏 JSON、空存储、非法结构返回 null', () => {
  assert.equal(loadState(fakeStorage()), null);
  assert.equal(loadState(fakeStorage({ [STORAGE_KEY]: '{bad json' })), null);
  assert.equal(loadState(fakeStorage({ [STORAGE_KEY]: '{"onboarded":false}' })), null);
  assert.equal(loadState(fakeStorage({ [STORAGE_KEY]: '[]' })), null);
  const store = fakeStorage();
  store.getItem = () => {
    throw new Error('denied');
  };
  assert.equal(loadState(store), null);
});
test('saveState 在存储不可用/配额已满时返回 false 而不抛错', () => {
  const store = fakeStorage();
  store.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  assert.equal(saveState(makeState(), store), false);
  assert.equal(saveState(makeState(), null), false);
});
test('sanitizeState 拒绝非法结构', () => {
  const base = makeState();
  assert.equal(sanitizeState(null), null);
  assert.equal(sanitizeState({}), null);
  assert.equal(sanitizeState({ ...base, onboarded: false }), null);
  assert.equal(sanitizeState({ ...base, user: null }), null);
  assert.equal(sanitizeState({ ...base, attrs: 'x' }), null);
  assert.equal(sanitizeState({ ...base, days: [] }), null);
  assert.equal(sanitizeState({ ...base, exp: 'abc' }), null);
  assert.equal(sanitizeState({ ...base, user: { ...base.user, goal: 'hack' } }), null);
});
test('sanitizeState 清洗脏数据：截断、回退、过滤未知动作与成就', () => {
  const day = { tasks: [] };
  const good = makeState();
  const realDay = core.ensureDay(good, MON);
  const raw = {
    ...good,
    user: { ...good.user, name: '名字非常非常非常长的人', goal: 'muscle', level: 'weird', schedule: [1, 1, 9, 3], dailyMinutes: 999, joinedAt: 'bad' },
    exp: -50,
    attrs: { appearance: '9999', physique: -3, vitality: 'abc', strength: 47.6, endurance: null, flexibility: 44, luck: 100 },
    freePoints: -5,
    streak: { count: 3, best: 1, lastDate: 'not-a-date' },
    totals: { completedTasks: -9, workoutMinutes: '10', expEarned: null, clears: 2.2 },
    days: {
      [MON]: {
        ...realDay,
        type: 'weird',
        tasks: [
          ...realDay.tasks,
          { exerciseId: 'nonexistent', uid: 'x' },
          null,
          'garbage',
        ],
      },
      'not-a-date': { tasks: realDay.tasks },
      [TUE]: { tasks: [] },
      [WED]: 'garbage',
    },
    achievements: { first_task: '2026-01-05T10:00:00.000Z', fake_one: '2026-01-05T10:00:00.000Z', streak_7: 'bad-date' },
    log: Array.from({ length: 60 }, (_, i) => ({ at: 'bad', kind: i === 0 ? 'hack' : 'task', text: 'x'.repeat(500), detail: 'y'.repeat(500) })),
    settings: { sound: false, haptics: 'no' },
    createdAt: 'bad',
  };
  const s = sanitizeState(raw);
  assert.ok(s);
  // user
  assert.equal(Array.from(s.user.name).length, 8);
  assert.equal(s.user.goal, 'muscle');
  assert.equal(s.user.level, 'beginner');
  // 排期原本只有 2 个合法值（1,3）< 3 → 回退默认 4 天
  assert.deepEqual(s.user.schedule, [1, 2, 4, 6]);
  assert.equal(s.user.dailyMinutes, 25);
  assert.match(s.user.joinedAt, /^\d{4}-\d{2}-\d{2}$/);
  // 数值裁剪
  assert.equal(s.exp, 0);
  assert.deepEqual(s.attrs, { appearance: 999, physique: 0, vitality: 0, strength: 48, endurance: 0, flexibility: 44 });
  assert.equal(s.freePoints, 0);
  assert.equal(s.streak.count, 3);
  assert.equal(s.streak.best, 3);
  assert.equal(s.streak.lastDate, null);
  assert.deepEqual(s.totals, {
    completedTasks: 0,
    workoutMinutes: 10,
    expEarned: 0,
    clears: 2,
    penalties: 0,
    penaltyPoints: 0,
    trials: 0,
    shopPurchases: 0,
    contractsDone: 0,
  });
  // days：仅保留合法日期且至少有一个有效任务的天
  assert.deepEqual(Object.keys(s.days), [MON]);
  assert.equal(s.days[MON].type, 'training');
  assert.equal(s.days[MON].tasks.length, realDay.tasks.length);
  assert.ok(s.days[MON].tasks.every((t) => EX_BY_ID[t.exerciseId]));
  // 成就：去掉未知 id，非法时间回退为当前时间
  assert.deepEqual(Object.keys(s.achievements).sort(), ['first_task', 'streak_7']);
  assert.ok(!Number.isNaN(new Date(s.achievements.streak_7).getTime()));
  // 日志：最多 40 条，未知 kind 归为 system，超长截断
  assert.equal(s.log.length, 40);
  assert.equal(s.log[0].kind, 'system');
  assert.equal(s.log[0].text.length, 120);
  assert.equal(s.log[0].detail.length, 160);
  // settings 默认开启
  assert.equal(s.settings.sound, false);
  assert.equal(s.settings.haptics, true);
  assert.ok(!Number.isNaN(new Date(s.createdAt).getTime()));
});
test('sanitizeState 修复被篡改的任务：重新计算目标文案与越界数值', () => {
  const good = makeState({ goal: 'muscle', dailyMinutes: 40 });
  let srcDate = null;
  let srcDay = null;
  for (let i = 0; i < 7 && !srcDate; i++) {
    const d = core.addDays(MON, i);
    const dd = core.ensureDay(good, d);
    if (dd.tasks.some((t) => t.mode === 'reps' && !t.perSide)) {
      srcDate = d;
      srcDay = dd;
    }
  }
  assert.ok(srcDate && srcDay);
  const srcReps = srcDay.tasks.find((t) => t.mode === 'reps' && !t.perSide);
  const rawTask = {
    ...srcReps,
    sets: 999,
    reps: -5,
    rewards: { strength: 999, fake: 10 },
    exp: 99999,
    done: true,
    doneAt: 'bad-date',
    estMin: -3,
    rest: 9999,
  };
  const third = srcDay.tasks.find((t) => t.uid !== srcReps.uid);
  const raw = {
    ...good,
    days: {
      [srcDate]: {
        ...srcDay,
        tasks: [rawTask, { ...rawTask, uid: rawTask.uid }, { ...third, uid: 'bad uid!' }],
      },
    },
  };
  const s = sanitizeState(raw);
  const tasks = s.days[srcDate].tasks;
  assert.equal(tasks.length, 3);
  assert.notEqual(tasks[0].uid, tasks[1].uid, '重复 uid 应被重新生成');
  assert.match(tasks[2].uid, /^imp_/);
  assert.match(tasks[2].uid, /^[A-Za-z0-9_-]+$/);
  const t = tasks[0];
  assert.ok(t.sets >= 1 && t.sets <= 12);
  assert.ok(t.reps >= 1 && t.reps <= 300);
  assert.equal(t.exp, 500);
  assert.deepEqual(t.rewards, { strength: 99 });
  assert.equal(t.done, true);
  assert.equal(t.doneAt, null, '非法 doneAt 置空');
  assert.equal(t.estMin, 1);
  assert.equal(t.rest, 300);
});
test('sanitizeState 对未知动作直接丢弃，对缺失奖励回退基础奖励', () => {
  const good = makeState();
  const day = core.ensureDay(good, MON);
  const noReward = { ...day.tasks[0], rewards: {}, uid: 'norwd' };
  delete noReward.rewards;
  const raw = {
    ...good,
    days: {
      [MON]: {
        ...day,
        tasks: [noReward, { exerciseId: 'not_real', uid: 'zzz' }],
      },
    },
  };
  const s = sanitizeState(raw);
  assert.equal(s.days[MON].tasks.length, 1);
  const ex = EX_BY_ID[noReward.exerciseId];
  assert.deepEqual(s.days[MON].tasks[0].rewards, ex.rewardBase);
  assert.equal(s.days[MON].tasks[0].targetText.length > 0, true);
});
test('buildBackup / parseBackup 往返一致，并兼容裸 state 与非法输入', () => {
  const s = makeState();
  core.ensureDay(s, MON);
  core.completeTask(s, MON, core.dailyTasks(s.days[MON])[0].uid, new Date(2026, 0, 5, 10, 0));
  const pack = buildBackup(s);
  assert.equal(pack.app, 'ranti-system');
  assert.equal(pack.version, 3);
  assert.ok(!Number.isNaN(new Date(pack.exportedAt).getTime()));
  const restored = parseBackup(JSON.stringify(pack));
  assert.ok(restored);
  assert.deepEqual(restored.user, s.user);
  assert.equal(restored.exp, s.exp);
  assert.equal(restored.totals.completedTasks, 1);
  assert.equal(restored.days[MON].tasks[0].done, true);
  // 裸 state 也可导入
  const bare = parseBackup(JSON.stringify(s));
  assert.ok(bare);
  assert.equal(bare.user.name, s.user.name);
  // 非法输入
  assert.equal(parseBackup('not json'), null);
  assert.equal(parseBackup('{}'), null);
  assert.equal(parseBackup(JSON.stringify({ app: 'ranti-system', state: { onboarded: false } })), null);
  assert.equal(parseBackup(JSON.stringify({ app: 'other', state: 5 })), null);
});
test('完整一周模拟：数据始终满足不变量', () => {
  const s = makeState({ goal: 'endurance', level: 'intermediate', daysPerWeek: 5, dailyMinutes: 25 });
  let clearedDays = 0;
  for (let i = 0; i < 7; i++) {
    const d = core.addDays(MON, i);
    const day = core.ensureDay(s, d);
    for (const t of core.dailyTasks(day)) {
      const r = core.completeTask(s, d, t.uid, new Date(`${d}T09:00:00`));
      assert.ok(r);
      if (r.clearBonus && r.clearBonus.freePoints === CLEAR_BONUS.freePoints) clearedDays += 1;
    }
    // 每天加练一项
    const opts = core.getBonusOptions(s, d);
    if (opts.length) {
      const b = core.addBonusTask(s, d, opts[0].exercise.id);
      assert.ok(b.task);
      assert.ok(core.completeTask(s, d, b.task.uid, new Date(`${d}T09:30:00`)));
    }
  }
  assert.equal(clearedDays, 7);
  assert.equal(s.streak.count, 7);
  assert.equal(s.streak.best, 7);
  assert.equal(s.totals.clears, 7);
  assert.ok(s.freePoints >= 7 + 2);
  assert.equal(s.freePoints >= 7 + 2, true);
  assert.ok(s.totals.completedTasks >= 7 * 3 + 7);
  const lv = core.levelFromExp(s.exp);
  assert.ok(lv.level >= 2);
  assert.ok(s.exp > 0 && Number.isInteger(s.exp));
  for (const k of ATTR_ORDER) assert.ok(Number.isInteger(s.attrs[k]) && s.attrs[k] >= BASE_ATTRS[k]);
  // 全部数据可被清洗并通过（说明结构稳定，可安全导出/导入）
  const round = sanitizeState(JSON.parse(JSON.stringify(s)));
  assert.ok(round);
  assert.deepEqual(round.user, s.user);
  assert.equal(round.exp, s.exp);
  assert.equal(round.freePoints, s.freePoints);
  assert.deepEqual(Object.keys(round.days).sort(), Object.keys(s.days).sort());
});

/* ---------------------------- 10. 06:00 系统刷新 ---------------------------- */
group('10. 每日 06:00 系统刷新');

test('systemDate 以 06:00 为界：00:00–05:59 仍属前一系统日', () => {
  assert.equal(REFRESH_HOUR, 6);
  assert.equal(core.systemDate(new Date(2026, 0, 5, 0, 0, 0)), '2026-01-04');
  assert.equal(core.systemDate(new Date(2026, 0, 5, 5, 59, 59)), '2026-01-04');
  assert.equal(core.systemDate(new Date(2026, 0, 5, 6, 0, 0)), '2026-01-05');
  assert.equal(core.systemDate(new Date(2026, 0, 5, 23, 59, 59)), '2026-01-05');
  assert.equal(core.systemDate(new Date(2026, 0, 1, 3, 0, 0)), '2025-12-31');
});
test('nextRefreshTime / msUntilRefresh 指向下一个 06:00', () => {
  assert.equal(core.msUntilRefresh(new Date(2026, 0, 5, 5, 0, 0)), 3600 * 1000);
  assert.equal(core.msUntilRefresh(new Date(2026, 0, 5, 6, 0, 0)), 24 * 3600 * 1000);
  assert.equal(core.msUntilRefresh(new Date(2026, 0, 5, 23, 59, 59)), 6 * 3600 * 1000 + 1000);
  assert.equal(core.nextRefreshTime(new Date(2026, 0, 5, 3, 0)).getDate(), 5);
  assert.equal(core.nextRefreshTime(new Date(2026, 0, 5, 3, 0)).getHours(), 6);
  assert.equal(core.nextRefreshTime(new Date(2026, 0, 5, 9, 0)).getDate(), 6);
});
test('relTime 以系统日判断今天/昨天：凌晨 1 点仍把昨晚算作今天', () => {
  const now = new Date(2026, 0, 6, 1, 30);
  assert.equal(core.relTime(new Date(2026, 0, 5, 22, 0).toISOString(), now), '今天 22:00');
  assert.equal(core.relTime(new Date(2026, 0, 4, 20, 0).toISOString(), now), '昨天 20:00');
});
test('createInitialState 写入 version 3、settledThrough 为加入日前一天、自定义项目为空', () => {
  const s = makeState();
  assert.equal(s.version, 3);
  assert.equal(s.user.joinedAt, MON);
  assert.equal(s.settledThrough, core.addDays(MON, -1));
  assert.deepEqual(s.customProjects, []);
  assert.equal(s.totals.penalties, 0);
  assert.equal(s.totals.penaltyPoints, 0);
});

/* --------------------------- 11. 自定义训练任务 --------------------------- */
group('11. 自定义训练项目：定义、奖励与课表');

const CUSTOM_TASKS = [
  {
    name: '哑铃卧推',
    kind: 'equipment',
    mode: 'reps',
    sets: 4,
    reps: 12,
    rest: 60,
    perSide: false,
    intensity: 'high',
    focus: 'strength',
    equipment: '哑铃',
    load: '2×8kg',
    target: '胸',
    cues: ['手肘约 45°', '下放至胸侧'],
  },
  { name: '标准俯卧撑', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 15, rest: 45, perSide: false, intensity: 'medium', focus: 'auto', cues: [] },
  { name: '单腿硬拉', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 10, rest: 40, perSide: true, intensity: 'medium', focus: 'auto' },
  { name: '平板支撑', kind: 'bodyweight', mode: 'hold', sets: 3, secs: 45, rest: 30, intensity: 'medium', focus: 'auto' },
  { name: '户外慢跑', kind: 'cardio', mode: 'duration', minutes: 15, rest: 30, intensity: 'low', focus: 'endurance' },
];
// 新版周计划草稿：周一 / 周三 / 周五 各安排同一套 5 个动作（同配置复制到三天）
const CUSTOM_DRAFT = {
  name: '宿舍哑铃增肌',
  note: '宿舍可完成，无需大型器械',
  plan: {
    '1': { tasks: CUSTOM_TASKS, circuit: { enabled: false, rounds: 3, rest: 60 } },
    '3': { tasks: CUSTOM_TASKS, circuit: { enabled: false, rounds: 3, rest: 60 } },
    '5': { tasks: CUSTOM_TASKS, circuit: { enabled: false, rounds: 3, rest: 60 } },
  },
};
// 旧版「一套动作 + 固定排期」草稿（用于验证自动迁移）
const LEGACY_DRAFT = {
  name: '旧版排期项目',
  note: '旧数据迁移',
  days: [1, 3],
  circuit: { enabled: false, rounds: 3, rest: 60 },
  tasks: CUSTOM_TASKS.slice(0, 2).map((t) => ({ ...t })),
};
const ISO = '2026-01-05T09:00:00.000Z';
const dayTasks = (project, wd) => core.projectDayConfig(project, wd)?.tasks || [];

test('defaultCustomTask / defaultCustomMode 按类型给出默认模式与参数', () => {
  assert.equal(core.defaultCustomMode('bodyweight'), 'reps');
  assert.equal(core.defaultCustomMode('equipment'), 'reps');
  assert.equal(core.defaultCustomMode('cardio'), 'duration');
  assert.equal(core.defaultCustomMode('stretch'), 'duration');
  const a = core.defaultCustomTask('bodyweight');
  assert.equal(a.mode, 'reps');
  assert.equal(a.sets, 3);
  assert.equal(a.reps, 12);
  assert.equal(a.rest, 45);
  assert.match(a.id, /^ci_/);
  const b = core.defaultCustomTask('equipment');
  assert.equal(b.equipment, '哑铃');
  const c = core.defaultCustomTask('cardio');
  assert.equal(c.mode, 'duration');
  assert.equal(c.minutes, 10);
  const d = core.defaultCustomTask('stretch');
  assert.equal(d.rest, 30);
  assert.equal(core.defaultCustomTask('hack').kind, 'bodyweight');
});
test('sanitizeCustomTask 规范化字段并裁剪越界值', () => {
  const def = core.sanitizeCustomTask({
    name: '  哑铃   卧推  ',
    kind: 'equipment',
    mode: 'reps',
    sets: 999,
    reps: -3,
    rest: 9999,
    perSide: 'yes',
    intensity: 'ultra',
    focus: 'hack',
    equipment: ' 哑铃 ',
    load: '长'.repeat(40),
    target: ' 胸 ',
    cues: [' 抬头挺胸 ', '', '下放至胸侧', ...Array(10).fill('要点')],
  });
  assert.equal(def.name, '哑铃 卧推');
  assert.equal(def.kind, 'equipment');
  assert.equal(def.mode, 'reps');
  assert.equal(def.sets, CUSTOM_LIMITS.setsMax);
  assert.equal(def.reps, CUSTOM_LIMITS.repsMin);
  assert.equal(def.rest, CUSTOM_LIMITS.restMax);
  assert.equal(def.perSide, true);
  assert.equal(def.intensity, 'medium');
  assert.equal(def.focus, 'auto');
  assert.equal(def.equipment, '哑铃');
  assert.equal(def.load.length, CUSTOM_LIMITS.load);
  assert.equal(def.target, '胸');
  assert.equal(def.cues.length, CUSTOM_LIMITS.cueCount);
  assert.equal(def.cues[0], '抬头挺胸');
  // 静力/计时模式不支持每侧；空名称与非法输入返回 null
  const hold = core.sanitizeCustomTask({ name: '靠墙静蹲', kind: 'cardio', mode: 'hold', perSide: true, secs: 1 });
  assert.equal(hold.kind, 'cardio');
  assert.equal(hold.mode, 'hold');
  assert.equal(hold.perSide, false);
  assert.equal(hold.secs, CUSTOM_LIMITS.secsMin);
  assert.equal(core.sanitizeCustomTask({ name: '   ' }), null);
  assert.equal(core.sanitizeCustomTask(null), null);
  assert.equal(core.sanitizeCustomTask('x'), null);
});
test('customTaskPreview 按类型 / 模式 / 强度 / 体能计算目标、经验与属性', () => {
  const base = { name: '标准俯卧撑', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 12, rest: 45, intensity: 'medium', focus: 'auto' };
  const p = core.customTaskPreview(base, 'beginner');
  assert.equal(p.targetText, '3 组 × 12 次');
  assert.equal(p.estMin, 4);
  assert.equal(p.exp, 15);
  assert.equal(p.tier, 1);
  assert.deepEqual(p.rewards, { strength: 1, physique: 1 });
  assert.equal(p.category, 'strength');
  assert.equal(p.target, '全身');
  assert.equal(p.cues.length, 3);

  // 高强度 + 器械 + 每侧 + 高次数：经验达到上限 120
  const h = core.customTaskPreview(
    { name: '哑铃卧推', kind: 'equipment', mode: 'reps', sets: 5, reps: 20, perSide: true, intensity: 'high', rest: 45 },
    'beginner',
  );
  assert.equal(h.targetText, '5 组 × 20 次/侧');
  assert.equal(h.estMin, 10);
  assert.equal(h.exp, 120);
  assert.equal(h.tier, 8);
  assert.deepEqual(h.rewards, { strength: 8, physique: 4 });

  // 有氧持续计时：主活力、次耐力，并附带颜值
  const run = core.customTaskPreview({ name: '户外慢跑', kind: 'cardio', mode: 'duration', minutes: 15, rest: 30 }, 'beginner');
  assert.equal(run.targetText, '15 分钟');
  assert.equal(run.estMin, 15);
  assert.equal(run.exp, 31);
  assert.equal(run.tier, 3);
  assert.deepEqual(run.rewards, { vitality: 3, endurance: 2, appearance: 1 });
  assert.equal(run.category, 'cardio');
  assert.equal(run.target, '心肺');

  // 拉伸静力保持
  const st = core.customTaskPreview({ name: '靠墙静蹲', kind: 'stretch', mode: 'hold', sets: 3, secs: 30, rest: 30 }, 'beginner');
  assert.equal(st.targetText, '3 组 × 30 秒');
  assert.equal(st.exp, 12);
  assert.deepEqual(st.rewards, { flexibility: 1, appearance: 1 });
  assert.equal(st.category, 'flexibility');

  // 成长侧重覆盖主属性
  const f = core.customTaskPreview({ ...base, focus: 'endurance' }, 'beginner');
  assert.deepEqual(f.rewards, { endurance: 1, strength: 1 });

  // 进阶体能奖励 ×1.25
  const adv = core.customTaskPreview(base, 'advanced');
  assert.equal(adv.exp, 23);
  assert.equal(adv.tier, 2);
  assert.deepEqual(adv.rewards, { strength: 2, physique: 1 });

  // 自定义要点优先于默认要点；非法输入返回 null
  const cued = core.customTaskPreview({ ...base, cues: ['手肘内收', '核心收紧'] }, 'beginner');
  assert.deepEqual(cued.cues, ['手肘内收', '核心收紧']);
  assert.equal(core.customTaskPreview({ name: '' }, 'beginner'), null);
});
test('buildCustomTask 生成可训练的自定义任务快照', () => {
  const user = makeState().user;
  const project = { id: 'cp_1', name: '宿舍计划', updatedAt: '2026-01-05T08:00:00.000Z' };
  const t = core.buildCustomTask(
    {
      name: '户外慢跑',
      kind: 'cardio',
      mode: 'duration',
      minutes: 15,
      equipment: '跑步机',
      load: '坡度 3',
      target: '心肺',
      focus: 'endurance',
      intensity: 'high',
      cues: ['保持呼吸'],
    },
    user,
    project,
  );
  assert.equal(t.origin, 'custom');
  assert.equal(t.bonus, false);
  assert.match(t.uid, /^c_ci_/);
  assert.equal(t.mode, 'duration');
  assert.equal(t.minutes, 15);
  assert.equal(t.sets, null);
  assert.equal(t.reps, null);
  assert.equal(t.secs, null);
  assert.equal(t.category, 'cardio');
  assert.equal(t.targetText, '15 分钟');
  assert.equal(t.projectId, 'cp_1');
  assert.equal(t.projectName, '宿舍计划');
  assert.equal(t.equipment, '跑步机');
  assert.equal(t.load, '坡度 3');
  assert.equal(t.target, '心肺');
  assert.deepEqual(t.cues, ['保持呼吸']);
  assert.equal(t.done, false);
  assert.ok(t.rewards.endurance >= 1);
  assert.equal(core.buildCustomTask(null, user), null);
});
test('findScheduledProject 命中星期，冲突时取最近更新的项目', () => {
  const a = { id: 'a', name: 'A', days: [1, 3], tasks: [{ name: 'x' }], updatedAt: '2026-01-05T08:00:00.000Z' };
  const b = { id: 'b', name: 'B', days: [1], tasks: [{ name: 'y' }], updatedAt: '2026-01-05T09:00:00.000Z' };
  assert.equal(core.findScheduledProject([a, b], 1).id, 'b');
  assert.equal(core.findScheduledProject([a, b], 3).id, 'a');
  assert.equal(core.findScheduledProject([a, b], 2), null);
  assert.equal(core.findScheduledProject([{ ...a, id: 'c', days: [2], tasks: [] }], 2), null, '没有任务的项目不生效');
  assert.equal(core.findScheduledProject(null, 1), null);
});
test('generateDayPlan / ensureDay 按自定义排期生成课表并记录来源', () => {
  const s = makeState();
  const project = core.sanitizeCustomProject({
    name: '宿舍哑铃计划',
    note: '  ',
    days: [1, 3, 5],
    tasks: [
      { name: '哑铃卧推', kind: 'equipment', mode: 'reps', sets: 4, reps: 12, rest: 60, equipment: '哑铃' },
      { name: '平板支撑', kind: 'bodyweight', mode: 'hold', sets: 3, secs: 45, rest: 30 },
    ],
  });
  const plan = core.generateDayPlan(MON, s.user, [project]);
  assert.equal(plan.source, 'custom');
  assert.equal(plan.customProjectId, project.id);
  assert.equal(plan.customName, '宿舍哑铃计划');
  assert.equal(plan.type, 'training');
  assert.equal(plan.tasks.length, 2);
  assert.ok(plan.tasks.every((t) => t.origin === 'custom' && t.bonus === false));
  assert.ok(plan.signature.startsWith(`custom|${project.id}|`));
  assert.deepEqual(core.generateDayPlan(MON, s.user, [project]), plan, '同一天生成结果确定');
  // 未排期日仍按系统规则生成
  const normal = core.generateDayPlan(TUE, s.user, [project]);
  assert.equal(normal.source, undefined);
  assert.ok(normal.tasks.every((t) => !t.origin));
  assert.notEqual(normal.tasks[0].uid, plan.tasks[0].uid);
  // ensureDay 持久化来源与项目名
  s.customProjects = [project];
  const day = core.ensureDay(s, MON);
  assert.equal(day.source, 'custom');
  assert.equal(day.customProjectId, project.id);
  assert.equal(day.customName, '宿舍哑铃计划');
  assert.equal(day.tasks.length, 2);
  assert.ok(core.dailyTasks(day).every((t) => t.origin === 'custom'));
  assert.equal(core.dayEstimate(day), plan.tasks.reduce((sum, t) => sum + t.estMin, 0));
});

test('saveCustomProject 新建项目：命中今日且未开练 → 立即替换今日课表', () => {
  const s = makeState();
  const r = core.saveCustomProject(s, CUSTOM_DRAFT, MON, ISO);
  assert.ok(r.project && r.project.id);
  assert.equal(s.customProjects.length, 1);
  assert.equal(r.appliedToday, true);
  assert.equal(r.pendingToday, false);
  assert.deepEqual(r.took, []);
  const day = s.days[MON];
  assert.equal(day.source, 'custom');
  assert.equal(day.customProjectId, r.project.id);
  assert.equal(day.customName, '宿舍哑铃增肌');
  assert.equal(day.manual, false);
  assert.equal(day.tasks.length, CUSTOM_TASKS.length);
  assert.ok(day.tasks.every((t) => t.origin === 'custom' && t.projectId === r.project.id && t.projectName === '宿舍哑铃增肌'));
  assert.equal(day.signature, `custom|${r.project.id}|${r.project.updatedAt}`);
  assert.equal(s.log[0].text, '自定义项目「宿舍哑铃增肌」已保存');
  assert.match(s.log[0].detail, /每周 3 天 · 共 15 个训练动作 · 周一、周三、周五 · 今日已生效/);
});
test('saveCustomProject 接管其他项目重叠的星期，并刷新受影响项目的今日课表', () => {
  const s = makeState();
  const tasks = CUSTOM_TASKS.slice(0, 2);
  const planA = { '1': { tasks }, '3': { tasks } };
  const planB = { '3': { tasks }, '5': { tasks } };
  const base = { note: '', cycle: { mode: 'every', weeks: 4, startDate: MON } };
  const first = core.saveCustomProject(s, { ...base, name: '项目A', plan: planA }, MON, ISO).project;
  const r = core.saveCustomProject(s, { ...base, name: '项目B', plan: planB }, MON, ISO);
  assert.equal(r.took.length, 1);
  assert.equal(r.took[0].name, '项目A');
  assert.deepEqual(r.took[0].days, [3]);
  assert.deepEqual(s.customProjects.find((p) => p.id === first.id).days, [1]);
  assert.equal(core.projectDayConfig(s.customProjects.find((p) => p.id === first.id), 3), null, '项目A 的周三已被移除');
  assert.deepEqual(r.project.days, [3, 5]);
  // 周一仍由项目A 生效（只让出了周三），今日课表无需重新生成
  assert.equal(r.appliedToday, false);
  assert.equal(r.pendingToday, false);
  assert.equal(s.days[MON].source, 'custom');
  assert.equal(s.days[MON].customProjectId, first.id);
  assert.ok(s.days[MON].tasks.every((t) => t.origin === 'custom' && t.projectId === first.id));
});
test('saveCustomProject 接管其他项目的全部星期后，原项目动作收进手动动作组', () => {
  const s = makeState();
  const tasks = CUSTOM_TASKS.slice(0, 1);
  const base = { note: '', cycle: { mode: 'every', weeks: 4, startDate: MON } };
  const first = core.saveCustomProject(s, { ...base, name: '只剩周三', plan: { '3': { tasks } } }, MON, ISO).project;
  const r = core.saveCustomProject(s, { ...base, name: '接管周三', plan: { '3': { tasks: CUSTOM_TASKS.slice(1, 2) } } }, MON, ISO);
  assert.equal(r.took.length, 1);
  assert.equal(r.took[0].name, '只剩周三');
  const kept = s.customProjects.find((p) => p.id === first.id);
  assert.ok(kept, '被完全接管周几的项目仍保留为手动动作组');
  assert.deepEqual(kept.days, []);
  assert.equal(core.projectDayConfig(kept, 3), null);
  assert.equal(core.projectManualConfig(kept).tasks[0].name, tasks[0].name);
  assert.equal(s.customProjects.length, 2);
});
test('saveCustomProject 今日已完成每日任务后保存 → 今日课表不变，明日 06:00 生效', () => {
  const s = makeState();
  core.ensureDay(s, MON);
  const t0 = s.days[MON].tasks.find((t) => !t.bonus);
  core.completeTask(s, MON, t0.uid, new Date(2026, 0, 5, 10, 0));
  const before = s.days[MON].tasks.map((t) => t.uid);
  const r = core.saveCustomProject(s, CUSTOM_DRAFT, MON, ISO);
  assert.equal(r.appliedToday, false);
  assert.equal(r.pendingToday, true);
  assert.deepEqual(s.days[MON].tasks.map((t) => t.uid), before);
  assert.notEqual(s.days[MON].source, 'custom');
  assert.match(s.log[0].detail, /明日 06:00 生效/);
});
test('saveCustomProject 校验错误：空名称 / 无任务 / 非法输入 / 项目数上限', () => {
  const s = makeState();
  assert.equal(core.saveCustomProject(s, null, MON, ISO).error, 'invalid');
  assert.equal(core.saveCustomProject(s, { name: '  ', days: [1], tasks: CUSTOM_DRAFT.tasks }, MON, ISO).error, 'name');
  assert.equal(core.saveCustomProject(s, { name: 'A', days: [1], tasks: [] }, MON, ISO).error, 'empty');
  assert.equal(core.saveCustomProject(s, { name: 'A', days: [1], tasks: [{ name: '' }] }, MON, ISO).error, 'invalid');
  assert.equal(s.customProjects.length, 0);
  s.customProjects = Array.from({ length: CUSTOM_LIMITS.maxProjects }, (_, i) =>
    core.sanitizeCustomProject({ name: `P${i}`, days: [], tasks: [{ name: '深蹲' }] }),
  );
  const r = core.saveCustomProject(s, { name: '超限', days: [1], tasks: [{ name: '深蹲' }] }, MON, ISO);
  assert.equal(r.error, 'limit');
  assert.equal(s.customProjects.length, CUSTOM_LIMITS.maxProjects);
});
test('applyCustomProjectToday 手动应用到今日；已开练后拒绝替换', () => {
  const s = makeState();
  const manualDraft = {
    name: '周末补练',
    note: '',
    plan: { '*': { tasks: CUSTOM_TASKS.slice(0, 3), circuit: { enabled: false, rounds: 3, rest: 60 } } },
    cycle: { mode: 'every', weeks: 4, startDate: MON },
  };
  const proj = core.saveCustomProject(s, manualDraft, MON, ISO).project;
  assert.notEqual(s.days[MON].source, 'custom');
  const r = core.applyCustomProjectToday(s, proj.id, MON, ISO);
  assert.ok(r.day);
  assert.equal(r.count, 3);
  assert.equal(s.days[MON].source, 'custom');
  assert.equal(s.days[MON].manual, true);
  assert.equal(s.days[MON].customProjectId, proj.id);
  assert.equal(s.days[MON].signature, `manual|${proj.id}|${proj.updatedAt}`);
  assert.ok(s.days[MON].tasks.every((t) => t.origin === 'custom'));
  core.completeTask(s, MON, s.days[MON].tasks[0].uid, new Date(2026, 0, 5, 11, 0));
  const again = core.applyCustomProjectToday(s, proj.id, MON, ISO);
  assert.equal(again.error, 'started');
  assert.equal(core.applyCustomProjectToday(s, 'cp_missing', MON, ISO).error, 'missing');
});
test('applyCustomProjectToday 今天没有安排且无手动动作 → rest；按天取不同动作', () => {
  const s = makeState();
  const plan = {
    '1': { tasks: [{ name: '周一俯卧撑', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 10, rest: 45 }] },
    '3': { tasks: [{ name: '周三深蹲', kind: 'bodyweight', mode: 'reps', sets: 4, reps: 12, rest: 60 }] },
  };
  const proj = core.saveCustomProject(s, { name: '周一周三计划', note: '', plan, cycle: { mode: 'every', weeks: 4, startDate: MON } }, MON, ISO).project;
  // 周二（TUE 为 2026-01-06）既没有周二的安排，也没有手动动作组 → rest
  assert.equal(core.applyCustomProjectToday(s, proj.id, TUE, ISO).error, 'rest');
  assert.equal(s.days[TUE]?.source === 'custom', false);
  // 周三生成周三自己的动作
  const wed = core.generateDayPlan(core.addDays(MON, 2), s.user, [proj]);
  assert.equal(wed.source, 'custom');
  assert.deepEqual(wed.tasks.map((t) => t.name), ['周三深蹲']);
  assert.equal(wed.tasks[0].sets, 4);
  core.completeTask(s, MON, s.days[MON].tasks[0].uid, new Date(2026, 0, 5, 11, 0));
  assert.equal(core.applyCustomProjectToday(s, proj.id, MON, ISO).error, 'started');
});
test('旧版 days + tasks 项目自动迁移为按星期分组的周计划', () => {
  const clean = core.sanitizeCustomProject(LEGACY_DRAFT);
  assert.ok(clean);
  assert.deepEqual(clean.days, [1, 3]);
  assert.deepEqual(Object.keys(clean.plan).sort(), ['1', '3']);
  assert.equal(clean.tasks, undefined, '不再保留顶层 tasks');
  assert.equal(clean.plan['1'].tasks.length, 2);
  assert.equal(clean.plan['3'].tasks.length, 2);
  assert.notEqual(clean.plan['1'].tasks[0].id, clean.plan['3'].tasks[0].id, '复制到不同星期的动作使用不同 id');
  // 未固定排期的旧项目收进 plan['*']
  const manual = core.sanitizeCustomProject({ name: '手动旧项目', days: [], tasks: CUSTOM_TASKS.slice(0, 2) });
  assert.deepEqual(manual.days, []);
  assert.equal(core.projectWeekdays(manual).length, 0);
  assert.equal(core.projectManualConfig(manual).tasks.length, 2);
  assert.equal(core.projectTotalTasks(manual), 2);
  // 同一项目的动作 id 全局唯一
  const s = makeState();
  const saved = core.saveCustomProject(s, { ...CUSTOM_DRAFT, name: '周计划校验' }, MON, ISO).project;
  const ids = Object.values(saved.plan).flatMap((e) => e.tasks.map((t) => t.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 15);
  assert.equal(core.projectTotalTasks(saved), 15);
  assert.deepEqual(core.projectWeekdays(saved), [1, 3, 5]);
});
test('removeCustomProject 删除后恢复系统课表（未开练立即生效）', () => {
  const s = makeState();
  const p = core.saveCustomProject(s, CUSTOM_DRAFT, MON, ISO).project;
  assert.equal(s.days[MON].source, 'custom');
  const r = core.removeCustomProject(s, p.id, MON, ISO);
  assert.equal(r.appliedToday, true);
  assert.equal(r.name, '宿舍哑铃增肌');
  assert.equal(s.customProjects.length, 0);
  assert.equal(s.days[MON].source, 'auto');
  assert.ok(s.days[MON].tasks.every((t) => !t.origin));
  assert.equal(core.removeCustomProject(s, p.id, MON, ISO).error, 'missing');
});
test('removeCustomProject 今日已开练且课表来自该项目 → 今日不变，明日 06:00 起生效', () => {
  const s = makeState();
  const proj = core.saveCustomProject(
    s,
    { name: '周末补练', note: '', plan: { '*': { tasks: CUSTOM_TASKS.slice(0, 3) } }, cycle: { mode: 'every', weeks: 4, startDate: MON } },
    MON,
    ISO,
  ).project;
  core.applyCustomProjectToday(s, proj.id, MON, ISO);
  core.completeTask(s, MON, s.days[MON].tasks[0].uid, new Date(2026, 0, 5, 11, 0));
  const uidSnap = s.days[MON].tasks.map((t) => t.uid).join(',');
  const r = core.removeCustomProject(s, proj.id, MON, ISO);
  assert.equal(r.appliedToday, false);
  assert.equal(r.pendingToday, true);
  assert.equal(s.customProjects.length, 0);
  assert.equal(s.days[MON].source, 'custom');
  assert.equal(s.days[MON].customProjectId, proj.id);
  assert.equal(s.days[MON].tasks.map((t) => t.uid).join(','), uidSnap);
  assert.match(s.log[0].detail, /明日 06:00 起生效/);
});

/* ------------------------------ 12. 分享码 ------------------------------ */
group('12. 自定义训练分享码');

test('encodeShareCode / decodeShareCode（RT2 压缩码）完整往返：字段不变，id 全新，同配置同码', () => {
  const project = core.sanitizeCustomProject(CUSTOM_DRAFT);
  const code = core.encodeShareCode(project);
  assert.match(code, /^RT2\.[A-Za-z0-9_-]+\.[0-9a-z]{4}$/);
  assert.equal(code, core.encodeShareCode(project), '同一项目导出结果稳定');
  assert.equal(code, core.encodeShareCode(JSON.parse(JSON.stringify(project))), '同一配置永远生成同一个码');
  const dec = core.decodeShareCode(` ${code.slice(0, 24)}\n${code.slice(24)} `);
  assert.equal(dec.ok, true);
  const p = dec.project;
  assert.notEqual(p.id, project.id);
  assert.equal(p.name, project.name);
  assert.equal(p.note, project.note);
  assert.deepEqual(p.days, project.days);
  assert.deepEqual(p.days, [1, 3, 5]);
  assert.deepEqual(Object.keys(p.plan).sort(), ['1', '3', '5']);
  assert.equal(p.cycle.mode, project.cycle.mode);
  assert.equal(p.cycle.weeks, project.cycle.weeks);
  for (const wd of [1, 3, 5]) {
    const src = dayTasks(project, wd);
    const dst = dayTasks(p, wd);
    assert.equal(dst.length, src.length);
    src.forEach((s, i) => {
      const d = dst[i];
      assert.notEqual(d.id, s.id, '导入后生成新 id');
      for (const key of ['name', 'kind', 'mode', 'sets', 'reps', 'secs', 'minutes', 'rest', 'perSide', 'intensity', 'focus', 'equipment', 'load', 'target', 'progression', 'superset']) {
        assert.equal(d[key], s[key], `${s.name}.${key}`);
      }
      assert.deepEqual(d.cues, s.cues);
    });
    assert.deepEqual(dayTasks(p, wd).map((t) => t.name), dayTasks(project, wd).map((t) => t.name));
  }
  // 整个项目的动作 id 唯一
  const allIds = Object.values(p.plan).flatMap((e) => e.tasks.map((t) => t.id));
  assert.equal(new Set(allIds).size, allIds.length);
  // 分享码是压缩后的紧凑二进制，不是明文 JSON：首字节为格式版本 2，体积远小于 JSON
  const body = code.split('.')[1];
  const raw = Buffer.from(inflateRaw(Buffer.from(body, 'base64url')));
  assert.equal(raw[0], 2, '压缩载荷版本号');
  assert.ok(raw.length < JSON.stringify(project).length / 2, `压缩后体积 ${raw.length} 应远小于 JSON ${JSON.stringify(project).length}`);
  assert.ok(code.length < 2000, `完整含要点的三天计划码长 ${code.length} 应明显短于旧版 JSON 码`);
  // 不含动作要点的短码
  const shortCode = core.encodeShareCode(project, { includeCues: false });
  assert.match(shortCode, /^RT2\./);
  assert.equal(shortCode, core.encodeShareCode(project, { includeCues: false }), '短码同样确定');
  assert.ok(shortCode.length < code.length, '不含要点的分享码更短');
  const shortDec = core.decodeShareCode(shortCode);
  assert.equal(shortDec.ok, true);
  for (const wd of [1, 3, 5]) {
    assert.deepEqual(dayTasks(shortDec.project, wd).map((t) => t.name), dayTasks(project, wd).map((t) => t.name), '不含要点仍保留动作名称与参数');
    assert.ok(dayTasks(shortDec.project, wd).every((t) => t.cues.length === 0), '不含要点时 cues 为空');
  }
  assert.equal(shortDec.project.plan['1'].tasks[0].equipment, '哑铃');
  assert.equal(shortDec.project.plan['1'].tasks[0].load, '2×8kg');
  assert.equal(shortDec.project.plan['1'].tasks[0].target, '胸');
  assert.equal(core.encodeShareCode({ name: '', tasks: [] }), '');
  assert.equal(core.encodeShareCode(null), '');
});
test('decodeShareCode 对空码、格式、校验、解码、版本、内容、长度给出明确错误码', () => {
  assert.equal(core.decodeShareCode('').error, 'empty');
  assert.equal(core.decodeShareCode('   ').error, 'empty');
  assert.equal(core.decodeShareCode(null).error, 'empty');
  assert.equal(core.decodeShareCode('hello').error, 'format');
  assert.equal(core.decodeShareCode('RTX1.abc').error, 'format');
  assert.equal(core.decodeShareCode('RTX2.abc.0').error, 'format');
  assert.equal(core.decodeShareCode('RT2.abc').error, 'format');
  const code = core.encodeShareCode(CUSTOM_DRAFT);
  const [prefix, b64, sum] = code.split('.');
  const flipped = `${b64.slice(0, 4)}${b64[4] === 'A' ? 'B' : 'A'}${b64.slice(5)}`;
  assert.equal(core.decodeShareCode(`${prefix}.${flipped}.${sum}`).error, 'checksum');
  assert.equal(core.decodeShareCode(`${prefix}.${b64}.zzzz`).error, 'checksum');
  const pack = (bytes) => {
    const body = Buffer.from(deflateRaw(Uint8Array.from(bytes))).toString('base64url');
    const check = core.hashStr(body).toString(36).padStart(4, '0').slice(0, 4);
    return `RT2.${body}.${check}`;
  };
  // 校验和正确但内容不是 deflate 流 → decode
  const trash = Buffer.from('not-deflate-data').toString('base64url');
  const trashCheck = core.hashStr(trash).toString(36).padStart(4, '0').slice(0, 4);
  assert.equal(core.decodeShareCode(`RT2.${trash}.${trashCheck}`).error, 'decode');
  // 截断的合法流 → decode
  assert.equal(core.decodeShareCode(pack([2, 10])).error, 'decode');
  // 版本不符 → version
  assert.equal(core.decodeShareCode(pack([99])).error, 'version');
  // 没有任何星期 / 动作 → content
  assert.equal(core.decodeShareCode(pack([2, 1, 65, 0, 0, 0])).error, 'content');
  assert.equal(core.decodeShareCode(pack([2, 1, 65, 0, 0, 1, 0, 0])).error, 'content', '某天 0 个动作');
  // 超长分享码 → size
  const longCode = `${prefix}.${'A'.repeat(CUSTOM_LIMITS.shareText)}.abcd`;
  assert.equal(core.decodeShareCode(longCode).error, 'size');
  // 错误对象均带中文提示
  for (const bad of ['', 'x', code.slice(0, -1) + (code.endsWith('0') ? '1' : '0')]) {
    const r = core.decodeShareCode(bad);
    assert.equal(r.ok, false);
    assert.ok(r.message.length > 0);
  }
});
test('旧版 RTX1 分享码仍可导入并转换为按星期分组的周计划', () => {
  const payload = {
    v: 1,
    n: '旧版分享',
    d: '来自 v1.2',
    w: [1, 3],
    y: { mode: 'odd', weeks: 4, startDate: MON },
    x: { enabled: true, rounds: 4, rest: 30 },
    t: [{ n: '旧版俯卧撑', k: 'bodyweight', m: 'reps', s: 3, r: 12, e: 45, i: 'medium', f: 'auto' }],
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const code = `RTX1.${b64}.${core.hashStr(b64).toString(36)}`;
  const dec = core.decodeShareCode(code);
  assert.equal(dec.ok, true);
  assert.equal(dec.project.name, '旧版分享');
  assert.equal(dec.project.note, '来自 v1.2');
  assert.deepEqual(dec.project.days, [1, 3]);
  assert.deepEqual(Object.keys(dec.project.plan).sort(), ['1', '3']);
  assert.equal(dec.project.plan['1'].tasks[0].name, '旧版俯卧撑');
  assert.equal(dec.project.plan['1'].circuit.enabled, true);
  assert.equal(dec.project.plan['1'].circuit.rounds, 4);
  assert.equal(dec.project.plan['1'].circuit.rest, 30);
  assert.equal(dec.project.cycle.mode, 'odd');
  assert.equal(core.decodeShareCode(`RTX1.${b64}.wrong`).error, 'checksum');
  const v2b = Buffer.from(JSON.stringify({ ...payload, v: 2 }), 'utf8').toString('base64url');
  assert.equal(core.decodeShareCode(`RTX1.${v2b}.${core.hashStr(v2b).toString(36)}`).error, 'version');
});
test('importCustomFromCode 追加新项目、重名加后缀，并可继续编辑保存', () => {
  const s = makeState();
  const code = core.encodeShareCode(CUSTOM_DRAFT);
  const r1 = core.importCustomFromCode(s, code, ISO);
  assert.equal(r1.ok, true);
  assert.equal(s.customProjects.length, 1);
  assert.equal(r1.project.name, '宿舍哑铃增肌');
  assert.equal(r1.project.createdAt, ISO);
  assert.equal(r1.project.updatedAt, ISO);
  assert.equal(core.projectTotalTasks(r1.project), 15);
  assert.equal(dayTasks(r1.project, 1).length, CUSTOM_TASKS.length);
  const r2 = core.importCustomFromCode(s, code, ISO);
  assert.equal(r2.ok, true);
  assert.equal(r2.project.name, '宿舍哑铃增肌·2');
  assert.notEqual(r2.project.id, r1.project.id);
  const r3 = core.importCustomFromCode(s, code, ISO);
  assert.equal(r3.project.name, '宿舍哑铃增肌·3');
  assert.equal(new Set(s.customProjects.map((p) => p.id)).size, 3);
  assert.equal(s.customProjects.filter((p) => p.name === '宿舍哑铃增肌·2')[0].plan['1'].tasks[0].name, '哑铃卧推');
  // 导入后的项目沿用 id 继续编辑保存：改成只在周二训练
  const edited = core.saveCustomProject(s, { ...r2.project, name: '导入后改名', plan: { '2': r2.project.plan['1'] }, cycle: { mode: 'every', weeks: 4, startDate: MON } }, TUE, ISO);
  assert.equal(edited.project.id, r2.project.id);
  assert.equal(edited.project.days.join(','), '2');
  assert.equal(s.customProjects.find((p) => p.id === r2.project.id).name, '导入后改名');
  assert.equal(s.customProjects.length, 3);
  // 错误分享码不写入
  const bad = core.importCustomFromCode(s, code.slice(0, -1) + (code.endsWith('0') ? '1' : '0'), ISO);
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'checksum');
  assert.equal(s.customProjects.length, 3);
});
test('importCustomFromCode 达到项目上限时返回 limit', () => {
  const s = makeState();
  s.customProjects = Array.from({ length: CUSTOM_LIMITS.maxProjects }, (_, i) =>
    core.sanitizeCustomProject({ name: `P${i}`, days: [], tasks: [{ name: '深蹲' }] }),
  );
  const r = core.importCustomFromCode(s, core.encodeShareCode(CUSTOM_DRAFT), ISO);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'limit');
  assert.equal(s.customProjects.length, CUSTOM_LIMITS.maxProjects);
});

/* ---------------------------- 13. 违约处罚与结算 ---------------------------- */
group('13. 违约处罚与每日 06:00 结算');

test('penaltyForRewards 按 50% 向上取整，每项至少 1 点，忽略未知属性', () => {
  assert.equal(LATE_PENALTY_RATE, 0.5);
  assert.deepEqual(core.penaltyForRewards({ strength: 3, physique: 1, appearance: 2 }), { strength: 2, physique: 1, appearance: 1 });
  assert.deepEqual(core.penaltyForRewards({ endurance: 4, fake: 9, vitality: 0, flexibility: -2 }), { endurance: 2 });
  assert.deepEqual(core.penaltyForRewards({}), {});
  assert.deepEqual(core.penaltyForRewards(null), {});
});
test('penaltyPreview 只统计未完成的每日任务，不含加练', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const all = core.penaltyPreview(day);
  const expectDetail = {};
  let expectPoints = 0;
  for (const t of day.tasks) {
    const ded = core.penaltyForRewards(t.rewards);
    for (const [k, v] of Object.entries(ded)) expectDetail[k] = (expectDetail[k] || 0) + v;
    expectPoints += Object.values(ded).reduce((a, b) => a + b, 0);
  }
  assert.equal(all.remaining, day.tasks.length);
  assert.equal(all.points, expectPoints);
  assert.deepEqual(all.detail, expectDetail);
  assert.equal(all.tasks.length, day.tasks.length);
  assert.ok(all.tasks.every((t) => t.uid && t.name && t.points > 0));
  // 完成第一项后，该项不再计入
  core.completeTask(s, MON, day.tasks[0].uid, new Date(2026, 0, 5, 10, 0));
  const after = core.penaltyPreview(s.days[MON]);
  const firstDed = core.penaltyForRewards(day.tasks[0].rewards);
  assert.equal(after.points, expectPoints - Object.values(firstDed).reduce((a, b) => a + b, 0));
  assert.equal(after.remaining, all.remaining - 1);
  assert.ok(after.tasks.every((t) => t.uid !== day.tasks[0].uid));
  // 加练未完成不参与处罚
  const opts = core.getBonusOptions(s, MON);
  if (opts.length) {
    core.addBonusTask(s, MON, opts[0].exercise.id);
    assert.equal(core.penaltyPreview(s.days[MON]).remaining, after.remaining);
    assert.equal(core.penaltyPreview(s.days[MON]).points, after.points);
  }
});
test('settlePendingDays 全部完成：仅标记 settled，不扣属性，重复结算幂等', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  for (const t of core.dailyTasks(day)) core.completeTask(s, MON, t.uid, new Date(2026, 0, 5, 10, 0));
  const attrsBefore = { ...s.attrs };
  const r = core.settlePendingDays(s, TUE, ISO);
  assert.equal(r.settledDays, 1);
  assert.equal(r.from, MON);
  assert.equal(r.to, MON);
  assert.deepEqual(r.penalties, []);
  assert.equal(r.points, 0);
  assert.equal(r.planned, 0);
  assert.equal(s.days[MON].settled, true);
  assert.ok(s.days[MON].settledAt);
  assert.equal(s.days[MON].penalty, undefined);
  assert.deepEqual(s.attrs, attrsBefore);
  assert.equal(s.totals.penalties, 0);
  assert.equal(s.totals.penaltyPoints, 0);
  assert.equal(s.settledThrough, MON);
  // 再次结算不会重复处理
  const r2 = core.settlePendingDays(s, TUE, ISO);
  assert.equal(r2.settledDays, 0);
  assert.equal(r2.penalties.length, 0);
  assert.equal(s.settledThrough, MON);
});
test('settlePendingDays 未完成：按剩余任务扣属性，记录处罚、日志与统计', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  core.completeTask(s, MON, day.tasks[0].uid, new Date(2026, 0, 5, 10, 0));
  const preview = core.penaltyPreview(s.days[MON]);
  assert.ok(preview.points > 0);
  const attrsBefore = { ...s.attrs };
  const freeBefore = s.freePoints;
  const expBefore = s.exp;
  const r = core.settlePendingDays(s, TUE, ISO);
  assert.equal(r.settledDays, 1);
  assert.equal(r.penalties.length, 1);
  const pen = r.penalties[0];
  assert.equal(pen.date, MON);
  assert.equal(pen.total, day.tasks.length);
  assert.equal(pen.done, 1);
  assert.equal(pen.missing.length, preview.tasks.length);
  assert.equal(pen.planned, preview.points);
  assert.equal(pen.points, preview.points);
  assert.deepEqual(pen.detail, preview.detail);
  for (const k of ATTR_ORDER) assert.equal(s.attrs[k], attrsBefore[k] - (preview.detail[k] || 0));
  assert.equal(s.freePoints, freeBefore, '处罚不影响自由属性点');
  assert.equal(s.exp, expBefore, '处罚不扣经验');
  assert.equal(s.totals.penalties, 1);
  assert.equal(s.totals.penaltyPoints, preview.points);
  assert.equal(s.days[MON].settled, true);
  assert.equal(s.days[MON].penalty.points, preview.points);
  assert.equal(s.days[MON].penalty.planned, preview.points);
  assert.equal(s.days[MON].penalty.at, ISO);
  assert.equal(s.days[MON].penalty.tasks.length, preview.tasks.length);
  assert.equal(s.log[0].kind, 'punish');
  assert.match(s.log[0].text, /触发系统处罚/);
  assert.match(s.log[0].detail, /1\/4 项/);
  assert.equal(s.settledThrough, MON);
});
test('settlePendingDays 属性不足时扣到 0 为止，planned 与 points 区分', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const preview = core.penaltyPreview(day);
  assert.ok(preview.detail.strength > 0);
  for (const k of ATTR_ORDER) s.attrs[k] = k === 'strength' ? 1 : 0;
  const r = core.settlePendingDays(s, TUE, ISO);
  const pen = r.penalties[0];
  assert.equal(pen.planned, preview.points);
  assert.equal(pen.points, 1, '只有力量原本有 1 点，实际最多扣 1 点');
  assert.deepEqual(pen.detail, { strength: 1 });
  assert.equal(pen.missing.length, preview.tasks.length);
  assert.equal(s.attrs.strength, 0);
  for (const k of ATTR_ORDER) assert.ok(s.attrs[k] >= 0);
  assert.equal(s.totals.penalties, 1);
  assert.equal(s.totals.penaltyPoints, 1);
  assert.equal(r.points, 1);
  assert.equal(r.planned, preview.points);
  assert.match(s.log[0].detail, /力量 -1/);
});
test('settlePendingDays 兼容旧数据：settledThrough 缺失时不追溯处罚', () => {
  const s = makeState();
  core.ensureDay(s, MON);
  delete s.settledThrough;
  const attrsBefore = { ...s.attrs };
  const r = core.settlePendingDays(s, TUE, ISO);
  assert.equal(r.settledDays, 0);
  assert.deepEqual(r.penalties, []);
  assert.equal(s.settledThrough, MON);
  assert.deepEqual(s.attrs, attrsBefore);
  assert.equal(s.totals.penalties, 0);
  assert.equal(s.days[MON].settled, undefined);
});
test('settlePendingDays 补算多日：缺失日期自动生成课表并逐日结算', () => {
  const s = makeState();
  const r = core.settlePendingDays(s, THU, ISO);
  assert.equal(r.settledDays, 3);
  assert.equal(r.from, MON);
  assert.equal(r.to, WED);
  assert.equal(r.penalties.length, 3);
  assert.deepEqual(r.penalties.map((p) => p.date), [MON, TUE, WED]);
  for (const d of [MON, TUE, WED]) {
    assert.ok(s.days[d], `${d} 应自动生成课表`);
    assert.equal(s.days[d].settled, true);
    assert.ok(s.days[d].penalty);
    assert.equal(s.days[d].penalty.at, ISO);
  }
  assert.equal(s.settledThrough, WED);
  assert.equal(s.totals.penalties, 3);
  assert.equal(s.totals.penaltyPoints, r.points);
  assert.ok(r.points > 0 && r.points <= r.planned);
  assert.ok(ATTR_ORDER.every((k) => s.attrs[k] >= 0 && Number.isInteger(s.attrs[k])));
  assert.equal(s.log.filter((l) => l.kind === 'punish').length, 3);
  // 已结算到周三后，同一天再次调用不重复扣
  const r2 = core.settlePendingDays(s, THU, ISO);
  assert.equal(r2.settledDays, 0);
});

/* ------------------------- 14. 存储清洗（自定义 & 处罚） ------------------------- */
group('14. 存储清洗：自定义项目、任务快照与结算字段');

test('sanitizeState 保留 customProjects、settledThrough 与自定义课表来源', () => {
  const s = makeState();
  const saved = core.saveCustomProject(s, CUSTOM_DRAFT, MON, ISO);
  const clean = sanitizeState(JSON.parse(JSON.stringify(s)));
  assert.ok(clean);
  assert.equal(clean.settledThrough, s.settledThrough);
  assert.equal(clean.customProjects.length, 1);
  const p = clean.customProjects[0];
  assert.equal(p.id, saved.project.id);
  assert.equal(p.name, '宿舍哑铃增肌');
  assert.equal(p.note, '宿舍可完成，无需大型器械');
  assert.deepEqual(p.days, [1, 3, 5]);
  for (const wd of [1, 3, 5]) {
    assert.equal(dayTasks(p, wd).length, CUSTOM_TASKS.length);
    assert.ok(dayTasks(p, wd).every((t) => t.id && t.name));
  }
  const pIds = Object.values(p.plan).flatMap((e) => e.tasks.map((t) => t.id));
  assert.equal(new Set(pIds).size, pIds.length, '各天动作 id 全项目唯一');
  // 今日课表来源与自定义任务快照
  const day = clean.days[MON];
  assert.equal(day.source, 'custom');
  assert.equal(day.customProjectId, saved.project.id);
  assert.equal(day.customName, '宿舍哑铃增肌');
  assert.equal(day.manual, false);
  assert.equal(day.tasks.length, CUSTOM_TASKS.length);
  assert.ok(day.tasks.every((t) => t.origin === 'custom' && t.kind && Array.isArray(t.cues) && t.projectId === saved.project.id));
  const bench = day.tasks.find((t) => t.name === '哑铃卧推');
  assert.equal(bench.kind, 'equipment');
  assert.equal(bench.category, 'strength');
  assert.equal(bench.sets, 4);
  assert.equal(bench.reps, 12);
  assert.equal(bench.rest, 60);
  assert.equal(bench.equipment, '哑铃');
  assert.equal(bench.load, '2×8kg');
  assert.equal(bench.target, '胸');
  assert.equal(bench.intensity, 'high');
  assert.equal(bench.focus, 'strength');
  assert.deepEqual(bench.cues, ['手肘约 45°', '下放至胸侧']);
  assert.equal(bench.targetText, '4 组 × 12 次');
  const run = day.tasks.find((t) => t.name === '户外慢跑');
  assert.equal(run.mode, 'duration');
  assert.equal(run.minutes, 15);
  assert.equal(run.sets, null);
  assert.equal(run.reps, null);
  const single = day.tasks.find((t) => t.name === '单腿硬拉');
  assert.equal(single.perSide, true);
  assert.equal(single.targetText, '3 组 × 10 次/侧');
  // 清洗后数据可再次通过
  assert.ok(sanitizeState(JSON.parse(JSON.stringify(clean))));
});
test('sanitizeState 丢弃非法自定义任务 / 项目并清洗处罚记录', () => {
  const s = makeState();
  core.saveCustomProject(s, CUSTOM_DRAFT, MON, ISO);
  const raw = JSON.parse(JSON.stringify(s));
  raw.customProjects.push({ name: '', tasks: [{ name: 'x' }] });
  raw.customProjects.push({ name: '空任务', tasks: [] });
  raw.customProjects.push({ name: '混合项目', tasks: [{ name: '' }, { name: '好任务', kind: 'hack', sets: 9999 }] });
  raw.customProjects[0].plan['1'].tasks.push(
    { name: '非法任务' + 'x'.repeat(30), kind: 'bodyweight', mode: 'weird', sets: 'abc', reps: 9999, rest: -5 },
    null,
    'junk',
  );
  raw.days[MON].tasks.push({ origin: 'custom', name: '', exerciseId: 'bad' });
  raw.days[MON].tasks.push({
    origin: 'custom',
    uid: 'dirty_one',
    name: '脏任务',
    mode: 'hold',
    sets: 2,
    secs: 9999,
    rest: 0,
    rewards: { strength: 999, hack: 5 },
    done: true,
    setsDone: 99,
  });
  raw.days[MON].settled = true;
  raw.days[MON].settledAt = 'bad-date';
  raw.days[MON].penalty = {
    at: 'bad-date',
    planned: -5,
    points: '7',
    detail: { strength: 3, fake: 2, physique: -1 },
    tasks: [{ name: '深蹲', points: 2 }, { name: '', points: 9 }, null],
  };
  raw.totals.penalties = '2';
  raw.totals.penaltyPoints = 7.9;
  raw.settledThrough = 'bad-date';
  const c = sanitizeState(raw);
  assert.ok(c);
  assert.equal(c.settledThrough, null);
  // 只有合法项目被保留
  assert.equal(c.customProjects.length, 2);
  assert.equal(c.customProjects[0].name, '宿舍哑铃增肌');
  const mixed = c.customProjects[1];
  assert.equal(mixed.name, '混合项目');
  const mixedTasks = core.projectManualConfig(mixed).tasks;
  assert.equal(mixedTasks.length, 1);
  assert.equal(mixedTasks[0].name, '好任务');
  assert.equal(mixedTasks[0].kind, 'bodyweight');
  assert.equal(mixedTasks[0].sets, CUSTOM_LIMITS.setsMax);
  // 第一个项目追加的脏任务被清洗或丢弃（只影响周一）
  const firstP = c.customProjects[0];
  assert.equal(dayTasks(firstP, 1).length, CUSTOM_TASKS.length + 1);
  assert.equal(dayTasks(firstP, 3).length, CUSTOM_TASKS.length);
  const fixed = dayTasks(firstP, 1).at(-1);
  assert.equal(Array.from(fixed.name).length, CUSTOM_LIMITS.taskName);
  assert.equal(fixed.mode, 'reps');
  assert.equal(fixed.sets, 3);
  assert.equal(fixed.reps, CUSTOM_LIMITS.repsMax);
  assert.equal(fixed.rest, CUSTOM_LIMITS.restMin);
  // 今日课表中的自定义任务
  const day = c.days[MON];
  assert.ok(day.tasks.every((t) => t.name));
  assert.ok(day.tasks.some((t) => t.name === '脏任务'));
  const dirty = day.tasks.find((t) => t.name === '脏任务');
  assert.equal(dirty.origin, 'custom');
  assert.equal(dirty.mode, 'hold');
  assert.equal(dirty.secs, CUSTOM_LIMITS.secsMax);
  assert.equal(dirty.rest, CUSTOM_LIMITS.restMin);
  assert.equal(dirty.done, true);
  assert.equal(dirty.setsDone, 2);
  assert.deepEqual(dirty.rewards, { strength: 99 });
  assert.equal(day.settled, true);
  assert.equal(day.settledAt, undefined, '非法结算时间应被丢弃');
  assert.equal(day.penalty.points, 7);
  assert.equal(day.penalty.planned, 0);
  assert.deepEqual(day.penalty.detail, { strength: 3 });
  assert.deepEqual(day.penalty.tasks, [{ name: '深蹲', points: 2 }]);
  assert.ok(!Number.isNaN(new Date(day.penalty.at).getTime()));
  assert.equal(c.totals.penalties, 2);
  assert.equal(c.totals.penaltyPoints, 8, '小数四舍五入');
});
test('sanitizeState 清洗自定义任务的时长与每侧字段：计时模式忽略组数 / 每侧', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const raw = JSON.parse(JSON.stringify(s));
  raw.days[MON] = {
    ...raw.days[MON],
    tasks: [
      {
        origin: 'custom',
        uid: 'run_1',
        name: '慢跑',
        kind: 'cardio',
        mode: 'duration',
        minutes: 9999,
        sets: 8,
        reps: 20,
        secs: 30,
        rest: 300,
        perSide: true,
        elapsedMs: 999999999,
        done: false,
        bonus: false,
      },
      {
        origin: 'custom',
        uid: 'run_2',
        name: '静蹲',
        kind: 'stretch',
        mode: 'hold',
        secs: 9999,
        perSide: true,
        done: true,
        setsDone: 999,
      },
    ],
  };
  const c = sanitizeState(raw);
  const [run, hold] = c.days[MON].tasks;
  assert.equal(run.origin, 'custom');
  assert.equal(run.mode, 'duration');
  assert.equal(run.minutes, CUSTOM_LIMITS.minutesMax);
  assert.equal(run.sets, null);
  assert.equal(run.reps, null);
  assert.equal(run.secs, null);
  assert.equal(run.rest, 30);
  assert.equal(run.perSide, false);
  assert.equal(run.elapsedMs, CUSTOM_LIMITS.minutesMax * 60000);
  assert.equal(run.exp, 120);
  assert.ok(Object.keys(run.rewards).length > 0);
  assert.equal(hold.origin, 'custom');
  assert.equal(hold.mode, 'hold');
  assert.equal(hold.secs, CUSTOM_LIMITS.secsMax);
  assert.equal(hold.perSide, false);
  assert.equal(hold.done, true);
  assert.equal(hold.sets, 3, '缺少组数时回退默认 3 组');
  assert.equal(hold.setsDone, 3, '已完成且组数越界时收敛到总组数');
  assert.equal(day.tasks.length > 0, true);
});

/* ==========================================================================
   v1.2.0 · 人格 / 终端 / 契约 / 奇遇 / 商店 / 支线 / 图鉴 / 数据面板 / 周期排期
   ========================================================================== */

function finishDay(state, d, hour = 9) {
  const day = core.ensureDay(state, d);
  for (const t of core.dailyTasks(day)) {
    core.completeTask(state, d, t.uid, new Date(`${d}T${String(hour).padStart(2, '0')}:00:00`));
  }
  return day;
}

group('15. 系统人格与公告终端');

test('voice 按人格返回对应文案并替换占位符', () => {
  const s = makeState();
  assert.equal(s.settings.persona, 'calm');
  const calm = core.voice(s, 'ready', { refresh: '06:00', name: '测试者' });
  assert.ok(calm.includes('06:00'));
  assert.ok(calm.includes('完美日宝箱'));
  s.settings.persona = 'sharp';
  const sharp = core.voice(s, 'ready', { refresh: '06:00', name: '测试者' });
  assert.notEqual(sharp, calm);
  assert.ok(sharp.includes('06:00'));
  s.settings.persona = 'gentle';
  assert.ok(core.voice(s, 'penaltyBtn').includes('重新出发'));
  // 未知人格回退冷静机械；未知 key 返回空串
  s.settings.persona = 'not-exist';
  assert.equal(core.voice(s, 'done'), core.voice(makeState(), 'done'));
  assert.equal(core.voice(s, 'not-a-key'), '');
});

test('pushAnnouncement 自动编号、倒序、未读计数与全部已读', () => {
  const s = makeState();
  assert.equal(core.unreadAnnouncements(s), 0);
  const a1 = core.pushAnnouncement(s, { kind: 'system', title: '系统启动', text: '第一条公告' });
  const a2 = core.pushAnnouncement(s, { kind: 'task', title: '任务发布', text: '第二条公告' });
  assert.equal(a1.seq, 1);
  assert.equal(a2.seq, 2);
  assert.equal(core.announceCode(1), 'ANN-0001');
  assert.equal(core.announceCode(42), 'ANN-0042');
  assert.equal(s.announcements[0].seq, 2, '新公告排在最前');
  assert.equal(core.unreadAnnouncements(s), 2);
  core.markAnnouncementsRead(s);
  assert.equal(core.unreadAnnouncements(s), 0);
  // 超过 60 条时截断，但序号继续递增
  for (let i = 0; i < 65; i++) core.pushAnnouncement(s, { kind: 'system', title: `#${i}`, text: 'x' });
  assert.equal(s.announcements.length, 60);
  assert.equal(s.announceSeq, 67);
  assert.equal(core.unreadAnnouncements(s), 60);
  // 文本清洗与截断
  const long = core.pushAnnouncement(s, { kind: 'unknown-kind', title: 't'.repeat(80), text: 'x'.repeat(400) });
  assert.equal(long.kind, 'system');
  assert.equal(Array.from(long.title).length, 36);
  assert.equal(Array.from(long.text).length, 150);
});

group('16. 连续契约');

test('signContract 校验与初始化：7 日契约字段与公告', () => {
  const s = makeState();
  assert.equal(core.signContract(s, 5, MON).error, 'invalid');
  const res = core.signContract(s, 7, MON, new Date(`${MON}T08:00:00`).toISOString());
  assert.equal(res.ok, true);
  const c = s.contract;
  assert.equal(c.days, 7);
  assert.equal(c.name, '七日契约');
  assert.equal(c.status, 'active');
  assert.equal(c.startedAt, MON);
  assert.equal(c.endsAt, SUN);
  assert.deepEqual(c.done, []);
  assert.equal(core.activeContract(s).id, c.id);
  assert.ok(s.announcements.some((a) => a.kind === 'contract' && a.title.includes('七日契约')));
  assert.equal(core.signContract(s, 30, MON).error, 'active', '进行中不可重复签订');
});

test('契约全清推进：连续 7 天全清后达成并发放称号与奖励', () => {
  const s = makeState();
  s.freePoints = 0;
  const beforeExp = s.exp;
  core.signContract(s, 7, MON, new Date(`${MON}T06:30:00`).toISOString());
  for (const d of [MON, TUE, WED, THU, FRI, SAT, SUN]) {
    finishDay(s, d);
    assert.ok(s.contract.done.includes(d), `${d} 应计入履约`);
  }
  assert.equal(s.contract.status, 'done');
  assert.equal(s.contract.done.length, 7);
  assert.equal(s.titles.includes('week_keeper'), true);
  assert.equal(s.totals.contractsDone, 1);
  assert.equal(core.activeContract(s), null, '达成后不再进行中');
  assert.ok(s.freePoints >= 3, '应获得契约自由点奖励');
  assert.ok(s.exp >= beforeExp + 120, '应获得契约经验奖励');
  assert.ok(s.announcements.some((a) => a.kind === 'contract' && a.title.includes('达成')));
  // 可再次签订
  const again = core.signContract(s, 30, SUN);
  assert.equal(again.ok, true);
});

test('契约断签 → 补签窗口 → 消耗自由属性点补签', () => {
  const s = makeState();
  core.signContract(s, 7, MON);
  const day = core.ensureDay(s, MON);
  // 只完成部分每日任务 → 未全清
  const first = core.dailyTasks(day)[0];
  core.completeTask(s, MON, first.uid, new Date(`${MON}T09:00:00`));
  s.settledThrough = core.addDays(MON, -1);
  s.freePoints = 3;
  const settled = core.settlePendingDays(s, TUE, new Date(`${TUE}T06:00:00`).toISOString());
  assert.equal(s.contract.status, 'broken');
  assert.equal(s.contract.brokenAt, MON);
  assert.equal(s.contract.makeup.date, MON);
  assert.equal(s.contract.makeup.pointsCost, 3);
  assert.ok(settled.contractEvents.some((e) => e.type === 'broken'));
  const makeupTask = core.ensureDay(s, TUE).tasks.find((t) => t.makeup);
  assert.ok(makeupTask, '应在补签日加入补签训练任务');
  assert.equal(s.contract.makeup.taskUid, makeupTask.uid);
  assert.equal(core.signContract(s, 7, TUE).error, 'broken', '待补签时不可签新契约');
  // 消耗自由点补签
  const res = core.usePointsForMakeup(s, TUE);
  assert.equal(res.ok, true);
  assert.equal(res.cost, 3);
  assert.equal(s.freePoints, 0);
  assert.equal(s.contract.status, 'active');
  assert.ok(s.contract.done.includes(MON));
  assert.equal(core.ensureDay(s, TUE).tasks.some((t) => t.makeup), false, '补签后移除补签训练');
  assert.equal(core.usePointsForMakeup(s, TUE).error, 'none', '没有待补签时拒绝');
});

test('契约断签 → 补签训练：完成训练任务后自动修复契约', () => {
  const s = makeState();
  core.signContract(s, 7, MON);
  core.ensureDay(s, MON); // 一项未完成
  s.settledThrough = core.addDays(MON, -1);
  core.settlePendingDays(s, TUE, new Date(`${TUE}T06:00:00`).toISOString());
  assert.equal(s.contract.status, 'broken');
  const uid = s.contract.makeup.taskUid;
  const task = core.ensureDay(s, TUE).tasks.find((t) => t.uid === uid);
  assert.equal(task.makeup, true);
  assert.equal(task.bonus, true);
  const r = core.completeTask(s, TUE, uid, new Date(`${TUE}T10:00:00`));
  assert.equal(r.contractRepaired, true);
  assert.equal(s.contract.status, 'active');
  assert.ok(s.contract.done.includes(MON));
  assert.equal(core.activeContract(s).status, 'active');
});

test('契约补签超时失效、主动放弃与重新签订', () => {
  const s = makeState();
  core.signContract(s, 7, MON);
  core.ensureDay(s, MON);
  s.settledThrough = core.addDays(MON, -1);
  core.settlePendingDays(s, TUE, new Date(`${TUE}T06:00:00`).toISOString());
  assert.equal(s.contract.status, 'broken');
  // 到达 mustResolveBy（WED）仍处于 broken → 失效
  const ev = core.contractOnSettledDay(s, TUE, false, WED, new Date(`${WED}T06:00:00`).toISOString());
  assert.equal(ev.type, 'failed');
  assert.equal(s.contract.status, 'failed');
  assert.equal(s.contract.makeup, null);
  assert.equal(core.activeContract(s), null);
  // 重新签订后主动放弃
  assert.equal(core.signContract(s, 7, WED).ok, true);
  const ab = core.abandonContract(s, new Date(`${WED}T08:00:00`).toISOString());
  assert.equal(ab.ok, true);
  assert.equal(s.contract.status, 'failed');
  assert.equal(s.contract.failedAtDate, 'abandoned');
  assert.equal(core.abandonContract(s).error, 'none');
});

test('签订当天已完成全部每日任务时直接计入第 1 天', () => {
  const s = makeState();
  finishDay(s, MON);
  const res = core.signContract(s, 7, MON);
  assert.equal(res.ok, true);
  assert.deepEqual(s.contract.done, [MON]);
  // 完成契约最后一天时直接达成
  const s2 = makeState();
  core.signContract(s2, 7, MON);
  for (const d of [MON, TUE, WED, THU, FRI, SAT]) finishDay(s2, d);
  assert.equal(s2.contract.status, 'active');
  assert.equal(s2.contract.done.length, 6);
  const day = core.ensureDay(s2, SUN);
  const tasks = core.dailyTasks(day);
  for (const t of tasks) core.completeTask(s2, SUN, t.uid, new Date(`${SUN}T09:00:00`));
  assert.equal(s2.contract.status, 'done');
});

group('17. 每日奇遇');

test('ensureDailyEvent 强制类型：补给生成、单日幂等与领取', () => {
  const s = makeState();
  const ev = core.ensureDailyEvent(s, MON, new Date(`${MON}T06:05:00`), { forceType: 'supply' });
  assert.ok(ev);
  assert.equal(ev.type, 'supply');
  assert.equal(ev.status, 'active');
  assert.equal(ev.date, MON);
  assert.ok(ev.reward.exp >= 20 && ev.reward.exp <= 40);
  const annCount = s.announcements.length;
  assert.ok(annCount >= 1);
  // 同一天再次调用不会重复生成或重复公告
  const again = core.ensureDailyEvent(s, MON, new Date(`${MON}T08:00:00`), { forceType: 'trial' });
  assert.equal(again.id, ev.id);
  assert.equal(s.announcements.length, annCount);
  const expBefore = s.exp;
  const fpBefore = s.freePoints;
  const res = core.claimDailyEvent(s, MON, new Date(`${MON}T09:00:00`).toISOString());
  assert.equal(res.ok, true);
  assert.equal(s.exp, expBefore + ev.reward.exp);
  assert.equal(s.freePoints, fpBefore + ev.reward.freePoints);
  assert.equal(core.claimDailyEvent(s, MON).error, 'done');
  // 关闭奇遇
  const s2 = makeState();
  assert.equal(core.ensureDailyEvent(s2, MON, new Date(), { enabled: false }), null);
  assert.equal(core.claimDailyEvent(s2, MON).error, 'none');
});

test('ensureDailyEvent 隐藏试炼：接受后进入今日加练，完成发放额外奖励', () => {
  const s = makeState();
  const ev = core.ensureDailyEvent(s, MON, new Date(`${MON}T06:05:00`), { forceType: 'trial', forceExercise: 'burpee' });
  assert.equal(ev.type, 'trial');
  assert.equal(ev.status, 'active');
  assert.equal(ev.exerciseId, 'burpee');
  assert.equal(ev.reward.freePoints, 1);
  const uid = ev.taskUid;
  assert.equal(uid, `trial_${MON}`);
  const acc = core.acceptTrial(s, MON, new Date(`${MON}T08:00:00`).toISOString());
  assert.equal(acc.ok, true);
  assert.equal(ev.status, 'accepted');
  const task = core.ensureDay(s, MON).tasks.find((t) => t.uid === uid);
  assert.ok(task);
  assert.equal(task.trial, true);
  assert.equal(task.bonus, true);
  assert.equal(core.acceptTrial(s, MON).error, 'done');
  const before = { exp: s.exp, fp: s.freePoints };
  const r = core.completeTask(s, MON, uid, new Date(`${MON}T09:00:00`));
  assert.ok(r.trialReward);
  assert.equal(r.trialReward.exp, ev.reward.exp);
  assert.equal(r.trialReward.freePoints, ev.reward.freePoints);
  assert.equal(s.exp, before.exp + r.exp + ev.reward.exp);
  assert.equal(s.freePoints, before.fp + ev.reward.freePoints + r.levelFreePoints);
  assert.equal(s.totals.trials, 1);
  assert.equal(ev.status, 'done');
  // 试炼不占用普通加练次数
  const bonusOpt = core.getBonusOptions(s, MON)[0];
  assert.equal(core.addBonusTask(s, MON, bonusOpt.exercise.id).task.bonus, true);
});

test('ensureDailyEvent 状态增益：完成任务经验 ×1.2，结算后过期', () => {
  const s = makeState();
  const ev = core.ensureDailyEvent(s, MON, new Date(`${MON}T06:05:00`), { forceType: 'buff' });
  assert.equal(ev.type, 'buff');
  assert.equal(ev.mul, 1.2);
  const day = core.ensureDay(s, MON);
  const task = core.dailyTasks(day)[0];
  const r = core.completeTask(s, MON, task.uid, new Date(`${MON}T09:00:00`));
  assert.equal(r.eventBoost, 1.2);
  assert.equal(r.baseExp, task.exp);
  assert.equal(r.exp, Math.round(task.exp * 1.2));
  // 结算后增益过期
  s.settledThrough = core.addDays(MON, -1);
  core.settlePendingDays(s, TUE, new Date(`${TUE}T06:00:00`).toISOString());
  assert.equal(ev.status, 'expired');
});

test('ensureDailyEvent 未传 forceType 时按日期确定性生成（相同档案同一天结果一致）', () => {
  const s1 = makeState();
  const s2 = makeState();
  s2.createdAt = s1.createdAt;
  const e1 = core.ensureDailyEvent(s1, MON, new Date(`${MON}T06:10:00`));
  const e2 = core.ensureDailyEvent(s2, MON, new Date(`${MON}T06:10:00`));
  if (!e1) assert.equal(e2, null);
  else {
    assert.equal(e2.type, e1.type);
    assert.equal(e2.id, e1.id);
    assert.equal(e2.title, e1.title);
  }
});

group('18. 系统商店与道具');

test('buyShopItem 称号：余额校验、条件校验、兑换与装备/卸下', () => {
  const s = makeState();
  assert.equal(core.buyShopItem(s, 'missing').error, 'missing');
  assert.equal(core.buyShopItem(s, 'title_dawn').error, 'points');
  s.freePoints = 2;
  const res = core.buyShopItem(s, 'title_dawn', new Date().toISOString());
  assert.equal(res.ok, true);
  assert.equal(s.freePoints, 0);
  assert.equal(core.hasTitle(s, 'dawn'), true);
  assert.equal(s.totals.shopPurchases, 1);
  assert.equal(core.buyShopItem(s, 'title_dawn').error, 'owned');
  // 条件未达成
  s.freePoints = 10;
  assert.equal(core.titleRequirementMet(s, 'iron'), false);
  assert.equal(core.buyShopItem(s, 'title_iron').error, 'locked');
  s.streak.best = 7;
  assert.equal(core.titleRequirementMet(s, 'iron'), true);
  assert.equal(core.buyShopItem(s, 'title_iron').ok, true);
  assert.equal(s.freePoints, 6);
  // 装备与卸下
  assert.equal(core.equipTitle(s, 'dawn').ok, true);
  assert.equal(core.equippedTitleInfo(s).name, '破晓行者');
  assert.equal(core.equipTitle(s, 'not-owned').error, 'missing');
  assert.equal(core.equipTitle(s, null).ok, true);
  assert.equal(core.equippedTitleInfo(s), null);
  assert.ok(s.announcements.some((a) => a.kind === 'shop'));
});

test('免罚护符：结算时完全豁免并消耗', () => {
  const s = makeState();
  s.inventory.charm = 1;
  core.ensureDay(s, MON); // 一项未完成
  s.settledThrough = core.addDays(MON, -1);
  const attrsBefore = { ...s.attrs };
  const res = core.settlePendingDays(s, TUE, new Date(`${TUE}T06:00:00`).toISOString());
  assert.equal(res.penalties.length, 1);
  assert.equal(res.penalties[0].item, 'charm');
  assert.equal(res.penalties[0].shielded, true);
  assert.equal(res.penalties[0].points, 0);
  assert.ok(res.penalties[0].planned > 0);
  assert.deepEqual(s.attrs, attrsBefore, '护符生效不扣属性');
  assert.equal(s.inventory.charm, 0);
  assert.equal(res.itemsUsed[0].item, 'charm');
  assert.equal(s.days[MON].penalty.item, 'charm');
  assert.equal(s.totals.penaltyPoints, 0);
});

test('恢复药剂：结算时扣除减半并消耗；无道具时正常全额扣除', () => {
  const s = makeState();
  s.inventory.potion = 1;
  const preview = core.penaltyPreview(core.ensureDay(s, MON));
  const expected = Object.values(preview.detail).reduce((n, v) => n + Math.max(1, Math.ceil(v * 0.5)), 0);
  s.settledThrough = core.addDays(MON, -1);
  const res = core.settlePendingDays(s, TUE, new Date(`${TUE}T06:00:00`).toISOString());
  const p = res.penalties[0];
  assert.equal(p.item, 'potion');
  assert.equal(p.shielded, false);
  assert.equal(s.inventory.potion, 0);
  assert.equal(p.points, expected, `药剂生效后每项属性减半（应扣 ${p.planned}，实扣 ${p.points}）`);
  assert.ok(p.points < p.planned);
  assert.equal(s.days[MON].penalty.item, 'potion');
});

test('双倍经验卡：完成任务时经验 ×2 并自动消耗', () => {
  const s = makeState();
  s.freePoints = 2;
  assert.equal(core.buyShopItem(s, 'double_exp').ok, true);
  assert.equal(s.inventory.double_exp, 1);
  const day = core.ensureDay(s, MON);
  const task = core.dailyTasks(day)[0];
  const r = core.completeTask(s, MON, task.uid, new Date(`${MON}T09:00:00`));
  assert.equal(r.doubleExp, true);
  assert.equal(r.exp, task.exp * 2);
  assert.equal(s.inventory.double_exp, 0);
  const task2 = core.dailyTasks(day).find((t) => !t.done);
  const r2 = core.completeTask(s, MON, task2.uid, new Date(`${MON}T09:30:00`));
  assert.equal(r2.doubleExp, false);
  assert.equal(r2.exp, task2.exp);
});

group('19. 支线任务与动作图鉴');

test('questList / claimSideQuest：未完成不可领，完成后发奖且仅可领一次', () => {
  const s = makeState();
  const list = core.questList(s);
  assert.equal(list.length >= 8, true);
  assert.ok(list.every((q) => q.value === 0 && !q.done && !q.claimed));
  assert.equal(core.claimSideQuest(s, 'sq_clear_3').error, 'incomplete');
  assert.equal(core.claimSideQuest(s, 'nope').error, 'missing');
  s.totals.clears = 3;
  const q = core.questList(s).find((x) => x.id === 'sq_clear_3');
  assert.equal(q.done, true);
  assert.equal(q.value, 3);
  const beforeExp = s.exp;
  const beforeFp = s.freePoints;
  const res = core.claimSideQuest(s, 'sq_clear_3', new Date().toISOString());
  assert.equal(res.ok, true);
  assert.equal(s.exp, beforeExp + q.reward.exp);
  assert.equal(s.freePoints, beforeFp + q.reward.freePoints);
  assert.equal(s.quests.claimed.sq_clear_3 != null, true);
  assert.equal(core.claimSideQuest(s, 'sq_clear_3').error, 'claimed');
  assert.ok(s.announcements.some((a) => a.kind === 'quest'));
});

test('sideQuestStats 与支线进度统计（自定义 / 有氧 / 拉伸 / 试炼 / 图鉴）', () => {
  const s = makeState();
  const day = core.ensureDay(s, MON);
  const t = core.dailyTasks(day)[0];
  core.completeTask(s, MON, t.uid, new Date(`${MON}T09:00:00`));
  const stats = core.sideQuestStats(s);
  assert.ok(stats.codex >= 1);
  assert.ok(stats.minutes >= t.estMin);
  assert.equal(stats.clears, 0);
  assert.equal(stats.trials, 0);
});

test('codexList：完成动作后点亮图鉴并累计次数', () => {
  const s = makeState();
  const all0 = core.codexList(s);
  assert.equal(all0.length, EXERCISES.length);
  assert.ok(all0.every((x) => !x.unlocked && x.doneCount === 0));
  const day = core.ensureDay(s, MON);
  const t = core.dailyTasks(day)[0];
  core.completeTask(s, MON, t.uid, new Date(`${MON}T09:00:00`));
  const after = core.codexList(s);
  const hit = after.find((x) => x.id === t.exerciseId);
  assert.equal(hit.unlocked, true);
  assert.equal(hit.doneCount, 1);
  assert.ok(hit.lastDoneAt);
  assert.ok(Array.isArray(hit.cues) && hit.cues.length > 0);
});

group('20. 模板市场与自定义增强');

test('importTemplate：导入生成新 id、重名加后缀、上限拒绝', () => {
  const s = makeState();
  const res = core.importTemplate(s, 'tpl_dorm_dumbbell', new Date().toISOString());
  assert.equal(res.ok, true);
  assert.equal(s.customProjects.length, 1);
  const p = res.project;
  assert.equal(p.name, '宿舍哑铃增肌');
  assert.equal(core.projectTotalTasks(p), 12);
  assert.deepEqual(p.days, [1, 3, 5]);
  for (const wd of [1, 3, 5]) {
    assert.equal(dayTasks(p, wd).length, 4);
    assert.ok(dayTasks(p, wd).every((t) => t.id && !t.id.startsWith('tpl')));
  }
  assert.equal(core.importTemplate(s, 'missing').ok, false);
  const res2 = core.importTemplate(s, 'tpl_dorm_dumbbell', new Date().toISOString());
  assert.equal(res2.ok, true);
  assert.notEqual(res2.project.name, p.name, '重名应加后缀');
  assert.equal(res2.project.id === p.id, false);
  // 循环训练模板：循环参数写入每一天
  const res3 = core.importTemplate(s, 'tpl_core_circuit', new Date().toISOString());
  assert.equal(res3.ok, true);
  assert.deepEqual(res3.project.days, [2, 4]);
  for (const wd of [2, 4]) {
    const circuit = core.projectDayConfig(res3.project, wd).circuit;
    assert.equal(circuit.enabled, true);
    assert.ok(circuit.rounds >= 2);
  }
  // 达到项目数上限
  s.customProjects = Array.from({ length: CUSTOM_LIMITS.maxProjects }, (_, i) => ({ ...p, id: `cp_x_${i}` }));
  const limit = core.importTemplate(s, 'tpl_morning_run');
  assert.equal(limit.ok, false);
  assert.equal(limit.error, 'limit');
});

test('周期排期：projectActiveOnDate 单周 / 双周 / 循环 N 周与 findScheduledProject 按日期过滤', () => {
  const base = { id: 'cp_cycle', name: '周期项目', days: [1], tasks: [{ ...core.defaultCustomTask('bodyweight'), name: '周期俯卧撑' }], updatedAt: '2026-01-01T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z' };
  const odd = { ...base, cycle: { mode: 'odd', weeks: 4, startDate: MON } };
  assert.equal(core.projectActiveOnDate(odd, MON), true, '第 1 周（单周）生效');
  assert.equal(core.projectActiveOnDate(odd, core.addDays(MON, 7)), false, '第 2 周不生效');
  assert.equal(core.projectActiveOnDate(odd, core.addDays(MON, 14)), true, '第 3 周生效');
  const even = { ...base, cycle: { mode: 'even', weeks: 4, startDate: MON } };
  assert.equal(core.projectActiveOnDate(even, MON), false);
  assert.equal(core.projectActiveOnDate(even, core.addDays(MON, 7)), true);
  const cyc = { ...base, cycle: { mode: 'cycle', weeks: 2, startDate: MON } };
  assert.equal(core.projectActiveOnDate(cyc, MON), true);
  assert.equal(core.projectActiveOnDate(cyc, core.addDays(MON, 7)), false);
  assert.equal(core.projectActiveOnDate(cyc, core.addDays(MON, 14)), true);
  // findScheduledProject 需要传日期才能按周期过滤
  assert.equal(core.findScheduledProject([odd], 1, MON).id, 'cp_cycle');
  assert.equal(core.findScheduledProject([odd], 1, core.addDays(MON, 7)), null);
  assert.equal(core.findScheduledProject([odd], 1).id, 'cp_cycle', '未传日期按星期匹配');
  // 生成日计划时也遵循周期
  const s = makeState();
  s.customProjects = [core.sanitizeCustomProject(odd, { nowIso: new Date().toISOString() })];
  assert.ok(s.customProjects[0]);
  const planOff = core.generateDayPlan(core.addDays(MON, 7), s.user, s.customProjects);
  assert.notEqual(planOff.source, 'custom');
  const planOn = core.generateDayPlan(MON, s.user, s.customProjects);
  assert.equal(planOn.source, 'custom');
});

test('次数递变：customRepsList 递减 / 递增 / 恒定与 targetText', () => {
  const drop = { ...core.defaultCustomTask('bodyweight'), mode: 'reps', sets: 4, reps: 12, progression: 'drop', name: '递减测试' };
  const list = core.customRepsList(drop);
  assert.deepEqual(list, [12, 10, 8, 6]);
  const climb = { ...drop, progression: 'climb' };
  assert.deepEqual(core.customRepsList(climb), [6, 8, 10, 12]);
  const flat = { ...drop, progression: 'flat' };
  assert.deepEqual(core.customRepsList(flat), [12, 12, 12, 12]);
  const pv = core.customTaskPreview(drop, 'beginner');
  assert.equal(pv.targetText, '4 组 × 12/10/8/6 次');
  assert.deepEqual(pv.repsList, [12, 10, 8, 6]);
  const task = core.buildCustomTask(drop, makeState().user);
  assert.deepEqual(task.repsList, [12, 10, 8, 6]);
  assert.equal(task.progression, 'drop');
  // 非法 / 缺省值回退恒定
  const bad = core.sanitizeCustomTask({ ...drop, progression: 'weird' });
  assert.equal(bad.progression, 'flat');
});

test('循环训练：effectiveCustomTaskDef 覆盖组数与休息并写入任务字段', () => {
  const project = {
    id: 'cp_cir',
    name: '循环项目',
    days: [1],
    tasks: [
      { ...core.defaultCustomTask('bodyweight'), name: '俯卧撑', mode: 'reps', sets: 3, reps: 10, rest: 45 },
      { ...core.defaultCustomTask('bodyweight'), name: '深蹲', mode: 'reps', sets: 3, reps: 15, rest: 45 },
    ],
    circuit: { enabled: true, rounds: 4, rest: 30 },
    cycle: { mode: 'every', weeks: 4, startDate: MON },
  };
  const eff = core.effectiveCustomTaskDef(project.tasks[0], project);
  assert.equal(eff.sets, 4);
  assert.equal(eff.rest, 30);
  const s = makeState();
  const clean = core.sanitizeCustomProject(project, { nowIso: new Date().toISOString() });
  const plan = core.generateDayPlan(MON, s.user, [clean]);
  assert.equal(plan.source, 'custom');
  assert.equal(plan.tasks.length, 2);
  const [a, b] = plan.tasks;
  assert.equal(a.sets, 4);
  assert.equal(a.rest, 30);
  assert.equal(a.supersetId, undefined, '循环训练不生成超级组');
  assert.equal(a.circuitId, clean.id);
  assert.equal(a.circuitRounds, 4);
  assert.equal(a.circuitRest, 30);
  assert.equal(a.circuitStation, 1);
  assert.equal(a.circuitSize, 2);
  assert.equal(a.circuitNextUid, b.uid);
  assert.equal(b.circuitStation, 2);
  assert.equal(b.circuitNextUid, a.uid);
});

test('超级组：相邻两项配对并写入搭档字段', () => {
  const project = {
    id: 'cp_ss',
    name: '超级组项目',
    days: [1],
    tasks: [
      { ...core.defaultCustomTask('bodyweight'), name: 'A', superset: true },
      { ...core.defaultCustomTask('bodyweight'), name: 'B' },
      { ...core.defaultCustomTask('bodyweight'), name: 'C', superset: true },
      { ...core.defaultCustomTask('bodyweight'), name: 'D' },
    ],
    circuit: { enabled: false, rounds: 3, rest: 60 },
    cycle: { mode: 'every', weeks: 4, startDate: MON },
  };
  const s = makeState();
  const clean = core.sanitizeCustomProject(project, { nowIso: new Date().toISOString() });
  const plan = core.generateDayPlan(MON, s.user, [clean]);
  const [a, b, c, d] = plan.tasks;
  assert.ok(a.supersetId);
  assert.equal(a.supersetId, b.supersetId);
  assert.equal(a.supersetWith, 'B');
  assert.equal(b.supersetWith, 'A');
  assert.equal(a.supersetWithUid, b.uid);
  assert.equal(b.supersetWithUid, a.uid);
  assert.equal(a.supersetPos, 0);
  assert.equal(b.supersetPos, 1);
  assert.equal(c.supersetId, d.supersetId);
  assert.notEqual(c.supersetId, a.supersetId);
  // 落单的最后一项不会配对
  const odd = { ...project, tasks: [...project.tasks.slice(0, 2), { ...core.defaultCustomTask('bodyweight'), name: 'E', superset: true }] };
  const plan2 = core.generateDayPlan(MON, s.user, [core.sanitizeCustomProject(odd, { nowIso: new Date().toISOString() })]);
  assert.equal(plan2.tasks[2].supersetId, undefined);
});

test('分享码包含递变 / 超级组 / 周期 / 循环字段并能完整往返', () => {
  const draft = {
    name: '周期循环测试',
    note: '含新字段',
    cycle: { mode: 'odd', weeks: 4, startDate: MON },
    plan: {
      '1': {
        circuit: { enabled: true, rounds: 5, rest: 40 },
        tasks: [
          { ...core.defaultCustomTask('bodyweight'), name: '递变俯卧撑', mode: 'reps', sets: 4, reps: 15, progression: 'climb' },
          { ...core.defaultCustomTask('equipment'), name: '哑铃划船', kind: 'equipment', equipment: '哑铃', load: '10kg', target: '背', superset: true },
        ],
      },
      '3': {
        circuit: { enabled: false, rounds: 3, rest: 60 },
        tasks: [
          { ...core.defaultCustomTask('bodyweight'), name: '周三深蹲', mode: 'reps', sets: 4, reps: 14, perSide: true, progression: 'drop' },
          { ...core.defaultCustomTask('cardio'), name: '周三慢跑', kind: 'cardio', mode: 'duration', minutes: 12 },
        ],
      },
    },
  };
  const s = makeState();
  const saved = core.saveCustomProject(s, draft, MON, new Date().toISOString());
  assert.equal(Boolean(saved.project), true);
  const code = core.encodeShareCode(saved.project);
  assert.ok(code.startsWith('RT2.'));
  const dec = core.decodeShareCode(code);
  assert.equal(dec.ok, true);
  const p = dec.project;
  assert.equal(p.name, '周期循环测试');
  assert.equal(p.note, '含新字段');
  assert.deepEqual(p.days, [1, 3]);
  assert.equal(p.cycle.mode, 'odd');
  assert.equal(p.plan['1'].circuit.enabled, true);
  assert.equal(p.plan['1'].circuit.rounds, 5);
  assert.equal(p.plan['1'].circuit.rest, 40);
  assert.equal(p.plan['3'].circuit.enabled, false);
  assert.equal(p.plan['1'].tasks[0].progression, 'climb');
  assert.equal(p.plan['1'].tasks[1].superset, true);
  assert.equal(p.plan['1'].tasks[1].equipment, '哑铃');
  assert.equal(p.plan['1'].tasks[1].load, '10kg');
  assert.equal(p.plan['1'].tasks[1].target, '背');
  assert.equal(p.plan['3'].tasks[0].progression, 'drop');
  assert.equal(p.plan['3'].tasks[0].perSide, true);
  assert.equal(p.plan['3'].tasks[1].mode, 'duration');
  assert.equal(p.plan['3'].tasks[1].minutes, 12);
  assert.notEqual(p.plan['1'].tasks[0].id, saved.project.plan['1'].tasks[0].id, '导入后生成新 id');
});

group('21. 数据面板');

test('getAnalytics：近 7 / 30 天趋势、属性曲线与自定义 vs 系统对比', () => {
  const s = makeState();
  // 系统日：周一全清
  finishDay(s, MON);
  // 自定义日：周二应用自定义项目并全清
  const proj = core.saveCustomProject(
    s,
    { name: '面板测试项目', days: [], tasks: [{ ...core.defaultCustomTask('bodyweight'), name: '自定义俯卧撑' }] },
    MON,
    new Date().toISOString(),
  ).project;
  const applied = core.applyCustomProjectToday(s, proj.id, TUE, new Date().toISOString());
  assert.equal(applied.error, undefined);
  const tueDay = core.ensureDay(s, TUE);
  for (const t of core.dailyTasks(tueDay)) core.completeTask(s, TUE, t.uid, new Date(`${TUE}T09:00:00`));

  const a = core.getAnalytics(s, TUE, 7);
  assert.equal(a.period, 7);
  assert.equal(a.dates.length, 7);
  assert.equal(a.daily.length, 7);
  assert.equal(a.dates[6], TUE);
  assert.equal(a.daily[6].source, 'custom');
  assert.equal(a.daily[5].source, 'system', '周一为系统课表');
  assert.equal(a.daily[5].ratio, 1);
  assert.equal(a.daily[6].ratio, 1);
  assert.ok(a.summary.minutes > 0);
  assert.equal(a.summary.minutes, a.daily.reduce((n, d) => n + d.minutes, 0));
  assert.equal(a.summary.clearDays, 2);
  assert.equal(a.summary.activeDays, 2);
  assert.equal(a.attrs.length, 6);
  for (const it of a.attrs) {
    assert.equal(it.series.length, 7);
    assert.ok(it.value >= it.series[6]);
    assert.equal(it.series[6], it.gained);
    for (let i = 1; i < it.series.length; i++) assert.ok(it.series[i] >= it.series[i - 1], '累计曲线单调不减');
  }
  assert.equal(a.compare.custom.days, 1);
  assert.equal(a.compare.custom.clears, 1);
  assert.equal(a.compare.custom.clearRate, 1);
  assert.ok(a.compare.system.days >= 1);
  assert.equal(a.compare.system.clears, 1);

  const b = core.getAnalytics(s, TUE, 30);
  assert.equal(b.period, 30);
  assert.equal(b.dates.length, 30);
  assert.equal(b.dates[29], TUE);
  const c = core.getAnalytics(s, TUE, 999);
  assert.equal(c.period, 7, '非法周期回退 7 天');
});

test('analyticsCsv 带 BOM、表头与每日记录', () => {
  const s = makeState();
  finishDay(s, MON);
  const csv = core.analyticsCsv(s, MON, 7);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes('"日期","星期","课表来源","已完成","总任务","完成率","训练分钟","训练经验","违约扣点"'));
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 8);
  assert.ok(lines[7].startsWith(`"${MON}"`));
  assert.ok(lines[7].includes('"100%"'));
  assert.ok(lines[7].includes('"系统"'));
});

group('22. 存储清洗 · v1.2 字段');

test('sanitizeState 保留 / 清洗新字段：人格、公告、契约、奇遇、商店与设置', () => {
  const s = makeState();
  s.settings.persona = 'sharp';
  s.settings.notify = true;
  s.settings.notifySent = { [`${MON}:06`]: '2026-01-05T06:00:00.000Z', bad: 1 };
  core.pushAnnouncement(s, { kind: 'contract', title: '公告一', text: '内容一' }, new Date(`${MON}T09:00:00`).toISOString());
  core.pushAnnouncement(s, { kind: 'event', title: '公告二', text: '内容二' }, new Date(`${MON}T09:05:00`).toISOString());
  core.ensureDailyEvent(s, MON, new Date(`${MON}T06:00:00`), { forceType: 'buff' });
  core.signContract(s, 7, MON, new Date(`${MON}T08:00:00`).toISOString());
  s.titles = ['dawn'];
  core.equipTitle(s, 'dawn');
  s.inventory = { potion: 2, charm: 1, double_exp: 99 };
  s.totals.trials = 2;
  s.totals.shopPurchases = 3;
  s.totals.contractsDone = 1;
  s.quests = { claimed: { sq_clear_3: '2026-01-05T09:00:00.000Z', bad: 5 } };

  const out = sanitizeState(JSON.parse(JSON.stringify(s)));
  assert.equal(out.version, 3);
  assert.equal(out.settings.persona, 'sharp');
  assert.equal(out.settings.notify, true);
  assert.equal(out.settings.notifySent[`${MON}:06`], true);
  assert.equal(out.settings.notifySent.bad, undefined);
  assert.equal(out.announcements.length >= 2, true);
  assert.equal(out.announceSeq >= 2, true);
  const seqs = out.announcements.map((a) => a.seq);
  assert.deepEqual(seqs, [...seqs].sort((x, y) => y - x), '公告按编号倒序');
  assert.equal(new Set(seqs).size, seqs.length);
  assert.equal(out.contract.status, 'active');
  assert.equal(out.contract.name, '七日契约');
  assert.equal(out.contract.days, 7);
  assert.deepEqual(out.contract.done, []);
  assert.equal(out.dailyEvent.type, 'buff');
  assert.equal(out.dailyEvent.mul, 1.2);
  assert.equal(out.inventory.potion, 2);
  assert.equal(out.inventory.charm, 1);
  assert.equal(out.inventory.double_exp, 99, '道具数量应被裁剪到上限');
  assert.deepEqual(out.titles, ['dawn']);
  assert.equal(out.equippedTitle, 'dawn');
  assert.equal(out.totals.trials, 2);
  assert.equal(out.totals.shopPurchases, 3);
  assert.equal(out.totals.contractsDone, 1);
  assert.equal(Boolean(out.quests.claimed.sq_clear_3), true);
  assert.equal(out.quests.claimed.bad, undefined);
  // 非法人格回退冷静机械
  const raw = JSON.parse(JSON.stringify(s));
  raw.settings.persona = 'hacker';
  raw.settings.notify = 'yes-please';
  raw.inventory.potion = -3;
  raw.equippedTitle = 'not-owned';
  raw.contract = { days: 7, status: 'hacked' };
  raw.dailyEvent = { type: 'weird' };
  raw.quests = { claimed: 'garbage' };
  const out2 = sanitizeState(raw);
  assert.equal(out2.settings.persona, 'calm');
  assert.equal(out2.settings.notify, false);
  assert.equal(out2.inventory.potion, 0);
  assert.equal(out2.equippedTitle, null);
  assert.equal(out2.contract, null);
  assert.equal(out2.dailyEvent, null);
  assert.equal(Object.keys(out2.quests.claimed).length, 0);
});

test('sanitizeState 补齐公告断号并丢弃损坏条目', () => {
  const s = makeState();
  const raw = JSON.parse(JSON.stringify(s));
  raw.announceSeq = 5;
  raw.announceReadSeq = 99;
  raw.announcements = [
    { seq: 5, at: '2026-01-05T10:00:00.000Z', kind: 'system', title: '五', text: 'x' },
    { seq: 4, at: '2026-01-05T09:00:00.000Z', kind: 'weird', title: '', text: 'y'.repeat(300) },
    { seq: 5, at: 'bad', kind: 'system', title: '重复编号', text: 'z' },
    { seq: 'not-number', at: 'bad', title: '非法', text: 'z' },
    null,
  ];
  const out = sanitizeState(raw);
  const seqs = out.announcements.map((a) => a.seq);
  assert.equal(new Set(seqs).size, seqs.length, '编号去重');
  assert.deepEqual(seqs, [...seqs].sort((x, y) => y - x));
  assert.ok(seqs.every((n) => Number.isInteger(n) && n >= 1));
  assert.equal(out.announcements.find((a) => a.seq === 4).kind, 'system');
  assert.equal(out.announcements.find((a) => a.seq === 4).text.length, 150);
  assert.ok(out.announceReadSeq <= out.announceSeq, '已读编号不能超过最新编号');
  assert.equal(core.unreadAnnouncements(out), 0);
});

test('sanitizeState 清洗契约补签与周期 / 循环 / 递变 / 超级组字段', () => {
  const s = makeState();
  const c = {
    days: 7,
    name: '七日契约',
    startedAt: MON,
    endsAt: SUN,
    done: ['2026-01-05', '2026-01-05', 'bad', '2026-01-09'],
    status: 'broken',
    brokenAt: TUE,
    makeup: {
      date: TUE,
      offeredAt: '2026-01-06T06:00:00.000Z',
      mustResolveBy: WED,
      taskDate: WED,
      pointsCost: 3,
      taskUid: 'makeup_ct_x',
      taskName: '补签训练',
      resolved: false,
    },
  };
  s.contract = c;
  const day = core.ensureDay(s, MON);
  const custom = core.buildCustomTask(
    { ...core.defaultCustomTask('bodyweight'), name: '超级组动作', superset: true, progression: 'drop', sets: 3, reps: 12 },
    s.user,
  );
  day.tasks.push({
    ...custom,
    supersetId: 'sg_x',
    supersetWith: '搭档',
    supersetWithUid: 'c_other',
    supersetPos: 0,
    circuitId: 'cp_x',
    circuitRounds: 4,
    circuitRest: 30,
    circuitStation: 2,
    circuitSize: 3,
    circuitNext: '下一站',
    circuitNextUid: 'c_next',
    repsList: [12, 10, 8],
    progression: 'drop',
  });
  day.tasks[0].trial = true;
  day.tasks[0].name = '试炼任务';
  const raw = JSON.parse(JSON.stringify(s));
  raw.days = { [MON]: JSON.parse(JSON.stringify(day)) };
  const out = sanitizeState(raw);
  const ct = out.contract;
  assert.equal(ct.status, 'broken');
  assert.deepEqual(ct.done, ['2026-01-05', '2026-01-09'], '非法与重复日期被清洗并排序');
  assert.equal(ct.makeup.date, TUE);
  assert.equal(ct.makeup.mustResolveBy, WED);
  assert.equal(ct.makeup.pointsCost, 3);
  const t = out.days[MON].tasks.find((x) => x.uid === custom.uid);
  assert.ok(t);
  assert.equal(t.supersetId, 'sg_x');
  assert.equal(t.supersetWithUid, 'c_other');
  assert.equal(t.circuitStation, 2);
  assert.equal(t.circuitSize, 3);
  assert.equal(t.circuitNextUid, 'c_next');
  assert.equal(out.days[MON].tasks[0].trial, true);
  assert.equal(t.progression, 'drop');
  assert.deepEqual(t.repsList, [12, 10, 8]);
});

/* --------------------------------- 汇总 -------------------------------- */
console.log(`\n${'─'.repeat(48)}`);
if (failures.length) {
  console.error(`✗ ${passed} 通过，${failures.length} 失败`);
  for (const f of failures) console.error(`  - ${f.name}: ${String(f.err.message || f.err).split('\n')[0]}`);
  process.exit(1);
} else {
  console.log(`✓ 全部 ${passed} 项测试通过`);
}
