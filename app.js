import { Rig, defaultParams } from './rig.js';
import { FaceTracker } from './tracker.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const qs = new URLSearchParams(location.search);
const TEST = qs.has('test');
const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));

// ---------- 설정 저장 ----------
const DEF = { char: 'neko', full: true, mirror: true, preview: false, sens: 1, sway: 1, depth: 1, mouthMode: 'cam', micSens: 1.4, bg: '#00ff00', zoom: 1, offY: 0, offX: 0, camId: '' };
let cfg = { ...DEF };
try { Object.assign(cfg, JSON.parse(localStorage.getItem('vachur-cfg') || '{}')); } catch (e) {}
const saveCfg = () => { try { localStorage.setItem('vachur-cfg', JSON.stringify(cfg)); } catch (e) {} };

let lastStatus = '';
const status = t => { if (t !== lastStatus) { lastStatus = t; $('status').textContent = t; } };

// ---------- 리그 ----------
let rig;
try { rig = new Rig($('stage'), (qs.get('char') || cfg.char) === 'classic' ? 'assets/' : 'assets/neko/'); } catch (e) { $('loading').textContent = '그래픽(WebGL)을 쓸 수 없어요: ' + e.message; throw e; }
rig.lowRes = isMobile;
const target = defaultParams();
const P = rig.p;

// ---------- 입력 상태 ----------
const tracker = new FaceTracker($('cam'));
tracker.onStatus = status;
let trackerReady = false;
let pointer = { x: 0.5, y: 0.45, down: false, at: -1e9 };
let mic = null;
let micLevel = 0;
let blink = { next: 2, t: -1 };
let clock = 0;

function applyBg(bg) {
  cfg.bg = bg;
  document.body.classList.toggle('transparent', bg === 'transparent');
  if (bg === 'transparent') {
    rig.bg = [0, 0, 0, 0];
    document.body.classList.toggle('checker-bg', !window.vachurDesktop);
  } else {
    document.body.classList.remove('checker-bg');
    const n = parseInt(bg.slice(1), 16);
    rig.bg = [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1];
    document.body.style.background = bg;
    $('bgColor').value = bg;
  }
  if (bg === 'transparent') document.body.style.background = '';
  document.querySelectorAll('.swatches button').forEach(b => b.classList.toggle('on', b.dataset.bg === bg));
  saveCfg();
}

function bindUI() {
  if (window.vachurDesktop) document.querySelector('.swatches .checker').style.display = 'none';
  const bindRange = (id, key, fn) => {
    const el = $(id); el.value = cfg[key];
    el.addEventListener('input', () => { cfg[key] = parseFloat(el.value); fn && fn(); saveCfg(); });
  };
  const view = () => { rig.view.zoom = cfg.zoom; rig.view.offY = cfg.offY; rig.view.offX = cfg.offX; };
  bindRange('zoom', 'zoom', view); bindRange('offY', 'offY', view); bindRange('offX', 'offX', view); view();
  // 전신/상반신, 뒤돌기
  const frame = () => { rig.view.full = cfg.full; $('viewBtn').textContent = cfg.full ? '상반신' : '전신'; }; frame();
  $('viewBtn').onclick = () => { cfg.full = !cfg.full; frame(); saveCfg(); };
  $('backBtn').onclick = () => { if (!rig.profile) return; rig.profile.goBack = !rig.profile.goBack; $('backBtn').classList.toggle('on', rig.profile.goBack); };
  $('char').value = cfg.char;
  $('char').onchange = e => { cfg.char = e.target.value; saveCfg(); location.reload(); };
  bindRange('sens', 'sens');
  const look = () => { rig.sway = cfg.sway; rig.depth = cfg.depth; };
  bindRange('sway', 'sway', look); bindRange('depth', 'depth', look); look();
  bindRange('micSens', 'micSens');
  $('mirror').checked = cfg.mirror;
  $('mirror').onchange = e => { cfg.mirror = e.target.checked; $('cam').style.transform = cfg.mirror ? 'scaleX(-1)' : 'none'; saveCfg(); };
  $('cam').style.transform = cfg.mirror ? 'scaleX(-1)' : 'none';
  $('preview').checked = cfg.preview;
  $('preview').onchange = e => { cfg.preview = e.target.checked; $('cam').classList.toggle('show', cfg.preview && tracker.running); saveCfg(); };
  $('mouthMode').value = cfg.mouthMode;
  $('mouthMode').onchange = e => { cfg.mouthMode = e.target.value; saveCfg(); if (cfg.mouthMode !== 'cam' && !mic) startMic(); };
  document.querySelectorAll('.swatches button').forEach(b => b.onclick = () => applyBg(b.dataset.bg));
  $('bgColor').oninput = e => applyBg(e.target.value);
  $('gear').onclick = () => $('panel').classList.toggle('open');
  $('camBtn').onclick = toggleCamera;
  $('calibBtn').onclick = () => { tracker.calibrate(); status(tracker.running ? '정면을 보세요… 보정 중' : '카메라를 먼저 켜 주세요'); };
  $('micBtn').onclick = () => (mic ? stopMic() : startMic());
  $('camSel').onchange = e => { cfg.camId = e.target.value; saveCfg(); if (tracker.running) startCamera(); };
  $('hideBtn').onclick = () => setUiHidden(true);
  $('fsBtn').onclick = () => {
    if (window.vachurDesktop) return window.vachurDesktop.toggleFullscreen();
    const el = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen(); else (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
  };
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const k = e.key.toLowerCase();
    if (k === 'h') setUiHidden(!document.body.classList.contains('ui-hidden'));
    if (k === 'c') tracker.calibrate();
    if (k === 'f') $('viewBtn').click();
    if (k === 'r' && !e.ctrlKey && !e.metaKey) $('backBtn').click();
    if (k === 'g') applyBg('#00ff00');
    if (k === 'b') applyBg('#0047ff');
    if (k === 't') applyBg('transparent');
  });
  // 화면 두 번 탭 → UI 다시 보이기
  let lastTap = 0;
  $('stage').addEventListener('pointerup', () => {
    const now = performance.now();
    if (now - lastTap < 320) { setUiHidden(false); $('panel').classList.add('open'); }
    lastTap = now;
  });
  // 터치/마우스로 시선 & 말하기
  const st = $('stage');
  const move = e => { pointer.x = e.clientX / innerWidth; pointer.y = e.clientY / innerHeight; pointer.at = clock; };
  st.addEventListener('pointermove', move);
  st.addEventListener('pointerdown', e => { move(e); pointer.down = true; if (isMobile) $('panel').classList.remove('open'); });
  window.addEventListener('pointerup', () => { pointer.down = false; });
  window.addEventListener('pointercancel', () => { pointer.down = false; });
  applyBg(cfg.bg);
}

