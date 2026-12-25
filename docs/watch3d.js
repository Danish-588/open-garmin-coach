/**
 * open-garmin-coach — Real-Time 3D Garmin Forerunner 965 (WebGL / Three.js)
 *
 * Sculpted high-resolution Forerunner 965:
 * - Chamfered brushed titanium bezel + engraved bezel legends & chapter ticks
 * - Razor-sharp 1024x1024 live AMOLED canvas screen + non-intersecting Gorilla Glass DX sheen
 * - Tapered ergonomic lugs (ExtrudeGeometry), sleek pill START/STOP button with subtle accent collar
 * - Smooth continuous curved dual-tone fluoroelastomer sport strap + rear Elevate HR sensor pod
 * - Scroll-choreographed poses + interactive 360-degree drag-to-spin
 */

import * as THREE from "./vendor/three.module.min.js";
import { RoomEnvironment } from "./vendor/RoomEnvironment.js";

const AMOLED_SIZE = 1024;

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function createBezelTexture() {
  const size = 1024;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");

  // Brushed dark titanium radial sheen
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, "#191c22");
  grad.addColorStop(0.55, "#2c323d");
  grad.addColorStop(0.84, "#3b4250");
  grad.addColorStop(1, "#1e222a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine radial brushed metal micro-rings
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  ctx.lineWidth = 1;
  for (let r = size * 0.36; r < size * 0.495; r += 2.2) {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = "rgba(232, 238, 248, 0.58)";
  ctx.font = "600 17px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const labels = [
    { text: "START · STOP", angle: -Math.PI / 6.1 },
    { text: "BACK", angle: Math.PI / 5.5 },
    { text: "LIGHT", angle: -Math.PI + Math.PI / 5.5 },
    { text: "UP", angle: Math.PI },
    { text: "DOWN", angle: Math.PI - Math.PI / 5.5 },
  ];

  labels.forEach(({ text, angle }) => {
    ctx.save();
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillText(text, 0, -size * 0.436);
    ctx.restore();
  });

  // 60-tick chapter ring
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const isMajor = i % 5 === 0;
    ctx.save();
    ctx.rotate(a);
    ctx.strokeStyle = isMajor ? "rgba(235,241,250,0.48)" : "rgba(205,213,225,0.18)";
    ctx.lineWidth = isMajor ? 2.4 : 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.382);
    ctx.lineTo(0, -size * (isMajor ? 0.398 : 0.391));
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function drawAmoledScreen(ctx, mode, customWorkout) {
  const S = AMOLED_SIZE;
  const cx = S / 2;
  const cy = S / 2;

  ctx.clearRect(0, 0, S, S);
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, S * 0.5);
  bg.addColorStop(0, "#0b111c");
  bg.addColorStop(0.72, "#04060a");
  bg.addColorStop(1, "#010204");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.5, 0, Math.PI * 2);
  ctx.fill();

  // Subtle Garmin wordmark
  ctx.fillStyle = "rgba(255,255,255,0.38)";
  ctx.font = "700 22px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("GARMIN", cx, S - 70);

  if (customWorkout) {
    const accent = customWorkout.accent || "#f59e0b";
    ctx.lineWidth = 28;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.11)";
    ctx.beginPath();
    ctx.arc(cx, cy, 415, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    ctx.strokeStyle = "#3b9eff";
    ctx.beginPath();
    ctx.arc(cx, cy, 415, Math.PI * 1.15, Math.PI * 1.46);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 415, Math.PI * 1.49, Math.PI * 1.82);
    ctx.stroke();

    const ptrA = Math.PI * 1.62;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ptrA) * 415, cy + Math.sin(ptrA) * 415, 16, 0, Math.PI * 2);
    ctx.fill();

    drawRoundedRect(ctx, cx - 175, 195, 350, 54, 27);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.font = "700 26px 'JetBrains Mono', monospace";
    ctx.fillText((customWorkout.badge || "WORKOUT").slice(0, 18), cx, 231);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 162px 'JetBrains Mono', monospace";
    ctx.fillText(customWorkout.duration || "46:00", cx, 445);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 66px 'JetBrains Mono', monospace";
    ctx.fillText(customWorkout.pace || "4:35 /km", cx, 555);

    ctx.fillStyle = "#ffffff";
    ctx.font = "600 36px Inter, system-ui, sans-serif";
    ctx.fillText((customWorkout.title || "Threshold Cruise").slice(0, 28), cx, 660);

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "500 28px 'JetBrains Mono', monospace";
    ctx.fillText((customWorkout.meta || "Synced to Watch").slice(0, 32), cx, 725);
    return;
  }

  if (mode === 0) {
    // Beat 0 — Morning Readiness & VO2max
    ctx.lineWidth = 22;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.arc(cx, cy, 430, Math.PI * 0.78, Math.PI * 2.22);
    ctx.stroke();

    const grad = ctx.createLinearGradient(120, 200, 900, 700);
    grad.addColorStop(0, "#14b8a6");
    grad.addColorStop(0.55, "#3b9eff");
    grad.addColorStop(1, "#f59e0b");
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 430, Math.PI * 0.78, Math.PI * 1.98);
    ctx.stroke();

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "600 28px 'JetBrains Mono', monospace";
    ctx.fillText("TRAINING READINESS", cx, 235);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 184px 'JetBrains Mono', monospace";
    ctx.fillText("86", cx, 435);

    drawRoundedRect(ctx, cx - 150, 470, 300, 56, 28);
    ctx.fillStyle = "rgba(20, 184, 166, 0.22)";
    ctx.fill();
    ctx.fillStyle = "#2dd4bf";
    ctx.font = "700 28px Inter, system-ui, sans-serif";
    ctx.fillText("PRIME TO TRAIN", cx, 507);

    const stats = [
      { x: cx - 215, label: "VO2 MAX", val: "54", color: "#3b9eff" },
      { x: cx, label: "HRV", val: "68 ms", color: "#2dd4bf" },
      { x: cx + 215, label: "RHR", val: "47", color: "#f59e0b" },
    ];
    stats.forEach((s) => {
      ctx.fillStyle = "rgba(255,255,255,0.52)";
      ctx.font = "600 22px 'JetBrains Mono', monospace";
      ctx.fillText(s.label, s.x, 635);
      ctx.fillStyle = s.color;
      ctx.font = "700 44px 'JetBrains Mono', monospace";
      ctx.fillText(s.val, s.x, 692);
    });

    ctx.fillStyle = "rgba(255,255,255,0.68)";
    ctx.font = "500 26px Inter, system-ui, sans-serif";
    ctx.fillText("Today · 4×6m Threshold Cruise", cx, 795);
  } else if (mode === 1) {
    // Beat 1 — Weekly Calendar Synced on Watch
    ctx.fillStyle = "#3b9eff";
    ctx.font = "700 28px 'JetBrains Mono', monospace";
    ctx.fillText("MY GARMIN WEEK", cx, 195);

    ctx.fillStyle = "#ffffff";
    ctx.font = "600 34px Inter, system-ui, sans-serif";
    ctx.fillText("4 Runs · 52 km Planned", cx, 250);

    const rows = [
      { day: "TUE", name: "4×6m Threshold", dur: "48m", dot: "#f59e0b", y: 345 },
      { day: "THU", name: "Easy + Strides", dur: "40m", dot: "#14b8a6", y: 455 },
      { day: "SAT", name: "VO2max 6×3m", dur: "52m", dot: "#f87171", y: 565 },
      { day: "SUN", name: "Long Aerobic", dur: "1h45", dot: "#3b9eff", y: 675 },
    ];

    rows.forEach((r) => {
      drawRoundedRect(ctx, 145, r.y - 44, S - 290, 86, 22);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fill();

      ctx.fillStyle = r.dot;
      ctx.beginPath();
      ctx.arc(195, r.y, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = "700 26px 'JetBrains Mono', monospace";
      ctx.fillText(r.day, 228, r.y + 9);

      ctx.fillStyle = "#ffffff";
      ctx.font = "600 32px Inter, system-ui, sans-serif";
      ctx.fillText(r.name, 325, r.y + 10);

      ctx.textAlign = "right";
      ctx.fillStyle = "#93c5fd";
      ctx.font = "600 28px 'JetBrains Mono', monospace";
      ctx.fillText(r.dur, S - 175, r.y + 9);
      ctx.textAlign = "center";
    });

    ctx.fillStyle = "#2dd4bf";
    ctx.font = "600 26px Inter, system-ui, sans-serif";
    ctx.fillText("✓ Synced to Calendar", cx, 805);
  } else if (mode === 2) {
    // Beat 2 — Active Interval Step
    ctx.lineWidth = 34;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.arc(cx, cy, 412, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    ctx.strokeStyle = "#3b9eff";
    ctx.beginPath();
    ctx.arc(cx, cy, 412, Math.PI * 1.12, Math.PI * 1.36);
    ctx.stroke();

    ctx.strokeStyle = "#10b981";
    ctx.beginPath();
    ctx.arc(cx, cy, 412, Math.PI * 1.39, Math.PI * 1.63);
    ctx.stroke();

    ctx.strokeStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(cx, cy, 412, Math.PI * 1.66, Math.PI * 1.88);
    ctx.stroke();

    const a = Math.PI * 1.54;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 412, cy + Math.sin(a) * 412, 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f59e0b";
    ctx.font = "700 30px 'JetBrains Mono', monospace";
    ctx.fillText("REP 3 OF 4 · THRESHOLD", cx, 255);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 186px 'JetBrains Mono', monospace";
    ctx.fillText("06:00", cx, 468);

    ctx.fillStyle = "#10b981";
    ctx.font = "700 84px 'JetBrains Mono', monospace";
    ctx.fillText("4:35 /km", cx, 595);

    ctx.fillStyle = "#f87171";
    ctx.font = "600 36px 'JetBrains Mono', monospace";
    ctx.fillText("♥ 168 bpm", cx - 150, 705);
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = "500 32px Inter, system-ui, sans-serif";
    ctx.fillText("Next: 60s Jog", cx + 150, 705);
  } else {
    // Beat 3 — Race-Day Negative Split & Fueling
    ctx.lineWidth = 24;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.arc(cx, cy, 425, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#3b9eff";
    ctx.beginPath();
    ctx.arc(cx, cy, 425, -Math.PI / 2, -Math.PI / 2 + Math.PI * 1.38);
    ctx.stroke();

    ctx.fillStyle = "#93c5fd";
    ctx.font = "700 28px 'JetBrains Mono', monospace";
    ctx.fillText("RACE DAY · NEGATIVE SPLIT", cx, 235);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 132px 'JetBrains Mono', monospace";
    ctx.fillText("3:29:42", cx, 415);

    ctx.fillStyle = "#2dd4bf";
    ctx.font = "700 44px 'JetBrains Mono', monospace";
    ctx.fillText("-0:18 AHEAD", cx, 505);

    drawRoundedRect(ctx, 185, 565, S - 370, 128, 28);
    ctx.fillStyle = "rgba(245, 158, 11, 0.18)";
    ctx.fill();
    ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#fbbf24";
    ctx.font = "700 28px 'JetBrains Mono', monospace";
    ctx.fillText("NEXT GEL IN 04:00", cx, 618);
    ctx.fillStyle = "#ffffff";
    ctx.font = "500 30px Inter, system-ui, sans-serif";
    ctx.fillText("25–30g carbs + water", cx, 666);

    ctx.fillStyle = "rgba(255,255,255,0.62)";
    ctx.font = "600 28px 'JetBrains Mono', monospace";
    ctx.fillText("KM 30 · 4:57 /km", cx, 785);
  }
}

/** Build a smooth, organically curved silicone watch strap band via ExtrudeGeometry. */
function buildSmoothStrap(direction, strapOuterMat, strapInnerMat, darkMat) {
  const group = new THREE.Group();

  // Build side profile along Y (length) and Z (curve depth) in 2D shape, then extrude across X (strap width)
  const ptsOuter = [];
  const ptsInner = [];
  const steps = 28;
  const thickness = 0.095;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * 1.18;
    const r = 1.48;
    const y = direction * (0.98 + Math.sin(angle) * r);
    const z = -0.04 - (1 - Math.cos(angle)) * r;
    const ny = direction * Math.sin(angle);
    const nz = Math.cos(angle);
    ptsOuter.push(new THREE.Vector2(y + ny * (thickness * 0.5), z + nz * (thickness * 0.5)));
    ptsInner.push(new THREE.Vector2(y - ny * (thickness * 0.5), z - nz * (thickness * 0.5)));
  }

  const shape = new THREE.Shape();
  shape.moveTo(ptsOuter[0].x, ptsOuter[0].y);
  for (let i = 1; i < ptsOuter.length; i++) shape.lineTo(ptsOuter[i].x, ptsOuter[i].y);
  for (let i = ptsInner.length - 1; i >= 0; i--) shape.lineTo(ptsInner[i].x, ptsInner[i].y);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.022,
    bevelSegments: 4,
    curveSegments: 16,
  });
  // Rotate so extruded width runs along X, profile Y->Y, profile Z->Z
  extrudeGeo.translate(0, 0, -0.36);
  extrudeGeo.rotateY(Math.PI / 2);
  // Flip X/Z back cleanly: build direct custom mapping so Y stays Y and Z stays Z
  // Easier: transform vertices explicitly from (u=y, v=z, w=x) -> (x=w, y=u, z=v)
  const pos = extrudeGeo.attributes.position;
  // Reset and compute from unrotated ExtrudeGeometry
  const cleanGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.022,
    bevelSegments: 4,
  });
  const p = cleanGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i); // Y
    const v = p.getY(i); // Z
    const w = p.getZ(i) - 0.36; // centered X
    // Subtle taper from lug (0.76) toward strap end (0.66)
    const distNorm = Math.min(1, Math.max(0, (Math.abs(u) - 0.98) / 1.4));
    const taper = 1 - distNorm * 0.12;
    p.setXYZ(i, w * taper, u, v);
  }
  cleanGeo.computeVertexNormals();

  const strapMesh = new THREE.Mesh(cleanGeo, strapOuterMat);
  group.add(strapMesh);

  // Subtle Forerunner 965 center perforation accent dots along strap
  for (let i = 4; i <= 11; i++) {
    const t = i / 14;
    const angle = t * 1.18;
    const y = direction * (0.98 + Math.sin(angle) * 1.48);
    const z = -0.04 - (1 - Math.cos(angle)) * 1.48;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.036, 0.12), strapInnerMat);
    slot.position.set(0, y, z);
    slot.rotation.x = direction * angle;
    group.add(slot);
  }

  // Smooth rounded keeper loop on upper band
  if (direction > 0) {
    const kAngle = 0.56;
    const ky = 0.98 + Math.sin(kAngle) * 1.48;
    const kz = -0.04 - (1 - Math.cos(kAngle)) * 1.48;
    const keeper = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.17, 0.18), darkMat);
    keeper.position.set(0, ky, kz);
    keeper.rotation.x = kAngle;
    group.add(keeper);
  }

  return group;
}

