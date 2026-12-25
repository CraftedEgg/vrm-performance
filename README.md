# vrm-performance

**Let an LLM direct a VRM character's acting with sparse keyframe curves, not a fixed list of animations.**

`vrm-performance` is the VRM sibling of [`live2d-performance`](https://github.com/CraftedEgg/live2d-performance). It keeps the same upper layer — shape grammar, slew limiting, cache, timeline mixer and LLM director — and targets the **normalized pose axes used by VRM motion control** (`headX/Y/Z`, `bodyX/Y/Z`, eyes, mouth, offset). Those axes match the `Pose` used by AIRI / MAGIC, so any VRM-capable host can import the curves and map them to its own humanoid bones, look-at or BlendShape writer.

Zero runtime dependencies. Pure TypeScript compiled to ESM (`dist/`). No Vue, Pinia, three.js or VRM library is required inside the core: the host supplies a pose writer and, when it wants LLM-authored new cues, a completion callback.

[中文说明](README.zh-CN.md)

## What it solves

| Problem | What the layer does |
|---|---|
| Model-written motion comes out wild | Closed-form slew ceiling in normalized pose units/s. Anything that lands is slowed down until it is legal. |
| Asking the model every time is expensive | Three-level cache: exact replay (0 tokens), similar replay (0 tokens), rewrite from a sibling (~80 tokens), generate from scratch (~300 tokens) only on a real miss. |
| It keeps making the same gesture | Variant pool + fatigue + selectable repeat policy (`off` / `limited` / `eager`). |
| The act does not fit the line | Stretch over the spoken text (up to 1.8×) and small sentence-end beats. |
| Bad JSON turns a pose into NaN | Validation drops bad tracks: tracks must start and end at 0, stay within ±1, use only the 13 pose axes. |
| “Why didn't she move?” | A trace line for every performance: replay / adapt / miss / skipped + reason. |
| A fixed list of motions cannot cover a line | The LLM can invent a short cue name; the director writes sparse keyframes from the direction prompt. Unknown cues are skipped and traced. |

## Quick start

```js
import {
  CompanionPerformance,
  PerformanceCache,
  PerformanceStage,
  PoseAccumulator,
  neutralPose,
} from 'vrm-performance';

// 1. Per-frame stage. The callback receives normalized pose offsets.
const offsets = new PoseAccumulator();
const stage = new PerformanceStage({
  apply: (channel, offset) => offsets.add(channel, offset),
});

// 2. Director is optional until you want LLM-authored unseen cues.
//    createDirector() expects ({system,user}) => Promise<string>.
import { createDirector } from 'vrm-performance';

const cache = new PerformanceCache();
const perf = new CompanionPerformance({
  cache,
  send: (message) => stage.play(message),
  director: createDirector({
    direction: directionMarkdown,
    complete: async ({ system, user }) => yourLlm({ system, user }),
  }),
});
perf.loadSeeds(seedsJson);

// 3. Play a line:
await perf.perform('reluctant_glance', { intensity: 0.8, line: '我……其实有一点点在意。' });

// 4. Every frame, after your base pose has been computed:
offsets.clear();
stage.update(performance.now());
const finalPose = offsets.applyTo(basePose); // Pose with all 13 axes, clamped
writer.setPose('performance', finalPose);
```

`writer` is whatever your host provides. In AIRI this can be `motionControl.setPose(ownerId, pose, dynamics)`; with three-vrm you can apply the normalized pose to `VRMHumanoid` bones and BlendShapes yourself.

## Shape format

The LLM writes a sparse keyframe object:

```json
{"ms":1400,"tracks":{"headX":[[0,0],[0.25,-0.32],[0.6,-0.3],[1,0]]}}
```

- `ms`: 120–12000 ms
- `tracks`: pose axis → normalized `[time 0–1, value -1–1]` keyframes
- `amp` (optional): pose axis → full-scale amplitude, normalized; 1 when omitted

**Hard rules** — a track that violates one is dropped; if no track survives, the performance is skipped:

- every track starts and ends at 0 (±0.02) and touches time 0/1 (±0.05)
- time is non-decreasing, every value is -1..1
- axis names come from the closed set below

**Soft rules** (diagnostic only, written to the trace): at most 3 visible axes at once, settle slower than rise (≥1.2), at least 3 keyframes.

## Pose axes

| Axis | Range | Meaning | Typical VRM mapping |
|---|---|---|---|
| `eyeX` | -1..1 | gaze left/right | look-at yaw, left/right eye bone |
| `eyeY` | -1..1 | gaze down/up | look-at pitch |
| `eyeSquint` | 0..1 | eyes open → closed/squint | blink / happy BlendShape weight |
| `headX` | -1..1 | head yaw | head/neck bone yaw |
| `headY` | -1..1 | head pitch; positive looks up | head/neck bone pitch |
| `headZ` | -1..1 | head roll | head/neck bone roll |
| `bodyX` | -1..1 | body yaw | spine/chest yaw |
| `bodyY` | -1..1 | body pitch | spine/chest pitch |
| `bodyZ` | -1..1 | body roll | spine/chest roll |
| `mouthForm` | -1..1 | mouth shape; positive smile | mouth BlendShape weights |
| `mouthOpen` | 0..1 | mouth open | viseme / mouth BlendShape weight |
| `offsetX` | -1..1 | model translation X | model root translation |
| `offsetY` | -1..1 | model translation Y | model root translation |

`PoseAccumulator.applyTo(base)` adds offsets and clamps each axis to its range. Files and VRM models do not need to be standardized beyond this pose contract.

### Reference humanoid mapping

`humanoidPoseTargets(pose, options)` is a dependency-free reference adapter for hosts that want to drive normalized humanoid bones directly. It returns local quaternion targets for `neck`, `head`, `spine`, `chest` and `upperChest`, plus a root translation, while leaving eye/mouth axes in a `face` object for the host's look-at and BlendShape layers:

```js
import { humanoidPoseTargets } from 'vrm-performance';

const targets = humanoidPoseTargets(finalPose);
for (const [name, q] of Object.entries(targets.bones)) {
  const node = vrm.humanoid?.getNormalizedBoneNode(name);
  if (node && q) node.quaternion.set(q.x, q.y, q.z, q.w);
}
// targets.face.eyeX / eyeY → host look-at
// targets.face.eyeSquint / mouthOpen / mouthForm → host BlendShape mapping
```

Defaults: head yaw/pitch/roll 35°/25°/20°, body 18°/12°/12°, neck share 35%, body split 45%/35%/20% over spine/chest/upperChest, root offset 0.15 m per unit. Override limits, splits, `offsetMeters` or per-axis `signs` for VRM 0.x/VRM 1.0 rigs with different coordinate conventions. The output assumes normalized humanoid bones whose rest rotations are identity; apply `finalPose` only after combining your base/all other owners.

### Expression (BlendShape) layer

`ExpressionStage` is the counterpart of the performance stage for faces. Unlike the acting layer, an expression **holds** until something replaces it, so it fades in, stays, and cross-fades out:

```js
import { ExpressionStage, parseExpressionSpec, describeExpressionMenu } from 'vrm-performance';

const face = new ExpressionStage({
  apply: { set: (name, value) => vrm.expressionManager?.setValue(name, value) },
  available: ['happy', 'angry', 'sad', 'relaxed', 'surprised'], // omit to skip filtering
});

face.set(parseExpressionSpec({ happy: 0.6, relaxed: 0.2 }));      // fade in, hold
face.set(parseExpressionSpec({ expression: 'joy', intensity: 0.8 })); // VRM 0.x alias
face.clear();                                                     // fade out
face.update(performance.now());                                   // per frame
```

- Names are normalized to VRM 1.0 presets (`joy` → `happy`, `fun` → `relaxed`, `blink_l` → `blinkLeft`, …); unknown names are kept as custom BlendShape names.
- Weights are absolute 0..1 and clamped. Cross-fading interpolates the target weights, so a shared name is written **once per frame** and never dips to 0 in between.
- `available` filters out expressions the model does not have and reports them through `missing`, instead of writing invalid names every frame.
- `describeExpressionMenu(names, { aliases })` produces a one-line-per-expression list for prompts.

### Reading a model's expressions

`readVrmExpressions(gltf)` parses a `.vrm` glTF JSON (VRM 1.0 `extensions.VRMC_vrm.expressions` or VRM 0.x `extensions.VRM.blendShapeMaster`) into a name list, so hosts do not need three-vrm to know what a model can emote:

```js
import { expressionNames, readVrmExpressions } from 'vrm-performance';

const catalog = readVrmExpressions(gltfJson);
// { version: '1.0', expressions: [{ name: 'happy', preset: 'happy', custom: false }, …] }

const face = new ExpressionStage({ apply, available: expressionNames(gltfJson) });
```

VRM 0.x presets are normalized (`joy` → `happy`, `fun` → `relaxed`, `lookdown` → `lookDown`), `presetName: 'unknown'` becomes a custom shape kept by its own name, and an unreadable file returns an empty catalog instead of throwing. `expressionNames()` falls back to the VRM 1.0 preset list when nothing was read.

### Runnable example

`examples/host.mjs` wires a fake VRM (normalized humanoid bones + BlendShape table + root translation) through the whole pipeline and prints a frame-by-frame table:

```bash
node examples/host.mjs
```

The wiring order is the contract: base pose → `accumulator.clear()` → `performanceStage.update()` → `humanoidPoseTargets()` / `expressionStage.update()` → render. Swap the fake objects for `vrm.humanoid.getNormalizedBoneNode()`, `vrm.expressionManager` and `vrm.scene` in a real host.

## Director, seeds and cache

- `assets/direction.md` is the director prompt: it explains the 13 axes, hard rules, timing rules and a worked example.
- `assets/seeds.json` contains 12 hand-written cues: `reluctant_glance`, `tiny_swallow`, `admit_nod`, `look_down_ashamed`, `brighten`, `startle`, `think_tilt`, `sleepy_droop`, `suppress_laugh`, `apologetic_bow`, `curious_lean`, `sulk_turn`.
- `CompanionPerformance.perform(key, { intensity, line })` first checks the cache. On a miss with a director configured, it asks the LLM, validates the returned JSON, caches the shape and plays it. Call `beginTurn()` once per assistant reply to reset the per-turn director quota.
- `createDirector({ direction, complete })` accepts your LLM wrapper; no HTTP or model SDK is bundled.

## Host integration notes

1. Compute your base pose first (idle, MAGIC, expression, lip sync, blink, physics).
2. Call `offsets.clear(); stage.update(now)`.
3. Add offsets with `offsets.applyTo(basePose)` and write the result through your host's pose owner.
4. Run VRM SpringBone/physics and rendering after that.
5. Use a dedicated owner id and coordinate with other owners (e.g. MAGIC) so two systems do not overwrite each other.

VRM 0.x and VRM 1.0 have different coordinate conventions and different humanoid rest orientations. Mapping normalized pose axes to bone rotations and BlendShape weights is intentionally the host adapter's job; this package does not assume three.js, Unity or a specific VRM runtime.

### Scope / not yet included

- **No IK / locomotion / per-finger or leg tracks**: `humanoidPoseTargets` covers upper body (head, neck, spine/chest) normalized rotations only.
- **No morphTargetBind inspection**: `readVrmExpressions` lists expression names, not which mesh/vertex targets each one drives.
- **No rendering or UI** and no live network calls.
- Planned next steps: a Vue/three-vrm host package and a live demo scene.

## Install / build / test

```bash
npm install
npm run build
node --test
```

Or without npm:

```bash
tsc -p .
node --test
```

110 tests cover the pose contract, shape parsing, slew limiting, cache, mixer, director, performance orchestration, stage, pose accumulator, the reference humanoid mapping, the expression layer, the VRM catalog reader and the host wiring example.

## License

MIT.
