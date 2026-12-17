/**
 * 燃体系统 · 静态数据与数值配置
 * 所有动作均为徒手 / 无器械动作，适合居家与宿舍场景。
 */

export const APP_NAME = '燃体系统';
export const APP_VERSION = '1.3.0';
export const STORAGE_KEY = 'ranti-system-v1';

/* ---------------------------------- 属性 ---------------------------------- */

export const ATTR_ORDER = [
  'appearance',
  'physique',
  'vitality',
  'strength',
  'endurance',
  'flexibility',
];

export const ATTRS = {
  appearance: {
    key: 'appearance',
    name: '颜值',
    en: 'CHARISMA',
    tone: 'appearance',
    color: '#ff8ad8',
    icon: 'sparkles',
    desc: '气色、体态与精神面貌的综合体现',
    sources: '有氧 · 拉伸 · 恢复',
  },
  physique: {
    key: 'physique',
    name: '身材',
    en: 'SHAPE',
    tone: 'physique',
    color: '#4fe3e8',
    icon: 'body',
    desc: '肌肉线条与身体比例的塑造程度',
    sources: '塑形 · 核心 · 力量',
  },
  vitality: {
    key: 'vitality',
    name: '体力',
    en: 'VITALITY',
    tone: 'vitality',
    color: '#6df0a4',
    icon: 'heartPulse',
    desc: '心肺供能与日常精力水平',
    sources: '心肺 · 有氧 · 恢复',
  },
  strength: {
    key: 'strength',
    name: '力量',
    en: 'STRENGTH',
    tone: 'strength',
    color: '#ffb454',
    icon: 'dumbbell',
    desc: '肌肉输出与对抗阻力的能力',
    sources: '俯卧撑 · 深蹲 · 支撑',
  },
  endurance: {
    key: 'endurance',
    name: '耐力',
    en: 'ENDURANCE',
    tone: 'endurance',
    color: '#7f9dff',
    icon: 'infinity',
    desc: '持续运动与对抗疲劳的能力',
    sources: '跑步 · 跳绳 · 静力保持',
  },
  flexibility: {
    key: 'flexibility',
    name: '柔韧',
    en: 'FLEXIBILITY',
    tone: 'flexibility',
    color: '#c39bff',
    icon: 'stretch',
    desc: '关节活动度与肌肉的延展性',
    sources: '拉伸 · 瑜伽 · 放松',
  },
};

export const BASE_ATTRS = {
  appearance: 42,
  physique: 40,
  vitality: 45,
  strength: 38,
  endurance: 41,
  flexibility: 36,
};

/* ---------------------------------- 分类 ---------------------------------- */

export const CATEGORIES = {
  strength: { name: '力量', icon: 'dumbbell', tone: 'strength' },
  cardio: { name: '有氧', icon: 'heartPulse', tone: 'cardio' },
  core: { name: '核心', icon: 'target', tone: 'core' },
  flexibility: { name: '柔韧', icon: 'stretch', tone: 'flexibility' },
  recovery: { name: '恢复', icon: 'wind', tone: 'recovery' },
};

export const CATEGORY_ORDER = { cardio: 0, strength: 1, core: 2, flexibility: 3, recovery: 4 };

/* ---------------------------------- 目标 ---------------------------------- */

export const GOALS = {
  fat_loss: {
    id: 'fat_loss',
    name: '减脂塑形',
    short: '减脂',
    icon: 'flame',
    tone: 'strength',
    desc: '降低体脂，雕刻线条',
    long: '以有氧燃脂与全身塑形为主，让身体线条更清晰、体态更轻盈。',
    attrBonus: { appearance: 3, physique: 3, endurance: 2 },
  },
  muscle: {
    id: 'muscle',
    name: '增肌强体',
    short: '增肌',
    icon: 'dumbbell',
    tone: 'cardio',
    desc: '提升力量，充实维度',
    long: '以抗阻训练与核心稳定为主，让身体更有力量感和支撑感。',
    attrBonus: { strength: 4, physique: 2 },
  },
  endurance: {
    id: 'endurance',
    name: '提升体能',
    short: '体能',
    icon: 'heartPulse',
    tone: 'endurance',
    desc: '增强心肺，告别疲惫',
    long: '以心肺耐力训练为主，提升日常精力与抗疲劳能力。',
    attrBonus: { vitality: 4, endurance: 3 },
  },
  vitality: {
    id: 'vitality',
    name: '保持活力',
    short: '活力',
    icon: 'sparkles',
    tone: 'vitality',
    desc: '轻量运动，规律作息',
    long: '以轻量有氧、柔韧与恢复为主，让身体保持轻盈、舒展的状态。',
    attrBonus: { flexibility: 3, vitality: 2, appearance: 1 },
  },
};

export const GOAL_ORDER = ['fat_loss', 'muscle', 'endurance', 'vitality'];

/* --------------------------------- 体能等级 -------------------------------- */

export const FITNESS_LEVELS = {
  beginner: {
    id: 'beginner',
    name: '新手',
    short: '新手',
    desc: '刚开始规律运动，动作以基础为主',
    rewardMul: 1,
  },
  intermediate: {
    id: 'intermediate',
    name: '进阶',
    short: '进阶',
    desc: '有一定运动基础，想更进一步',
    rewardMul: 1.25,
  },
  advanced: {
    id: 'advanced',
    name: '硬核',
    short: '硬核',
    desc: '训练已成习惯，追求更高强度',
    rewardMul: 1.5,
  },
};
export const FITNESS_ORDER = ['beginner', 'intermediate', 'advanced'];

export const DAY_OPTIONS = [3, 4, 5, 6];
export const DURATION_OPTIONS = [15, 25, 40];

/* ---------------------------------- 等级 ---------------------------------- */

/** 到达 `level` 级所需的累计经验：10 * (L-1) * (L+4) */
export function cumulativeExp(level) {
  return 10 * (level - 1) * (level + 4);
}

export const TITLES = [
  { level: 1, name: '凡人之躯' },
  { level: 2, name: '初醒学徒' },
  { level: 3, name: '淬体新秀' },
  { level: 4, name: '自律行者' },
  { level: 5, name: '体能斗士' },
  { level: 6, name: '塑形专家' },
  { level: 7, name: '钢铁意志' },
  { level: 8, name: '超凡体魄' },
  { level: 9, name: '极限突破者' },
  { level: 10, name: '完美形体' },
  { level: 12, name: '传奇宿主' },
  { level: 15, name: '肉身成圣' },
];