/** Build sleek tapered Garmin Forerunner lugs hugging the strap smoothly. */
function buildSculptedLugs(mat) {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.52, 0.72);
  shape.quadraticCurveTo(-0.50, 1.18, -0.42, 1.30);
  shape.lineTo(-0.36, 1.30);
  shape.lineTo(-0.36, 0.84);
  shape.closePath();

  const lugGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  lugGeo.translate(0, 0, -0.15);

  [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ].forEach(([sx, sy]) => {
    const lug = new THREE.Mesh(lugGeo, mat);
    lug.scale.set(sx, sy, 1);
    group.add(lug);
  });

  return group;
}

function buildForerunner965(bezelTex, screenTex) {
  const root = new THREE.Group();

  const titaniumMat = new THREE.MeshPhysicalMaterial({
    color: 0x3e4450,
    metalness: 0.88,
    roughness: 0.24,
    clearcoat: 0.28,
    clearcoatRoughness: 0.3,
  });

  const bezelTopMat = new THREE.MeshPhysicalMaterial({
    map: bezelTex,
    metalness: 0.8,
    roughness: 0.28,
    clearcoat: 0.3,
    clearcoatRoughness: 0.3,
  });

  const darkPolymerMat = new THREE.MeshStandardMaterial({
    color: 0x171a21,
    metalness: 0.14,
    roughness: 0.52,
  });

  const strapOuterMat = new THREE.MeshStandardMaterial({
    color: 0x1e222b,
    metalness: 0.05,
    roughness: 0.68,
  });

  const strapInnerMat = new THREE.MeshStandardMaterial({
    color: 0x333a47,
    metalness: 0.05,
    roughness: 0.72,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.45,
    roughness: 0.32,
  });

  // Non-intersecting clearcoat glass reflection sheen (NEVER obscures the AMOLED screen!)
  const glassSheenMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.08,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
  });

  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });

  // 1. Sculpted Polymer Case Body
  const caseGeo = new THREE.CylinderGeometry(1.06, 1.00, 0.34, 80);
  caseGeo.rotateX(Math.PI / 2);
  const caseMesh = new THREE.Mesh(caseGeo, darkPolymerMat);
  caseMesh.position.z = -0.02;
  root.add(caseMesh);

  // Tapered case back
  const backGeo = new THREE.CylinderGeometry(1.00, 0.76, 0.14, 72);
  backGeo.rotateX(Math.PI / 2);
  const backMesh = new THREE.Mesh(backGeo, darkPolymerMat);
  backMesh.position.z = -0.24;
  root.add(backMesh);

  // Rear Elevate Optical HR Sensor Pod
  const sensorPod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.30, 0.05, 48).rotateX(Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0x0b0d12, metalness: 0.2, roughness: 0.12, clearcoat: 1 })
  );
  sensorPod.position.z = -0.32;
  root.add(sensorPod);

  const ledMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  [-0.11, 0, 0.11].forEach((offset) => {
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), ledMat);
    led.position.set(offset, 0, -0.35);
    root.add(led);
  });

  // 2. Chamfered Brushed Titanium Bezel
  const bezelProfile = [
    new THREE.Vector2(0.87, 0.0),
    new THREE.Vector2(1.085, 0.0),
    new THREE.Vector2(1.085, 0.12),
    new THREE.Vector2(1.035, 0.18),
    new THREE.Vector2(0.885, 0.18),
    new THREE.Vector2(0.865, 0.12),
  ];
  const bezelLathe = new THREE.LatheGeometry(bezelProfile, 96);
  bezelLathe.rotateX(Math.PI / 2);
  const bezelMesh = new THREE.Mesh(bezelLathe, titaniumMat);
  bezelMesh.position.z = 0.11;
  root.add(bezelMesh);

  const bezelFace = new THREE.Mesh(new THREE.RingGeometry(0.882, 1.042, 96), bezelTopMat);
  bezelFace.position.z = 0.292;
  root.add(bezelFace);

  // 3. Razor-Sharp Recessed AMOLED Display Disc (z = 0.285, strictly behind glass at 0.302+)
  const screenMesh = new THREE.Mesh(new THREE.CircleGeometry(0.885, 96), screenMat);
  screenMesh.position.z = 0.285;
  root.add(screenMesh);

  // 4. Gently Domed Gorilla Glass DX Sheen (strictly in front of screen: rim at z=0.296, apex at z=0.332)
  const glassR = 4.6;
  const glassTheta = Math.asin(0.885 / glassR);
  const glassGeo = new THREE.SphereGeometry(glassR, 64, 24, 0, Math.PI * 2, 0, glassTheta);
  glassGeo.rotateX(Math.PI / 2);
  const glassMesh = new THREE.Mesh(glassGeo, glassSheenMat);
  // At rim, z = centerZ + glassR * cos(glassTheta) = 0.296 -> centerZ = 0.296 - glassR * cos(glassTheta)
  glassMesh.position.z = 0.296 - glassR * Math.cos(glassTheta);
  root.add(glassMesh);

  // 5. Sleek Tapered Lugs
  root.add(buildSculptedLugs(darkPolymerMat));

  // 6. Five Low-Profile Machined Titanium Buttons
  // Sleek rounded pill START/STOP button at 2 o'clock with subtle 1mm accent collar
  const startGroup = new THREE.Group();
  const startAngle = 0.54;
  startGroup.position.set(Math.cos(startAngle) * 1.075, Math.sin(startAngle) * 1.075, 0.04);
  startGroup.rotation.z = startAngle;

  const startCollar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.042, 0.14, 8, 16),
    accentMat
  );
  startCollar.position.x = 0.015;
  startGroup.add(startCollar);

  const startCap = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.045, 0.16, 8, 16),
    titaniumMat
  );
  startCap.position.x = 0.055;
  startGroup.add(startCap);
  root.add(startGroup);

  // Four slim round titanium pushers
  const roundAngles = [-0.56, Math.PI - 0.54, Math.PI, Math.PI + 0.56];
  roundAngles.forEach((ang) => {
    const btnGroup = new THREE.Group();
    btnGroup.position.set(Math.cos(ang) * 1.075, Math.sin(ang) * 1.075, 0.03);
    btnGroup.rotation.z = ang;

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.07, 24).rotateZ(Math.PI / 2),
      darkPolymerMat
    );
    btnGroup.add(stem);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.072, 0.055, 28).rotateZ(Math.PI / 2),
      titaniumMat
    );
    cap.position.x = 0.04;
    btnGroup.add(cap);
    root.add(btnGroup);
  });

  // 7. Smooth Curved Silicone Sport Strap
  root.add(buildSmoothStrap(1, strapOuterMat, strapInnerMat, darkPolymerMat));
  root.add(buildSmoothStrap(-1, strapOuterMat, strapInnerMat, darkPolymerMat));

  return root;
}

