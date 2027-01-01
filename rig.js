// 3파츠 버츄얼 리그: 메시 변형 + WebGL 렌더러
// 좌표계: 원본 그림 2000x2000 픽셀 (y 아래 방향)

export const HEAD = { cx: 1038, cy: 800, rx: 445, ry: 620, rz: 330 };
export const PIVOT = { x: 1038, y: 1300 };
const AXIS_Y = 960, FOCAL = 2600;
export const LIMIT = { yaw: 0.46, pitch: 0.24, roll: 0.22 };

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
// 얼굴 윤곽의 반폭(높이별). 옆얼굴은 윤곽선에서 깊이 0 → 귀까지 뒤로 돌아감
let EDGE = null;
function setContour(c) {
  const h = c.half.map(v => (v[0] + v[1]) / 2);
  EDGE = { y0: c.y0, step: c.step, h: h.map((v, i) => { let t = 0, n = 0; for (let k = -2; k <= 2; k++) if (h[i + k] !== undefined) { t += h[i + k]; n++; } return t / n; }) };
}
function edgeAt(y) {
  if (!EDGE) return 440;
  const f = clamp((y - EDGE.y0) / EDGE.step, 0, EDGE.h.length - 1.001), i = Math.floor(f);
  return EDGE.h[i] + (EDGE.h[i + 1] - EDGE.h[i]) * (f - i);
}
const round = (u, p) => { u = Math.abs(u); return u < 1 ? 1 - Math.pow(u, p) : -1.5 * (u - 1); };
// 윤곽선 위의 깊이: 눈가는 0, 턱으로 내려올수록 앞으로 (돌렸을 때 볼→턱 선이 매끈하게 이어짐)
const RIM = [[860, 0], [1000, 34], [1100, 78], [1200, 114], [1300, 158], [1370, 212], [1418, 286], [1700, 286]];
function rimZ(y) {
  if (y <= RIM[0][0]) return 0;
  for (let i = 1; i < RIM.length; i++) { const a = RIM[i - 1], b = RIM[i]; if (y <= b[0]) return a[1] + (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0]); }
  return 286;
}
function faceZ(x, y) {
  const e = y < 1000 ? Math.max(edgeAt(y), 300) : Math.max(edgeAt(y), 24), u = Math.abs(x - HEAD.cx) / e, q = rimZ(y);
  return u < 1 ? q + (depthY(y) - q) * (1 - Math.pow(u, 2.1)) : q - Math.min(120, 1.2 * (u - 1) * e);
}
// ---------- 옆면 키폼 ----------
// 다 돌렸을 때의 모양은 그림(source/turn_left.png)의 윤곽을 따름. d<0 이 먼 쪽, d>0 이 가까운 쪽
let TURN = null;
const MID = [[200, -25], [420, -95], [680, -148], [900, -166], [1100, -160], [1217, -154], [1422, -147], [1700, -140]];
const lut = (t, y) => { if (y <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (y <= t[i][0]) { const a = t[i - 1], b = t[i]; return a[1] + (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0]); } return t[t.length - 1][1]; };
const row = (a, y) => { const f = clamp((y - TURN.y0) / TURN.step, 0, a.length - 1.001), i = Math.floor(f); return a[i] + (a[i + 1] - a[i]) * (f - i); };
// 가운데에서는 원래 크기에 가깝고, 끝(h)에서 정확히 목표 윤곽에 닿는 매끈한 곡선
function side(c, d, h, edge, k, pw) {
  const a = Math.abs(d), s = d < 0 ? -1 : 1, want = Math.abs(edge - c), u = a / h, rest = want - k * h;
  const v = u <= 1 ? k * a + rest * Math.pow(u, pw) : want + (a - h) * 0.7;
  return c + s * v;
}
function keyX(kind, d, y) {
  const c = lut(MID, y);
  if (kind === 'neck') return d;
  if (kind === 'near') return d > 0 ? 253 + (d - 340) * 1.176 : -398 + (d + 345) * 0.55;
  const h = Math.max(edgeAt(y), 24);
  if (kind === 'head') return d < 0 ? side(c, d, h, -row(TURN.far, y), 0.92, 2) : side(c, d, h, row(TURN.near, y), 0.97, 3);
  if (kind === 'face') return d < 0 ? side(c, d, h, -row(TURN.far, y), 0.92, 2) : c + 0.97 * d;
  const ch = c - 12, hx = d < 0 ? side(ch, d, 600, -568, 0.92, 2) : side(ch, d, 600, 590, 0.97, 3);
  if (kind !== 'low') return hx;
  const lx = d < 0 ? d * 0.85 : d * 0.97 + 5;
  return hx + (lx - hx) * smooth(951, 1110, y);
}
// 목표 그림 쪽 좌표 → 정면 좌표 (중간 각도에서 두 그림이 같은 윤곽으로 겹치게)
function invHead(X, y) {
  let a = -900, b = 900;
  for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (keyX('head', m, y) < X) a = m; else b = m; }
  return (a + b) / 2;
}
function turnX(kind, dx, y, S, bump) {
  const t = Math.abs(S.turn); if (t < 1e-5 || !TURN) return dx;
  const m = S.turn > 0 ? -1 : 1, d = dx * m;
  return m * (d + (keyX(kind, d, y) - d) * t - bump * 0.44 * t);
}
// 귀: 얼굴 윤곽에 붙어서 뒤로 젖혀짐
function earZ(x, y) {
  const e = Math.max(edgeAt(y), 300), ax = Math.abs(x - HEAD.cx);
  return ax <= e ? faceZ(x, y) : faceZ(HEAD.cx + e, y) - 1.7 * (ax - e);
}
// 코: 콧대에서 코끝으로 갈수록 튀어나옴
const noseZ = (x, y) => 95 * Math.exp(-Math.pow((x - HEAD.cx) / 75, 2)) * smooth(880, 1095, y) * (1 - smooth(1125, 1180, y));
// 머리카락: 앞머리는 얼굴 앞, 옆·뒷머리는 얼굴 뒤
function hairZ(x, y, low) {
  const ax = Math.abs(x - HEAD.cx), D = depthY(y) + 62;
  // 앞머리는 얼굴 앞, 옆으로 갈수록 두상을 따라 뒤통수 쪽으로 넘어감
  const u = ax / 475;
  const front = u < 1 ? D * (1 - u * u) : -Math.min(230, (ax - 475) * 1.15);
  if (!low) return front;
  return front + (Math.min(front, -70 - 0.25 * ax) - front) * smooth(951, 1110, y); // 목덜미는 얼굴 뒤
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
attribute vec2 a_pos; attribute vec2 a_uv; attribute float a_sh;
uniform vec4 u_view; varying vec2 v_uv; varying float v_sh;
void main(){ v_uv=a_uv; v_sh=a_sh; vec2 p=a_pos*u_view.xy+u_view.zw; gl_Position=vec4(p,0.0,1.0); }`;
// u_mode 0:일반 1:눈동자(흰자로 자름) 2:마스크 3:그림자 모양
const FS = `
precision mediump float; varying vec2 v_uv; varying float v_sh;
uniform sampler2D u_tex; uniform sampler2D u_mask; uniform vec2 u_shift; uniform float u_mode; uniform float u_a; uniform float u_hair; uniform vec3 u_tone;
void main(){
  vec4 c;
  if(u_mode>2.5){ c=vec4(0.0,0.0,0.0,texture2D(u_tex,v_uv).a); }
  else if(u_mode>1.5){ c=texture2D(u_tex,v_uv); if(c.a<0.5) discard; }
  else {
    if(u_mode>0.5) c=texture2D(u_tex,v_uv-u_shift)*texture2D(u_mask,v_uv).a;
    else c=texture2D(u_tex,v_uv);
    // 어두운 쪽은 살짝 붉게 (피부·머리에 자연스러운 그늘)
    float d=max(0.0,1.0-v_sh);
    c.rgb=min(c.rgb*mix(vec3(1.0-d*0.62,1.0-d*1.15,1.0-d*1.02),vec3(1.0-d*0.8),u_hair)*max(1.0,v_sh)+c.a*max(0.0,v_sh-1.05)*vec3(0.10,0.10,0.12),vec3(c.a));
    // 얼굴 피부를 전신 그림의 따뜻한 톤에 맞춤
    vec3 q=c.rgb/max(c.a,0.02); c.rgb=min(c.rgb*mix(vec3(1.0),u_tone,smoothstep(0.012,0.05,q.r-q.b)*smoothstep(0.3,0.7,q.g)),vec3(c.a));
  }
  gl_FragColor=c*u_a;
}`;
const VS2 = `attribute vec2 a_pos; varying vec2 v; void main(){ v=a_pos*0.5+0.5; gl_Position=vec4(a_pos,0.0,1.0); }`;
const FS2 = `
precision mediump float; varying vec2 v; uniform sampler2D u_tex; uniform vec2 u_px; uniform float u_a;
void main(){
  float s=texture2D(u_tex,v).a*2.0;
  for(int i=0;i<8;i++){ float t=float(i)*0.7854; vec2 d=vec2(cos(t),sin(t))*u_px;
    s+=texture2D(u_tex,v+d).a+texture2D(u_tex,v+d*0.5).a; }
  float a=s/18.0*u_a; gl_FragColor=vec4(vec3(0.40,0.20,0.26)*a,a);
}`;

// ---------- 빛 ----------
const LIGHT = (() => { const v = [-0.36, -0.5, 0.8], l = Math.hypot(...v); return v.map(a => a / l); })();
const gauss = (x, y, cx, cy, w, h) => Math.exp(-(((x - cx) / w) ** 2) - (((y - cy) / h) ** 2));
// 음영용 얼굴 굴곡: 코, 눈두덩, 광대, 입술 아래
function reliefZ(x, y) {
  return faceZ(x, y) + noseZ(x, y)
    - 26 * (gauss(x, y, 823, 925, 105, 60) + gauss(x, y, 1253, 925, 105, 60))
    + 22 * (gauss(x, y, 790, 1060, 95, 70) + gauss(x, y, 1286, 1060, 95, 70))
    + 14 * gauss(x, y, 1038, 1218, 80, 30) - 14 * gauss(x, y, 1038, 1275, 70, 26);
}
// 상체: 목 뒤 깃은 뒤쪽, 가슴은 앞쪽, 어깨 끝은 다시 뒤로
const bodyZ = (x, y) => (-150 + 400 * smooth(1280, 1880, y)) * Math.cos(clamp((x - HEAD.cx) / 1050, -1, 1) * Math.PI / 2) - 120 * smooth(350, 1050, Math.abs(x - HEAD.cx));
function normalOf(f, x, y) {
  const e = 6, nx = -(f(x + e, y) - f(x - e, y)) / (2 * e), ny = -(f(x, y + e) - f(x, y - e)) / (2 * e), l = Math.hypot(nx, ny, 1);
  return [nx / l, ny / l, 1 / l];
}

const FS3 = `precision mediump float; varying vec2 v; uniform sampler2D u_tex; uniform sampler2D u_b; uniform float u_a;
// 안쪽 색만 섞고 윤곽은 중간에 비치지 않게 바로 넘김
void main(){ vec4 a=texture2D(u_tex,v),b=texture2D(u_b,v),c=mix(a,b,smoothstep(0.25,0.75,u_a)); gl_FragColor=vec4(c.rgb/max(c.a,0.004),1.0)*mix(a.a,b.a,smoothstep(0.45,0.55,u_a)); }`;

const WHITE = [1, 1, 1];
// 몸이 움직이는 양은 골반에서 발로 갈수록 0
const footFade = y => 1 - smooth(3000, 8300, y);
// 대응점 지도(격자)에 따라 정점을 옮김. mir: 좌우를 뒤집어 읽음
function warpGrid(pos, n, M, k, S, mir) {
  if (!M || k < 0.002) return;
  const F = M.d, nx = M.nx, ny = M.ny, sg = mir ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const px = pos[i * 2], py = pos[i * 2 + 1], u = clamp(((mir ? 2 * HEAD.cx - px : px) - M.x) / M.step, 0, nx - 1.001), v = clamp((py - M.y) / M.step, 0, ny - 1.001);
    const a = Math.floor(u), b = Math.floor(v), fx = u - a, fy = v - b, q = (b * nx + a) * 2, r = q + nx * 2;
    const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
    pos[i * 2] = px + sg * k * (F[q] * w0 + F[q + 2] * w1 + F[r] * w2 + F[r + 2] * w3);
    pos[i * 2 + 1] = py + k * (F[q + 1] * w0 + F[q + 3] * w1 + F[r + 1] * w2 + F[r + 3] * w3);
  }
}
// 꼬리: 중심선을 따라 마디마다 조금씩 휘어 물결침
class Tail {
  constructor(rig, D, tex) {
    this.rig = rig; const P = D.path, pts = [], N = 32; this.part = { name: 'tail', kind: 'fbody', P: D.part, tex, mesh: rig._mesh(D.part, 22, 36) };
    const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let i = 0; i <= N; i++) { const f = i / N * (P.length - 1), j = Math.min(P.length - 2, Math.floor(f)), g = k => P[clamp(k, 0, P.length - 1)], t = f - j; pts.push([0, 1].map(c => cr(g(j - 1)[c], g(j)[c], g(j + 1)[c], g(j + 2)[c], t))); }
    this.N = N; this.seg = []; this.root = P[0];
    for (let i = 0; i < N; i++) { const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1]; this.seg.push({ a: Math.atan2(dy, dx), l: Math.hypot(dx, dy) }); }
    const m = this.part.mesh; this.bind = new Float32Array(m.n * 3);
    for (let i = 0; i < m.n; i++) { // 가장 가까운 마디에 묶음
      const x = m.base[i * 2], y = m.base[i * 2 + 1]; let best = 1e18;
      for (let j = 0; j < N; j++) {
        const q = this.seg[j], c = Math.cos(q.a), w = Math.sin(q.a), ox = x - pts[j][0], oy = y - pts[j][1], al = ox * c + oy * w, t = clamp(al / q.l, j ? 0 : -9, j < N - 1 ? 1 : 9), ex = ox - c * t * q.l, ey = oy - w * t * q.l, d = ex * ex + ey * ey;
        if (d < best) { best = d; this.bind[i * 3] = j + clamp(t, 0, 0.9999); this.bind[i * 3 + 1] = ex * c + ey * w + (t < 0 || t > 1 ? t * q.l - clamp(t, 0, 1) * q.l : 0); this.bind[i * 3 + 2] = -ex * w + ey * c; }
      }
    }
    this.v = 0; this.b = 0; this.last = null; this.flick = 9; this.next = 4;
  }
  step(S, dt) {
    const x = S.bx + S.roll * 260; if (this.last === null) this.last = x;
    const vel = dt > 0 ? clamp((x - this.last) / dt, -900, 900) : 0; this.last = x;
    for (let left = Math.min(dt, 0.1); left > 1e-6;) { const h = Math.min(left, 1 / 120); left -= h; this.v += (-22 * this.b - 3.2 * this.v + vel * 0.012) * h; this.b += this.v * h; }
    this.next -= dt; if (this.next <= 0) { this.next = 5 + Math.random() * 7; this.flick = 0; } this.flick += dt;
  }
  draw(rx, ry, sx) {
    const R = this.rig, gl = R.gl, N = this.N, t = R.t, m = this.part.mesh, o = m.pos, X = [], Y = [], A = [], g = Math.min(1.5, 0.25 + R.sway * 0.75);
    const fl = this.flick < 1.4 ? Math.sin(this.flick * 9) * Math.exp(-this.flick * 2.2) * 0.5 : 0;
    let x = 0, y = 0;
    for (let i = 0; i < N; i++) {
      const u = i / N, w = Math.pow(u, 1.25);
      const a = this.seg[i].a + g * ((Math.sin(t * 1.35 - u * 2.6) * 0.2 + Math.sin(t * 0.53 + 1 - u * 1.4) * 0.13) * w + this.b * w + fl * u * u * u);
      X.push(x); Y.push(y); A.push(a); x += Math.cos(a) * this.seg[i].l; y += Math.sin(a) * this.seg[i].l;
    }
    for (let i = 0; i < m.n; i++) {
      const s = this.bind[i * 3], j = Math.floor(s), f = s - j, e = this.bind[i * 3 + 1], d = this.bind[i * 3 + 2], a0 = A[j];
      // 방향은 이웃 마디와 섞어 매끈하게
      const k = f < 0.5 ? Math.max(0, j - 1) : Math.min(N - 1, j + 1), a = a0 + (A[k] - a0) * Math.abs(f - 0.5) * 0.999 - (this.seg[k].a - this.seg[j].a) * Math.abs(f - 0.5) * 0.999;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c = Math.cos(a), w = Math.sin(a), l = this.seg[j].l * f;
      o[i * 2] = rx + sx * (X[j] + c0 * l + c * e - w * d); o[i * 2 + 1] = ry + Y[j] + s0 * l + w * e + c * d;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, m.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, o); R._draw(this.part, 0);
  }
}

// ---------- 완전한 옆모습 (그림 좌표에서 움직인 뒤 화면 좌표로 옮김) ----------
class Profile {
  constructor(rig, data, texs) {
    this.rig = rig; this.d = data; this.mix = 0; this.g = 0; this.on = false; this.sign = -1;
    this.a = { p: 0, v: 0, q: 0, w: 0, last: null }; this.tw = 1; this.next = 3;
    const grid = { baseL: [60, 110], baseR: [60, 110], bangsL: [26, 18], bangsR: [26, 18], white: [18, 12], iris: [18, 12], lidU: [26, 8], lidL: [22, 8], mouth: [16, 10], cross: [4, 8], Slow: [18, 50], Stop: [28, 50], Sskin: [8, 8] };
    this.p = {};
    for (const n of Object.keys(data.parts)) { const P = data.parts[n]; this.p[n] = { name: n, kind: 'side', P, tex: texs[P.file], mesh: rig._mesh(P, grid[n][0], grid[n][1]) }; }
    this.p.iris.maskTex = this.p.white.tex;
    // 뒷모습
    const F = rig.full; this.h = 0; this.bk = 0; this.mixB = 0; this.goBack = false;
    if (F) this.b = Object.keys(F.back).map(n => { const P = F.back[n]; return { name: n, kind: 'side', P, tex: texs[P.file], mesh: rig._mesh(P, n === 'Btop' ? 46 : 26, n === 'Btop' ? 70 : 42) }; });
    this.bs = { p: 0, v: 0, q: 0, w: 0, tw: 1, next: 2 };
  }
  // 뒤돌기: 먼저 옆모습까지 돌고(bk), 이어서 뒷모습으로(h)
  turnYaw(yaw, dt) {
    if (!this.b) return yaw;
    if (this.bk === 0) this.bsign = this.g > 0.01 ? this.sign : yaw > 0 ? 1 : -1;
    this.bk = clamp(this.bk + (this.goBack ? dt : this.h < 0.02 ? -dt : 0) / 0.4, 0, 1);
    this.h = clamp(this.h + (this.goBack ? (this.g > 0.96 ? dt : 0) : -dt) / 0.42, 0, 1);
    this.mixB = clamp(this.mixB + (this.h > 0.5 ? dt : -dt) / 0.06, 0, 1);
    return yaw + (this.bsign - yaw) * smooth(0, 1, this.bk);
  }
  drawBack(S, dt) {
    const R = this.rig, gl = R.gl, t = R.t, a = this.bs, sw = R.sway, p = R.p, hs = smooth(0, 1, this.h);
    const roll = S.roll0 + Math.sin(t * 0.8) * 0.008, aim = roll * 300 + S.yaw0 * 60 + p.posX * 40, cr = Math.cos(roll), sr = Math.sin(roll);
    for (let left = Math.min(dt, 0.1); left > 1e-6;) { const h = Math.min(left, 1 / 120); left -= h; a.v += (100 * (aim - a.p) - 5 * a.v) * h; a.p += a.v * h; a.w += (70 * (a.p - a.q) - 5 * a.w) * h; a.q += a.w * h; }
    const l1 = clamp(a.p - aim, -45, 45) * sw, l2 = clamp(a.q - a.p, -40, 40) * sw;
    a.next -= dt; if (a.next <= 0) { a.next = 2.5 + Math.random() * 5; a.tw = 0; } a.tw = Math.min(1, a.tw + dt / 0.42);
    const fl = Math.sin(a.tw * Math.PI * 4) * (1 - a.tw) * 26 * Math.min(1.4, sw + 0.3), out = [0, 0];
    for (const part of this.b) {
      const m = part.mesh, b = m.base, o = m.pos;
      for (let i = 0; i < m.n; i++) {
        let x = b[i * 2], y = b[i * 2 + 1]; const dx = x - HEAD.cx, w = 1 - smooth(1330, 1500, y);
        R._bodyAt(S, x, y, out, 0);
        // 팔
        const arm = smooth(560, 800, Math.abs(dx)) * smooth(2200, 3300, y) * (1 - smooth(5150, 5300, y)); out[0] += Math.sign(dx) * arm * (8 + 10 * Math.sin(t * 1.5)) + arm * l1 * 0.3;
        if (w > 0) {
          const tip = smooth(900, 1330, y) * (1 - smooth(1345, 1400, y)), fly = smooth(470, 640, Math.abs(dx)) * smooth(250, 600, y);
          const ear = smooth(300, 420, Math.abs(dx)) * (1 - smooth(60, 330, y)), wind = (Math.sin(t * 1.5 - x * 0.005) * 9 + Math.sin(t * 2.7 + x * 0.011) * 4) * sw;
          x += Math.sign(dx) * fl * ear + (l1 + l2 * 0.8 + wind) * Math.max(tip, fly); y += Math.abs(fl) * 0.3 * ear;
          x += S.yaw0 * 34 * Math.cos(clamp(dx / 640, -1, 1) * 1.57); y = 1430 + (y - 1430) * (1 - 0.02 * Math.abs(S.pitch0)) - S.pitch0 * 14 * Math.cos(clamp(dx / 640, -1, 1) * 1.57);
          const ox = x - HEAD.cx, oy = y - 1430, hx = HEAD.cx + ox * cr - oy * sr + S.tx, hy = 1430 + ox * sr + oy * cr + S.by;
          out[0] += (hx - out[0]) * w; out[1] += (hy - out[1]) * w;
        }
        o[i * 2] = out[0]; o[i * 2 + 1] = out[1];
      }
      warpGrid(m.pos, m.n, R.full.morph.G, 1 - hs, S, this.sign > 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.pos); R._draw(part, 0);
    }
    const T = R.tailB, r = R.tailRoot(S, 1, hs); T.step(S, dt); T.draw(r[0], r[1], r[2]);
  }
  // g: 3/4(0) → 옆모습(1) 로 얼굴이 돌아간 정도. mix: 가운데 지점에서 그림을 바꾸는 정도 (그때 두 그림의 모양은 같음)
  update(yaw, dt) {
    const a = Math.abs(yaw), sg = yaw > 0 ? 1 : -1;
    if (this.g < 0.002) this.sign = sg;
    const to = sg === this.sign ? smooth(0.62, 0.96, a) : 0, v = 7 * dt;
    this.g += clamp(to - this.g, -v, v);
    const was = this.on; this.on = this.g > (this.on ? 0.3 : 0.4);
    if (this.on && !was) this.a.v += 200; // 돌아선 반동으로 머리카락이 출렁
    this.mix = clamp(this.mix + (this.on ? dt : -dt) / 0.06, 0, 1);
  }
  // 정점을 대응점 지도에 따라 옮김. which: 3/4 그림의 'A' 머리, 'C' 목·몸 / 'B' 옆모습 그림
  warp(pos, n, which, S) {
    const fm = this.rig.full && this.rig.full.morph, sd = this.sign > 0 ? 'R' : 'L';
    if (fm && (which === 'C' || which === 'D')) return warpGrid(pos, n, fm[sd + which], which === 'D' ? 1 - this.g : this.g, S);
    const M = this.d.morph, k = which === 'B' ? 1 - this.g : this.g; if (!M || k < 0.002) return;
    const F = M[(this.sign > 0 ? 'R' : 'L') + which], N = M.n;
    for (let i = 0; i < n; i++) {
      const u = clamp((pos[i * 2] - S.tx - M.x) / M.step, 0, N - 1.001), v = clamp((pos[i * 2 + 1] - S.ty * 0.5 - M.y) / M.step, 0, N - 1.001);
      const a = Math.floor(u), b = Math.floor(v), fx = u - a, fy = v - b, q = (b * N + a) * 2, r = q + N * 2;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      pos[i * 2] += k * (F[q] * w0 + F[q + 2] * w1 + F[r] * w2 + F[r + 2] * w3);
      pos[i * 2 + 1] += k * (F[q + 1] * w0 + F[q + 3] * w1 + F[r + 1] * w2 + F[r + 3] * w3);
    }
  }
  lid(x) {
    const e = this.d.eye, f = clamp((x - e.x0) / e.step, 0, e.D.length - 1.001), i = Math.floor(f);
    return [e.T[i] + (e.T[i + 1] - e.T[i]) * (f - i), e.D[i] + (e.D[i + 1] - e.D[i]) * (f - i)];
  }
  draw(S, dt) {
    const R = this.rig, p = R.p, t = R.t, a = this.a, sw = R.sway, dir = this.sign > 0 ? -1 : 1, gl = R.gl;
    const nod = S.pitch * 0.62 + S.roll * 0.5 * dir + Math.sin(t * 0.9) * 0.006;
    // 머리카락 스프링
    const aim = nod * 420 + p.posX * 40 * dir; if (a.last === null) { a.p = a.q = aim; a.last = 1; }
    for (let left = Math.min(dt, 0.1); left > 1e-6;) { const h = Math.min(left, 1 / 120); left -= h; a.v += (110 * (aim - a.p) - 5.5 * a.v) * h; a.p += a.v * h; a.w += (70 * (a.p - a.q) - 5 * a.w) * h; a.q += a.w * h; }
    const l1 = clamp((a.p - aim) * 0.7, -34, 34) * sw, l2 = clamp((a.q - a.p) * 0.8, -30, 30) * sw;
    this.next -= dt; if (this.next <= 0) { this.next = 2.5 + Math.random() * 5; this.tw = 0; } this.tw = Math.min(1, this.tw + dt / 0.42);
    const ear = (Math.sin(this.tw * Math.PI * 4) * (1 - this.tw) * 16 - l1 * 0.25 + 14 * (1 - (dir > 0 ? p.eyeR : p.eyeL)) + 8 * Math.max(0, p.mouthSmile)) * Math.min(1.4, sw + 0.3);
    const wind = (x, y) => (Math.sin(t * 1.5 - x * 0.005 - y * 0.003) * 6 + Math.sin(t * 2.6 + y * 0.011) * 2.6) * sw;
    const mo = clamp(p.mouthOpen, 0, 1), blink = 1 - clamp(dir > 0 ? p.eyeR : p.eyeL, 0, 1);
    const cn = Math.cos(nod), sn = Math.sin(nod), cl = Math.cos(S.lean * dir), sl = Math.sin(S.lean * dir), [k, kx, ky] = this.d.k;
    const gap = x => 50 * Math.sqrt(clamp((x - 276) / 11, 0, 1)) * Math.pow(clamp((380 - x) / 98, 0, 1), 0.75);
    const full = R.full, hb = smooth(0, 1, this.h);
    const move = (part, fn, body) => {
      const m = part.mesh, b = m.base, o = m.pos, q = [0, 0];
      for (let i = 0; i < m.n; i++) {
        let x = b[i * 2], y = b[i * 2 + 1];
        const L = x < 470 ? 1190 : x < 700 ? 1190 - (x - 470) * 0.3 : 1121, w = body ? 0 : 1 - smooth(0, 170, y - L - Math.max(0, x - 860) * 0.2), ff = body ? footFade(k * y + ky) : 1;
        q[0] = x; q[1] = y; fn(q, x, y); x = q[0]; y = q[1];
        if (w > 0) { const dx = x - 690, dy = y - 1150; x += (690 + dx * cn - dy * sn - x) * w; y += (1150 + dx * sn + dy * cn - y) * w; }
        if (!full && y > 2380) y = 2380 + (y - 2380) * 8;
        if (y < 2400) y = 2400 - (2400 - y) * S.bs;
        const ox = x - 690, oy = Math.min(y, 2000) - 2000, lx = ox * cl - oy * sl - ox, ly = ox * sl + oy * cl - oy; x += lx * ff; y += ly * ff;
        let X = k * x + kx, Y = k * y + ky; if (dir < 0) X = 2 * HEAD.cx - X;
        o[i * 2] = X + S.bx * ff + (S.tx - S.bx) * w; o[i * 2 + 1] = Y + S.by * ff + (S.ty - S.by) * w * 0.5;
      }
      this.warp(m.pos, m.n, body ? 'D' : 'B', S);
      if (hb > 0) warpGrid(m.pos, m.n, full.morph.E, hb, S, this.sign > 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.pos);
    };
    // 바깥 머리카락·귀·더듬이: 본체와 앞머리가 함께 쓰는 움직임
    const outer = (q, x, y) => {
      const back = smooth(820, 1120, x) * smooth(230, 620, y) * (1 - smooth(1130, 1190, y)), nape = smooth(760, 860, x) * smooth(840, 1130, y) * (1 - smooth(1135, 1180, y));
      const front = (1 - smooth(50, 230, x)) * (1 - smooth(900, 960, y)), w = Math.max(back, nape * 0.9, front);
      if (w > 0) { q[0] += (l1 * 0.8 + l2 + wind(x, y)) * w; q[1] += Math.abs(l1) * 0.12 * w; }
      const e1 = smooth(520, 580, x) * (1 - smooth(780, 860, x)) * (1 - smooth(40, 330, y)), e2 = (1 - smooth(380, 470, x)) * smooth(190, 260, x) * (1 - smooth(80, 250, y));
      q[0] += ear * e1 + ear * 0.7 * e2; q[1] += Math.abs(ear) * 0.25 * (e1 + e2);
      const ah = (1 - smooth(470, 560, x)) * smooth(370, 400, x) * (1 - smooth(85, 185, y)); q[1] += (l2 * 0.4 + wind(x, y) * 0.5) * ah;
    };
    const s = dir > 0 ? 'L' : 'R', P = this.p;
    if (full) {
      const r = R.tailRoot(S, this.g, hb); R.tail.step(S, dt); R.tail.draw(r[0], r[1], r[2]);
      // 앞뒤로 살짝 흔들리는 팔, 후드 끈
      const arm = Math.sin(t * 1.15) * 7 + l1 * 0.35;
      for (const n of ['Sskin', 'Slow', 'Stop']) {
        move(P[n], (q, x, y) => {
          const a1 = smooth(640, 760, x) * (1 - smooth(1000, 1120, x)) * smooth(1900, 3300, y) * (1 - smooth(4030, 4120, y)), st = smooth(1750, 2250, y) * (1 - smooth(2330, 2420, y)) * (1 - smooth(560, 640, x));
          q[0] += arm * a1 + (l1 * 0.4 + Math.sin(t * 1.7) * 2) * st; q[0] -= (S.bs - 1) * 900 * smooth(1500, 2100, y) * (1 - smooth(2600, 3600, y)) * (1 - smooth(500, 760, x));
        }, true); R._draw(P[n], 0);
      }
    }
    move(P['base' + s], (q, x, y) => {
      outer(q, x, y);
      if (mo > 0 && y > 1010 && y < 1330) {
        const jaw = (1 - smooth(470, 660, x)) * (1 - smooth(1180, 1320, y)) * 24, lip = x > 262 && x < 384 ? gap(Math.max(287, x)) : x <= 262 ? 50 : 0;
        const near = 1 - smooth(1040, 1150, y); q[1] += mo * smooth(1020, 1046, y) * (jaw + (Math.max(lip * 0.92, jaw) - jaw) * near); q[0] += mo * 7 * smooth(1030, 1120, y) * (1 - smooth(470, 620, x)) * (1 - smooth(1180, 1320, y));
      }
      const br = Math.exp(-(((x - 410) / 110) ** 2) - (((y - 690) / 32) ** 2)); q[1] -= p.brow * 9 * br;
    });
    const C = x => { const [T, D] = this.lid(x); return T + D * 0.9; };
    move(P.white, (q, x, y) => { const c = C(x); q[1] = c + (y - c) * (1 - blink); });
    P.iris.mesh.pos.set(P.white.mesh.pos); gl.bindBuffer(gl.ARRAY_BUFFER, P.iris.mesh.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, P.iris.mesh.pos);
    move(P.lidL, (q, x) => { q[1] -= blink * 0.1 * this.lid(x)[1]; });
    move(P.lidU, (q, x, y) => { q[1] += blink * 0.9 * this.lid(x)[1]; });
    move(P.mouth, (q, x, y) => { q[1] = 1026 + (y - 1026) * mo * gap(Math.max(287, x)) / 50 * 1.0; if (gap(Math.max(287, x)) < 1) q[1] = 1026; });
    move(P['bangs' + s], (q, x, y) => {
      outer(q, x, y);
      const e = smooth(640, 900, y); q[0] += (l1 * 0.75 + l2 * 0.8 + wind(x, y) * 1.1) * e; q[1] -= Math.abs(l1) * 0.08 * e;
    });
    const ca = clamp(-nod * 0.9 + (a.q - aim) * 0.006 + Math.sin(t * 2.2) * 0.035 * sw, -0.6, 0.6), cc = Math.cos(ca), cs = Math.sin(ca);
    move(P.cross, (q, x, y) => { const dx = x - 683, dy = y - 932; q[0] = 683 + dx * cc - dy * cs; q[1] = 932 + dx * cs + dy * cc; });
    R._draw(P['base' + s], 0); R._draw(P.white, 0);
    const gx = p.gazeX; p.gazeX = gx * dir * 0.34; R._draw(P.iris, 1); p.gazeX = gx;
    R._draw(P.lidL, 0); R._draw(P.lidU, 0); if (mo > 0.03) R._draw(P.mouth, 0);
    R._draw(P.cross, 0); R._draw(P['bangs' + s], 0);
  }
}

export class Rig {
  constructor(canvas, base = 'assets/') {
    this.canvas = canvas;
    this.base = base;
    const opts = { alpha: true, premultipliedAlpha: true, antialias: true, stencil: true, preserveDrawingBuffer: false };
    let gl = canvas.getContext('webgl2', opts);
    this.gl2 = !!gl;
    if (!gl) gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) throw new Error('이 브라우저는 WebGL을 지원하지 않아요');
    this.gl = gl;
    this.p = defaultParams();
    this.view = { zoom: 1, offY: 0, offX: 0 };
    this.bg = [0, 1, 0, 1];
    this.t = 0;
    this.lowRes = false;
    this.depth = 1; // 입체 음영 세기
    this.sway = 1; // 머리카락 흔들림 세기
  }

  async load() {
    const gl = this.gl;
    this.rig = await (await fetch(this.base + 'rig.json')).json();
    this._prog();
    setContour(this.rig.contour); TURN = this.rig.turn;
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const parts = this.rig.parts;
    const pf = this.rig.profile, fu = this.full = this.rig.full || null, files = [...new Set([...this.rig.order.map(n => parts[n].file), ...(pf ? Object.values(pf.parts).map(q => q.file) : []), ...(fu ? [fu.tail.part.file, fu.tailB.part.file, ...Object.values(fu.back).map(q => q.file)] : [])])];
    const texs = {};
    await Promise.all(files.map(async f => { texs[f] = this._texture(await loadImage(this.base + f), maxTex); }));
    this.parts = [];
    const byName = {};
    this.rig.order.forEach((name, i) => {
      const P = parts[name];
      const tex = texs[P.file];
      const kind = name.replace(/[LR]$/, '');
      const side = /[LR]$/.test(name) && name !== 'lidLL' && name !== 'lidLR' ? name.slice(-1) : (name === 'lidLL' ? 'L' : name === 'lidLR' ? 'R' : null);
      let k = kind;
      if (name.startsWith('lidL') && name.length === 5) k = 'lidL';
      if (name.startsWith('lidU')) k = 'lidU';
      if (/^(neck|choker|hoodie|hoodback)$/.test(name)) k = 'body';
      if (/^(hoodin|Flow|Ftop)$/.test(name)) k = 'fbody';
      const dens = { Flow: 28, Ftop: 44, hoodin: 6, turnHeadLeft: 56, turnHeadRight: 56, turnBurnLeft: 8, turnBurnRight: 8, turnEarLeft: 10, turnEarRight: 10, turnNeckLeft: 16, turnNeckRight: 16, neck: 34, choker: 20, hoodie: 110, hoodback: 6, body: 40, head: 56, hair: 36, hairback: 36, hairfill: 36, facebase: 12, nosefront: 10, diagFaceRight: 44, diagFaceLeft: 44, diagNoseRight: 10, diagNoseLeft: 10, browL: 14, browR: 14, mouth: 24, mouthin: 24 }[name];
      let cols, rows;
      if (P.strand) { k = 'strand'; cols = Math.max(4, Math.min(12, Math.round(P.w / 28))); rows = Math.max(6, Math.min(22, Math.round(P.h / 28))); }
      else if (k === 'white' || k === 'iris') { cols = 40; rows = 12; }
      else if (k === 'lidU' || k === 'lidL') { cols = 44; rows = 8; }
      else if (name === 'mouth' || name === 'mouthin') { cols = 28; rows = 10; }
      else { cols = dens || 16; rows = Math.max(4, Math.round(cols * P.h / P.w)); }
      const mesh = this._mesh(P, cols, rows);
      // 정면 법선 (고개를 돌리면 이 법선을 돌려 밝기를 다시 계산)
      const zf = k === 'body' ? bodyZ : /^(hair|hairback|strand)$/.test(k) ? (a, c) => hairZ(a, c, P.strand ? P.strand.back : k !== 'hair') : k === 'hairfill' || k === 'cuff' || (P.strand && P.strand.ear) ? null : k === 'ear' ? earZ : /^(diag|turn|hoodin|Flow|Ftop)/.test(name) ? null : reliefZ;
      if (zf) { mesh.nr = new Float32Array(mesh.n * 3); for (let q = 0; q < mesh.n; q++) mesh.nr.set(normalOf(zf, mesh.base[q * 2], mesh.base[q * 2 + 1]), q * 3); }
      if (name.startsWith('turn')) k = name.replace(/Left|Right/, '');
      if (name.startsWith('diagFace')) k = 'diagFace';
      if (name.startsWith('diagNose')) k = 'diagNose';
      const part = { name, kind: k, side, P, tex, mesh };
      if (P.strand) part.sim = this._strand(P.strand);
      byName[name] = part;
      this.parts.push(part);
    });
    for (const s of ['L', 'R']) byName['iris' + s].maskTex = byName['white' + s].tex;
    this.byName = byName;
    if (fu) { this.tail = new Tail(this, fu.tail, texs[fu.tail.part.file]); this.tailB = new Tail(this, fu.tailB, texs[fu.tailB.part.file]); }
    this.profile = pf ? new Profile(this, pf, texs) : null;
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
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p2 = gl.createProgram();
    gl.attachShader(p2, sh(gl.VERTEX_SHADER, VS2)); gl.attachShader(p2, sh(gl.FRAGMENT_SHADER, FS2)); gl.linkProgram(p2);
    this.prog2 = p2;
    const p3 = gl.createProgram();
    gl.attachShader(p3, sh(gl.VERTEX_SHADER, VS2)); gl.attachShader(p3, sh(gl.FRAGMENT_SHADER, FS3)); gl.linkProgram(p3);
    this.prog3 = p3; this.loc3 = { pos: gl.getAttribLocation(p3, 'a_pos'), tex: gl.getUniformLocation(p3, 'u_tex'), a: gl.getUniformLocation(p3, 'u_a'), b: gl.getUniformLocation(p3, 'u_b') };
    this.loc2 = { pos: gl.getAttribLocation(p2, 'a_pos'), tex: gl.getUniformLocation(p2, 'u_tex'), px: gl.getUniformLocation(p2, 'u_px'), a: gl.getUniformLocation(p2, 'u_a') };
    this.loc = {
      sh: gl.getAttribLocation(pr, 'a_sh'),
      pos: gl.getAttribLocation(pr, 'a_pos'), uv: gl.getAttribLocation(pr, 'a_uv'),
      view: gl.getUniformLocation(pr, 'u_view'), tex: gl.getUniformLocation(pr, 'u_tex'),
      mask: gl.getUniformLocation(pr, 'u_mask'), shift: gl.getUniformLocation(pr, 'u_shift'),
      mode: gl.getUniformLocation(pr, 'u_mode'), a: gl.getUniformLocation(pr, 'u_a'), hair: gl.getUniformLocation(pr, 'u_hair'), tone: gl.getUniformLocation(pr, 'u_tone'),
    };
  }

  _texture(img, maxTex) {
    const gl = this.gl;
    let src = img;
    const limit = Math.min(maxTex, this.lowRes ? 2048 : 4096);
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
      const q = P.uv; uv[i * 2] = q ? q[0] + u * (q[2] - q[0]) : u; uv[i * 2 + 1] = q ? q[1] + v * (q[3] - q[1]) : v; i++;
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
    const sh = new Float32Array(n).fill(1), sb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sb);
    gl.bufferData(gl.ARRAY_BUFFER, sh, gl.DYNAMIC_DRAW);
    return { n, base, pos, sh, sb, ib, ub, pb, count: idx.length };
  }

  // ---------- 변형 ----------
  _state(dt) {
    const p = this.p;
    // 옆모습 그림이 있으면 72%까지가 3/4, 그 이상은 완전한 옆모습
    const turn = clamp(p.yaw / (this.profile ? 0.72 : 1), -1, 1), yaw = turn * LIMIT.yaw;
    const pitch = clamp(p.pitch, -1, 1) * LIMIT.pitch;
    const roll = clamp(p.roll, -1, 1) * LIMIT.roll + turn * 0.022; // 돌릴 때 고개가 살짝 같이 기욺
    const breath = Math.sin(this.t * Math.PI * 2 / 4.2);
    const bs = 1 + 0.006 * breath;
    const S = {
      yaw, pitch, turn, diag: smooth(0.12, 0.85, Math.abs(turn)), nose: smooth(0.2, 0.34, Math.abs(turn)),
      cy: Math.cos(yaw), sy: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch), roll,
      tx: p.posX * 46 + yaw * 8, ty: p.posY * 26 - (2000 - PIVOT.y) * (bs - 1) + Math.abs(yaw) * 14,
      bx: p.posX * 16 + yaw * 14, by: p.posY * 8, bs, lean: roll * 0.12,
    };
    S.yaw0 = this.yaw0 === undefined ? p.yaw : this.yaw0; S.pitch0 = clamp(p.pitch, -1, 1); S.roll0 = clamp(p.roll, -1, 1) * LIMIT.roll * 0.7;
    if (this.full) { // 체중을 좌우로 옮기며 서 있음
      const k = Math.min(1, this.sway + 0.2), h = (Math.sin(this.t * 0.62) * 15 + Math.sin(this.t * 0.27 + 2) * 9) * k + p.posX * 30;
      S.bx += h; S.tx += h; S.lean += -h * 0.00022; S.hip = h;
    }
    return S;
  }

  // 몸 그림 한 점의 위치 (정면·뒷모습 공용). turn: 몸통이 돌아간 각
  _bodyAt(S, x, y, out, turn) {
    const ff = footFade(y), by = turn * (0.35 + 0.65 * ff), z = bodyZ(x, Math.min(y, 1900)), dx = x - HEAD.cx, zr = -dx * Math.sin(by) + z * Math.cos(by), bf = (FOCAL - z) / (FOCAL - zr);
    const cr = Math.cos(S.lean), sr = Math.sin(S.lean);
    let X = (dx * Math.cos(by) + (z - 60) * ff * Math.sin(by)) * bf, Y = y < 2000 ? 2000 - (2000 - y) * S.bs : y;
    Y += (Math.min(Y, 2300) - 1500) * (bf - 1) * ff;
    // 숨쉬면 가슴이 조금 넓어짐
    X *= 1 + (S.bs - 1) * 0.9 * smooth(1700, 2300, y) * (1 - smooth(3000, 4300, y));
    const oy = Math.min(Y, 2150) - 2150, lx = X * cr - oy * sr - X, ly = X * sr + oy * cr - oy;
    out[0] = HEAD.cx + X + (lx + S.bx) * ff; out[1] = Y + (ly + S.by) * ff;
  }
  // 꼬리 뿌리 위치와 좌우 방향: 정면 → 옆모습(g) → 뒷모습(h)
  tailRoot(S, g, h) {
    const F = this.full, sg = this.profile.sign, f = F.tail.front, s = F.tail.path[0], b = F.tailB.path[0], ff = footFade(4700), sx = sg > 0 ? 2 * HEAD.cx - s[0] : s[0];
    const L = (a, c, e) => (a + (c - a) * g) + (e - (a + (c - a) * g)) * h, dir = sg > 0 ? 1 - 2 * g : 1;
    return [L(f[0], sx, b[0]) + S.bx * ff, L(f[1], s[1], b[1]) + S.by * ff, dir + (1 - dir) * h];
  }

  // ---------- 머리카락 가닥 물리 ----------
  _strand(q) {
    const dx = q.p1[0] - q.p0[0], dy = q.p1[1] - q.p0[1], len = Math.hypot(dx, dy);
    const rnd = k => { const v = Math.sin((q.p0[0] + q.p1[1] * 0.37) * k) * 43758.5; return v - Math.floor(v); };
    return {
      ...q, dx, dy, len, L2: len * len,
      w: 2 * Math.PI * clamp(1.75 * Math.sqrt(300 / len), 1.2, 2.6) * (0.9 + 0.2 * rnd(12.9)), // 짧을수록 빠르게
      ph: rnd(78.2) * 6.28, soft: clamp(len / 330, 0.35, 1.5),
      lift: q.back || q.ear || q.cat ? 0 : 12, ux: dx / len, uy: dy / len,
      ax: null, ay: 0, avx: 0, avy: 0, bx: 0, by: 0, bvx: 0, bvy: 0, d: [0, 0, 0, 0],
    };
  }

  _simStrand(m, S, dt) {
    const r = [0, 0], zf = m.ear ? earZ : hairZ;
    // 가닥 중간쯤이 가려는 위치를 용수철이 뒤따라감 (뿌리 쪽→끝 쪽 2단)
    const x = m.p0[0] + m.dx * 0.5, y = m.p0[1] + m.dy * 0.5;
    this._hp(S, x, y, zf(x, y, m.back), 1, r, m.ear ? 'near' : m.back ? 'low' : 'hair');
    if (m.ax === null) { m.ax = m.bx = r[0]; m.ay = m.by = r[1]; }
    let left = Math.min(dt, 0.1);
    const w1 = m.w, w2 = m.w * 1.25;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120); left -= h;
      m.avx += (w1 * w1 * (r[0] - m.ax) - 0.5 * w1 * m.avx) * h; m.ax += m.avx * h;
      m.avy += (w1 * w1 * (r[1] - m.ay) - 0.8 * w1 * m.avy) * h; m.ay += m.avy * h;
      m.bvx += (w2 * w2 * (m.ax - m.bx) - 0.55 * w2 * m.bvx) * h; m.bx += m.bvx * h;
      m.bvy += (w2 * w2 * (m.ay - m.by) - 0.9 * w2 * m.bvy) * h; m.by += m.bvy * h;
    }
    const lim = v => { const M = 0.22 * m.len; return M * Math.tanh(v / M); };
    const t = this.t, g = this.sway;
    // 바람: 왼쪽에서 오른쪽으로 물결처럼 지나감
    const p = t * 1.5 - m.p0[0] * 0.004;
    const gust = 0.6 + 0.4 * Math.sin(t * 0.43);
    const wind = (Math.sin(p) * 7 + Math.sin(t * 2.7 + m.ph) * 3.5) * m.soft * gust;
    if (m.cat) this._simCat(m, dt);
    const hang = -Math.sin(S.roll) * m.len * 0.3; // 기울이면 아래로 늘어짐
    m.d[0] = lim((m.ax - r[0]) * 0.6 * g); m.d[1] = lim((m.ay - r[1]) * 0.45 * g);
    m.d[2] = lim((m.bx - m.ax) * 0.8 * g + wind * g + hang); m.d[3] = lim((m.by - m.ay) * 0.5 * g + Math.sin(t * 1.9 + m.ph) * 1.5 * m.soft * g);
  }

  // 고양이 귀: 뿌리를 축으로 기울고, 가끔 쫑긋거림
  _simCat(m, dt) {
    if (m.next === undefined) { m.next = 2 + Math.random() * 3; m.tw = 1; m.ang = 0; }
    m.next -= dt; if (m.next <= 0) { m.next = 2.5 + Math.random() * 5; m.tw = 0; }
    m.tw = Math.min(1, m.tw + dt / 0.42);
    const side = m.dx < 0 ? -1 : 1, p = this.p;
    const flick = Math.sin(m.tw * Math.PI * 4) * (1 - m.tw) * 0.16;
    // 놀라면(눈썹 올림·입 벌림) 서고, 웃거나 눈 감으면 옆으로 눕음
    const mood = -0.05 * p.brow - 0.04 * p.mouthOpen + 0.05 * Math.max(0, p.mouthSmile) + 0.07 * (1 - (p.eyeL + p.eyeR) / 2);
    const idle = Math.sin(this.t * 1.1 + side) * 0.012;
    m.ang = (side * (flick + mood) + idle) * Math.min(1.5, this.sway + 0.2);
  }

  // 머리 회전(3D 근사) + 기울기 + 이동
  // kind: 'face' 이목구비, 'head' 머리 윤곽, 'hair'/'low' 머리카락, 'near' 귀, 'neck' 고정
  _hp(S, x, y, z, rollK, out, kind = 'face', bump = 0) {
    const dx = x - HEAD.cx;
    const xr = turnX(kind, dx, y, S, bump);
    // 원근: 먼 쪽 이목구비는 눈높이를 향해 조금 모임
    if (kind === 'face') { const q = clamp(dx * Math.sign(S.turn) / 400, -1, 1); y = AXIS_Y + (y - AXIS_Y) * (1 - Math.abs(S.turn) * (q > 0 ? 0.075 : 0.02) * q); }
    const dy = y - AXIS_Y, zr = z - 0.35 * dx * S.sy;
    const yr = dy * S.cp - zr * S.sp;
    const x1 = HEAD.cx + xr, y1 = AXIS_Y + yr;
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

  // 2번(옆면) 그림 레이어: 완전히 돌리면 그림 그대로, 중간에서는 정면 윤곽 쪽으로 되돌려 겹침
  _deformTurn(part, S) {
    const m = part.mesh, b = m.base, o = m.pos, n = m.n, t = Math.abs(S.turn), mm = part.name.endsWith('Right') ? -1 : 1, tmp = [0, 0];
    const neck = part.kind === 'turnNeck', ear = part.kind === 'turnEar' || part.kind === 'turnBurn';
    if (!m.src) { m.src = new Float32Array(n); for (let i = 0; i < n; i++) { const X = (b[i * 2] - HEAD.cx) * mm; m.src[i] = neck ? X : ear ? 340 + (X - 253) / 1.176 : invHead(X, b[i * 2 + 1]); } }
    const mo = clamp(this.p.mouthOpen, 0, 1), M = this.mouth;
    for (let i = 0; i < n; i++) {
      const X = (b[i * 2] - HEAD.cx) * mm; let y = b[i * 2 + 1];
      const d = m.src[i] + (X - m.src[i]) * t;
      if (part.kind === 'turnHead') { const u = m.src[i] / 300; y += mo * 16 * smooth(M.y + 40, M.y + 130, y) * Math.max(0, 1 - u * u); }
      const w = neck ? 1 - smooth(1150, 1470, y) : 1;
      this._hp(S, HEAD.cx + d * mm, y, neck ? 20 : ear ? 0 : faceZ(HEAD.cx + m.src[i], y), 1, tmp, 'neck');
      if (w < 1) { const ox = d * mm, oy = y - 2150, c = Math.cos(S.lean), q = Math.sin(S.lean); tmp[0] = tmp[0] * w + (HEAD.cx + ox * c - oy * q + S.bx) * (1 - w); tmp[1] = tmp[1] * w + (2150 + ox * q + oy * c + S.by) * (1 - w); }
      o[i * 2] = tmp[0]; o[i * 2 + 1] = tmp[1];
    }
  }

  _deform(part, S) {
    const p = this.p, m = part.mesh, b = m.base, o = m.pos;
    const tmp = [0, 0];
    const k = part.kind, s = part.side;
    const n = m.n;
    if (k.startsWith('turn')) return this._deformTurn(part, S);
    if (k === 'fbody') {
      const t = this.t, sp = this.tail.b * 60, arm = Math.sin(t * 1.05) * 8 + sp * 0.6, turn = S.yaw * 0.52;
      for (let i = 0; i < n; i++) {
        const x = b[i * 2], y = b[i * 2 + 1], dx = x - HEAD.cx;
        this._bodyAt(S, x, y, tmp, turn);
        if (y > 1800 && y < 5400) {
          const la = (1 - smooth(-1080, -860, dx)) * smooth(2000, 3600, y) * (1 - smooth(5150, 5350, y)); // 늘어뜨린 팔
          const ra = smooth(820, 1180, dx) * smooth(2000, 3000, y) * (1 - smooth(3500, 4300, y)); // 주머니에 넣은 팔의 팔꿈치
          const s1 = Math.exp(-(((dx + 275) / 62) ** 2)) + Math.exp(-(((dx - 190) / 62) ** 2)), st = s1 * smooth(1900, 2650, y) * (1 - smooth(2760, 2900, y)); // 후드 끈
          tmp[0] += la * (arm - 6) + ra * ((S.bs - 1) * 1500 + arm * 0.3) + st * (sp * 0.9 + Math.sin(t * 1.6 + dx * 0.01) * 6) * this.sway; tmp[1] += la * Math.abs(arm) * -0.15;
        }
        o[i * 2] = tmp[0]; o[i * 2 + 1] = tmp[1];
      }
      return;
    }
    if (k === 'body') {
      const cr = Math.cos(S.lean), sr = Math.sin(S.lean);
      for (let i = 0; i < n; i++) {
        let x = b[i * 2], y = b[i * 2 + 1];
        if (part.name === 'hoodie' && y > 2058) y = 2058 + (y - 2058) * 14;
        let yb = 2000 - (2000 - y) * S.bs;
        // 상체도 고개를 따라 조금 돌아감
        const by = S.yaw * 0.52, z = bodyZ(x, y), zr = -(x - HEAD.cx) * Math.sin(by) + z * Math.cos(by);
        const bf = (FOCAL - z) / (FOCAL - zr);
        x = HEAD.cx + ((x - HEAD.cx) * Math.cos(by) + (z - 60) * Math.sin(by)) * bf;
        yb = 1500 + (yb - 1500) * bf;
        const ox = x - HEAD.cx, oy = yb - 2150;
        let xb = HEAD.cx + ox * cr - oy * sr + S.bx;
        yb = 2150 + ox * sr + oy * cr + S.by;
        const x0 = b[i * 2];
        const wn = part.name.startsWith('hood') ? 0 : (1 - smooth(1150, 1470, y)) * smooth(770, 830, x0) * (1 - smooth(1245, 1305, x0));
        if (wn > 0) {
          this._hp(S, x0, y, 20, 1, tmp, 'neck');
          xb += (tmp[0] - xb) * wn; yb += (tmp[1] - yb) * wn;
        }
        o[i * 2] = xb; o[i * 2 + 1] = yb;
      }
      return;
    }
    if (k === 'hair' || k === 'hairback' || k === 'hairfill') {
      for (let i = 0; i < n; i++) {
        const x = b[i * 2], y = b[i * 2 + 1];
        this._hp(S, x, y, hairZ(x, y, k !== 'hair'), 1, tmp, k === 'hair' ? 'hair' : 'low');
        o[i * 2] = tmp[0]; o[i * 2 + 1] = tmp[1];
      }
      return;
    }
    if (k === 'strand') {
      if (!m.swing) m.swing = new Float32Array(n);
      const m2 = part.sim, d = m2.d;
      this._simStrand(m2, S, this._dt);
      if (m2.cat) {
        const swing = clamp((d[0] + d[2] * 0.25) / m2.len, -0.2, 0.2);
        for (let i = 0; i < n; i++) {
          const x = b[i * 2], y = b[i * 2 + 1], t = clamp(((x - m2.p0[0]) * m2.dx + (y - m2.p0[1]) * m2.dy) / m2.L2, 0, 1.1);
          const a = (m2.ang + swing) * smooth(0.05, 0.7, t), c = Math.cos(a), q = Math.sin(a), ox = x - m2.p0[0], oy = y - m2.p0[1];
          const X = m2.p0[0] + ox * c - oy * q, Y = m2.p0[1] + ox * q + oy * c;
          // 귀는 모양을 유지한 채 뿌리를 따라감 (먼 쪽은 좁아짐)
          const t1 = Math.abs(S.turn), mm = S.turn > 0 ? -1 : 1, rd = (m2.p0[0] - HEAD.cx) * mm, kk = rd < 0 ? 0.68 : 0.97;
          this._hp(S, X, Y, hairZ(x, y, 0), 1, tmp, 'neck');
          const e = (X - HEAD.cx) * mm, rigid = keyX('hair', rd, m2.p0[1]) - rd + (kk - 1) * (e - rd), soft = keyX('hair', e, Y) - e;
          const sh = mm * t1 * (soft + (rigid - soft) * smooth(0.1, 0.75, t)); // 뿌리는 머리카락과 붙어서 움직임
          tmp[0] += sh * Math.cos(S.roll); tmp[1] += sh * Math.sin(S.roll);
          o[i * 2] = tmp[0]; o[i * 2 + 1] = tmp[1]; m.swing[i] = 0;
        }
        return;
      }
      for (let i = 0; i < n; i++) {
        const x = b[i * 2], y = b[i * 2 + 1];
        const t = clamp(((x - m2.p0[0]) * m2.dx + (y - m2.p0[1]) * m2.dy) / m2.L2, 0, 1.1);
        if (m2.ear) { this._hp(S, m2.p0[0], y, 0, 1, tmp, 'near'); tmp[0] += (x - m2.p0[0]); }
        else this._hp(S, x, y, hairZ(x, y, m2.back) + m2.lift * t, 1, tmp, m2.back ? 'low' : 'hair', m2.back ? 0 : m2.lift * t);
        const a = t * t * (1.6 - 0.6 * t), c = t * t * t; // 뿌리는 고정, 끝으로 갈수록 크게
        const mx = d[0] * a + d[2] * c, my = d[1] * a + d[3] * c;
        const sag = (mx * mx + my * my) / (2 * m2.len * Math.max(t, 0.25)); // 휘면 그만큼 짧아짐(원호)
        o[i * 2] = tmp[0] + mx - m2.ux * sag; o[i * 2 + 1] = tmp[1] + my - m2.uy * sag;
        m.swing[i] = mx * 0.0032;
      }
      return;
    }
    const blink = s ? 1 - clamp(s === 'L' ? p.eyeL : p.eyeR, 0, 1) : 0;
    const mo = clamp(p.mouthOpen, 0, 1), sm = clamp(p.mouthSmile, -1, 1);
    const M = this.mouth, fk = this.rig.faceScale || 1;
    const kindX = k === 'head' ? 'head' : k === 'ear' || k === 'cuff' ? 'near' : 'face';
    for (let i = 0; i < n; i++) {
      let x = b[i * 2], y = b[i * 2 + 1], bump = 0;
      let z = k === 'ear' || k === 'cuff' ? earZ(x, y) : faceZ(x, y);
      if (k === 'head' || k === 'diagFace') {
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
        bump = 14 * (1 - u * u); z += 34 - 40 * u * u; // 입은 이를 따라 둥글게 감김
      } else if (k === 'nosefront') {
        bump = 60 * smooth(900, 1085, y); z += noseZ(x, y);
      } else if (k === 'diagNose') {
        bump = 52 * smooth(900, 1085, y); z += 80 * smooth(900, 1085, y) * (1 - 0.5 * smooth(1105, 1150, y));
      }
      this._hp(S, x, y, z, 1, tmp, kindX, bump);
      o[i * 2] = tmp[0]; o[i * 2 + 1] = tmp[1];
    }
  }

  _shade(part, S) {
    const m = part.mesh, nr = m.nr;
    if (!nr) return;
    const hair = part.kind === 'strand' || part.kind === 'hair' || part.kind === 'hairback', body = part.kind === 'body';
    const yw = body ? S.yaw * 0.52 : S.yaw, pt = body ? 0 : S.pitch;
    const cy = Math.cos(yw), sy = Math.sin(yw), cp = Math.cos(pt), sp = Math.sin(pt), cr = Math.cos(S.roll), sr = Math.sin(S.roll);
    const k = (hair ? 1.0 : body ? 0.8 : 0.38) * this.depth, sw = m.swing;
    // 정면을 보는 면의 밝기 변화는 절반만 (고개를 돌려도 얼굴 전체가 어두워지지 않게)
    const fx = sy * cr + cy * sp * sr, fy = sy * sr - cy * sp * cr, fz = cy * cp;
    const front = 0.55 * (fx * LIGHT[0] + fy * LIGHT[1] + fz * LIGHT[2] - LIGHT[2]), hi = hair ? 1.45 : 1.035;
    for (let i = 0; i < m.n; i++) {
      const nx = nr[i * 3], ny = nr[i * 3 + 1], nz = nr[i * 3 + 2];
      const x = nx * cy + nz * sy, z = -nx * sy + nz * cy, y1 = ny * cp - z * sp, z1 = ny * sp + z * cp;
      const x2 = body ? x : x * cr - y1 * sr, y2 = body ? y1 : x * sr + y1 * cr;
      const l0 = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
      const l1 = Math.max(0, x2 * LIGHT[0] + y2 * LIGHT[1] + z1 * LIGHT[2]);
      m.sh[i] = clamp(1 + k * (l1 - l0 - front) + (sw ? -sw[i] * this.depth : 0), hair ? 0.45 : 0.6, hi);
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.sb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.sh);
  }

  _draw(part, mode) {
    const gl = this.gl, m = part.mesh;
    const at = (buf, loc, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); };
    at(m.pb, this.loc.pos, 2); at(m.ub, this.loc.uv, 2); at(m.sb, this.loc.sh, 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, part.tex);
    gl.uniform1f(this.loc.mode, mode);
    gl.uniform1f(this.loc.hair, /^(strand|hair)/.test(part.kind) ? 1 : 0);
    const tn = this.full && !/^(fbody|side)$/.test(part.kind) ? this.full.tone : WHITE; gl.uniform3f(this.loc.tone, tn[0], tn[1], tn[2]);
    gl.uniform1f(this.loc.a, part.fade === undefined ? 1 : part.fade);
    if (mode === 1) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, part.maskTex);
      const fk = this.rig.faceScale || 1;
      gl.uniform2f(this.loc.shift, clamp(this.p.gazeX, -1, 1) * 24 * fk / part.P.w, clamp(this.p.gazeY, -1, 1) * 9 * fk / part.P.h);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
  }

  // 앞머리가 얼굴에 드리우는 그림자
  _hairShadow(S, view, W, H) {
    const gl = this.gl, w = Math.max(1, W >> 1), h = Math.max(1, H >> 1);
    if (!this.fbo || this.fw !== w || this.fh !== h) {
      if (!this.fbo) { this.fbo = gl.createFramebuffer(); this.ftex = gl.createTexture(); }
      this.fw = w; this.fh = h;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.ftex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.ftex, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const ox = 12 + S.yaw * 34, oy = 24 - S.pitch * 40; // 빛이 왼쪽 위에서 옴
    gl.uniform4f(this.loc.view, view[0], view[1], view[2] + ox * view[0], view[3] + oy * view[1]);
    for (const q of this.parts) if (q.kind === 'hair' || (q.kind === 'strand' && !q.sim.back && !q.sim.ear && !q.sim.cat)) this._draw(q, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target || null); gl.viewport(0, 0, W, H);
    gl.uniform4f(this.loc.view, ...view);
    // 얼굴 안쪽에만
    gl.enable(gl.STENCIL_TEST); gl.colorMask(false, false, false, false);
    gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    this._draw(this.byName.head, 2);
    gl.colorMask(true, true, true, true); gl.stencilFunc(gl.EQUAL, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.useProgram(this.prog2);
    gl.disableVertexAttribArray(this.loc.uv); gl.disableVertexAttribArray(this.loc.sh); gl.disableVertexAttribArray(this.loc.pos);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(this.loc2.pos); gl.vertexAttribPointer(this.loc2.pos, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.ftex);
    const br = 11 * view[0] / 2; gl.uniform1i(this.loc2.tex, 0); gl.uniform2f(this.loc2.px, br, br * W / H); gl.uniform1f(this.loc2.a, 0.3 * Math.min(1.5, this.depth));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.STENCIL_TEST); gl.useProgram(this.prog);
  }

  resize() {
    const c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, this.full ? 2.5 : 2);
    const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  render(dt) {
    const gl = this.gl;
    this.t += dt; this._dt = dt;
    this.resize();
    const W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    const [r, g, bl, a] = this.bg;
    gl.clearColor(r * a, g * a, bl * a, a);
    gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.prog);
    // 화면 맞춤: 그림 영역 (가로 2000, 세로 0~2000) 을 캔버스에 맞춤
    const landscape = W >= H;
    // 세로 화면은 살짝 크게 (어깨 끝이 화면 밖으로)
    const V = this.view, f0 = landscape ? Math.min(W / 2000, H / 2000) : W / 1750, fu = this.full;
    // 가로 화면은 가운데, 세로 화면은 몸 아래쪽을 화면 바닥에 붙임 (전신 그림이 있으면 머리 위에 여백을 두고 아래로 이어짐)
    const c0 = landscape ? 925 : fu ? -330 + H / (2 * f0) : 1985 - H / (2 * f0);
    let fit = f0, cx = HEAD.cx, cy = c0, off = 1;
    if (fu) { // 전신 ↔ 상반신을 부드럽게 오감
      const to = V.full ? 1 : 0; this.fr = this.fr === undefined ? to : Math.abs(to - this.fr) < 0.001 ? to : this.fr + (to - this.fr) * (1 - Math.exp(-dt * 7));
      const h = fu.height, f1 = Math.min(H / ((h[1] - h[0]) * 1.06), W / 4000), c1 = (h[0] + h[1]) / 2;
      fit = Math.exp(Math.log(f0) + (Math.log(f1) - Math.log(f0)) * this.fr); off = f0 / fit;
      const q = Math.abs(1 / f1 - 1 / f0) < 1e-6 ? this.fr : (1 / fit - 1 / f0) / (1 / f1 - 1 / f0); cx += 70 * q; cy += (c1 - c0) * q;
    }
    fit *= V.zoom; cx -= V.offX * off; cy -= V.offY * off;
    if (!landscape && !fu) cy = 1985 - H / (2 * fit) - V.offY;
    const sx = (2 * fit) / W, sy = (-2 * fit) / H;
    const view = [sx, sy, -cx * sx, -cy * sy];
    gl.uniform4f(this.loc.view, ...view);
    gl.uniform1i(this.loc.tex, 0);
    gl.uniform1i(this.loc.mask, 1);
    const pr = this.profile, yaw0 = this.p.yaw; this.yaw0 = yaw0;
    if (pr) this.p.yaw = pr.turnYaw(yaw0, dt);
    const S = this._state(dt), A = () => this._scene(S, view, W, H);
    if (pr) {
      pr.update(this.p.yaw, dt);
      if (pr.mixB >= 1) pr.drawBack(S, dt);
      else if (pr.mixB > 0) this._blend(() => pr.draw(S, dt), () => pr.drawBack(S, dt), pr.mixB, W, H);
      else if (pr.mix >= 1) pr.draw(S, dt);
      else if (pr.mix > 0) this._blend(A, () => pr.draw(S, dt), pr.mix, W, H);
      else A();
    } else A();
    this.p.yaw = yaw0;
  }

  // 3/4 ↔ 옆모습: 같은 모양으로 맞춰진 두 그림을 따로 그려 짧게 바꿔치기 (비치거나 갈라지지 않음)
  _blend(fa, fb, m, W, H) {
    const gl = this.gl;
    if (!this.lay || this.lay.W !== W || this.lay.H !== H) {
      if (this.lay) for (const q of this.lay.t) { gl.deleteFramebuffer(q.f); gl.deleteTexture(q.x); gl.deleteRenderbuffer(q.r); }
      this.lay = { W, H, t: [0, 1].map(() => {
        const f = gl.createFramebuffer(), x = gl.createTexture(), r = gl.createRenderbuffer();
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
        gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, W, H);
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, r);
        return { f, x, r };
      }) };
    }
    const [A, B] = this.lay.t, into = (q, fn) => { this.target = q.f; gl.bindFramebuffer(gl.FRAMEBUFFER, q.f); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); fn(); };
    into(A, fa); into(B, fb);
    this.target = null; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.useProgram(this.prog3);
    for (const l of [this.loc.pos, this.loc.uv, this.loc.sh]) gl.disableVertexAttribArray(l);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(this.loc3.pos); gl.vertexAttribPointer(this.loc3.pos, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B.x); gl.uniform1i(this.loc3.b, 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.x); gl.uniform1i(this.loc3.tex, 0);
    gl.uniform1f(this.loc3.a, m); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(this.prog);
  }

  _scene(S, view, W, H) {
    const gl = this.gl;
    if (this.full) { const r = this.tailRoot(S, this.profile.g, 0); this.tail.step(S, this.profile.mix > 0 ? 0 : this._dt); this.tail.draw(r[0], r[1], r[2]); }
    for (const part of this.parts) {
      const m = part.mesh;
      if (part.kind === 'iris') m.pos.set(this.byName['white' + part.side].mesh.pos); // 흰자와 같은 위치
      else { this._deform(part, S); if (this.profile) this.profile.warp(m.pos, m.n, /^(neck|turnNeck|choker|hoodie|hoodback|hoodin|Flow|Ftop)/.test(part.name) ? 'C' : 'A', S); }
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.pos);
      this._shade(part, S);
      const b = smooth(0.25, 0.6, Math.abs(S.turn));
      if (part.kind.startsWith('turn')) part.fade = part.name.endsWith('Right') === S.turn > 0 ? b : 0;
      else if (part.kind === 'ear') part.fade = (S.turn > 0 ? 'L' : 'R') === part.side ? 1 - b : 1;
      if (part.kind === 'nosefront') part.fade = 1 - S.nose;
      else if (part.kind === 'diagNose' || part.kind === 'diagFace') {
        const on = part.name.endsWith('Right') === S.turn > 0;
        part.fade = on ? (part.kind === 'diagNose' ? S.nose : S.diag) : 0;
      }
    }
    // 가까운 쪽 귀는 옆머리 위로 (먼 쪽 귀는 얼굴 뒤)
    const nearSide = S.turn > 0 ? 'L' : 'R', later = [];
    for (const part of this.parts) {
      if (part.name === this.rig.earAfter) { later.sort((a, c) => (c.kind === 'ear' || c.kind === 'turnEar') - (a.kind === 'ear' || a.kind === 'turnEar')); for (const q of later) if (q.fade !== 0) this._draw(q, 0); later.length = 0; }
      const es = part.kind === 'ear' || part.kind === 'cuff' ? part.side : part.name === 's_cross' ? 'L' : null;
      if (es === nearSide || part.kind === 'turnEar' || part.kind === 'turnBurn') { later.push(part); continue; }
      if (part.name === 'hair' && this.depth > 0) this._hairShadow(S, view, W, H);
      if (part.fade === 0) continue;
      this._draw(part, part.kind === 'iris' ? 1 : 0);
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
