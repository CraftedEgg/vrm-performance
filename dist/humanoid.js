// 参考 VRM humanoid 适配器：把归一化 Pose 变成归一化人形骨骼的局部旋转四元数。
//
// 这层不依赖 three.js / @pixiv/three-vrm。输出键是 VRM 标准 humanoid 骨骼名，
// 值是以“归一化骨骼静止姿态为单位”的局部旋转四元数（单位四元数）。three-vrm
// 的 `vrm.humanoid.getNormalizedBoneNode(name).quaternion` 可以直接接收它。
//
// 约定（默认坐标系为 Y-up、模型面向 +Z）：
//   headX/bodyX  +1 = 朝角色自己的左边（面对镜头时是观众右边）转头/转身
//   headY/bodyY  +1 = 抬头 / 后仰
//   headZ/bodyZ  +1 = 向角色自己的右边歪头/侧倾
//   offsetX       +1 = 朝观众右边平移
//   offsetY       +1 = 向上平移
// 如果宿主使用 VRM 0.x 或不同模型朝向，可通过 signs 选项翻转单轴符号。
//
// 归一化姿态轴中的眼、嘴、eyeSquint 属于 look-at / BlendShape 层，不在 humanoid
// 骨骼旋转里；宿主把它们映射到 lookAt 与 expressionManager 即可。
export const defaultHumanoidPoseOptions = Object.freeze({
    headYawDeg: 35,
    headPitchDeg: 25,
    headRollDeg: 20,
    neckShare: 0.35,
    bodyYawDeg: 18,
    bodyPitchDeg: 12,
    bodyRollDeg: 12,
    bodyBones: Object.freeze([
        Object.freeze({ name: 'spine', share: 0.45 }),
        Object.freeze({ name: 'chest', share: 0.35 }),
        Object.freeze({ name: 'upperChest', share: 0.2 }),
    ]),
    offsetMeters: 0.15,
});
const DEG = Math.PI / 180;
function axisValue(pose, name) {
    const v = pose?.[name];
    if (typeof v !== 'number' || !Number.isFinite(v))
        return 0;
    return Math.min(1, Math.max(-1, v));
}
function clamp01(v) {
    if (!Number.isFinite(v))
        return 0;
    return Math.min(1, Math.max(0, v));
}
function quatAxis(axis, radians) {
    const half = radians / 2;
    const s = Math.sin(half);
    const c = Math.cos(half);
    if (axis === 'x')
        return { x: s, y: 0, z: 0, w: c };
    if (axis === 'y')
        return { x: 0, y: s, z: 0, w: c };
    return { x: 0, y: 0, z: s, w: c };
}
export function multiplyQuaternions(a, b) {
    return {
        x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
        y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
        z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
        w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    };
}
/**
 * 生成姿态的局部旋转：先 yaw（绕 Y），再 pitch（绕 X），最后 roll（绕 Z）。
 * 所有角度都是姿态语义里的“正向角”：正 yaw 朝角色左，正 pitch 抬头，正 roll 向右歪。
 */
export function poseRotationQuaternion(yawDeg, pitchDeg, rollDeg) {
    const yaw = quatAxis('y', yawDeg * DEG);
    // 面向 +Z 时，+X 轴旋转会让脸朝下；抬头取反。
    const pitch = quatAxis('x', -pitchDeg * DEG);
    const roll = quatAxis('z', rollDeg * DEG);
    return multiplyQuaternions(multiplyQuaternions(yaw, pitch), roll);
}
function scaledRotation(yawDeg, pitchDeg, rollDeg, share) {
    return poseRotationQuaternion(yawDeg * share, pitchDeg * share, rollDeg * share);
}
/**
 * 把归一化 Pose 映射到 VRM humanoid 的归一化骨骼局部旋转。
 *
 * 结果不含眼/嘴/BlendShape 映射：`face` 字段原样返回这些归一化轴，宿主应交给
 * look-at 与 expressionManager。`rootOffset` 是 scene/root 的平移建议值。
 */
export function humanoidPoseTargets(pose, options = {}) {
    const headYawDeg = options.headYawDeg ?? defaultHumanoidPoseOptions.headYawDeg;
    const headPitchDeg = options.headPitchDeg ?? defaultHumanoidPoseOptions.headPitchDeg;
    const headRollDeg = options.headRollDeg ?? defaultHumanoidPoseOptions.headRollDeg;
    const neckShare = clamp01(options.neckShare ?? defaultHumanoidPoseOptions.neckShare);
    const bodyYawDeg = options.bodyYawDeg ?? defaultHumanoidPoseOptions.bodyYawDeg;
    const bodyPitchDeg = options.bodyPitchDeg ?? defaultHumanoidPoseOptions.bodyPitchDeg;
    const bodyRollDeg = options.bodyRollDeg ?? defaultHumanoidPoseOptions.bodyRollDeg;
    const offsetMeters = options.offsetMeters ?? defaultHumanoidPoseOptions.offsetMeters;
    const signs = options.signs ?? {};
    const sign = (key) => signs[key] ?? 1;
    const headYaw = axisValue(pose, 'headX') * sign('headX') * headYawDeg;
    const headPitch = axisValue(pose, 'headY') * sign('headY') * headPitchDeg;
    const headRoll = axisValue(pose, 'headZ') * sign('headZ') * headRollDeg;
    const bodyYaw = axisValue(pose, 'bodyX') * sign('bodyX') * bodyYawDeg;
    const bodyPitch = axisValue(pose, 'bodyY') * sign('bodyY') * bodyPitchDeg;
    const bodyRoll = axisValue(pose, 'bodyZ') * sign('bodyZ') * bodyRollDeg;
    const bones = {};
    bones.neck = scaledRotation(headYaw, headPitch, headRoll, neckShare);
    bones.head = scaledRotation(headYaw, headPitch, headRoll, 1 - neckShare);
    const bodyBones = options.bodyBones ?? defaultHumanoidPoseOptions.bodyBones;
    const totalShare = bodyBones.reduce((sum, bone) => sum + (Number.isFinite(bone.share) ? Math.max(0, bone.share) : 0), 0);
    if (totalShare > 0) {
        for (const bone of bodyBones) {
            const share = Number.isFinite(bone.share) ? Math.max(0, bone.share) / totalShare : 0;
            if (share <= 0)
                continue;
            bones[bone.name] = scaledRotation(bodyYaw, bodyPitch, bodyRoll, share);
        }
    }
    return {
        bones,
        rootOffset: {
            x: axisValue(pose, 'offsetX') * sign('offsetX') * offsetMeters,
            y: axisValue(pose, 'offsetY') * sign('offsetY') * offsetMeters,
            z: 0,
        },
        face: {
            eyeX: axisValue(pose, 'eyeX'),
            eyeY: axisValue(pose, 'eyeY'),
            eyeSquint: clamp01(axisValue(pose, 'eyeSquint')),
            mouthForm: axisValue(pose, 'mouthForm'),
            mouthOpen: clamp01(axisValue(pose, 'mouthOpen')),
        },
    };
}
