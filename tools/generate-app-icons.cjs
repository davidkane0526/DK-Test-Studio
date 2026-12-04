#!/usr/bin/env node
'use strict';
/*
 * Dependency-free native icon generator (Scheme 3A: Dark Precision Instrument).
 * One visual identity for:
 *  - Windows executable/NSIS/taskbar/task-manager icon (.ico, PNG-compressed frames)
 *  - Electron window icon & Core web brand icon (.png)
 *  - Android launcher, round and Expo adaptive icons at each density
 *
 * Deterministic pure-Node.js graphics and file format, no external dependencies.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const root = path.resolve(__dirname, '..');

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function superellipseSdf(x, y, halfSize, power) {
  const ax = Math.abs(x) / halfSize;
  const ay = Math.abs(y) / halfSize;
  const ap = Math.pow(ax, power);
  const bp = Math.pow(ay, power);
  const sum = ap + bp;
  const r = Math.pow(sum, 1 / power);
  const eps = 1e-6;
  const gx = Math.pow(Math.max(ax, eps), power - 1);
  const gy = Math.pow(Math.max(ay, eps), power - 1);
  const denom = Math.pow(Math.max(sum, eps), 1 - 1 / power);
  const gradNorm = Math.hypot(gx, gy) / Math.max(denom, eps);
  return ((r - 1) * halfSize) / Math.max(gradNorm, 0.5);
}

function buildCurve(n, fn) {
  const pts = new Float32Array(n * 2);
  const cum = new Float32Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const x = -0.66 + (1.32 * i) / (n - 1);
    const y = -fn(x);
    pts[i * 2] = x;
    pts[i * 2 + 1] = y;
    if (i > 0) {
      total += Math.hypot(x - pts[(i - 1) * 2], y - pts[(i - 1) * 2 + 1]);
      cum[i] = total;
    }
  }
  const tNodes = new Float32Array(n);
  const inv = total > 1e-6 ? 1 / total : 0;
  for (let i = 0; i < n; i++) tNodes[i] = cum[i] * inv;
  // Precompute segment vectors and inverse squared lengths
  const segCount = n - 1;
  const segVx = new Float32Array(segCount);
  const segVy = new Float32Array(segCount);
  const segInvL2 = new Float32Array(segCount);
  const segDt = new Float32Array(segCount);
  for (let i = 0; i < segCount; i++) {
    const vx = pts[(i + 1) * 2] - pts[i * 2];
    const vy = pts[(i + 1) * 2 + 1] - pts[i * 2 + 1];
    segVx[i] = vx;
    segVy[i] = vy;
    const l2 = vx * vx + vy * vy;
    segInvL2[i] = l2 > 1e-9 ? 1 / l2 : 0;
    segDt[i] = tNodes[i + 1] - tNodes[i];
  }
  return { n, pts, tNodes, segCount, segVx, segVy, segInvL2, segDt };
}

const mainFn = (x) =>
  -0.5 +
  0.17 / (1 + Math.exp(-(x + 0.34) * 38)) +
  0.82 / (1 + Math.exp(-(x + 0.01) * 7.8));
const sec1Fn = (x) =>
  -0.5 +
  (0.12 * 0.62) / (1 + Math.exp(-(x + 0.34) * 32)) +
  (0.78 * 0.62) / (1 + Math.exp(-(x - 0.06) * 6.8));
const sec2Fn = (x) =>
  -0.5 +
  (0.12 * 0.33) / (1 + Math.exp(-(x + 0.34) * 32)) +
  (0.78 * 0.33) / (1 + Math.exp(-(x - 0.06) * 6.8));

const MAIN_CURVE = buildCurve(96, mainFn);
const SEC1_CURVE = buildCurve(72, sec1Fn);
const SEC2_CURVE = buildCurve(64, sec2Fn);
const KNEE_IDX = Math.floor(MAIN_CURVE.n * 0.61);
const KX = MAIN_CURVE.pts[KNEE_IDX * 2];
const KY = MAIN_CURVE.pts[KNEE_IDX * 2 + 1];

function curveDist(curve, x, y, needT) {
  const { pts, segCount, segVx, segVy, segInvL2, tNodes, segDt } = curve;
  let minD2 = 1e12;
  let bestT = 0;
  for (let i = 0; i < segCount; i++) {
    const ax = pts[i * 2];
    const ay = pts[i * 2 + 1];
    const vx = segVx[i];
    const vy = segVy[i];
    // Fast AABB reject when already closer than bounding distance
    const dx0 = x - ax;
    const dx1 = x - (ax + vx);
    if (dx0 > 0 && dx1 > 0 && dx1 * dx1 >= minD2) continue;
    if (dx0 < 0 && dx1 < 0 && dx0 * dx0 >= minD2) continue;
    const invL2 = segInvL2[i];
    if (invL2 === 0) continue;
    const dy0 = y - ay;
    let proj = (dx0 * vx + dy0 * vy) * invL2;
    if (proj < 0) proj = 0;
    else if (proj > 1) proj = 1;
    const rx = dx0 - proj * vx;
    const ry = dy0 - proj * vy;
    const d2 = rx * rx + ry * ry;
    if (d2 < minD2) {
      minD2 = d2;
      if (needT) bestT = tNodes[i] + proj * segDt[i];
    }
  }
  return needT ? [Math.sqrt(minD2), bestT] : Math.sqrt(minD2);
}

function sampleCurveColor(t, out) {
  const c = clamp(t, 0, 1);
  if (c <= 0.45) {
    const w = c / 0.45;
    out[0] = 0.133 + (0.078 - 0.133) * w;
    out[1] = 0.827 + (0.886 - 0.827) * w;
    out[2] = 0.933 + (0.831 - 0.933) * w;
  } else if (c <= 0.8) {
    const w = (c - 0.45) / 0.35;
    out[0] = 0.078 + (0.063 - 0.078) * w;
    out[1] = 0.886 + (0.725 - 0.886) * w;
    out[2] = 0.831 + (0.506 - 0.831) * w;
  } else {
    const w = (c - 0.8) / 0.2;
    out[0] = 0.063 + (0.204 - 0.063) * w;
    out[1] = 0.725 + (0.827 - 0.725) * w;
    out[2] = 0.506 + (0.6 - 0.506) * w;
  }
}

function addGlow(rgb, gr, gg, gb) {
  let v = rgb[0] + gr;
  rgb[0] = v <= 0.92 ? v : 0.92 + 0.08 * (1 - Math.exp(-(v - 0.92) / 0.08));
  v = rgb[1] + gg;
  rgb[1] = v <= 0.92 ? v : 0.92 + 0.08 * (1 - Math.exp(-(v - 0.92) / 0.08));
  v = rgb[2] + gb;
  rgb[2] = v <= 0.92 ? v : 0.92 + 0.08 * (1 - Math.exp(-(v - 0.92) / 0.08));
}

function posMod(a, m) {
  const r = a % m;
  return r < 0 ? r + m : r;
}

function renderBuffer(size) {
  const buf = Buffer.alloc(size * size * 4);
  const halfPx = size * 0.42;
  const px = 1 / halfPx;
  // Resolution-independent world unit matching the 1024px master (halfPx = 430.08)
  const unit = 1 / 430.08;
  const gridStep = 0.22;
  const tickStep = 0.11;
  const dashPeriod = 0.052;
  const rgb = [0, 0, 0];
  const colMain = [0, 0, 0];
  const colFill = [0, 0, 0];

  const strokeR = 12.5 * unit;
  const coreR = 4.2 * unit;
  const ringR = 32.0 * unit;
  const dotR = 13.5 * unit;
  const aa = Math.max(0.9 * px, 1.2 * unit);
  const edgeAa = 0.75 * px;

  for (let yy = 0; yy < size; yy++) {
    const y = (yy + 0.5 - size * 0.5) / halfPx;
    const gradV = clamp((y + 1) * 0.5, 0, 1);
    const gyPos = Math.abs(posMod(y - 0.52 + gridStep * 0.5, gridStep) - gridStep * 0.5);
    const gridLineY = 1 - smoothstep(0.6 * unit, 1.8 * unit + 0.5 * px, gyPos);
    const inPlotY = smoothstep(-0.64, -0.6, y) * (1 - smoothstep(0.52, 0.56, y));
    const xAxisBase = 1 - smoothstep(0.8 * unit, 2.2 * unit + 0.5 * px, Math.abs(y - 0.52));
    const tyPos = Math.abs(posMod(y - 0.52 + tickStep * 0.5, tickStep) - tickStep * 0.5);
    const yTickY = 1 - smoothstep(0.6 * unit, 1.6 * unit + 0.5 * px, tyPos);
    const xTickY = 1 - smoothstep(0, 0.022, Math.abs(y - 0.52));
    const vDash = posMod(y - KY, dashPeriod) < dashPeriod * 0.52 ? 1 : 0;
    const vSpan = smoothstep(KY + 0.05, KY + 0.07, y) * (1 - smoothstep(0.51, 0.53, y));
    const hGuideY = 1 - smoothstep(0.7 * unit, 2.0 * unit + 0.5 * px, Math.abs(y - KY));
    const topBezelSheenBase = Math.exp(-Math.pow((y + 0.96) / 0.12, 2));

    for (let xx = 0; xx < size; xx++) {
      const x = (xx + 0.5 - size * 0.5) / halfPx;
      const dOuter = superellipseSdf(x, y, 1.0, 4.8);
      if (dOuter > 1.5 * px) continue;
      const outerAlpha = 1 - smoothstep(-edgeAa, edgeAa, dOuter);
      if (outerAlpha <= 0) continue;

      // 1. Machined midnight navy-titanium chassis
      rgb[0] = 0.082 + (0.032 - 0.082) * gradV;
      rgb[1] = 0.145 + (0.062 - 0.145) * gradV;
      rgb[2] = 0.265 + (0.13 - 0.265) * gradV;

      const rimOuter =
        smoothstep(-5.5 * unit, -1.2 * unit, dOuter) *
        (1 - smoothstep(-1.2 * unit, 0.8 * unit, dOuter));
      if (rimOuter > 0) {
        const specAngle = clamp(0.55 - 0.55 * y - 0.3 * x, 0.08, 1);
        const s = rimOuter * specAngle * 0.38;
        rgb[0] += 0.52 * s;
        rgb[1] += 0.74 * s;
        rgb[2] += 0.98 * s;
      }
      const edgeDark = smoothstep(-2.0 * unit - 0.5 * px, 0, dOuter);
      if (edgeDark > 0) {
        const f = 1 - 0.35 * edgeDark;
        rgb[0] *= f;
        rgb[1] *= f;
        rgb[2] *= f;
      }

      // 2. Recessed OLED sapphire display cavity
      const dInner = superellipseSdf(x, y, 0.932, 4.7);
      const innerMask = 1 - smoothstep(-px, px, dInner);

      if (innerMask > 0) {
        const rc2 = (x - 0.05) * (x - 0.05) + (y + 0.05) * (y + 0.05);
        const amb = Math.exp(-rc2 * 2.1);
        const or = 0.043 + (0.02 - 0.043) * gradV + 0.018 * amb;
        const og = 0.086 + (0.043 - 0.086) * gradV + 0.078 * amb;
        const ob = 0.172 + (0.095 - 0.172) * gradV + 0.115 * amb;
        const invM = 1 - innerMask;
        rgb[0] = rgb[0] * invM + or * innerMask;
        rgb[1] = rgb[1] * invM + og * innerMask;
        rgb[2] = rgb[2] * invM + ob * innerMask;
      }

      // Inner recessed bezel chamfer
      const bRatio = dInner / (2.4 * unit + 0.4 * px);
      if (Math.abs(bRatio) < 3.5) {
        const bezelBand = Math.exp(-bRatio * bRatio);
        const tlShadow = clamp(-0.65 * y - 0.5 * x + 0.15, 0, 1);
        const brCatch = clamp(0.65 * y + 0.5 * x + 0.15, 0, 1);
        const sf = 1 - 0.55 * bezelBand * tlShadow;
        rgb[0] = rgb[0] * sf + 0.3 * bezelBand * brCatch * 0.24;
        rgb[1] = rgb[1] * sf + 0.52 * bezelBand * brCatch * 0.24;
        rgb[2] = rgb[2] * sf + 0.78 * bezelBand * brCatch * 0.24;
      }

      if (innerMask > 0) {
        const innerShadow = smoothstep(-0.07, 0, dInner) * innerMask;
        if (innerShadow > 0) {
          const sf = 1 - 0.28 * innerShadow;
          rgb[0] *= sf;
          rgb[1] *= sf;
          rgb[2] *= sf;
        }

        // 3. Scientific coordinate grid & micro-ticks
        const gridFade = (1 - smoothstep(-0.22, -0.02, dInner)) * innerMask;
        const gxPos = Math.abs(posMod(x + 0.66 + gridStep * 0.5, gridStep) - gridStep * 0.5);
        const gridLineX = 1 - smoothstep(0.6 * unit, 1.8 * unit + 0.5 * px, gxPos);
        const gridLines = Math.max(gridLineX, gridLineY) * gridFade;
        const gridDots =
          (1 - smoothstep(1.8 * unit, 3.4 * unit + 0.5 * px, Math.hypot(gxPos, gyPos))) * gridFade;

        const inPlotX = smoothstep(-0.69, -0.66, x) * (1 - smoothstep(0.66, 0.7, x));
        const xAxis = xAxisBase * inPlotX * innerMask;
        const yAxis =
          (1 - smoothstep(0.8 * unit, 2.2 * unit + 0.5 * px, Math.abs(x + 0.66))) *
          inPlotY *
          innerMask;
        const axesMask = Math.max(xAxis, yAxis);

        const txPos = Math.abs(posMod(x + 0.66 + tickStep * 0.5, tickStep) - tickStep * 0.5);
        const xTicks =
          (1 - smoothstep(0.6 * unit, 1.6 * unit + 0.5 * px, txPos)) * xTickY * inPlotX * innerMask;
        const yTicks =
          yTickY * (1 - smoothstep(0, 0.022, Math.abs(x + 0.66))) * inPlotY * innerMask;
        const ticksMask = Math.max(xTicks, yTicks);

        const gWeight =
          gridLines * 0.1 + gridDots * 0.14 + axesMask * 0.18 + ticksMask * 0.14;
        if (gWeight > 0) {
          rgb[0] += 0.38 * gWeight;
          rgb[1] += 0.65 * gWeight;
          rgb[2] += 0.92 * gWeight;
        }

        // 4. Translucent under-curve oscilloscope area fill (smoothly feathered)
        if (x >= -0.68 && x <= 0.68 && y <= 0.53) {
          const curveY = -mainFn(clamp(x, -0.66, 0.66));
          if (y >= curveY - 3 * unit) {
            const inCurveX =
              smoothstep(-0.66 - 2 * unit, -0.62, x) *
              (1 - smoothstep(0.52, 0.66 + unit, x));
            const below =
              smoothstep(-2 * unit, 2 * unit, y - curveY) *
              (1 - smoothstep(0.5, 0.525, y)) *
              inCurveX *
              innerMask;
            if (below > 0) {
              const distBelow = clamp((y - curveY) / Math.max(0.52 - curveY, 0.05), 0, 1);
              const fi = Math.pow(1 - distBelow, 2.4) * below * 0.22;
              sampleCurveColor((x + 0.66) / 1.32, colFill);
              addGlow(rgb, colFill[0] * fi, colFill[1] * fi, colFill[2] * fi);
            }
          }
        }

        // 5. Secondary reference overlay traces
        const dSec2 = curveDist(SEC2_CURVE, x, y, false);
        const s2W = 6.0 * unit;
        if (dSec2 < s2W * 6) {
          const m = (1 - smoothstep(s2W * 0.5 - aa, s2W * 0.5 + aa, dSec2)) * innerMask;
          const gl = Math.exp(-Math.pow(dSec2 / (s2W * 2), 2)) * innerMask;
          const w = gl * 0.18 * 0.32 + m * 0.18;
          addGlow(rgb, 0.22 * w, 0.72 * w, 0.88 * w);
        }
        const dSec1 = curveDist(SEC1_CURVE, x, y, false);
        const s1W = 8.5 * unit;
        if (dSec1 < s1W * 6) {
          const m = (1 - smoothstep(s1W * 0.5 - aa, s1W * 0.5 + aa, dSec1)) * innerMask;
          const gl = Math.exp(-Math.pow(dSec1 / (s1W * 2), 2)) * innerMask;
          const w = gl * 0.34 * 0.32 + m * 0.34;
          addGlow(rgb, 0.16 * w, 0.78 * w, 0.82 * w);
        }

        // 6. Precision dashed crosshair guides from knee to X/Y axes
        const vGuide =
          vDash && vSpan > 0
            ? (1 - smoothstep(0.7 * unit, 2.0 * unit + 0.5 * px, Math.abs(x - KX))) *
              vSpan *
              innerMask
            : 0;
        const hDash = posMod(KX - x, dashPeriod) < dashPeriod * 0.52 ? 1 : 0;
        const hSpan =
          smoothstep(-0.67, -0.65, x) * (1 - smoothstep(KX - 0.07, KX - 0.05, x));
        const hGuide = hDash && hSpan > 0 ? hGuideY * hSpan * innerMask : 0;
        const xAnchor =
          (1 - smoothstep(2.5 * unit, 5.5 * unit + 0.5 * px, Math.hypot(x - KX, y - 0.52))) *
          innerMask;
        const yAnchor =
          (1 - smoothstep(2.5 * unit, 5.5 * unit + 0.5 * px, Math.hypot(x + 0.66, y - KY))) *
          innerMask;
        const gTot = (vGuide + hGuide) * 0.38 + (xAnchor + yAnchor) * 0.65;
        if (gTot > 0) addGlow(rgb, 0.45 * gTot, 0.92 * gTot, 0.94 * gTot);

        // 7. Primary luminous semiconductor curve (4-layer bloom + plasma filament)
        const [dMain, tMain] = curveDist(MAIN_CURVE, x, y, true);
        if (dMain < 180 * unit) {
          sampleCurveColor(tMain, colMain);
          const bWide = Math.exp(-Math.pow(dMain / (46 * unit), 2)) * innerMask;
          const bMid = Math.exp(-Math.pow(dMain / (16 * unit), 2)) * innerMask;
          const gw = bWide * 0.24 + bMid * 0.42;
          addGlow(rgb, colMain[0] * gw, colMain[1] * gw, colMain[2] * gw);

          if (dMain < strokeR + aa) {
            const sm = (1 - smoothstep(strokeR - aa, strokeR + aa, dMain)) * innerMask;
            const ism = 1 - sm;
            rgb[0] = rgb[0] * ism + colMain[0] * sm;
            rgb[1] = rgb[1] * ism + colMain[1] * sm;
            rgb[2] = rgb[2] * ism + colMain[2] * sm;

            const cm = (1 - smoothstep(coreR - aa, coreR + aa, dMain)) * innerMask * 0.58;
            if (cm > 0) {
              const icm = 1 - cm;
              rgb[0] = rgb[0] * icm + 0.85 * cm;
              rgb[1] = rgb[1] * icm + 0.99 * cm;
              rgb[2] = rgb[2] * icm + 1.0 * cm;
            }
          }
        }

        // 8. Jewel-like precision measurement node at knee point
        const rK = Math.hypot(x - KX, y - KY);
        if (rK < 220 * unit) {
          const kaWide = Math.exp(-Math.pow(rK / (64 * unit), 2)) * innerMask;
          const kaTight = Math.exp(-Math.pow(rK / (26 * unit), 2)) * innerMask;
          const kw = kaWide * 0.35 + kaTight * 0.55;
          addGlow(rgb, 0.22 * kw, 0.95 * kw, 0.92 * kw);

          const ringFill =
            (1 - smoothstep(ringR - 1.5 * unit, ringR + 1.5 * unit, rK)) * innerMask;
          if (ringFill > 0)
            addGlow(rgb, 0.18 * ringFill * 0.16, 0.88 * ringFill * 0.16, 0.92 * ringFill * 0.16);
          const ringMask =
            (1 - smoothstep(1.0 * unit, 2.5 * unit + 0.5 * px, Math.abs(rK - ringR))) * innerMask;
          if (ringMask > 0)
            addGlow(rgb, 0.78 * ringMask * 0.78, 0.99 * ringMask * 0.78, 1.0 * ringMask * 0.78);

          const dotMask = (1 - smoothstep(dotR - aa, dotR + aa, rK)) * innerMask;
          if (dotMask > 0) {
            const idm = 1 - dotMask;
            rgb[0] = rgb[0] * idm + 0.97 * dotMask;
            rgb[1] = rgb[1] * idm + 1.0 * dotMask;
            rgb[2] = rgb[2] * idm + 1.0 * dotMask;
          }
        }

        // 9. Ultra-subtle sapphire crystal glass reflection sheen (top-left)
        const sheenCurve = y + 0.52 + 0.24 * x - 0.18 * x * x;
        if (sheenCurve < 0.14) {
          const sm = (1 - smoothstep(-0.08, 0.14, sheenCurve)) * innerMask;
          const sg = clamp(0.85 - (y + 0.9) * 0.9, 0, 1);
          const sw = sm * sg * 0.055;
          rgb[0] += 0.78 * sw;
          rgb[1] += 0.9 * sw;
          rgb[2] += 1.0 * sw;
        }
      }

      // Subtle top bezel catchlight
      const tb = topBezelSheenBase * (1 - innerMask) * outerAlpha * 0.12;
      if (tb > 0) {
        rgb[0] += 0.45 * tb;
        rgb[1] += 0.7 * tb;
        rgb[2] += 0.98 * tb;
      }

      const idx = (yy * size + xx) * 4;
      buf[idx] = Math.round(clamp(rgb[0], 0, 1) * 255);
      buf[idx + 1] = Math.round(clamp(rgb[1], 0, 1) * 255);
      buf[idx + 2] = Math.round(clamp(rgb[2], 0, 1) * 255);
      buf[idx + 3] = Math.round(clamp(outerAlpha, 0, 1) * 255);
    }
  }
  return buf;
}

const MASTER_SIZE = 512;
let masterCache = null;

function downsampleArea(src, srcSize, dstSize) {
  const out = Buffer.alloc(dstSize * dstSize * 4);
  const scale = srcSize / dstSize;
  for (let dy = 0; dy < dstSize; dy++) {
    const sy0 = dy * scale;
    const sy1 = (dy + 1) * scale;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(srcSize - 1, Math.floor(sy1 - 1e-7));
    for (let dx = 0; dx < dstSize; dx++) {
      const sx0 = dx * scale;
      const sx1 = (dx + 1) * scale;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(srcSize - 1, Math.floor(sx1 - 1e-7));
      let r = 0, g = 0, b = 0, a = 0, wSum = 0;
      for (let sy = iy0; sy <= iy1; sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        const rowOff = sy * srcSize * 4;
        for (let sx = ix0; sx <= ix1; sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          const w = wx * wy;
          const si = rowOff + sx * 4;
          const sa = src[si + 3] * w;
          r += src[si] * sa;
          g += src[si + 1] * sa;
          b += src[si + 2] * sa;
          a += sa;
          wSum += w;
        }
      }
      const di = (dy * dstSize + dx) * 4;
      if (a > 0 && wSum > 0) {
        out[di] = Math.round(r / a);
        out[di + 1] = Math.round(g / a);
        out[di + 2] = Math.round(b / a);
        out[di + 3] = Math.round(a / wSum);
      }
    }
  }
  return out;
}

function draw(size) {
  if (size > MASTER_SIZE) return renderBuffer(size);
  if (!masterCache) masterCache = renderBuffer(MASTER_SIZE);
  if (size === MASTER_SIZE) return Buffer.from(masterCache);
  return downsampleArea(masterCache, MASTER_SIZE, size);
}

let crcTable;
function crc32(data) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of data) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, body) {
  const typeBytes = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBytes, body])));
  return Buffer.concat([length, typeBytes, body, checksum]);
}

function png(size) {
  const pixels = draw(size);
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let row = 0; row < size; row++)
    pixels.copy(raw, row * (size * 4 + 1) + 1, row * size * 4, (row + 1) * size * 4);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function icon(frames) {
  const count = frames.length;
  const header = Buffer.alloc(6 + 16 * count);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  let offset = header.length;
  for (let n = 0; n < count; n++) {
    const { size, bytes } = frames[n];
    const i = 6 + n * 16;
    header[i] = size === 256 ? 0 : size;
    header[i + 1] = size === 256 ? 0 : size;
    header[i + 2] = 0;
    header[i + 3] = 0;
    header.writeUInt16LE(1, i + 4);
    header.writeUInt16LE(32, i + 6);
    header.writeUInt32LE(bytes.length, i + 8);
    header.writeUInt32LE(offset, i + 12);
    offset += bytes.length;
  }
  return Buffer.concat([header, ...frames.map((frame) => frame.bytes)]);
}

function build() {
  const buildDir = path.join(root, 'build');
  fs.mkdirSync(buildDir, { recursive: true });
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const frames = sizes.map((size) => ({ size, bytes: png(size) }));
  const nativeIcon = path.join(buildDir, 'icon.ico');
  fs.writeFileSync(nativeIcon, icon(frames));
  fs.writeFileSync(path.join(buildDir, 'icon.png'), frames[frames.length - 1].bytes);
  // Prevent releasing a shell when the embedded Windows icon was not generated.
  if (fs.statSync(nativeIcon).size < 2048) throw Error('Generated Windows icon is unexpectedly small');
  const density = [
    ['mdpi', 48],
    ['hdpi', 72],
    ['xhdpi', 96],
    ['xxhdpi', 144],
    ['xxxhdpi', 192]
  ];
  for (const [name, size] of density) {
    const dest = path.join(root, 'android', 'app', 'src', 'main', 'res', 'mipmap-' + name);
    fs.mkdirSync(dest, { recursive: true });
    const bytes = png(size);
    fs.writeFileSync(path.join(dest, 'ic_launcher.png'), bytes);
    fs.writeFileSync(path.join(dest, 'ic_launcher_round.png'), bytes);
  }
  process.stdout.write(
    'Generated DK Test Studio native icons: multi-resolution .ico, Electron .png, Android mipmap launcher assets\n'
  );
  return { frames: sizes, densities: density.map(([name]) => name) };
}

if (require.main === module) build();
module.exports = { build, png, icon };
