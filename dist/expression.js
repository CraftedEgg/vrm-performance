// 表情层：VRM BlendShape 权重。
//
// 动作层（stage.ts）的轨道首尾归零——「演一段就散」。表情不是这种：笑要一直挂着
// 直到被下一个表情替换。这一层单独处理，语义是「淡入 → 保持 → 被替换时淡出」。
//
// VRM 的表情是绝对权重 0..1，不是 Cubism 的 add/multiply/overwrite。所以交叉淡化
// 直接插值权重本身、每个表情名只写一次，避免两个状态同时写同一个 BlendShape。
//
// 本层不认识任何模型：可用的表情名来自宿主（VRM 1.0 / VRM 0.x / 自定义），
// 这里只负责名称归一、解析、校验和淡化。
/** VRM 1.0 标准表情名（BlendShapeGroup.presetName）。 */
export const vrm10Expressions = Object.freeze([
    'happy',
    'angry',
    'sad',
    'relaxed',
    'surprised',
    'aa',
    'ih',
    'ou',
    'ee',
    'oh',
    'blink',
    'blinkLeft',
    'blinkRight',
    'lookUp',
    'lookDown',
    'lookLeft',
    'lookRight',
    'neutral',
]);
/** VRM 0.x 表情名 → VRM 1.0 表情名。 */
export const vrm0ToVrm10 = Object.freeze({
    joy: 'happy',
    angry: 'angry',
    sorrow: 'sad',
    fun: 'relaxed',
    surprised: 'surprised',
    a: 'aa',
    i: 'ih',
    u: 'ou',
    e: 'ee',
    o: 'oh',
    blink: 'blink',
    blink_l: 'blinkLeft',
    blink_r: 'blinkRight',
    lookdown: 'lookDown',
    lookup: 'lookUp',
    lookleft: 'lookLeft',
    lookright: 'lookRight',
    neutral: 'neutral',
});
/**
 * 把表情名归一成 VRM 1.0 的写法：去掉首尾空白、忽略大小写，
 * 认得 VRM 0.x 的旧名。认不出来返回 null。
 */
export function normalizeExpressionName(raw) {
    if (typeof raw !== 'string')
        return null;
    const text = raw.trim();
    if (text.length === 0)
        return null;
    const lower = text.toLowerCase();
    const mapped = vrm0ToVrm10[lower];
    if (mapped !== undefined)
        return mapped;
    for (const name of vrm10Expressions) {
        if (name.toLowerCase() === lower)
            return name;
    }
    // 自定义 BlendShape 名：原样保留，大小写不动。
    return text;
}
export const expressionDefaultInMs = 180;
export const expressionDefaultOutMs = 260;
export const expressionMaxTransitionMs = 5000;
function msOf(raw, fallback) {
    if (raw === undefined || raw === null)
        return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > expressionMaxTransitionMs)
        return null;
    return n;
}
function weightOf(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n))
        return null;
    return n <= 0 ? 0 : n >= 1 ? 1 : n;
}
/**
 * 解析一段表情。认不出来返回 null；能认出但个别名字坏掉，就丢掉那几个
 * （和形状层一致：不因为一个错项把整张脸扔掉）。
 *
 * 接受两种写法：
 *   { happy: 1, relaxed: 0.4 }
 *   { expression: 'happy', intensity: 0.6 }   ← 单表情 + 强度
 */
export function parseExpressionSpec(raw) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
        return null;
    const obj = raw;
    const source = obj.weights ?? obj.expressions ?? obj;
    const weights = {};
    let kept = 0;
    const single = obj.expression ?? obj.base;
    if (typeof single === 'string' && single.trim().length > 0) {
        const name = normalizeExpressionName(single);
        const w = weightOf(obj.intensity ?? 1);
        if (name !== null && w !== null && w > 0) {
            weights[name] = w;
            kept++;
        }
    }
    if (source !== null && typeof source === 'object' && !Array.isArray(source)) {
        for (const [key, value] of Object.entries(source)) {
            if (key === 'in' || key === 'out' || key === 'name' || key === 'expression' || key === 'base' || key === 'intensity') {
                continue;
            }
            const name = normalizeExpressionName(key);
            const w = weightOf(value);
            if (name === null || w === null)
                continue;
            if (w === 0)
                continue;
            weights[name] = w;
            kept++;
        }
    }
    if (kept === 0)
        return null;
    const inMs = msOf(obj.in, expressionDefaultInMs);
    const outMs = msOf(obj.out, expressionDefaultOutMs);
    if (inMs === null || outMs === null)
        return null;
    return {
        weights,
        in: inMs,
        out: outMs,
        name: typeof obj.name === 'string' && obj.name.length > 0 ? obj.name : null,
    };
}
function defaultNow() {
    const g = globalThis;
    return g.performance !== undefined && typeof g.performance.now === 'function'
        ? g.performance.now()
        : Date.now();
}
function smooth(k) {
    const x = k <= 0 ? 0 : k >= 1 ? 1 : k;
    return x * x * (3 - 2 * x);
}
/**
 * 一个表情层：同一时刻只有一个当前表情，替换时交叉淡化。
 *
 * 每个表情名每帧最多写一次：两个状态共有的名字直接插值权重，只有一边有的名字
 * 按自己那一边的包络淡入/淡出。这样替换时不会先掉回 0 再爬起来。
 */
