/** VRM 1.0 标准表情名（BlendShapeGroup.presetName）。 */
export declare const vrm10Expressions: readonly string[];
/** VRM 0.x 表情名 → VRM 1.0 表情名。 */
export declare const vrm0ToVrm10: Readonly<Record<string, string>>;
/**
 * 把表情名归一成 VRM 1.0 的写法：去掉首尾空白、忽略大小写，
 * 认得 VRM 0.x 的旧名。认不出来返回 null。
 */
export declare function normalizeExpressionName(raw: unknown): string | null;
export declare const expressionDefaultInMs = 180;
export declare const expressionDefaultOutMs = 260;
export declare const expressionMaxTransitionMs = 5000;
/** 一段表情：每个 BlendShape 的目标权重，加上淡入淡出时长。 */
export interface ExpressionSpec {
    /** 归一化后的表情名 → 权重 0..1。 */
    weights: Record<string, number>;
    in: number;
    out: number;
    name: string | null;
}
/**
 * 解析一段表情。认不出来返回 null；能认出但个别名字坏掉，就丢掉那几个
 * （和形状层一致：不因为一个错项把整张脸扔掉）。
 *
 * 接受两种写法：
 *   { happy: 1, relaxed: 0.4 }
 *   { expression: 'happy', intensity: 0.6 }   ← 单表情 + 强度
 */
export declare function parseExpressionSpec(raw: unknown): ExpressionSpec | null;
/** 宿主写 BlendShape 权重的口子。VRM 1.0 是 expressionManager.setValue(name, value)。 */
export interface ExpressionSink {
    set(name: string, value: number): void;
    /** 模型没有这个表情时的通知，只用来诊断。 */
    missing?(name: string): void;
}
export interface ExpressionStageOptions {
    apply: ExpressionSink;
    now?: () => number;
    /** 可用的表情名；给了就过滤掉模型没有的，避免每帧写无效名。 */
    available?: readonly string[] | null;
}
/**
 * 一个表情层：同一时刻只有一个当前表情，替换时交叉淡化。
 *
 * 每个表情名每帧最多写一次：两个状态共有的名字直接插值权重，只有一边有的名字
 * 按自己那一边的包络淡入/淡出。这样替换时不会先掉回 0 再爬起来。
 */
export declare class ExpressionStage {
    private readonly _apply;
    private readonly _now;
    private readonly _available;
    private _current;
    private _leaving;
    private _missing;
    constructor({ apply, now, available }: ExpressionStageOptions);
    /** 当前表情名；没有就是 null。 */
    get current(): string | null;
    /** 上一段是否还在淡出。 */
    get transitioning(): boolean;
    /** 这个模型缺哪些被要求过的表情名（诊断用）。 */
    get missing(): string[];
    /** 换成这段表情。旧的那段同时开始淡出。 */
    set(spec: ExpressionSpec | null | undefined, nowMs?: number): void;
    /** 淡出到 0。没有当前表情时什么都不做。 */
    clear(nowMs?: number): void;
    /** 立刻抹掉，不做淡出。切角色、打断整段表演时用。 */
    reset(): void;
    /** 每帧调用一次：宿主写完基础 BlendShape 之后、渲染之前。 */
    update(nowMs?: number): void;
    private _envelope;
    private _write;
}
/**
 * 表情菜单：一行一个可用表情，直接进提示词。
 * `available` 为空表示不知道模型有什么，就列出 VRM 1.0 的标准名。
 */
export declare function describeExpressionMenu(available: readonly string[] | null | undefined, { aliases }?: {
    aliases?: Record<string, readonly string[]> | null;
}): string;
