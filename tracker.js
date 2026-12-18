// MediaPipe Face Landmarker 기반 얼굴 트래킹 → 리그 파라미터
const MP_VER = '0.10.21';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

async function tryImport(urls) {
  let err;
  for (const u of urls) {
    try { return { mod: await import(u), base: u.replace(/\/[^/]*$/, '') }; } catch (e) { err = e; }
  }
  throw err;
}

export class FaceTracker {
  constructor(video) {
    this.video = video;
    this.landmarker = null;
    this.running = false;
    this.lastVideoTime = -1;
    this.neutral = null;
    this.calibFrames = [];
    this.raw = null;
    this.hasFace = false;
    this.lastFaceAt = 0;
    this.onStatus = () => {};
  }

  async init() {
    this.onStatus('얼굴 인식 모델 불러오는 중…');
    const { mod, base } = await tryImport([
      './vendor/mediapipe/vision_bundle.mjs',
      `${CDN}/vision_bundle.mjs`,
    ]);
    const { FilesetResolver, FaceLandmarker } = mod;
    const wasmBase = base.includes('vendor') ? new URL('./vendor/mediapipe/wasm', location.href).href : `${CDN}/wasm`;
    const fileset = await FilesetResolver.forVisionTasks(wasmBase);
    const models = ['./vendor/mediapipe/face_landmarker.task', MODEL];
    let lastErr;
    for (const modelAssetPath of models) {
      for (const delegate of ['GPU', 'CPU']) {
        try {
          this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath, delegate },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
          });
          return;
        } catch (e) { lastErr = e; }
      }
    }
    throw lastErr;
  }

  async startCamera(deviceId) {
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    const constraints = {
      audio: false,
      video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
        : { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    };
    this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.playsInline = true;
    await this.video.play();
    this.running = true;
    this.calibrate();
  }

  stop() {
    this.running = false;
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.hasFace = false;
  }

  calibrate() { this.neutral = null; this.calibFrames = []; }

  // 매 프레임 호출. 새 결과가 있으면 raw 값 갱신
  update(now) {
    if (!this.running || !this.landmarker) return;
    const v = this.video;
    if (v.readyState < 2 || v.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = v.currentTime;
    let res;
    try { res = this.landmarker.detectForVideo(v, now); } catch (e) { return; }
    const lm = res && res.faceLandmarks && res.faceLandmarks[0];
    if (!lm || lm.length < 468) { this.hasFace = false; return; }
    this.hasFace = true;
    this.lastFaceAt = now;
    this.lm = lm;
    this.raw = measure(lm, v.videoWidth || 640, v.videoHeight || 480);
    if (!this.neutral) {
      this.calibFrames.push(this.raw);
      if (this.calibFrames.length >= 20) {
        const n = {};
        for (const k of Object.keys(this.raw)) n[k] = median(this.calibFrames.map(f => f[k]));
        this.neutral = n;
      }
    }
  }

  // 리그 파라미터로 변환 (mirror=true면 거울처럼)
  params(mirror, sens = 1) {
    const r = this.raw, n = this.neutral || this.raw;
    if (!r) return null;
    const sg = mirror ? -1 : 1;
    const yaw = clamp(((r.yaw - n.yaw) / 0.42) * sg * sens, -1, 1);
    const pitch = clamp(((n.pitch - r.pitch) / 0.14) * sens, -1, 1);
    const roll = clamp(((r.roll - n.roll) / 0.35) * sg * sens, -1, 1);
    const openA = clamp((r.earA / n.earA - 0.55) / (0.88 - 0.55), 0, 1);
    const openB = clamp((r.earB / n.earB - 0.55) / (0.88 - 0.55), 0, 1);
    let eyeImgLeft = openA, eyeImgRight = openB;
    if (Math.abs(eyeImgLeft - eyeImgRight) < 0.35) { const m = (eyeImgLeft + eyeImgRight) / 2; eyeImgLeft = eyeImgRight = m; }
    const mouthOpen = clamp((r.mouth - Math.max(0.01, n.mouth)) / 0.24, 0, 1);
    const mouthSmile = clamp((r.mouthW / n.mouthW - 1) / 0.12, -1, 1);
    const brow = clamp((r.brow / n.brow - 1) / 0.14, -1, 1);
    const gazeX = clamp(((r.gx - n.gx) / 0.22) * sg, -1, 1);
    const gazeY = clamp((r.gy - n.gy) / 0.06, -1, 1);
    return {
      yaw, pitch, roll,
      posX: clamp((r.cx - 0.5) * 2.2 * sg, -1, 1),
      posY: clamp((r.cy - n.cy) * 3, -1, 1),
      eyeL: mirror ? eyeImgRight : eyeImgLeft,
      eyeR: mirror ? eyeImgLeft : eyeImgRight,
      gazeX, gazeY, brow, mouthOpen, mouthSmile,
    };
  }
}

function median(a) { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }

function measure(lm, W, H) {
  const P = i => ({ x: lm[i].x * W, y: lm[i].y * H });
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const eA = P(33), eB = P(263);
  const roll = Math.atan2(eB.y - eA.y, eB.x - eA.x);
  const cr = Math.cos(-roll), sr = Math.sin(-roll);
  const mid = { x: (eA.x + eB.x) / 2, y: (eA.y + eB.y) / 2 };
  const R = i => { const p = P(i); const ox = p.x - mid.x, oy = p.y - mid.y; return { x: ox * cr - oy * sr, y: ox * sr + oy * cr }; };
  const eyeDist = d(eA, eB) || 1;
  const nose = R(1), cl = R(234), cR = R(454), chin = R(152);
  const half = (cR.x - cl.x) / 2 || 1;
  const yaw = (nose.x - (cl.x + cR.x) / 2) / half;
  const pitch = nose.y / (chin.y || 1);
  // 눈 (이미지 기준 왼쪽 눈 = 피사체 오른쪽 눈)
  const earA = ((d(P(160), P(144)) + d(P(159), P(145)) + d(P(158), P(153))) / 3) / (d(P(33), P(133)) || 1);
  const earB = ((d(P(385), P(380)) + d(P(386), P(374)) + d(P(387), P(373))) / 3) / (d(P(362), P(263)) || 1);
  const mouth = d(P(13), P(14)) / eyeDist;
  const mouthW = d(P(61), P(291)) / eyeDist;
  const brow = ((R(145).y - R(105).y) + (R(374).y - R(334).y)) / 2 / eyeDist;
  let gx = 0.5, gy = 0;
  if (lm.length >= 478) {
    const ra = (R(468).x - R(33).x) / ((R(133).x - R(33).x) || 1);
    const rb = (R(473).x - R(362).x) / ((R(263).x - R(362).x) || 1);
    gx = (ra + rb) / 2;
    const ya = (R(468).y - (R(159).y + R(145).y) / 2), yb = (R(473).y - (R(386).y + R(374).y) / 2);
    gy = (ya + yb) / 2 / eyeDist;
  }
  const xs = lm.map(p => p.x), ys = lm.map(p => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { yaw, pitch, roll, earA, earB, mouth, mouthW, brow, gx, gy, cx, cy };
}
