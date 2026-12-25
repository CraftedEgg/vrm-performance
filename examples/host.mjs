// 参考宿主接线：一个最小可运行的假 VRM。
//
// 它模拟 @pixiv/three-vrm 里我们真正用到的三个口子：
//   humanoid.getNormalizedBoneNode(name) → Object3D 的 quaternion
//   expressionManager.setValue(name, value)
//   scene.position
//
// 真实宿主换成 vrm.humanoid / vrm.expressionManager / vrm.scene 即可，接线顺序不变：
//   1. 先算基础姿态（待机、MAGIC、表情、口型、物理）
//   2. 累加器清零 → performanceStage.update(now)
//   3. pose = accumulator.applyTo(basePose)
//   4. humanoidPoseTargets(pose) 写骨骼；expressionStage.update(now) 写 BlendShape
//   5. 最后渲染
//
// 直接运行看效果：node examples/host.mjs

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PerformanceStage } from '../dist/stage.js';
import { PoseAccumulator, neutralPose } from '../dist/pose.js';
import { humanoidPoseTargets } from '../dist/humanoid.js';
import { ExpressionStage, parseExpressionSpec } from '../dist/expression.js';
import { parseShape } from '../dist/shape.js';

const here = dirname(fileURLToPath(import.meta.url));

/** 最小假 VRM：归一化人形骨骼 + BlendShape 权重表 + 根节点平移。 */
export function createFakeHost({ expressions = ['happy', 'angry', 'sad', 'relaxed', 'surprised'] } = {}) {
  const boneNames = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head'];
  const bones = Object.fromEntries(
    boneNames.map((name) => [name, { quaternion: { x: 0, y: 0, z: 0, w: 1 } }]),
  );
  const weights = Object.fromEntries(expressions.map((name) => [name, 0]));
  const missing = [];
  const root = { position: { x: 0, y: 0, z: 0 } };

  const accumulator = new PoseAccumulator();
  const performanceStage = new PerformanceStage({
    apply: (channel, offset) => accumulator.add(channel, offset),
  });
  const expressionStage = new ExpressionStage({
    apply: {
      set: (name, value) => {
        weights[name] = value;
      },
      missing: (name) => missing.push(name),
    },
    available: expressions,
  });

  /** 宿主自己的基础姿态；这里留空，方便观察纯表演偏移。 */
  const basePose = { ...neutralPose };

  function frame(nowMs) {
    accumulator.clear();
    performanceStage.update(nowMs);
    const pose = accumulator.applyTo(basePose);
    const targets = humanoidPoseTargets(pose);
    for (const [name, q] of Object.entries(targets.bones)) {
      const node = bones[name];
      if (node && q) node.quaternion = { ...q };
    }
    root.position = { ...targets.rootOffset };
    expressionStage.update(nowMs);
    return { pose, targets };
  }

  return { bones, weights, missing, root, performanceStage, expressionStage, accumulator, frame, basePose };
}

export function runDemo({ key = 'reluctant_glance', intensity = 1, stepMs = 100 } = {}) {
  const seeds = JSON.parse(readFileSync(join(here, '..', 'assets', 'seeds.json'), 'utf8'));
  const seed = seeds.seeds.find((item) => item.semantic === key);
  if (!seed) throw new Error(`unknown seed: ${key}`);

  const shape = parseShape(seed.shape);
  if (!shape) throw new Error(`seed did not parse: ${key}`);

  const host = createFakeHost();
  host.expressionStage.set(parseExpressionSpec({ happy: 0.4, in: 0 }), 0);
  host.performanceStage.play({ beats: [{ at: 0, ms: shape.ms, tracks: instantiate(shape, intensity) }] }, 0);

  const rows = [];
  for (let t = 0; t <= shape.ms; t += stepMs) {
    host.frame(t);
    const q = host.bones.head.quaternion;
    rows.push({
      t,
      headY: round(q.y),
      headX: round(q.x),
      neckY: round(host.bones.neck.quaternion.y),
      happy: round(host.weights.happy),
    });
  }
  return { key, ms: shape.ms, rows, host };
}

function instantiate(shape, intensity) {
  const out = {};
  for (const [name, keys] of Object.entries(shape.tracks)) {
    out[name] = keys.map((k) => [k.t, k.v * shape.amp[name] * intensity]);
  }
  return out;
}

function round(v) {
  return Math.round(v * 1000) / 1000;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const demo = runDemo();
  console.log(`# ${demo.key} (${demo.ms}ms)`);
  console.table(demo.rows);
}
