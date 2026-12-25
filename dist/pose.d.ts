export declare const poseAxes: readonly ["eyeX", "eyeY", "eyeSquint", "headX", "headY", "headZ", "bodyX", "bodyY", "bodyZ", "mouthForm", "mouthOpen", "offsetX", "offsetY"];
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
export declare const poseRanges: Readonly<Record<PoseChannel, readonly [number, number]>>;
export declare const neutralPose: Readonly<Pose>;
export declare function isPoseChannel(value: string): value is PoseChannel;
export declare function clampPoseValue(channel: PoseChannel, value: number): number;
/** 补齐缺失轴并夹到合法区间。 */
export declare function normalizePose(partial: Partial<Pose> | null | undefined): Pose;
/** 把一个姿态增量加在基准姿态上，再夹回各轴合法区间。 */
export declare function addPoseOffsets(base: Pose, offsets: PoseOffsets | null | undefined): Pose;
/**
 * 一帧的表演偏移累加器。宿主每帧：
 *   stage 的 apply 回调调用 accumulator.add(channel, off)
 *   const pose = accumulator.applyTo(basePose);
 *   writer.setPose(ownerId, pose);
 */
export declare class PoseAccumulator {
    private readonly _values;
    add(channel: PoseChannel, offset: number): void;
    clear(): void;
    get values(): Readonly<PoseOffsets>;
    get active(): boolean;
    applyTo(base: Pose): Pose;
}
