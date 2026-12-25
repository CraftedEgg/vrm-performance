import type { Pose } from './pose.js';
export interface Quaternion {
    x: number;
    y: number;
    z: number;
    w: number;
}
export interface RootOffset {
    x: number;
    y: number;
    z: number;
}
export type HumanoidRotationBone = 'neck' | 'head' | 'spine' | 'chest' | 'upperChest';
export type HumanoidPoseBone = HumanoidRotationBone;
export interface HumanoidPoseTargets {
    /** 归一化 humanoid 骨骼的局部旋转（相对归一化静止姿态）。 */
    bones: Partial<Record<HumanoidRotationBone, Quaternion>>;
    /** 以米为单位的整体位移（Z 恒为 0）。 */
    rootOffset: RootOffset;
    /** 未包含在骨骼旋转里的姿态轴；宿主应映射到 lookAt / BlendShape。 */
    face: {
        eyeX: number;
        eyeY: number;
        eyeSquint: number;
        mouthForm: number;
        mouthOpen: number;
    };
}
export interface BodyBoneShare {
    name: HumanoidRotationBone;
    share: number;
}
export interface HumanoidPoseOptions {
    headYawDeg?: number;
    headPitchDeg?: number;
    headRollDeg?: number;
    /** 头部旋转分配给 neck 的比例，剩余给 head。默认 0.35。 */
    neckShare?: number;
    bodyYawDeg?: number;
    bodyPitchDeg?: number;
    bodyRollDeg?: number;
    /** 身体旋转在各脊柱骨骼上的分配；默认 spine/chest/upperChest = 45/35/20%。 */
    bodyBones?: readonly BodyBoneShare[];
    /** offsetX/offsetY 为 1 时的平移距离（米）。默认 0.15。 */
    offsetMeters?: number;
    /** 单轴符号翻转，供 VRM 0.x 或不同朝向的 rig 使用。 */
    signs?: Partial<Record<'headX' | 'headY' | 'headZ' | 'bodyX' | 'bodyY' | 'bodyZ' | 'offsetX' | 'offsetY', 1 | -1>>;
}
export declare const defaultHumanoidPoseOptions: Required<Omit<HumanoidPoseOptions, 'signs'>>;
export declare function multiplyQuaternions(a: Quaternion, b: Quaternion): Quaternion;
/**
 * 生成姿态的局部旋转：先 yaw（绕 Y），再 pitch（绕 X），最后 roll（绕 Z）。
 * 所有角度都是姿态语义里的“正向角”：正 yaw 朝角色左，正 pitch 抬头，正 roll 向右歪。
 */
export declare function poseRotationQuaternion(yawDeg: number, pitchDeg: number, rollDeg: number): Quaternion;
/**
 * 把归一化 Pose 映射到 VRM humanoid 的归一化骨骼局部旋转。
 *
 * 结果不含眼/嘴/BlendShape 映射：`face` 字段原样返回这些归一化轴，宿主应交给
 * look-at 与 expressionManager。`rootOffset` 是 scene/root 的平移建议值。
 */
export declare function humanoidPoseTargets(pose: Pose, options?: HumanoidPoseOptions): HumanoidPoseTargets;