export function titleForLevel(level) {
  let title = TITLES[0].name;
  for (const item of TITLES) {
    if (level >= item.level) title = item.name;
  }
  return title;
}

/* --------------------------------- 奖励规则 -------------------------------- */

export const CLEAR_BONUS = { freePoints: 1, exp: 20 };
export const LEVEL_UP_FREE_POINTS = 1;
export const STREAK_MILESTONE = { every: 7, freePoints: 2, exp: 50 };
export const BONUS_TASK_LIMIT = 2;

/* ------------------------------- 刷新与违约处罚 ------------------------------ */

/** 每日系统刷新时间（本地时间 06:00） */
export const REFRESH_HOUR = 6;

/** 未完成每日任务：按该任务属性奖励的 50%（向上取整，每项属性至少 1 点）扣除 */
export const LATE_PENALTY_RATE = 0.5;

/* ------------------------------- 自定义训练项目 ------------------------------ */

export const CUSTOM_KINDS = {
  bodyweight: {
    id: 'bodyweight',
    name: '自重',
    icon: 'body',
    category: 'strength',
    desc: '徒手 / 自重动作',
    factor: 1,
    attrs: ['strength', 'physique'],
    target: '全身',
    placeholder: '如：标准俯卧撑 / 深蹲跳',
  },
  equipment: {
    id: 'equipment',
    name: '器械',
    icon: 'dumbbell',
    category: 'strength',
    desc: '哑铃 / 杠铃 / 固定器械',
    factor: 1.3,
    attrs: ['strength', 'physique'],
    target: '目标肌群',
    placeholder: '如：哑铃卧推 / 杠铃深蹲',
  },
  cardio: {
    id: 'cardio',
    name: '有氧',
    icon: 'heartPulse',
    category: 'cardio',
    desc: '跑步 / 跳绳 / 单车等',
    factor: 1.1,
    attrs: ['vitality', 'endurance'],
    third: 'appearance',
    target: '心肺',
    placeholder: '如：户外慢跑 / 跳绳',
  },
  stretch: {
    id: 'stretch',
    name: '拉伸',
    icon: 'stretch',
    category: 'flexibility',
    desc: '拉伸 / 瑜伽 / 放松',
    factor: 0.85,
    attrs: ['flexibility', 'appearance'],
    target: '全身',
    placeholder: '如：全身拉伸 / 髋部开合',
  },
};
export const CUSTOM_KIND_ORDER = ['bodyweight', 'equipment', 'cardio', 'stretch'];

export const CUSTOM_MODES = {
  reps: { id: 'reps', name: '次数', short: '次', desc: '每组完成固定次数，组间休息' },
  hold: { id: 'hold', name: '静力保持', short: '保持', desc: '每组保持固定秒数，组间休息' },
  duration: { id: 'duration', name: '持续计时', short: '计时', desc: '连续训练固定分钟数' },
};
export const CUSTOM_MODE_ORDER = ['reps', 'hold', 'duration'];

export const CUSTOM_INTENSITIES = {
  low: { id: 'low', name: '轻', desc: '热身 / 恢复', mul: 0.8 },
  medium: { id: 'medium', name: '中', desc: '常规训练', mul: 1 },
  high: { id: 'high', name: '高', desc: '高强度 / 接近力竭', mul: 1.25 },
};
export const CUSTOM_INTENSITY_ORDER = ['low', 'medium', 'high'];

/** 器械 / 有氧设备的常用候选（也可自行输入任意名称） */
export const EQUIPMENT_SUGGESTIONS = [
  '哑铃',
  '杠铃',
  '壶铃',
  '弹力带',
  '拉力器',
  '固定器械',
  '跑步机',
  '动感单车',
  '划船机',
  '跳绳',
];

export const CUSTOM_LIMITS = {
  maxProjects: 24,
  maxTasks: 12,
  projectName: 20,
  projectNote: 80,
  taskName: 20,
  equipment: 12,
  load: 12,
  target: 20,
  cueCount: 8,
  cueLen: 60,
  shareText: 16000,
  setsMin: 1,
  setsMax: 20,
  repsMin: 1,
  repsMax: 100,
  secsMin: 5,
  secsMax: 600,
  minutesMin: 1,
  minutesMax: 120,
  restMin: 5,
  restMax: 600,
};

export const SHARE_PREFIX = 'RTX1';
export const SHARE_VERSION = 1;

/* ---------------------------------- 成就 ---------------------------------- */

export const ACHIEVEMENTS = [
  {
    id: 'first_task',
    name: '初次觉醒',
    desc: '完成第 1 个任务',
    icon: 'sparkles',
    tone: 'appearance',
    rule: { type: 'tasks', value: 1 },
  },
  {
    id: 'first_clear',
    name: '首日全清',
    desc: '首次清空每日任务',
    icon: 'shield',
    tone: 'vitality',
    rule: { type: 'clears', value: 1 },
  },
  {
    id: 'streak_3',
    name: '三日不辍',
    desc: '连续打卡 3 天',
    icon: 'flame',
    tone: 'strength',
    rule: { type: 'streak', value: 3 },
  },
  {
    id: 'streak_7',
    name: '七日成钢',
    desc: '连续打卡 7 天',
    icon: 'calendar',
    tone: 'physique',
    rule: { type: 'streak', value: 7 },
  },
  {
    id: 'tasks_20',
    name: '自律初成',
    desc: '累计完成 20 个任务',
    icon: 'check',
    tone: 'endurance',
    rule: { type: 'tasks', value: 20 },
  },
  {
    id: 'strength_50',
    name: '力量新星',
    desc: '力量属性达到 50',
    icon: 'dumbbell',
    tone: 'strength',
    rule: { type: 'attr', attr: 'strength', value: 50 },
  },
  {
    id: 'all_round',
    name: '六维均衡',
    desc: '六项属性全部达到 45',
    icon: 'hexagon',
    tone: 'core',
    rule: { type: 'attr_all', value: 45 },
  },
  {
    id: 'level_5',
    name: '淬炼者',
    desc: '宿主等级达到 Lv.5',
    icon: 'trophy',
    tone: 'gold',
    rule: { type: 'level', value: 5 },
  },
  {
    id: 'tasks_100',
    name: '百炼成钢',
    desc: '累计完成 100 个任务',
    icon: 'medal',
    tone: 'flexibility',
    rule: { type: 'tasks', value: 100 },
  },
  {
    id: 'codex_10',
    name: '动作收藏家',
    desc: '动作图鉴解锁 10 个动作',
    icon: 'book',
    tone: 'physique',
    rule: { type: 'codex', value: 10 },
  },
  {
    id: 'contract_first',
    name: '守约之人',
    desc: '首次达成一份连续契约',
    icon: 'contract',
    tone: 'gold',
    rule: { type: 'contracts', value: 1 },
  },
];

