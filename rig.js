// 3파츠 버츄얼 리그: 메시 변형 + WebGL 렌더러
// 좌표계: 원본 그림 2000x2000 픽셀 (y 아래 방향)

export const HEAD = { cx: 1038, cy: 800, rx: 445, ry: 620, rz: 330 };
export const PIVOT = { x: 1038, y: 1300 };
const AXIS_Y = 960, FOCAL = 2600;
export const LIMIT = { yaw: 0.42, pitch: 0.24, roll: 0.22 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// 얼굴 깊이: 세로 윤곽(이마→눈→코밑→입→턱) x 가로 둥글기
const PROFILE = [[205, 60], [420, 230], [680, 318], [800, 325], [910, 300], [1060, 312], [1210, 318], [1300, 296], [1420, 292], [1700, 285]];
function depthY(y) {
  if (y <= PROFILE[0][0]) return PROFILE[0][1];
  for (let i = 1; i < PROFILE.length; i++) {
    const a = PROFILE[i - 1], b = PROFILE[i];
    if (y <= b[0]) return a[1] + (b[1] - a[1]) * smooth(a[0], b[0], y);
  }
  return PROFILE[PROFILE.length - 1][1];
}
const bend = u => (Math.abs(u) < 1 ? Math.cos(u * Math.PI / 2) : -0.9 * (Math.abs(u) - 1));
const faceZ = (x, y) => depthY(y) * bend((x - HEAD.cx) / 450);
// 코: 콧대에서 코끝으로 갈수록 튀어나옴
const noseZ = (x, y) => 95 * Math.exp(-Math.pow((x - HEAD.cx) / 75, 2)) * smooth(880, 1095, y) * (1 - smooth(1125, 1180, y));
// 머리카락: 앞머리는 얼굴 앞, 옆·뒷머리는 얼굴 뒤
function hairZ(x, y, low) {
  const ax = Math.abs(x - HEAD.cx);
  const front = (depthY(y) + 60) * bend(ax / 580);
  const back = low ? smooth(951, 1090, y) : 0; // 이음새(y=951)에서는 앞머리와 같은 깊이
  return front + (-20 - front) * back;
}

// 기본 파라미터 (모두 -1..1 또는 0..1)
export function defaultParams() {
  return {
    yaw: 0, pitch: 0, roll: 0, posX: 0, posY: 0,
    eyeL: 1, eyeR: 1, gazeX: 0, gazeY: 0, brow: 0,
    mouthOpen: 0, mouthSmile: 0,
  };
}

const VS = `
attribute vec2 a_pos; attribute vec2 a_uv;
uniform vec4 u_view; varying vec2 v_uv;
void main(){ v_uv=a_uv; vec2 p=a_pos*u_view.xy+u_view.zw; gl_Position=vec4(p,0.0,1.0); }`;
const FS = `
precision mediump float; varying vec2 v_uv;
uniform sampler2D u_tex; uniform sampler2D u_mask; uniform vec2 u_shift; uniform float u_mode; uniform float u_alpha;
void main(){
  if(u_mode>0.5){
    vec4 c=texture2D(u_tex,v_uv-u_shift);
    float m=texture2D(u_mask,v_uv).a;
    gl_FragColor=c*m*u_alpha;
  } else {
    gl_FragColor=texture2D(u_tex,v_uv)*u_alpha;
  }
}`;

export class Rig {
  constructor(canvas, base = 'assets/') {
    this.canvas = canvas;
    this.base = base;
    const opts = { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: false };
    let gl = canvas.getContext('webgl2', opts);
    this.gl2 = !!gl;
    if (!gl) gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) throw new Error('이 브라우저는 WebGL을 지원하지 않아요');
    this.gl = gl;
    this.p = defaultParams();
    this.view = { zoom: 1, offY: 0, offX: 0 };
    this.bg = [0, 1, 0, 1];
    this.hair = { p: 0, v: 0, lag: 0, py: 0, vy: 0, lagY: 0 };
    this.t = 0;
    this.lowRes = false;
  }

  async load() {
    const gl = this.gl;
    this.rig = await (await fetch(this.base + 'rig.json')).json();
    this._prog();
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const parts = this.rig.parts;
    const imgs = await Promise.all(this.rig.order.map(n => loadImage(this.base + parts[n].file)));
    this.parts = [];
    const byName = {};
    this.rig.order.forEach((name, i) => {
      const P = parts[name];
      const img = imgs[i];
      const tex = this._texture(img, maxTex);
      const kind = name.replace(/[LR]$/, '');
      const side = /[LR]$/.test(name) && name !== 'lidLL' && name !== 'lidLR' ? name.slice(-1) : (name === 'lidLL' ? 'L' : name === 'lidLR' ? 'R' : null);
      let k = kind;
      if (name.startsWith('lidL') && name.length === 5) k = 'lidL';
      if (name.startsWith('lidU')) k = 'lidU';
      const dens = { body: 34, head: 30, hair: 36, hairback: 36, hairlow: 36, hairfill: 36, facebase: 36, browL: 14, browR: 14, mouth: 24, mouthin: 24 }[name];
      let cols, rows;
      if (k === 'white' || k === 'iris') { cols = 40; rows = 12; }
      else if (k === 'lidU' || k === 'lidL') { cols = 44; rows = 8; }
      else if (name === 'mouth' || name === 'mouthin') { cols = 28; rows = 10; }
      else { cols = dens || 16; rows = Math.max(4, Math.round(cols * P.h / P.w)); }
      const mesh = this._mesh(P, cols, rows);
      const part = { name, kind: k, side, P, tex, mesh };
      byName[name] = part;
      this.parts.push(part);
    });
    for (const s of ['L', 'R']) byName['iris' + s].maskTex = byName['white' + s].tex;
    this.byName = byName;
    // 눈 형상
    this.eyes = {};
    for (const s of ['L', 'R']) {
      const g = this.rig.eyes[s];
      this.eyes[s] = g;
    }
    const m = this.rig.mouth;
    const mcx = (m.x0 + m.x1) / 2;
    this.mouth = { x0: m.x0, x1: m.x1, top: m.top, cx: mcx, hw: (m.x1 - m.x0) / 2, y: m.top[0] * mcx * mcx + m.top[1] * mcx + m.top[2] };
  }

  _prog() {
    const gl = this.gl;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    this.prog = pr;
    this.loc = {
      pos: gl.getAttribLocation(pr, 'a_pos'), uv: gl.getAttribLocation(pr, 'a_uv'),
      view: gl.getUniformLocation(pr, 'u_view'), tex: gl.getUniformLocation(pr, 'u_tex'),
      mask: gl.getUniformLocation(pr, 'u_mask'), shift: gl.getUniformLocation(pr, 'u_shift'),
      mode: gl.getUniformLocation(pr, 'u_mode'), alpha: gl.getUniformLocation(pr, 'u_alpha'),
    };
  }

  _texture(img, maxTex) {
    const gl = this.gl;
    let src = img;
    const limit = Math.min(maxTex, this.lowRes ? 1024 : 4096);
    const sc = Math.min(1, limit / Math.max(img.width, img.height));
    if (sc < 1) {
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      src = c;
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.gl2) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    return t;
  }

  _mesh(P, cols, rows) {
    const gl = this.gl;
    const n = (cols + 1) * (rows + 1);
    const base = new Float32Array(n * 2), uv = new Float32Array(n * 2), pos = new Float32Array(n * 2);
    let i = 0;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const u = c / cols, v = r / rows;
      base[i * 2] = P.x + u * P.w; base[i * 2 + 1] = P.y + v * P.h;
      uv[i * 2] = u; uv[i * 2 + 1] = v; i++;
    }
    const idx = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    const ub = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ub);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    const pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    return { n, base, pos, ib, ub, pb, count: idx.length };
  }

  // ---------- 변형 ----------
  _state(dt) {
    const p = this.p;
    const yaw = clamp(p.yaw, -1, 1) * LIMIT.yaw;
    const pitch = clamp(p.pitch, -1, 1) * LIMIT.pitch;
    const roll = clamp(p.roll, -1, 1) * LIMIT.roll;
    const breath = Math.sin(this.t * Math.PI * 2 / 4.2);
    const bs = 1 + 0.006 * breath;
    const S = {
      cy: Math.cos(yaw), sy: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch), roll,
      tx: p.posX * 46 + yaw * 8, ty: p.posY * 26 - (2000 - PIVOT.y) * (bs - 1) - Math.abs(yaw) * 6,
      bx: p.posX * 16 + yaw * 14, by: p.posY * 8, bs, lean: roll * 0.12,
    };
    // 머리카락 스프링 (머리 움직임에 뒤늦게 따라옴)
    const h = this.hair;
    const ax = S.tx + roll * 280 + yaw * 35;
    const ay = S.ty + pitch * 60;
    const k = 70, d = 10;
    const step = Math.min(dt, 0.05);
    h.v += (k * (ax - h.p) - d * h.v) * step; h.p += h.v * step;
    h.vy += (k * (ay - h.py) - d * h.vy) * step; h.py += h.vy * step;
    h.lag = clamp(h.p - ax, -90, 90);
    h.lagY = clamp(h.py - ay, -40, 40);
    S.hair = h;
    return S;
  }

  // 머리 회전(3D 근사) + 기울기 + 이동
  _hp(S, x, y, z, rollK, out) {
    const dx = x - HEAD.cx, dy = y - AXIS_Y;
    const xr = dx * S.cy + z * S.sy;
    const zr = -dx * S.sy + z * S.cy;
    const yr = dy * S.cp - zr * S.sp;
    const zz = dy * S.sp + zr * S.cp;
    const f = (FOCAL - z) / (FOCAL - zz); // 원근 (정면에서는 1)
    const x1 = HEAD.cx + xr * f, y1 = AXIS_Y + yr * f;
    const r = S.roll * rollK, cr = Math.cos(r), sr = Math.sin(r);
    const ox = x1 - PIVOT.x, oy = y1 - PIVOT.y;
    out[0] = PIVOT.x + ox * cr - oy * sr + S.tx;
    out[1] = PIVOT.y + ox * sr + oy * cr + S.ty;
  }

  _eyeAt(s, x) {
    const g = this.eyes[s];
    const fx = clamp((x - g.xa) / g.step, 0, g.T.length - 1);
    const i = Math.min(Math.floor(fx), g.T.length - 2), f = fx - i;
    const T = g.T[i] + (g.T[i + 1] - g.T[i]) * f;
    const B = g.B[i] + (g.B[i + 1] - g.B[i]) * f;
    const out = x < g.xa ? g.xa - x : x > g.xb ? x - g.xb : 0;
    const w = Math.max(0, 1 - out / (70 * (this.rig.faceScale || 1)));
    return { T, B, D: Math.max(0, B - T) * w, w };
  }

  _deform(part, S) {
    const p = this.p, m = part.mesh, b = m.base, o = m.pos;
    const tmp = [0, 0];
    const k = part.kind, s = part.side;
    const n = m.n;
    if (k === 'body') {
      const cr = Math.cos(S.lean), sr = Math.sin(S.lean);
      for (let i = 0; i < n; i++) {
        let x = b[i * 2], y = b[i * 2 + 1];
        let yb = 2000 - (2000 - y) * S.bs;
        const ox = x - HEAD.cx, oy = yb - 2150;
        let xb = HEAD.cx + ox * cr - oy * sr + S.bx;
        yb = 2150 + ox * sr + oy * cr + S.by;
        const wn = (1 - smooth(1150, 1470, y)) * smooth(770, 830, x) * (1 - smooth(1245, 1305, x));
        if (wn > 0) {
          this._hp(S, x, y, 0, 1, tmp);
          xb += (tmp[0] - xb) * wn; yb += (tmp[1] - yb) * wn;
        }
        o[i * 2] = xb; o[i * 2 + 1] = yb;
      }
      return;
    }
    if (k === 'hair' || k === 'hairback' || k === 'hairlow' || k === 'hairfill') {
      const h = S.hair, wind = Math.sin(this.t * 1.3);
      for (let i = 0; i < n; i++) {
        const x = b[i * 2], y = b[i * 2 + 1];
        const wH = Math.pow(smooth(360, 1760, y), 1.3);
        const z = hairZ(x, y, k === 'hairlow' || k === 'hairfill');
        this._hp(S, x, y, z, 1 - 0.45 * wH, tmp);
        const side = Math.abs(x - HEAD.cx) / 900;
        tmp[0] += h.lag * wH * 0.9 + wind * 4 * wH * (0.5 + side) + Math.sin(this.t * 2.1 + y * 0.006) * 1.5 * wH;
        tmp[1] += h.lagY * wH * 0.5;
        o[i * 2] = tmp[0]; o[i * 2 + 1] = tmp[1];
      }
      return;
    }
    const blink = s ? 1 - clamp(s === 'L' ? p.eyeL : p.eyeR, 0, 1) : 0;
    const mo = clamp(p.mouthOpen, 0, 1), sm = clamp(p.mouthSmile, -1, 1);
    const M = this.mouth, fk = this.rig.faceScale || 1;
    for (let i = 0; i < n; i++) {
      let x = b[i * 2], y = b[i * 2 + 1];
      let z = faceZ(x, y);
      if (k === 'head') {
        // 입 벌리면 턱이 살짝 내려감
        const u = (x - M.cx) / 300;
        y += mo * 16 * smooth(M.y + 40, M.y + 130, y) * Math.max(0, 1 - u * u);
      } else if (k === 'white' || k === 'iris') {
        const e = this._eyeAt(s, x);
        const C = e.B - 0.12 * e.D;
        y = C + (y - C) * (1 - blink * (e.w > 0 ? 1 : 0));
        z -= 6;
      } else if (k === 'lidU') {
        const e = this._eyeAt(s, x);
        const C = e.B - 0.12 * e.D;
        y += blink * (C - (e.B - e.D)) ;
        y -= p.brow * 2 * fk;
        z -= 6;
      } else if (k === 'lidL') {
        const e = this._eyeAt(s, x);
        y -= blink * 0.12 * e.D;
        z -= 6;
      } else if (k === 'brow') {
        y -= p.brow * 16 * fk;
        y += blink * 5 * fk;
        z += 8;
      } else if (k === 'mouth' || k === 'mouthin') {
        const u = clamp((x - M.cx) / M.hw, -1.2, 1.2);
        if (k === 'mouthin') {
          const top = M.top[0] * x * x + M.top[1] * x + M.top[2] + 2;
          y = top + (y - top) * mo * 0.78;
        } else {
          y += mo * 2 * (1 - u * u);
        }
        y -= (sm * 10 * u * u - sm * 2) * fk;
        x += sm * 6 * u * fk;
        z += 10;
      } else if (k === 'facebase') {
        z += noseZ(x, y);
      }
      this._hp(S, x, y, z, 1, tmp);
      o[i * 2] = tmp[0]; o[i * 2 + 1] = tmp[1];
    }
  }

  resize() {
    const c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  render(dt) {
    const gl = this.gl;
    this.t += dt;
    this.resize();
    const W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    const [r, g, bl, a] = this.bg;
    gl.clearColor(r * a, g * a, bl * a, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.prog);
    // 화면 맞춤: 그림 영역 (가로 2000, 세로 0~2000) 을 캔버스에 맞춤
    const landscape = W >= H;
    // 세로 화면은 살짝 크게 (어깨 끝이 화면 밖으로)
    const fit = (landscape ? Math.min(W / 2000, H / 2000) : W / 1750) * this.view.zoom;
    // 가로 화면은 가운데, 세로 화면은 몸 아래쪽을 화면 바닥에 붙임
    const cx = HEAD.cx - this.view.offX, cy = (landscape ? 925 : 1985 - H / (2 * fit)) - this.view.offY;
    const sx = (2 * fit) / W, sy = (-2 * fit) / H;
    gl.uniform4f(this.loc.view, sx, sy, -cx * sx, -cy * sy);
    gl.uniform1i(this.loc.tex, 0);
    gl.uniform1i(this.loc.mask, 1);
    gl.uniform1f(this.loc.alpha, 1);
    const S = this._state(dt);
    for (const part of this.parts) {
      const m = part.mesh;
      if (part.kind === 'iris') {
        // 흰자와 같은 메시 위치 사용
        m.pos.set(this.byName['white' + part.side].mesh.pos);
      } else {
        this._deform(part, S);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pb);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.pos);
      gl.enableVertexAttribArray(this.loc.pos);
      gl.vertexAttribPointer(this.loc.pos, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.ub);
      gl.enableVertexAttribArray(this.loc.uv);
      gl.vertexAttribPointer(this.loc.uv, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, part.tex);
      if (part.kind === 'iris') {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, part.maskTex);
        gl.uniform1f(this.loc.mode, 1);
        const fk = this.rig.faceScale || 1;
        const gx = clamp(this.p.gazeX, -1, 1) * 24 * fk, gy = clamp(this.p.gazeY, -1, 1) * 9 * fk;
        gl.uniform2f(this.loc.shift, gx / part.P.w, gy / part.P.h);
      } else {
        gl.uniform1f(this.loc.mode, 0);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }
  }
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('이미지 로드 실패: ' + src));
    im.src = src;
  });
}
