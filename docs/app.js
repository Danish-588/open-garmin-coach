/* open-garmin-coach multi-page web engine (Home · Workouts · Learn)
 * Exports PHILOSOPHIES, DISTANCES, calculateZones, generateSampleWeek,
 * and buildBulkPayload for CI validation against make_payload().
 */
(() => {
  "use strict";

  const PHILOSOPHIES = {
    daniels: {
      id: "daniels",
      name: "Jack Daniels (VDOT)",
      bestFor: "Data driven runners (5K to Marathon)",
      dist: [78, 10, 12],
      suggested: ["5–6 days/wk", "2 quality + 1 long", "Long: 25–30% weekly"],
      summary: "Structured E, M, T, I, and R paces calibrated to your current race fitness.",
      points: [
        "Every training pace maps to a specific physiological adaptation across aerobic, threshold, and VO2max systems.",
        "Uses cruise intervals such as 4x6 min at threshold pace with brief 60s rests to accumulate volume safely.",
        "Adjusts paces upward only after proving fitness in a race or time trial.",
      ],
      signature: "4x6 min at Threshold (60s jog rest) · 10m Warmup & Cooldown",
    },
    pfitzinger: {
      id: "pfitzinger",
      name: "Pete Pfitzinger",
      bestFor: "Experienced half & marathoners seeking aerobic depth",
      dist: [74, 16, 10],
      suggested: ["5–7 days/wk", "1 medium-long + 1 quality", "Long: 90–150 min"],
      summary: "High aerobic volume anchored by midweek medium long runs and marathon pace finishes.",
      points: [
        "Builds deep fatigue resistance through steady 16 to 22 km midweek aerobic runs.",
        "Pairs lactate threshold tempo runs with progressive long runs finishing at goal marathon pace.",
        "Structured mesocycles progress cleanly from endurance to race specific sharpening.",
      ],
      signature: "Long Run with final 25% at Marathon Pace",
    },
    higdon: {
      id: "higdon",
      name: "Hal Higdon",
      bestFor: "First time racers & busy schedules",
      dist: [85, 10, 5],
      suggested: ["3–4 days/wk", "1–2 cross-train days", "Step-back every 3rd wk"],
      summary: "Accessible, low stress weekly progression built around consistent easy mileage.",
      points: [
        "Prioritizes arriving healthy at the start line over complex interval prescriptions.",
        "Gradual weekend long run build with regular step back recovery weeks.",
        "Pairs naturally with one or two cross training or strength days each week.",
      ],
      signature: "Steady conversational weekend long run + 3 easy midweek runs",
    },
    polarized: {
      id: "polarized",
      name: "80/20 Polarized",
      bestFor: "Runners who plateau from running moderate every day",
      dist: [80, 4, 16],
      suggested: ["4–6 days/wk", "2 crisp hard days", "80% strict Zone 2"],
      summary: "80% truly easy aerobic volume paired with 20% crisp high intensity work.",
      points: [
        "Eliminates the gray zone where runs are too fast to recover from and too slow to sharpen speed.",
        "Keeps legs genuinely fresh for high quality VO2max and threshold sessions.",
        "Backed by elite endurance intensity distribution research across running, cycling, and skiing.",
      ],
      signature: "5x3 min at 5K effort (2m easy jog) surrounded by Zone 2 easy days",
    },
    hansons: {
      id: "hansons",
      name: "Hansons Method",
      bestFor: "Marathoners who prefer shorter long runs & steady rhythm",
      dist: [72, 18, 10],
      suggested: ["6 days/wk", "Speed + MP Tempo + Long", "Long capped at 26 km"],
      summary: "Cumulative fatigue with consistent weekly tempo work and capped long runs.",
      points: [
        "Teaches your legs to hold marathon pace on tired legs rather than relying on 3+ hour long runs.",
        "Caps long runs around 2.5 hours or 26 km to lower recovery cost and injury risk.",
        "Dedicated weekly goal pace tempo locks in race rhythm and fueling habits.",
      ],
      signature: "10 to 13 km steady Marathon Pace Tempo inside a 6 day rhythm",
    },
    norwegian: {
      id: "norwegian",
      name: "Norwegian Singles",
      bestFor: "High consistency runners maximizing threshold volume",
      dist: [75, 22, 3],
      suggested: ["6–7 days/wk", "2–3 sub-threshold days", "Short 60s float rests"],
      summary: "Controlled subthreshold repeats that deliver huge aerobic stimulus with low fatigue.",
      points: [
        "Replaces all out track sessions with controlled threshold reps slightly slower than one hour race pace.",
        "Short 60 second rests keep heart rate and lactate steady without spiking recovery needs.",
        "Allows two to three quality sessions per week while feeling surprisingly fresh.",
      ],
      signature: "5x6 min at Subthreshold (60s float) · Strictly controlled",
    },
    trail: {
      id: "trail",
      name: "Trail & Ultra",
      bestFor: "Hilly races, 50K+ ultras, and effort based runners",
      dist: [82, 12, 6],
      suggested: ["4–6 days/wk", "Back-to-back weekend runs", "Effort / HR on climbs"],
      summary: "Time on feet endurance, sustained uphill strength, and heart rate effort pacing.",
      points: [
        "Prescribes workouts by duration and heart rate effort rather than flat road pace.",
        "Uses sustained uphill climbs and power hiking to build durable eccentric leg strength.",
        "Rehearses nutrition (60g+ carbs/hr), hydration, and gear on long weekend outings.",
      ],
      signature: "6x3 min Sustained Uphill Climbs (jog down) + Weekend endurance",
    },
  };

  const DISTANCES = {
    "5k": { label: "5K", km: 5.0, defaultTime: "22:30" },
    "10k": { label: "10K", km: 10.0, defaultTime: "46:30" },
    half: { label: "Half Marathon", km: 21.0975, defaultTime: "1:42:00" },
    marathon: { label: "Marathon", km: 42.195, defaultTime: "3:35:00" },
    "50k": { label: "50K Ultra", km: 50.0, defaultTime: "5:15:00" },
  };

  const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  function parseTimeToSec(str) {
    const parts = String(str || "").trim().split(":").map(Number);
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }

  function formatDurationHMS(sec) {
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function formatPace(minPerKm, unit = "km") {
    const val = unit === "mi" ? minPerKm * 1.60934 : minPerKm;
    const totalSec = Math.round(val * 60);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, "0")}/${unit}`;
  }

  function computeVDOT(distanceKm, timeSec) {
    const tMin = timeSec / 60;
    const v = (distanceKm * 1000) / tMin; // m/min
    const vo2 = -4.6 + 0.182258 * v + 0.000104 * v * v;
    const pct =
      0.8 +
      0.1894393 * Math.exp(-0.012778 * tMin) +
      0.2989558 * Math.exp(-0.1932605 * tMin);
    return +(vo2 / pct).toFixed(1);
  }

  function calculateZones({ distanceKey = "half", inputMode = "goal", inputValue = "1:42:00", unit = "km", maxHr = null, restingHr = null }) {
    const dist = DISTANCES[distanceKey] || DISTANCES.half;
    let tSec = parseTimeToSec(inputValue);
    if (!tSec || tSec < 300) {
      tSec = parseTimeToSec(dist.defaultTime);
    }
    const basePaceKm = tSec / 60 / dist.km;
    const pace10k = basePaceKm * Math.pow(10.0 / dist.km, 0.06);
    const vdot = computeVDOT(dist.km, tSec);

    const easyFast = +(pace10k * 1.18).toFixed(2);
    const easySlow = +(pace10k * 1.28).toFixed(2);
    const marathonFast = +(pace10k * 1.06).toFixed(2);
    const marathonSlow = +(pace10k * 1.1).toFixed(2);
    const thresholdFast = +(pace10k * 0.99).toFixed(2);
    const thresholdSlow = +(pace10k * 1.03).toFixed(2);
    const intervalFast = +(pace10k * 0.91).toFixed(2);
    const intervalSlow = +(pace10k * 0.95).toFixed(2);
    const repFast = +(pace10k * 0.85).toFixed(2);
    const repSlow = +(pace10k * 0.89).toFixed(2);

    const hrBand = (loPct, hiPct) => {
      if (!maxHr || maxHr < 120) return null;
      if (restingHr && restingHr >= 35 && restingHr < maxHr - 40) {
        const hrr = maxHr - restingHr;
        return `${Math.round(restingHr + hrr * loPct)}–${Math.round(restingHr + hrr * hiPct)} bpm`;
      }
      return `${Math.round(maxHr * loPct)}–${Math.round(maxHr * hiPct)} bpm`;
    };

    const equiv = {
      "5K": formatDurationHMS(tSec * Math.pow(5.0 / dist.km, 1.06)),
      "10K": formatDurationHMS(tSec * Math.pow(10.0 / dist.km, 1.06)),
      Half: formatDurationHMS(tSec * Math.pow(21.0975 / dist.km, 1.06)),
      Marathon: formatDurationHMS(tSec * Math.pow(42.195 / dist.km, 1.06)),
    };

    return {
      unit,
      vdot,
      equiv,
      easy: { range: [easyFast, easySlow], label: `${formatPace(easyFast, unit)}–${formatPace(easySlow, unit)}`, hr: hrBand(0.6, 0.72) },
      marathon: { range: [marathonFast, marathonSlow], label: `${formatPace(marathonFast, unit)}–${formatPace(marathonSlow, unit)}`, hr: hrBand(0.73, 0.82) },
      threshold: { range: [thresholdFast, thresholdSlow], label: `${formatPace(thresholdFast, unit)}–${formatPace(thresholdSlow, unit)}`, hr: hrBand(0.83, 0.9) },
      interval: { range: [intervalFast, intervalSlow], label: `${formatPace(intervalFast, unit)}–${formatPace(intervalSlow, unit)}`, hr: hrBand(0.91, 0.97) },
      repetition: { range: [repFast, repSlow], label: `${formatPace(repFast, unit)}–${formatPace(repSlow, unit)}`, hr: hrBand(0.95, 1.0) },
    };
  }

  function makeStep(name, desc, secs, type, paceRange) {
    return {
      stepName: name,
      stepDescription: desc,
      endConditionType: "time",
      stepDuration: Math.round(secs),
      stepType: type,
      target: paceRange
        ? { type: "pace", value: [paceRange[0], paceRange[1]], unit: "min_per_km" }
        : { type: "no target", value: null, unit: null },
    };
  }

  function buildTemplates(zones) {
    const z = zones || calculateZones({ distanceKey: "half" });
    return [
      {
        id: "tpl-easy",
        kind: "easy",
        name: "Easy Aerobic + Strides (45m)",
        description: "Conversational aerobic run finished with 4×20s smooth strides.",
        type: "running",
        steps: [
          makeStep("Easy Aerobic", "Conversational pace", 2400, "interval", z.easy.range),
          {
            stepName: "4x Strides",
            stepType: "repeat",
            numberOfIterations: 4,
            steps: [
              makeStep("Stride", "Smooth fast turnover", 20, "interval", null),
              makeStep("Walk/Jog", "Full recovery", 40, "recovery", null),
            ],
          },
        ],
      },
      {
        id: "tpl-threshold",
        kind: "quality",
        name: "Threshold Cruise 4x6m",
        description: "Comfortably hard threshold reps with 60s float jogs.",
        type: "running",
        steps: [
          makeStep("Warm-up", "Easy jog + drills", 600, "warmup", z.easy.range),
          {
            stepName: "4x6m Threshold",
            stepType: "repeat",
            numberOfIterations: 4,
            steps: [
              makeStep("Threshold Rep", "Controlled steady rhythm", 360, "interval", z.threshold.range),
              makeStep("Jog Float", "60s easy recovery", 60, "recovery", null),
            ],
          },
          makeStep("Cool-down", "Easy jog", 600, "cooldown", z.easy.range),
        ],
      },
      {
        id: "tpl-vo2",
        kind: "quality",
        name: "VO2max 5x3m Intervals",
        description: "Crisp aerobic power repeats at 5K effort with 2m easy jogs.",
        type: "running",
        steps: [
          makeStep("Warm-up", "Easy jog", 600, "warmup", z.easy.range),
          {
            stepName: "5x3m VO2max",
            stepType: "repeat",
            numberOfIterations: 5,
            steps: [
              makeStep("Interval Rep", "Strong, relaxed form", 180, "interval", z.interval.range),
              makeStep("Recovery Jog", "Drop heart rate smoothly", 120, "recovery", null),
            ],
          },
          makeStep("Cool-down", "Easy jog", 600, "cooldown", z.easy.range),
        ],
      },
      {
        id: "tpl-long",
        kind: "long",
        name: "Progressive Long Run (95m)",
        description: "75m relaxed aerobic base + 20m steady marathon rhythm. Practice fueling.",
        type: "running",
        steps: [
          makeStep("Aerobic Base", "Conversational endurance", 4500, "interval", z.easy.range),
          makeStep("Steady Finish", "Controlled marathon pace", 1200, "interval", z.marathon.range),
        ],
      },
      {
        id: "tpl-hills",
        kind: "quality",
        name: "Hill Strength 6x2m",
        description: "Sustained uphill efforts at threshold effort; jog back down.",
        type: "running",
        steps: [
          makeStep("Warm-up", "Easy flat jog", 600, "warmup", z.easy.range),
          {
            stepName: "6x2m Hills",
            stepType: "repeat",
            numberOfIterations: 6,
            steps: [
              makeStep("Uphill Drive", "Tall posture, quick cadence", 120, "interval", z.threshold.range),
              makeStep("Jog Down", "Full recovery", 120, "recovery", null),
            ],
          },
          makeStep("Cool-down", "Easy jog", 480, "cooldown", z.easy.range),
        ],
      },
      {
        id: "tpl-recovery",
        kind: "easy",
        name: "Recovery Shakeout (30m)",
        description: "Super gentle flush run to promote blood flow.",
        type: "running",
        steps: [makeStep("Easy Recovery", "Strictly conversational", 1800, "interval", z.easy.range)],
      },
    ];
  }

  function generateSampleWeek({ philosophyId = "daniels", distanceKey = "half", zones, daysPerWeek = 5, longDay = 6 }) {
    const z = zones || calculateZones({ distanceKey });
    const days = Math.max(3, Math.min(7, Number(daysPerWeek) || 5));
    const isLongEvent = distanceKey === "marathon" || distanceKey === "50k";
    const longMin = isLongEvent ? 105 : 80;

    const qualityA = {
      kind: "quality",
      name: philosophyId === "norwegian" ? "4x6m Sub-Threshold" : "Threshold Cruise 3x8m",
      description: "Controlled comfortably-hard rhythm with short float recoveries.",
      type: "running",
      steps: [
        makeStep("Warm-up", "Easy jog", 600, "warmup", z.easy.range),
        {
          stepName: philosophyId === "norwegian" ? "4x6m Sub-Threshold" : "3x8m Threshold",
          stepType: "repeat",
          numberOfIterations: philosophyId === "norwegian" ? 4 : 3,
          steps: [
            makeStep("Threshold Rep", "Smooth controlled effort", philosophyId === "norwegian" ? 360 : 480, "interval", z.threshold.range),
            makeStep("Jog Float", "Easy recovery", 90, "recovery", null),
          ],
        },
        makeStep("Cool-down", "Easy jog", 600, "cooldown", z.easy.range),
      ],
    };

    const qualityB = {
      kind: "quality",
      name: philosophyId === "trail" ? "5x3m Uphill Strength" : "5x3m VO2max Intervals",
      description: "Crisp aerobic power repeats with full 2-minute jog recoveries.",
      type: "running",
      steps: [
        makeStep("Warm-up", "Easy jog", 600, "warmup", z.easy.range),
        {
          stepName: "5x3m Repeats",
          stepType: "repeat",
          numberOfIterations: 5,
          steps: [
            makeStep("Work Rep", "Strong steady form", 180, "interval", z.interval.range),
            makeStep("Recovery Jog", "Drop heart rate smoothly", 120, "recovery", null),
          ],
        },
        makeStep("Cool-down", "Easy jog", 600, "cooldown", z.easy.range),
      ],
    };

    const longRun = {
      kind: "long",
      name: `Endurance Long Run (${longMin}m)`,
      description: "Conversational time on feet. Practice hydration and fueling.",
      type: "running",
      steps: [
        makeStep("Aerobic Base", "Relaxed steady effort", (longMin - 20) * 60, "interval", z.easy.range),
        makeStep("Steady Finish", "Controlled rhythm", 20 * 60, "interval", z.marathon.range),
      ],
    };

    const easyRun = (mins, strides = false) => ({
      kind: "easy",
      name: strides ? `Easy Run + Strides (${mins}m)` : `Easy Aerobic Run (${mins}m)`,
      description: "Strictly conversational effort to build aerobic volume.",
      type: "running",
      steps: strides
        ? [
            makeStep("Easy Aerobic", "Conversational pace", (mins - 5) * 60, "interval", z.easy.range),
            {
              stepName: "4x Strides",
              stepType: "repeat",
              numberOfIterations: 4,
              steps: [
                makeStep("Stride", "Smooth fast turnover", 20, "interval", null),
                makeStep("Walk/Jog", "Full recovery", 40, "recovery", null),
              ],
            },
          ]
        : [makeStep("Easy Aerobic", "Conversational pace", mins * 60, "interval", z.easy.range)],
    });

    const slots = [null, null, null, null, null, null, null];
    const ld = Math.max(0, Math.min(6, Number(longDay ?? 6)));
    slots[ld] = longRun;
    const q1 = (ld + 2) % 7;
    const q2 = (ld + 4) % 7;
    slots[q1] = qualityA;
    if (days >= 3) slots[q2] = days >= 5 ? qualityB : easyRun(45, true);
    const fillOrder = [2, 5, 4, 0, 1, 3, 6];
    let placed = slots.filter(Boolean).length;
    for (const idx of fillOrder) {
      if (placed >= days) break;
      if (!slots[idx]) {
        slots[idx] = easyRun(placed % 2 === 0 ? 45 : 35, placed === 3);
        placed++;
      }
    }

    return slots.map((workout, idx) => ({
      dayIndex: idx,
      dayLabel: DAY_NAMES[idx],
      workout,
    }));
  }

  function buildBulkPayload(week, startDateStr) {
    const base = startDateStr ? new Date(`${startDateStr}T00:00:00`) : new Date("2026-06-01T00:00:00");
    const items = [];
    for (const slot of week || []) {
      if (!slot || !slot.workout) continue;
      const d = new Date(base.getTime() + slot.dayIndex * 86400000);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const { kind: _omit, id: _omitId, ...cleanWorkout } = slot.workout;
      items.push({ date: iso, workout: cleanWorkout });
    }
    return { items, delay_seconds: 1.0 };
  }

  function estimateWorkoutMinutes(workout) {
    if (!workout || !Array.isArray(workout.steps)) return 0;
    const stepSecs = (s) => {
      if (s.endConditionType === "distance" && s.stepDistance) {
        const km = s.distanceUnit === "mile" ? s.stepDistance * 1.60934 : s.distanceUnit === "m" ? s.stepDistance / 1000 : s.stepDistance;
        return km * 315; // ~5:15/km fallback estimate
      }
      return Number(s.stepDuration) || 0;
    };
    let total = 0;
    for (const s of workout.steps) {
      if (s.stepType === "repeat" && Array.isArray(s.steps)) {
        const inner = s.steps.reduce((acc, st) => acc + stepSecs(st), 0);
        total += inner * (Number(s.numberOfIterations) || 1);
      } else {
        total += stepSecs(s);
      }
    }
    return Math.round(total / 60);
  }

  function classifyWorkout(workout) {
    if (workout?.kind) return workout.kind;
    const t = String(workout?.name || "").toLowerCase();
    if (t.includes("race")) return "race";
    if (t.includes("long")) return "long";
    if (t.includes("threshold") || t.includes("tempo") || t.includes("interval") || t.includes("vo2") || t.includes("hill")) return "quality";
    return "easy";
  }

  function buildICS(entries) {
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//open-garmin-coach//Web Calendar//EN",
      "X-WR-CALNAME:open-garmin-coach Plan",
    ];
    for (const e of entries) {
      const d = e.date.replace(/-/g, "");
      const mins = estimateWorkoutMinutes(e.workout);
      const summary = `${e.workout.name} (${mins}m)`.replace(/[\r\n]/g, " ");
      const desc = String(e.workout.description || "").replace(/[\r\n]/g, " ");
      lines.push("BEGIN:VEVENT");
      lines.push(`UID:${e.id}@open-garmin-coach`);
      lines.push(`DTSTART;VALUE=DATE:${d}`);
      lines.push(`SUMMARY:${summary}`);
      if (desc) lines.push(`DESCRIPTION:${desc}`);
      lines.push("END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  /* ==================== BROWSER RUNTIME ==================== */
  if (typeof document !== "undefined") {
    const $ = (id) => document.getElementById(id);
    const esc = (s) =>
      String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const isoDate = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    function showToast(msg) {
      const el = $("toast");
      if (!el) return;
      el.textContent = msg;
      el.classList.remove("hidden");
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => el.classList.add("hidden"), 2500);
    }

    function initTheme() {
      const saved = localStorage.getItem("ogc-landing-theme") || "light";
      document.documentElement.setAttribute("data-theme", saved);
      const btn = $("theme-toggle");
      if (btn) {
        btn.addEventListener("click", () => {
          const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
          document.documentElement.setAttribute("data-theme", next);
          localStorage.setItem("ogc-landing-theme", next);
        });
      }
    }

    function drawWatchFace(canvas, workout, zones) {
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = w * 0.44;

      ctx.clearRect(0, 0, w, h);
      const bgGrad = ctx.createRadialGradient(cx, cy - 30, 20, cx, cy, r);
      bgGrad.addColorStop(0, "#101622");
      bgGrad.addColorStop(1, "#040609");
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
      ctx.fill();

      const kind = classifyWorkout(workout);
      const accent = kind === "quality" ? "#f59e0b" : kind === "long" ? "#3b82f6" : "#38bdf8";

      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath();
      ctx.arc(cx, cy, r - 18, Math.PI * 0.78, Math.PI * 2.22);
      ctx.stroke();

      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 18, Math.PI * 0.78, Math.PI * 1.84);
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.font = "600 18px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(kind === "quality" ? "THRESHOLD" : kind === "long" ? "LONG RUN" : "EASY RUN", cx, cy - 76);

      const mins = estimateWorkoutMinutes(workout);
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 66px 'JetBrains Mono', monospace";
      ctx.fillText(`${mins}:00`, cx, cy + 8);

      const paceLabel = kind === "quality" ? zones.threshold.label : zones.easy.label;
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 21px 'JetBrains Mono', monospace";
      ctx.fillText(paceLabel, cx, cy + 56);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 16px Inter, sans-serif";
      ctx.fillText(String(workout?.name || "Structured Run").slice(0, 24), cx, cy + 100);
    }

    /* -------- PAGE 1: HOME -------- */
    function initHomePage() {
      const zones = calculateZones({ distanceKey: "half", inputValue: "1:42:00", unit: "km" });
      const sample = buildTemplates(zones)[1]; // Threshold Cruise 4x6m
      const faceCanvas = $("watch-face-canvas");
      if (faceCanvas) drawWatchFace(faceCanvas, sample, zones);

      const frames = Array.from(document.querySelectorAll(".watch-frame"));
      const pills = Array.from(document.querySelectorAll(".stage-pill"));
      const steps = Array.from(document.querySelectorAll(".story-step"));
      const stage = $("watch-stage");
      const showcase = document.querySelector(".showcase-fluid");
      const fillBar = $("watch-scroll-fill");
      const floatTl = document.querySelector(".float-tl");
      const floatTr = document.querySelector(".float-tr");
      const floatBl = document.querySelector(".float-bl");
      const maxFrame = Math.max(1, frames.length - 1);

      // Strictly one-direction smooth rotation from left angle (-68°) through front (0°) to right angle (+68°) as you scroll down
      const pathFrames = [0, 1, 2, 3, 4, 5, 6];
      const maxPath = pathFrames.length - 1;

      let targetP = 0;
      let currentP = 0;
      let dragOffset = 0;
      let isDragging = false;
      let lastX = 0;

      const applyTurntable = (p) => {
        const clamped = Math.max(0, Math.min(1, p));
        const pathPos = clamped * maxPath;
        const pLo = Math.floor(pathPos);
        const pHi = Math.min(maxPath, pLo + 1);
        const frac = pathPos - pLo;
        const fLo = pathFrames[pLo];
        const fHi = pathFrames[pHi];

        // Smoothly cross-blend adjacent matched photoreal turntable frames
        frames.forEach((el, i) => {
          let op = 0;
          if (i === fLo && i === fHi) op = 1;
          else if (i === fLo) op = 1 - frac;
          else if (i === fHi) op = frac;
          el.style.opacity = op.toFixed(3);
          el.classList.toggle("active", op > 0.5);
        });

        // Keep live AMOLED canvas dead-center at 0° Front (frame 3) and fade smoothly as watch turns (like raise-to-wake)
        if (faceCanvas) {
          const distFromFront = Math.abs((fLo * (1 - frac) + fHi * frac) - 3);
          const faceOp = Math.max(0, 1 - distFromFront * 1.15);
          faceCanvas.style.opacity = faceOp.toFixed(3);
          faceCanvas.style.transform = "translate(-50%, -50.4%)";
        }

        const stepIdx = Math.min(steps.length - 1, Math.round(clamped * (steps.length - 1)));
        steps.forEach((el) => el.classList.toggle("active", Number(el.dataset.step) === stepIdx));

        if (floatTl) floatTl.style.transform = `translate3d(0, ${(Math.sin(clamped * Math.PI * 2) * -12).toFixed(1)}px, 0)`;
        if (floatTr) floatTr.style.transform = `translate3d(0, ${(Math.cos(clamped * Math.PI * 2) * 12).toFixed(1)}px, 0)`;
        if (floatBl) floatBl.style.transform = `translate3d(0, ${(Math.sin(clamped * Math.PI * 2 + 1.2) * 10).toFixed(1)}px, 0)`;
      };

      const updateScrollTarget = () => {
        if (!showcase) return;
        const rect = showcase.getBoundingClientRect();
        const totalScrollable = Math.max(1, showcase.offsetHeight - window.innerHeight * 0.78);
        const scrolled = -rect.top + window.innerHeight * 0.14;
        targetP = Math.max(0, Math.min(1, scrolled / totalScrollable));
      };

      window.addEventListener("scroll", updateScrollTarget, { passive: true });
      window.addEventListener("resize", updateScrollTarget, { passive: true });

      if (stage) {
        stage.addEventListener("pointerdown", (e) => {
          isDragging = true;
          lastX = e.clientX;
          stage.setPointerCapture?.(e.pointerId);
        });
        window.addEventListener("pointermove", (e) => {
          if (!isDragging) return;
          const dx = e.clientX - lastX;
          lastX = e.clientX;
          dragOffset = Math.max(-0.5, Math.min(0.5, dragOffset + dx * 0.0022));
        });
        const endDrag = () => {
          isDragging = false;
        };
        window.addEventListener("pointerup", endDrag);
        window.addEventListener("pointercancel", endDrag);
      }

      pills.forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.goto);
          const frac = idx / Math.max(1, pills.length - 1);
          const targetStep = steps[Math.min(steps.length - 1, Math.round(frac * (steps.length - 1)))];
          dragOffset = 0;
          if (targetStep) targetStep.scrollIntoView({ behavior: "smooth", block: "center" });
          else targetP = frac;
        });
      });

      const tick = () => {
        if (!isDragging) dragOffset *= 0.94;
        const desired = Math.max(0, Math.min(1, targetP + dragOffset));
        currentP += (desired - currentP) * 0.14;
        applyTurntable(currentP);
        requestAnimationFrame(tick);
      };
      updateScrollTarget();
      currentP = targetP;
      applyTurntable(currentP);
      requestAnimationFrame(tick);

      const copyBtn = $("copy-install-btn");
      if (copyBtn) {
        copyBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText($("install-cmd").textContent.trim());
            copyBtn.textContent = "Copied ✓";
            setTimeout(() => (copyBtn.textContent = "Copy"), 1800);
          } catch {
            copyBtn.textContent = "Copy manually";
          }
        });
      }
    }

    /* -------- PAGE 2: WORKOUTS & VISUAL STEP BUILDER -------- */
    function initWorkoutsPage() {
      const params = new URLSearchParams(window.location.search);

      const st = {
        unit: "km",
        phil: PHILOSOPHIES[params.get("phil")] ? params.get("phil") : "daniels",
        dist: "half",
        time: "1:42:00",
        days: 5,
        longDay: 6,
        weeks: 4,
        calMode: "month",
        cursor: new Date(),
        entries: [], // {id, date, workout}
        selectedId: null,
        draft: null,
        drag: null,
        garminConnected: false,
        garminProfile: null,
        garminItems: [],
        bulkMode: false,
        bulkSelected: new Set(),
        suppressCloudSyncUntil: 0,
      };

      const buildMultiWeekEntries = (startMonday = null) => {
        const zones = calculateZones({ distanceKey: st.dist, inputValue: st.time, unit: st.unit });
        let mon = startMonday;
        if (!mon) {
          const today = new Date();
          const dow = (today.getDay() + 6) % 7;
          mon = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dow);
        }
        const generated = [];
        let seq = 1;
        for (let w = 0; w < st.weeks; w++) {
          const wk = generateSampleWeek({
            philosophyId: st.phil,
            distanceKey: st.dist,
            zones,
            daysPerWeek: st.days,
            longDay: st.longDay,
          });
          for (const slot of wk) {
            if (!slot.workout) continue;
            const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + w * 7 + slot.dayIndex);
            const clone = JSON.parse(JSON.stringify(slot.workout));
            clone.name = `W${w + 1} · ${clone.name}`;
            generated.push({ id: `w-${Date.now()}-${seq++}`, date: isoDate(d), workout: clone });
          }
        }
        return generated;
      };

      const generateMultiWeek = () => {
        const generated = buildMultiWeekEntries();
        st.entries = generated;
        st.selectedId = generated[0]?.id || null;
        if (generated[0]) st.draft = JSON.parse(JSON.stringify(generated[0]));
      };

      const getBusyOnDate = (iso, excludeEntryId = null) => {
        const planned = st.entries.filter((e) => e.date === iso && e.id !== excludeEntryId);
        const garmin = (st.garminItems || []).filter((g) => g.date === iso);
        return { planned, garmin, total: planned.length + garmin.length };
      };

      const findNextOpenDate = (startIso, excludeEntryId = null) => {
        const d = new Date(`${startIso}T12:00:00`);
        for (let i = 1; i <= 90; i++) {
          d.setDate(d.getDate() + 1);
          const candidate = isoDate(d);
          if (getBusyOnDate(candidate, excludeEntryId).total === 0) return candidate;
        }
        return startIso;
      };

      const askConflictChoice = ({ title, desc, options }) =>
        new Promise((resolve) => {
          const modal = $("conflict-modal");
          if (!modal) return resolve(options[0]?.value || null);
          $("cf-title").textContent = title;
          $("cf-desc").textContent = desc;
          const box = $("cf-actions");
          box.innerHTML = options
            .map(
              (o) => `<button type="button" class="conflict-option-btn" data-cf-val="${esc(o.value)}">
                <strong>${esc(o.label)}</strong>
                <span>${esc(o.detail)}</span>
              </button>`
            )
            .join("");
          const close = (val) => {
            modal.classList.add("hidden");
            document.removeEventListener("keydown", onKey);
            resolve(val);
          };
          const onKey = (e) => {
            if (e.key === "Escape") close(null);
          };
          document.addEventListener("keydown", onKey);
          $("close-conflict-modal").onclick = () => close(null);
          modal.onclick = (e) => {
            if (e.target === modal) close(null);
          };
          box.querySelectorAll("[data-cf-val]").forEach((btn) => {
            btn.addEventListener("click", () => close(btn.dataset.cfVal));
          });
          modal.classList.remove("hidden");
        });

      const resolveSingleDayConflict = async (targetDate, excludeEntryId, incomingName) => {
        const busy = getBusyOnDate(targetDate, excludeEntryId);
        if (busy.total === 0) return { action: "proceed", date: targetDate };

        const existingNames = [
          ...busy.planned.map((e) => e.workout.name),
          ...busy.garmin.map((g) => `${g.title} (Garmin)`),
        ].join(", ");
        const nextOpen = findNextOpenDate(targetDate, excludeEntryId);

        const opts = [];
        if (busy.planned.length > 0) {
          opts.push({
            value: "replace",
            label: `Replace existing session on ${targetDate}`,
            detail: `Swaps out ${busy.planned.map((e) => e.workout.name).join(", ")} with ${incomingName}.`,
          });
        }
        opts.push({
          value: "next",
          label: `Move to next open day (${nextOpen})`,
          detail: "Keeps your existing schedule untouched and places this workout on the nearest free day.",
        });
        opts.push({
          value: "double",
          label: "Keep both (schedule a double)",
          detail: `Adds ${incomingName} as a second session on ${targetDate}.`,
        });

        const choice = await askConflictChoice({
          title: `${targetDate} already has a session`,
          desc: `Already scheduled: ${existingNames}. Choose how to place "${incomingName}".`,
          options: opts,
        });
        if (!choice) return { action: "cancel" };
        if (choice === "next") return { action: "proceed", date: nextOpen };
        if (choice === "replace") {
          const toRemove = busy.planned.map((e) => e.id);
          st.entries = st.entries.filter((e) => !toRemove.includes(e.id));
          if (window.OGCFirebase?.auth?.currentUser) {
            await Promise.all(toRemove.map((id) => window.OGCFirebase.deleteWorkout(id).catch(() => {})));
          }
          return { action: "proceed", date: targetDate };
        }
        return { action: "proceed", date: targetDate };
      };

      // Populate controls
      $("w-phil").innerHTML = Object.values(PHILOSOPHIES)
        .map((p) => `<option value="${p.id}"${p.id === st.phil ? " selected" : ""}>${p.name}</option>`)
        .join("");
      $("w-dist").innerHTML = Object.entries(DISTANCES)
        .map(([k, d]) => `<option value="${k}"${k === st.dist ? " selected" : ""}>${d.label}</option>`)
        .join("");

      const renderTemplates = () => {
        const zones = calculateZones({ distanceKey: st.dist, inputValue: st.time, unit: st.unit });
        const templates = buildTemplates(zones);
        $("w-template-shelf").innerHTML = templates
          .map(
            (t, idx) => `<div class="tpl-pill" draggable="true" data-tpl="${idx}">
              <i class="dot dot-${t.kind}"></i>${esc(t.name)}
            </div>`
          )
          .join("");
        $("w-template-shelf").querySelectorAll(".tpl-pill").forEach((pill) => {
          pill.addEventListener("dragstart", () => {
            st.drag = { type: "template", template: templates[Number(pill.dataset.tpl)] };
          });
        });
      };

      const renderCalendar = () => {
        const grid = $("w-cal-grid");
        const todayIso = isoDate(new Date());
        const y = st.cursor.getFullYear();
        const m = st.cursor.getMonth();
        const byDate = {};
        for (const e of st.entries) (byDate[e.date] ||= []).push(e);

        let dates = [];
        if (st.calMode === "week") {
          const dow = (st.cursor.getDay() + 6) % 7;
          const mon = new Date(y, m, st.cursor.getDate() - dow);
          for (let i = 0; i < 7; i++) dates.push(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
          $("w-cal-title").textContent = `${mon.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${dates[6].toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
        } else {
          const first = new Date(y, m, 1);
          const off = (first.getDay() + 6) % 7;
          const start = new Date(y, m, 1 - off);
          for (let i = 0; i < 42; i++) dates.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
          $("w-cal-title").textContent = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
        }

        // Visible summary & empty-calendar state
        const visibleSet = new Set(dates.map(isoDate));
        const visEntries = st.entries.filter((e) => visibleSet.has(e.date));
        const totalMin = visEntries.reduce((acc, e) => acc + estimateWorkoutMinutes(e.workout), 0);
        $("w-cal-summary").textContent = `${visEntries.length} runs · ${Math.floor(totalMin / 60)}h ${totalMin % 60}m`;
        const isEmpty = st.entries.length === 0 && (st.garminItems || []).length === 0;
        if ($("w-empty-banner")) $("w-empty-banner").classList.toggle("hidden", !isEmpty);
        if ($("w-cal-legend")) $("w-cal-legend").classList.toggle("hidden", isEmpty);
        if ($("w-clear-upcoming")) $("w-clear-upcoming").classList.toggle("hidden", st.entries.length === 0);
        if ($("w-bulk-remove-btn")) $("w-bulk-remove-btn").classList.toggle("hidden", st.entries.length === 0);
        if ($("w-push-all-btn")) {
          const upCount = st.entries.filter((e) => e.date >= todayIso).length;
          $("w-push-all-btn").textContent = upCount > 0 ? `Send All to Watch (${upCount})` : "Send All to Watch";
        }
        if ($("w-bulk-bar")) {
          $("w-bulk-bar").classList.toggle("hidden", !st.bulkMode);
          $("w-bulk-count").textContent = `${st.bulkSelected.size} selected`;
        }

        const garminByDate = {};
        for (const g of st.garminItems || []) (garminByDate[g.date] ||= []).push(g);

        grid.innerHTML = dates
          .map((d) => {
            const iso = isoDate(d);
            const other = st.calMode === "month" && d.getMonth() !== m ? " other-month" : "";
            const todayCls = iso === todayIso ? " today" : "";
            const wkCls = st.calMode === "week" ? " week-mode" : "";
            const garminChips = (garminByDate[iso] || [])
              .map((g) => {
                const meta = g.distanceKm ? `${g.distanceKm}k` : g.durationSecs ? `${Math.round(g.durationSecs / 60)}m` : "Garmin";
                const gAttr = g.workoutId ? ` data-gwid="${esc(g.workoutId)}" data-gdate="${esc(g.date)}" data-gtitle="${esc(g.title)}"` : "";
                return `<div class="cal-chip garmin-done"${gAttr} title="${g.workoutId ? "Click to load & edit this Garmin workout" : `Synced from Garmin Connect: ${esc(g.title)}`}">
                  <span class="cal-chip-title">${g.workoutId ? "✎ " : "✓ "}${esc(g.title)}</span>
                  <span class="cal-chip-meta mono">${esc(meta)}</span>
                </div>`;
              })
              .join("");
            const chips = (byDate[iso] || [])
              .map((e) => {
                const kind = classifyWorkout(e.workout);
                const isBulkSel = st.bulkMode && st.bulkSelected.has(e.id);
                const sel = isBulkSel ? " bulk-selected" : e.id === st.selectedId && !st.bulkMode ? " selected" : "";
                const prefix = st.bulkMode ? (isBulkSel ? "☑ " : "☐ ") : "";
                return `<div class="cal-chip ${kind}${sel}" draggable="${!st.bulkMode}" data-eid="${esc(e.id)}">
                  <span class="cal-chip-title">${prefix}${esc(e.workout.name)}</span>
                  <span class="cal-chip-meta mono">${estimateWorkoutMinutes(e.workout)}m</span>
                </div>`;
              })
              .join("");
            return `<div class="cal-cell${other}${todayCls}${wkCls}" data-date="${iso}">
              <div class="cal-cell-head">
                <span class="cal-day-num mono">${d.getDate()}</span>
                <button class="cal-add-btn" data-add="${iso}" title="New workout on ${iso}">+</button>
              </div>
              ${garminChips}${chips}
            </div>`;
          })
          .join("");

        grid.querySelectorAll(".cal-chip[data-gwid]").forEach((chip) => {
          chip.addEventListener("click", async (ev) => {
            ev.stopPropagation();
            const gwid = chip.dataset.gwid;
            if (!gwid) return;
            showToast(`Loading ${chip.dataset.gtitle || "Garmin workout"}…`);
            try {
              const data = await garminAuthedFetch(`/api/garmin/workout/${encodeURIComponent(gwid)}`);
              if (data?.workout) {
                st.selectedId = null;
                st.draft = {
                  id: `garmin-edit-${gwid}`,
                  date: chip.dataset.gdate || isoDate(new Date()),
                  workout: data.workout,
                };
                renderCalendar();
                renderBuilder();
                showToast("Loaded Garmin workout into builder — edit & Send to Watch ✓");
              }
            } catch (err) {
              showToast(err.message || "Could not load Garmin workout");
            }
          });
        });

        grid.querySelectorAll(".cal-chip[data-eid]").forEach((chip) => {
          chip.addEventListener("click", (ev) => {
            ev.stopPropagation();
            if (st.bulkMode) {
              const id = chip.dataset.eid;
              if (st.bulkSelected.has(id)) st.bulkSelected.delete(id);
              else st.bulkSelected.add(id);
              renderCalendar();
              return;
            }
            const entry = st.entries.find((e) => e.id === chip.dataset.eid);
            if (entry) {
              st.selectedId = entry.id;
              st.draft = JSON.parse(JSON.stringify(entry));
              renderCalendar();
              renderBuilder();
            }
          });
          chip.addEventListener("dragstart", () => {
            st.drag = { type: "entry", id: chip.dataset.eid };
          });
        });

        grid.querySelectorAll(".cal-add-btn").forEach((btn) => {
          btn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            createNewDraft(btn.dataset.add);
          });
        });

        grid.querySelectorAll(".cal-cell").forEach((cell) => {
          cell.addEventListener("dragover", (ev) => {
            if (!st.drag) return;
            ev.preventDefault();
            cell.classList.add("drag-over");
          });
          cell.addEventListener("dragleave", () => cell.classList.remove("drag-over"));
          cell.addEventListener("drop", async (ev) => {
            ev.preventDefault();
            cell.classList.remove("drag-over");
            const drag = st.drag;
            st.drag = null;
            const targetDate = cell.dataset.date;
            if (!drag || !targetDate) return;
            if (drag.type === "entry") {
              const entry = st.entries.find((e) => e.id === drag.id);
              if (entry && entry.date !== targetDate) {
                const res = await resolveSingleDayConflict(targetDate, entry.id, entry.workout.name);
                if (res.action === "cancel") return;
                entry.date = res.date;
                if (st.selectedId === entry.id && st.draft) st.draft.date = res.date;
                renderCalendar();
                renderBuilder();
                if (window.OGCFirebase?.auth?.currentUser) {
                  try {
                    await window.OGCFirebase.saveWorkout(entry);
                  } catch (err) {
                    handleAuthUiError(err);
                  }
                }
                showToast(`Moved to ${res.date}`);
              }
            } else if (drag.type === "template") {
              const res = await resolveSingleDayConflict(targetDate, null, drag.template.name);
              if (res.action === "cancel") return;
              const newEntry = {
                id: `w-${Date.now()}`,
                date: res.date,
                workout: JSON.parse(JSON.stringify(drag.template)),
              };
              st.entries.push(newEntry);
              st.selectedId = newEntry.id;
              st.draft = JSON.parse(JSON.stringify(newEntry));
              renderCalendar();
              renderBuilder();
              if (window.OGCFirebase?.auth?.currentUser) {
                try {
                  await window.OGCFirebase.saveWorkout(newEntry);
                } catch (err) {
                  handleAuthUiError(err);
                }
              }
              showToast(`Added ${newEntry.workout.name} to ${res.date}`);
            }
          });
        });
      };

      const createNewDraft = (iso) => {
        const zones = calculateZones({ distanceKey: st.dist, inputValue: st.time, unit: st.unit });
        st.selectedId = null;
        st.draft = {
          id: `w-${Date.now()}`,
          date: iso || isoDate(new Date()),
          workout: {
            name: "Custom Structured Run",
            description: "Built in open-garmin-coach",
            type: "running",
            steps: [
              makeStep("Warm-up", "Easy jog", 600, "warmup", zones.easy.range),
              makeStep("Main Set", "Steady aerobic", 1800, "interval", zones.easy.range),
              makeStep("Cool-down", "Easy jog", 300, "cooldown", zones.easy.range),
            ],
          },
        };
        renderCalendar();
        renderBuilder();
      };

      const getLiveZones = () => calculateZones({ distanceKey: st.dist, inputValue: st.time, unit: st.unit });

      const matchZonePreset = (step, zones) => {
        if (!step.target || step.target.type === "no target") return "open";
        if (step.target.type !== "pace" || !Array.isArray(step.target.value)) return "custom";
        const mid = (step.target.value[0] + step.target.value[1]) / 2;
        const pairs = [
          ["easy", zones.easy.range],
          ["marathon", zones.marathon.range],
          ["threshold", zones.threshold.range],
          ["interval", zones.interval.range],
        ];
        let best = "easy";
        let bestDiff = Infinity;
        for (const [k, rng] of pairs) {
          const d = Math.abs(mid - (rng[0] + rng[1]) / 2);
          if (d < bestDiff) {
            bestDiff = d;
            best = k;
          }
        }
        return bestDiff <= 0.25 ? best : "custom";
      };

      const renderMiniWatch = (workout, zones) => {
        const c = $("b-watch-mini");
        if (!c) return;
        const ctx = c.getContext("2d");
        const w = c.width;
        const h = c.height;
        const cx = w / 2;
        const cy = h / 2;
        const r = w * 0.44;
        ctx.clearRect(0, 0, w, h);

        const kind = classifyWorkout(workout);
        const accent = kind === "quality" ? "#f59e0b" : kind === "long" ? "#3b82f6" : "#38bdf8";
        ctx.lineWidth = 7;
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.beginPath();
        ctx.arc(cx, cy, r - 6, Math.PI * 0.78, Math.PI * 2.22);
        ctx.stroke();
        ctx.strokeStyle = accent;
        ctx.beginPath();
        ctx.arc(cx, cy, r - 6, Math.PI * 0.78, Math.PI * 1.88);
        ctx.stroke();

        ctx.fillStyle = accent;
        ctx.font = "700 11px 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(kind.toUpperCase(), cx, cy - 16);

        ctx.fillStyle = "#ffffff";
        ctx.font = "600 24px 'JetBrains Mono', monospace";
        ctx.fillText(`${estimateWorkoutMinutes(workout)}m`, cx, cy + 12);

        const pace = kind === "quality" ? zones.threshold.label.split("–")[0] : zones.easy.label.split("–")[0];
        ctx.fillStyle = "#94a3b8";
        ctx.font = "500 10px 'JetBrains Mono', monospace";
        ctx.fillText(pace, cx, cy + 30);
      };

      const renderTimeline = (workout, zones) => {
        const segs = [];
        const pushSeg = (s, topIdx) => {
          const zKey = matchZonePreset(s, zones);
          const visCls = s.stepType === "warmup" || s.stepType === "cooldown" || s.stepType === "recovery" || s.stepType === "rest"
            ? s.stepType
            : zKey === "easy"
              ? "easy"
              : zKey === "marathon"
                ? "marathon"
                : "interval";
          const secs = s.endConditionType === "distance" ? (Number(s.stepDistance) || 1) * 300 : Number(s.stepDuration) || 300;
          const durLabel = s.endConditionType === "distance" ? `${s.stepDistance} ${s.distanceUnit}` : `${Math.round(secs / 60 * 10) / 10}m`;
          segs.push({
            topIdx,
            cls: visCls,
            weight: Math.max(25, secs),
            tip: `${s.stepName || s.stepType} · ${durLabel}`,
          });
        };
        (workout.steps || []).forEach((s, topIdx) => {
          if (s.stepType === "repeat" && Array.isArray(s.steps)) {
            const n = Math.min(10, Math.max(1, Number(s.numberOfIterations) || 1));
            for (let i = 0; i < n; i++) {
              for (const sub of s.steps) pushSeg(sub, topIdx);
            }
          } else {
            pushSeg(s, topIdx);
          }
        });
        const box = $("b-timeline");
        box.innerHTML = segs
          .map(
            (g) => `<div class="timeline-seg ${esc(g.cls)}${st.focusedStep === g.topIdx ? " active-seg" : ""}" data-seg-idx="${g.topIdx}" style="flex:${g.weight} 1 0;" title="${esc(g.tip)}"></div>`
          )
          .join("");
        box.querySelectorAll(".timeline-seg").forEach((seg) => {
          seg.addEventListener("click", () => {
            st.focusedStep = Number(seg.dataset.segIdx);
            renderBuilder();
            const card = $("b-steps-list").querySelector(`[data-top-card="${st.focusedStep}"]`);
            if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
          });
        });
      };

      const cleanWorkoutForExport = (w) => {
        const { kind: _k, id: _i, ...rest } = JSON.parse(JSON.stringify(w));
        return rest;
      };

      const renderBuilder = () => {
        if (!st.draft) createNewDraft();
        const w = st.draft.workout;
        const zones = getLiveZones();
        const mins = estimateWorkoutMinutes(w);
        $("b-heading").textContent = st.selectedId ? "Edit Workout" : "New Workout";
        $("b-duration-badge").textContent = `~${mins} min · ${(w.steps || []).length} blocks`;
        $("b-delete-btn").classList.toggle("hidden", !st.selectedId);
        if ($("b-dup-btn")) $("b-dup-btn").classList.toggle("hidden", !st.draft);

        $("b-name").value = w.name || "";
        $("b-date").value = st.draft.date || isoDate(new Date());
        $("b-sport").value = w.type || "running";
        $("b-desc").value = w.description || "";

        renderMiniWatch(w, zones);
        renderTimeline(w, zones);

        const renderStepCard = (step, idx, parentIdx = null) => {
          const isRepeat = step.stepType === "repeat";
          const pathAttr = parentIdx === null ? `data-idx="${idx}"` : `data-pidx="${parentIdx}" data-idx="${idx}"`;
          const topCardAttr = parentIdx === null ? `data-top-card="${idx}"` : "";
          const focusedCls = parentIdx === null && st.focusedStep === idx ? " is-focused" : "";

          if (isRepeat) {
            const nested = (step.steps || []).map((sub, si) => renderStepCard(sub, si, idx)).join("");
            const reps = Number(step.numberOfIterations) || 4;
            return `<div class="step-item repeat-box${focusedCls}" ${topCardAttr}>
              <div class="step-row-top">
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong style="font-size:13px;">Repeat Block</strong>
                  <div class="stepper">
                    <button type="button" class="reps-dec" ${pathAttr} aria-label="Decrease repeats">−</button>
                    <input type="number" min="1" max="30" value="${reps}" class="step-reps mono" ${pathAttr} />
                    <button type="button" class="reps-inc" ${pathAttr} aria-label="Increase repeats">+</button>
                  </div>
                  <span class="muted" style="font-size:11.5px;">rounds</span>
                </div>
                <div class="step-tools">
                  <button type="button" class="step-icon-btn step-up" ${pathAttr} title="Move up">↑</button>
                  <button type="button" class="step-icon-btn step-dn" ${pathAttr} title="Move down">↓</button>
                  <button type="button" class="step-icon-btn step-dup" ${pathAttr} title="Duplicate">⧉</button>
                  <button type="button" class="step-icon-btn step-rm" ${pathAttr} title="Remove">✕</button>
                </div>
              </div>
              <div class="step-nested">${nested}</div>
            </div>`;
          }

          const endType = step.endConditionType || "time";
          const durVal = endType === "distance" ? step.stepDistance || 1 : Math.round(((step.stepDuration || 300) / 60) * 10) / 10;
          const activePreset = matchZonePreset(step, zones);
          const paceHint =
            activePreset === "open"
              ? "Open effort"
              : activePreset !== "custom" && zones[activePreset]
                ? zones[activePreset].label
                : step.target?.type === "heart rate" && Array.isArray(step.target.value)
                  ? `${step.target.value[0]}–${step.target.value[1]} bpm`
                  : "Custom target";

          const topControls =
            parentIdx === null
              ? `<button type="button" class="step-icon-btn step-up" ${pathAttr} title="Move up">↑</button>
                 <button type="button" class="step-icon-btn step-dn" ${pathAttr} title="Move down">↓</button>
                 <button type="button" class="step-icon-btn step-dup" ${pathAttr} title="Duplicate">⧉</button>`
              : "";

          return `<div class="step-item st-${esc(step.stepType || "interval")}${focusedCls}" ${topCardAttr}>
            <div class="step-row-top">
              <select class="step-type" ${pathAttr} aria-label="Step type">
                ${["warmup", "interval", "recovery", "rest", "cooldown"]
                  .map((t) => `<option value="${t}"${t === step.stepType ? " selected" : ""}>${t.charAt(0).toUpperCase() + t.slice(1)}</option>`)
                  .join("")}
              </select>
              <input type="text" class="step-name" ${pathAttr} value="${esc(step.stepName || "")}" placeholder="Step title" style="flex:1;" />
              <div class="step-tools">
                ${topControls}
                <button type="button" class="step-icon-btn step-rm" ${pathAttr} title="Remove">✕</button>
              </div>
            </div>

            <div class="step-ctrl-row">
              <div class="stepper">
                <button type="button" class="val-dec" ${pathAttr} aria-label="Decrease">−</button>
                <input type="number" step="0.5" min="0.1" class="step-val mono" ${pathAttr} value="${durVal}" />
                <button type="button" class="val-inc" ${pathAttr} aria-label="Increase">+</button>
              </div>
              <select class="step-unit" ${pathAttr} aria-label="Step unit">
                <option value="min"${endType === "time" ? " selected" : ""}>min</option>
                <option value="km"${endType === "distance" && step.distanceUnit === "km" ? " selected" : ""}>km</option>
                <option value="m"${endType === "distance" && step.distanceUnit === "m" ? " selected" : ""}>m</option>
                <option value="mile"${endType === "distance" && step.distanceUnit === "mile" ? " selected" : ""}>mi</option>
              </select>
              <span class="step-pace-pill mono">${esc(paceHint)}</span>
            </div>

            <div class="zone-chips" role="group" aria-label="Target zone preset">
              ${[
                ["easy", "Easy"],
                ["marathon", "Marathon"],
                ["threshold", "Threshold"],
                ["interval", "Interval"],
                ["open", "Open"],
              ]
                .map(
                  ([zk, zlbl]) =>
                    `<button type="button" class="z-chip${activePreset === zk ? " active" : ""}" data-zpreset="${zk}" ${pathAttr}>${zlbl}</button>`
                )
                .join("")}
            </div>
          </div>`;
        };

        $("b-steps-list").innerHTML = (w.steps || []).map((s, i) => renderStepCard(s, i)).join("");
        $("b-json-out").textContent = JSON.stringify(cleanWorkoutForExport(w), null, 2);

        const getStepRef = (el) => {
          const i = Number(el.dataset.idx);
          if (el.dataset.pidx !== undefined) return w.steps[Number(el.dataset.pidx)].steps[i];
          return w.steps[i];
        };

        const syncStepValue = (box, s) => {
          const val = Math.max(0.1, parseFloat(box.querySelector(".step-val").value) || 1);
          const u = box.querySelector(".step-unit").value;
          if (u === "min") {
            s.endConditionType = "time";
            s.stepDuration = Math.round(val * 60);
            delete s.stepDistance;
            delete s.distanceUnit;
          } else {
            s.endConditionType = "distance";
            s.stepDistance = Math.round(val * 100) / 100;
            s.distanceUnit = u;
            delete s.stepDuration;
          }
        };

        const refreshPreview = () => {
          const z = getLiveZones();
          $("b-duration-badge").textContent = `~${estimateWorkoutMinutes(w)} min · ${(w.steps || []).length} blocks`;
          renderMiniWatch(w, z);
          renderTimeline(w, z);
          $("b-json-out").textContent = JSON.stringify(cleanWorkoutForExport(w), null, 2);
        };

        const list = $("b-steps-list");
        list.querySelectorAll(".step-type").forEach((el) =>
          el.addEventListener("change", () => {
            getStepRef(el).stepType = el.value;
            renderBuilder();
          })
        );
        list.querySelectorAll(".step-name").forEach((el) =>
          el.addEventListener("input", () => {
            getStepRef(el).stepName = el.value;
            refreshPreview();
          })
        );
        list.querySelectorAll(".step-reps").forEach((el) =>
          el.addEventListener("change", () => {
            getStepRef(el).numberOfIterations = Math.max(1, Math.min(30, parseInt(el.value, 10) || 1));
            refreshPreview();
          })
        );
        list.querySelectorAll(".reps-dec").forEach((el) =>
          el.addEventListener("click", () => {
            const s = getStepRef(el);
            s.numberOfIterations = Math.max(1, (Number(s.numberOfIterations) || 2) - 1);
            renderBuilder();
          })
        );
        list.querySelectorAll(".reps-inc").forEach((el) =>
          el.addEventListener("click", () => {
            const s = getStepRef(el);
            s.numberOfIterations = Math.min(30, (Number(s.numberOfIterations) || 1) + 1);
            renderBuilder();
          })
        );
        list.querySelectorAll(".val-dec").forEach((el) =>
          el.addEventListener("click", () => {
            const box = el.closest(".step-item");
            const inp = box.querySelector(".step-val");
            const u = box.querySelector(".step-unit").value;
            const delta = u === "m" ? 100 : u === "min" ? 1 : 0.5;
            inp.value = String(Math.max(delta === 100 ? 100 : 0.5, Math.round((parseFloat(inp.value) - delta) * 10) / 10));
            syncStepValue(box, getStepRef(el));
            refreshPreview();
          })
        );
        list.querySelectorAll(".val-inc").forEach((el) =>
          el.addEventListener("click", () => {
            const box = el.closest(".step-item");
            const inp = box.querySelector(".step-val");
            const u = box.querySelector(".step-unit").value;
            const delta = u === "m" ? 100 : u === "min" ? 1 : 0.5;
            inp.value = String(Math.round((parseFloat(inp.value) + delta) * 10) / 10);
            syncStepValue(box, getStepRef(el));
            refreshPreview();
          })
        );
        list.querySelectorAll(".step-val, .step-unit").forEach((el) =>
          el.addEventListener("change", () => {
            syncStepValue(el.closest(".step-item"), getStepRef(el));
            refreshPreview();
          })
        );
        list.querySelectorAll(".z-chip").forEach((el) =>
          el.addEventListener("click", () => {
            const s = getStepRef(el);
            const zk = el.dataset.zpreset;
            const z = getLiveZones();
            if (zk === "open") {
              s.target = { type: "no target", value: null, unit: null };
            } else if (z[zk]) {
              s.target = { type: "pace", value: [z[zk].range[0], z[zk].range[1]], unit: "min_per_km" };
            }
            renderBuilder();
          })
        );
        list.querySelectorAll(".step-up").forEach((el) =>
          el.addEventListener("click", () => {
            const i = Number(el.dataset.idx);
            if (i > 0) {
              const tmp = w.steps[i - 1];
              w.steps[i - 1] = w.steps[i];
              w.steps[i] = tmp;
              st.focusedStep = i - 1;
              renderBuilder();
            }
          })
        );
        list.querySelectorAll(".step-dn").forEach((el) =>
          el.addEventListener("click", () => {
            const i = Number(el.dataset.idx);
            if (i < w.steps.length - 1) {
              const tmp = w.steps[i + 1];
              w.steps[i + 1] = w.steps[i];
              w.steps[i] = tmp;
              st.focusedStep = i + 1;
              renderBuilder();
            }
          })
        );
        list.querySelectorAll(".step-dup").forEach((el) =>
          el.addEventListener("click", () => {
            const i = Number(el.dataset.idx);
            w.steps.splice(i + 1, 0, JSON.parse(JSON.stringify(w.steps[i])));
            st.focusedStep = i + 1;
            renderBuilder();
          })
        );
        list.querySelectorAll(".step-rm").forEach((el) =>
          el.addEventListener("click", () => {
            const i = Number(el.dataset.idx);
            if (el.dataset.pidx !== undefined) w.steps[Number(el.dataset.pidx)].steps.splice(i, 1);
            else w.steps.splice(i, 1);
            st.focusedStep = null;
            renderBuilder();
          })
        );
        enhanceCustomSelects(list);
        syncCustomSelect($("b-sport"));
      };

      // Bindings
      $("w-phil").addEventListener("change", (e) => (st.phil = e.target.value));
      $("w-dist").addEventListener("change", (e) => {
        st.dist = e.target.value;
        st.time = DISTANCES[st.dist].defaultTime;
        $("w-time").value = st.time;
        renderTemplates();
        renderBuilder();
      });
      $("w-time").addEventListener("change", (e) => {
        st.time = e.target.value;
        renderTemplates();
        renderBuilder();
      });
      $("w-days").addEventListener("change", (e) => (st.days = Number(e.target.value)));
      $("w-long-day").addEventListener("change", (e) => (st.longDay = Number(e.target.value)));
      $("w-weeks").addEventListener("input", (e) => {
        st.weeks = Number(e.target.value);
        $("w-weeks-val").textContent = `${st.weeks} wk${st.weeks > 1 ? "s" : ""}`;
      });
      // ---------------- BULK REMOVE SELECT MODE ----------------
      $("w-bulk-remove-btn")?.addEventListener("click", () => {
        st.bulkMode = !st.bulkMode;
        st.bulkSelected.clear();
        renderCalendar();
      });
      $("w-bulk-cancel")?.addEventListener("click", () => {
        st.bulkMode = false;
        st.bulkSelected.clear();
        renderCalendar();
      });
      $("w-bulk-all")?.addEventListener("click", () => {
        if (st.bulkSelected.size === st.entries.length) st.bulkSelected.clear();
        else st.entries.forEach((e) => st.bulkSelected.add(e.id));
        renderCalendar();
      });
      $("w-bulk-delete")?.addEventListener("click", async () => {
        const ids = Array.from(st.bulkSelected);
        if (!ids.length) return showToast("Select at least one run to delete");
        st.suppressCloudSyncUntil = Date.now() + 4000;
        st.entries = st.entries.filter((e) => !st.bulkSelected.has(e.id));
        if (st.bulkSelected.has(st.selectedId)) {
          st.selectedId = null;
          st.draft = null;
        }
        st.bulkSelected.clear();
        st.bulkMode = false;
        renderCalendar();
        renderBuilder();
        if (window.OGCFirebase?.auth?.currentUser) {
          await Promise.all(ids.map((id) => window.OGCFirebase.deleteWorkout(id).catch(() => {})));
        }
        showToast(`Deleted ${ids.length} run${ids.length === 1 ? "" : "s"} ✓`);
      });

      // ---------------- PASTE FROM AI MODAL ----------------
      const pasteModal = $("paste-ai-modal");
      if (pasteModal && $("w-paste-ai-btn")) {
        const showPaErr = (msg) => {
          const el = $("pa-error");
          if (!el) return;
          el.textContent = msg || "";
          el.classList.toggle("hidden", !msg);
        };
        $("w-paste-ai-btn").addEventListener("click", () => {
          showPaErr("");
          if ($("pa-default-date") && !$("pa-default-date").value) {
            $("pa-default-date").value = isoDate(new Date());
          }
          pasteModal.classList.remove("hidden");
        });
        $("close-paste-ai-modal")?.addEventListener("click", () => pasteModal.classList.add("hidden"));
        pasteModal.addEventListener("click", (e) => {
          if (e.target === pasteModal) pasteModal.classList.add("hidden");
        });
        document.addEventListener("keydown", (e) => {
          if (e.key === "Escape") pasteModal.classList.add("hidden");
        });

        $("pa-copy-prompt-btn")?.addEventListener("click", async (ev) => {
          const today = isoDate(new Date());
          const unitLabel = st.unit === "mi" ? "min_per_mi" : "min_per_km";
          const prompt = [
            `You are my running coach. Today is ${today}.`,
            "Before creating any workouts, ask me a few brief questions about my goal, current fitness/paces, how many days a week I can run, my preferred long run day, and any busy days.",
            `Once I reply, output ONLY valid JSON in this exact format so I can import it into Open Garmin Coach (use ${unitLabel} for pace targets):`,
            '{"items":[{"date":"YYYY-MM-DD","workout":{"name":"Workout Title","description":"Short coaching note","type":"running","steps":[{"stepName":"Warmup","stepDescription":"Easy jog","endConditionType":"time","stepDuration":600,"stepType":"warmup","target":{"type":"pace","value":[5.5,5.9],"unit":"' + unitLabel + '"}},{"stepName":"Main Set","stepDescription":"Steady effort","endConditionType":"time","stepDuration":1800,"stepType":"interval","target":{"type":"pace","value":[4.5,4.7],"unit":"' + unitLabel + '"}},{"stepName":"Cooldown","stepDescription":"Easy jog","endConditionType":"time","stepDuration":600,"stepType":"cooldown","target":{"type":"no target","value":null,"unit":null}}]}}]}',
          ].join("\n\n");
          await navigator.clipboard.writeText(prompt);
          ev.target.textContent = "Copied ✓";
          setTimeout(() => (ev.target.textContent = "Copy AI Prompt"), 1800);
        });

        $("pa-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          showPaErr("");
          const raw = ($("pa-json-input")?.value || "").trim();
          if (!raw) return showPaErr("Paste the JSON reply from your AI first.");
          let parsed;
          try {
            const stripped = raw.replace(/```(?:json)?|```/gi, "").trim();
            const firstBrace = stripped.search(/[\[{]/);
            const lastBrace = Math.max(stripped.lastIndexOf("}"), stripped.lastIndexOf("]"));
            const slice = firstBrace >= 0 && lastBrace > firstBrace ? stripped.slice(firstBrace, lastBrace + 1) : stripped;
            parsed = JSON.parse(slice);
          } catch {
            return showPaErr("Could not read JSON. Make sure you copied the full JSON block from your AI.");
          }

          const fallbackDate = $("pa-default-date")?.value || isoDate(new Date());
          let rawItems = [];
          if (Array.isArray(parsed)) rawItems = parsed;
          else if (Array.isArray(parsed?.items)) rawItems = parsed.items;
          else if (Array.isArray(parsed?.add)) rawItems = parsed.add;
          else if (parsed?.workout) rawItems = [parsed];
          else if (parsed?.steps) rawItems = [{ date: parsed.date || fallbackDate, workout: parsed }];

          const imported = [];
          let seq = 1;
          for (const item of rawItems) {
            const w = item?.workout || item;
            if (!w || !Array.isArray(w.steps) || w.steps.length === 0) continue;
            const dt = typeof item?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : fallbackDate;
            imported.push({
              id: `w-${Date.now()}-${seq++}`,
              date: dt,
              workout: {
                name: String(w.name || "AI Workout").slice(0, 120),
                description: String(w.description || "").slice(0, 1000),
                type: w.type || "running",
                steps: w.steps,
              },
            });
          }

          if (!imported.length) {
            return showPaErr("No valid workouts with steps found in that JSON.");
          }

          pasteModal.classList.add("hidden");
          $("pa-json-input").value = "";

          if (imported.length === 1) {
            const res = await resolveSingleDayConflict(imported[0].date, null, imported[0].workout.name);
            if (res.action === "cancel") return;
            imported[0].date = res.date;
          }
          st.entries.push(...imported);
          st.selectedId = imported[0].id;
          st.draft = JSON.parse(JSON.stringify(imported[0]));
          st.cursor = new Date(`${imported[0].date}T12:00:00`);
          renderCalendar();
          renderBuilder();

          if (window.OGCFirebase?.auth?.currentUser) {
            try {
              await Promise.all(imported.map((entry) => window.OGCFirebase.saveWorkout(entry)));
            } catch (err) {
              handleAuthUiError(err);
            }
          }
          showToast(`Added ${imported.length} AI workout${imported.length === 1 ? "" : "s"} to your calendar ✓`);
        });
      }

      $("w-clear-upcoming")?.addEventListener("click", async () => {
        const todayIso = isoDate(new Date());
        const upcoming = st.entries.filter((e) => e.date >= todayIso);
        const allCount = st.entries.length;
        if (!allCount) return;

        const opts = [];
        if (upcoming.length > 0) {
          opts.push({
            value: "upcoming",
            label: `Clear upcoming planned runs (${upcoming.length})`,
            detail: "Removes planned workouts from today onward. Past runs and synced Garmin activities stay untouched.",
          });
        }
        opts.push({
          value: "all",
          label: `Reset entire planned calendar (${allCount} runs)`,
          detail: "Removes every planned workout on your calendar (synced Garmin Connect history is never deleted).",
        });

        const choice = await askConflictChoice({
          title: "Reset Planned Calendar",
          desc: "Choose what to clear from your Open Garmin Coach calendar.",
          options: opts,
        });
        if (!choice) return;

        const targets = choice === "all" ? [...st.entries] : upcoming;
        const ids = targets.map((e) => e.id);
        const idSet = new Set(ids);
        st.suppressCloudSyncUntil = Date.now() + 5000;
        st.entries = st.entries.filter((e) => !idSet.has(e.id));
        if (idSet.has(st.selectedId)) {
          st.selectedId = null;
          st.draft = null;
        }
        st.bulkSelected.clear();
        st.bulkMode = false;
        renderCalendar();
        renderBuilder();
        if (window.OGCFirebase?.auth?.currentUser) {
          await Promise.all(ids.map((id) => window.OGCFirebase.deleteWorkout(id).catch(() => {})));
        }
        showToast(`Cleared ${ids.length} planned run${ids.length === 1 ? "" : "s"} ✓`);
      });

      $("w-generate-btn").addEventListener("click", async () => {
        const todayIso = isoDate(new Date());
        let candidate = buildMultiWeekEntries();
        const existingUpcoming = st.entries.filter((e) => e.date >= todayIso);
        const candidateDates = new Set(candidate.map((c) => c.date));
        const overlappingGarmin = (st.garminItems || []).filter((g) => candidateDates.has(g.date));
        const hasExisting = existingUpcoming.length > 0 || overlappingGarmin.length > 0;

        let toAdd = candidate;
        let toDeleteIds = [];

        if (hasExisting) {
          const allDates = [
            ...st.entries.map((e) => e.date),
            ...(st.garminItems || []).map((g) => g.date),
          ].sort();
          const lastIso = allDates[allDates.length - 1] || todayIso;
          const lastDate = new Date(`${lastIso}T12:00:00`);
          const daysUntilMon = (8 - ((lastDate.getDay() + 6) % 7 + 1)) % 7 || 7;
          const nextMon = new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate() + daysUntilMon);
          const nextMonIso = isoDate(nextMon);

          const choice = await askConflictChoice({
            title: "You already have runs lined up",
            desc: `There ${existingUpcoming.length === 1 ? "is" : "are"} ${existingUpcoming.length} upcoming planned run${existingUpcoming.length === 1 ? "" : "s"} on your calendar. How do you want to add this ${st.weeks} week block?`,
            options: [
              {
                value: "replace_ahead",
                label: "Replace upcoming runs",
                detail: `Removes ${existingUpcoming.length} upcoming planned run${existingUpcoming.length === 1 ? "" : "s"} and places this fresh ${st.weeks} week plan cleanly.`,
              },
              {
                value: "after",
                label: `Club onto the end of your plan (starts ${nextMonIso})`,
                detail: `Keeps everything you already have and starts this new ${st.weeks} week block right after your last scheduled run.`,
              },
              {
                value: "fill",
                label: "Fill open days only",
                detail: "Keeps every existing planned and Garmin run untouched and skips busy days.",
              },
            ],
          });
          if (!choice) return;

          if (choice === "fill") {
            const busyDates = new Set([
              ...st.entries.map((e) => e.date),
              ...(st.garminItems || []).map((g) => g.date),
            ]);
            toAdd = candidate.filter((c) => !busyDates.has(c.date));
            st.entries = [...st.entries, ...toAdd];
          } else if (choice === "after") {
            toAdd = buildMultiWeekEntries(nextMon);
            st.entries = [...st.entries, ...toAdd];
            st.cursor = nextMon;
          } else if (choice === "replace_ahead") {
            toDeleteIds = existingUpcoming.map((e) => e.id);
            st.entries = [...st.entries.filter((e) => !toDeleteIds.includes(e.id)), ...toAdd];
          }
        } else {
          st.entries = [...st.entries, ...toAdd];
        }

        if (toAdd[0]) {
          st.selectedId = toAdd[0].id;
          st.draft = JSON.parse(JSON.stringify(toAdd[0]));
        }
        renderCalendar();
        renderBuilder();

        if (window.OGCFirebase?.auth?.currentUser) {
          try {
            if (toDeleteIds.length) {
              await Promise.all(toDeleteIds.map((id) => window.OGCFirebase.deleteWorkout(id).catch(() => {})));
            }
            if (toAdd.length) {
              await Promise.all(toAdd.map((entry) => window.OGCFirebase.saveWorkout(entry)));
            }
            showToast(`Scheduled ${toAdd.length} workouts ✓`);
          } catch (err) {
            handleAuthUiError(err);
          }
        } else {
          showToast(`Generated ${toAdd.length} workouts across ${st.weeks} weeks`);
        }
      });

      $("w-unit-km").addEventListener("click", () => {
        st.unit = "km";
        $("w-unit-km").classList.add("active");
        $("w-unit-mi").classList.remove("active");
        renderBuilder();
      });
      $("w-unit-mi").addEventListener("click", () => {
        st.unit = "mi";
        $("w-unit-mi").classList.add("active");
        $("w-unit-km").classList.remove("active");
        renderBuilder();
      });

      $("w-cal-prev").addEventListener("click", () => {
        if (st.calMode === "week") st.cursor.setDate(st.cursor.getDate() - 7);
        else st.cursor.setMonth(st.cursor.getMonth() - 1);
        renderCalendar();
      });
      $("w-cal-next").addEventListener("click", () => {
        if (st.calMode === "week") st.cursor.setDate(st.cursor.getDate() + 7);
        else st.cursor.setMonth(st.cursor.getMonth() + 1);
        renderCalendar();
      });
      $("w-cal-today").addEventListener("click", () => {
        st.cursor = new Date();
        renderCalendar();
      });
      $("w-mode-month").addEventListener("click", () => {
        st.calMode = "month";
        $("w-mode-month").classList.add("active");
        $("w-mode-week").classList.remove("active");
        renderCalendar();
      });
      $("w-mode-week").addEventListener("click", () => {
        st.calMode = "week";
        $("w-mode-week").classList.add("active");
        $("w-mode-month").classList.remove("active");
        renderCalendar();
      });

      $("b-new-btn").addEventListener("click", () => createNewDraft());

      $("b-dup-btn")?.addEventListener("click", () => {
        if (!st.draft) return;
        const copy = JSON.parse(JSON.stringify(st.draft));
        copy.id = `w-${Date.now()}`;
        const d = new Date(`${copy.date || isoDate(new Date())}T12:00:00`);
        d.setDate(d.getDate() + 1);
        copy.date = isoDate(d);
        copy.workout.name = `${copy.workout.name} (Copy)`;
        st.selectedId = null;
        st.draft = copy;
        renderCalendar();
        renderBuilder();
        showToast(`Duplicated to ${copy.date} — click Save to keep`);
      });

      document.querySelectorAll("[data-shift-days]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const delta = Number(btn.dataset.shiftDays) || 0;
          if (!delta || !st.entries.length) return;
          for (const e of st.entries) {
            const d = new Date(`${e.date}T12:00:00`);
            d.setDate(d.getDate() + delta);
            e.date = isoDate(d);
          }
          if (st.draft?.date) {
            const dd = new Date(`${st.draft.date}T12:00:00`);
            dd.setDate(dd.getDate() + delta);
            st.draft.date = isoDate(dd);
          }
          renderCalendar();
          renderBuilder();
          if (window.OGCFirebase?.auth?.currentUser) {
            try {
              await Promise.all(st.entries.map((e) => window.OGCFirebase.saveWorkout(e)));
              showToast(`Shifted ${st.entries.length} workouts by ${delta > 0 ? `+${delta}` : delta}d ✓`);
            } catch (err) {
              handleAuthUiError(err);
            }
          } else {
            showToast(`Shifted ${st.entries.length} workouts by ${delta > 0 ? `+${delta}` : delta}d`);
          }
        });
      });

      // One-click Step Palette
      document.querySelectorAll("[data-add-preset]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const z = getLiveZones();
          const preset = btn.dataset.addPreset;
          if (preset === "warmup") {
            st.draft.workout.steps.push(makeStep("Warmup", "Easy aerobic jog", 600, "warmup", z.easy.range));
          } else if (preset === "easy") {
            st.draft.workout.steps.push(makeStep("Easy Aerobic", "Conversational effort", 1800, "interval", z.easy.range));
          } else if (preset === "threshold") {
            st.draft.workout.steps.push(makeStep("Threshold Cruise", "Comfortably hard rhythm", 900, "interval", z.threshold.range));
          } else if (preset === "interval") {
            st.draft.workout.steps.push(makeStep("VO2max Rep", "Strong relaxed form", 180, "interval", z.interval.range));
          } else if (preset === "cooldown") {
            st.draft.workout.steps.push(makeStep("Cooldown", "Easy relaxed jog", 600, "cooldown", z.easy.range));
          } else if (preset === "repeat") {
            st.draft.workout.steps.push({
              stepName: "4x Threshold Reps",
              stepType: "repeat",
              numberOfIterations: 4,
              steps: [
                makeStep("Threshold Rep", "Smooth controlled pace", 300, "interval", z.threshold.range),
                makeStep("Jog Recovery", "Easy float", 90, "recovery", null),
              ],
            });
          }
          st.focusedStep = st.draft.workout.steps.length - 1;
          renderBuilder();
        });
      });

      // Preferences Modal (Firestore backed)
      const prefsModal = $("prefs-modal");
      if (prefsModal && $("open-prefs-modal")) {
        $("open-prefs-modal").addEventListener("click", () => prefsModal.classList.remove("hidden"));
        $("close-prefs-modal").addEventListener("click", () => prefsModal.classList.add("hidden"));
        prefsModal.addEventListener("click", (e) => {
          if (e.target === prefsModal) prefsModal.classList.add("hidden");
        });
        if (window.location.hash === "#preferences") prefsModal.classList.remove("hidden");
        $("save-prefs-modal-btn").addEventListener("click", async () => {
          const prefsPayload = {
            units: st.unit,
            philosophy: st.phil,
            distance: st.dist,
            goalTime: st.time,
            runsPerWeek: st.days,
            longRunDay: st.longDay,
            longRunMaxMin: Number($("p-long-max")?.value) || 120,
            easyCapMin: Number($("p-easy-cap")?.value) || 45,
            easyHrCap: Number($("p-easy-hr")?.value) || 0,
            commitments: ($("p-commitments")?.value || "").trim() ? [{ label: $("p-commitments").value.trim() }] : [],
            races: ($("p-race-date")?.value || "") ? [{ date: $("p-race-date").value, priority: "A", distance: st.dist }] : [],
          };
          try {
            if (window.OGCFirebase) {
              await window.OGCFirebase.savePreferences(prefsPayload);
            }
            prefsModal.classList.add("hidden");
            showToast("Preferences saved to your account ✓");
          } catch (err) {
            handleAuthUiError(err);
          }
        });
      }

      // In-App AI Coach Drawer (/api/coach with Firebase ID token)
      const coachDrawer = $("coach-drawer");
      const coachMsgs = [{ role: "assistant", content: "Ask me to add a workout, build a taper week, or adjust your schedule. Paste a free Gemini, Claude, or OpenAI key above." }];
      const renderCoachMsgs = () => {
        const box = $("coach-messages");
        if (!box) return;
        box.innerHTML = coachMsgs
          .map((m, idx) => {
            const addBtn =
              Array.isArray(m.add) && m.add.length && !m.applied
                ? `<div style="margin-top:8px;"><button class="btn btn-primary btn-xs" data-apply-coach="${idx}">Add ${m.add.length} workout${m.add.length > 1 ? "s" : ""} to Calendar</button></div>`
                : m.applied
                  ? `<div class="muted" style="font-size:11px;margin-top:6px;">✓ Added to your calendar</div>`
                  : "";
            return `<div class="c-msg ${m.role}">${esc(m.content)}${addBtn}</div>`;
          })
          .join("");
        box.scrollTop = box.scrollHeight;
        box.querySelectorAll("[data-apply-coach]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const msg = coachMsgs[Number(btn.dataset.applyCoach)];
            try {
              for (const item of msg.add || []) {
                const entry = { id: `w-${Date.now()}-${Math.floor(Math.random() * 999)}`, date: item.date, workout: item.workout };
                if (window.OGCFirebase) await window.OGCFirebase.saveWorkout(entry);
                else st.entries.push(entry);
              }
              msg.applied = true;
              renderCoachMsgs();
              renderCalendar();
              showToast("Saved coach workouts to your calendar ✓");
            } catch (err) {
              handleAuthUiError(err);
            }
          });
        });
      };

      if (coachDrawer && $("open-coach-drawer")) {
        $("open-coach-drawer").addEventListener("click", () => {
          coachDrawer.classList.remove("hidden");
          renderCoachMsgs();
        });
        $("close-coach-drawer").addEventListener("click", () => coachDrawer.classList.add("hidden"));
        $("coach-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          const text = $("coach-input").value.trim();
          if (!text) return;
          coachMsgs.push({ role: "user", content: text });
          $("coach-input").value = "";
          renderCoachMsgs();
          try {
            const token = window.OGCFirebase ? await window.OGCFirebase.getIdToken() : null;
            if (!token) return;
            const resp = await fetch("/api/coach", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                provider: $("c-provider").value,
                apiKey: $("c-apikey").value.trim(),
                messages: coachMsgs.map((m) => ({ role: m.role, content: m.content })),
                preferences: { units: st.unit, philosophy: st.phil, distance: st.dist, goalTime: st.time, runsPerWeek: st.days, longRunDay: st.longDay },
              }),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || "Coach request failed");
            coachMsgs.push({ role: "assistant", content: data.reply, add: data.add || [] });
            renderCoachMsgs();
          } catch (err) {
            handleAuthUiError(err);
            coachMsgs.push({ role: "assistant", content: err.message || "Could not reach coach right now." });
            renderCoachMsgs();
          }
        });
      }

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          if (prefsModal) prefsModal.classList.add("hidden");
          if (coachDrawer) coachDrawer.classList.add("hidden");
        }
      });

      $("b-name").addEventListener("input", (e) => {
        st.draft.workout.name = e.target.value;
        $("b-json-out").textContent = JSON.stringify(cleanWorkoutForExport(st.draft.workout), null, 2);
      });
      $("b-date").addEventListener("change", (e) => (st.draft.date = e.target.value));
      $("b-sport").addEventListener("change", (e) => {
        st.draft.workout.type = e.target.value;
        $("b-json-out").textContent = JSON.stringify(cleanWorkoutForExport(st.draft.workout), null, 2);
      });
      $("b-desc").addEventListener("input", (e) => {
        st.draft.workout.description = e.target.value;
        $("b-json-out").textContent = JSON.stringify(cleanWorkoutForExport(st.draft.workout), null, 2);
      });

      $("b-save-btn").addEventListener("click", async () => {
        if (!st.draft.workout.steps.length) return showToast("Add at least one step");
        try {
          const copy = JSON.parse(JSON.stringify(st.draft));
          const res = await resolveSingleDayConflict(copy.date, st.selectedId, copy.workout.name);
          if (res.action === "cancel") return;
          copy.date = res.date;
          st.draft.date = res.date;
          if (window.OGCFirebase) {
            const savedId = await window.OGCFirebase.saveWorkout(copy);
            if (!savedId) return;
            copy.id = savedId;
            st.selectedId = savedId;
          }
          const idx = st.entries.findIndex((e) => e.id === copy.id);
          if (idx >= 0) st.entries[idx] = copy;
          else st.entries.push(copy);
          renderCalendar();
          renderBuilder();
          showToast(`Saved to ${copy.date} ✓`);
        } catch (err) {
          handleAuthUiError(err);
        }
      });

      $("b-delete-btn").addEventListener("click", async () => {
        const targetId = st.selectedId;
        if (!targetId) return;
        try {
          if (window.OGCFirebase) {
            await window.OGCFirebase.deleteWorkout(targetId);
          }
          st.entries = st.entries.filter((e) => e.id !== targetId);
          st.selectedId = st.entries[0]?.id || null;
          st.draft = st.entries[0] ? JSON.parse(JSON.stringify(st.entries[0])) : null;
          renderCalendar();
          renderBuilder();
          showToast("Removed from calendar");
        } catch (err) {
          handleAuthUiError(err);
        }
      });

      $("b-copy-json").addEventListener("click", async () => {
        await navigator.clipboard.writeText(JSON.stringify(cleanWorkoutForExport(st.draft.workout), null, 2));
        showToast("Copied Garmin workout JSON ✓");
      });

      $("b-copy-prompt").addEventListener("click", async () => {
        const prompt = `Upload and schedule this workout on ${st.draft.date} using open-garmin-coach:\n\n${JSON.stringify(cleanWorkoutForExport(st.draft.workout), null, 2)}`;
        await navigator.clipboard.writeText(prompt);
        showToast("Copied MCP prompt ✓");
      });

      $("w-export-btn")?.addEventListener("click", async () => {
        if (!st.entries.length) return showToast("Add or generate at least one workout first");
        const choice = await askConflictChoice({
          title: "Export Your Training Plan",
          desc: `${st.entries.length} planned run${st.entries.length === 1 ? "" : "s"} ready to export.`,
          options: [
            {
              value: "ics",
              label: "Add to Apple / Google Calendar (.ics)",
              detail: "Downloads a calendar file you can double click to add all runs to your phone calendar.",
            },
            {
              value: "json",
              label: "Copy Plan Backup (JSON)",
              detail: "Copies all workouts in Garmin compatible JSON format for backup or MCP.",
            },
          ],
        });
        if (choice === "ics") {
          const ics = buildICS(st.entries);
          const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "open-garmin-coach-plan.ics";
          a.click();
          URL.revokeObjectURL(a.href);
          showToast("Downloaded .ics calendar ✓");
        } else if (choice === "json") {
          const payload = {
            items: st.entries.map((e) => ({ date: e.date, workout: cleanWorkoutForExport(e.workout) })),
            delay_seconds: 1.0,
          };
          await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
          showToast(`Copied ${payload.items.length} workouts ✓`);
        }
      });

      $("w-push-all-btn")?.addEventListener("click", async () => {
        const todayIso = isoDate(new Date());
        const upcoming = st.entries.filter((e) => e.date >= todayIso);
        if (!upcoming.length) return showToast("No upcoming planned runs to send — generate or add one first");
        if (!st.garminConnected) {
          openGarminModal();
          return;
        }
        const choice = await askConflictChoice({
          title: `Send ${upcoming.length} run${upcoming.length === 1 ? "" : "s"} to your Garmin watch?`,
          desc: "Each upcoming planned workout will be uploaded and scheduled on your Garmin Connect calendar.",
          options: [
            {
              value: "push",
              label: `Send all ${upcoming.length} upcoming runs now`,
              detail: "Syncs automatically to your Forerunner next time Garmin Connect syncs.",
            },
          ],
        });
        if (choice !== "push") return;
        const btn = $("w-push-all-btn");
        btn.disabled = true;
        let sent = 0;
        try {
          for (const entry of upcoming) {
            btn.textContent = `Sending ${sent + 1}/${upcoming.length}…`;
            await garminAuthedFetch("/api/garmin/push", {
              method: "POST",
              body: JSON.stringify({
                workout: cleanWorkoutForExport(entry.workout),
                date: entry.date,
              }),
            });
            sent++;
          }
          showToast(`Sent ${sent} workout${sent === 1 ? "" : "s"} to your Garmin watch ✓`);
          await syncGarminCalendar();
        } catch (err) {
          showToast(`Sent ${sent}/${upcoming.length}: ${err.message || "stopped early"}`);
        } finally {
          btn.disabled = false;
          renderCalendar();
        }
      });

      // ---------------- CONNECT GARMIN MODAL, CALENDAR SYNC & SEND TO WATCH ----------------
      const garminModal = $("garmin-modal");
      const showGmError = (msg) => {
        const box = $("gm-error");
        if (!box) return;
        if (!msg) {
          box.textContent = "";
          box.classList.add("hidden");
        } else {
          box.textContent = msg;
          box.classList.remove("hidden");
        }
      };

      const renderGarminStatus = () => {
        const navBtn = $("garmin-connect-btn");
        const bar = $("garmin-profile-bar");
        const connPanel = $("garmin-connected-panel");
        const signPanel = $("garmin-signin-panel");
        const p = st.garminProfile;
        if (st.garminConnected) {
          if (navBtn) {
            navBtn.textContent = "Garmin ✓";
            navBtn.classList.add("garmin-linked");
          }
          const stats = [];
          if (p?.vo2max) stats.push(`VO2max ${p.vo2max}`);
          if (p?.restingHr) stats.push(`RHR ${p.restingHr} bpm`);
          if (p?.weeklyKm) stats.push(`${p.weeklyKm} km (7d)`);
          const statStr = stats.join(" · ") || "Connected to Garmin Connect";
          if (bar) {
            bar.classList.remove("hidden");
            $("gp-name").textContent = p?.displayName || "Garmin Connected";
            $("gp-stats").textContent = statStr;
          }
          if (connPanel && signPanel) {
            connPanel.classList.remove("hidden");
            signPanel.classList.add("hidden");
            $("gm-connected-name").textContent = p?.displayName || "Garmin Connected";
            $("gm-connected-meta").textContent = statStr;
          }
        } else {
          if (navBtn) {
            navBtn.textContent = "Connect Garmin";
            navBtn.classList.remove("garmin-linked");
          }
          if (bar) bar.classList.add("hidden");
          if (connPanel && signPanel) {
            connPanel.classList.add("hidden");
            signPanel.classList.remove("hidden");
          }
        }
      };

      const garminAuthedFetch = async (url, opts = {}) => {
        const token = window.OGCFirebase ? await window.OGCFirebase.getIdToken() : null;
        if (!token) throw new Error("Sign in with Google first to link your Garmin session.");
        const resp = await fetch(url, {
          ...opts,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...(opts.headers || {}),
          },
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || `Request failed (${resp.status})`);
        return data;
      };

      const syncGarminCalendar = async () => {
        if (!st.garminConnected) return;
        try {
          const y = st.cursor.getFullYear();
          const m = st.cursor.getMonth();
          const data = await garminAuthedFetch(`/api/garmin/calendar?year=${y}&month=${m}`);
          st.garminItems = Array.isArray(data.items) ? data.items : [];
          renderCalendar();
          showToast(`Synced ${st.garminItems.length} Garmin calendar items ✓`);
        } catch (err) {
          showToast(err.message || "Could not sync Garmin calendar");
        }
      };

      const checkGarminStatus = async () => {
        if (!window.OGCFirebase?.auth?.currentUser) return;
        try {
          const data = await garminAuthedFetch("/api/garmin/status");
          st.garminConnected = Boolean(data.connected);
          st.garminProfile = data.profile || null;
          renderGarminStatus();
          if (st.garminConnected) syncGarminCalendar();
        } catch {
          // ignore silent check
        }
      };

      const openGarminModal = () => {
        if (!garminModal) return;
        showGmError("");
        renderGarminStatus();
        garminModal.classList.remove("hidden");
      };

      if (garminModal) {
        $("garmin-connect-btn")?.addEventListener("click", openGarminModal);
        $("gp-manage-btn")?.addEventListener("click", openGarminModal);
        $("gp-sync-cal-btn")?.addEventListener("click", syncGarminCalendar);
        $("gm-sync-now-btn")?.addEventListener("click", async () => {
          await syncGarminCalendar();
          garminModal.classList.add("hidden");
        });
        $("close-garmin-modal")?.addEventListener("click", () => garminModal.classList.add("hidden"));
        garminModal.addEventListener("click", (e) => {
          if (e.target === garminModal) garminModal.classList.add("hidden");
        });
        document.addEventListener("keydown", (e) => {
          if (e.key === "Escape") garminModal.classList.add("hidden");
        });

        $("gm-tab-creds")?.addEventListener("click", () => {
          $("gm-tab-creds").classList.add("active");
          $("gm-tab-token").classList.remove("active");
          $("gm-creds-form").classList.remove("hidden");
          $("gm-mfa-form").classList.add("hidden");
          $("gm-token-form").classList.add("hidden");
          showGmError("");
        });
        $("gm-tab-token")?.addEventListener("click", () => {
          $("gm-tab-token").classList.add("active");
          $("gm-tab-creds").classList.remove("active");
          $("gm-token-form").classList.remove("hidden");
          $("gm-creds-form").classList.add("hidden");
          $("gm-mfa-form").classList.add("hidden");
          showGmError("");
        });
        $("gm-mfa-back")?.addEventListener("click", () => {
          $("gm-mfa-form").classList.add("hidden");
          $("gm-creds-form").classList.remove("hidden");
          showGmError("");
        });

        $("gm-creds-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          showGmError("");
          const btn = $("gm-login-submit");
          btn.disabled = true;
          btn.textContent = "Connecting…";
          try {
            const data = await garminAuthedFetch("/api/garmin/login", {
              method: "POST",
              body: JSON.stringify({
                email: $("gm-email").value.trim(),
                password: $("gm-password").value,
                domain: $("gm-domain").value,
              }),
            });
            $("gm-password").value = "";
            if (data.status === "needs_mfa") {
              $("gm-creds-form").classList.add("hidden");
              $("gm-mfa-form").classList.remove("hidden");
              $("gm-mfa-code").focus();
            } else {
              st.garminConnected = true;
              st.garminProfile = data.profile || null;
              renderGarminStatus();
              garminModal.classList.add("hidden");
              showToast("Connected to Garmin Connect ✓");
              await syncGarminCalendar();
            }
          } catch (err) {
            handleAuthUiError(err);
            showGmError(err.message || "Could not connect to Garmin.");
          } finally {
            btn.disabled = false;
            btn.textContent = "Connect Garmin";
          }
        });

        $("gm-mfa-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          showGmError("");
          const btn = $("gm-mfa-submit");
          btn.disabled = true;
          btn.textContent = "Verifying…";
          try {
            const data = await garminAuthedFetch("/api/garmin/mfa", {
              method: "POST",
              body: JSON.stringify({ code: $("gm-mfa-code").value.trim() }),
            });
            $("gm-mfa-code").value = "";
            st.garminConnected = true;
            st.garminProfile = data.profile || null;
            renderGarminStatus();
            garminModal.classList.add("hidden");
            showToast("Connected to Garmin Connect ✓");
            await syncGarminCalendar();
          } catch (err) {
            showGmError(err.message || "MFA verification failed.");
          } finally {
            btn.disabled = false;
            btn.textContent = "Verify & Connect";
          }
        });

        $("gm-token-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          showGmError("");
          const btn = $("gm-token-submit");
          btn.disabled = true;
          btn.textContent = "Connecting…";
          try {
            const data = await garminAuthedFetch("/api/garmin/import-token", {
              method: "POST",
              body: JSON.stringify({ token: $("gm-token-input").value.trim() }),
            });
            $("gm-token-input").value = "";
            st.garminConnected = true;
            st.garminProfile = data.profile || null;
            renderGarminStatus();
            garminModal.classList.add("hidden");
            showToast("Connected to Garmin Connect ✓");
            await syncGarminCalendar();
          } catch (err) {
            handleAuthUiError(err);
            showGmError(err.message || "Could not import Garmin token.");
          } finally {
            btn.disabled = false;
            btn.textContent = "Connect with Token";
          }
        });

        $("gm-copy-token-btn")?.addEventListener("click", async () => {
          try {
            const data = await garminAuthedFetch("/api/garmin/export-token");
            if (data?.garthToken) {
              await navigator.clipboard.writeText(data.garthToken);
              showToast("Copied Garmin session token ✓");
            }
          } catch (err) {
            showToast(err.message || "Could not copy token");
          }
        });

        const MAC_CMD =
          "curl -LsSf https://astral.sh/uv/install.sh | sh && ~/.local/bin/uvx --from git+https://github.com/Danish-588/open-garmin-coach.git open-garmin-coach login --export-token";
        const WIN_CMD =
          'powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"; uvx --from git+https://github.com/Danish-588/open-garmin-coach.git open-garmin-coach login --export-token';

        $("gm-os-mac")?.addEventListener("click", () => {
          $("gm-os-mac").classList.add("active");
          $("gm-os-win").classList.remove("active");
          if ($("gm-setup-cmd")) $("gm-setup-cmd").textContent = MAC_CMD;
          if ($("gm-os-hint")) {
            $("gm-os-hint").innerHTML =
              "On Mac: press <strong>⌘ + Space</strong>, type <strong>Terminal</strong>, press Enter, then paste this line &amp; press Enter:";
          }
        });
        $("gm-os-win")?.addEventListener("click", () => {
          $("gm-os-win").classList.add("active");
          $("gm-os-mac").classList.remove("active");
          if ($("gm-setup-cmd")) $("gm-setup-cmd").textContent = WIN_CMD;
          if ($("gm-os-hint")) {
            $("gm-os-hint").innerHTML =
              "On Windows: click <strong>Start</strong>, type <strong>PowerShell</strong>, press Enter, then paste this line &amp; press Enter:";
          }
        });

        $("gm-copy-uvx-inline")?.addEventListener("click", async (ev) => {
          const cmd = $("gm-setup-cmd")?.textContent?.trim() || MAC_CMD;
          await navigator.clipboard.writeText(cmd);
          ev.target.textContent = "Copied ✓";
          setTimeout(() => (ev.target.textContent = "Copy"), 1800);
        });

        $("gm-disconnect-btn")?.addEventListener("click", async () => {
          try {
            await garminAuthedFetch("/api/garmin/disconnect", { method: "POST" });
            st.garminConnected = false;
            st.garminProfile = null;
            st.garminItems = [];
            renderGarminStatus();
            renderCalendar();
            garminModal.classList.add("hidden");
            showToast("Disconnected Garmin Connect");
          } catch (err) {
            showToast(err.message || "Could not disconnect");
          }
        });
      }

      $("b-push-garmin-btn")?.addEventListener("click", async () => {
        if (!st.garminConnected) {
          openGarminModal();
          return;
        }
        if (!st.draft?.workout?.steps?.length) return showToast("Add at least one step first");
        const btn = $("b-push-garmin-btn");
        btn.disabled = true;
        btn.textContent = "Sending…";
        try {
          const data = await garminAuthedFetch("/api/garmin/push", {
            method: "POST",
            body: JSON.stringify({
              workout: cleanWorkoutForExport(st.draft.workout),
              date: st.draft.date || null,
            }),
          });
          showToast(`Sent to Garmin Connect${data.date ? ` for ${data.date}` : ""} ✓`);
          await syncGarminCalendar();
        } catch (err) {
          showToast(err.message || "Could not send workout to Garmin");
        } finally {
          btn.disabled = false;
          btn.textContent = "Send to Watch";
        }
      });

      // Start with a clean empty calendar until user generates a block, adds a run, or signs in to load saved workouts
      renderTemplates();
      renderCalendar();
      renderBuilder();

      // Subscribe to live Firestore workouts & preferences when signed in
      const attachCloud = () => {
        if (!window.OGCFirebase) return;
        window.OGCFirebase.subscribeUserData({
          onAuth: (user) => {
            updateAuthButton(user);
            if (user) checkGarminStatus();
            else {
              st.garminConnected = false;
              st.garminProfile = null;
              st.garminItems = [];
              renderGarminStatus();
            }
          },
          onWorkouts: (items) => {
            if (Date.now() < st.suppressCloudSyncUntil) return;
            st.entries = items;
            if (items.length > 0) {
              if (!st.entries.some((e) => e.id === st.selectedId)) {
                st.selectedId = items[0].id;
                st.draft = JSON.parse(JSON.stringify(items[0]));
              }
            } else {
              st.selectedId = null;
              st.draft = null;
            }
            renderCalendar();
            renderBuilder();
          },
          onPreferences: (p) => {
            if (!p) return;
            st.unit = p.units || st.unit;
            st.phil = p.philosophy || st.phil;
            st.dist = p.distance || st.dist;
            st.time = p.goalTime || st.time;
            st.days = p.runsPerWeek || st.days;
            st.longDay = p.longRunDay ?? st.longDay;
            if ($("w-phil")) $("w-phil").value = st.phil;
            if ($("w-dist")) $("w-dist").value = st.dist;
            if ($("w-time")) $("w-time").value = st.time;
            if ($("w-days")) $("w-days").value = String(st.days);
            if ($("w-long-day")) $("w-long-day").value = String(st.longDay);
            if ($("p-long-max")) $("p-long-max").value = String(p.longRunMaxMin || 120);
            if ($("p-easy-cap")) $("p-easy-cap").value = String(p.easyCapMin || 45);
            if ($("p-easy-hr")) $("p-easy-hr").value = String(p.easyHrCap || 0);
            if ($("p-commitments") && p.commitments?.[0]?.label) $("p-commitments").value = p.commitments[0].label;
            if ($("p-race-date") && p.races?.[0]?.date) $("p-race-date").value = p.races[0].date;
            syncAllCustomSelects();
            renderTemplates();
            renderBuilder();
          },
        });
      };
      if (window.OGCFirebase) attachCloud();
      else setTimeout(attachCloud, 350);
    }

    function updateAuthButton(user) {
      const btn = $("auth-btn");
      if (!btn) return;
      if (user) {
        const first = (user.displayName || user.email || "Signed in").split(" ")[0];
        btn.textContent = `${first} · Sign out`;
        btn.classList.remove("btn-primary");
        btn.classList.add("btn-secondary");
        btn.dataset.signedIn = "1";
      } else {
        btn.textContent = "Sign in with Google";
        btn.classList.add("btn-primary");
        btn.classList.remove("btn-secondary");
        btn.dataset.signedIn = "0";
      }
    }

    function handleAuthUiError(err) {
      if (!err) return;
      const banner = $("auth-fallback-banner");
      if (banner && err.standaloneUrl) {
        banner.innerHTML = `<span>Sign in popup was blocked in this frame.</span>
          <a href="${esc(err.standaloneUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-xs">Open in Browser to Sign In</a>`;
        banner.classList.remove("hidden");
      } else {
        showToast(err.message || "Action could not complete");
      }
    }

    function initGlobalAuth() {
      const btn = $("auth-btn");
      if (!btn) return;
      btn.addEventListener("click", async () => {
        if (!window.OGCFirebase) return;
        try {
          if (btn.dataset.signedIn === "1") {
            await window.OGCFirebase.signOutUser();
            showToast("Signed out");
          } else {
            await window.OGCFirebase.signInWithGoogle();
            showToast("Signed in with Google ✓");
          }
        } catch (err) {
          handleAuthUiError(err);
        }
      });

      const attachAuthOnly = () => {
        if (!window.OGCFirebase || document.body.dataset.page === "workouts") return;
        window.OGCFirebase.subscribeUserData({
          onAuth: (user) => updateAuthButton(user),
          onWorkouts: () => {},
          onPreferences: () => {},
        });
      };
      if (window.OGCFirebase) attachAuthOnly();
      else setTimeout(attachAuthOnly, 350);
    }

    /* -------- PAGE 3: LEARN & CALCULATORS -------- */
    function initLearnPage() {
      let unit = "km";

      const renderPhilosophies = () => {
        $("l-phil-grid").innerHTML = Object.values(PHILOSOPHIES)
          .map(
            (p) => `<article class="phil-card">
              <div>
                <span class="phil-meta">${esc(p.bestFor)}</span>
                <h3>${esc(p.name)}</h3>
              </div>
              <div class="phil-suggested">
                ${(p.suggested || []).map((tag) => `<span class="phil-tag mono">${esc(tag)}</span>`).join("")}
              </div>
              <div>
                <div class="intensity-bar" title="Easy ${p.dist[0]}% / Moderate ${p.dist[1]}% / Hard ${p.dist[2]}%">
                  <div class="ib-easy" style="width:${p.dist[0]}%"></div>
                  <div class="ib-mod" style="width:${p.dist[1]}%"></div>
                  <div class="ib-hard" style="width:${p.dist[2]}%"></div>
                </div>
                <div class="ib-legend mono"><span>Easy ${p.dist[0]}%</span><span>Mod ${p.dist[1]}%</span><span>Hard ${p.dist[2]}%</span></div>
              </div>
              <ul class="phil-points">${p.points.map((pt) => `<li>${esc(pt)}</li>`).join("")}</ul>
              <div class="phil-sig"><strong>Signature:</strong> ${esc(p.signature)}</div>
              <a class="pathway-link" href="workouts.html?phil=${encodeURIComponent(p.id)}">Build a block with ${esc(p.name)} →</a>
            </article>`
          )
          .join("");
      };

      const renderZonesCalc = () => {
        const dist = $("l-z-dist").value;
        const time = $("l-z-time").value;
        const maxHr = parseInt($("l-z-maxhr").value, 10) || null;
        const rhr = parseInt($("l-z-rhr").value, 10) || null;
        const z = calculateZones({ distanceKey: dist, inputValue: time, unit, maxHr, restingHr: rhr });

        $("l-vdot-badge").textContent = `VDOT ${z.vdot}`;
        const rows = [
          ["Easy (E)", z.easy.label, z.easy.hr || "—", "Aerobic base & recovery"],
          ["Marathon (M)", z.marathon.label, z.marathon.hr || "—", "Sustained race rhythm"],
          ["Threshold (T)", z.threshold.label, z.threshold.hr || "—", "Lactate clearance"],
          ["Interval (I)", z.interval.label, z.interval.hr || "—", "VO2max power"],
          ["Repetition (R)", z.repetition.label, z.repetition.hr || "—", "Economy & speed"],
        ];
        $("l-zones-body").innerHTML = rows
          .map(([n, p, h, d]) => `<tr><td><strong>${n}</strong></td><td class="mono">${p}</td><td class="mono">${h}</td><td class="muted">${d}</td></tr>`)
          .join("");
        $("l-equiv-races").innerHTML = Object.entries(z.equiv)
          .map(([k, v]) => `<span class="info-pill mono">${k}: ${v}</span>`)
          .join("");
      };

      const renderRaceCalc = () => {
        const distKey = $("l-r-dist").value;
        const dist = DISTANCES[distKey] || DISTANCES.marathon;
        const tSec = parseTimeToSec($("l-r-time").value) || parseTimeToSec(dist.defaultTime);
        const strat = $("l-r-strat").value;
        const basePaceKm = tSec / 60 / dist.km;

        const splits =
          dist.km >= 40
            ? [10, 21.1, 30, 38, dist.km]
            : dist.km >= 20
              ? [5, 10, 15, dist.km]
              : [Math.round(dist.km * 0.25 * 10) / 10, Math.round(dist.km * 0.5 * 10) / 10, Math.round(dist.km * 0.75 * 10) / 10, dist.km];

        const factors =
          strat === "negative_split"
            ? splits.map((_, i) => 1.02 - (0.04 * i) / Math.max(1, splits.length - 1))
            : strat === "conservative_start"
              ? splits.map((_, i) => (i === 0 ? 1.035 : 0.992))
              : splits.map(() => 1.0);

        let prevKm = 0;
        let elapsed = 0;
        $("l-splits-body").innerHTML = splits
          .map((cp, i) => {
            const segKm = cp - prevKm;
            prevKm = cp;
            const pace = basePaceKm * factors[i];
            elapsed += segKm * pace * 60;
            const cpLabel = unit === "mi" ? `${(cp * 0.621371).toFixed(1)} mi` : `${cp.toFixed(1)} km`;
            return `<tr><td class="mono">${cpLabel}</td><td class="mono">${formatPace(pace, unit)}</td><td class="mono">${formatDurationHMS(elapsed)}</td></tr>`;
          })
          .join("");

        const totalMin = Math.round(tSec / 60);
        if (totalMin >= 75) {
          const cues = [];
          for (let m = 35; m <= totalMin - 20; m += 35) {
            cues.push(`<span class="info-pill mono">${m} min · 1 gel (25 to 30g carbs) + water</span>`);
          }
          $("l-fueling").innerHTML = `<span style="font-size:12px;font-weight:600;color:var(--muted);">FUELING CUES</span><div class="pill-row" style="margin-top:0;">${cues.join("")}</div>`;
        } else {
          $("l-fueling").innerHTML = `<p class="muted" style="font-size:13px;">Under 75 min: hydrate beforehand; gels are optional.</p>`;
        }
      };

      $("l-unit-km").addEventListener("click", () => {
        unit = "km";
        $("l-unit-km").classList.add("active");
        $("l-unit-mi").classList.remove("active");
        renderZonesCalc();
        renderRaceCalc();
      });
      $("l-unit-mi").addEventListener("click", () => {
        unit = "mi";
        $("l-unit-mi").classList.add("active");
        $("l-unit-km").classList.remove("active");
        renderZonesCalc();
        renderRaceCalc();
      });

      ["l-z-dist", "l-z-time", "l-z-maxhr", "l-z-rhr"].forEach((id) => $(id).addEventListener("input", renderZonesCalc));
      ["l-r-dist", "l-r-time", "l-r-strat"].forEach((id) => $(id).addEventListener("input", renderRaceCalc));
      $("l-r-dist").addEventListener("change", () => {
        $("l-r-time").value = DISTANCES[$("l-r-dist").value].defaultTime;
        renderRaceCalc();
      });

      renderPhilosophies();
      renderZonesCalc();
      renderRaceCalc();
    }

    /* -------- COHESIVE CUSTOM DROPDOWN ENHANCER (PORTALED TO BODY) -------- */
    let _ogcSelectGlobalBound = false;
    let _ogcOpenMenuState = null;

    function closeAllCustomSelects(exceptWrap = null) {
      if (_ogcOpenMenuState && _ogcOpenMenuState.wrap !== exceptWrap) {
        const { wrap, menu, trigger } = _ogcOpenMenuState;
        wrap.classList.remove("open", "drop-up");
        trigger.setAttribute("aria-expanded", "false");
        menu.classList.remove("ogc-portaled");
        menu.style.top = "";
        menu.style.left = "";
        menu.style.width = "";
        menu.style.minWidth = "";
        wrap.appendChild(menu);
        _ogcOpenMenuState = null;
      }
    }

    function syncCustomSelect(sel) {
      if (!sel || !sel._ogcSync) return;
      sel._ogcSync();
    }

    function syncAllCustomSelects(root = document) {
      root.querySelectorAll("select").forEach((sel) => syncCustomSelect(sel));
    }

    function enhanceCustomSelects(root = document) {
      if (!_ogcSelectGlobalBound) {
        _ogcSelectGlobalBound = true;
        document.addEventListener("click", (e) => {
          if (!e.target.closest(".ogc-select") && !e.target.closest(".ogc-select-menu")) {
            closeAllCustomSelects();
          }
        });
        document.addEventListener("keydown", (e) => {
          if (e.key === "Escape") closeAllCustomSelects();
        });
        window.addEventListener("resize", () => closeAllCustomSelects(), { passive: true });
        window.addEventListener(
          "scroll",
          (e) => {
            if (_ogcOpenMenuState && e.target !== _ogcOpenMenuState.menu) closeAllCustomSelects();
          },
          { passive: true, capture: true }
        );
      }

      root.querySelectorAll("select").forEach((sel) => {
        if (sel.dataset.ogcEnhanced === "1") {
          syncCustomSelect(sel);
          return;
        }
        sel.dataset.ogcEnhanced = "1";
        sel.classList.add("ogc-native-hidden");
        sel.tabIndex = -1;

        const wrap = document.createElement("div");
        wrap.className = "ogc-select";
        sel.parentNode.insertBefore(wrap, sel);
        wrap.appendChild(sel);

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "ogc-select-trigger";
        trigger.setAttribute("aria-haspopup", "listbox");
        trigger.setAttribute("aria-expanded", "false");
        if (sel.getAttribute("aria-label")) trigger.setAttribute("aria-label", sel.getAttribute("aria-label"));
        trigger.innerHTML = `<span class="ogc-select-label"></span><svg class="ogc-select-caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>`;

        const menu = document.createElement("div");
        menu.className = "ogc-select-menu";
        menu.setAttribute("role", "listbox");

        wrap.appendChild(trigger);
        wrap.appendChild(menu);

        const sync = () => {
          const selectedOpt = sel.options[sel.selectedIndex] || sel.options[0];
          trigger.querySelector(".ogc-select-label").textContent = selectedOpt ? selectedOpt.textContent : "";
          menu.innerHTML = Array.from(sel.options)
            .map((opt, i) => {
              const isSel = i === sel.selectedIndex;
              return `<button type="button" class="ogc-select-option${isSel ? " selected" : ""}" role="option" aria-selected="${isSel}" data-val="${esc(opt.value)}">
                <span>${esc(opt.textContent)}</span>
                <span class="ogc-select-check" aria-hidden="true">✓</span>
              </button>`;
            })
            .join("");
          menu.querySelectorAll(".ogc-select-option").forEach((optBtn) => {
            optBtn.addEventListener("click", (ev) => {
              ev.stopPropagation();
              const nextVal = optBtn.dataset.val;
              if (sel.value !== nextVal) {
                sel.value = nextVal;
                sel.dispatchEvent(new Event("input", { bubbles: true }));
                sel.dispatchEvent(new Event("change", { bubbles: true }));
              }
              sync();
              closeAllCustomSelects();
              trigger.focus();
            });
          });
        };

        sel._ogcSync = sync;
        sel.addEventListener("change", sync);
        sync();

        trigger.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const willOpen = !wrap.classList.contains("open");
          closeAllCustomSelects();
          if (willOpen) {
            sync();
            const rect = trigger.getBoundingClientRect();
            const menuWidth = Math.max(rect.width, 130);
            document.body.appendChild(menu);
            menu.classList.add("ogc-portaled");
            menu.style.minWidth = `${menuWidth}px`;
            menu.style.width = `${menuWidth}px`;
            const menuH = Math.min(248, menu.scrollHeight || 180);
            const spaceBelow = window.innerHeight - rect.bottom;
            const openUp = spaceBelow < menuH + 14 && rect.top > menuH + 14;
            const topPos = openUp ? Math.max(8, rect.top - menuH - 6) : Math.min(window.innerHeight - menuH - 8, rect.bottom + 6);
            const leftPos = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.left));
            menu.style.top = `${topPos}px`;
            menu.style.left = `${leftPos}px`;
            wrap.classList.toggle("drop-up", openUp);
            wrap.classList.add("open");
            trigger.setAttribute("aria-expanded", "true");
            _ogcOpenMenuState = { wrap, menu, trigger };
          }
        });
      });
    }

    const boot = () => {
      initTheme();
      initGlobalAuth();
      const page = document.body.dataset.page || "home";
      if (page === "home") initHomePage();
      else if (page === "workouts") initWorkoutsPage();
      else if (page === "learn") initLearnPage();
      enhanceCustomSelects(document);
    };

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      PHILOSOPHIES,
      DISTANCES,
      calculateZones,
      generateSampleWeek,
      buildBulkPayload,
    };
  }
})();
