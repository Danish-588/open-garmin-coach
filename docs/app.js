/* open-garmin-coach GitHub Pages landing + interactive demo
 * Also exports PHILOSOPHIES, DISTANCES, calculateZones, generateSampleWeek,
 * and buildBulkPayload for CI validation against make_payload().
 */
(() => {
  "use strict";

  const PHILOSOPHIES = {
    daniels: { id: "daniels", name: "Jack Daniels (VDOT)", summary: "Structured E / M / T / I / R paces calibrated to current fitness." },
    pfitzinger: { id: "pfitzinger", name: "Pfitzinger", summary: "High aerobic volume with mid-week medium-long runs and marathon finishes." },
    higdon: { id: "higdon", name: "Hal Higdon", summary: "Accessible weekly progression built around consistent easy mileage." },
    polarized: { id: "polarized", name: "80/20 Polarized", summary: "80% truly easy aerobic running paired with 20% crisp high-intensity work." },
    hansons: { id: "hansons", name: "Hansons Method", summary: "Cumulative fatigue with steady tempo work and capped long runs." },
    norwegian: { id: "norwegian", name: "Norwegian Singles", summary: "Controlled sub-threshold repeats that maximize aerobic stimulus with low fatigue." },
    trail: { id: "trail", name: "Trail & Ultra", summary: "Time-on-feet endurance, sustained uphill strength, and effort-based pacing." },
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

  function formatPace(minPerKm, unit = "km") {
    const val = unit === "mi" ? minPerKm * 1.60934 : minPerKm;
    const totalSec = Math.round(val * 60);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, "0")}/${unit}`;
  }

  function calculateZones({ distanceKey = "half", inputMode = "goal", inputValue = "1:42:00", unit = "km" }) {
    const dist = DISTANCES[distanceKey] || DISTANCES.half;
    let tSec = parseTimeToSec(inputValue);
    if (!tSec || tSec < 300) {
      tSec = parseTimeToSec(dist.defaultTime);
    }
    const basePaceKm = tSec / 60 / dist.km;
    // Estimate equivalent 10K pace via Riegel exponent (1.06)
    const pace10k = basePaceKm * Math.pow(10.0 / dist.km, 0.06);

    const easyFast = +(pace10k * 1.18).toFixed(2);
    const easySlow = +(pace10k * 1.28).toFixed(2);
    const marathonFast = +(pace10k * 1.06).toFixed(2);
    const marathonSlow = +(pace10k * 1.1).toFixed(2);
    const thresholdFast = +(pace10k * 0.99).toFixed(2);
    const thresholdSlow = +(pace10k * 1.03).toFixed(2);
    const intervalFast = +(pace10k * 0.91).toFixed(2);
    const intervalSlow = +(pace10k * 0.95).toFixed(2);

    return {
      unit,
      easy: { range: [easyFast, easySlow], label: `${formatPace(easyFast, unit)}–${formatPace(easySlow, unit)}` },
      marathon: { range: [marathonFast, marathonSlow], label: `${formatPace(marathonFast, unit)}–${formatPace(marathonSlow, unit)}` },
      threshold: { range: [thresholdFast, thresholdSlow], label: `${formatPace(thresholdFast, unit)}–${formatPace(thresholdSlow, unit)}` },
      interval: { range: [intervalFast, intervalSlow], label: `${formatPace(intervalFast, unit)}–${formatPace(intervalSlow, unit)}` },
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

  function generateSampleWeek({ philosophyId = "daniels", distanceKey = "half", zones, daysPerWeek = 5 }) {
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
    // Sunday long run, Tuesday quality A, plus remaining days
    slots[6] = longRun;
    slots[1] = qualityA;
    if (days >= 3) slots[3] = days >= 5 ? qualityB : easyRun(45, true);
    if (days >= 4) slots[5] = easyRun(40, false);
    if (days >= 5) slots[2] = easyRun(45, true);
    if (days >= 6) slots[4] = easyRun(35, false);
    if (days >= 7) slots[0] = easyRun(35, false);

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
      const { kind: _omit, ...cleanWorkout } = slot.workout;
      items.push({ date: iso, workout: cleanWorkout });
    }
    return { items, delay_seconds: 1.0 };
  }

  function estimateWorkoutMinutes(workout) {
    if (!workout || !Array.isArray(workout.steps)) return 0;
    let total = 0;
    for (const s of workout.steps) {
      if (s.stepType === "repeat" && Array.isArray(s.steps)) {
        const inner = s.steps.reduce((acc, st) => acc + (st.stepDuration || 0), 0);
        total += inner * (s.numberOfIterations || 1);
      } else {
        total += s.stepDuration || 0;
      }
    }
    return Math.round(total / 60);
  }

  /* ---- Browser Interactive UI ---- */
  if (typeof document !== "undefined") {
    const ui = {
      philosophyId: "daniels",
      distanceKey: "half",
      timeStr: "1:42:00",
      daysPerWeek: 5,
      unit: "km",
      week: [],
      selectedDay: 1,
      dragFrom: null,
      activeLayer: 0,
    };

    const $ = (id) => document.getElementById(id);

    function drawWatchFace(workout, zones) {
      const canvas = $("watch-face-canvas");
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = w * 0.44;

      ctx.clearRect(0, 0, w, h);

      // Subtle AMOLED radial depth
      const bgGrad = ctx.createRadialGradient(cx, cy - 30, 20, cx, cy, r);
      bgGrad.addColorStop(0, "#101622");
      bgGrad.addColorStop(1, "#040609");
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
      ctx.fill();

      const kind = workout?.kind || "quality";
      const accent = kind === "quality" ? "#f59e0b" : kind === "long" ? "#3b82f6" : "#38bdf8";

      // Outer pace gauge arc
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath();
      ctx.arc(cx, cy, r - 18, Math.PI * 0.78, Math.PI * 2.22);
      ctx.stroke();

      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 18, Math.PI * 0.78, Math.PI * 1.82);
      ctx.stroke();

      // Top label
      ctx.fillStyle = accent;
      ctx.font = "600 18px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(kind === "quality" ? "WORKOUT" : kind === "long" ? "LONG RUN" : "EASY RUN", cx, cy - 76);

      // Main duration
      const mins = estimateWorkoutMinutes(workout);
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 66px 'JetBrains Mono', monospace";
      ctx.fillText(`${mins}:00`, cx, cy + 8);

      // Target pace
      const paceLabel =
        kind === "quality"
          ? zones.threshold.label
          : kind === "long"
            ? zones.easy.label
            : zones.easy.label;
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 22px 'JetBrains Mono', monospace";
      ctx.fillText(paceLabel, cx, cy + 56);

      // Workout title truncated
      const title = (workout?.name || "Rest Day").slice(0, 24);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 16px Inter, sans-serif";
      ctx.fillText(title, cx, cy + 100);
    }

    function setShowcaseLayer(idx) {
      ui.activeLayer = idx;
      document.querySelectorAll(".watch-layer").forEach((el) => {
        el.classList.toggle("active", Number(el.dataset.layer) === idx);
      });
      document.querySelectorAll(".stage-dot").forEach((el) => {
        el.classList.toggle("active", Number(el.dataset.goto) === idx);
      });
      document.querySelectorAll(".story-step").forEach((el) => {
        el.classList.toggle("active", Number(el.dataset.step) === idx);
      });
    }

    function renderDemo() {
      const zones = calculateZones({
        distanceKey: ui.distanceKey,
        inputValue: ui.timeStr,
        unit: ui.unit,
      });

      $("demo-zones").innerHTML = [
        ["Easy", zones.easy.label],
        ["Marathon", zones.marathon.label],
        ["Threshold", zones.threshold.label],
        ["Interval", zones.interval.label],
      ]
        .map(([lbl, val]) => `<div class="zone-pill"><span>${lbl}</span><strong class="mono">${val}</strong></div>`)
        .join("");

      const grid = $("demo-week-grid");
      grid.innerHTML = ui.week
        .map((slot) => {
          const w = slot.workout;
          const card = w
            ? `<div class="run-card ${w.kind}${ui.selectedDay === slot.dayIndex ? " selected" : ""}" draggable="true" data-day="${slot.dayIndex}">
                <span class="run-title">${w.name}</span>
                <span class="run-meta mono">${estimateWorkoutMinutes(w)} min</span>
              </div>`
            : `<span class="rest-label">Rest</span>`;
          return `<div class="day-col" data-day="${slot.dayIndex}">
            <span class="day-head">${slot.dayLabel}</span>
            ${card}
          </div>`;
        })
        .join("");

      grid.querySelectorAll(".run-card").forEach((card) => {
        card.addEventListener("click", () => {
          ui.selectedDay = Number(card.dataset.day);
          setShowcaseLayer(0);
          renderDemo();
        });
        card.addEventListener("dragstart", () => {
          ui.dragFrom = Number(card.dataset.day);
        });
      });

      grid.querySelectorAll(".day-col").forEach((col) => {
        col.addEventListener("dragover", (e) => {
          if (ui.dragFrom === null) return;
          e.preventDefault();
          col.classList.add("drag-over");
        });
        col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
        col.addEventListener("drop", (e) => {
          e.preventDefault();
          col.classList.remove("drag-over");
          const to = Number(col.dataset.day);
          const from = ui.dragFrom;
          ui.dragFrom = null;
          if (from === null || from === to) return;
          const tmp = ui.week[to].workout;
          ui.week[to].workout = ui.week[from].workout;
          ui.week[from].workout = tmp;
          ui.selectedDay = to;
          renderDemo();
        });
      });

      const activeSlot = ui.week[ui.selectedDay] || ui.week.find((s) => s.workout);
      const activeWorkout = activeSlot?.workout || null;
      drawWatchFace(activeWorkout, zones);

      const sel = $("demo-selected-card");
      if (activeWorkout) {
        const chips = activeWorkout.steps
          .map((s) => {
            if (s.stepType === "repeat") return `<span class="step-chip">${s.stepName}</span>`;
            return `<span class="step-chip">${s.stepName} · ${Math.round((s.stepDuration || 0) / 60)}m</span>`;
          })
          .join("");
        sel.innerHTML = `<div>
          <strong>${activeSlot.dayLabel} · ${activeWorkout.name}</strong>
          <p class="muted">${activeWorkout.description}</p>
        </div>
        <div class="step-chips">${chips}</div>`;
      } else {
        sel.innerHTML = `<p class="muted">Click any workout card to inspect its structured Garmin steps.</p>`;
      }
    }

    function rebuildWeek() {
      const zones = calculateZones({
        distanceKey: ui.distanceKey,
        inputValue: ui.timeStr,
        unit: ui.unit,
      });
      ui.week = generateSampleWeek({
        philosophyId: ui.philosophyId,
        distanceKey: ui.distanceKey,
        zones,
        daysPerWeek: ui.daysPerWeek,
      });
      const firstActive = ui.week.find((s) => s.workout);
      ui.selectedDay = firstActive ? firstActive.dayIndex : 1;
      renderDemo();
    }

    function initPage() {
      // Theme
      const saved = localStorage.getItem("ogc-landing-theme") || "light";
      document.documentElement.setAttribute("data-theme", saved);
      $("theme-toggle").addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem("ogc-landing-theme", next);
      });

      // Populate selects
      $("demo-philosophy").innerHTML = Object.values(PHILOSOPHIES)
        .map((p) => `<option value="${p.id}">${p.name}</option>`)
        .join("");
      $("demo-distance").innerHTML = Object.entries(DISTANCES)
        .map(([k, d]) => `<option value="${k}"${k === ui.distanceKey ? " selected" : ""}>${d.label}</option>`)
        .join("");

      $("demo-philosophy").addEventListener("change", (e) => {
        ui.philosophyId = e.target.value;
        rebuildWeek();
      });
      $("demo-distance").addEventListener("change", (e) => {
        ui.distanceKey = e.target.value;
        ui.timeStr = DISTANCES[ui.distanceKey].defaultTime;
        $("demo-time").value = ui.timeStr;
        rebuildWeek();
      });
      $("demo-time").addEventListener("change", (e) => {
        ui.timeStr = e.target.value;
        rebuildWeek();
      });
      $("demo-days").addEventListener("input", (e) => {
        ui.daysPerWeek = Number(e.target.value);
        $("demo-days-val").textContent = String(ui.daysPerWeek);
        rebuildWeek();
      });
      $("unit-km").addEventListener("click", () => {
        ui.unit = "km";
        $("unit-km").classList.add("active");
        $("unit-mi").classList.remove("active");
        renderDemo();
      });
      $("unit-mi").addEventListener("click", () => {
        ui.unit = "mi";
        $("unit-mi").classList.add("active");
        $("unit-km").classList.remove("active");
        renderDemo();
      });

      // Scroll-driven watch layer transitions via IntersectionObserver
      const steps = document.querySelectorAll(".story-step");
      if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                setShowcaseLayer(Number(entry.target.dataset.step));
              }
            }
          },
          { rootMargin: "-35% 0px -35% 0px", threshold: 0.1 }
        );
        steps.forEach((s) => io.observe(s));
      }
      document.querySelectorAll(".stage-dot").forEach((dot) => {
        dot.addEventListener("click", () => setShowcaseLayer(Number(dot.dataset.goto)));
      });

      // Copy install command
      $("copy-install-btn").addEventListener("click", async () => {
        const text = $("install-cmd").textContent.trim();
        try {
          await navigator.clipboard.writeText(text);
          $("copy-install-btn").textContent = "Copied ✓";
          setTimeout(() => ($("copy-install-btn").textContent = "Copy"), 1800);
        } catch {
          $("copy-install-btn").textContent = "Copy manually";
        }
      });

      rebuildWeek();
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initPage);
    } else {
      initPage();
    }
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