export class ExpressionStage {
    _apply;
    _now;
    _available;
    _current = null;
    _leaving = null;
    _missing = new Set();
    constructor({ apply, now = defaultNow, available = null }) {
        this._apply = apply;
        this._now = now;
        this._available = available === null ? null : new Set(available);
    }
    /** 当前表情名；没有就是 null。 */
    get current() {
        return this._current === null ? null : this._current.spec.name;
    }
    /** 上一段是否还在淡出。 */
    get transitioning() {
        return this._leaving !== null;
    }
    /** 这个模型缺哪些被要求过的表情名（诊断用）。 */
    get missing() {
        return [...this._missing];
    }
    /** 换成这段表情。旧的那段同时开始淡出。 */
    set(spec, nowMs = this._now()) {
        if (spec === null || spec === undefined) {
            this.clear(nowMs);
            return;
        }
        if (this._current !== null) {
            this._current.exitMs = nowMs;
            this._leaving = this._current;
        }
        this._current = { spec, enterMs: nowMs, exitMs: null };
    }
    /** 淡出到 0。没有当前表情时什么都不做。 */
    clear(nowMs = this._now()) {
        if (this._current === null)
            return;
        this._current.exitMs = nowMs;
        this._leaving = this._current;
        this._current = null;
    }
    /** 立刻抹掉，不做淡出。切角色、打断整段表演时用。 */
    reset() {
        this._current = null;
        this._leaving = null;
        this._missing = new Set();
    }
    /** 每帧调用一次：宿主写完基础 BlendShape 之后、渲染之前。 */
    update(nowMs = this._now()) {
        const leaving = this._leaving;
        const current = this._current;
        const oldWeights = leaving === null ? null : leaving.spec.weights;
        const newWeights = current === null ? null : current.spec.weights;
        const oldEnv = leaving === null ? 0 : this._envelope(leaving, nowMs);
        const newEnv = current === null ? 0 : this._envelope(current, nowMs);
        // 已经淡出完的旧状态这一帧就不再参与了。
        const hasLeaving = leaving !== null && oldEnv > 0;
        const names = new Set([
            ...Object.keys(oldWeights ?? {}),
            ...Object.keys(newWeights ?? {}),
        ]);
        // 两个状态同时存在时，新状态的进入进度就是混合权重：0 全是旧值，1 全是新值。
        // 直接插值目标权重而不是各自的包络值，替换途中不会先掉下去再爬起来。
        const crossFade = hasLeaving && current !== null;
        for (const name of names) {
            const oldValue = hasLeaving && oldWeights !== null ? (oldWeights[name] ?? 0) : 0;
            const newValue = newWeights === null ? 0 : (newWeights[name] ?? 0);
            let value;
            if (crossFade) {
                value = oldValue * (1 - newEnv) + newValue * newEnv;
            }
            else if (current !== null) {
                value = newValue * newEnv;
            }
            else {
                value = oldValue * oldEnv;
            }
            this._write(name, value);
        }
        if (leaving !== null && oldEnv <= 0)
            this._leaving = null;
    }
    _envelope(active, nowMs) {
        const { spec, enterMs, exitMs } = active;
        if (exitMs !== null) {
            if (spec.out <= 0)
                return 0;
            return 1 - smooth((nowMs - exitMs) / spec.out);
        }
        if (spec.in <= 0)
            return 1;
        return smooth((nowMs - enterMs) / spec.in);
    }
    _write(name, value) {
        const v = value <= 0 ? 0 : value >= 1 ? 1 : value;
        if (this._available !== null && !this._available.has(name)) {
            if (!this._missing.has(name)) {
                this._missing.add(name);
                this._apply.missing?.(name);
            }
            return;
        }
        this._apply.set(name, v);
    }
}
/**
 * 表情菜单：一行一个可用表情，直接进提示词。
 * `available` 为空表示不知道模型有什么，就列出 VRM 1.0 的标准名。
 */
export function describeExpressionMenu(available, { aliases = null } = {}) {
    const names = available === null || available === undefined || available.length === 0
        ? vrm10Expressions
        : available;
    return names
        .map((name) => {
        const tags = aliases === null ? undefined : aliases[name];
        return tags !== undefined && tags.length > 0 ? `${name} [${tags.join(', ')}]` : name;
    })
        .join('\n');
}
