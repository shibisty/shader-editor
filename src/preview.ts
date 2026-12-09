// WebGL2 preview: a plane or a UV sphere drawn with the generated fragment shader.
/* ------------------------------------------------------------ tiny mat4 (column-major) */
type Mat4 = Float32Array;

const mul = (a: Mat4, b: Mat4): Mat4 => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
    }
  return o;
};
const perspective = (fovy: number, aspect: number, n: number, f: number): Mat4 => {
  const t = 1 / Math.tan(fovy / 2);
  return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
};
const translate = (x: number, y: number, z: number): Mat4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const rotY = (a: number): Mat4 => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
};
const rotX = (a: number): Mat4 => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
};

/* ------------------------------------------------------------------------------- meshes */
interface MeshData {
  pos: number[];
  nor: number[];
  uv: number[];
  idx: number[];
}

function planeMesh(n = 64): MeshData {
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      const u = x / n,
        v = y / n;
      pos.push(u * 2 - 1, v * 2 - 1, 0);
      nor.push(0, 0, 1);
      uv.push(u, v);
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = y * (n + 1) + x,
        b = a + n + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return { pos, nor, uv, idx };
}
/** Cube of side 1.5 with one quad (two triangles) per face and 0..1 UVs on every face: big polygons show affine texture warping. */
function cubeMesh(): MeshData {
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const h = 0.75;
  // [normal, u axis, v axis]
  const faces: [number[], number[], number[]][] = [
    [
      [0, 0, 1],
      [1, 0, 0],
      [0, 1, 0],
    ],
    [
      [0, 0, -1],
      [-1, 0, 0],
      [0, 1, 0],
    ],
    [
      [1, 0, 0],
      [0, 0, -1],
      [0, 1, 0],
    ],
    [
      [-1, 0, 0],
      [0, 0, 1],
      [0, 1, 0],
    ],
    [
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, -1],
    ],
    [
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 1],
    ],
  ];
  for (const [n, u, v] of faces) {
    const base = pos.length / 3;
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      for (let k = 0; k < 3; k++) pos.push((n[k]! + (a * 2 - 1) * u[k]! + (b * 2 - 1) * v[k]!) * h);
      nor.push(...n);
      uv.push(a, b);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { pos, nor, uv, idx };
}

function sphereMesh(seg = 64, rings = 32): MeshData {
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let y = 0; y <= rings; y++) {
    const v = y / rings,
      phi = v * Math.PI;
    for (let x = 0; x <= seg; x++) {
      const u = x / seg,
        th = u * Math.PI * 2;
      const nx = Math.cos(th) * Math.sin(phi),
        ny = Math.cos(phi),
        nz = Math.sin(th) * Math.sin(phi);
      pos.push(nx, ny, nz);
      nor.push(nx, ny, nz);
      uv.push(u, v);
    }
  }
  for (let y = 0; y < rings; y++)
    for (let x = 0; x < seg; x++) {
      const a = y * (seg + 1) + x,
        b = a + seg + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  return { pos, nor, uv, idx };
}

export type MeshKind = 'sphere' | 'cube' | 'plane';

export interface PreviewOptions {
  mesh: MeshKind;
  lit: boolean;
  srgb: boolean;
  spin: boolean;
  /** Fixed time in seconds (stills, tests); `null` = real time. */
  time: number | null;
  /** Render at 240 lines and scale up without smoothing (PS1-like resolution). */
  lowres: boolean;
}

export type ShaderResult = { ok: true; log: '' } | { ok: false; log: string; stage: 'vertex' | 'fragment' | 'link' };

interface Mesh {
  vao: WebGLVertexArrayObject;
  count: number;
  buffers: WebGLBuffer[];
}

interface Program {
  prog: WebGLProgram;
  samplers: { name: string; unit: number; loc: WebGLUniformLocation }[];
  uMVP: WebGLUniformLocation | null;
  uModelView: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uNormalMat: WebGLUniformLocation | null;
  uLit: WebGLUniformLocation | null;
  uSRGB: WebGLUniformLocation | null;
}

/** Thrown when the browser has no WebGL2 (the app shows a translated message). */
export class NoWebGLError extends Error {
  constructor() {
    super('WebGL2 is not available');
    this.name = 'NoWebGLError';
  }
}

export class Preview {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly opts: PreviewOptions = { mesh: 'sphere', lit: true, srgb: true, spin: true, time: null, lowres: false };
  private program: Program | null = null;
  private angle = 0;
  private last = performance.now();
  private readonly textures = new Map<string, WebGLTexture>();
  private readonly white: WebGLTexture;
  private readonly meshes: Record<MeshKind, Mesh>;
  private readonly ro: ResizeObserver;
  private raf = 0;