/**
 * Mount the interactive scroll-choreographed 3D Garmin Forerunner 965.
 */
export function initWatch3D(canvas, scrollSectionEl, onBeatChange) {
  if (!canvas) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch (err) {
    console.warn("WebGL unavailable:", err);
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0, 0, 7.6);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
  keyLight.position.set(3.5, 4.5, 5.5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
  rimLight.position.set(-4.5, 2.0, -2.5);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0xfffbeb, 0.65);
  fillLight.position.set(0, -3.5, 3.0);
  scene.add(fillLight);

  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = AMOLED_SIZE;
  screenCanvas.height = AMOLED_SIZE;
  const screenCtx = screenCanvas.getContext("2d");
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = 8;

  const bezelTex = createBezelTexture();
  const watch = buildForerunner965(bezelTex, screenTex);
  scene.add(watch);

  let currentBeat = 0;
  let customWorkout = null;
  let scrollProgress = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let userYaw = 0;
  let userPitch = 0;
  let targetYaw = 0;
  let targetPitch = 0;

  function redrawScreen() {
    drawAmoledScreen(screenCtx, currentBeat, customWorkout);
    screenTex.needsUpdate = true;
  }
  redrawScreen();

  // Poses pulled back cleanly so the entire watch + curved strap frame gracefully inside the card
  const poses = [
    { rx: 0.12, ry: -0.34, rz: -0.05, z: 7.45, y: 0.02 },  // Beat 0: Hero 3/4 view
    { rx: 0.22, ry: 0.42, rz: 0.06, z: 7.1, y: 0.0 },      // Beat 1: Titanium bezel & Calendar
    { rx: 0.04, ry: -0.12, rz: 0.0, z: 6.45, y: 0.02 },    // Beat 2: Close-up AMOLED Interval
    { rx: 0.24, ry: 0.32, rz: -0.05, z: 7.25, y: 0.0 },    // Beat 3: Race-Day Negative Split
  ];

  function computeScrollProgress() {
    if (!scrollSectionEl) return;
    const rect = scrollSectionEl.getBoundingClientRect();
    const totalScrollable = Math.max(1, scrollSectionEl.offsetHeight - window.innerHeight);
    const p = Math.min(1, Math.max(0, -rect.top / totalScrollable));
    scrollProgress = p;

    const beat = Math.min(3, Math.floor(p * 3.999));
    if (beat !== currentBeat) {
      currentBeat = beat;
      customWorkout = null;
      redrawScreen();
      if (typeof onBeatChange === "function") onBeatChange(beat);
    }
  }

  function resize() {
    const parent = canvas.parentElement;
    if (!parent) return;
    const w = Math.max(260, parent.clientWidth);
    const h = Math.max(320, parent.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  canvas.addEventListener("pointerdown", (e) => {
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    targetYaw += dx * 0.011;
    targetPitch = Math.max(-0.85, Math.min(0.85, targetPitch + dy * 0.009));
  });

  const endDrag = () => { isDragging = false; };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  window.addEventListener("scroll", computeScrollProgress, { passive: true });
  window.addEventListener("resize", resize);
  resize();
  computeScrollProgress();

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();

    if (!isDragging) {
      targetYaw *= 0.985;
      targetPitch *= 0.985;
    }
    userYaw += (targetYaw - userYaw) * 0.12;
    userPitch += (targetPitch - userPitch) * 0.12;

    const scaled = scrollProgress * (poses.length - 1);
    const idx = Math.min(poses.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    const smooth = frac * frac * (3 - 2 * frac);
    const a = poses[idx];
    const b = poses[idx + 1];

    const goalRx = a.rx + (b.rx - a.rx) * smooth + userPitch + Math.sin(t * 0.9) * 0.022;
    const goalRy = a.ry + (b.ry - a.ry) * smooth + userYaw + Math.cos(t * 0.7) * 0.032;
    const goalRz = a.rz + (b.rz - a.rz) * smooth;
    const goalZ = a.z + (b.z - a.z) * smooth;
    const goalY = a.y + (b.y - a.y) * smooth + Math.sin(t * 1.4) * 0.03;

    watch.rotation.x += (goalRx - watch.rotation.x) * 0.09;
    watch.rotation.y += (goalRy - watch.rotation.y) * 0.09;
    watch.rotation.z += (goalRz - watch.rotation.z) * 0.09;
    watch.position.y += (goalY - watch.position.y) * 0.09;
    camera.position.z += (goalZ - camera.position.z) * 0.09;

    renderer.render(scene, camera);
  }
  animate();

  return {
    setBeat(index) {
      currentBeat = Math.max(0, Math.min(3, index));
      scrollProgress = currentBeat / (poses.length - 1);
      customWorkout = null;
      redrawScreen();
    },
    setWorkout(preview) {
      customWorkout = preview;
      redrawScreen();
    },
  };
}