/* --------------------------------- 系统寄语 -------------------------------- */

export const QUOTES = [
  '系统只能发布任务，真正完成蜕变的，永远是宿主自己。',
  '肌肉在训练中撕裂，在恢复中生长。休息也是计划的一部分。',
  '自律不是压抑欲望，而是选择更高级的欲望。',
  '今天多做的一组，是明天更轻松的底气。',
  '不必每次都拼尽全力，但每次都要如约而至。',
  '身体不会辜负每一次认真对待它的训练。',
  '进化没有捷径，只有被重复了无数次的正确动作。',
  '当你想放弃时，告诉自己：再完成这一组。',
  '气色、体态、力量，都是生活方式写在身上的答案。',
  '宿主请注意：补水与睡眠，是最便宜的天赋药剂。',
  '不要和昨天的别人比，和昨天的自己比。',
  '坚持 21 天，系统会给你一个惊喜——更好的自己。',
];

/* --------------------------------- 动作库 --------------------------------- */
/**
 * mode:
 *  - reps     几组 × 几次
 *  - hold     几组 × 保持几秒
 *  - duration 持续若干分钟
 * levels     该动作允许出现的体能等级；缺省为全部
 * cooldown   作为训练日收尾拉伸
 * recovery   仅用于恢复日 / 恢复任务池
 */