window.vachurToggleUi = () => setUiHidden(!document.body.classList.contains('ui-hidden'));
function setUiHidden(h) {
  document.body.classList.toggle('ui-hidden', h);
  if (window.vachurDesktop) window.vachurDesktop.setUiHidden(h);
}

// ---------- 카메라 ----------
async function toggleCamera() {
  if (tracker.running) {
    tracker.stop();
    $('camBtn').textContent = '📷 카메라 시작';
    $('cam').classList.remove('show');
    status('카메라 꺼짐 · 터치/마우스 모드');
    return;
  }
  await startCamera();
}

async function startCamera() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('이 브라우저(또는 http 주소)에서는 카메라를 쓸 수 없어요. https 주소로 열어 주세요.');
    $('camBtn').disabled = true;
    status('카메라 켜는 중…');
    await tracker.startCamera(cfg.camId || undefined);
    $('camBtn').textContent = '⏹ 카메라 끄기';
    $('cam').classList.toggle('show', cfg.preview);
    listCameras();
    if (!trackerReady) { await tracker.init(); trackerReady = true; }
    status('정면을 보세요… 보정 중');
    $('hint').classList.add('off');
  } catch (e) {
    console.error(e);
    status('카메라 오류: ' + (e.message || e.name));
    tracker.stop();
    $('camBtn').textContent = '📷 카메라 시작';
  } finally {
    $('camBtn').disabled = false;
  }
}

async function listCameras() {
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    const sel = $('camSel');
    sel.innerHTML = '<option value="">기본 카메라</option>' + devs.map((d, i) => `<option value="${d.deviceId}">${d.label || '카메라 ' + (i + 1)}</option>`).join('');
    sel.value = cfg.camId || '';
  } catch (e) {}
}

// ---------- 마이크 ----------
async function startMic() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') await ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    mic = { stream, ctx, an, buf: new Float32Array(an.fftSize) };
    $('micBtn').textContent = '🎤 마이크 끄기';
    if (cfg.mouthMode === 'cam') { cfg.mouthMode = tracker.running ? 'both' : 'mic'; $('mouthMode').value = cfg.mouthMode; saveCfg(); }
  } catch (e) {
    status('마이크 오류: ' + (e.message || e.name));
  }
}
function stopMic() {
  if (!mic) return;
  mic.stream.getTracks().forEach(t => t.stop());
  mic.ctx.close();
  mic = null; micLevel = 0;
  $('micBtn').textContent = '🎤 마이크 켜기';
  $('micLevel').style.width = '0%';
}
function readMic(dt) {
  if (!mic) return 0;
  mic.an.getFloatTimeDomainData(mic.buf);
  let s = 0; for (let i = 0; i < mic.buf.length; i++) s += mic.buf[i] * mic.buf[i];
  const rms = Math.sqrt(s / mic.buf.length) * cfg.micSens;
  const v = clamp((rms - 0.012) / 0.09, 0, 1);
  const rate = v > micLevel ? 30 : 9;
  micLevel += (v - micLevel) * (1 - Math.exp(-dt * rate));
  $('micLevel').style.width = (micLevel * 100).toFixed(0) + '%';
  return micLevel;
}

