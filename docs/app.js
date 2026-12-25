/* ==========================================================================
   open-garmin-coach — Drag-and-Drop Planner, VDOT Engine, Profile & ICS Export
   Zero-build Vanilla JS · Compatible with garmin_workouts_mcp.make_payload
   ========================================================================== */

(function (root) {
  "use strict";

  const KM_PER_MILE = 1.609344;
  const STORAGE_PROFILE_KEY = "ogc-athlete-profile-v1";
  const STORAGE_THEME_KEY = "ogc-theme-v4";

  const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const DAY_LABELS = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

  const DISTANCES = {
    "5k": { label: "5K", km: 5.0, defaultTime: "22:00" },
    "10k": { label: "10K", km: 10.0, defaultTime: "45:00" },
    half: { label: "Half Marathon", km: 21.0975, defaultTime: "1:40:00" },
    marathon: { label: "Marathon", km: 42.195, defaultTime: "3:30:00" },
    ultra50k: { label: "50K Ultra", km: 50.0, defaultTime: "5:05:00" },
  };

  const VDOT_BANDS = {
    easy: [0.65, 0.74],
    marathon: [0.79, 0.84],
    threshold: [0.86, 0.89],
    interval: [0.95, 1.0],
    repetition: [1.05, 1.1],
  };

  const DEFAULT_SCHEDULE = {
    mon: { slot: "off", maxMinutes: 0 },
    tue: { slot: "quality", maxMinutes: 60 },
    wed: { slot: "easy", maxMinutes: 45 },
    thu: { slot: "quality", maxMinutes: 60 },
    fri: { slot: "off", maxMinutes: 0 },
    sat: { slot: "easy", maxMinutes: 50 },
    sun: { slot: "long", maxMinutes: 110 },
  };

  const PHILOSOPHIES = {
    daniels: {
      id: "daniels",
      name: "Jack Daniels (VDOT)",
      shortName: "Daniels VDOT",
      referenceLabel: "VDOT Running Calculator",
      referenceUrl: "https://vdoto2.com/",
      photo: "assets/runner-dawn.jpg",
      summary:
        "Purpose-driven pace zones (Easy, Marathon, Threshold, Interval, Repetition) anchored to current race fitness rather than wishful goal pace.",
      principles: [
        "Every session targets one physiological system—aerobic base, lactate clearance, VO2max, or running economy.",
        "Cruise intervals break threshold work into 5–8 min reps with 60s jogs to build volume with lower strain.",
        "Easy runs stay truly conversational so quality sessions remain repeatable week after week.",
      ],
      intensity: { easy: 78, moderate: 14, hard: 8 },
    },
    pfitzinger: {
      id: "pfitzinger",
      name: "Pete Pfitzinger",
      shortName: "Pfitzinger",
      referenceLabel: "Advanced Marathoning",
      referenceUrl: "https://www.humankinetics.com/",
      photo: "assets/runner-dawn.jpg",
      summary:
        "High-aerobic endurance structure combining midweek medium-long runs, continuous lactate threshold tempos, and progressive long runs.",
      principles: [
        "Pairs a signature midweek medium-long run with a weekend long run for late-race durability.",
        "Emphasizes continuous 20–40 min lactate threshold tempos over frequent short track repeats.",
        "Separates gentle recovery jogs from steady general aerobic days to absorb higher weekly volume.",
      ],
      intensity: { easy: 76, moderate: 18, hard: 6 },
    },
    higdon: {
      id: "higdon",
      name: "Hal Higdon",
      shortName: "Hal Higdon",
      referenceLabel: "Hal Higdon Training",
      referenceUrl: "https://www.halhigdon.com/",
      photo: "assets/runner-dawn.jpg",
      summary:
        "Accessible, gradual progression centered on consistent midweek mileage, goal-pace familiarity, and steady weekend long runs.",
      principles: [
        "Prioritizes sustainable consistency and gradual long-run buildup over complex multi-zone intervals.",
        "Uses comfortable goal-pace runs to rehearse race rhythm and fueling without redlining.",
        "Protects dedicated rest and cross-training days for busy or newer endurance runners.",
      ],
      intensity: { easy: 84, moderate: 12, hard: 4 },
    },
    polarized: {
      id: "polarized",
      name: "80/20 Polarized (Fitzgerald)",
      shortName: "80/20 Polarized",
      referenceLabel: "80/20 Endurance",
      referenceUrl: "https://www.8020endurance.com/",
      photo: "assets/runner-dawn.jpg",
      summary:
        "Avoids the moderate 'gray zone' by keeping roughly 80% of weekly running time genuinely easy so hard sessions stay crisp.",
      principles: [
        "About four-fifths of weekly time remains comfortably below ventilatory threshold.",
        "The remaining ~20% is deliberate high-intensity work (intervals, hills, or threshold sets).",
        "Discipline on easy days unlocks higher sustainable volume and faster recovery.",
      ],
      intensity: { easy: 80, moderate: 6, hard: 14 },
    },
    hansons: {
      id: "hansons",
      name: "Hanson's Marathon Method",
      shortName: "Hanson's",
      referenceLabel: "Hansons-Brooks Distance Project",
      referenceUrl: "https://hansons-running.com/",
      photo: "assets/runner-dawn.jpg",
      summary:
        "Trains race pace on tired legs through consistent frequency, two midweek 'Something of Substance' sessions, and balanced long runs.",
      principles: [
        "Spreads volume evenly across the week so cumulative fatigue simulates the closing miles of a marathon.",
        "Features two structured midweek SOS sessions: speed/strength repeats plus goal-pace tempo.",
        "Caps weekend long runs proportionally so recovery stays quick into the next week.",
      ],
      intensity: { easy: 70, moderate: 22, hard: 8 },
    },
    norwegian: {
      id: "norwegian",
      name: "Norwegian Sub-Threshold",
      shortName: "Norwegian",
      referenceLabel: "Lactate Threshold Physiology",
      referenceUrl: "https://en.wikipedia.org/wiki/Lactate_threshold",
      photo: "assets/trail-ridge.jpg",
      summary:
        "Builds high aerobic threshold through repeatable, strictly controlled sub-threshold intervals kept safely below lactate turnpoint.",
      principles: [
        "Favors controlled 3–6 min threshold repeats with short 45–60s rests over exhausting all-out sessions.",
        "Restraint is central: finish every threshold set feeling like you could comfortably run one more rep.",
        "Pairs frequent controlled threshold volume with relaxed aerobic singles and light strides.",
      ],
      intensity: { easy: 75, moderate: 21, hard: 4 },
    },
    trail: {
      id: "trail",
      name: "Trail & Ultra",
      shortName: "Trail & Ultra",
      referenceLabel: "Garmin Connect Workouts",
      referenceUrl: "https://connect.garmin.com/modern/workouts",
      photo: "assets/trail-ridge.jpg",
      summary:
        "Focuses on time-on-feet, heart-rate and effort pacing on climbs, eccentric downhill strength, and race fueling practice.",
      principles: [
        "Replaces flat road paces with heart-rate/effort targets where gradient and footing dominate.",
        "Develops uphill durability through structured climb repeats with controlled downhill recovery.",
        "Uses extended time-on-feet runs to rehearse 60g+ carbs/hr fueling and hydration.",
      ],
      intensity: { easy: 82, moderate: 13, hard: 5 },
    },
  };

  const SAMPLE_PROFILE = {
    schema_version: 1,
    generated_at: "2026-05-01",
    athlete: {
      display_name: "demo_runner",
      full_name: "Alex Runner (Demo)",
      vo2max_running: 51.5,
      resting_hr: 48,
      max_hr: 191,
    },
    history: {
      window_days: 28,
      avg_weekly_run_km: 48.5,
      longest_run_km: 22.4,
    },
  };

  // =========================================================================
  // Math: Daniels-Gilbert VDOT, Karvonen HR, Race Strategy & ICS Export
  // =========================================================================

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function vo2Cost(v) {
    return -4.6 + 0.182258 * v + 0.000104 * v * v;
  }

  function percentVo2Max(t) {
    return 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
  }

  function velocityForVo2(vo2) {
    return (-0.182258 + Math.sqrt(0.182258 * 0.182258 + 4 * 0.000104 * (4.6 + vo2))) / (2 * 0.000104);
  }

  function predictRaceSeconds(vdot, km) {
    let lo = (km / 0.45) * 60;
    let hi = (km / 0.06) * 60;
    for (let i = 0; i < 50; i += 1) {
      const mid = (lo + hi) / 2;
      const t = mid / 60;
      if (vo2Cost((km * 1000) / t) / percentVo2Max(t) > vdot) lo = mid;
      else hi = mid;
    }
    return Math.round((lo + hi) / 2);
  }

  function parseTimeToSeconds(str) {
    if (typeof str !== "string") return null;
    const parts = str.trim().split(":").map((p) => p.trim());
    if (parts.length < 2 || parts.length > 3 || !parts.every((p) => /^\d+$/.test(p))) return null;
    const nums = parts.map(Number);
    if (parts.length === 2) return nums[1] < 60 ? nums[0] * 60 + nums[1] : null;
    return nums[1] < 60 && nums[2] < 60 ? nums[0] * 3600 + nums[1] * 60 + nums[2] : null;
  }

  function formatClock(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  }

  function formatPace(mpk, unit) {
    const val = unit === "mi" ? mpk * KM_PER_MILE : mpk;
    const sec = Math.round(val * 60);
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  }

  function formatPaceRange(range, unit) {
    return `${formatPace(Math.min(range[0], range[1]), unit)}–${formatPace(Math.max(range[0], range[1]), unit)} ${unit === "mi" ? "/mi" : "/km"}`;
  }

  function calculateZones({ distanceKey, inputMode, inputValue, unit, vo2maxDirect }) {
    const dist = DISTANCES[distanceKey] || DISTANCES.marathon;
    let vdot;
    if (inputMode === "vo2max") {
      vdot = Number(vo2maxDirect || inputValue);
    } else if (inputMode === "easy") {
      const sec = parseTimeToSeconds(String(inputValue));
      if (!sec || sec < 180 || sec > 900) return null;
      const easyMid = unit === "mi" ? sec / 60 / KM_PER_MILE : sec / 60;
      vdot = vo2Cost(1000 / easyMid) / 0.695;
    } else {
      const sec = parseTimeToSeconds(String(inputValue));
      if (!sec || sec < 600 || sec > 43200) return null;
      const t = sec / 60;
      vdot = vo2Cost((dist.km * 1000) / t) / percentVo2Max(t);
    }
    if (!Number.isFinite(vdot) || vdot < 20 || vdot > 90) return null;
    const rv = Math.round(vdot * 10) / 10;

    const zones = { vdot: rv };
    for (const [k, [lo, hi]] of Object.entries(VDOT_BANDS)) {
      zones[k] = [round2(1000 / velocityForVo2(rv * hi)), round2(1000 / velocityForVo2(rv * lo))];
    }
    zones.equivalentRaces = {
      "5k": formatClock(predictRaceSeconds(rv, 5.0)),
      "10k": formatClock(predictRaceSeconds(rv, 10.0)),
      half: formatClock(predictRaceSeconds(rv, 21.0975)),
      marathon: formatClock(predictRaceSeconds(rv, 42.195)),
    };
    return zones;
  }

  function calculateHrZones(maxHr, restingHr) {
    const max = Number(maxHr);
    if (!Number.isFinite(max) || max < 100 || max > 240) return null;
    const rest = restingHr ? Number(restingHr) : null;
    if (rest !== null && (!Number.isFinite(rest) || rest < 30 || rest >= max)) return null;

    if (rest !== null) {
      const hrr = max - rest;
      return {
        method: "Karvonen HRR",
        zones: [
          { id: "Z1", name: "Recovery", range: [Math.round(rest + 0.5 * hrr), Math.round(rest + 0.6 * hrr)] },
          { id: "Z2", name: "Easy", range: [Math.round(rest + 0.6 * hrr), Math.round(rest + 0.7 * hrr)] },
          { id: "Z3", name: "Steady", range: [Math.round(rest + 0.7 * hrr), Math.round(rest + 0.8 * hrr)] },
          { id: "Z4", name: "Threshold", range: [Math.round(rest + 0.8 * hrr), Math.round(rest + 0.9 * hrr)] },
          { id: "Z5", name: "VO2max", range: [Math.round(rest + 0.9 * hrr), Math.round(rest + 1.0 * hrr)] },
        ],
      };
    }
    return {
      method: "% Max HR",
      zones: [
        { id: "Z1", name: "Recovery", range: [Math.round(0.55 * max), Math.round(0.65 * max)] },
        { id: "Z2", name: "Easy", range: [Math.round(0.65 * max), Math.round(0.75 * max)] },
        { id: "Z3", name: "Steady", range: [Math.round(0.75 * max), Math.round(0.82 * max)] },
        { id: "Z4", name: "Threshold", range: [Math.round(0.82 * max), Math.round(0.9 * max)] },
        { id: "Z5", name: "VO2max", range: [Math.round(0.9 * max), Math.round(0.98 * max)] },
      ],
    };
  }

  function computeRaceStrategy(distanceKey, totalSeconds, strategy, unit) {
    const dist = DISTANCES[distanceKey] || DISTANCES.marathon;
    const stepKm = dist.km <= 10 ? 1 : 5;
    const cps = [];
    for (let p = stepKm; p < dist.km - 0.1; p += stepKm) cps.push(round2(p));
    cps.push(round2(dist.km));

    let prev = 0;
    const segs = cps.map((cp) => {
      const len = cp - prev;
      const frac = (prev + len / 2) / dist.km;
      let w = 1.0;
      if (strategy === "negative_split") w = 1.015 - 0.03 * frac;
      else if (strategy === "conservative_start") w = frac < 0.25 ? 1.025 : frac < 0.8 ? 0.995 : 0.985;
      prev = cp;
      return { cp, len, weighted: len * w };
    });

    const wSum = segs.reduce((a, s) => a + s.weighted, 0);
    let cum = 0;
    const splits = segs.map((s) => {
      const sec = totalSeconds * (s.weighted / wSum);
      cum += sec;
      const mpk = sec / s.len / 60;
      return {
        checkpoint: `${s.cp} km`,
        pace: `${formatPace(mpk, unit)} ${unit === "mi" ? "/mi" : "/km"}`,
        elapsed: formatClock(Math.round(cum)),
      };
    });

    const gels = [];
    if (totalSeconds >= 4500) {
      for (let m = 35, idx = 1; m < totalSeconds / 60 - 15; m += 35, idx += 1) {
        gels.push(`${m}m: Gel #${idx} (25–30g carbs) + water`);
      }
    }
    return { splits, gels };
  }

  // =========================================================================
  // Workout Builders & Multi-Week Planner (make_payload compatible)
  // =========================================================================

  function nextMondayISO() {
    const now = new Date();
    const diff = (8 - now.getDay()) % 7 || 7;
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  }

  function addDaysISO(iso, offset) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d + offset);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }

  function phaseForWeek(idx, total, deloadEvery) {
    if (total === 1) return { phase: "Build", mult: 1.0 };
    const taper = total >= 8 ? 2 : total >= 4 ? 1 : 0;
    if (idx >= total - taper) return { phase: "Taper", mult: total - idx === 1 ? 0.65 : 0.82 };
    if (deloadEvery >= 3 && idx > 0 && (idx + 1) % deloadEvery === 0) return { phase: "Deload", mult: 0.78 };
    const prog = idx / Math.max(1, total - taper - 1);
    const mult = round2(0.85 + 0.3 * prog);
    return { phase: prog < 0.35 ? "Base" : prog < 0.75 ? "Build" : "Peak", mult };
  }

  function paceT(r) {
    return { type: "pace", value: [round2(r[0]), round2(r[1])], unit: "min_per_km" };
  }

  function hrT(r) {
    return { type: "heart rate", value: [Math.round(r[0]), Math.round(r[1])], unit: "bpm" };
  }

  function noT() {
    return { type: "no target", value: null, unit: null };
  }

  function tStep(stepName, stepType, seconds, target, desc, zone) {
    return {
      stepName,
      stepDescription: desc || stepName,
      endConditionType: "time",
      stepDuration: seconds,
      stepType,
      target,
      _zone: zone || stepType,
    };
  }

  function repStep(iterations, steps) {
    return { stepName: `${iterations}x Repeat`, stepType: "repeat", numberOfIterations: iterations, steps };
  }

  function sanitizeWorkout(w) {
    const clean = (s) => {
      if (s.stepType === "repeat") {
        return { stepName: s.stepName, stepType: "repeat", numberOfIterations: s.numberOfIterations, steps: s.steps.map(clean) };
      }
      const o = {
        stepName: s.stepName,
        stepDescription: s.stepDescription || s.stepName,
        endConditionType: s.endConditionType || "time",
        stepType: s.stepType,
        target: s.target,
      };
      if (o.endConditionType === "distance") {
        o.stepDistance = s.stepDistance;
        o.distanceUnit = s.distanceUnit;
      } else {
        o.stepDuration = Math.max(10, Number(s.stepDuration) || 60);
      }
      return o;
    };
    return { name: w.name, description: w.description || "", type: w.type || "running", steps: w.steps.map(clean) };
  }

  function estimateSeconds(step, zones) {
    if (step.stepType === "repeat") {
      return step.numberOfIterations * step.steps.reduce((a, s) => a + estimateSeconds(s, zones), 0);
    }
    if (step.endConditionType !== "distance") return Number(step.stepDuration) || 0;
    const factor = step.distanceUnit === "km" ? 1000 : step.distanceUnit === "mile" ? 1609.344 : 1;
    const mpk = step.target?.type === "pace" ? (step.target.value[0] + step.target.value[1]) / 2 : (zones.easy[0] + zones.easy[1]) / 2;
    return Math.round(((step.stepDistance * factor) / 1000) * mpk * 60);
  }

  function createTemplateWorkout(templateKind, { capMinutes, phase, mult, weekNum, philosophyId, zones, hrZones }) {
    const preferHr = (philosophyId === "trail" || templateKind === "trail_hills") && Boolean(hrZones);
    const easyT = () => (preferHr ? hrT(hrZones.zones[1].range) : paceT(zones.easy));
    const marT = () => (preferHr ? hrT(hrZones.zones[2].range) : paceT(zones.marathon));
    const thrT = () => (preferHr ? hrT(hrZones.zones[3].range) : paceT(zones.threshold));
    const intT = () => (preferHr ? hrT(hrZones.zones[4].range) : paceT(zones.interval));

    const cap = Math.max(20, Number(capMinutes) || 45);
    const mins = Math.max(20, Math.min(cap, Math.round(cap * Math.min(1.0, mult || 1.0))));
    const prefix = weekNum ? `W${String(weekNum).padStart(2, "0")} · ` : "";

    if (templateKind === "cross") {
      return {
        slot: "cross",
        name: `${prefix}Aerobic Cross-Train`,
        description: `${phase} phase low-impact aerobic conditioning (${mins}m). Keep effort conversational.`,
        type: "cardio",
        steps: [tStep("Cross-Train", "interval", mins * 60, preferHr ? easyT() : noT(), "Low-impact cardio", "cross")],
      };
    }

    if (templateKind === "easy") {
      const mainM = Math.max(20, mins - 5);
      return {
        slot: "easy",
        name: `${prefix}Easy Run + Strides`,
        description: `${phase} phase conversational base (${mainM}m) followed by 4×20s smooth strides.`,
        type: "running",
        steps: [
          tStep("Easy Aerobic", "interval", mainM * 60, easyT(), "Conversational effort", "easy"),
          repStep(4, [
            tStep("Stride", "interval", 20, preferHr ? noT() : paceT(zones.repetition), "Fast, relaxed form", "interval"),
            tStep("Walk/Jog", "recovery", 40, noT(), "Full recovery", "recovery"),
          ]),
        ],
      };
    }

    if (templateKind === "long") {
      const progressive = (phase === "Build" || phase === "Peak") && mins >= 70;
      if (progressive) {
        const fin = Math.max(15, Math.round(mins * 0.25));
        const base = Math.max(30, mins - fin);
        return {
          slot: "long",
          name: `${prefix}Progressive Long Run`,
          description: `${phase} phase long run (${base}m easy + ${fin}m steady Marathon finish). Fuel 60g carbs/hr.`,
          type: "running",
          steps: [
            tStep("Endurance Base", "interval", base * 60, easyT(), "Relaxed aerobic rhythm", "easy"),
            tStep("Marathon Finish", "interval", fin * 60, marT(), "Steady goal rhythm", "marathon"),
          ],
        };
      }
      return {
        slot: "long",
        name: `${prefix}Endurance Long Run`,
        description: `${phase} phase time-on-feet long run (${mins}m). Fuel every 35–40 min.`,
        type: "running",
        steps: [tStep("Long Aerobic", "interval", mins * 60, easyT(), "Conversational long run", "easy")],
      };
    }

    const wu = mins >= 40 ? 10 : 8;
    const cd = mins >= 40 ? 8 : 6;
    const budget = Math.max(12, mins - wu - cd);

    if (templateKind === "vo2max") {
      const reps = Math.max(3, Math.min(7, Math.floor(budget / 5)));
      return {
        slot: "quality",
        name: `${prefix}${reps}×3m VO2max Intervals`,
        description: `${phase} phase VO2max repeats (${reps}×3m @ I pace, 2m easy jogs) fitted to your ${cap}m cap.`,
        type: "running",
        steps: [
          tStep("Warm-up", "warmup", wu * 60, easyT(), "Easy jog + strides", "warmup"),
          repStep(reps, [
            tStep("VO2max Rep", "interval", 180, intT(), "Crisp interval pace", "interval"),
            tStep("Easy Jog", "recovery", 120, noT(), "Drop HR smoothly", "recovery"),
          ]),
          tStep("Cool-down", "cooldown", cd * 60, easyT(), "Easy cooldown", "cooldown"),
        ],
      };
    }

    if (templateKind === "trail_hills") {
      const reps = Math.max(3, Math.min(7, Math.floor(budget / 5)));
      return {
        slot: "quality",
        name: `${prefix}${reps}×3m Uphill Repeats`,
        description: `${phase} phase hill repeats guided by effort/HR. Jog or hike smoothly back down.`,
        type: "running",
        steps: [
          tStep("Trail Warm-up", "warmup", wu * 60, easyT(), "Relaxed aerobic warmup", "warmup"),
          repStep(reps, [
            tStep("Uphill Climb", "interval", 180, thrT(), "Strong steady climb", "threshold"),
            tStep("Downhill Recovery", "recovery", 120, noT(), "Easy jog/hike down", "recovery"),
          ]),
          tStep("Cool-down", "cooldown", cd * 60, easyT(), "Easy trail jog", "cooldown"),
        ],
      };
    }

    // Default quality: Threshold Cruise
    const repM = budget >= 28 ? 6 : 4;
    const reps = Math.max(2, Math.min(6, Math.floor(budget / (repM + 1))));
    return {
      slot: "quality",
      name: `${prefix}${reps}×${repM}m Threshold Cruise`,
      description: `${phase} phase controlled Threshold intervals (${reps}×${repM}m, 60s float) fitted to your ${cap}m cap.`,
      type: "running",
      steps: [
        tStep("Warm-up", "warmup", wu * 60, easyT(), "Easy jog + mobility", "warmup"),
        repStep(reps, [
          tStep("Threshold Rep", "interval", repM * 60, thrT(), "Comfortably hard rhythm", "threshold"),
          tStep("Jog Recovery", "recovery", 60, noT(), "60s easy float", "recovery"),
        ]),
        tStep("Cool-down", "cooldown", cd * 60, easyT(), "Relaxed cooldown", "cooldown"),
      ],
    };
  }

  function generateMultiWeekBlock({
    philosophyId,
    zones,
    hrZones,
    weeksCount,
    startDate,
    availability,
    blackoutDates,
    deloadEvery,
    customWorkouts,
  }) {
    const start = startDate || nextMondayISO();
    const blackouts = new Set((blackoutDates || []).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)));
    const weeks = [];

    for (let w = 0; w < weeksCount; w += 1) {
      const { phase, mult } = phaseForWeek(w, weeksCount, deloadEvery);
      const weekStart = addDaysISO(start, w * 7);
      let qualityIdx = 0;
      let weekSecs = 0;
      let activeDays = 0;
      const days = [];

      for (let d = 0; d < 7; d += 1) {
        const iso = addDaysISO(weekStart, d);
        const dt = new Date(`${iso}T12:00:00`);
        const dayKey = DAY_KEYS[(dt.getDay() + 6) % 7];
        const cfg = availability[dayKey] || { slot: "off", maxMinutes: 0 };

        if (blackouts.has(iso)) {
          days.push({ date: iso, dayKey, dayLabel: DAY_LABELS[dayKey], isRest: true, isBlackout: true, workout: null, mcpWorkout: null, totalSeconds: 0 });
          continue;
        }

        const override = customWorkouts && Object.prototype.hasOwnProperty.call(customWorkouts, iso) ? customWorkouts[iso] : undefined;
        if (override === null || (override === undefined && cfg.slot === "off")) {
          days.push({ date: iso, dayKey, dayLabel: DAY_LABELS[dayKey], isRest: true, isBlackout: false, workout: null, mcpWorkout: null, totalSeconds: 0 });
          continue;
        }

        let workout;
        if (override) {
          workout = override;
        } else {
          let kind = cfg.slot;
          if (cfg.slot === "quality") {
            kind = philosophyId === "trail" ? "trail_hills" : qualityIdx % 2 === 0 ? "threshold" : "vo2max";
            qualityIdx += 1;
          }
          workout = createTemplateWorkout(kind, {
            capMinutes: cfg.maxMinutes,
            phase,
            mult,
            weekNum: w + 1,
            philosophyId,
            zones,
            hrZones,
          });
        }

        const totalSeconds = workout.steps.reduce((a, s) => a + estimateSeconds(s, zones), 0);
        weekSecs += totalSeconds;
        activeDays += 1;
        days.push({
          date: iso,
          dayKey,
          dayLabel: DAY_LABELS[dayKey],
          slot: workout.slot || cfg.slot,
          isRest: false,
          isBlackout: false,
          isCustomized: Boolean(override),
          workout,
          mcpWorkout: sanitizeWorkout(workout),
          totalSeconds,
        });
      }

      weeks.push({
        weekNumber: w + 1,
        startDate: weekStart,
        phase,
        mult,
        activeDays,
        totalMinutes: Math.round(weekSecs / 60),
        days,
      });
    }
    return weeks;
  }

  function buildBulkPayloadFromWeeks(weeks) {
    const items = [];
    for (const wk of weeks) {
      for (const day of wk.days) {
        if (!day.isRest && day.mcpWorkout) items.push({ date: day.date, workout: day.mcpWorkout });
      }
    }
    return { items, delay_seconds: 1.0 };
  }

  function buildIcsString(items, calendarName = "open-garmin-coach Training Plan") {
    const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//open-garmin-coach//Training Calendar//EN",
      "CALSCALE:GREGORIAN",
      `X-WR-CALNAME:${esc(calendarName)}`,
    ];
    items.forEach((item, idx) => {
      const start = item.date.replace(/-/g, "");
      const next = addDaysISO(item.date, 1).replace(/-/g, "");
      lines.push(
        "BEGIN:VEVENT",
        `UID:ogc-${start}-${idx}@open-garmin-coach`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${start}`,
        `DTEND;VALUE=DATE:${next}`,
        `SUMMARY:${esc(item.workout.name)}`,
        `DESCRIPTION:${esc((item.workout.description || "") + "\nSynced via open-garmin-coach")}`,
        "END:VEVENT"
      );
    });
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  // CI compatibility helpers
  function generateSampleWeek({ philosophyId, distanceKey, zones, daysPerWeek }) {
    const avail = JSON.parse(JSON.stringify(DEFAULT_SCHEDULE));
    const order = ["tue", "sun", "thu", "sat", "wed", "mon", "fri"];
    DAY_KEYS.forEach((k) => { avail[k] = { slot: "off", maxMinutes: 0 }; });
    order.slice(0, daysPerWeek || 5).forEach((k, i) => {
      avail[k] = { slot: i === 1 ? "long" : i === 0 || i === 2 ? "quality" : "easy", maxMinutes: i === 1 ? 105 : i === 0 || i === 2 ? 60 : 45 };
    });
    return generateMultiWeekBlock({
      philosophyId,
      zones,
      hrZones: null,
      weeksCount: 1,
      startDate: nextMondayISO(),
      availability: avail,
      blackoutDates: [],
      deloadEvery: 4,
      customWorkouts: {},
    })[0].days;
  }

  function buildBulkPayload(days) {
    return { items: days.filter((d) => !d.isRest).map((d) => ({ date: d.date, workout: d.mcpWorkout })), delay_seconds: 1.0 };
  }

  function buildMcpPrompt({ philosophyId, distanceKey, zones, hrZones, weeks, profile, unit }) {
    const phil = PHILOSOPHIES[philosophyId];
    const dist = DISTANCES[distanceKey];
    const bulk = buildBulkPayloadFromWeeks(weeks);
    const lines = [
      `You are my running coach using the open-garmin-coach MCP server.`,
      `First call \`get_athlete_profile\`, \`get_training_readiness\`, and \`check_calendar_conflicts\` for my scheduled dates, then upload this ${weeks.length}-week ${phil.name} plan for ${dist.label}.`,
      ``,
    ];
    if (profile?.athlete) {
      lines.push(
        `Athlete Profile: ${profile.athlete.full_name || profile.athlete.display_name || "Athlete"} | VO2max ${profile.athlete.vo2max_running ?? "—"} | RHR ${profile.athlete.resting_hr ?? "—"} | MaxHR ${profile.athlete.max_hr ?? "—"}`,
        ``
      );
    }
    lines.push(
      `Training Zones (VDOT ${zones.vdot}):`,
      `- Easy: ${formatPaceRange(zones.easy, unit)} (min_per_km: ${JSON.stringify(zones.easy)})`,
      `- Marathon: ${formatPaceRange(zones.marathon, unit)} (min_per_km: ${JSON.stringify(zones.marathon)})`,
      `- Threshold: ${formatPaceRange(zones.threshold, unit)} (min_per_km: ${JSON.stringify(zones.threshold)})`,
      `- Interval: ${formatPaceRange(zones.interval, unit)} (min_per_km: ${JSON.stringify(zones.interval)})`
    );
    if (hrZones) {
      lines.push(`- HR (${hrZones.method}): ` + hrZones.zones.map((z) => `${z.id} ${z.range[0]}–${z.range[1]}`).join(" · ") + " bpm");
    }
    lines.push(
      ``,
      `Schedule Overview (${bulk.items.length} workouts from ${weeks[0].startDate}):`,
      ...weeks.map((w) => `  - Week ${w.weekNumber} (${w.phase}): ${w.days.filter((d) => !d.isRest).map((d) => `${d.dayLabel} ${d.workout.name}`).join(" | ")}`),
      ``,
      `Use \`bulk_upload_and_schedule_workouts\` with \`delay_seconds=1.0\` and report every \`workoutId\` and \`workoutScheduleId\`.`
    );
    return lines.join("\n");
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      DISTANCES,
      PHILOSOPHIES,
      calculateZones,
      calculateHrZones,
      computeRaceStrategy,
      generateMultiWeekBlock,
      generateSampleWeek,
      buildBulkPayloadFromWeeks,
      buildBulkPayload,
      buildIcsString,
      buildMcpPrompt,
    };
    return;
  }

  // =========================================================================
  // Browser App State & Drag-and-Drop UI
  // =========================================================================

  const state = {
    theme: "light",
    activeTab: "plan", // "plan" | "profile" | "export"
    philosophyId: "daniels",
    distanceKey: "marathon",
    inputMode: "goal", // "goal" | "vo2max" | "easy"
    unit: "km",
    goalTime: "3:30:00",
    easyPace: "5:45",
    vo2max: "51.5",
    maxHr: "190",
    restingHr: "50",
    raceStrategy: "negative_split",
    weeksCount: 8,
    deloadEvery: 4,
    startDate: nextMondayISO(),
    blackoutDates: new Set(),
    availability: JSON.parse(JSON.stringify(DEFAULT_SCHEDULE)),
    customWorkouts: {}, // isoDate -> workout object OR null (explicit rest)
    selectedWeekIdx: 0,
    selectedDate: null,
    exportMode: "prompt", // "prompt" | "json-week" | "json-block" | "ics"
    profile: null,
  };

  let cachedWeeks = [];
  let cachedZones = null;
  let cachedHrZones = null;

  const el = (id) => document.getElementById(id);

  function saveProfileLocal(p) {
    try {
      if (p) localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(p));
      else localStorage.removeItem(STORAGE_PROFILE_KEY);
    } catch (_) {
      // ignore
    }
  }

  function applyTheme(t) {
    state.theme = t;
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem(STORAGE_THEME_KEY, t); } catch (_) { /* ignore */ }
    el("theme-btn").textContent = t === "light" ? "Dark" : "Light";
  }

  function switchStudioTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll("[data-studio-tab]").forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.studioTab === tabId));
    });
    document.querySelectorAll("[data-studio-pane]").forEach((p) => {
      p.classList.toggle("active", p.dataset.studioPane === tabId);
    });
    renderAll();
  }

  function applyProfile(profile, useVo2 = true) {
    state.profile = profile;
    saveProfileLocal(profile);
    if (profile?.athlete) {
      if (profile.athlete.vo2max_running) {
        state.vo2max = String(profile.athlete.vo2max_running);
        if (useVo2) state.inputMode = "vo2max";
      }
      if (profile.athlete.max_hr) state.maxHr = String(profile.athlete.max_hr);
      if (profile.athlete.resting_hr) state.restingHr = String(profile.athlete.resting_hr);
    }
    renderAll();
  }

  function renderAll() {
    // Sync top bar inputs
    el("sel-philosophy").value = state.philosophyId;
    el("sel-distance").value = state.distanceKey;
    el("sel-weeks").value = String(state.weeksCount);
    el("inp-start-date").value = state.startDate;
    el("sel-unit").value = state.unit;

    const calVal = state.inputMode === "vo2max" ? state.vo2max : state.inputMode === "easy" ? state.easyPace : state.goalTime;
    const zones = calculateZones({
      distanceKey: state.distanceKey,
      inputMode: state.inputMode,
      inputValue: calVal,
      unit: state.unit,
      vo2maxDirect: state.vo2max,
    });
    if (!zones) return;
    cachedZones = zones;
    cachedHrZones = calculateHrZones(state.maxHr, state.restingHr);

    el("nav-profile-status").textContent = state.profile?.athlete?.full_name
      ? `${state.profile.athlete.full_name} · VDOT ${zones.vdot}`
      : `VDOT ${zones.vdot}`;
    el("quick-vdot").textContent = zones.vdot.toFixed(1);
    el("quick-block").textContent = `${state.weeksCount} weeks`;

    // Generate multi-week block
    const weeks = generateMultiWeekBlock({
      philosophyId: state.philosophyId,
      zones,
      hrZones: cachedHrZones,
      weeksCount: state.weeksCount,
      startDate: state.startDate,
      availability: state.availability,
      blackoutDates: Array.from(state.blackoutDates),
      deloadEvery: state.deloadEvery,
      customWorkouts: state.customWorkouts,
    });
    cachedWeeks = weeks;
    if (state.selectedWeekIdx >= weeks.length) state.selectedWeekIdx = 0;
    const activeWeek = weeks[state.selectedWeekIdx];

    renderWeekRail(weeks);
    renderDragBoard(activeWeek, zones);
    renderEditor(activeWeek, zones, cachedHrZones);
    renderProfileAndZones(zones, cachedHrZones);
    renderExport(weeks, activeWeek, zones, cachedHrZones);
    renderMethodologies();
  }

  function renderWeekRail(weeks) {
    const rail = el("week-rail");
    rail.innerHTML = "";
    weeks.forEach((wk, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "week-pill";
      btn.dataset.phase = wk.phase;
      btn.setAttribute("aria-pressed", String(idx === state.selectedWeekIdx));
      btn.innerHTML = `<strong>W${wk.weekNumber}</strong><span>${wk.phase} · ${wk.totalMinutes}m</span>`;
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

  function renderDragBoard(activeWeek, zones) {
    const board = el("dnd-board");
    board.innerHTML = "";

    const activeDays = activeWeek.days.filter((d) => !d.isRest);
    if (!state.selectedDate || !activeDays.some((d) => d.date === state.selectedDate)) {
      state.selectedDate = activeDays[0]?.date || null;
    }

    activeWeek.days.forEach((day) => {
      const col = document.createElement("div");
      col.className = "day-col";
      col.dataset.date = day.date;
      col.dataset.dayKey = day.dayKey;

      const cap = state.availability[day.dayKey]?.maxMinutes || 60;
      const capOpts = [30, 40, 45, 50, 60, 75, 90, 110, 120, 150]
        .map((m) => `<option value="${m}" ${cap === m ? "selected" : ""}>≤${m}m</option>`)
        .join("");

      col.innerHTML = `
        <div class="day-col-head">
          <span><strong>${day.dayLabel}</strong> ${day.date.slice(5)}</span>
          <select class="day-cap-sel" aria-label="${day.dayLabel} time limit">${capOpts}</select>
        </div>
      `;

      col.querySelector(".day-cap-sel").addEventListener("change", (e) => {
        const mins = Number(e.target.value);
        state.availability[day.dayKey].maxMinutes = mins;
        if (state.availability[day.dayKey].slot === "off") state.availability[day.dayKey].slot = "easy";
        delete state.customWorkouts[day.date];
        renderAll();
      });

      if (day.isRest) {
        const rest = document.createElement("div");
        rest.className = "rest-slot";
        rest.innerHTML = `
          <span>${day.isBlackout ? "Blackout Date" : "Rest Day"}</span>
          <span style="font-size:0.69rem;">Drop a workout here</span>
        `;
        col.appendChild(rest);
      } else {
        const card = document.createElement("div");
        card.className = `workout-card${day.date === state.selectedDate ? " selected" : ""}`;
        card.dataset.slot = day.slot || "easy";
        card.draggable = true;
        card.setAttribute("role", "button");
        card.tabIndex = 0;

        const barSegs = day.workout.steps
          .flatMap((s) => (s.stepType === "repeat" ? Array.from({ length: s.numberOfIterations }, () => s.steps).flat() : [s]))
          .map((s) => `<span class="wc-seg ${s._zone || s.stepType}" style="width:${Math.max(5, (estimateSeconds(s, zones) / Math.max(1, day.totalSeconds)) * 100).toFixed(1)}%"></span>`)
          .join("");

        card.innerHTML = `
          <div class="wc-title">${day.workout.name}</div>
          <div class="wc-meta">~${Math.round(day.totalSeconds / 60)} min${day.isCustomized ? " · custom" : ""}</div>
          <div class="wc-bar" aria-hidden="true">${barSegs}</div>
          <div class="wc-desc">${day.workout.description || ""}</div>
        `;

        card.addEventListener("click", () => {
          state.selectedDate = day.date;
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

      // Column footer actions (Blackout / Clear)
      const foot = document.createElement("div");
      foot.className = "day-col-foot";
      foot.innerHTML = `
        <button type="button" class="micro-btn" data-toggle-blackout="${day.date}">${day.isBlackout ? "Unblock" : "Block"}</button>
        ${!day.isRest ? `<button type="button" class="micro-btn" data-make-rest="${day.date}">Rest</button>` : ""}
      `;
      foot.querySelector("[data-toggle-blackout]").addEventListener("click", () => {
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

      // Drag-and-drop target handlers on every day column
      col.addEventListener("dragover", (e) => {
        e.preventDefault();
        col.classList.add("drag-over");
      });
      col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
      col.addEventListener("drop", (e) => {
        e.preventDefault();
        col.classList.remove("drag-over");
        let payload;
        try { payload = JSON.parse(e.dataTransfer.getData("application/json")); } catch (_) { return; }

        if (payload.type === "move-day" && payload.fromDate && payload.fromDate !== day.date) {
          const fromDay = activeWeek.days.find((d) => d.date === payload.fromDate);
          if (!fromDay || fromDay.isRest) return;
          const movingWorkout = JSON.parse(JSON.stringify(fromDay.workout));
          const targetWorkout = !day.isRest && day.workout ? JSON.parse(JSON.stringify(day.workout)) : null;
          state.blackoutDates.delete(day.date);
          state.customWorkouts[day.date] = movingWorkout;
          state.customWorkouts[payload.fromDate] = targetWorkout;
          state.selectedDate = day.date;
          renderAll();
        } else if (payload.type === "template") {
          state.blackoutDates.delete(day.date);
          if (payload.kind === "rest") {
            state.customWorkouts[day.date] = null;
          } else {
            const capMin = state.availability[day.dayKey]?.maxMinutes || (payload.kind === "long" ? 105 : 55);
            const created = createTemplateWorkout(payload.kind, {
              capMinutes: capMin,
              phase: activeWeek.phase,
              mult: activeWeek.mult,
              weekNum: activeWeek.weekNumber,
              philosophyId: state.philosophyId,
              zones,
              hrZones: cachedHrZones,
            });
            state.customWorkouts[day.date] = created;
            state.selectedDate = day.date;
          }
          renderAll();
        }
      });

      board.appendChild(col);
    });
  }

  function renderEditor(activeWeek, zones, hrZones) {
    const box = el("editor-drawer");
    const day = activeWeek.days.find((d) => d.date === state.selectedDate && !d.isRest);
    if (!day) {
      box.innerHTML = `<p style="font-size:0.84rem;color:var(--ink-2);">Click any workout card above to customize its title, fueling notes, or steps—or drag cards across days to rearrange your week.</p>`;
      return;
    }

    const w = day.workout;
    box.innerHTML = `
      <div class="editor-head">
        <h3>Editing ${day.dayLabel} ${day.date} · ${w.name}</h3>
        <div style="display:flex;gap:8px;">
          <button id="ed-add-step" type="button" class="btn btn-secondary btn-sm">+ Add Step</button>
          <button id="ed-reset" type="button" class="btn btn-secondary btn-sm" ${day.isCustomized ? "" : "disabled"}>Reset Day</button>
        </div>
      </div>
      <div class="editor-grid">
        <div class="field">
          <label for="ed-name">Workout Title</label>
          <input id="ed-name" class="inp" type="text" value="${w.name.replace(/"/g, "&quot;")}" />
        </div>
        <div class="field">
          <label for="ed-desc">Description / Fueling Note (saved to Garmin Connect)</label>
          <input id="ed-desc" class="inp" type="text" value="${(w.description || "").replace(/"/g, "&quot;")}" />
        </div>
      </div>
      <div id="ed-steps" class="step-rows"></div>
    `;

    const mutate = (fn) => {
      const copy = JSON.parse(JSON.stringify(w));
      fn(copy);
      state.customWorkouts[day.date] = copy;
      renderAll();
    };

    el("ed-name").addEventListener("change", (e) => mutate((c) => { c.name = e.target.value.trim() || c.name; }));
    el("ed-desc").addEventListener("change", (e) => mutate((c) => { c.description = e.target.value.trim(); }));
    el("ed-add-step").addEventListener("click", () =>
      mutate((c) => {
        c.steps.push(tStep("Custom Segment", "interval", 600, hrZones && state.philosophyId === "trail" ? hrT(hrZones.zones[2].range) : paceT(zones.threshold), "Custom segment", "threshold"));
      })
    );
    el("ed-reset").addEventListener("click", () => {
      delete state.customWorkouts[day.date];
      renderAll();
    });

    const list = el("ed-steps");
    w.steps.forEach((step, idx) => {
      const row = document.createElement("div");
      row.className = "step-row";
      if (step.stepType === "repeat") {
        const repMin = Math.max(1, Math.round((step.steps[0]?.stepDuration || 180) / 60));
        row.innerHTML = `
          <input type="text" value="${step.steps[0]?.stepName || "Interval"}" aria-label="Repeat name" />
          <input type="number" min="1" max="20" value="${step.numberOfIterations}" title="Reps" aria-label="Repeat count" />
          <input type="number" min="1" max="60" value="${repMin}" title="Minutes per rep" aria-label="Rep minutes" />
          <button type="button" class="btn btn-secondary btn-sm" style="padding:0;height:32px;" title="Remove">×</button>
        `;
        const [nIn, rIn, mIn] = row.querySelectorAll("input");
        nIn.addEventListener("change", (e) => mutate((c) => { c.steps[idx].steps[0].stepName = e.target.value || "Interval"; }));
        rIn.addEventListener("change", (e) => mutate((c) => { c.steps[idx].numberOfIterations = Math.max(1, Number(e.target.value) || 1); c.steps[idx].stepName = `${c.steps[idx].numberOfIterations}x Repeat`; }));
        mIn.addEventListener("change", (e) => mutate((c) => { c.steps[idx].steps[0].stepDuration = Math.max(1, Number(e.target.value) || 1) * 60; }));
      } else {
        const mins = Math.max(1, Math.round((step.stepDuration || 300) / 60));
        const curZ = step._zone || "easy";
        row.innerHTML = `
          <input type="text" value="${step.stepName}" aria-label="Step name" />
          <input type="number" min="1" max="240" value="${mins}" title="Minutes" aria-label="Duration minutes" />
          <select aria-label="Pace zone">
            <option value="easy" ${curZ === "easy" || curZ === "warmup" || curZ === "cooldown" ? "selected" : ""}>Easy (E)</option>
            <option value="marathon" ${curZ === "marathon" ? "selected" : ""}>Marathon (M)</option>
            <option value="threshold" ${curZ === "threshold" ? "selected" : ""}>Threshold (T)</option>
            <option value="interval" ${curZ === "interval" ? "selected" : ""}>Interval (I)</option>
            <option value="recovery" ${curZ === "recovery" ? "selected" : ""}>No Target</option>
          </select>
          <button type="button" class="btn btn-secondary btn-sm" style="padding:0;height:32px;" title="Remove">×</button>
        `;
        const [nIn, mIn] = row.querySelectorAll("input");
        const zSel = row.querySelector("select");
        nIn.addEventListener("change", (e) => mutate((c) => { c.steps[idx].stepName = e.target.value || "Step"; }));
        mIn.addEventListener("change", (e) => mutate((c) => { c.steps[idx].stepDuration = Math.max(1, Number(e.target.value) || 1) * 60; }));
        zSel.addEventListener("change", (e) => mutate((c) => {
          const z = e.target.value;
          c.steps[idx]._zone = z;
          c.steps[idx].target = z === "recovery" ? noT() : paceT(zones[z] || zones.easy);
        }));
      }
      row.querySelector("button").addEventListener("click", () => {
        if (w.steps.length <= 1) return;
        mutate((c) => { c.steps.splice(idx, 1); });
      });
      list.appendChild(row);
    });
  }

  function renderProfileAndZones(zones, hrZones) {
    el("prof-mode").value = state.inputMode;
    el("prof-cal-val").value = state.inputMode === "vo2max" ? state.vo2max : state.inputMode === "easy" ? state.easyPace : state.goalTime;
    el("prof-max-hr").value = state.maxHr;
    el("prof-rest-hr").value = state.restingHr;
    el("prof-strategy").value = state.raceStrategy;

    const pSummary = el("profile-imported-summary");
    if (state.profile?.athlete) {
      const a = state.profile.athlete;
      const h = state.profile.history || {};
      pSummary.textContent = `Loaded locally: ${a.full_name || a.display_name || "Athlete"} · VO2max ${a.vo2max_running ?? "—"} · ${h.avg_weekly_run_km ?? "—"} km/wk (28d) · Longest ${h.longest_run_km ?? "—"} km`;
    } else {
      pSummary.textContent = "No Garmin JSON imported yet. Drop your file from `open-garmin-coach profile --out my-profile.json` or enter numbers above.";
    }

    const tbody = el("zones-tbody");
    const rows = [
      ["Easy (E)", formatPaceRange(zones.easy, state.unit), JSON.stringify(zones.easy), "Aerobic base & recovery"],
      ["Marathon (M)", formatPaceRange(zones.marathon, state.unit), JSON.stringify(zones.marathon), "Steady race rhythm"],
      ["Threshold (T)", formatPaceRange(zones.threshold, state.unit), JSON.stringify(zones.threshold), "Lactate clearance (~1h pace)"],
      ["Interval (I)", formatPaceRange(zones.interval, state.unit), JSON.stringify(zones.interval), "VO2max repeats"],
      ["Repetition (R)", formatPaceRange(zones.repetition, state.unit), JSON.stringify(zones.repetition), "Strides & economy"],
    ];
    tbody.innerHTML = rows.map(([n, p, j, d]) => `<tr><td><strong>${n}</strong></td><td class="mono">${p}</td><td class="mono">${j}</td><td>${d}</td></tr>`).join("");

    el("hr-summary").textContent = hrZones
      ? `${hrZones.method}: ` + hrZones.zones.map((z) => `${z.id} ${z.range[0]}–${z.range[1]}`).join(" · ") + " bpm"
      : "Enter Max HR (and optional Resting HR) for Karvonen heart-rate zones.";

    // Race strategy table
    const targetSec =
      state.inputMode === "goal"
        ? parseTimeToSeconds(state.goalTime) || predictRaceSeconds(zones.vdot, DISTANCES[state.distanceKey].km)
        : predictRaceSeconds(zones.vdot, DISTANCES[state.distanceKey].km);
    const strat = computeRaceStrategy(state.distanceKey, targetSec, state.raceStrategy, state.unit);
    el("race-splits-tbody").innerHTML = strat.splits
      .map((s) => `<tr><td class="mono">${s.checkpoint}</td><td class="mono">${s.pace}</td><td class="mono"><strong>${s.elapsed}</strong></td></tr>`)
      .join("");
    el("race-fuel-note").textContent = strat.gels.length
      ? `Suggested fueling: ${strat.gels.join(" · ")}`
      : "Under 75 min: water & electrolytes as needed.";
  }

  function renderExport(weeks, activeWeek, zones, hrZones) {
    document.querySelectorAll("[data-exp-mode]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.expMode === state.exportMode));
    });

    const out = el("export-code");
    const dlBtn = el("btn-download");
    const bulkAll = buildBulkPayloadFromWeeks(weeks);
    const bulkWeek = buildBulkPayloadFromWeeks([activeWeek]);

    if (state.exportMode === "prompt") {
      out.textContent = buildMcpPrompt({
        philosophyId: state.philosophyId,
        distanceKey: state.distanceKey,
        zones,
        hrZones,
        weeks,
        profile: state.profile,
        unit: state.unit,
      });
      dlBtn.style.display = "none";
    } else if (state.exportMode === "json-week") {
      out.textContent = JSON.stringify(bulkWeek, null, 2);
      dlBtn.style.display = "inline-flex";
      dlBtn.textContent = `Download week-${activeWeek.weekNumber}.json`;
    } else if (state.exportMode === "json-block") {
      out.textContent = JSON.stringify(bulkAll, null, 2);
      dlBtn.style.display = "inline-flex";
      dlBtn.textContent = `Download ${weeks.length}wk-block.json`;
    } else {
      out.textContent = buildIcsString(bulkAll.items);
      dlBtn.style.display = "inline-flex";
      dlBtn.textContent = "Download .ics Calendar";
    }
  }

  function renderMethodologies() {
    const tabs = el("method-tabs");
    tabs.innerHTML = "";
    Object.values(PHILOSOPHIES).forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "method-tab";
      btn.setAttribute("aria-selected", String(p.id === state.philosophyId));
      btn.textContent = p.shortName;
      btn.addEventListener("click", () => {
        state.philosophyId = p.id;
        state.customWorkouts = {};
        renderAll();
      });
      tabs.appendChild(btn);
    });

    const p = PHILOSOPHIES[state.philosophyId];
    el("m-title").textContent = p.name;
    el("m-summary").textContent = p.summary;
    el("m-principles").innerHTML = p.principles.map((t) => `<li>${t}</li>`).join("");
    el("m-bar-e").style.width = `${p.intensity.easy}%`;
    el("m-bar-m").style.width = `${p.intensity.moderate}%`;
    el("m-bar-h").style.width = `${p.intensity.hard}%`;
    el("m-legend").textContent = `Easy ${p.intensity.easy}% · Moderate ${p.intensity.moderate}% · Hard ${p.intensity.hard}%`;
    el("m-photo").src = p.photo;
    el("m-photo").alt = `${p.name} running environment`;
    el("m-ref-link").href = p.referenceUrl;
    el("m-ref-link").textContent = `Learn more: ${p.referenceLabel} ↗`;
  }

  function bindEvents() {
    el("theme-btn").addEventListener("click", () => applyTheme(state.theme === "light" ? "dark" : "light"));
    el("nav-profile-status").addEventListener("click", () => {
      switchStudioTab("profile");
      el("planner").scrollIntoView({ behavior: "smooth" });
    });

    document.querySelectorAll("[data-studio-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchStudioTab(btn.dataset.studioTab));
    });

    // Populate philosophy dropdown
    const selPhil = el("sel-philosophy");
    Object.values(PHILOSOPHIES).forEach((p) => {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.name;
      selPhil.appendChild(o);
    });
    selPhil.addEventListener("change", (e) => {
      state.philosophyId = e.target.value;
      state.customWorkouts = {};
      renderAll();
    });

    el("sel-distance").addEventListener("change", (e) => {
      state.distanceKey = e.target.value;
      state.goalTime = DISTANCES[state.distanceKey].defaultTime;
      renderAll();
    });

    el("sel-weeks").addEventListener("change", (e) => {
      state.weeksCount = Number(e.target.value);
      renderAll();
    });

    el("inp-start-date").addEventListener("change", (e) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
        state.startDate = e.target.value;
        state.customWorkouts = {};
        renderAll();
      }
    });

    el("sel-unit").addEventListener("change", (e) => {
      state.unit = e.target.value;
      renderAll();
    });

    // Draggable workout palette chips
    document.querySelectorAll("[data-template-kind]").forEach((chip) => {
      chip.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("application/json", JSON.stringify({ type: "template", kind: chip.dataset.templateKind }));
        e.dataTransfer.effectAllowed = "copy";
      });
    });

    // Tab 2: Profile & Zones
    el("prof-mode").addEventListener("change", (e) => {
      state.inputMode = e.target.value;
      renderAll();
    });
    el("prof-cal-val").addEventListener("input", (e) => {
      if (state.inputMode === "vo2max") state.vo2max = e.target.value;
      else if (state.inputMode === "easy") state.easyPace = e.target.value;
      else state.goalTime = e.target.value;
      renderAll();
    });
    el("prof-max-hr").addEventListener("input", (e) => { state.maxHr = e.target.value; renderAll(); });
    el("prof-rest-hr").addEventListener("input", (e) => { state.restingHr = e.target.value; renderAll(); });
    el("prof-strategy").addEventListener("change", (e) => { state.raceStrategy = e.target.value; renderAll(); });

    const parseFile = (text) => {
      try {
        const parsed = JSON.parse(text);
        applyProfile(parsed.athlete ? parsed : { schema_version: 1, athlete: parsed, history: {} }, true);
      } catch (_) {
        alert("Could not parse Garmin profile JSON. Run: open-garmin-coach profile --out my-profile.json");
      }
    };

    el("prof-file").addEventListener("change", (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => parseFile(String(r.result || ""));
      r.readAsText(f);
    });

    const dz = el("prof-drop");
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("dragover");
      const f = e.dataTransfer?.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => parseFile(String(r.result || ""));
      r.readAsText(f);
    });

    el("btn-demo-profile").addEventListener("click", () => applyProfile(JSON.parse(JSON.stringify(SAMPLE_PROFILE)), true));
    el("btn-clear-profile").addEventListener("click", () => {
      state.profile = null;
      saveProfileLocal(null);
      state.inputMode = "goal";
      renderAll();
    });

    // Tab 3: Export
    document.querySelectorAll("[data-exp-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.exportMode = btn.dataset.expMode;
        renderAll();
      });
    });

    el("btn-copy").addEventListener("click", async () => {
      const txt = el("export-code").textContent;
      try { await navigator.clipboard.writeText(txt); } catch (_) {
        const ta = document.createElement("textarea");
        ta.value = txt;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      el("btn-copy").textContent = "Copied";
      setTimeout(() => { el("btn-copy").textContent = "Copy"; }, 1500);
    });

    el("btn-download").addEventListener("click", () => {
      const txt = el("export-code").textContent;
      const isIcs = state.exportMode === "ics";
      const filename = isIcs
        ? "open-garmin-coach-plan.ics"
        : state.exportMode === "json-week"
        ? `open-garmin-coach-week-${state.selectedWeekIdx + 1}.json`
        : `open-garmin-coach-${state.weeksCount}wk-block.json`;
      const blob = new Blob([txt], { type: isIcs ? "text/calendar;charset=utf-8" : "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });

    el("m-apply-btn").addEventListener("click", () => {
      switchStudioTab("plan");
      el("planner").scrollIntoView({ behavior: "smooth" });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    let savedTheme = null;
    try { savedTheme = localStorage.getItem(STORAGE_THEME_KEY); } catch (_) { savedTheme = null; }
    applyTheme(savedTheme === "dark" ? "dark" : "light");

    try {
      const savedProf = localStorage.getItem(STORAGE_PROFILE_KEY);
      if (savedProf) {
        const parsed = JSON.parse(savedProf);
        state.profile = parsed;
        if (parsed.athlete?.vo2max_running) state.vo2max = String(parsed.athlete.vo2max_running);
        if (parsed.athlete?.max_hr) state.maxHr = String(parsed.athlete.max_hr);
        if (parsed.athlete?.resting_hr) state.restingHr = String(parsed.athlete.resting_hr);
      }
    } catch (_) {
      // ignore
    }

    bindEvents();
    renderAll();
  });

  root.OPEN_GARMIN_COACH = { version: "0.10.0" };
})(typeof window !== "undefined" ? window : globalThis);