export const EXERCISES = [
  /* ------------------------------- 力量 · 上肢 ------------------------------ */
  {
    id: 'pushup_knee',
    name: '跪姿俯卧撑',
    category: 'strength',
    mode: 'reps',
    target: '胸 · 肩 · 三头',
    sets: { beginner: 2, intermediate: 3, advanced: 4 },
    reps: { beginner: 8, intermediate: 10, advanced: 12 },
    rest: 40,
    rewardBase: { strength: 2, physique: 1 },
    expBase: 18,
    levels: ['beginner'],
    goals: { muscle: 5, fat_loss: 1, vitality: 2, endurance: 1 },
    cues: [
      '双膝跪地，双手略宽于肩，从头到膝保持一条直线',
      '屈肘缓慢下降，胸口接近地面后推起',
      '核心收紧，不要塌腰或耸肩',
    ],
  },
  {
    id: 'pushup_standard',
    name: '标准俯卧撑',
    category: 'strength',
    mode: 'reps',
    target: '胸 · 肩 · 三头',
    sets: { beginner: 2, intermediate: 3, advanced: 4 },
    reps: { beginner: 6, intermediate: 12, advanced: 16 },
    rest: 45,
    rewardBase: { strength: 2, physique: 1, endurance: 1 },
    expBase: 22,
    levels: ['intermediate', 'advanced'],
    goals: { muscle: 5, fat_loss: 2, vitality: 1, endurance: 2 },
    cues: [
      '双手撑地略宽于肩，脚尖着地，身体成一条直线',
      '屈肘下降至胸口接近地面，肘部约 45° 向后',
      '推起时呼气，全程保持腹部收紧',
    ],
  },
  {
    id: 'pike_pushup',
    name: '折刀俯卧撑',
    category: 'strength',
    mode: 'reps',
    target: '肩 · 三头',
    sets: { beginner: 3, intermediate: 3, advanced: 4 },
    reps: { beginner: 5, intermediate: 8, advanced: 10 },
    rest: 45,
    rewardBase: { strength: 3, physique: 1 },
    expBase: 26,
    levels: ['intermediate', 'advanced'],
    goals: { muscle: 4, fat_loss: 1 },
    cues: [
      '双脚踩地，臀部抬高，身体呈倒 V 字',
      '屈肘让头顶向地面靠近，再推回起始位',
      '颈部放松，视线看向双脚之间',
    ],
  },
  {
    id: 'superman',
    name: '超人式',
    category: 'core',
    mode: 'reps',
    target: '背部 · 臀 · 核心',
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    reps: { beginner: 10, intermediate: 12, advanced: 15 },
    rest: 35,
    rewardBase: { physique: 1, strength: 1, flexibility: 1, endurance: 1 },
    expBase: 16,
    goals: { fat_loss: 2, muscle: 2, vitality: 2 },
    cues: [
      '俯卧，双臂向前伸直，双腿并拢',
      '同时抬起手臂与双腿，感受背部收紧',
      '在最高点停顿 1 秒，再缓慢放下',
    ],
  },

  /* ------------------------------- 力量 · 下肢 ------------------------------ */
  {
    id: 'squat',
    name: '自重深蹲',
    category: 'strength',
    mode: 'reps',
    target: '股四头肌 · 臀',
    sets: { beginner: 2, intermediate: 3, advanced: 4 },
    reps: { beginner: 12, intermediate: 16, advanced: 20 },
    rest: 40,
    rewardBase: { strength: 2, physique: 1, endurance: 1 },
    expBase: 20,
    goals: { muscle: 4, fat_loss: 3, vitality: 2, endurance: 1 },
    cues: [
      '双脚与肩同宽，脚尖微微外展',
      '臀部向后坐，膝盖与脚尖方向一致',
      '下蹲至大腿接近水平，脚跟发力站起',
    ],
  },
  {
    id: 'lunge',
    name: '交替箭步蹲',
    category: 'strength',
    mode: 'reps',
    perSide: true,
    target: '臀腿 · 平衡',
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    reps: { beginner: 8, intermediate: 10, advanced: 12 },
    rest: 45,
    rewardBase: { strength: 2, physique: 2 },
    expBase: 22,
    goals: { muscle: 3, fat_loss: 3, vitality: 1 },
    cues: [
      '双脚并拢站立，向前迈出一大步',
      '前后膝同时弯曲成两个直角，上身保持直立',
      '前脚发力蹬回，换另一侧交替进行',
    ],
  },
  {
    id: 'glute_bridge',
    name: '臀桥',
    category: 'strength',
    mode: 'reps',
    target: '臀 · 腘绳肌 · 核心',
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    reps: { beginner: 12, intermediate: 16, advanced: 20 },
    rest: 35,
    rewardBase: { physique: 2, strength: 1, flexibility: 1 },
    expBase: 18,
    goals: { fat_loss: 4, muscle: 2, vitality: 2 },
    cues: [
      '仰卧屈膝，双脚踩地与髋同宽',
      '臀部发力向上顶起，至肩、髋、膝成一条直线',
      '顶端停顿 1 秒，感受臀部收缩后缓慢落下',
    ],
  },
  {
    id: 'wall_sit',
    name: '靠墙静蹲',
    category: 'strength',
    mode: 'hold',
    target: '股四头肌 · 核心',
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    secs: { beginner: 30, intermediate: 45, advanced: 60 },
    rest: 40,
    rewardBase: { strength: 2, endurance: 2, physique: 1 },
    expBase: 22,
    goals: { fat_loss: 3, muscle: 2, endurance: 2 },
    cues: [
      '背部贴墙，双脚向前迈出约一步半',
      '沿墙下滑至大腿与地面平行，膝盖对准脚尖',
      '保持均匀呼吸，不要憋气',
    ],
  },

  /* ------------------------------- 核心 ------------------------------- */
  {
    id: 'plank',
    name: '平板支撑',
    category: 'core',
    mode: 'hold',
    target: '深层核心 · 肩',
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    secs: { beginner: 30, intermediate: 45, advanced: 60 },
    rest: 40,
    rewardBase: { strength: 1, endurance: 2, physique: 1, vitality: 1 },
    expBase: 22,
    goals: { fat_loss: 3, muscle: 2, endurance: 3, vitality: 2 },
    cues: [
      '前臂撑地，肘部位于肩膀正下方',
      '头、背、臀、腿保持一条直线，腹部收紧',
      '眼睛看向地面，保持自然呼吸',
    ],
  },
  {
    id: 'dead_bug',
    name: '死虫式',
    category: 'core',
    mode: 'reps',
    target: '深层核心 · 腰背',
    sets: { beginner: 2, intermediate: 3, advanced: 3 },
    reps: { beginner: 10, intermediate: 12, advanced: 16 },
    rest: 35,
    rewardBase: { physique: 2, strength: 1, flexibility: 1 },
    expBase: 18,
    goals: { fat_loss: 3, muscle: 2, vitality: 2 },
    cues: [
      '仰卧，双臂向上伸直，双腿屈膝抬起',
      '对侧手臂与腿同时缓慢下放，腰部始终贴地',
      '回到中间后换另一侧，动作越慢越有效',
    ],
  },

  /* ------------------------------- 有氧 ------------------------------- */
  {
    id: 'jumping_jack',
    name: '开合跳',
    category: 'cardio',
    mode: 'reps',
    target: '全身 · 心肺',
    sets: { beginner: 2, intermediate: 3, advanced: 4 },
    reps: { beginner: 30, intermediate: 40, advanced: 50 },
    rest: 30,
    rewardBase: { vitality: 2, endurance: 1, appearance: 1, physique: 1 },
    expBase: 18,
    goals: { fat_loss: 4, endurance: 2, vitality: 3 },
    cues: [
      '双脚并拢站立，双手自然垂放',
      '起跳时双脚向外打开，双手在头顶上方击掌',
      '落地时前脚掌先着地，保持轻盈与节奏',
    ],
  },
  {
    id: 'high_knees',
    name: '原地高抬腿',
    category: 'cardio',
    mode: 'hold',
    target: '心肺 · 髋屈肌',
    sets: { beginner: 2, intermediate: 3, advanced: 4 },
    secs: { beginner: 30, intermediate: 40, advanced: 50 },
    rest: 30,
    rewardBase: { vitality: 2, endurance: 2, appearance: 1, physique: 1 },
    expBase: 20,
    goals: { fat_loss: 4, endurance: 3, vitality: 2 },
    cues: [
      '身体直立，核心收紧，目视前方',
      '交替快速抬起膝盖至髋部高度，手臂自然摆动',
      '前脚掌着地，保持均匀呼吸',
    ],
  },
  {
    id: 'mountain_climber',
    name: '登山跑',
    category: 'cardio',
    mode: 'hold',
    target: '心肺 · 核心',
    sets: { beginner: 2, intermediate: 3, advanced: 4 },
    secs: { beginner: 25, intermediate: 35, advanced: 45 },
    rest: 30,
    rewardBase: { vitality: 2, endurance: 1, strength: 1, physique: 1, appearance: 1 },
    expBase: 20,
    goals: { fat_loss: 5, muscle: 1, endurance: 2 },
    cues: [
      '从高平板支撑开始，双手位于肩部正下方',
      '交替将膝盖向胸口方向快速收回，像原地登山',
      '臀部不要抬得过高，保持核心稳定',
    ],
  },
  {
    id: 'burpee',
    name: '波比跳',
    category: 'cardio',
    mode: 'reps',
    target: '全身爆发 · 心肺',
    sets: { beginner: 2, intermediate: 3, advanced: 4 },
    reps: { beginner: 5, intermediate: 8, advanced: 10 },
    rest: 45,
    rewardBase: { vitality: 2, endurance: 2, physique: 2, appearance: 1, strength: 1 },
    expBase: 28,
    levels: ['intermediate', 'advanced'],
    goals: { fat_loss: 4, muscle: 2, endurance: 2 },
    cues: [
      '站立开始，下蹲双手撑地，双脚向后跳成平板支撑',
      '收腿跳回蹲姿，向上纵跳并击掌',
      '落地缓冲后立刻进入下一次，量力而行',
    ],
  },
  {
    id: 'jog',
    name: '慢跑',
    category: 'cardio',
    mode: 'duration',
    target: '心肺耐力 · 全身',
    sets: null,
    mins: { beginner: 8, intermediate: 12, advanced: 15 },
    rewardBase: { vitality: 2, endurance: 2, appearance: 2, physique: 1 },
    expBase: 22,
    goals: { fat_loss: 5, endurance: 5, vitality: 3 },
    cues: [
      '选择安全路线或跑步机，保持能说短句的配速',
      '身体微微前倾，手臂自然前后摆动',
      '前脚掌或全脚掌柔和落地，注意补水',
    ],
  },
  {
    id: 'jump_rope',
    name: '原地跳绳',
    category: 'cardio',
    mode: 'duration',
    target: '心肺 · 协调性',
    sets: null,
    mins: { beginner: 6, intermediate: 10, advanced: 14 },
    rewardBase: { vitality: 2, endurance: 2, appearance: 1, physique: 2 },
    expBase: 22,
    goals: { fat_loss: 4, endurance: 4, vitality: 2 },
    cues: [
      '手腕发力摇绳，大臂贴近身体',
      '前脚掌轻盈起跳，落点保持原地',
      '没有绳也可以空手模拟，保持相同节奏',
    ],
  },
  {
    id: 'brisk_walk',
    name: '快步走',
    category: 'cardio',
    mode: 'duration',
    target: '轻量心肺 · 放松',
    sets: null,
    mins: { beginner: 10, intermediate: 14, advanced: 18 },
    rewardBase: { vitality: 1, endurance: 1, appearance: 1, physique: 1 },
    expBase: 16,
    goals: { vitality: 4, fat_loss: 3, endurance: 1 },
    cues: [
      '抬头挺胸，步幅自然加大，速度略快于日常走路',
      '手臂配合步伐摆动，呼吸保持均匀',
      '可在户外、跑步机或室内来回行走',
    ],
  },

  /* ------------------------------- 柔韧 · 拉伸 ------------------------------ */
  {
    id: 'full_stretch',
    name: '全身拉伸',
    category: 'flexibility',
    mode: 'duration',
    target: '全身肌群 · 放松',
    sets: null,
    mins: { beginner: 5, intermediate: 6, advanced: 8 },
    rewardBase: { flexibility: 2, appearance: 1, physique: 1 },
    expBase: 14,
    cooldown: true,
    goals: { fat_loss: 2, muscle: 1, endurance: 2, vitality: 2 },
    cues: [
      '每个部位保持 20–30 秒，配合缓慢深呼吸',
      '依次拉伸颈肩、胸背、腿后侧与髋部',
      '拉到轻微酸胀即可，不要弹震或强压',
    ],
  },
  {
    id: 'yoga_flow',
    name: '基础瑜伽流',
    category: 'flexibility',
    mode: 'duration',
    target: '全身柔韧 · 体态',
    sets: null,
    mins: { beginner: 8, intermediate: 10, advanced: 12 },
    rewardBase: { flexibility: 3, appearance: 2, physique: 1, vitality: 1 },
    expBase: 20,
    cooldown: true,
    goals: { fat_loss: 2, muscle: 1, endurance: 1, vitality: 3 },
    cues: [
      '在瑜伽垫上完成猫牛式、下犬式、婴儿式等基础体式',
      '动作跟随呼吸，不追求幅度，只追求稳定',
      '结束后静坐 30 秒，感受身体的变化',
    ],
  },
  {
    id: 'cat_cow',
    name: '猫牛式',
    category: 'flexibility',
    mode: 'reps',
    target: '脊柱 · 腰背',
    sets: { beginner: 2, intermediate: 2, advanced: 3 },
    reps: { beginner: 8, intermediate: 10, advanced: 12 },
    rest: 25,
    rewardBase: { flexibility: 2, appearance: 1, vitality: 1 },
    expBase: 12,
    recovery: true,
    goals: { vitality: 3, fat_loss: 1, muscle: 1 },
    cues: [
      '四点跪姿，双手在肩下、双膝在髋下',
      '吸气抬头塌腰（牛式），呼气含胸拱背（猫式）',
      '一吸一呼为一组，动作缓慢连贯',
    ],
  },
  {
    id: 'neck_relax',
    name: '颈肩放松',
    category: 'recovery',
    mode: 'duration',
    target: '颈 · 肩 · 上背',
    sets: null,
    mins: { beginner: 4, intermediate: 5, advanced: 6 },
    rewardBase: { flexibility: 2, appearance: 1 },
    expBase: 12,
    recovery: true,
    goals: { vitality: 2 },
    cues: [
      '坐姿或站姿均可，肩膀自然下沉',
      '缓慢做颈部前后左右活动与绕肩，每个方向停留片刻',
      '动作轻柔，出现刺痛立即停止',
    ],
  },
  {
    id: 'deep_breath',
    name: '腹式呼吸',
    category: 'recovery',
    mode: 'duration',
    target: '呼吸 · 神经系统',
    sets: null,
    mins: { beginner: 3, intermediate: 4, advanced: 5 },
    rewardBase: { vitality: 2, appearance: 1, flexibility: 1 },
    expBase: 10,
    recovery: true,
    goals: { vitality: 2 },
    cues: [
      '仰卧或舒适坐姿，一只手放在腹部',
      '用鼻子吸气 4 秒让腹部鼓起，屏息 2 秒',
      '用嘴缓慢呼气 6 秒，感受身体逐渐放松',
    ],
  },
  {
    id: 'wall_angel',
    name: '靠墙天使',
    category: 'flexibility',
    mode: 'reps',
    target: '胸椎 · 肩袖 · 体态',
    sets: { beginner: 2, intermediate: 2, advanced: 3 },
    reps: { beginner: 10, intermediate: 12, advanced: 15 },
    rest: 30,
    rewardBase: { flexibility: 2, appearance: 1, physique: 1 },
    expBase: 14,
    recovery: true,
    goals: { vitality: 2 },
    cues: [
      '背靠墙站立，后脑、上背与臀部贴墙',
      '双臂贴墙呈 W 形，缓慢向上滑动至 Y 形',
      '尽量保持手背与肘部贴墙，不要耸肩',
    ],
  },
];

