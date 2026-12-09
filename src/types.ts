// Shared types of the shader compiler, the node set and the exporters.
import type { NodeDef, NodeInstance, PinDef, PinType } from 'blueprintsjs';

/** GLSL value types the graph works with. */
export type GlType = 'float' | 'vec3';

/** Pin types of the shader nodes. `number` = float; inputs are `any` (the compiler converts). */
export type ShaderPinType = 'number' | 'vec3' | 'color' | 'any';

/** blueprintsjs has a closed `PinType` set; the shader types are passed through as-is. */
export const asPinType = (t: ShaderPinType): PinType => t as PinType;

export type ShaderStage = 'fragment' | 'vertex';
export type CompileTarget = 'web' | 'unity';
export type Severity = 'error' | 'warning';

/** Stable diagnostic codes; the text shown to the user is translated from the code and params. */
export type DiagnosticCode =
  'no-output' | 'many-outputs' | 'cycle' | 'bad-literal' | 'unknown-helper' | 'unknown-node' | 'no-glsl' | 'compile-error' | 'node-warning';

/** Codes of node warnings (`c.warn(code, params)`), translated like diagnostics. */
export type NodeWarningCode = 'bad-pin' | 'bad-stop' | 'bad-color' | 'ramp-stops' | 'normalmap-vertex' | 'bump-vertex';

export type DiagnosticParams = Record<string, string | number>;

export interface Diagnostic {
  severity: Severity;
  code: DiagnosticCode;
  /** English text (logs, tests, tools without translations). */
  message: string;
  /** For `node-warning`: what the node reported. */
  warning?: NodeWarningCode;
  params?: DiagnosticParams;
  nodeId?: string;
}

/** What a node's `glsl(c)` handler gets. */
export interface GlslContext {
  readonly node: NodeInstance;
  readonly stage: ShaderStage;
  readonly target: CompileTarget;
  /** GLSL float literal. */
  f(n: unknown): string;
  /** A setting of the node (or its default). */
  prop(id: string): unknown;
  /** GLSL expression of an input converted to `type`. */
  in(pinId: string, type?: GlType): string;
  /** Whether a wire feeds the input. */
  linked(pinId: string): boolean;
  /** Includes a helper from glsl-lib (emitted once, dependencies first). */
  use(name: string): void;
  /** Sampler uniform name for an image of the texture library. */
  texture(name: string): string;
  /** Adds a GLSL function definition (once per name) before the stage's main function. */
  fn(name: string, code: string): void;
  /** A statement emitted before the node's outputs. */
  line(code: string): void;
  /** A fresh local variable name. */
  tmp(hint?: string): string;
  /** Reports a warning on the node. */
  warn(code: NodeWarningCode, params?: DiagnosticParams): void;
}

/** Output pin → GLSL expression. */
export type GlslOutputs = Record<string, string>;

/** A blueprintsjs node definition plus the GLSL handler. */
export interface ShaderNodeDef extends NodeDef {
  glsl?(c: GlslContext): GlslOutputs | undefined | void;
}

export interface StageParts {
  helpers: string[];
  functions: string[];
  lines: string[];
}

export interface CompileOptions {
  /** Display title of a node (translated titles come from the editor). */
  title?: (def: NodeDef, node: NodeInstance) => string;
  target?: CompileTarget;
}

/** Material Output settings that change the vertex → fragment plumbing (PS1-style rendering). */
export interface RasterSettings {
  /** Clip-space vertex snapping grid (cells per NDC unit, e.g. the PS1's 160 × 120), or null. */
  snap: [number, number] | null;
  /** 0 = perspective-correct UVs, 1 = affine (screen-linear) UVs, in between = a blend. */
  affine: number;
}

export interface CompileResult {
  vertex: string;
  fragment: string;
  /** Raw GLSL pieces, for exporters that build their own shader around them (Unity). */
  parts: {
    vertex: StageParts & { offset: string };
    fragment: StageParts & { ret: string };
    /** Values the vertex stage computes for the fragment stage (Per Vertex nodes). */
    varyings: { name: string; type: GlType }[];
    /** Material Output settings for vertex snapping and affine texture mapping. */
    raster: RasterSettings;
  };
  /** `textures[i]` is the library name bound to the sampler `uTex<i>`. */
  textures: string[];
  diagnostics: Diagnostic[];
  hasErrors: boolean;
}

export type { NodeInstance, PinDef };
