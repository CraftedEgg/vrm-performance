// 运行时适配器：把 CompanionPerformance 发出来的 performance 命令逐帧变成
// 加性偏移。与 Live2D/Cubism 版本保持相同的 beat 格式，但偏移单位是归一化姿态轴。
//
// 这一层不拥有骨骼、不拥有渲染，只需要一个 apply(channel, offset) 回调。
// VRM 宿主通常把回调接到 PoseOffsets，然后把结果交给自己的 pose writer：
//
//   const accumulator = new PoseAccumulator();
//   const stage = new PerformanceStage({
//     apply: (channel, offset) => accumulator.add(channel as PoseChannel, offset),
//   });
//
//   // 每帧：accumulator.clear(); stage.update(now); writer.setPose(accumulator.applyTo(base));
//
// 必须把 stage.update 放在宿主基础姿态计算之后、最终写入 VRM 之前。

import { isPoseChannel, type PoseChannel } from './pose.js';

/** [t, 归一化偏移]。 */
export type NativeKey = [number, number];

/** 清理过的 tracks：只含可用轨道。 */
export type CleanTracks = Record<string, NativeKey[]>;

export interface StageBeatInput {
  at?: number;
  ms?: number;
  tracks?: unknown;
}

export interface StageMessageInput {
  beats?: StageBeatInput[];
}

/** 在 [t, value] 关键帧上取 t 处的值，smoothstep 插值。 */
export function sampleNative(keys: NativeKey[], t: number): number {
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1] = keys[i];
      const k = t1 - t0 === 0 ? 1 : (t - t0) / (t1 - t0);
      const smooth = k * k * (3 - 2 * k);
      return v0 + (v1 - v0) * smooth;
    }
  }
  return keys[keys.length - 1][1];
}

/** 只挡坏结构/NaN；范围、归零和限幅已经由 shape.ts / mixer.ts 检查过。 */
function cleanTracks(raw: unknown): CleanTracks | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean: CleanTracks = {};
  let kept = 0;
  for (const [channel, keys] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(keys) || keys.length < 2) continue;
    const usable = keys.every(
      (k): k is NativeKey =>
        Array.isArray(k) && k.length === 2 && Number.isFinite(k[0]) && Number.isFinite(k[1]),
    );
    if (!usable) continue;
    clean[channel] = keys as NativeKey[];
    kept++;
  }
  return kept > 0 ? clean : null;
}

function defaultNow(): number {
  const g = globalThis as { performance?: { now?: () => number } };
  return g.performance !== undefined && typeof g.performance.now === 'function'
    ? g.performance.now()
    : Date.now();
}

interface ActiveBeat {
  startMs: number;
  ms: number;
  tracks: CleanTracks;
}

export interface PerformanceStageOptions {
  apply: (channel: string, offset: number) => void;
  now?: () => number;
}

/** 一帧一帧播放 performance 命令的舞台。 */
export class PerformanceStage {
  private readonly _apply: (channel: string, offset: number) => void;
  private readonly _now: () => number;
  private _beats: ActiveBeat[] = [];

  constructor({ apply, now = defaultNow }: PerformanceStageOptions) {
    this._apply = apply;
    this._now = now;
  }

  /** 当前排队的 beat 数（含还没到时间的）。 */
  get activeCount(): number {
    return this._beats.length;
  }

  /**
   * 接受一条 performance 命令（CompanionPerformance 的 send 回调直接给这里）。
   * 新的一次表演会替换掉旧的未播完 beat。
   */
  play(message: StageMessageInput | null | undefined, nowMs: number = this._now()): void {
    this._beats = [];
    if (message === null || typeof message !== 'object' || !Array.isArray(message.beats)) return;

    for (const beat of message.beats) {
      if (beat === null || typeof beat !== 'object') continue;
      const ms = Number(beat.ms);
      if (!Number.isFinite(ms) || ms <= 0) continue;
      const tracks = cleanTracks(beat.tracks);
      if (tracks === null) continue;
      const at = Number(beat.at);
      const startMs = nowMs + (Number.isFinite(at) && at > 0 ? at : 0);
      this._beats.push({ startMs, ms, tracks });
    }
  }

  /** 每帧调用一次。宿主基础姿态之后、写入 VRM 之前。 */
  update(nowMs: number = this._now()): void {
    const keep: ActiveBeat[] = [];
    for (const beat of this._beats) {
      if (nowMs < beat.startMs) {
        keep.push(beat);
        continue;
      }
      const p = (nowMs - beat.startMs) / beat.ms;
      if (p >= 1) continue;
      keep.push(beat);
      for (const [channel, keys] of Object.entries(beat.tracks)) {
        this._apply(channel, sampleNative(keys, p));
      }
    }
    this._beats = keep;
  }

  /** 立刻清空所有未播完的 beat。打断、停止、切角色时调用。 */
  stop(): void {
    this._beats = [];
  }

  /** 轨道的通道名是否在标准姿态轴里。宿主可以用它做诊断。 */
  static isPoseChannel(channel: string): channel is PoseChannel {
    return isPoseChannel(channel);
  }
}
