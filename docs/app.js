/**
 * open-garmin-coach — Athlete-First Calendar, Multi-Event & AI Coach App
 * Zero-build vanilla JS. Keeps Node CommonJS exports for CI validation against make_payload().
 */
(function (root) {
  "use strict";

  const KM_PER_MILE = 1.60934;
  const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const PROFILE_STORAGE_KEY = "ogc_athlete_profile_v10";

  const DISTANCES = {
    "5k": { label: "5K", km: 5, defaultTime: "22:30" },
    "10k": { label: "10K", km: 10, defaultTime: "46:30" },
    half: { label: "Half Marathon", km: 21.0975, defaultTime: "1:42:00" },
    marathon: { label: "Marathon", km: 42.195, defaultTime: "3:30:00" },
    ultra50k: { label: "50K Ultra", km: 50, defaultTime: "5:00:00" },
  };

  const PHILOSOPHIES = {
    daniels: {
      id: "daniels",
      name: "Daniels VDOT (Balanced Quality)",
      summary: "Structured Easy, Threshold, and Interval paces anchored to your current fitness.",
    },
    polarized: {
      id: "polarized",
      name: "80/20 Polarized (Low Stress)",
      summary: "80% genuinely easy aerobic running paired with 20% crisp high-quality intervals.",
    },
    pfitzinger: {
      id: "pfitzinger",
      name: "Aerobic Endurance (Medium-Long Focus)",
      summary: "High aerobic durability built through mid-week medium-long runs and marathon-pace finishes.",
    },
    higdon: {
      id: "higdon",
      name: "Accessible Progression",
      summary: "Approachable mileage build centered on a consistent weekend long run and generous recovery.",
    },
    hansons: {
      id: "hansons",
      name: "Cumulative Fatigue",
      summary: "Consistent weekday rhythm with goal-pace tempo runs and capped Sunday long runs.",
    },
    norwegian: {
      id: "norwegian",
      name: "Sub-Threshold Controlled",
      summary: "Repeatable threshold cruise intervals with short recoveries to build aerobic speed safely.",
    },
    trail_ultra: {
      id: "trail_ultra",
      name: "Trail & Ultra (Time on Feet)",
      summary: "Effort-guided hill repeats and long time-on-feet outings built for varied terrain.",
    },
  };

  const ZONE_FEELS = {
    easy: "Conversational · aerobic base",
    marathon: "Steady race rhythm",
    threshold: "Comfortably hard · ~1h effort",
    interval: "Strong VO2max · 3–5 min reps",
    repetition: "Fast crisp form · short strides",
  };

  /* ------------------------------------------------------------------------
     Daniels & Gilbert (1979) VDOT + Karvonen HR + Race Pacing Math
     ------------------------------------------------------------------------ */
  function parseDurationSeconds(str) {
    if (!str || typeof str !== "string") return null;
    const parts = str.trim().split(":").map(Number);
    if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
    return `${m}:${String(rem).padStart(2, "0")}`;
  }

  function formatPace(minPerKm, unit = "km") {
    const val = unit === "mi" ? minPerKm * KM_PER_MILE : minPerKm;
    const m = Math.floor(val);
    let s = Math.round((val - m) * 60);
    if (s === 60) return `${m + 1}:00`;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function round2(n) { return Math.round(n * 100) / 100; }

  function vdotFromRace(distKm, timeSec) {
    const t = timeSec / 60;
    const v = (distKm * 1000) / t;
    const vo2 = -4.6 + 0.182258 * v + 0.000104 * v * v;
    const pct = 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
    return vo2 / pct;
  }

  function velocityForVo2(vo2) {
    const a = 0.000104;
    const b = 0.182258;
    const c = -4.6 - vo2;
    return (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
  }

  function minPerKmForFraction(vdot, frac) {
    const v = velocityForVo2(vdot * frac);
    return 1000 / v;
  }

  function predictRaceSeconds(vdot, distKm) {
    let lo = distKm * 150;
    let hi = distKm * 720;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (vdotFromRace(distKm, mid) > vdot) lo = mid;
      else hi = mid;
    }
    return Math.round((lo + hi) / 2);
  }

  function calculateZones({ distanceKey = "marathon", inputMode = "goal", inputValue = "3:30:00", unit = "km" }) {
    const dist = DISTANCES[distanceKey] || DISTANCES.marathon;
    let vdot = 46;
    if (inputMode === "vo2max") {
      const num = parseFloat(String(inputValue));
      if (!num || num < 25 || num > 88) return null;
      vdot = num;
    } else if (inputMode === "easy") {
      const sec = parseDurationSeconds(String(inputValue));
      if (!sec || sec < 150 || sec > 900) return null;
      const mpk = (sec / 60) / (unit === "mi" ? KM_PER_MILE : 1);
      // Invert easy midpoint (~0.695 VO2)
      const v = 1000 / mpk;
      vdot = (-4.6 + 0.182258 * v + 0.000104 * v * v) / 0.695;
    } else {
      const sec = parseDurationSeconds(String(inputValue));
      if (!sec || sec < 600) return null;
      vdot = vdotFromRace(dist.km, sec);
    }

    const v = Math.max(25, Math.min(85, vdot));
    const band = (loFrac, hiFrac) => {
      const fast = round2(minPerKmForFraction(v, hiFrac));
      const slow = round2(minPerKmForFraction(v, loFrac));
      return { fast, slow, range: [fast, slow] };
    };

    const goalSec = inputMode === "goal"
      ? (parseDurationSeconds(String(inputValue)) || predictRaceSeconds(v, dist.km))
      : predictRaceSeconds(v, dist.km);

    return {
      vdot: Math.round(v * 10) / 10,
      goalSec,
      easy: band(0.65, 0.74),
      marathon: band(0.79, 0.84),
      threshold: band(0.86, 0.88),
      interval: band(0.95, 1.0),
      repetition: band(1.05, 1.1),
      predictions: {
        "5k": predictRaceSeconds(v, 5),
        "10k": predictRaceSeconds(v, 10),
        half: predictRaceSeconds(v, 21.0975),
        marathon: predictRaceSeconds(v, 42.195),
      },
    };
  }

  function calculateHrZones(maxHr, restingHr) {
    const max = Number(maxHr);
    if (!max || max < 100 || max > 240) return null;
    const rest = Number(restingHr);
    const useHrr = rest && rest >= 30 && rest < max - 30;
    const pcts = [
      ["Z1", 0.50, 0.60],
      ["Z2", 0.60, 0.70],
      ["Z3", 0.70, 0.80],
      ["Z4", 0.80, 0.90],
      ["Z5", 0.90, 1.00],
    ];
    return {
      method: useHrr ? "Karvonen HRR" : "%Max HR",
      zones: pcts.map(([name, lo, hi]) => ({
        name,
        lo: Math.round(useHrr ? rest + (max - rest) * lo : max * lo),
        hi: Math.round(useHrr ? rest + (max - rest) * hi : max * hi),
      })),
    };
  }

  function computeRaceStrategy(distanceKey, totalSec, strategy = "negative_split") {
    const dist = DISTANCES[distanceKey] || DISTANCES.marathon;
    const stepKm = dist.km <= 10 ? 1 : 5;
    const cps = [];
    for (let pos = stepKm; pos < dist.km - 0.1; pos += stepKm) cps.push(Number(pos.toFixed(1)));
    cps.push(Number(dist.km.toFixed(1)));

    let prev = 0;
    const raw = cps.map((cp) => {
      const len = cp - prev;
      const mid = (prev + len / 2) / dist.km;
      let w = 1;
      if (strategy === "negative_split") w = 1.015 - 0.03 * mid;
      else if (strategy === "conservative_start") w = mid < 0.25 ? 1.025 : mid < 0.8 ? 0.995 : 0.985;
      prev = cp;
      return { cp, len, weighted: len * w };
    });

    const sumW = raw.reduce((acc, r) => acc + r.weighted, 0);
    let elapsed = 0;
    const splits = raw.map((r) => {
      const segSec = totalSec * (r.weighted / sumW);
      elapsed += segSec;
      return {
        checkpointKm: r.cp,
        paceMpk: (segSec / r.len) / 60,
        elapsedSec: Math.round(elapsed),
      };
    });

    const gels = [];
    if (totalSec >= 4500) {
      let t = 35;
      let n = 1;
      while (t < totalSec / 60 - 15) {
        gels.push({ min: t, label: `Gel #${n} (${t}m)` });
        t += 35;
        n += 1;
      }
    }
    return { splits, gels };
  }

  /* ------------------------------------------------------------------------
     Structured Workout Builders (100% compatible with make_payload)
     ------------------------------------------------------------------------ */
  function paceStep(stepName, stepType, seconds, zoneObj, zoneKey, desc = "") {
    return {
      stepName,
      stepDescription: desc || stepName,
      endConditionType: "time",
      stepDuration: Math.max(60, Math.round(seconds)),
      stepType,
      _zone: zoneKey || stepType,
      target: zoneObj
        ? { type: "pace", value: [zoneObj.fast, zoneObj.slow], unit: "min_per_km" }
        : { type: "no target", value: null, unit: null },
    };
  }

  function createTemplateWorkout(kind, { capMinutes = 55, phase = "Build", mult = 1, weekNum = 1, zones }) {
    const capSec = Math.max(20, capMinutes) * 60;
    const prefix = `W${String(weekNum).padStart(2, "0")}`;

    if (kind === "threshold") {
      const reps = capMinutes >= 65 ? 5 : capMinutes >= 50 ? 4 : 3;
      const repSec = capMinutes >= 55 ? 360 : 300;
      return {
        name: `${prefix} · ${reps}×${repSec / 60}m Threshold Cruise`,
        description: `${phase} threshold session (${reps}×${repSec / 60} min with 60s float jog).`,
        type: "running",
        _slot: "quality",
        steps: [
          paceStep("Warm-up", "warmup", 600, zones.easy, "warmup", "Easy aerobic jog"),
          {
            stepName: `${reps}× Threshold Cruise`,
            stepType: "repeat",
            numberOfIterations: reps,
            steps: [
              paceStep("Threshold", "interval", repSec, zones.threshold, "threshold", "Controlled T effort"),
              paceStep("Float Recovery", "recovery", 60, null, "recovery", "Relaxed jog"),
            ],
          },
          paceStep("Cool-down", "cooldown", 600, zones.easy, "cooldown", "Easy jog down"),
        ],
      };
    }

    if (kind === "vo2max") {
      const reps = capMinutes >= 55 ? 6 : 5;
      return {
        name: `${prefix} · ${reps}×3m VO2max Intervals`,
        description: `${phase} VO2max speedwork (${reps}×3 min hard, 2 min easy jog recovery).`,
        type: "running",
        _slot: "quality",
        steps: [
          paceStep("Warm-up", "warmup", 600, zones.easy, "warmup"),
          {
            stepName: `${reps}× 3m Intervals`,
            stepType: "repeat",
            numberOfIterations: reps,
            steps: [
              paceStep("VO2max Rep", "interval", 180, zones.interval, "interval"),
              paceStep("Easy Jog", "recovery", 120, null, "recovery"),
            ],
          },
          paceStep("Cool-down", "cooldown", 600, zones.easy, "cooldown"),
        ],
      };
    }

    if (kind === "long") {
      const durSec = Math.min(capSec, Math.round(5400 * mult));
      const finishSec = phase === "Build" || phase === "Peak" ? Math.min(1800, Math.round(durSec * 0.28)) : 0;
      const steps = [
        paceStep("Aerobic Long Run", "interval", Math.max(1200, durSec - finishSec), zones.easy, "easy", "Conversational pace + hydration"),
      ];
      if (finishSec >= 600) {
        steps.push(paceStep("Marathon Pace Finish", "interval", finishSec, zones.marathon, "marathon", "Strong controlled finish"));
      }
      return {
        name: `${prefix} · Endurance Long Run`,
        description: `${phase} long run (~${Math.round(durSec / 60)} min). Practice race-day fluids & gels.`,
        type: "running",
        _slot: "long",
        steps,
      };
    }

    if (kind === "trail_hills") {
      return {
        name: `${prefix} · Trail Hill Repeats`,
        description: "6×90s uphill surges by effort with easy downhill jogs.",
        type: "running",
        _slot: "quality",
        steps: [
          paceStep("Warm-up", "warmup", 600, zones.easy, "warmup"),
          {
            stepName: "6× Uphill Surges",
            stepType: "repeat",
            numberOfIterations: 6,
            steps: [
              paceStep("Hill Climb", "interval", 90, null, "threshold", "Strong uphill cadence"),
              paceStep("Jog Down", "recovery", 120, null, "recovery"),
            ],
          },
          paceStep("Cool-down", "cooldown", 600, zones.easy, "cooldown"),
        ],
      };
    }

    if (kind === "cross") {
      const dur = Math.min(capSec, 2700);
      return {
        name: `${prefix} · Strength & Mobility`,
        description: "Runner strength, core stability, and mobility work.",
        type: "strength",
        _slot: "cross",
        steps: [
          paceStep("Warm-up Mobility", "warmup", 300, null, "cross"),
          paceStep("Strength Circuit", "interval", Math.max(600, dur - 600), null, "cross", "Single-leg, glutes, core"),
          paceStep("Stretch & Cool-down", "cooldown", 300, null, "cross"),
        ],
      };
    }

    // Default: Easy + Strides
    const baseSec = Math.max(1200, Math.min(capSec - 360, Math.round(2100 * mult)));
    return {
      name: `${prefix} · Easy Run + Strides`,
      description: `${phase} conversational aerobic run finished with 4 relaxed 20s strides.`,
      type: "running",
      _slot: "easy",
      steps: [
        paceStep("Easy Aerobic", "interval", baseSec, zones.easy, "easy"),
        {
          stepName: "4× Strides",
          stepType: "repeat",
          numberOfIterations: 4,
          steps: [
            paceStep("Stride", "interval", 20, zones.repetition, "interval", "Fast relaxed form"),
            paceStep("Walk / Jog", "recovery", 40, null, "recovery"),
          ],
        },
      ],
    };
  }

  function estimateSeconds(step) {
    if (!step) return 0;
    if (step.stepType === "repeat") {
      const inner = (step.steps || []).reduce((acc, s) => acc + estimateSeconds(s), 0);
      return inner * (step.numberOfIterations || 1);
    }
    if (step.endConditionType === "distance" && step.stepDistance) {
      const km = step.distanceUnit === "m" ? step.stepDistance / 1000 : step.distanceUnit === "mile" ? step.stepDistance * KM_PER_MILE : step.stepDistance;
      return Math.round(km * 300);
    }
    return Number(step.stepDuration || 300);
  }

  function workoutTotalSeconds(workout) {
    if (!workout || !Array.isArray(workout.steps)) return 0;
    return workout.steps.reduce((acc, s) => acc + estimateSeconds(s), 0);
  }

  function stripInternalFields(workout) {
    const cleanStep = (s) => {
      const out = { stepName: s.stepName, stepType: s.stepType };
      if (s.stepType === "repeat") {
        out.numberOfIterations = s.numberOfIterations || 1;
        out.steps = (s.steps || []).map(cleanStep);
      } else {
        out.stepDescription = s.stepDescription || s.stepName;
        out.endConditionType = s.endConditionType || "time";
        if (out.endConditionType === "distance") {
          out.stepDistance = s.stepDistance || 1;
          out.distanceUnit = s.distanceUnit || "km";
        } else {
          out.stepDuration = Math.max(10, Math.round(s.stepDuration || 300));
        }
        out.target = s.target || { type: "no target", value: null, unit: null };
      }
      return out;
    };
    return {
      name: workout.name || "Structured Workout",
      description: workout.description || "",
      type: workout.type || "running",
      steps: (workout.steps || []).map(cleanStep),
    };
  }

  /* ------------------------------------------------------------------------
     Date & Schedule Helpers (CI-Compatible Exports Included)
     ------------------------------------------------------------------------ */
  function nextMondayIso() {
    const d = new Date();
    const offset = (8 - d.getDay()) % 7 || 7;
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  }

  function addDaysIso(iso, delta) {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  }

  function phaseForWeek(idx, total, deloadEvery = 4) {
    if (total === 1) return { phase: "Build", mult: 1.0 };
    if (idx === total - 1) return { phase: "Taper", mult: 0.72 };
    if (total >= 6 && idx === total - 2) return { phase: "Taper", mult: 0.84 };
    if (deloadEvery >= 3 && (idx + 1) % deloadEvery === 0) return { phase: "Deload", mult: 0.78 };
    const ratio = idx / Math.max(1, total - 1);
    if (ratio < 0.35) return { phase: "Base", mult: 0.88 + ratio * 0.35 };
    if (ratio < 0.72) return { phase: "Build", mult: 1.0 + (ratio - 0.35) * 0.3 };
    return { phase: "Peak", mult: 1.08 };
  }

  function generateSampleWeek({ philosophyId = "daniels", distanceKey = "marathon", zones, daysPerWeek = 5, startDate }) {
    const monday = startDate || nextMondayIso();
    const patterns = {
      3: ["off", "quality", "off", "easy", "off", "off", "long"],
      4: ["off", "quality", "off", "easy", "off", "easy", "long"],
      5: ["off", "quality", "easy", "quality", "off", "easy", "long"],
      6: ["easy", "quality", "easy", "quality", "off", "easy", "long"],
      7: ["easy", "quality", "easy", "quality", "easy", "easy", "long"],
    };
    const pat = patterns[daysPerWeek] || patterns[5];
    let qCount = 0;
    const days = DAY_KEYS.map((dayKey, i) => {
      const slot = pat[i];
      const date = addDaysIso(monday, i);
      if (slot === "off") return { dayKey, dayLabel: DAY_LABELS[i], date, isRest: true, workout: null, totalSeconds: 0 };
      let kind = "easy";
      if (slot === "long") kind = "long";
      else if (slot === "quality") {
        qCount += 1;
        kind = philosophyId === "trail_ultra" ? "trail_hills" : qCount === 1 ? "threshold" : "vo2max";
      }
      const workout = createTemplateWorkout(kind, { capMinutes: slot === "long" ? 110 : 60, phase: "Build", mult: 1, weekNum: 1, zones });
      return { dayKey, dayLabel: DAY_LABELS[i], date, isRest: false, slot, workout, totalSeconds: workoutTotalSeconds(workout) };
    });
    return { weekNumber: 1, phase: "Build", mult: 1, days };
  }

  function generateMultiWeekBlock({
    philosophyId = "daniels",
    distanceKey = "marathon",
    totalWeeks = 6,
    deloadEvery = 4,
    startDate,
    zones,
    availability,
    blackoutDates = [],
    customWorkouts = {},
    garminCalendar = {},
  }) {
    const monday = startDate || nextMondayIso();
    const blackouts = new Set((blackoutDates || []).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)));
    const weeks = [];

    for (let w = 0; w < totalWeeks; w++) {
      const { phase, mult } = phaseForWeek(w, totalWeeks, deloadEvery);
      let qIdx = 0;
      const days = DAY_KEYS.map((dayKey, i) => {
        const date = addDaysIso(monday, w * 7 + i);
        const isBlackout = blackouts.has(date);

        // 1. User drag/edit or AI-imported override takes top priority
        if (Object.prototype.hasOwnProperty.call(customWorkouts, date)) {
          const cw = customWorkouts[date];
          if (!cw || isBlackout) {
            return { dayKey, dayLabel: DAY_LABELS[i], date, isRest: true, isBlackout, workout: null, totalSeconds: 0 };
          }
          return {
            dayKey,
            dayLabel: DAY_LABELS[i],
            date,
            isRest: false,
            isCustomized: true,
            source: cw._source || "custom",
            slot: cw._slot || "easy",
            workout: cw,
            totalSeconds: workoutTotalSeconds(cw),
          };
        }

        // 2. Existing synced Garmin calendar workout on that date
        if (!isBlackout && garminCalendar && garminCalendar[date]) {
          const gw = garminCalendar[date];
          return {
            dayKey,
            dayLabel: DAY_LABELS[i],
            date,
            isRest: false,
            source: "garmin",
            slot: gw._slot || "easy",
            workout: gw,
            totalSeconds: workoutTotalSeconds(gw),
          };
        }

        const avail = availability?.[dayKey] || { slot: i === 6 ? "long" : i === 1 || i === 3 ? "quality" : i === 2 || i === 5 ? "easy" : "off", maxMinutes: 60 };
        if (isBlackout || avail.slot === "off" || avail.maxMinutes <= 0) {
          return { dayKey, dayLabel: DAY_LABELS[i], date, isRest: true, isBlackout, workout: null, totalSeconds: 0 };
        }

        let kind = "easy";
        if (avail.slot === "long") kind = "long";
        else if (avail.slot === "cross") kind = "cross";
        else if (avail.slot === "quality") {
          qIdx += 1;
          kind = philosophyId === "trail_ultra" ? "trail_hills" : qIdx % 2 === 1 ? "threshold" : "vo2max";
        }
        const workout = createTemplateWorkout(kind, {
          capMinutes: avail.maxMinutes || 60,
          phase,
          mult,
          weekNum: w + 1,
          zones,
        });
        return {
          dayKey,
          dayLabel: DAY_LABELS[i],
          date,
          isRest: false,
          source: "plan",
          slot: avail.slot,
          workout,
          totalSeconds: workoutTotalSeconds(workout),
        };
      });

      const activeDays = days.filter((d) => !d.isRest).length;
      const totalMinutes = Math.round(days.reduce((acc, d) => acc + d.totalSeconds, 0) / 60);
      weeks.push({ weekNumber: w + 1, phase, mult, days, activeDays, totalMinutes });
    }
    return weeks;
  }

  function buildBulkPayload(weekOrWeeks) {
    const weeks = Array.isArray(weekOrWeeks) ? weekOrWeeks : [weekOrWeeks];
    const items = [];
    weeks.forEach((wk) => {
      (wk.days || []).forEach((d) => {
        if (!d.isRest && d.workout) {
          items.push({ date: d.date, workout: stripInternalFields(d.workout) });
        }
      });
    });
    return { items };
  }

  function buildIcsString(items, { calendarName = "My Garmin Training Plan", startTime = "06:30" } = {}) {
    const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    const [hh, mm] = (startTime || "06:30").split(":").map((n) => parseInt(n, 10) || 0);
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//open-garmin-coach//Training Calendar//EN",
      "CALSCALE:GREGORIAN",
      `X-WR-CALNAME:${esc(calendarName)}`,
    ];
    items.forEach((item, idx) => {
      if (!item || !item.date || !item.workout) return;
      const ymd = item.date.replace(/-/g, "");
      const durSec = Math.max(600, workoutTotalSeconds(item.workout));
      const start = new Date(`${item.date}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`);
      const end = new Date(start.getTime() + durSec * 1000);
      const fmtLocal = (dt) => `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, "0")}${String(dt.getDate()).padStart(2, "0")}T${String(dt.getHours()).padStart(2, "0")}${String(dt.getMinutes()).padStart(2, "0")}00`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:ogc-${ymd}-${idx}@open-garmin-coach`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${fmtLocal(start)}`,
        `DTEND:${fmtLocal(end)}`,
        `SUMMARY:${esc(item.workout.name)}`,
        `DESCRIPTION:${esc(item.workout.description || "Structured Garmin workout")}`,
        "END:VEVENT"
      );
    });
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  /* ------------------------------------------------------------------------
     Browser App Controller
     ------------------------------------------------------------------------ */
  if (typeof document !== "undefined") {
    const el = (id) => document.getElementById(id);
    const defaultStart = nextMondayIso();

    const state = {
      startDate: defaultStart,
      totalWeeks: 6,
      selectedWeekIdx: 0,
      calView: "week", // "week" | "month"
      monthCursor: new Date(`${defaultStart}T12:00:00Z`),
      unit: "km",
      philosophyId: "daniels",
      distanceKey: "marathon",
      inputMode: "goal",
      inputValue: "3:30:00",
      maxHr: 190,
      restHr: 50,
      strategy: "negative_split",
      selectedDate: null,
      coachNotes: "",
      events: [
        { id: "ev-1", name: "Spring Tune-Up Half", distance: "half", date: addDaysIso(defaultStart, 20), priority: "B" },
        { id: "ev-2", name: "Goal Marathon", distance: "marathon", date: addDaysIso(defaultStart, 41), priority: "A" },
      ],
      availability: {
        mon: { slot: "off", maxMinutes: 60 },
        tue: { slot: "quality", maxMinutes: 60 },
        wed: { slot: "easy", maxMinutes: 45 },
        thu: { slot: "quality", maxMinutes: 60 },
        fri: { slot: "off", maxMinutes: 60 },
        sat: { slot: "easy", maxMinutes: 50 },
        sun: { slot: "long", maxMinutes: 110 },
      },
      blackoutDates: new Set(),
      customWorkouts: {},
      garminCalendar: {},
      profile: null,
    };

    let cachedWeeks = [];
    let cachedZones = null;

    function buildWorkoutFromGarminEntry(entry, zones) {
      const dur = Math.max(900, Math.round(entry.durationSecs || 2700));
      const sport = ["running", "cycling", "swimming", "cardio", "strength"].includes(entry.sport) ? entry.sport : "running";
      return {
        name: entry.title || "Garmin Scheduled Workout",
        description: "Already scheduled on your Garmin Connect calendar. Drag to reschedule or edit steps below.",
        type: sport,
        _slot: sport === "strength" ? "cross" : dur >= 4800 ? "long" : "easy",
        _source: "garmin",
        steps: [
          paceStep("Main Session", "interval", dur, sport === "running" ? zones.easy : null, sport === "running" ? "easy" : "cross", entry.title || "Synced Garmin workout"),
        ],
      };
    }

    function applyImportedProfile(raw, persist = true) {
      if (!raw || typeof raw !== "object") return;
      state.profile = raw;
      const ath = raw.athlete || {};
      if (ath.vo2max_running) {
        state.inputMode = "vo2max";
        state.inputValue = String(ath.vo2max_running);
        el("prof-mode").value = "vo2max";
        el("prof-cal-val").value = state.inputValue;
      }
      if (ath.max_hr) { state.maxHr = ath.max_hr; el("prof-max-hr").value = ath.max_hr; }
      if (ath.resting_hr) { state.restHr = ath.resting_hr; el("prof-rest-hr").value = ath.resting_hr; }

      const zones = calculateZones({ distanceKey: state.distanceKey, inputMode: state.inputMode, inputValue: state.inputValue, unit: state.unit }) || calculateZones({});
      const calMap = {};
      (raw.upcoming_calendar || []).forEach((entry) => {
        if (entry && entry.date) {
          calMap[entry.date] = buildWorkoutFromGarminEntry(entry, zones);
        }
      });
      state.garminCalendar = calMap;

      if (persist) {
        try { localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(raw)); } catch (_) {}
      }
      renderAll();
    }

    function loadSampleAthlete() {
      const sample = {
        schema_version: 1,
        athlete: { full_name: "Alex Runner", vo2max_running: 54.0, resting_hr: 47, max_hr: 191 },
        history: { avg_weekly_run_km: 48.5, longest_run_km: 22.4 },
        upcoming_calendar: [
          { date: addDaysIso(state.startDate, 1), title: "Garmin: 4×6m Threshold", sport: "running", durationSecs: 2880 },
          { date: addDaysIso(state.startDate, 6), title: "Garmin: Sunday Long Run", sport: "running", durationSecs: 5700 },
          { date: addDaysIso(state.startDate, 8), title: "Garmin: Tempo Progression", sport: "running", durationSecs: 3000 },
        ],
      };
      applyImportedProfile(sample, true);
    }

    function buildAiCoachPrompt() {
      const zones = cachedZones || calculateZones({});
      const eventsText = state.events.length
        ? state.events.map((ev) => `- ${ev.name} (${ev.distance.toUpperCase()}, ${ev.priority}-Race) on ${ev.date}`).join("\n")
        : "- General fitness / no fixed race";
      const garminText = Object.entries(state.garminCalendar).length
        ? Object.entries(state.garminCalendar).map(([d, w]) => `- ${d}: ${w.name} (~${Math.round(workoutTotalSeconds(w) / 60)} min)`).join("\n")
        : "- None imported yet";
      const ath = state.profile?.athlete;
      const fitnessText = ath
        ? `VO2max ${ath.vo2max_running || "n/a"}, Max HR ${state.maxHr}, Resting HR ${state.restHr}, recent ${state.profile?.history?.avg_weekly_run_km || "n/a"} km/wk`
        : `Estimated VDOT ${zones.vdot}, Easy ${formatPace(zones.easy.fast, state.unit)}–${formatPace(zones.easy.slow, state.unit)} /${state.unit}, Threshold ${formatPace(zones.threshold.fast, state.unit)}–${formatPace(zones.threshold.slow, state.unit)} /${state.unit}`;

      return [
        "You are my personal running & endurance coach. Build a personalized Garmin Connect training plan that fits my real life.",
        "",
        `Plan window: ${state.totalWeeks} weeks starting ${state.startDate}`,
        `Fitness: ${fitnessText}`,
        "",
        "Target Events:",
        eventsText,
        "",
        "Already on my Garmin Calendar:",
        garminText,
        "",
        "My Schedule, Life & Preferences:",
        state.coachNotes.trim() || "Respect my weekly availability and keep hard days separated by easy or rest days.",
        "",
        "Return a JSON object (you can wrap it in ```json) matching this exact format so I can load it straight into my Garmin calendar:",
        '{ "items": [ { "date": "YYYY-MM-DD", "workout": { "name": "Workout Title", "description": "Coaching & fueling note", "type": "running", "steps": [ { "stepName": "Warm-up", "stepType": "warmup", "endConditionType": "time", "stepDuration": 600, "target": { "type": "pace", "value": [5.4, 5.8], "unit": "min_per_km" } } ] } } ] }',
      ].join("\n");
    }

    function parseAiReplyToItems(text) {
      if (!text || !text.trim()) throw new Error("Paste your AI's reply first.");
      const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const candidate = fenceMatch ? fenceMatch[1].trim() : text.trim();
      const startIdx = candidate.indexOf("{");
      const endIdx = candidate.lastIndexOf("}");
      if (startIdx === -1 || endIdx === -1) throw new Error("Could not find a JSON object in the reply.");
      const parsed = JSON.parse(candidate.slice(startIdx, endIdx + 1));
      const items = Array.isArray(parsed.items) ? parsed.items : (parsed.workout ? [parsed] : null);
      if (!items || !items.length) throw new Error("JSON needs an 'items' array of dated workouts.");
      return items.filter((it) => it && /^\d{4}-\d{2}-\d{2}$/.test(it.date) && it.workout && Array.isArray(it.workout.steps));
    }

    function syncWatch3dFromDay(day) {
      const ctrl = window.__OGC_WATCH3D__;
      if (!ctrl || !day || day.isRest || !day.workout) return;
      const totalMin = Math.round(day.totalSeconds / 60);
      const firstTarget = (day.workout.steps || [])
        .flatMap((s) => (s.stepType === "repeat" ? s.steps || [] : [s]))
        .find((s) => s.target && s.target.type === "pace" && Array.isArray(s.target.value));
      const paceTxt = firstTarget
        ? `${formatPace(firstTarget.target.value[0], state.unit)} /${state.unit}`
        : `${day.workout.type || "running"}`;
      ctrl.setWorkout({
        badge: (day.source === "garmin" ? "ON WATCH" : day.source === "ai" ? "AI COACH" : "PLANNED"),
        duration: `${totalMin}:00`,
        pace: paceTxt,
        title: day.workout.name,
        meta: `${day.dayLabel} ${day.date}`,
        accent: day.slot === "quality" ? "#f59e0b" : day.slot === "long" ? "#3b9eff" : "#14b8a6",
      });
    }

    /* ----------------------------------------------------------------------
       Rendering Functions
       ---------------------------------------------------------------------- */
    function renderEventsBar() {
      const list = el("events-list");
      list.innerHTML = "";
      if (!state.events.length) {
        list.innerHTML = `<span style="font-size:0.83rem;color:var(--ink-2);">No race scheduled — training for general fitness</span>`;
        return;
      }
      state.events
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .forEach((ev) => {
          const chip = document.createElement("span");
          chip.className = `event-chip${ev.priority !== "A" ? " b-race" : ""}`;
          chip.innerHTML = `
            <span class="prio">${ev.priority}</span>
            <span>${ev.name}</span>
            <span class="mono" style="color:var(--ink-3);font-size:0.72rem;">${ev.date}</span>
            <button type="button" aria-label="Remove ${ev.name}">×</button>
          `;
          chip.querySelector("button").addEventListener("click", () => {
            state.events = state.events.filter((x) => x.id !== ev.id);
            renderAll();
          });
          list.appendChild(chip);
        });
    }

    function renderWeekRail(weeks) {
      const rail = el("week-rail");
      rail.innerHTML = "";
      if (state.selectedWeekIdx >= weeks.length) state.selectedWeekIdx = weeks.length - 1;
      weeks.forEach((wk, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "week-pill";
        btn.dataset.phase = wk.phase;
        btn.setAttribute("aria-pressed", String(idx === state.selectedWeekIdx));
        btn.innerHTML = `<strong>Week ${wk.weekNumber}</strong><span>${wk.phase} · ${wk.totalMinutes}m</span>`;
        btn.addEventListener("click", () => {
          state.selectedWeekIdx = idx;
          state.selectedDate = null;
          renderAll();
        });
        rail.appendChild(btn);
      });
      const aw = weeks[state.selectedWeekIdx];
      el("week-summary-text").textContent = `Week ${aw.weekNumber} of ${weeks.length} (${aw.phase}) · ${aw.activeDays} sessions · ~${aw.totalMinutes} min`;
    }

    function allDaysByDate(weeks) {
      const map = {};
      weeks.forEach((w) => w.days.forEach((d) => { map[d.date] = d; }));
      return map;
    }

    function eventsOnDate(iso) {
      return state.events.filter((ev) => ev.date === iso);
    }

    function handleDropOnDate(targetDate, dayKey, activeWeek, payload, zones) {
      const dayMap = allDaysByDate(cachedWeeks);
      if (payload.type === "move-day" && payload.fromDate && payload.fromDate !== targetDate) {
        const fromDay = dayMap[payload.fromDate];
        const toDay = dayMap[targetDate];
        if (!fromDay || fromDay.isRest || !fromDay.workout) return;
        const moving = JSON.parse(JSON.stringify(fromDay.workout));
        const existing = toDay && !toDay.isRest && toDay.workout ? JSON.parse(JSON.stringify(toDay.workout)) : null;
        state.blackoutDates.delete(targetDate);
        state.customWorkouts[targetDate] = moving;
        state.customWorkouts[payload.fromDate] = existing;
        state.selectedDate = targetDate;
        renderAll();
      } else if (payload.type === "template") {
        state.blackoutDates.delete(targetDate);
        if (payload.kind === "rest") {
          state.customWorkouts[targetDate] = null;
        } else {
          const cap = state.availability[dayKey]?.maxMinutes || (payload.kind === "long" ? 105 : 55);
          const created = createTemplateWorkout(payload.kind, {
            capMinutes: cap,
            phase: activeWeek?.phase || "Build",
            mult: activeWeek?.mult || 1,
            weekNum: activeWeek?.weekNumber || 1,
            zones,
          });
          created._source = "custom";
          state.customWorkouts[targetDate] = created;
          state.selectedDate = targetDate;
        }
        renderAll();
      }
    }

    function renderWeekBoard(activeWeek, zones) {
      const board = el("dnd-board");
      board.innerHTML = "";
      const activeDays = activeWeek.days.filter((d) => !d.isRest);
      if (!state.selectedDate || !activeDays.some((d) => d.date === state.selectedDate)) {
        state.selectedDate = activeDays[0]?.date || null;
      }

      activeWeek.days.forEach((day) => {
        const col = document.createElement("div");
        col.className = "day-col";
        const cap = state.availability[day.dayKey]?.maxMinutes || 60;
        const capOpts = [30, 45, 60, 75, 90, 110, 135, 150]
          .map((m) => `<option value="${m}" ${cap === m ? "selected" : ""}>≤${m}m</option>`)
          .join("");

        col.innerHTML = `
          <div class="day-col-head">
            <span><strong>${day.dayLabel}</strong> ${day.date.slice(5)}</span>
            <select class="day-cap-sel" aria-label="${day.dayLabel} time cap">${capOpts}</select>
          </div>
        `;

        col.querySelector(".day-cap-sel").addEventListener("change", (e) => {
          state.availability[day.dayKey].maxMinutes = Number(e.target.value);
          delete state.customWorkouts[day.date];
          renderAll();
        });

        eventsOnDate(day.date).forEach((ev) => {
          const pin = document.createElement("div");
          pin.className = "race-pin";
          pin.textContent = `★ ${ev.priority}: ${ev.name}`;
          col.appendChild(pin);
        });

        if (day.isRest) {
          const rest = document.createElement("div");
          rest.className = "rest-slot";
          rest.innerHTML = `
            <span>${day.isBlackout ? "Blocked" : "Rest Day"}</span>
            <button type="button" class="micro-btn" data-quick-add>+ Add Run</button>
          `;
          rest.querySelector("[data-quick-add]").addEventListener("click", () => {
            state.blackoutDates.delete(day.date);
            const w = createTemplateWorkout("easy", { capMinutes: cap, weekNum: activeWeek.weekNumber, zones });
            w._source = "custom";
            state.customWorkouts[day.date] = w;
            state.selectedDate = day.date;
            renderAll();
          });
          col.appendChild(rest);
        } else {
          const card = document.createElement("div");
          card.className = `workout-card${day.date === state.selectedDate ? " selected" : ""}`;
          card.dataset.slot = day.slot || "easy";
          card.dataset.source = day.source || "plan";
          card.draggable = true;
          card.tabIndex = 0;

          const barSegs = (day.workout.steps || [])
            .flatMap((s) => (s.stepType === "repeat" ? Array.from({ length: s.numberOfIterations }, () => s.steps).flat() : [s]))
            .map((s) => `<span class="wc-seg ${s._zone || s.stepType}" style="width:${Math.max(5, (estimateSeconds(s) / Math.max(1, day.totalSeconds)) * 100).toFixed(1)}%"></span>`)
            .join("");

          const badgeHtml = day.source === "garmin"
            ? `<span class="source-badge">On Watch</span>`
            : day.source === "ai"
            ? `<span class="source-badge ai">AI Plan</span>`
            : "";

          card.innerHTML = `
            ${badgeHtml}
            <div class="wc-title">${day.workout.name}</div>
            <div class="wc-meta">~${Math.round(day.totalSeconds / 60)} min</div>
            <div class="wc-bar" aria-hidden="true">${barSegs}</div>
            <div class="wc-desc">${day.workout.description || ""}</div>
          `;

          card.addEventListener("click", () => {
            state.selectedDate = day.date;
            syncWatch3dFromDay(day);
            renderAll();
          });

          card.addEventListener("dragstart", (e) => {
            card.classList.add("dragging");
            e.dataTransfer.setData("application/json", JSON.stringify({ type: "move-day", fromDate: day.date }));
            e.dataTransfer.effectAllowed = "move";
          });
          card.addEventListener("dragend", () => card.classList.remove("dragging"));
          col.appendChild(card);
        }

        const foot = document.createElement("div");
        foot.className = "day-col-foot";
        foot.innerHTML = `
          <button type="button" class="micro-btn" data-toggle-block>${day.isBlackout ? "Unblock" : "Block"}</button>
          ${!day.isRest ? `<button type="button" class="micro-btn" data-make-rest>Rest</button>` : ""}
        `;
        foot.querySelector("[data-toggle-block]").addEventListener("click", () => {
          if (state.blackoutDates.has(day.date)) state.blackoutDates.delete(day.date);
          else state.blackoutDates.add(day.date);
          renderAll();
        });
        const restBtn = foot.querySelector("[data-make-rest]");
        if (restBtn) {
          restBtn.addEventListener("click", () => {
            state.customWorkouts[day.date] = null;
            renderAll();
          });
        }
        col.appendChild(foot);

        col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("drag-over"); });
        col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
        col.addEventListener("drop", (e) => {
          e.preventDefault();
          col.classList.remove("drag-over");
          let payload;
          try { payload = JSON.parse(e.dataTransfer.getData("application/json")); } catch (_) { return; }
          handleDropOnDate(day.date, day.dayKey, activeWeek, payload, zones);
        });

        board.appendChild(col);
      });
    }

    function renderMonthCalendar(weeks, zones) {
      const grid = el("month-grid");
      grid.innerHTML = "";
      const y = state.monthCursor.getUTCFullYear();
      const m = state.monthCursor.getUTCMonth();
      el("month-label").textContent = state.monthCursor.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

      const firstOfMonth = new Date(Date.UTC(y, m, 1));
      const startDow = (firstOfMonth.getUTCDay() + 6) % 7; // Monday = 0
      const startCell = new Date(Date.UTC(y, m, 1 - startDow));
      const dayMap = allDaysByDate(weeks);

      for (let i = 0; i < 42; i++) {
        const dt = new Date(startCell.getTime() + i * 86400000);
        const iso = dt.toISOString().slice(0, 10);
        const dowKey = DAY_KEYS[i % 7];
        const cell = document.createElement("div");
        cell.className = `month-cell${dt.getUTCMonth() !== m ? " other-month" : ""}`;
        cell.innerHTML = `<span class="month-cell-num">${dt.getUTCDate()}</span>`;

        eventsOnDate(iso).forEach((ev) => {
          const pin = document.createElement("div");
          pin.className = "race-pin";
          pin.textContent = `★ ${ev.name}`;
          cell.appendChild(pin);
        });

        const day = dayMap[iso];
        if (day && !day.isRest && day.workout) {
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className = `month-pill${state.selectedDate === iso ? " selected" : ""}`;
          pill.dataset.slot = day.slot || "easy";
          pill.dataset.source = day.source || "plan";
          pill.draggable = true;
          pill.textContent = `${day.source === "garmin" ? "⌚ " : ""}${day.workout.name}`;
          pill.addEventListener("click", () => {
            state.selectedDate = iso;
            syncWatch3dFromDay(day);
            renderAll();
          });
          pill.addEventListener("dragstart", (e) => {
            e.dataTransfer.setData("application/json", JSON.stringify({ type: "move-day", fromDate: iso }));
          });
          cell.appendChild(pill);
        }

        cell.addEventListener("dragover", (e) => { e.preventDefault(); cell.classList.add("drag-over"); });
        cell.addEventListener("dragleave", () => cell.classList.remove("drag-over"));
        cell.addEventListener("drop", (e) => {
          e.preventDefault();
          cell.classList.remove("drag-over");
          let payload;
          try { payload = JSON.parse(e.dataTransfer.getData("application/json")); } catch (_) { return; }
          handleDropOnDate(iso, dowKey, weeks[state.selectedWeekIdx], payload, zones);
        });

        grid.appendChild(cell);
      }
    }

    function renderEditor(zones) {
      const box = el("editor-drawer");
      const dayMap = allDaysByDate(cachedWeeks);
      const day = state.selectedDate ? dayMap[state.selectedDate] : null;
      if (!day || day.isRest || !day.workout) {
        box.innerHTML = `<p style="font-size:0.84rem;color:var(--ink-2);">Click any workout above to edit its title, steps, duration, or sport—or drag cards between days.</p>`;
        return;
      }

      const w = JSON.parse(JSON.stringify(day.workout));
      const flatSteps = (w.steps || []).flatMap((s) => (s.stepType === "repeat" ? s.steps || [] : [s]));

      box.innerHTML = `
        <div class="editor-head">
          <strong style="font-size:0.92rem;">Editing ${day.dayLabel} ${day.date} · ${w.name}</strong>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="ed-add-step" type="button" class="btn btn-secondary btn-sm">+ Add Step</button>
            <button id="ed-delete" type="button" class="btn btn-ghost btn-sm">Remove</button>
          </div>
        </div>
        <div class="editor-grid">
          <div class="field">
            <label for="ed-name">Workout Title</label>
            <input id="ed-name" class="inp" type="text" value="${(w.name || "").replace(/"/g, "&quot;")}" />
          </div>
          <div class="field">
            <label for="ed-sport">Sport</label>
            <select id="ed-sport" class="sel">
              ${["running", "cycling", "swimming", "strength", "cardio"].map((sp) => `<option value="${sp}" ${w.type === sp ? "selected" : ""}>${sp[0].toUpperCase() + sp.slice(1)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="ed-desc">Notes / Fueling Cue (saved to Garmin)</label>
            <input id="ed-desc" class="inp" type="text" value="${(w.description || "").replace(/"/g, "&quot;")}" />
          </div>
        </div>
        <div id="ed-steps" class="step-rows"></div>
      `;

      const saveEdit = () => {
        w.name = el("ed-name").value.trim() || "Custom Workout";
        w.type = el("ed-sport").value;
        w.description = el("ed-desc").value.trim();
        w._source = day.source === "garmin" ? "garmin" : "custom";
        state.customWorkouts[day.date] = w;
        renderAll();
      };

      el("ed-name").addEventListener("change", saveEdit);
      el("ed-sport").addEventListener("change", saveEdit);
      el("ed-desc").addEventListener("change", saveEdit);
      el("ed-delete").addEventListener("click", () => {
        state.customWorkouts[day.date] = null;
        renderAll();
      });
      el("ed-add-step").addEventListener("click", () => {
        w.steps = flatSteps.concat([paceStep("Aerobic Segment", "interval", 600, zones.easy, "easy")]);
        saveEdit();
      });

      const stepList = el("ed-steps");
      flatSteps.forEach((st, idx) => {
        const row = document.createElement("div");
        row.className = "step-row";
        const mins = Math.max(1, Math.round(estimateSeconds(st) / 60));
        row.innerHTML = `
          <input type="text" value="${(st.stepName || "Step").replace(/"/g, "&quot;")}" aria-label="Step title" />
          <input type="number" class="mono" min="1" max="240" value="${mins}" aria-label="Minutes" />
          <select aria-label="Intensity">
            <option value="easy" ${st._zone === "easy" ? "selected" : ""}>Easy</option>
            <option value="marathon" ${st._zone === "marathon" ? "selected" : ""}>Marathon</option>
            <option value="threshold" ${st._zone === "threshold" ? "selected" : ""}>Threshold</option>
            <option value="interval" ${st._zone === "interval" ? "selected" : ""}>Interval</option>
            <option value="recovery" ${st._zone === "recovery" || !st.target?.value ? "selected" : ""}>No Target</option>
          </select>
          <button type="button" class="btn btn-ghost btn-sm" style="padding:0;" aria-label="Remove step">×</button>
        `;
        const [nameIn, minIn, zoneSel, rmBtn] = row.children;
        const commitSteps = () => {
          const zKey = zoneSel.value;
          const zObj = zones[zKey] || null;
          flatSteps[idx] = paceStep(nameIn.value.trim() || "Step", st.stepType || "interval", Math.max(1, Number(minIn.value) || 5) * 60, zObj, zKey);
          w.steps = flatSteps;
          saveEdit();
        };
        nameIn.addEventListener("change", commitSteps);
        minIn.addEventListener("change", commitSteps);
        zoneSel.addEventListener("change", commitSteps);
        rmBtn.addEventListener("click", () => {
          if (flatSteps.length <= 1) return;
          flatSteps.splice(idx, 1);
          w.steps = flatSteps;
          saveEdit();
        });
        stepList.appendChild(row);
      });
    }

    function renderZonesAndPacing(zones) {
      const tbody = el("zones-tbody");
      tbody.innerHTML = ["easy", "marathon", "threshold", "interval", "repetition"]
        .map((k) => {
          const z = zones[k];
          const label = k[0].toUpperCase() + k.slice(1);
          return `<tr>
            <td><strong>${label}</strong></td>
            <td class="mono">${formatPace(z.fast, state.unit)}–${formatPace(z.slow, state.unit)} /${state.unit}</td>
            <td style="color:var(--ink-2);">${ZONE_FEELS[k]}</td>
          </tr>`;
        })
        .join("");

      const hr = calculateHrZones(state.maxHr, state.restHr);
      el("hr-summary").textContent = hr
        ? `Heart Rate (${hr.method}): ${hr.zones.map((z) => `${z.name} ${z.lo}–${z.hi}`).join(" · ")} bpm`
        : "";

      const strat = computeRaceStrategy(state.distanceKey, zones.goalSec, state.strategy);
      el("race-splits-tbody").innerHTML = strat.splits
        .map((sp) => `<tr>
          <td class="mono">${sp.checkpointKm} km</td>
          <td class="mono">${formatPace(sp.paceMpk, state.unit)} /${state.unit}</td>
          <td class="mono">${formatDuration(sp.elapsedSec)}</td>
        </tr>`)
        .join("");

      el("race-fuel-note").textContent = strat.gels.length
        ? `Fueling cues: ${strat.gels.map((g) => g.label).join(" · ")} (25–30g carbs + water)`
        : "Short race (< 75 min): water as needed, no gels required.";
    }

    function renderAll() {
      const zones = calculateZones({
        distanceKey: state.distanceKey,
        inputMode: state.inputMode,
        inputValue: state.inputValue,
        unit: state.unit,
      }) || calculateZones({});
      cachedZones = zones;

      cachedWeeks = generateMultiWeekBlock({
        philosophyId: state.philosophyId,
        distanceKey: state.distanceKey,
        totalWeeks: state.totalWeeks,
        startDate: state.startDate,
        zones,
        availability: state.availability,
        blackoutDates: Array.from(state.blackoutDates),
        customWorkouts: state.customWorkouts,
        garminCalendar: state.garminCalendar,
      });

      el("weeks-count-label").textContent = `${state.totalWeeks} ${state.totalWeeks === 1 ? "wk" : "wks"}`;
      el("inp-start-date").value = state.startDate;

      // Update Connect Watch pill
      const pill = el("btn-open-garmin");
      if (state.profile?.athlete) {
        const name = state.profile.athlete.full_name || state.profile.athlete.display_name || "My Watch";
        pill.textContent = `${name} · VO2 ${zones.vdot}`;
        pill.classList.add("connected");
      } else {
        pill.textContent = "Connect Watch";
        pill.classList.remove("connected");
      }

      // Context badge in AI Coach Hub
      const onWatchCount = Object.keys(state.garminCalendar).length;
      el("ai-context-badge").textContent = `${state.events.length} event${state.events.length === 1 ? "" : "s"} · ${state.totalWeeks}w · ${onWatchCount} on watch`;

      renderEventsBar();
      renderWeekRail(cachedWeeks);
      el("week-view-wrap").style.display = state.calView === "week" ? "" : "none";
      el("month-view-wrap").style.display = state.calView === "month" ? "" : "none";
      if (state.calView === "week") renderWeekBoard(cachedWeeks[state.selectedWeekIdx], zones);
      else renderMonthCalendar(cachedWeeks, zones);

      renderEditor(zones);
      renderZonesAndPacing(zones);
    }

    /* ----------------------------------------------------------------------
       Event Wiring
       ---------------------------------------------------------------------- */
    function initDom() {
      // Populate training styles dropdown (Offline tab)
      const philSel = el("sel-philosophy");
      Object.values(PHILOSOPHIES).forEach((p) => {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.name;
        philSel.appendChild(opt);
      });
      el("phil-summary").textContent = PHILOSOPHIES[state.philosophyId].summary;
      philSel.addEventListener("change", () => {
        state.philosophyId = philSel.value;
        el("phil-summary").textContent = PHILOSOPHIES[state.philosophyId].summary;
      });

      // Theme toggle
      el("theme-toggle").addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        el("theme-toggle").textContent = next === "dark" ? "Light" : "Dark";
      });

      // Draggable workout chips
      document.querySelectorAll(".drag-chip").forEach((chip) => {
        chip.addEventListener("dragstart", (e) => {
          e.dataTransfer.setData("application/json", JSON.stringify({ type: "template", kind: chip.dataset.templateKind }));
          e.dataTransfer.effectAllowed = "copy";
        });
      });

      // Multi-event drawer
      el("ev-date").value = addDaysIso(state.startDate, 28);
      el("btn-toggle-add-event").addEventListener("click", () => {
        el("add-event-drawer").classList.toggle("open");
      });
      el("btn-save-event").addEventListener("click", () => {
        const name = el("ev-name").value.trim() || "Target Race";
        const date = el("ev-date").value;
        if (!date) return;
        state.events.push({
          id: `ev-${Date.now()}`,
          name,
          distance: el("ev-distance").value,
          date,
          priority: el("ev-prio").value,
        });
        el("ev-name").value = "";
        el("add-event-drawer").classList.remove("open");
        renderAll();
      });

      // Flexible horizon controls (1..26 weeks + Fit to A-Race)
      el("inp-start-date").addEventListener("change", (e) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
          state.startDate = e.target.value;
          state.monthCursor = new Date(`${state.startDate}T12:00:00Z`);
          renderAll();
        }
      });
      el("btn-weeks-dec").addEventListener("click", () => {
        state.totalWeeks = Math.max(1, state.totalWeeks - 1);
        renderAll();
      });
      el("btn-weeks-inc").addEventListener("click", () => {
        state.totalWeeks = Math.min(26, state.totalWeeks + 1);
        renderAll();
      });
      el("btn-fit-race").addEventListener("click", () => {
        const aRace = state.events.find((e) => e.priority === "A") || state.events[0];
        if (!aRace) return;
        const diffDays = Math.round((new Date(`${aRace.date}T12:00:00Z`) - new Date(`${state.startDate}T12:00:00Z`)) / 86400000);
        if (diffDays > 0) {
          state.totalWeeks = Math.max(1, Math.min(26, Math.ceil((diffDays + 1) / 7)));
          renderAll();
        }
      });

      // Week vs Month calendar toggle
      document.querySelectorAll("[data-cal-view]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.calView = btn.dataset.calView;
          document.querySelectorAll("[data-cal-view]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
          renderAll();
        });
      });

      el("btn-month-prev").addEventListener("click", () => {
        state.monthCursor = new Date(Date.UTC(state.monthCursor.getUTCFullYear(), state.monthCursor.getUTCMonth() - 1, 1));
        renderAll();
      });
      el("btn-month-next").addEventListener("click", () => {
        state.monthCursor = new Date(Date.UTC(state.monthCursor.getUTCFullYear(), state.monthCursor.getUTCMonth() + 1, 1));
        renderAll();
      });

      // Unit toggle
      document.querySelectorAll("[data-unit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.unit = btn.dataset.unit;
          document.querySelectorAll("[data-unit]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
          renderAll();
        });
      });

      // AI Coach Tabs
      document.querySelectorAll("[data-ai-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const target = btn.dataset.aiTab;
          document.querySelectorAll("[data-ai-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
          document.querySelectorAll("[data-ai-pane]").forEach((p) => p.classList.toggle("active", p.dataset.aiPane === target));
        });
      });

      el("coach-notes").addEventListener("input", (e) => { state.coachNotes = e.target.value; });

      async function copyPromptAndNotify(label, openUrl) {
        const prompt = buildAiCoachPrompt();
        try { await navigator.clipboard.writeText(prompt); } catch (_) {}
        el("ai-launch-status").textContent = openUrl
          ? `Prompt copied! Paste (Cmd/Ctrl+V) in ${label} if it didn't pre-fill.`
          : "Coach prompt copied to clipboard.";
        if (openUrl) window.open(openUrl, "_blank", "noopener,noreferrer");
      }

      el("btn-launch-chatgpt").addEventListener("click", () => {
        const q = encodeURIComponent(buildAiCoachPrompt());
        copyPromptAndNotify("ChatGPT", `https://chatgpt.com/?q=${q}`);
      });
      el("btn-launch-claude").addEventListener("click", () => {
        const q = encodeURIComponent(buildAiCoachPrompt());
        copyPromptAndNotify("Claude", `https://claude.ai/new?q=${q}`);
      });
      el("btn-launch-gemini").addEventListener("click", () => {
        copyPromptAndNotify("Gemini", "https://gemini.google.com/app");
      });
      el("btn-copy-prompt").addEventListener("click", () => copyPromptAndNotify("clipboard", null));

      // Paste AI Reply -> Load onto Calendar
      el("btn-import-ai-reply").addEventListener("click", () => {
        try {
          const items = parseAiReplyToItems(el("ai-reply-input").value);
          items.forEach((it) => {
            it.workout._source = "ai";
            state.customWorkouts[it.date] = it.workout;
          });
          state.selectedDate = items[0].date;
          el("ai-import-status").textContent = `Loaded ${items.length} AI workouts directly onto your calendar!`;
          renderAll();
          el("calendar").scrollIntoView({ behavior: "smooth" });
        } catch (err) {
          el("ai-import-status").textContent = `Could not read plan: ${err.message}`;
        }
      });

      el("btn-load-sample-ai").addEventListener("click", () => {
        const z = cachedZones || calculateZones({});
        const sample = {
          items: [
            { date: addDaysIso(state.startDate, 1), workout: stripInternalFields(createTemplateWorkout("threshold", { capMinutes: 50, phase: "AI Custom", weekNum: 1, zones: z })) },
            { date: addDaysIso(state.startDate, 3), workout: stripInternalFields(createTemplateWorkout("easy", { capMinutes: 40, phase: "AI Custom", weekNum: 1, zones: z })) },
            { date: addDaysIso(state.startDate, 6), workout: stripInternalFields(createTemplateWorkout("long", { capMinutes: 100, phase: "AI Custom", weekNum: 1, zones: z })) },
          ],
        };
        el("ai-reply-input").value = JSON.stringify(sample, null, 2);
        el("ai-import-status").textContent = "Example AI reply ready—click 'Load onto Calendar'.";
      });

      // Built-in offline starter plan
      el("btn-apply-offline").addEventListener("click", () => {
        const days = Number(el("sel-offline-days").value) || 5;
        const pats = {
          3: ["off", "quality", "off", "easy", "off", "off", "long"],
          4: ["off", "quality", "off", "easy", "off", "easy", "long"],
          5: ["off", "quality", "easy", "quality", "off", "easy", "long"],
          6: ["easy", "quality", "easy", "quality", "off", "easy", "long"],
        };
        const pat = pats[days] || pats[5];
        DAY_KEYS.forEach((k, i) => {
          state.availability[k].slot = pat[i];
          if (pat[i] !== "off" && state.availability[k].maxMinutes < 30) state.availability[k].maxMinutes = 60;
        });
        state.customWorkouts = {};
        renderAll();
        el("calendar").scrollIntoView({ behavior: "smooth" });
      });

      // Downloads (.ics, Week JSON, Full Block JSON)
      function triggerDownload(filename, content, mime) {
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

      el("btn-dl-ics").addEventListener("click", () => {
        const items = buildBulkPayload(cachedWeeks).items;
        triggerDownload("garmin-training-plan.ics", buildIcsString(items), "text/calendar");
      });
      el("btn-dl-week").addEventListener("click", () => {
        const payload = buildBulkPayload(cachedWeeks[state.selectedWeekIdx]);
        triggerDownload(`week-${state.selectedWeekIdx + 1}-garmin.json`, JSON.stringify(payload, null, 2), "application/json");
      });
      el("btn-dl-block").addEventListener("click", () => {
        const payload = buildBulkPayload(cachedWeeks);
        triggerDownload(`block-${state.totalWeeks}w-garmin.json`, JSON.stringify(payload, null, 2), "application/json");
      });

      // Fitness & Race Pacing Controls
      el("prof-mode").addEventListener("change", (e) => {
        state.inputMode = e.target.value;
        state.inputValue = state.inputMode === "vo2max" ? "52" : state.inputMode === "easy" ? "5:30" : DISTANCES[state.distanceKey].defaultTime;
        el("prof-cal-val").value = state.inputValue;
        renderAll();
      });
      el("prof-cal-val").addEventListener("input", (e) => { state.inputValue = e.target.value.trim(); renderAll(); });
      el("prof-dist").addEventListener("change", (e) => {
        state.distanceKey = e.target.value;
        if (state.inputMode === "goal") {
          state.inputValue = DISTANCES[state.distanceKey].defaultTime;
          el("prof-cal-val").value = state.inputValue;
        }
        renderAll();
      });
      el("prof-strategy").addEventListener("change", (e) => { state.strategy = e.target.value; renderAll(); });
      el("prof-max-hr").addEventListener("input", (e) => { state.maxHr = Number(e.target.value); renderAll(); });
      el("prof-rest-hr").addEventListener("input", (e) => { state.restHr = Number(e.target.value); renderAll(); });

      // Garmin Import Modal & Sample Watch Button
      const modal = el("garmin-modal");
      const openModal = () => modal.classList.add("open");
      const closeModal = () => modal.classList.remove("open");
      el("btn-open-garmin").addEventListener("click", openModal);
      el("btn-import-garmin-inline").addEventListener("click", openModal);
      el("btn-close-modal").addEventListener("click", closeModal);
      modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });

      el("btn-sample-athlete").addEventListener("click", loadSampleAthlete);
      el("btn-modal-demo").addEventListener("click", () => { loadSampleAthlete(); closeModal(); });
      el("btn-modal-clear").addEventListener("click", () => {
        state.profile = null;
        state.garminCalendar = {};
        try { localStorage.removeItem(PROFILE_STORAGE_KEY); } catch (_) {}
        renderAll();
        closeModal();
      });

      function handleProfileFile(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            applyImportedProfile(JSON.parse(String(reader.result)), true);
            closeModal();
          } catch (_) {}
        };
        reader.readAsText(file);
      }

      el("prof-file").addEventListener("change", (e) => handleProfileFile(e.target.files?.[0]));
      const drop = el("modal-drop");
      drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("dragover"); });
      drop.addEventListener("dragleave", () => drop.classList.remove("dragover"));
      drop.addEventListener("drop", (e) => {
        e.preventDefault();
        drop.classList.remove("dragover");
        handleProfileFile(e.dataTransfer.files?.[0]);
      });

      // Restore persisted local profile if available
      try {
        const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
        if (saved) applyImportedProfile(JSON.parse(saved), false);
      } catch (_) {}

      renderAll();
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initDom);
    else initDom();
  }

  // Node CommonJS exports for CI cross-validation against make_payload()
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      DISTANCES,
      PHILOSOPHIES,
      calculateZones,
      calculateHrZones,
      computeRaceStrategy,
      generateSampleWeek,
      generateMultiWeekBlock,
      buildBulkPayload,
      buildIcsString,
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