export const EX_BY_ID = Object.fromEntries(EXERCISES.map((ex) => [ex.id, ex]));

/** 训练日收尾动作候选 */
export const COOLDOWN_POOL = ['full_stretch', 'yoga_flow'];

/** 恢复日动作池 */
export const RECOVERY_MOBILITY = ['cat_cow', 'wall_angel'];
export const RECOVERY_CALM = ['full_stretch', 'neck_relax', 'deep_breath', 'brisk_walk'];

/** 加练候选（按体能等级） */
export const BONUS_BY_LEVEL = {
  beginner: ['jumping_jack', 'squat', 'plank', 'full_stretch', 'glute_bridge'],
  intermediate: ['burpee', 'mountain_climber', 'pushup_standard', 'plank', 'squat'],
  advanced: ['burpee', 'pike_pushup', 'wall_sit', 'pushup_standard', 'plank'],
};

/** 计划生成时各时长对应的每日任务数量（含收尾拉伸） */
export const PLAN_TASK_COUNT = { 15: 3, 25: 4, 40: 5 };

/* ========================================================================== */
/*                         v1.2.0 · 系统化与更多玩法                            */
/* ========================================================================== */

/* ------------------------------- 系统人格语音 ------------------------------ */

export const PERSONA_ORDER = ['calm', 'sharp', 'gentle'];

