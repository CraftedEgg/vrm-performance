# vrm-performance

**让 LLM 用稀疏关键帧曲线导演 VRM 角色的表演，而不是从固定动画表里挑。**

`vrm-performance` 是 [`live2d-performance`](https://github.com/CraftedEgg/live2d-performance) 的 VRM 姊妹库。上层完全一致：形状语法、限速、缓存、时间线混合和 LLM director；目标换成 VRM 运动控制使用的**归一化姿态轴**（`headX/Y/Z`、`bodyX/Y/Z`、眼、嘴、位移）。这些轴与 AIRI / MAGIC 的 `Pose` 一致，因此任何支持 VRM 的软件都可以导入这些曲线，再映射到自己的 humanoid 骨骼、look-at 或 BlendShape 写入器。

零运行时依赖，纯 TypeScript 编译为 ESM（`dist/`）。核心不依赖 Vue、Pinia、three.js 或任何 VRM 库：宿主提供姿态写入器，以及需要 LLM 现编新 cue 时的补全回调。

[English](README.md)

## 它解决什么

| 问题 | 这一层的处理 |
|---|---|
| 模型写的动作太猛 | 闭式限速（归一化姿态单位/秒）。所有落地曲线都先被拉长/压小，直到合法。 |
| 每次都问模型太贵 | 三级缓存：精确回放 0 token，相似回放 0 token，借兄弟变体改写约 80 token，只有真正 miss 才从零生成约 300 token。 |
| 总在重复同一个动作 | 多变体池 + 疲劳度 + 可选重复策略（`off` / `limited` / `eager`）。 |
| 动作和台词对不上 | 可按台词长度摊开（最多 1.8 倍），还有句末微拍。 |
| 坏 JSON 把姿态写成 NaN | 硬校验丢掉坏轨道：首尾归零、±1 范围、只认 13 个姿态轴。 |
| “她怎么不动？” | 每次表演都有一条 trace：replay / adapt / miss / skipped + 原因。 |
| 固定动作表覆盖不了这句台词 | 模型可以自造短 cue 名，director 按导演提示词生成稀疏关键帧；未知 cue 会跳过并记录。 |

## 快速开始

```js
import {
  CompanionPerformance,
  PerformanceCache,
  PerformanceStage,
  PoseAccumulator,
  createDirector,
} from 'vrm-performance';

// 每帧的累加器：回调得到归一化姿态偏移
const offsets = new PoseAccumulator();
const stage = new PerformanceStage({
  apply: (channel, offset) => offsets.add(channel, offset),
});

const perf = new CompanionPerformance({
  cache: new PerformanceCache(),
  send: (message) => stage.play(message),
  director: createDirector({
    direction: directionMarkdown,             // assets/direction.md
    complete: async ({ system, user }) => yourLlm({ system, user }),
  }),
});
perf.loadSeeds(seedsJson);                    // assets/seeds.json

// 播一句：
await perf.perform('reluctant_glance', {
  intensity: 0.8,
  line: '我……其实有一点点在意。',
});

// 每帧，在基础姿态计算之后：
offsets.clear();
stage.update(performance.now());
const finalPose = offsets.applyTo(basePose);  // 补齐 13 轴并夹回合法范围
writer.setPose('performance', finalPose);     // 宿主自己的 VRM 写入器
```

`writer` 由宿主提供：在 AIRI 里可以接 `motionControl.setPose(ownerId, pose, dynamics)`；使用 three-vrm 时可以把归一化姿态映射到 `VRMHumanoid` 骨骼旋转与 BlendShape 权重。每轮回复开始时可调用 `perf.beginTurn()` 重置当轮 director 配额。

## 形状格式

```json
{"ms":1400,"tracks":{"headX":[[0,0],[0.25,-0.32],[0.6,-0.3],[1,0]]}}
```

- `ms`：120–12000 毫秒
- `tracks`：姿态轴 → 归一化关键帧 `[时间 0–1, 值 -1–1]`
- `amp`（可选）：姿态轴 → 满幅值（归一化单位），省略为 1

**硬规则**（单条轨道违规就丢掉；全部丢完则整段不播）：

- 每条轨道首尾必须归零（±0.02），第一个贴 0、最后一个贴 1（±0.05）
- 时间单调不减，值域 -1..1
- 轴名只能来自下面的闭集

**软规则**（只诊断，写进 trace）：同一时刻明显动的轴不超过 3 个；收势比起手慢（≥1.2 倍）；少于 3 个关键帧算机械。

## 姿态轴

| 轴 | 范围 | 含义 | 典型 VRM 映射 |
|---|---|---|---|
| `eyeX` | -1..1 | 视线左右 | look-at yaw / 左右眼骨 |
| `eyeY` | -1..1 | 视线上下 | look-at pitch |
| `eyeSquint` | 0..1 | 睁眼→眯眼/闭眼 | 眨眼 / happy BlendShape 权重 |
| `headX` | -1..1 | 头部 yaw | 头/颈骨 yaw |
| `headY` | -1..1 | 头部 pitch，正值为抬头 | 头/颈骨 pitch |
| `headZ` | -1..1 | 头部 roll | 头/颈骨 roll |
| `bodyX` | -1..1 | 身体 yaw | 脊柱/胸骨 yaw |
| `bodyY` | -1..1 | 身体 pitch | 脊柱/胸骨 pitch |
| `bodyZ` | -1..1 | 身体 roll | 脊柱/胸骨 roll |
| `mouthForm` | -1..1 | 嘴形，正值上扬 | 嘴部 BlendShape 权重 |
| `mouthOpen` | 0..1 | 张口 | 口型/嘴部 BlendShape 权重 |
| `offsetX` | -1..1 | 模型整体 X 平移 | 模型根节点平移 |
| `offsetY` | -1..1 | 模型整体 Y 平移 | 模型根节点平移 |

`PoseAccumulator.applyTo(base)` 把偏移加到基础姿态上并夹回每个轴的合法范围。

### 参考 humanoid 映射

`humanoidPoseTargets(pose, options)` 是一个零依赖的参考适配器，供想直接驱动归一化人形骨骼的宿主使用。它返回 `neck`、`head`、`spine`、`chest`、`upperChest` 的局部四元数目标与根节点平移，并把眼/嘴归一化轴留在 `face` 对象里，交给宿主的 look-at 与 BlendShape 层：

```js
import { humanoidPoseTargets } from 'vrm-performance';

const targets = humanoidPoseTargets(finalPose);
for (const [name, q] of Object.entries(targets.bones)) {
  const node = vrm.humanoid?.getNormalizedBoneNode(name);
  if (node && q) node.quaternion.set(q.x, q.y, q.z, q.w);
}
// targets.face.eyeX / eyeY → 宿主 look-at
// targets.face.eyeSquint / mouthOpen / mouthForm → 宿主 BlendShape 映射
```

默认：头 yaw/pitch/roll 35°/25°/20°，身体 18°/12°/12°，neck 分走 35%，身体按 spine/chest/upperChest 45%/35%/20% 分配，每单位 root offset 0.15 米。可通过 `signs`、`neckShare`、`bodyBones`、`offsetMeters` 等选项适配 VRM 0.x / VRM 1.0 或不同朝向的 rig。输出假设归一化 humanoid 骨骼的静止旋转为单位四元数；请把包含基础姿态和其他 owner 的 `finalPose` 再传进来。

### 表情（BlendShape）层

`ExpressionStage` 是表情版的表演舞台。和动作层不同，表情要**一直保持**到被替换，所以它的语义是「淡入 → 保持 → 被替换时交叉淡化」：

```js
import { ExpressionStage, parseExpressionSpec, describeExpressionMenu } from 'vrm-performance';

const face = new ExpressionStage({
  apply: { set: (name, value) => vrm.expressionManager?.setValue(name, value) },
  available: ['happy', 'angry', 'sad', 'relaxed', 'surprised'], // 不传就不过滤
});

face.set(parseExpressionSpec({ happy: 0.6, relaxed: 0.2 }));       // 淡入并保持
face.set(parseExpressionSpec({ expression: 'joy', intensity: 0.8 })); // VRM 0.x 旧名
face.clear();                                                      // 淡出
face.update(performance.now());                                    // 每帧
```

- 表情名归一成 VRM 1.0 的写法（`joy` → `happy`、`fun` → `relaxed`、`blink_l` → `blinkLeft`…）；认不出来的当作自定义 BlendShape 名原样保留。
- 权重是绝对 0..1 并夹范围。交叉淡化直接插值目标权重，所以两边共有的名字**每帧只写一次**，中途不会掉回 0。
- `available` 过滤掉模型没有的表情，并通过 `missing` 报告一次，避免每帧写无效名字。
- `describeExpressionMenu(names, { aliases })` 生成一行一个表情的提示词清单。

### 读模型自带的表情

`readVrmExpressions(gltf)` 直接解析 `.vrm` 的 glTF JSON（VRM 1.0 的 `extensions.VRMC_vrm.expressions` 或 VRM 0.x 的 `extensions.VRM.blendShapeMaster`），宿主不需要 three-vrm 就能知道这个模型有哪些表情：

```js
import { expressionNames, readVrmExpressions } from 'vrm-performance';

const catalog = readVrmExpressions(gltfJson);
// { version: '1.0', expressions: [{ name: 'happy', preset: 'happy', custom: false }, …] }

const face = new ExpressionStage({ apply, available: expressionNames(gltfJson) });
```

VRM 0.x 的预设名会被归一（`joy` → `happy`、`fun` → `relaxed`、`lookdown` → `lookDown`），`presetName: 'unknown'` 当作自定义表情按原名保留，读不懂的文件返回空清单而不抛错。什么都没读到时，`expressionNames()` 回退到 VRM 1.0 的标准预设列表。

### 可运行示例

`examples/host.mjs` 用一个假 VRM（归一化人形骨骼 + BlendShape 权重表 + 根节点平移）把整条链路接起来，并打印逐帧表格：

```bash
node examples/host.mjs
```

接线顺序就是契约：基础姿态 → `accumulator.clear()` → `performanceStage.update()` → `humanoidPoseTargets()` / `expressionStage.update()` → 渲染。真实宿主里把假对象换成 `vrm.humanoid.getNormalizedBoneNode()`、`vrm.expressionManager` 和 `vrm.scene` 即可。

## Director、种子与缓存

- `assets/direction.md`：导演提示词，说明 13 个轴、硬规则、节奏规则和一个完整示例。
- `assets/seeds.json`：12 条手写动作：`reluctant_glance`、`tiny_swallow`、`admit_nod`、`look_down_ashamed`、`brighten`、`startle`、`think_tilt`、`sleepy_droop`、`suppress_laugh`、`apologetic_bow`、`curious_lean`、`sulk_turn`。
- `CompanionPerformance.perform(key, { intensity, line })` 先查缓存；miss 且有 director 时调用 LLM、校验返回的 JSON、入库并播放。每轮回复开始调用 `beginTurn()` 重置每轮配额。
- `createDirector({ direction, complete })` 接受宿主自己的 LLM 调用；本库不绑定 HTTP 或任何模型 SDK。

## 接入注意事项

1. 先算基础姿态（待机、MAGIC、表情、口型、眨眼、物理）。
2. 执行 `offsets.clear(); stage.update(now)`。
3. `offsets.applyTo(basePose)` 后通过宿主的姿态 owner 写入。
4. 之后再做 VRM SpringBone / 物理和渲染。
5. 用独立 owner id 与 MAGIC 等系统协调，避免两个 owner 互相覆盖。

VRM 0.x 与 VRM 1.0 的坐标约定、humanoid rest pose 不同；归一化姿态轴到骨骼旋转/BlendShape 权重的映射有意留给宿主适配器。本库不假设 three.js、Unity 或特定 VRM 运行时。

### 当前不包含

- **IK / 位移移动 / 手指和腿部轨道**：`humanoidPoseTargets` 只覆盖上半身（头、颈、脊柱/胸）的归一化旋转。
- **不解析 morphTargetBind**：`readVrmExpressions` 只列表情名，不告诉你每个表情驱动哪些 mesh/顶点。
- **渲染与 UI**、实时网络请求。
- 计划中：Vue/three-vrm 宿主包和可交互的演示场景。

## 安装 / 构建 / 测试

```bash
npm install
npm run build
node --test
```

或用现成 tsc：

```bash
tsc -p .
node --test
```

110 个测试覆盖姿态契约、形状解析、限速、缓存、混合、导演、编排、舞台、姿态累加器、参考 humanoid 映射、表情层、VRM 表情目录读取和宿主接线示例。

## 许可

MIT。
