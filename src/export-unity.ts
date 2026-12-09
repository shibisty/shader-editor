// Graph → Unity ShaderLab (built-in render pipeline, CGPROGRAM). The GLSL pieces of the compiler are
// translated to HLSL: vecN → floatN, mix → lerp, texture() → tex2D, … and GLSL-style globals become
// `static` variables that vert/frag fill from the interpolators.
import type { Blueprint, NodeRegistry } from 'blueprintsjs';
import { compile } from './compiler';
import type { CompileOptions, Diagnostic, ShaderStage } from './types';
import { HELPERS, resolveHelpers } from './glsl-lib';

/* ----------------------------------------------------------------------- GLSL → HLSL */
function matchParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) return i;
  }
  throw new Error('Unbalanced parentheses in generated GLSL');
}

function splitArgs(inner: string): string[] {
  const out: string[] = [];
  let depth = 0,
    from = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      out.push(inner.slice(from, i).trim());
      from = i + 1;
    }
  }
  const last = inner.slice(from).trim();
  if (last || out.length) out.push(last);
  return out;
}

const CALL = /\b(vec[234]|textureLod|texture|atan|mod)\s*\(/;

function rewrite(name: string, args: string[], stage: ShaderStage): string {
  if (name === 'textureLod') return `tex2Dlod(${args[0]}, float4(${args[1]}, 0.0, ${args[2]}))`;
  if (name === 'texture') return stage === 'vertex' ? `tex2Dlod(${args[0]}, float4(${args[1]}, 0.0, 0.0))` : `tex2D(${args[0]}, ${args[1]})`;
  if (name === 'atan') return args.length === 2 ? `atan2(${args[0]}, ${args[1]})` : `atan(${args[0]})`;
  if (name === 'mod') return `bp_mod(${args.join(', ')})`;
  const t = `float${name.charAt(3)}`;
  return args.length === 1 ? `((${t})(${args[0]}))` : `${t}(${args.join(', ')})`; // HLSL has no scalar splat constructor
}

function calls(s: string, stage: ShaderStage): string {
  let out = '';
  for (;;) {
    const m = CALL.exec(s);
    if (!m) return out + s;
    const open = m.index + m[0].length - 1;
    const close = matchParen(s, open);
    out +=
      s.slice(0, m.index) +
      rewrite(
        m[1]!,
        splitArgs(s.slice(open + 1, close)).map((a) => calls(a, stage)),
        stage,
      );
    s = s.slice(close + 1);
  }
}

/** Translates a piece of the generated GLSL (types, intrinsics, samplers). */
export function toHlsl(src: string, stage: ShaderStage = 'fragment'): string {
  return calls(src, stage)
    .replace(/\bvec([234])\b/g, 'float$1')
    .replace(/\bmix\b/g, 'lerp')
    .replace(/\bfract\b/g, 'frac')
    .replace(/\binversesqrt\b/g, 'rsqrt')
    .replace(/\bdFdx\b/g, 'ddx')
    .replace(/\bdFdy\b/g, 'ddy')
    .replace(/\btextureSize\(\s*uTex(\d+)\s*,\s*0\s*\)/g, '_Tex$1_TexelSize.zw')
    .replace(/\buTex(\d+)\b/g, '_Tex$1');
}

/* ---------------------------------------------------------------------------- shader */
const PRELUDE = `#define uTime _Time.y

// BP_* are what the graph's nodes read; vert / frag fill the globals below.
static float4 g_uvwt;       // mesh UV in xy; particle custom vertex streams in zw
static float3 g_pos;
static float3 g_normal;
static float3 g_normalV;
static float3 g_viewDir;
static float4 g_color;
#define BP_UVWT g_uvwt
#define BP_UV g_uvwt.xy
#define BP_POS g_pos
#define BP_NORMAL g_normal
#define BP_NORMALV g_normalV
#define BP_VIEWDIR g_viewDir
#define BP_VCOLOR g_color

float bp_mod(float x, float y) { return x - y * floor(x / y); }
float3 bp_mod(float3 x, float3 y) { return x - y * floor(x / y); }`;

const indent = (s: string, n = 4): string =>
  s
    .split('\n')
    .map((l) => (l.trim() ? ' '.repeat(n) + l : l))
    .join('\n');

export interface UnityShader {
  text: string;
  diagnostics: Diagnostic[];
  textures: string[];
}

export function unityShader(bp: Blueprint, registry: NodeRegistry, options: CompileOptions = {}): UnityShader {
  const r = compile(bp, registry, { ...options, target: 'unity' });
  const { vertex: V, fragment: F } = r.parts;
  const helpers = resolveHelpers(new Set([...V.helpers, ...F.helpers]))
    .map((n) => HELPERS[n]!.code)
    .join('\n\n');
  const functions = [...new Set([...V.functions, ...F.functions])].join('\n\n');
  const name = String(bp.name || 'Shader').replace(/["\\/]/g, '-');
  const props = r.textures.map((n, i) => `        _Tex${i} ("${String(n).replace(/"/g, "'")}", 2D) = "white" {}`).join('\n');
  const glsl = [...V.lines, ...F.lines, ...V.functions, ...F.functions].join('\n');
  // Unity fills _TexN_TexelSize (1/w, 1/h, w, h) for every texture property; declared when the graph reads it
  const samplers = r.textures
    .map((_, i) => `sampler2D _Tex${i};${new RegExp(`textureSize\\(\\s*uTex${i}\\b`).test(glsl) ? `\nfloat4 _Tex${i}_TexelSize;` : ''}`)
    .join('\n');
  const { varyings, raster } = r.parts;
  const vhlsl = (t: string) => (t === 'vec3' ? 'float3' : 'float');
  const statics = varyings.map((v) => `static ${vhlsl(v.type)} ${v.name}; // per vertex → fragment`).join('\n');
  let slot = 5;
  const v2fExtra = [
    ...(raster.affine > 0 ? [`float3 affine : TEXCOORD${slot++}; // UV · w, w (affine mapping)`] : []),
    ...varyings.map((v) => `${vhlsl(v.type)} ${v.name} : TEXCOORD${slot++};`),
  ];
  const vertExtra = [
    ...(raster.snap
      ? [
          `// PS1-style vertex snapping to a ${raster.snap[0]} × ${raster.snap[1]} grid per clip-space unit`,
          `float2 grid = float2(${raster.snap[0].toFixed(1)}, ${raster.snap[1].toFixed(1)});`,
          'o.pos.xy = floor(grid * o.pos.xy / o.pos.w) / grid * o.pos.w;',
        ]
      : []),
    ...(raster.affine > 0 ? ['o.affine = float3(v.uvwt.xy * o.pos.w, o.pos.w);'] : []),
    ...varyings.map((v) => `o.${v.name} = ${v.name};`),
  ];
  const fragExtra = [
    ...(raster.affine > 0 ? [`g_uvwt.xy = lerp(i.uvwt.xy, i.affine.xy / i.affine.z, ${raster.affine});`] : []),
    ...varyings.map((v) => `${v.name} = i.${v.name};`),
  ];

  const text = `// Generated by Shader Blueprints. Built-in render pipeline, unlit transparent.
// Images: assign them to the properties below; for "Non-colour" images untick sRGB in the import
// settings, "sRGB" images keep it on. Colour maths is linear: use a Linear colour space project.
// Particle systems: add the Custom Vertex Streams UV (TEXCOORD0.xy) and Custom1.xy (TEXCOORD0.zw) for Vertex TexCoord W and T.
Shader "ShaderBlueprints/${name}"
{
    Properties
    {
${props || '        // (no images)'}
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Off

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"

${indent(PRELUDE, 12)}

${samplers ? indent(samplers, 12) + '\n\n' : ''}${statics ? indent(statics, 12) + '\n\n' : ''}${indent(toHlsl([helpers, functions].filter(Boolean).join('\n\n')), 12)}

            float3 bp_vertex_offset()
            {
${indent(toHlsl(V.lines.join('\n'), 'vertex'), 12)}
                return ${toHlsl(V.offset, 'vertex')};
            }

            static float3 bp_normal_out = float3(0.0, 0.0, 1.0); // set by the graph, unused by this unlit pass

            float4 bp_surface()
            {
${indent(toHlsl(F.lines.join('\n')), 12)}
                ${toHlsl(F.ret)}
            }

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float4 uvwt : TEXCOORD0;
                float4 color : COLOR;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float4 uvwt : TEXCOORD0;
                float3 opos : TEXCOORD1;
                float3 onormal : TEXCOORD2;
                float3 normalV : TEXCOORD3;
                float3 viewDir : TEXCOORD4;
                float4 color : COLOR;${v2fExtra.map((l) => '\n                ' + l).join('')}
            };

            v2f vert (appdata v)
            {
                v2f o;
                g_uvwt = v.uvwt;
                g_pos = v.vertex.xyz;
                g_normal = v.normal;
                g_normalV = mul((float3x3)UNITY_MATRIX_IT_MV, v.normal);
                g_viewDir = -UnityObjectToViewPos(v.vertex.xyz);
                g_color = v.color;
                float3 pos = v.vertex.xyz + bp_vertex_offset();
                o.pos = UnityObjectToClipPos(float4(pos, 1.0));
                o.uvwt = v.uvwt;
                o.opos = v.vertex.xyz;
                o.onormal = v.normal;
                o.normalV = g_normalV;
                o.viewDir = -UnityObjectToViewPos(pos);
                o.color = v.color;${vertExtra.map((l) => '\n                ' + l).join('')}
                return o;
            }

            float4 frag (v2f i) : SV_Target
            {
                g_uvwt = i.uvwt;
                g_pos = i.opos;
                g_normal = i.onormal;
                g_normalV = i.normalV;
                g_viewDir = i.viewDir;
                g_color = i.color;${fragExtra.map((l) => '\n                ' + l).join('')}
                return bp_surface();
            }
            ENDCG
        }
    }
}
`;
  return { text, diagnostics: r.diagnostics, textures: r.textures };
}