export const PERSONAS = {
  calm: {
    id: 'calm',
    name: '冷静机械',
    short: '机械',
    icon: 'hexagon',
    tone: 'physique',
    desc: '只陈述数据与规则，不带多余情绪。',
    sample: '每日 06:00 系统刷新：新的一天，训练日任务已发布。',
    lines: {
      ready: '叮！今日任务已发布，{refresh} 前清空可开启「完美日宝箱」。',
      recovery: '今日为恢复日：完成恢复任务同样计入连续打卡；漏做仍会触发属性处罚。',
      custom: '自定义课表「{name}」已生效，完成全部项目即可开启宝箱。',
      done: '今日任务全部完成，肌肉正在恢复中生长。',
      penaltyWarn: '违约预警 · 若 {refresh} 前未完成，将扣除 {points} 点属性',
      penaltySafe: '今日任务已全部完成，{refresh} 刷新时不会触发处罚。',
      rollover: '每日 {refresh} 系统刷新：新的一天，{dayType}任务已发布',
      penaltyTitle: '未完成处罚已结算',
      penaltyEncourage: '新的一天任务已刷新。系统只记录结果，不定义你——今天把场子找回来。',
      penaltyBtn: '知耻后勇 · 开始今天',
      rewardTitle: '任务完成',
      rewardBtn: '收下奖励',
      chestTitle: '完美日宝箱已开启',
      contractStart: '契约已签订：{name}，连续 {days} 天完成全部每日任务。违约将进入补签流程。',
      contractBroken: '契约中断：{date} 未完成全部每日任务，补签窗口已开启，请在下一个 {refresh} 前补签。',
      contractDone: '契约达成：{name}已履行，奖励已发放。',
      contractFail: '契约失效：{name}补签超时，本次契约终止。',
      makeupDone: '补签成功，契约已恢复，请继续履行剩余天数。',
      eventSupply: '检测到系统补给，已投递至今日终端。',
      eventTrial: '检测到隐藏试炼，是否接受由宿主决定。',
      eventBuff: '检测到临时状态增益：{name}。',
      trialDone: '隐藏试炼已完成，额外奖励已发放。',
      shopBought: '兑换成功：{name}。',
      emptyTerminal: '暂无系统公告。',
      restDay: '恢复日',
      trainDay: '训练日',
    },
  },
  sharp: {
    id: 'sharp',
    name: '毒舌督促',
    short: '毒舌',
    icon: 'zap',
    tone: 'strength',
    desc: '嘴下不留情，专治“明天再练”。',
    sample: '06:00 已到，任务已刷新。别告诉我你连 20 分钟都挤不出来。',
    lines: {
      ready: '06:00 已过，任务已刷新。{refresh} 前清空有宝箱，别告诉我你连这点都做不到。',
      recovery: '今天是恢复日，拉伸不是放假。漏做照样扣属性，系统可不听借口。',
      custom: '自定义课表「{name}」生效了。自己排的计划，跪着也要练完。',
      done: '今日全清。行吧，今天算你有点东西，肌肉不会白长。',
      penaltyWarn: '违约预警：{refresh} 前练不完，{points} 点属性当场蒸发。自己看着办。',
      penaltySafe: '今天全清完了，{refresh} 结算时系统找不到扣你的理由。',
      rollover: '每日 {refresh} 系统刷新：新的一天，{dayType}任务已发布，别再拖到最后一小时。',
      penaltyTitle: '偷懒账单已送达',
      penaltyEncourage: '新的一天任务已经摆在你面前。昨天欠的已经扣了，今天别再让系统看笑话。',
      penaltyBtn: '认栽 · 今天练回来',
      rewardTitle: '这次算你完成',
      rewardBtn: '勉强收下',
      chestTitle: '完美日宝箱已开启',
      contractStart: '契约签了：{name}，{days} 天全清。做不到就等着补签或当众失效吧。',
      contractBroken: '契约断了：{date} 没练完。要么花自由点，要么做补签训练，下一个 {refresh} 前给个交代。',
      contractDone: '契约达成：{name}完成。这次没得挑，确实是你自己挣来的。',
      contractFail: '契约作废：{name}补签超时，系统对你的信任清零。',
      makeupDone: '补签完成，契约续上了。下次别给自己找这种麻烦。',
      eventSupply: '算你走运，系统补给到账了，赶紧领。',
      eventTrial: '隐藏试炼出现了。怕累就跳过，反正系统会记着。',
      eventBuff: '临时增益已生效：{name}。难得系统心情好，抓紧练。',
      trialDone: '试炼打完了，奖励拿好，别指望每天都有人给你兜底。',
      shopBought: '兑换成功：{name}。花自由点的时候倒是一点不心疼。',
      emptyTerminal: '终端安静得很，因为你还什么都没做。',
      restDay: '恢复日',
      trainDay: '训练日',
    },
  },
  gentle: {
    id: 'gentle',
    name: '温柔陪伴',
    short: '温柔',
    icon: 'heartPulse',
    tone: 'vitality',
    desc: '像一位耐心的搭档，提醒你也在肯定你。',
    sample: '新的一天开始啦，任务已经为你准备好，按自己的节奏来就好。',
    lines: {
      ready: '新的一天开始啦，今日任务已为你准备好。{refresh} 前慢慢完成，宝箱在等你。',
      recovery: '今天是无压力的恢复日，做做拉伸和放松，同样计入连续打卡，别忘了照顾自己。',
      custom: '你安排的「{name}」已经准备好，按自己的节奏完成全部项目，宝箱就会出现。',
      done: '今天的任务全部完成啦，辛苦你了，好好吃饭、好好休息，肌肉正在悄悄生长。',
      penaltyWarn: '还有任务没完成哦。若 {refresh} 前仍未完成，会扣除 {points} 点属性，现在开始还来得及。',
      penaltySafe: '今天已经全部完成，{refresh} 结算时不会扣属性啦，安心休息吧。',
      rollover: '每日 {refresh} 系统刷新：新的一天开始啦，{dayType}任务已为你准备好。',
      penaltyTitle: '违约结算 · 没关系，我们重新开始',
      penaltyEncourage: '新的一天已经为你准备好了。一次没做好不代表什么，今天按自己的节奏继续就好。',
      penaltyBtn: '重新出发 · 看看今天',
      rewardTitle: '任务完成',
      rewardBtn: '收下这份成长',
      chestTitle: '完美日宝箱已开启',
      contractStart: '已和你定下{name}：接下来 {days} 天一起完成每日任务，中途累了也有补救的机会。',
      contractBroken: '{date} 的任务没来得及完成，契约先暂停一下。下一个 {refresh} 前可以补签，不着急。',
      contractDone: '恭喜你，{name}已经完成！这一路的坚持，系统都看在眼里。',
      contractFail: '这次的{name}先告一段落啦，没关系的，调整好状态随时可以重新开始。',
      makeupDone: '补签完成，契约又接上啦，继续按自己的节奏来。',
      eventSupply: '今天有一份小补给送到，记得收下哦。',
      eventTrial: '出现了一个隐藏试炼，想挑战的话就接受，不想也没关系。',
      eventBuff: '今天有一个温暖的小增益：{name}，练起来会更有成就感。',
      trialDone: '隐藏试炼完成啦，额外奖励已经送到你手里。',
      shopBought: '兑换成功：{name}，希望它能在需要的时候帮到你。',
      emptyTerminal: '公告栏现在空空的，开始行动后这里就会热闹起来。',
      restDay: '恢复日',
      trainDay: '训练日',
    },
  },
};

