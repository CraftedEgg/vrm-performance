import { type PoseChannel } from './pose.js';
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
export declare function sampleNative(keys: NativeKey[], t: number): number;
export interface PerformanceStageOptions {
    apply: (channel: string, offset: number) => void;
    now?: () => number;
}
/** 一帧一帧播放 performance 命令的舞台。 */
export declare class PerformanceStage {
    private readonly _apply;
    private readonly _now;
    private _beats;
    constructor({ apply, now }: PerformanceStageOptions);
    /** 当前排队的 beat 数（含还没到时间的）。 */
    get activeCount(): number;
    /**
     * 接受一条 performance 命令（CompanionPerformance 的 send 回调直接给这里）。
     * 新的一次表演会替换掉旧的未播完 beat。
     */
    play(message: StageMessageInput | null | undefined, nowMs?: number): void;
    /** 每帧调用一次。宿主基础姿态之后、写入 VRM 之前。 */
    update(nowMs?: number): void;
    /** 立刻清空所有未播完的 beat。打断、停止、切角色时调用。 */
    stop(): void;
    /** 轨道的通道名是否在标准姿态轴里。宿主可以用它做诊断。 */
    static isPoseChannel(channel: string): channel is PoseChannel;
}