// ---------- 매 프레임 ----------
function autoBlink(dt) {
  if (blink.t < 0) {
    blink.next -= dt;
    if (blink.next <= 0) { blink.t = 0; }
    return 1;
  }
  blink.t += dt;
  const d = 0.17;
  if (blink.t >= d) { blink.t = -1; blink.next = 1.8 + Math.random() * 4 + (Math.random() < 0.15 ? -1.5 : 0); return 1; }
  return 1 - Math.sin(Math.PI * blink.t / d);
}

function updateTargets(dt, now) {
  const faceRecent = tracker.running && tracker.hasFace;
  let camMouth = 0;
  if (tracker.running) {
    tracker.update(now);
    if (tracker.hasFace) {
      const tp = tracker.params(cfg.mirror, cfg.sens);
      if (tp) { Object.assign(target, tp); camMouth = tp.mouthOpen; }
      status(tracker.neutral ? '트래킹 중 ✓' : '정면을 보세요… 보정 중');
    } else if (trackerReady) {
      status('얼굴을 찾는 중…');
    }
  }
  if (!faceRecent) {
    const active = clock - pointer.at < 4 || pointer.down;
    if (active) {
      target.yaw = clamp((pointer.x - 0.5) * 2.2, -1, 1);
      target.pitch = clamp(-(pointer.y - 0.42) * 2.2, -1, 1);
      target.gazeX = clamp((pointer.x - 0.5) * 2.5, -1, 1);
      target.gazeY = clamp((pointer.y - 0.42) * 2, -1, 1);
      target.roll = -target.yaw * 0.18;
    } else {
      target.yaw = Math.sin(clock * 0.37) * 0.22 + Math.sin(clock * 0.13) * 0.12;
      target.pitch = Math.sin(clock * 0.29 + 1) * 0.12;
      target.roll = Math.sin(clock * 0.23 + 2) * 0.18;
      target.gazeX = Math.sin(clock * 0.31) * 0.3;
      target.gazeY = 0;
    }
    target.posX = 0; target.posY = 0; target.brow = 0; target.mouthSmile = 0.15;
    const b = autoBlink(dt);
    target.eyeL = target.eyeR = b;
    camMouth = pointer.down ? 0.25 + 0.45 * Math.abs(Math.sin(clock * 9)) * (0.6 + 0.4 * Math.sin(clock * 3.1)) : 0;
  }
  const micV = readMic(dt);
  let mouth = camMouth;
  if (mic && cfg.mouthMode === 'mic') mouth = Math.max(pointer.down && !faceRecent ? camMouth : 0, micV);
  else if (mic && cfg.mouthMode === 'both') mouth = Math.max(camMouth, micV);
  target.mouthOpen = mouth;
}

function smoothParams(dt) {
  const rates = { eyeL: 28, eyeR: 28, mouthOpen: 22, gazeX: 14, gazeY: 14, brow: 12, mouthSmile: 10 };
  // 고개보다 눈이 먼저 움직임
  const lead = clamp((target.yaw - P.yaw) * 0.9, -0.6, 0.6);
  for (const k of Object.keys(target)) {
    const r = rates[k] || 11;
    P[k] += ((k === 'gazeX' ? clamp(target[k] + lead, -1, 1) : target[k]) - P[k]) * (1 - Math.exp(-dt * r));
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  clock += dt;
  updateTargets(dt, now);
  smoothParams(dt);
  rig.render(dt);
  requestAnimationFrame(frame);
}

async function main() {
  bindUI();
  try {
    await rig.load();
  } catch (e) {
    $('loading').textContent = '로드 실패: ' + e.message;
    return;
  }
  if (!rig.full) { $('viewBtn').style.display = $('backBtn').style.display = 'none'; }
  $('loading').classList.add('hidden');
  status('터치/마우스 모드 · 카메라를 켜면 얼굴 트래킹');
  if (isMobile) $('panel').classList.remove('open');
  setTimeout(() => $('hint').classList.add('off'), 6000);
  if (TEST) {
    window.__vt = {
      rig,
      draw(params, dt = 0.016, n = 1) { Object.assign(P, params); Object.assign(target, params); for (let i = 0; i < n; i++) rig.render(dt); return $('stage').toDataURL('image/png'); },
    };
    $('panel').classList.remove('open');
    document.body.classList.add('ui-hidden');
    return;
  }
  const origStart = tracker.startCamera.bind(tracker);
  tracker.startCamera = async id => { await origStart(id); try { localStorage.setItem('vachur-cam-ok', '1'); } catch (e) {} };
  requestAnimationFrame(frame);
  let camOk = false; try { camOk = !!localStorage.getItem('vachur-cam-ok'); } catch (e) {}
  if (window.vachurDesktop && camOk) startCamera();
}
main();