/* ------------------------------- 连续契约 --------------------------------- */

export const MAKEUP_COST = 3;
export const CONTRACT_ORDER = [7, 30];

export const CONTRACTS = {
  7: {
    days: 7,
    name: '七日契约',
    titleId: 'week_keeper',
    freePoints: 3,
    exp: 120,
    desc: '连续 7 天完成全部每日任务。中途违约可消耗 3 自由属性点或完成一次补签训练挽回。',
  },
  30: {
    days: 30,
    name: '月之契约',
    titleId: 'month_keeper',
    freePoints: 10,
    exp: 400,
    desc: '连续 30 天完成全部每日任务，获得月度称号与丰厚奖励。',
  },
};

/* ------------------------------- 称号与商店 ------------------------------- */

export const TITLES_CATALOG = [
  { id: 'dawn', name: '破晓行者', tone: 'gold', desc: '系统商店称号', source: 'shop' },
  {
    id: 'iron',
    name: '钢铁之心',
    tone: 'physique',
    desc: '系统商店称号 · 需最长连续打卡达到 7 天',
    source: 'shop',
    require: { type: 'streak', value: 7 },
  },
  {
    id: 'flame',
    name: '不灭薪火',
    tone: 'strength',
    desc: '系统商店称号 · 需宿主等级达到 Lv.5',
    source: 'shop',
    require: { type: 'level', value: 5 },
  },
  { id: 'week_keeper', name: '七日守约者', tone: 'vitality', desc: '达成七日契约获得', source: 'contract', contract: 7 },
  { id: 'month_keeper', name: '月之守约者', tone: 'flexibility', desc: '达成月之契约获得', source: 'contract', contract: 30 },
];

export const SHOP_ITEMS = [
  {
    id: 'title_dawn',
    type: 'title',
    titleId: 'dawn',
    name: '破晓行者',
    cost: 2,
    icon: 'sun',
    tone: 'gold',
    desc: '称号 · 兑换后可在商店装备，显示在宿主面板',
  },
  {
    id: 'title_iron',
    type: 'title',
    titleId: 'iron',
    name: '钢铁之心',
    cost: 4,
    icon: 'shield',
    tone: 'physique',
    desc: '称号 · 需最长连续打卡达到 7 天',
  },
  {
    id: 'title_flame',
    type: 'title',
    titleId: 'flame',
    name: '不灭薪火',
    cost: 6,
    icon: 'flame',
    tone: 'strength',
    desc: '称号 · 需宿主等级达到 Lv.5',
  },
  {
    id: 'potion',
    type: 'item',
    name: '恢复药剂',
    cost: 3,
    icon: 'heartPulse',
    tone: 'vitality',
    desc: '下一次违约处罚扣除属性减少 50%（结算时自动使用）',
  },
  {
    id: 'charm',
    type: 'item',
    name: '免罚护符',
    cost: 6,
    icon: 'shield',
    tone: 'flexibility',
    desc: '下一次违约处罚完全豁免（结算时自动使用）',
  },
  {
    id: 'double_exp',
    type: 'item',
    name: '双倍经验卡',
    cost: 2,
    icon: 'zap',
    tone: 'gold',
    desc: '下一次完成任务获得的经验 ×2（完成后自动使用）',
  },
];

export const SHOP_BY_ID = Object.fromEntries(SHOP_ITEMS.map((item) => [item.id, item]));
export const INVENTORY_IDS = ['potion', 'charm', 'double_exp'];

/* ------------------------------- 支线任务 --------------------------------- */

export const SIDE_QUESTS = [
  {
    id: 'sq_custom_1',
    name: '自创流派',
    desc: '完成 1 次自定义训练项目',
    metric: 'customTasks',
    target: 1,
    reward: { exp: 40, freePoints: 1 },
    icon: 'sliders',
    tone: 'flexibility',
  },
  {
    id: 'sq_trial_1',
    name: '奇遇探索者',
    desc: '完成 1 次隐藏试炼',
    metric: 'trials',
    target: 1,
    reward: { exp: 50, freePoints: 1 },
    icon: 'sparkles',
    tone: 'gold',
  },
  {
    id: 'sq_shop_1',
    name: '系统交易',
    desc: '在系统商店完成 1 次兑换',
    metric: 'purchases',
    target: 1,
    reward: { exp: 30 },
    icon: 'bag',
    tone: 'gold',
  },
  {
    id: 'sq_cardio_60',
    name: '心肺筑基',
    desc: '累计完成 60 分钟有氧类任务',
    metric: 'cardioMinutes',
    target: 60,
    reward: { exp: 60 },
    icon: 'heartPulse',
    tone: 'cardio',
  },
  {
    id: 'sq_stretch_5',
    name: '柔韧初开',
    desc: '累计完成 5 次拉伸 / 恢复任务',
    metric: 'flexTasks',
    target: 5,
    reward: { exp: 50, freePoints: 1 },
    icon: 'stretch',
    tone: 'flexibility',
  },
  {
    id: 'sq_clear_3',
    name: '三日完美',
    desc: '累计开启 3 次完美日宝箱',
    metric: 'clears',
    target: 3,
    reward: { freePoints: 1, exp: 30 },
    icon: 'gift',
    tone: 'vitality',
  },
  {
    id: 'sq_minutes_300',
    name: '三百分钟',
    desc: '累计训练达到 300 分钟',
    metric: 'minutes',
    target: 300,
    reward: { exp: 100, freePoints: 1 },
    icon: 'clock',
    tone: 'endurance',
  },
  {
    id: 'sq_codex_10',
    name: '动作收藏家',
    desc: '动作图鉴解锁 10 个动作',
    metric: 'codex',
    target: 10,
    reward: { exp: 80 },
    icon: 'book',
    tone: 'physique',
  },
];

