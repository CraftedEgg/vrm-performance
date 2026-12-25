// 归一化姿态：VRM 表演层的公共坐标系。
//
// 这组通道与 AIRI / MAGIC 的 Pose 轴一致，但库本身不依赖 AIRI、three-vrm 或任何
// 渲染框架。宿主只要把这里的归一化偏移映射到自己的 VRM 人形骨骼、look-at 或
// BlendShape 控制器即可；因此任何支持 VRM 的软件都能接入同一套表演曲线。
//
// 轴语义：
//   eyeX / eyeY          视线偏移（-1 左/下 … +1 右/上）
//   eyeSquint            眯眼 0（睁开）… 1（闭/笑眯）
//   headX / headY / headZ 头部 yaw / pitch / roll
//   bodyX / bodyY / bodyZ 身体 yaw / pitch / roll
//   mouthForm            嘴形 -1（撇/皱眉）… +1（笑）
//   mouthOpen            张口 0（闭）… 1（张开）
//   offsetX / offsetY    模型整体平移 -1 … +1
//
// 这些是“语义姿态轴”，不是具体骨骼的欧拉角：VRM 0.x / 1.0 的朝向差异、骨骼
// 分配（neck/head、spine/chest）和角度上限由宿主适配器决定。

export const poseAxes = [
  'eyeX',
  'eyeY',
  'eyeSquint',
  'headX',
  'headY',
  'headZ',
  'bodyX',
  'bodyY',
  'bodyZ',
  'mouthForm',
  'mouthOpen',
  'offsetX',
  'offsetY',
] as const;

/** 一个完整姿态，每个轴都是归一化值。 */
export interface Pose {
  eyeX: number;
  eyeY: number;
  eyeSquint: number;
  headX: number;
  headY: number;
  headZ: number;
  bodyX: number;
  bodyY: number;
  bodyZ: number;
  mouthForm: number;
  mouthOpen: number;
  offsetX: number;
  offsetY: number;
}

export type PoseChannel = (typeof poseAxes)[number];

/** 只有被动过的轴；空对象表示中性增量。 */
export type PoseOffsets = Partial<Record<PoseChannel, number>>;

/** 每个轴的合法区间。0..1 的轴加性偏移后会被夹回区间。 */
export const poseRanges: Readonly<Record<PoseChannel, readonly [number, number]>> = Object.freeze({
  eyeX: [-1, 1],
  eyeY: [-1, 1],
  eyeSquint: [0, 1],
  headX: [-1, 1],
  headY: [-1, 1],
  headZ: [-1, 1],
  bodyX: [-1, 1],
  bodyY: [-1, 1],
  bodyZ: [-1, 1],
  mouthForm: [-1, 1],
  mouthOpen: [0, 1],
  offsetX: [-1, 1],
  offsetY: [-1, 1],
});

export const neutralPose: Readonly<Pose> = Object.freeze({
  eyeX: 0,
  eyeY: 0,
  eyeSquint: 0,
  headX: 0,
  headY: 0,
  headZ: 0,
  bodyX: 0,
  bodyY: 0,
  bodyZ: 0,
  mouthForm: 0,
  mouthOpen: 0,
  offsetX: 0,
  offsetY: 0,
});

export function isPoseChannel(value: string): value is PoseChannel {
  return Object.prototype.hasOwnProperty.call(poseRanges, value);
}

export function clampPoseValue(channel: PoseChannel, value: number): number {
  if (!Number.isFinite(value)) return 0;
  const [min, max] = poseRanges[channel];
  return Math.min(max, Math.max(min, value));
}

/** 补齐缺失轴并夹到合法区间。 */
export function normalizePose(partial: Partial<Pose> | null | undefined): Pose {
  const out: Record<string, number> = { ...neutralPose };
  if (partial !== null && partial !== undefined) {
    for (const axis of poseAxes) {
      const value = partial[axis];
      if (typeof value === 'number' && Number.isFinite(value)) out[axis] = clampPoseValue(axis, value);
    }
  }
  return out as unknown as Pose;
}

/** 把一个姿态增量加在基准姿态上，再夹回各轴合法区间。 */
export function addPoseOffsets(base: Pose, offsets: PoseOffsets | null | undefined): Pose {
  const out: Record<string, number> = { ...neutralPose };
  for (const axis of poseAxes) {
    const b = Number.isFinite(base[axis]) ? base[axis] : 0;
    const o = offsets !== null && offsets !== undefined && Number.isFinite(offsets[axis])
      ? offsets[axis] as number
      : 0;
    out[axis] = clampPoseValue(axis, b + o);
  }
  return out as unknown as Pose;
}

/**
 * 一帧的表演偏移累加器。宿主每帧：
 *   stage 的 apply 回调调用 accumulator.add(channel, off)
 *   const pose = accumulator.applyTo(basePose);
 *   writer.setPose(ownerId, pose);
 */
export class PoseAccumulator {
  private readonly _values: PoseOffsets = {};

  add(channel: PoseChannel, offset: number): void {
    if (!Number.isFinite(offset)) return;
    const current = this._values[channel] ?? 0;
    this._values[channel] = current + offset;
  }

  clear(): void {
    for (const axis of poseAxes) delete this._values[axis];
  }

  get values(): Readonly<PoseOffsets> {
    return this._values;
  }

  get active(): boolean {
    return poseAxes.some((axis) => Math.abs(this._values[axis] ?? 0) > 1e-12);
  }

  applyTo(base: Pose): Pose {
    return addPoseOffsets(base, this._values);
  }
}
