// 表演语法：模型只负责按这张表渲染，不负责发明。
//
// 这里是「人味」的唯一来源。头颈节奏、收势比发力慢多少、同时能主导几个参数——
// 这些不是模型能悟出来的，是写死的。VRM 的表演曲线只是把坐标从 Cubism 参数
// 换成了归一化姿态轴；速度上限、强度语义、重复策略和软规则保持一致。
//
// 轨道值是加性、首尾归零的归一化偏移：头/身体轴 -1..1，eyeSquint/mouthOpen 以
// 0 为中性，其余轴以 0 为中性。宿主适配器负责映射到 VRM 骨骼旋转/BlendShape。

import { poseAxes, poseRanges, type PoseChannel } from './pose.js';

export type { PoseChannel } from './pose.js';

/** 全部标准姿态轴（闭集）。轨道名必须从这里选。 */
export const STANDARD_POSE_CHANNELS: readonly PoseChannel[] = poseAxes;

/** 每个轴的合法区间。 */
export const poseParams: Readonly<Record<PoseChannel, readonly [number, number]>> = poseRanges;

/**
 * 一条轨道允许请求多大的归一化偏移。
 *
 * 姿态轴本身是归一化坐标，所以满幅都是 1；宿主把 1 解释成“该轴允许的最大动作”，
 * 例如头转 30°、身体倾斜 10°、视线到边缘。
 */
export const maxDelta: Readonly<Record<PoseChannel, number>> = Object.freeze({
  eyeX: 1,
  eyeY: 1,
  eyeSquint: 1,
  headX: 1,
  headY: 1,
  headZ: 1,
  bodyX: 1,
  bodyY: 1,
  bodyZ: 1,
  mouthForm: 1,
  mouthOpen: 1,
  offsetX: 1,
  offsetY: 1,
});

/**
 * 每秒最多变化多少归一化单位。
 *
 * 这是确定性的，模型碰不到。任何曲线落地都被这个速度上限压平，所以最坏的结果
 * 是「动作变小/变慢」，不会突然把脖子拧断。
 */
export const maxDeltaPerSecond: Readonly<Record<PoseChannel, number>> = Object.freeze({
  eyeX: 4.0,
  eyeY: 4.0,
  eyeSquint: 3.0,
  headX: 3.0,
  headY: 3.0,
  headZ: 3.0,
  bodyX: 1.8,
  bodyY: 1.8,
  bodyZ: 1.8,
  mouthForm: 2.5,
  mouthOpen: 4.0,
  offsetX: 2.0,
  offsetY: 2.0,
});

/** 一段动作的时长边界，毫秒。 */
export const minActionMs = 120;
export const maxActionMs = 12000;

/** 中文口播大约每秒多少字。只用来估一句台词有多久。 */
export const speechCharsPerSecond = 6.5;

/** 一次演出最长能摊到原时长的几倍。再长就是慢动作。 */
export const maxSpeechStretch = 1.8;

/** 一句台词大概念多久，毫秒。夹在 minActionMs 和 maxActionMs 之间。 */
export function speechMsForText(text: string): number {
  const chars = [...String(text ?? '')].filter((ch) => (ch.codePointAt(0) ?? 0) > 0x20).length;
  if (chars === 0) return minActionMs;
  const ms = Math.round((chars * 1000) / speechCharsPerSecond);
  return Math.min(maxActionMs, Math.max(minActionMs, ms));
}

// ── 重复抑制 ──────────────────────────────────────────────────────────────

/** 同一个意思又说了一次时，要不要重写一条动作。 */
export const PerfRepeatPolicy = Object.freeze({
  off: 'off',
  limited: 'limited',
  eager: 'eager',
} as const);

export type PerfRepeatPolicyValue = (typeof PerfRepeatPolicy)[keyof typeof PerfRepeatPolicy];

/** 多久之内算「又说了一次」。 */
export const repeatWindowMs = 20000;

/** limited 策略每分钟最多改写几次。 */
export const repeatRewritePerMinute = 2;

/** 把设置里存的字符串读成策略；认不出来就当默认 limited。 */
export function perfRepeatPolicyFrom(stored: unknown): PerfRepeatPolicyValue {
  for (const policy of Object.values(PerfRepeatPolicy)) {
    if (policy === stored) return policy;
  }
  return PerfRepeatPolicy.limited;
}

// ── 软规则诊断（判据函数在 shape.ts） ────────────────────────────────────

/** 一个参数的峰值位移达到它上限的多少，才算「明显在动」。 */
export const dominantShare = 0.35;

/** 收势应该比起手慢多少倍。低于这个数就是「弹出去、弹回来」。 */
export const minRiseReturnRatio = 1.2;

/** 少于这么多关键帧的轨道是直上直下，看着机械。 */
export const mechanicalKeyframes = 3;

/** 一条轨道的关键帧数量边界。 */
export const minKeyframes = 2;
export const maxKeyframes = 12;

/** 轨道首尾必须贴住 0（归一化值），容差。 */
export const neutralEpsilon = 0.02;

/** 轨道首尾时间必须贴住 0 和 1，容差。 */
export const edgeTimeEpsilon = 0.05;

/** 立场标签的闭集。供上层做情绪/表情册映射，姿态轨道本身不强制使用。 */
export const stanceVocabulary: ReadonlySet<string> = new Set([
  'calm',
  'happy',
  'shy',
  'sad',
  'angry',
  'surprised',
  'confused',
  'smug',
  'sleepy',
  'worried',
  'dizzy',
]);

// ── 给提示词和混合器用的语法表 ────────────────────────────────────────────

/** 相位领先：后者比前者晚启动多少毫秒。 */
export const leadTimeMs: Readonly<Record<string, readonly [number, number]>> = Object.freeze({
  eyeBeforeHead: [120, 180],
  headBeforeBody: [60, 120],
});

/** 收势比发力慢多少倍。 */
export const returnSlowdown: readonly [number, number] = [1.45, 2.0];

/** 同时主导的参数上限。 */
export const maxDominantParams = 3;

/** 微颤幅度上限（归一化单位）。 */
export const microOscMaxDeg = 0.04;

// ── 读模型输出用的小工具 ──────────────────────────────────────────────────

/** 读一个有限 double；不是数字返回 null。 */
export function asFiniteDouble(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (s === '') return null;
    const value = Number(s);
    return Number.isFinite(value) ? value : null;
  }
  return null;
}

/** 读一个整数；不是数字返回 null。 */
export function asInt(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw) : null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (s === '') return null;
    const value = Number(s);
    return Number.isFinite(value) ? Math.round(value) : null;
  }
  return null;
}

/** 把强度夹到 0–1。非有限值按满强度处理。 */
export function unitFraction(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1.0;
}

/**
 * 语义键归一：小写，非字母数字一律压成下划线，去首尾下划线。
 *
 * 注意：只认 a-z0-9，中文键会被压成空串（调用方会把它记成一条 skipped 追踪）。
 */
export function normalizeSemantic(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}