/* ---------------------------- 自定义 · 周期与结构 --------------------------- */

export const CYCLE_MODES = {
  every: { id: 'every', name: '每周', short: '每周', desc: '每个勾选的星期都生效' },
  odd: { id: 'odd', name: '单周', short: '单周', desc: '以开始日期所在周为第 1 周，仅单数周生效' },
  even: { id: 'even', name: '双周', short: '双周', desc: '以开始日期所在周为第 1 周，仅双数周生效' },
  cycle: { id: 'cycle', name: '循环', short: '循环', desc: '每 N 周执行 1 周（第 1 周生效，其余周休息）' },
};
export const CYCLE_ORDER = ['every', 'odd', 'even', 'cycle'];
export const CYCLE_WEEKS_MIN = 2;
export const CYCLE_WEEKS_MAX = 8;

export const CUSTOM_PROGRESSION = {
  flat: { id: 'flat', name: '恒定', desc: '每一组次数相同' },
  drop: { id: 'drop', name: '递减', desc: '每组次数递减 20%（最少 1 次）' },
  climb: { id: 'climb', name: '递增', desc: '从约 60% 起步，逐组递增至目标次数' },
};
export const CUSTOM_PROGRESSION_ORDER = ['flat', 'drop', 'climb'];

export const CIRCUIT_LIMITS = { roundsMin: 2, roundsMax: 10, restMin: 5, restMax: 300 };

/* ------------------------------- 模板市场 --------------------------------- */

const tpl = (o) => ({
  sets: 3,
  reps: 12,
  secs: 30,
  minutes: 8,
  rest: 45,
  perSide: false,
  intensity: 'medium',
  focus: 'auto',
  equipment: '',
  load: '',
  target: '',
  cues: [],
  progression: 'flat',
  superset: false,
  ...o,
});

export const TEMPLATES = [
  {
    id: 'tpl_dorm_dumbbell',
    name: '宿舍哑铃增肌',
    note: '一对哑铃练全身，推、拉、蹲、核心各一项',
    days: [1, 3, 5],
    tasks: [
      tpl({ name: '哑铃卧推', kind: 'equipment', mode: 'reps', sets: 4, reps: 12, rest: 60, equipment: '哑铃', load: '8kg × 2', target: '胸 · 肩 · 三头' }),
      tpl({ name: '单臂哑铃划船', kind: 'equipment', mode: 'reps', sets: 3, reps: 12, perSide: true, rest: 45, equipment: '哑铃', load: '8kg', target: '背部 · 二头' }),
      tpl({ name: '哑铃深蹲', kind: 'equipment', mode: 'reps', sets: 4, reps: 10, rest: 60, equipment: '哑铃', load: '8kg × 2', target: '股四头 · 臀' }),
      tpl({ name: '平板支撑', kind: 'bodyweight', mode: 'hold', sets: 3, secs: 45, rest: 40, target: '核心' }),
    ],
  },
  {
    id: 'tpl_morning_run',
    name: '晨跑唤醒',
    note: '热身 → 慢跑 → 拉伸，适合作为清晨有氧日',
    days: [2, 4, 6],
    tasks: [
      tpl({ name: '动态热身', kind: 'stretch', mode: 'duration', minutes: 5, target: '全身关节', cues: ['原地高抬腿 1 分钟', '肩绕环与髋绕环各 1 分钟', '弓步转体左右各 8 次'] }),
      tpl({ name: '户外慢跑', kind: 'cardio', mode: 'duration', minutes: 20, equipment: '户外', load: '轻松配速', intensity: 'medium', focus: 'vitality' }),
      tpl({ name: '跑后拉伸', kind: 'stretch', mode: 'duration', minutes: 8, target: '下肢 · 小腿 · 髋' }),
    ],
  },
  {
    id: 'tpl_office_stretch',
    name: '办公室拉伸',
    note: '久坐党的肩颈腰背放松，午休或下班都能做',
    days: [1, 2, 3, 4, 5],
    tasks: [
      tpl({ name: '颈肩放松', kind: 'stretch', mode: 'duration', minutes: 6, target: '颈部 · 斜方肌' }),
      tpl({ name: '猫牛式', kind: 'stretch', mode: 'reps', sets: 3, reps: 10, rest: 30, target: '脊柱' }),
      tpl({ name: '靠墙天使', kind: 'stretch', mode: 'reps', sets: 3, reps: 12, rest: 30, target: '肩背 · 胸椎' }),
      tpl({ name: '全身拉伸', kind: 'stretch', mode: 'duration', minutes: 10, target: '全身' }),
    ],
  },
  {
    id: 'tpl_core_circuit',
    name: '核心循环燃脂',
    note: '4 个动作循环 3 轮，轮间休息 60 秒，时间紧也能练',
    days: [2, 4],
    circuit: { enabled: true, rounds: 3, rest: 60 },
    tasks: [
      tpl({ name: '标准俯卧撑', kind: 'bodyweight', mode: 'reps', reps: 12, rest: 20, target: '胸 · 肩 · 三头' }),
      tpl({ name: '自重深蹲', kind: 'bodyweight', mode: 'reps', reps: 15, rest: 20, target: '腿 · 臀' }),
      tpl({ name: '登山跑', kind: 'bodyweight', mode: 'hold', secs: 30, rest: 20, target: '核心 · 心肺' }),
      tpl({ name: '开合跳', kind: 'cardio', mode: 'reps', reps: 30, rest: 20, target: '全身 · 心肺' }),
    ],
  },
  {
    id: 'tpl_pyramid_push',
    name: '阶梯俯卧撑',
    note: '递增组数 + 超级组，专攻推力与核心稳定',
    days: [1, 4, 6],
    tasks: [
      tpl({ name: '跪姿俯卧撑', kind: 'bodyweight', mode: 'reps', sets: 4, reps: 12, rest: 40, progression: 'climb', superset: true, target: '胸 · 肩 · 三头' }),
      tpl({ name: '标准俯卧撑', kind: 'bodyweight', mode: 'reps', sets: 3, reps: 10, rest: 45, superset: true, target: '胸 · 肩 · 三头' }),
      tpl({ name: '平板支撑', kind: 'bodyweight', mode: 'hold', sets: 3, secs: 45, rest: 40, target: '核心' }),
      tpl({ name: '全身拉伸', kind: 'stretch', mode: 'duration', minutes: 6, target: '全身' }),
    ],
  },
];

export const TEMPLATE_BY_ID = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));