  constructor(canvas: HTMLCanvasElement, { animate = true }: { animate?: boolean } = {}) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: !animate });
    if (!gl) throw new NoWebGLError();
    this.gl = gl;
    this.white = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.white);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.meshes = { plane: this.upload(planeMesh()), sphere: this.upload(sphereMesh()), cube: this.upload(cubeMesh()) };
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    if (animate) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private upload(m: MeshData): Mesh {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    const buffers: WebGLBuffer[] = [];
    gl.bindVertexArray(vao);
    (
      [
        [m.pos, 0, 3],
        [m.nor, 1, 3],
        [m.uv, 2, 2],
      ] as const
    ).forEach(([data, loc, size]) => {
      const b = gl.createBuffer();
      buffers.push(b);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    });
    const ib = gl.createBuffer();
    buffers.push(ib);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: m.idx.length, buffers };
  }

  private compileShader(type: number, src: string): { shader: WebGLShader | null; log: string } {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) return { shader: null, log: 'cannot create a shader' };
    gl.shaderSource(shader, src.replace(/[^\x00-\x7F]/g, '?')); // titles in comments may be non-ASCII
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return { shader, log: '' };
    const log = gl.getShaderInfoLog(shader) || 'shader compile error';
    gl.deleteShader(shader);
    return { shader: null, log };
  }

  /** Builds a program from the generated shader pair. On error the previous one keeps running. */
  setShader(vertexSrc: string, fragmentSrc: string, textureNames: string[] = []): ShaderResult {
    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vertexSrc);
    if (!vs.shader) return { ok: false, log: vs.log, stage: 'vertex' };
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fragmentSrc);
    if (!fs.shader) {
      gl.deleteShader(vs.shader);
      return { ok: false, log: fs.log, stage: 'fragment' };
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs.shader);
    gl.attachShader(prog, fs.shader);
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.bindAttribLocation(prog, 1, 'aNormal');
    gl.bindAttribLocation(prog, 2, 'aUV');
    gl.linkProgram(prog);
    gl.deleteShader(vs.shader);
    gl.deleteShader(fs.shader);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'link error';
      gl.deleteProgram(prog);
      return { ok: false, log, stage: 'link' };
    }
    if (this.program) gl.deleteProgram(this.program.prog);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const samplers = textureNames
      .map((name, i) => ({ name, unit: i, loc: gl.getUniformLocation(prog, `uTex${i}`) }))
      .filter((x): x is Program['samplers'][number] => x.loc != null);
    this.program = {
      prog,
      samplers,
      uMVP: u('uMVP'),
      uModelView: u('uModelView'),
      uTime: u('uTime'),
      uNormalMat: u('uNormalMat'),
      uLit: u('uLit'),
      uSRGB: u('uSRGB'),
    };
    return { ok: true, log: '' };
  }

  set<K extends keyof PreviewOptions>(key: K, value: PreviewOptions[K]): void {
    this.opts[key] = value;
    if (key === 'lowres') this.resize();
  }

  /** Uploads an image (ImageBitmap, already flipped) as a mip-mapped, repeating texture. */
  setTexture(name: string, source: TexImageSource): void {
    const gl = this.gl;
    this.deleteTexture(name);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    this.textures.set(name, tex);
  }

  deleteTexture(name: string): void {
    const tex = this.textures.get(name);
    if (tex) {
      this.gl.deleteTexture(tex);
      this.textures.delete(name);
    }
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    let h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.opts.lowres) {
      w = Math.max(1, Math.round((240 * w) / h));
      h = 240;
    }
    this.canvas.style.imageRendering = this.opts.lowres ? 'pixelated' : '';
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private frame(now: number): void {
    this.raf = requestAnimationFrame((t) => this.frame(t));
    this.render(now);
  }

  /** Draws one frame (`now` in ms; `opts.time` overrides it). */
  render(now: number = performance.now()): void {
    const gl = this.gl;
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    const solid = this.opts.mesh !== 'plane';
    if (this.opts.spin && solid) this.angle += dt * 0.5;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!this.program) return;
    const mesh = this.meshes[this.opts.mesh] ?? this.meshes.sphere;
    const aspect = this.canvas.width / this.canvas.height;
    const proj = perspective(Math.PI / 4, aspect, 0.1, 50);
    let mv = translate(0, 0, solid ? -3 : -(aspect < 1 ? 2.42 / aspect : 2.42));
    if (solid) mv = mul(mv, mul(rotX(0.35), rotY(this.angle)));
    const p = this.program;
    gl.useProgram(p.prog);
    gl.uniformMatrix4fv(p.uMVP, false, mul(proj, mv));
    gl.uniformMatrix4fv(p.uModelView, false, mv);
    gl.uniform1f(p.uTime, this.opts.time ?? now / 1000);
    gl.uniform1f(p.uLit, this.opts.lit ? 1 : 0);
    gl.uniformMatrix3fv(p.uNormalMat, false, new Float32Array([0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => mv[i]!))); // rotation only
    gl.uniform1f(p.uSRGB, this.opts.srgb ? 1 : 0);
    for (const sm of p.samplers) {
      // a missing image reads as white
      gl.activeTexture(gl.TEXTURE0 + sm.unit);
      gl.bindTexture(gl.TEXTURE_2D, this.textures.get(sm.name) || this.white);
      gl.uniform1i(sm.loc, sm.unit);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }

  /** Stops drawing and frees the GPU resources. */
  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    const gl = this.gl;
    if (this.program) gl.deleteProgram(this.program.prog);
    this.program = null;
    for (const tex of this.textures.values()) gl.deleteTexture(tex);
    this.textures.clear();
    gl.deleteTexture(this.white);
    for (const m of Object.values(this.meshes)) {
      gl.deleteVertexArray(m.vao);
      m.buffers.forEach((b) => gl.deleteBuffer(b));
    }
  }
}

/** `ERROR: 0:57: …` in a driver log → the line number (1-based) or null. */
export function errorLine(log: string | null | undefined): number | null {
  const m = /(?:ERROR|WARNING)?:?\s*\d+:(\d+):/.exec(log || '');
  return m ? Number(m[1]) : null;
}

/** The node whose `// n3 · Title` comment is the closest one above a line of the generated source. */
export function nodeAtLine(source: string, line: number): string | null {
  const lines = source.split('\n');
  for (let i = Math.min(line, lines.length) - 1; i >= 0; i--) {
    const m = /^\s*\/\/ (\S+) · /.exec(lines[i] ?? '');
    if (m) return m[1] ?? null;
  }
  return null;
}
