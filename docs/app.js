/* ==========================================================================
   open-garmin-coach — 3D Watch Telemetry, Athlete Profile & Multi-Week Studio
   Zero-build Vanilla JS · Exact Daniels-Gilbert VDOT + make_payload schema
   ========================================================================== */

(function (root) {
  "use strict";

  const REPO_URL = "https://github.com/Danish-588/open-garmin-coach";
  const KM_PER_MILE = 1.609344;
  const STORAGE_PROFILE_KEY = "ogc-athlete-profile-v1";
  const STORAGE_THEME_KEY = "ogc-theme-v3";

  const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const DAY_LABELS = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
  const SLOT_CYCLE = ["off", "easy", "quality", "long", "cross"];
  const SLOT_LABELS = {
    off: "Rest / Off",
    easy: "Easy Run",
    quality: "Key Quality",
    long: "Long Run",
    cross: "Cross-Train",
  };

  const SCHEDULE_PRESETS = {
    balanced: {
      label: "Balanced 5-Day",
      days: {
        mon: { slot: "off", maxMinutes: 0 },
        tue: { slot: "quality", maxMinutes: 60 },
        wed: { slot: "easy", maxMinutes: 45 },
        thu: { slot: "quality", maxMinutes: 60 },
        fri: { slot: "off", maxMinutes: 0 },
        sat: { slot: "easy", maxMinutes: 50 },
        sun: { slot: "long", maxMinutes: 110 },
      },
    },
    busy_weekdays: {
      label: "Busy Weekdays + Sat Long",
      days: {
        mon: { slot: "off", maxMinutes: 0 },
        tue: { slot: "quality", maxMinutes: 40 },
        wed: { slot: "off", maxMinutes: 0 },
        thu: { slot: "easy", maxMinutes: 35 },
        fri: { slot: "cross", maxMinutes: 40 },
        sat: { slot: "long", maxMinutes: 120 },
        sun: { slot: "easy", maxMinutes: 45 },
      },
    },
    minimalist: {
      label: "3-Day Minimalist",
      days: {
        mon: { slot: "off", maxMinutes: 0 },
        tue: { slot: "quality", maxMinutes: 55 },
        wed: { slot: "off", maxMinutes: 0 },
        thu: { slot: "easy", maxMinutes: 45 },
        fri: { slot: "off", maxMinutes: 0 },
        sat: { slot: "off", maxMinutes: 0 },
        sun: { slot: "long", maxMinutes: 100 },
      },
    },
    high_volume: {
      label: "6-Day High Volume",
      days: {
        mon: { slot: "easy", maxMinutes: 45 },
        tue: { slot: "quality", maxMinutes: 70 },
        wed: { slot: "easy", maxMinutes: 55 },
        thu: { slot: "quality", maxMinutes: 70 },
        fri: { slot: "easy", maxMinutes: 40 },
        sat: { slot: "off", maxMinutes: 0 },
        sun: { slot: "long", maxMinutes: 135 },
      },
    },
  };

  const DISTANCES = {
    "5k": { label: "5K", km: 5.0, defaultTime: "22:00" },
    "10k": { label: "10K", km: 10.0, defaultTime: "45:00" },
    half: { label: "Half", km: 21.0975, defaultTime: "1:40:00" },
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

  const ZONE_COLORS = {
    warmup: "#facc15",
    easy: "#22d3ee",
    marathon: "#38bdf8",
    threshold: "#ff7a2f",
    interval: "#ff3b5c",
    repetition: "#fb7185",
    recovery: "#64748b",
    rest: "#64748b",
    cooldown: "#60a5fa",
    cross: "#34d399",
  };

  const PHASE_COLORS = {
    Base: "var(--phase-base)",
    Build: "var(--phase-build)",
    Peak: "var(--phase-peak)",
    Deload: "var(--phase-deload)",
    Taper: "var(--phase-taper)",
  };

  const PHILOSOPHIES = {
    daniels: {
      id: "daniels",
      name: "Jack Daniels (VDOT)",
      shortName: "Daniels VDOT",
      code: "E/M/T/I/R",
      summary:
        "Purpose-driven training anchored to five physiological pace bands calibrated to current race fitness rather than wishful goal pace.",
      principles: [
        "Every session targets a distinct physiological system: Easy, Marathon, Threshold, Interval, or Repetition.",
        "Cruise intervals break threshold work into repeatable 5–8 min segments with 60s jogs.",
        "Quality days are buffered by easy aerobic running so target paces stay crisp and repeatable.",
      ],
      intensity: { easy: 78, moderate: 14, hard: 8 },
      signatures: ["Cruise Intervals (T)", "1000m VO2max (I)", "E + M Finish Long Run", "Easy + Strides"],
    },
    pfitzinger: {
      id: "pfitzinger",
      name: "Pete Pfitzinger",
      shortName: "Pfitzinger",
      code: "MLR + LT",
      summary:
        "High-aerobic endurance structure emphasizing midweek medium-long runs, continuous lactate threshold tempos, and progressive long runs.",
      principles: [
        "Pairs a signature midweek medium-long run with a weekend long run to build deep late-race durability.",
        "Relies on continuous 20–40 min lactate threshold runs and aerobic progression over frequent short track repeats.",
        "Separates gentle recovery jogs from steady general aerobic runs so athletes absorb higher weekly volume.",
      ],
      intensity: { easy: 76, moderate: 18, hard: 6 },
      signatures: ["Midweek Medium-Long", "Continuous LT Tempo", "General Aerobic", "Progressive Long Run"],
    },
    higdon: {
      id: "higdon",
      name: "Hal Higdon",
      shortName: "Hal Higdon",
      code: "Accessible",
      summary:
        "Approachable, sustainable weekly structure built around conversational mileage, goal-pace familiarity, and steady weekend long runs.",
      principles: [
        "Prioritizes consistent weekly rhythm and gradual long-run buildup over complex multi-zone interval math.",
        "Uses comfortable goal-pace runs to build confidence and fueling habits without excessive recovery cost.",
        "Protects dedicated rest and cross-training days so busy runners stay healthy and consistent.",
      ],
      intensity: { easy: 84, moderate: 12, hard: 4 },
      signatures: ["Conversational Long Run", "Goal-Pace Run", "Midweek Base", "Rest & Cross-Train"],
    },
    polarized: {
      id: "polarized",
      name: "80/20 Polarized (Fitzgerald)",
      shortName: "80/20 Polarized",
      code: "80 / 20",
      summary:
        "Eliminates the moderate 'gray zone' by keeping roughly four-fifths of weekly time truly easy so hard sessions are executed fresh.",
      principles: [
        "Roughly 80% of weekly time stays strictly conversational below ventilatory threshold.",
        "The remaining ~20% is deliberate high-intensity work (VO2max intervals, hills, or threshold sets).",
        "Holding back on easy days unlocks higher sustainable volume and sharper quality sessions.",
      ],
      intensity: { easy: 80, moderate: 6, hard: 14 },
      signatures: ["Strict Easy Aerobic", "6×3 min Intervals", "Easy + Strides", "Low-Intensity Long Run"],
    },
    hansons: {
      id: "hansons",
      name: "Hanson's Marathon Method",
      shortName: "Hanson's",
      code: "SOS + Fatigue",
      summary:
        "Simulates the final miles of a race through consistent weekly frequency, two midweek 'Something of Substance' days, and balanced long runs.",
      principles: [
        "Distributes mileage evenly so cumulative fatigue trains late-race resilience without marathon-length training runs.",
        "Centers the week on two SOS sessions: speed/strength repeats plus a sustained goal-pace tempo.",
        "Keeps weekend long runs proportional so athletes recover cleanly into the next training week.",
      ],
      intensity: { easy: 70, moderate: 22, hard: 8 },
      signatures: ["SOS 800m / Strength", "SOS Goal-Pace Tempo", "Tired-Legs Long Run", "Consistent Easy Days"],
    },
    norwegian: {
      id: "norwegian",
      name: "Norwegian Sub-Threshold",
      shortName: "Norwegian",
      code: "Sub-LT2",
      summary:
        "Builds high threshold capacity through repeatable, strictly controlled sub-threshold intervals that stay comfortably below lactate turnpoint.",
      principles: [
        "Favors controlled 3–6 min threshold repeats with short 45–60s recoveries over exhausting all-out workouts.",
        "Restraint is the rule: finishing every threshold session feeling like you could run one more rep speeds recovery.",
        "Combines frequent controlled threshold volume with relaxed aerobic singles and light strides.",
      ],
      intensity: { easy: 75, moderate: 21, hard: 4 },
      signatures: ["5×6 min Sub-Threshold", "10×3 min Controlled T", "Relaxed Aerobic", "Neuromuscular Strides"],
    },
    trail: {
      id: "trail",
      name: "Trail & Ultra",
      shortName: "Trail & Ultra",
      code: "HR + Climb",
      summary:
        "Replaces flat road paces with time-on-feet, heart-rate/effort pacing, climbing strength, and race-fueling rehearsal.",
      principles: [
        "Uses heart-rate and perceived-effort targets instead of flat pace where grade and technical footing dominate.",
        "Develops uphill power and eccentric downhill durability through structured hill repeats.",
        "Uses extended aerobic time-on-feet sessions to dial in 60g+ carbs/hr fueling and hydration.",
      ],
      intensity: { easy: 82, moderate: 13, hard: 5 },
      signatures: ["HR Uphill Repeats", "Time-on-Feet Aerobic", "Fueling Long Run", "Effort-Guided Trail"],
    },
  };

  const SAMPLE_ATHLETE_PROFILE = {
    schema_version: 1,
    generated_at: "2026-05-01",
    athlete: {
      display_name: "demo_runner",
      full_name: "Sample Runner (Demo)",
      vo2max_running: 51.5,
      vo2max_cycling: 49.0,
      resting_hr: 48,
      max_hr: 191,
      weight_kg: 68.5,
    },
    personal_records: [
      { label: "5K", time: "19:52" },
      { label: "10K", time: "41:18" },
      { label: "Half Marathon", time: "1:31:40" },
    ],
    history: {
      window_days: 28,
      total_activities: 19,
      avg_weekly_run_km: 48.5,
      longest_run_km: 22.4,
      avg_run_pace_min_per_km: 5.18,
      weekly_volume: [
        { week_start: "W-4", distance_km: 41.2 },
        { week_start: "W-3", distance_km: 46.8 },
        { week_start: "W-2", distance_km: 54.5 },
        { week_start: "W-1", distance_km: 51.5 },
      ],
      recent_activities: [
        { name: "Sunday Long Run", sport: "running", date: "3d ago", distance_km: 22.4, duration_min: 118 },
        { name: "4x6m Threshold Cruise", sport: "running", date: "5d ago", distance_km: 12.1, duration_min: 57 },
        { name: "Easy Aerobic + Strides", sport: "running", date: "6d ago", distance_km: 9.4, duration_min: 49 },
      ],
    },
  };

  const ROADMAP_ITEMS = [
    {
      status: "shipped",
      title: "v0.9.0 · Garmin Athlete Profile, Readiness, PRs & Multi-Week Planner",
      description:
        "Added get_athlete_profile, get_training_readiness, get_personal_records, generate_training_block (1–16 weeks around custom weekly availability & blackout dates), plus open-garmin-coach profile CLI export.",
    },
    {
      status: "shipped",
      title: "v0.8.0 · VDOT & HR zones engine + update/unschedule tools",
      description:
        "Deterministic Daniels-Gilbert VDOT & Karvonen HR zones (MCP + CLI), in-place update_workout, unschedule_workout, and offline open-garmin-coach validate CLI.",
    },
    {
      status: "shipped",
      title: "v0.7.0 · Bulk scheduling, descriptions & GARTH_TOKEN",
      description:
        "FastMCP 4.x test suite, garth==0.6.3 pin, workout-level descriptions, interactive MFA login CLI, GARTH_TOKEN cloud auth, and rate-limited bulk scheduling.",
    },
    {
      status: "planned",
      title: "Long-term garth auth replacement",
      description:
        "Replace deprecated garth auth layer with a maintained Garmin Connect OAuth/SSO client before PyPI publication.",
    },
    {
      status: "planned",
      title: "Streamable HTTP remote MCP transport",
      description:
        "Optional remote MCP server mode with bearer token auth for hosted cloud coaches and mobile MCP clients.",
    },
    {
      status: "planned",
      title: "Plan-as-code diff sync",
      description:
        "Keep a training block in a versioned JSON/YAML file and sync only added or changed workouts to Garmin Connect without duplicates.",
    },
    {
      status: "idea",
      title: "Trail, hiking, Hyrox & strength exercise libraries",
      description:
        "Expand verified Garmin sportType mappings and structured strength step templates.",
    },
  ];

  // =========================================================================
  // Daniels & Gilbert (1979) VDOT & Karvonen HR Math
  // =========================================================================

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function vo2Cost(v) {
    return -4.6 + 0.182258 * v + 0.000104 * v * v;
  }

  function percentVo2Max(tMin) {
    return (
      0.8 +
      0.1894393 * Math.exp(-0.012778 * tMin) +
      0.2989558 * Math.exp(-0.1932605 * tMin)
    );
  }

  function velocityForVo2(vo2) {
    const a = 0.000104;
    const b = 0.182258;
    const c = -(4.6 + vo2);
    return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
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
    const clean = str.trim();
    if (!clean) return null;
    const parts = clean.split(":").map((p) => p.trim());
    if (parts.length < 2 || parts.length > 3) return null;
    if (!parts.every((p) => /^\d+$/.test(p))) return null;
    const nums = parts.map(Number);
    if (parts.length === 2) {
      if (nums[1] >= 60) return null;
      return nums[0] * 60 + nums[1];
    }
    if (nums[1] >= 60 || nums[2] >= 60) return null;
    return nums[0] * 3600 + nums[1] * 60 + nums[2];
  }

  function formatClock(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function formatPace(minPerKm, unit) {
    const val = unit === "mi" ? minPerKm * KM_PER_MILE : minPerKm;
    const totalSec = Math.round(val * 60);
    return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`;
  }

  function formatPaceRange(range, unit) {
    const fast = Math.min(range[0], range[1]);
    const slow = Math.max(range[0], range[1]);
    return `${formatPace(fast, unit)}–${formatPace(slow, unit)} ${unit === "mi" ? "/mi" : "/km"}`;
  }

  function calculateZones({ distanceKey, inputMode, inputValue, unit, vo2maxDirect }) {
    const dist = DISTANCES[distanceKey] || DISTANCES.marathon;
    let vdot;

    if (inputMode === "vo2max") {
      const v = Number(vo2maxDirect || inputValue);
      if (!Number.isFinite(v) || v < 20 || v > 90) return null;
      vdot = v;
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
    const roundedVdot = Math.round(vdot * 10) / 10;

    const zones = { vdot: roundedVdot };
    for (const [name, [lowF, highF]] of Object.entries(VDOT_BANDS)) {
      zones[name] = [
        round2(1000 / velocityForVo2(roundedVdot * highF)),
        round2(1000 / velocityForVo2(roundedVdot * lowF)),
      ];
    }
    zones.equivalentRaces = {
      "5k": formatClock(predictRaceSeconds(roundedVdot, 5.0)),
      "10k": formatClock(predictRaceSeconds(roundedVdot, 10.0)),
      half: formatClock(predictRaceSeconds(roundedVdot, 21.0975)),
      marathon: formatClock(predictRaceSeconds(roundedVdot, 42.195)),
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

  // =========================================================================
  // Schedule-First Multi-Week Block Engine (1–16 Weeks, Mirrors planner.py)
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

  function phaseForWeek(weekIndex, totalWeeks, deloadEvery) {
    if (totalWeeks === 1) return { phase: "Build", mult: 1.0 };
    const taperWeeks = totalWeeks >= 8 ? 2 : totalWeeks >= 4 ? 1 : 0;
    if (weekIndex >= totalWeeks - taperWeeks) {
      const rem = totalWeeks - weekIndex;
      return { phase: "Taper", mult: rem === 1 ? 0.65 : 0.82 };
    }
    if (deloadEvery >= 3 && weekIndex > 0 && (weekIndex + 1) % deloadEvery === 0) {
      return { phase: "Deload", mult: 0.78 };
    }
    const progress = weekIndex / Math.max(1, totalWeeks - taperWeeks - 1);
    const mult = round2(0.85 + 0.3 * progress);
    const phase = progress < 0.35 ? "Base" : progress < 0.75 ? "Build" : "Peak";
    return { phase, mult };
  }

  function paceTarget(range) {
    return { type: "pace", value: [round2(range[0]), round2(range[1])], unit: "min_per_km" };
  }

  function hrTarget(range) {
    return { type: "heart rate", value: [Math.round(range[0]), Math.round(range[1])], unit: "bpm" };
  }

  function noTarget() {
    return { type: "no target", value: null, unit: null };
  }

  function timeStep(stepName, stepType, seconds, target, stepDescription, zone) {
    return {
      stepName,
      stepDescription: stepDescription || stepName,
      endConditionType: "time",
      stepDuration: seconds,
      stepType,
      target,
      _zone: zone || stepType,
    };
  }

  function repeatStep(iterations, steps) {
    return {
      stepName: `${iterations}x Repeat`,
      stepType: "repeat",
      numberOfIterations: iterations,
      steps,
    };
  }

  function sanitizeWorkoutForMCP(workout) {
    function clean(s) {
      if (s.stepType === "repeat") {
        return {
          stepName: s.stepName,
          stepType: "repeat",
          numberOfIterations: s.numberOfIterations,
          steps: s.steps.map(clean),
        };
      }
      const out = {
        stepName: s.stepName,
        stepDescription: s.stepDescription || s.stepName,
        endConditionType: s.endConditionType || "time",
        stepType: s.stepType,
        target: s.target,
      };
      if (out.endConditionType === "distance") {
        out.stepDistance = s.stepDistance;
        out.distanceUnit = s.distanceUnit;
      } else {
        out.stepDuration = Math.max(10, Number(s.stepDuration) || 60);
      }
      return out;
    }

    return {
      name: workout.name,
      description: workout.description,
      type: workout.type || "running",
      steps: workout.steps.map(clean),
    };
  }

  function estimateStepSeconds(step, zones) {
    if (step.stepType === "repeat") {
      return step.numberOfIterations * step.steps.reduce((a, s) => a + estimateStepSeconds(s, zones), 0);
    }
    if (step.endConditionType !== "distance") return Number(step.stepDuration) || 0;
    const factor = step.distanceUnit === "km" ? 1000 : step.distanceUnit === "mile" ? 1609.344 : 1;
    const meters = (Number(step.stepDistance) || 0) * factor;
    let mpk = (zones.easy[0] + zones.easy[1]) / 2;
    if (step.target && step.target.type === "pace" && Array.isArray(step.target.value)) {
      mpk = (step.target.value[0] + step.target.value[1]) / 2;
    }
    return Math.round((meters / 1000) * mpk * 60);
  }

  function buildSession({ slot, maxMinutes, phase, mult, weekNum, qualityIdx, philosophyId, zones, hrZones }) {
    const preferHr = philosophyId === "trail" && Boolean(hrZones);
    const easyT = () => (preferHr ? hrTarget(hrZones.zones[1].range) : paceTarget(zones.easy));
    const marT = () => (preferHr ? hrTarget(hrZones.zones[2].range) : paceTarget(zones.marathon));
    const thrT = () => (preferHr ? hrTarget(hrZones.zones[3].range) : paceTarget(zones.threshold));
    const intT = () => (preferHr ? hrTarget(hrZones.zones[4].range) : paceTarget(zones.interval));

    const cap = Math.max(20, Number(maxMinutes) || 45);
    const mins = Math.max(20, Math.min(cap, Math.round(cap * Math.min(1.0, mult))));

    if (slot === "cross") {
      return {
        name: `W${String(weekNum).padStart(2, "0")} · Aerobic Cross-Train`,
        description: `${phase} phase low-impact aerobic conditioning (${mins} min) fitted to your ${cap}m window.`,
        type: "cardio",
        steps: [timeStep("Aerobic Cross-Train", "interval", mins * 60, preferHr ? easyT() : noTarget(), "Steady conversational cross-training", "cross")],
      };
    }

    if (slot === "easy") {
      if (phase !== "Deload" && phase !== "Taper" && mins >= 35) {
        const mainM = Math.max(20, mins - 5);
        return {
          name: `W${String(weekNum).padStart(2, "0")} · Easy Aerobic + Strides`,
          description: `${phase} phase easy run (${mainM}m) + 4×20s relaxed strides for cadence & economy.`,
          type: "running",
          steps: [
            timeStep("Easy Aerobic", "interval", mainM * 60, easyT(), "Strictly conversational", "easy"),
            repeatStep(4, [
              timeStep("Stride", "interval", 20, preferHr ? noTarget() : paceTarget(zones.repetition), "Fast, smooth, relaxed form", "interval"),
              timeStep("Walk/Jog Recovery", "recovery", 40, noTarget(), "Full recovery", "recovery"),
            ]),
          ],
        };
      }
      return {
        name: `W${String(weekNum).padStart(2, "0")} · Easy Recovery Run`,
        description: `${phase} phase recovery run capped at ${mins} min. Keep effort light and conversational.`,
        type: "running",
        steps: [timeStep("Easy Run", "interval", mins * 60, easyT(), "Conversational effort", "easy")],
      };
    }

    if (slot === "long") {
      const progressive =
        (phase === "Build" || phase === "Peak") &&
        mins >= 70 &&
        ["daniels", "pfitzinger", "hansons"].includes(philosophyId);
      if (progressive) {
        const finishM = Math.max(15, Math.round(mins * 0.25));
        const baseM = Math.max(30, mins - finishM);
        return {
          name: `W${String(weekNum).padStart(2, "0")} · Progressive Long Run`,
          description: `${phase} phase long run (${baseM}m easy + ${finishM}m steady M finish). Practice 60g carbs/hr fueling.`,
          type: "running",
          steps: [
            timeStep("Endurance Base", "interval", baseM * 60, easyT(), "Relaxed aerobic rhythm", "easy"),
            timeStep("Marathon Finish", "interval", finishM * 60, marT(), "Lock into steady goal pace", "marathon"),
          ],
        };
      }
      return {
        name: `W${String(weekNum).padStart(2, "0")} · Endurance Long Run`,
        description: `${phase} phase time-on-feet long run (${mins} min). Fuel every 35–40 min and finish strong.`,
        type: "running",
        steps: [timeStep("Long Aerobic", "interval", mins * 60, easyT(), "Conversational endurance", "easy")],
      };
    }

    // Quality workout tailored to cap & philosophy
    const wu = mins >= 40 ? 10 : 8;
    const cd = mins >= 40 ? 8 : 6;
    const workBudget = Math.max(12, mins - wu - cd);

    if (philosophyId === "pfitzinger" && qualityIdx % 2 === 0) {
      const tempo = Math.max(12, Math.min(32, workBudget));
      return {
        name: `W${String(weekNum).padStart(2, "0")} · ${tempo}m Lactate Threshold`,
        description: `${phase} phase continuous LT tempo (${tempo}m) fitted cleanly into your ${cap}m window.`,
        type: "running",
        steps: [
          timeStep("Warm-up", "warmup", wu * 60, easyT(), "Gradual warmup", "warmup"),
          timeStep("LT Tempo", "interval", tempo * 60, thrT(), "Sustained threshold rhythm", "threshold"),
          timeStep("Cool-down", "cooldown", cd * 60, easyT(), "Easy cooldown", "cooldown"),
        ],
      };
    }

    if (philosophyId === "norwegian" || (qualityIdx % 2 === 0 && phase !== "Peak")) {
      const repM = workBudget >= 28 ? 6 : 4;
      const reps = Math.max(2, Math.min(6, Math.floor(workBudget / (repM + 1))));
      return {
        name: `W${String(weekNum).padStart(2, "0")} · ${reps}×${repM}m Threshold Cruise`,
        description: `${phase} phase (${PHILOSOPHIES[philosophyId].shortName}): ${reps}×${repM}m controlled Threshold with 60s jogs.`,
        type: "running",
        steps: [
          timeStep("Warm-up", "warmup", wu * 60, easyT(), "Easy jog + mobility", "warmup"),
          repeatStep(reps, [
            timeStep("Threshold Rep", "interval", repM * 60, thrT(), "Comfortably hard, controlled", "threshold"),
            timeStep("Jog Recovery", "recovery", 60, noTarget(), "60s relaxed float", "recovery"),
          ]),
          timeStep("Cool-down", "cooldown", cd * 60, easyT(), "Relaxed cooldown", "cooldown"),
        ],
      };
    }

    const repM = 3;
    const recM = 2;
    const reps = Math.max(3, Math.min(7, Math.floor(workBudget / (repM + recM))));
    const isTrail = philosophyId === "trail";
    return {
      name: `W${String(weekNum).padStart(2, "0")} · ${reps}×${repM}m ${isTrail ? "Hill Climbs" : "VO2max Intervals"}`,
      description: `${phase} phase (${PHILOSOPHIES[philosophyId].shortName}): ${reps}×${repM}m ${
        isTrail ? "uphill repeats by effort/HR" : "crisp VO2max repeats"
      } with ${recM}m jogs.`,
      type: "running",
      steps: [
        timeStep("Warm-up", "warmup", wu * 60, easyT(), "Easy jog + 2 strides", "warmup"),
        repeatStep(reps, [
          timeStep(isTrail ? "Uphill Climb" : "VO2max Rep", "interval", repM * 60, isTrail ? thrT() : intT(), "Strong even effort", isTrail ? "threshold" : "interval"),
          timeStep("Easy Recovery", "recovery", recM * 60, noTarget(), "Drop HR smoothly", "recovery"),
        ]),
        timeStep("Cool-down", "cooldown", cd * 60, easyT(), "Easy cooldown", "cooldown"),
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
    const blackoutSet = new Set(
      (blackoutDates || [])
        .map((s) => s.trim())
        .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
    );

    const weeks = [];
    for (let w = 0; w < weeksCount; w += 1) {
      const { phase, mult } = phaseForWeek(w, weeksCount, deloadEvery);
      const weekStart = addDaysISO(start, w * 7);
      let qualityIdx = 0;
      let weekSeconds = 0;
      let activeDays = 0;
      const days = [];

      for (let d = 0; d < 7; d += 1) {
        const iso = addDaysISO(weekStart, d);
        const dt = new Date(`${iso}T12:00:00`);
        const weekdayIdx = (dt.getDay() + 6) % 7; // Mon=0..Sun=6
        const dayKey = DAY_KEYS[weekdayIdx];
        const cfg = availability[dayKey] || { slot: "off", maxMinutes: 0 };

        if (blackoutSet.has(iso)) {
          days.push({ date: iso, dayKey, dayLabel: DAY_LABELS[dayKey], isRest: true, isBlackout: true, workout: null, mcpWorkout: null, totalSeconds: 0 });
          continue;
        }
        if (cfg.slot === "off") {
          days.push({ date: iso, dayKey, dayLabel: DAY_LABELS[dayKey], isRest: true, isBlackout: false, workout: null, mcpWorkout: null, totalSeconds: 0 });
          continue;
        }

        const override = customWorkouts && customWorkouts[iso];
        const workout = override
          ? override
          : buildSession({
              slot: cfg.slot,
              maxMinutes: cfg.maxMinutes,
              phase,
              mult,
              weekNum: w + 1,
              qualityIdx,
              philosophyId,
              zones,
              hrZones,
            });
        if (cfg.slot === "quality") qualityIdx += 1;

        const totalSeconds = workout.steps.reduce((acc, s) => acc + estimateStepSeconds(s, zones), 0);
        weekSeconds += totalSeconds;
        activeDays += 1;

        days.push({
          date: iso,
          dayKey,
          dayLabel: DAY_LABELS[dayKey],
          slot: cfg.slot,
          isRest: false,
          isBlackout: false,
          isCustomized: Boolean(override),
          workout,
          mcpWorkout: sanitizeWorkoutForMCP(workout),
          totalSeconds,
        });
      }

      weeks.push({
        weekNumber: w + 1,
        startDate: weekStart,
        phase,
        mult,
        activeDays,
        totalMinutes: Math.round(weekSeconds / 60),
        days,
      });
    }

    return weeks;
  }

  function flattenWatchSteps(steps, zones, unit) {
    const out = [];
    const fmtTarget = (t) => {
      if (!t || t.type === "no target") return "No Target · Easy";
      if (t.type === "pace") return formatPaceRange(t.value, unit);
      if (t.type === "heart rate") return `${t.value[0]}–${t.value[1]} bpm`;
      return t.type;
    };
    const fmtMeasure = (s) =>
      s.endConditionType === "distance" ? `${s.stepDistance} ${s.distanceUnit}` : formatClock(s.stepDuration);

    for (const s of steps) {
      if (s.stepType === "repeat") {
        for (let r = 1; r <= s.numberOfIterations; r += 1) {
          for (const c of s.steps) {
            out.push({
              title: c.stepName,
              badge: `Rep ${r}/${s.numberOfIterations} · ${c.stepType}`,
              measure: fmtMeasure(c),
              targetText: fmtTarget(c.target),
              zone: c._zone || c.stepType,
              seconds: estimateStepSeconds(c, zones),
            });
          }
        }
      } else {
        out.push({
          title: s.stepName,
          badge: s.stepType,
          measure: fmtMeasure(s),
          targetText: fmtTarget(s.target),
          zone: s._zone || s.stepType,
          seconds: estimateStepSeconds(s, zones),
        });
      }
    }
    return out;
  }

  function summarizeStepLines(steps, unit) {
    const fmt = (s) => {
      const dur =
        s.endConditionType === "distance"
          ? `${s.stepDistance} ${s.distanceUnit}`
          : s.stepDuration >= 60 && s.stepDuration % 60 === 0
          ? `${s.stepDuration / 60}m`
          : `${s.stepDuration}s`;
      let tgt = "Easy";
      if (s.target && s.target.type === "pace") tgt = formatPaceRange(s.target.value, unit);
      else if (s.target && s.target.type === "heart rate") tgt = `${s.target.value[0]}–${s.target.value[1]} bpm`;
      return { label: `${s.stepName} · ${dur}`, target: tgt };
    };
    const lines = [];
    for (const s of steps) {
      if (s.stepType === "repeat") {
        const main = fmt(s.steps[0]);
        const rec = s.steps[1];
        const recTxt = rec ? (rec.stepDuration >= 60 ? `${Math.round(rec.stepDuration / 60)}m` : `${rec.stepDuration}s`) : "";
        lines.push({ label: `${s.numberOfIterations}× ${main.label}${recTxt ? ` / ${recTxt}` : ""}`, target: main.target });
      } else {
        lines.push(fmt(s));
      }
    }
    return lines;
  }

  function buildBulkPayloadFromWeeks(weeks) {
    const items = [];
    for (const wk of weeks) {
      for (const day of wk.days) {
        if (!day.isRest && day.mcpWorkout) {
          items.push({ date: day.date, workout: day.mcpWorkout });
        }
      }
    }
    return { items, delay_seconds: 1.0 };
  }

  // Backwards-compatible helper for CI scripts
  function generateSampleWeek({ philosophyId, distanceKey, zones, daysPerWeek }) {
    const avail = JSON.parse(JSON.stringify(SCHEDULE_PRESETS.balanced.days));
    const activeOrder = ["tue", "sun", "thu", "sat", "wed", "mon", "fri"];
    DAY_KEYS.forEach((k) => {
      avail[k].slot = "off";
      avail[k].maxMinutes = 0;
    });
    activeOrder.slice(0, daysPerWeek || 5).forEach((k, idx) => {
      avail[k].slot = idx === 1 ? "long" : idx === 0 || idx === 2 ? "quality" : "easy";
      avail[k].maxMinutes = idx === 1 ? 105 : idx === 0 || idx === 2 ? 60 : 45;
    });
    const weeks = generateMultiWeekBlock({
      philosophyId,
      zones,
      hrZones: null,
      weeksCount: 1,
      startDate: nextMondayISO(),
      availability: avail,
      blackoutDates: [],
      deloadEvery: 4,
      customWorkouts: {},
    });
    return weeks[0].days;
  }

  function buildBulkPayload(weekDays) {
    return {
      items: weekDays.filter((d) => !d.isRest).map((d) => ({ date: d.date, workout: d.mcpWorkout })),
      delay_seconds: 1.0,
    };
  }

  function buildMcpPrompt({ philosophyId, distanceKey, zones, hrZones, weeks, availability, blackoutDates, profile, unit }) {
    const phil = PHILOSOPHIES[philosophyId];
    const dist = DISTANCES[distanceKey];
    const availSummary = DAY_KEYS.map((k) => {
      const c = availability[k];
      return `  - ${DAY_LABELS[k]}: ${SLOT_LABELS[c.slot]}${c.slot !== "off" ? ` (max ${c.maxMinutes} min)` : ""}`;
    }).join("\n");

    const lines = [
      `You are my running coach connected to the open-garmin-coach MCP server.`,
      `First call \`get_athlete_profile\` and \`get_training_readiness\` if live Garmin data is connected, then adapt and schedule a ${weeks.length}-week ${phil.name} training block for ${dist.label} starting ${weeks[0].startDate}.`,
      ``,
    ];

    if (profile && profile.athlete) {
      const a = profile.athlete;
      const h = profile.history || {};
      lines.push(
        `Athlete Profile Context:`,
        `- Name: ${a.full_name || a.display_name || "Athlete"}`,
        `- Running VO2max: ${a.vo2max_running ?? "N/A"} | Resting HR: ${a.resting_hr ?? "N/A"} bpm | Max HR: ${a.max_hr ?? "N/A"} bpm`,
        `- Recent 28d Running Volume: ${h.avg_weekly_run_km ?? "N/A"} km/wk | Longest Run: ${h.longest_run_km ?? "N/A"} km`,
        ``
      );
    }

    lines.push(
      `Calculated Zones (VDOT ${zones.vdot}):`,
      `- Easy (E): ${formatPaceRange(zones.easy, unit)} (json: [${zones.easy[0]}, ${zones.easy[1]}] min_per_km)`,
      `- Marathon (M): ${formatPaceRange(zones.marathon, unit)} (json: [${zones.marathon[0]}, ${zones.marathon[1]}] min_per_km)`,
      `- Threshold (T): ${formatPaceRange(zones.threshold, unit)} (json: [${zones.threshold[0]}, ${zones.threshold[1]}] min_per_km)`,
      `- Interval (I): ${formatPaceRange(zones.interval, unit)} (json: [${zones.interval[0]}, ${zones.interval[1]}] min_per_km)`,
      `- Repetition (R): ${formatPaceRange(zones.repetition, unit)} (json: [${zones.repetition[0]}, ${zones.repetition[1]}] min_per_km)`
    );
    if (hrZones) {
      lines.push(`- HR (${hrZones.method}): ` + hrZones.zones.map((z) => `${z.id} ${z.range[0]}–${z.range[1]}`).join(" · ") + " bpm");
    }

    lines.push(
      ``,
      `My Weekly Schedule Constraints (DO NOT exceed per-day time caps):`,
      availSummary
    );
    if (blackoutDates.length) {
      lines.push(`Blackout Dates (skip workouts): ${blackoutDates.join(", ")}`);
    }

    lines.push(
      ``,
      `Block Phases (${weeks.length} weeks, ${buildBulkPayloadFromWeeks(weeks).items.length} workouts):`,
      ...weeks.map((w) => `  - Week ${w.weekNumber} (${w.startDate}): ${w.phase} · ${w.activeDays} sessions · ~${w.totalMinutes} min`),
      ``,
      `Execution Instructions:`,
      `1. Respect every per-day time cap and blackout date above.`,
      `2. Include a concise workout-level "description" (fueling, effort cues) on every workout.`,
      `3. Upload and schedule using \`bulk_upload_and_schedule_workouts\` with \`delay_seconds=1.0\`.`,
      `4. Use \`update_workout\` or \`unschedule_workout\` if we adjust any session later.`
    );

    return lines.join("\n");
  }

  // Node.js export for CI verification
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      DISTANCES,
      PHILOSOPHIES,
      ROADMAP_ITEMS,
      SCHEDULE_PRESETS,
      calculateZones,
      calculateHrZones,
      generateMultiWeekBlock,
      generateSampleWeek,
      buildBulkPayloadFromWeeks,
      buildBulkPayload,
      buildMcpPrompt,
      flattenWatchSteps,
      sanitizeWorkoutForMCP,
    };
    return;
  }

  // =========================================================================
  // Browser Application State & 3D Interactions
  // =========================================================================

  const state = {
    theme: "dark",
    philosophyId: "daniels",
    distanceKey: "marathon",
    inputMode: "goal", // "goal" | "vo2max" | "easy"
    unit: "km",
    goalTime: "3:30:00",
    easyPace: "5:45",
    vo2maxInput: "51.5",
    maxHr: "",
    restingHr: "",
    weeksCount: 8,
    deloadEvery: 4,
    startDate: nextMondayISO(),
    blackoutInput: "",
    availability: JSON.parse(JSON.stringify(SCHEDULE_PRESETS.balanced.days)),
    customWorkouts: {},
    selectedWeekIdx: 0,
    selectedDayDate: null,
    watchStepIdx: 0,
    watchPlaying: false,
    outputTab: "prompt", // "prompt" | "json-single" | "json-week" | "json-block"
    roadmapFilter: "all",
    profile: null,
  };

  let watchTimer = null;
  let cachedWeeks = [];
  let cachedZones = null;
  let cachedHrZones = null;

  function el(id) {
    return document.getElementById(id);
  }

  function saveProfileLocal(profile) {
    try {
      if (profile) localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
      else localStorage.removeItem(STORAGE_PROFILE_KEY);
    } catch (_) {
      // ignore storage errors
    }
  }

  function loadProfileLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_PROFILE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch (_) {
      // ignore
    }
    el("theme-toggle").textContent = theme === "dark" ? "Alpine Light" : "Carbon Dark";
  }

  function applyImportedProfile(profile, switchToVo2 = true) {
    state.profile = profile;
    saveProfileLocal(profile);
    if (profile && profile.athlete) {
      const a = profile.athlete;
      if (a.vo2max_running) {
        state.vo2maxInput = String(a.vo2max_running);
        if (switchToVo2) state.inputMode = "vo2max";
      }
      if (a.max_hr) state.maxHr = String(a.max_hr);
      if (a.resting_hr) state.restingHr = String(a.resting_hr);
    }
    renderProfileSection();
    renderStudio();
  }

  function renderProfileSection() {
    const p = state.profile;
    const chip = el("nav-profile-chip");
    const nameIn = el("prof-name");
    const vo2In = el("prof-vo2max");
    const maxHrIn = el("prof-max-hr");
    const restHrIn = el("prof-rest-hr");
    const volIn = el("prof-weekly-km");
    const longIn = el("prof-longest-km");

    if (p && p.athlete) {
      const a = p.athlete;
      const h = p.history || {};
      chip.textContent = `${a.full_name || a.display_name || "Athlete"} · VO2 ${a.vo2max_running ?? "—"}`;
      nameIn.value = a.full_name || a.display_name || "";
      vo2In.value = a.vo2max_running ?? "";
      maxHrIn.value = a.max_hr ?? "";
      restHrIn.value = a.resting_hr ?? "";
      volIn.value = h.avg_weekly_run_km ?? "";
      longIn.value = h.longest_run_km ?? "";

      el("kpi-vo2").textContent = a.vo2max_running ? `${a.vo2max_running}` : "—";
      el("kpi-vol").textContent = h.avg_weekly_run_km ? `${h.avg_weekly_run_km} km` : "—";
      el("kpi-rhr").textContent = a.resting_hr ? `${a.resting_hr} bpm` : "—";

      const series = Array.isArray(h.weekly_volume) && h.weekly_volume.length ? h.weekly_volume : [];
      const maxKm = Math.max(10, ...series.map((s) => s.distance_km || 0));
      el("spark-bars").innerHTML = series.length
        ? series
            .map(
              (s) => `
          <div class="spark-col" title="${s.week_start}: ${s.distance_km} km">
            <span class="spark-val">${s.distance_km}</span>
            <div class="spark-bar" style="height:${Math.max(18, Math.round((s.distance_km / maxKm) * 100))}%"></div>
            <span class="spark-lbl">${s.week_start.slice(-5)}</span>
          </div>`
            )
            .join("")
        : `<p style="font-size:0.78rem;color:var(--ink-3);align-self:center;">Import Garmin profile JSON to view 4-week mileage history.</p>`;

      const recent = Array.isArray(h.recent_activities) ? h.recent_activities.slice(0, 3) : [];
      el("recent-activities").innerHTML = recent.length
        ? recent
            .map(
              (r) => `
          <li>
            <span><strong>${r.name}</strong> · ${r.date || ""}</span>
            <span class="mono">${r.distance_km} km · ${Math.round(r.duration_min)}m</span>
          </li>`
            )
            .join("")
        : `<li><span>No Garmin activities imported yet.</span><span class="mono">CLI: profile</span></li>`;
    } else {
      chip.textContent = "Set Athlete Profile";
      el("kpi-vo2").textContent = state.vo2maxInput || "—";
      el("kpi-vol").textContent = "—";
      el("kpi-rhr").textContent = state.restingHr ? `${state.restingHr} bpm` : "—";
      el("spark-bars").innerHTML =
        `<p style="font-size:0.78rem;color:var(--ink-3);align-self:center;">Run <code>open-garmin-coach profile --out profile.json</code> and drop it here—or click Load Demo Runner.</p>`;
      el("recent-activities").innerHTML =
        `<li><span>Connect your local Garmin export to personalize zones &amp; history.</span><span class="mono">100% local</span></li>`;
    }
  }

  function renderWatch(day, zones) {
    if (!day || day.isRest || !day.workout) return;
    const steps = flattenWatchSteps(day.workout.steps, zones, state.unit);
    if (!steps.length) return;
    state.watchStepIdx = ((state.watchStepIdx % steps.length) + steps.length) % steps.length;

    const cur = steps[state.watchStepIdx];
    const nxt = steps[state.watchStepIdx + 1];
    const color = ZONE_COLORS[cur.zone] || "#c9ff2e";

    el("w-meta").textContent = `${state.watchStepIdx + 1}/${steps.length} · ${cur.badge.toUpperCase()}`;
    el("w-title").textContent = cur.title;
    el("w-measure").textContent = cur.measure;
    el("w-target").textContent = cur.targetText;
    el("w-next").textContent = nxt ? `NEXT: ${nxt.measure} ${nxt.title}` : "FINAL STEP · FINISH";
    el("watch-caption").textContent = `Week ${state.selectedWeekIdx + 1} · ${day.dayLabel} ${day.date} · ${day.workout.name}`;
    el("floater-vdot").textContent = `VDOT ${zones.vdot.toFixed(1)}`;
    el("floater-block").textContent = `${state.weeksCount}w · ${cachedWeeks[state.selectedWeekIdx]?.phase || "Build"}`;

    const arc = el("watch-arc");
    const circ = 2 * Math.PI * 116;
    const pct = (state.watchStepIdx + 1) / steps.length;
    arc.style.strokeDasharray = `${circ}`;
    arc.style.strokeDashoffset = `${circ * (1 - pct)}`;
    arc.style.stroke = color;
  }

  function init3DWatchTilt() {
    const rig = el("watch-rig");
    const dial = el("watch-dial");
    if (!rig || !dial) return;

    rig.addEventListener("pointermove", (e) => {
      const rect = rig.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      const rotY = (x - 0.5) * 26;
      const rotX = (0.5 - y) * 24;
      rig.style.transform = `rotateX(${rotX.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg)`;
      dial.style.setProperty("--glare-x", `${Math.round(x * 100)}%`);
      dial.style.setProperty("--glare-y", `${Math.round(y * 100)}%`);
    });

    rig.addEventListener("pointerleave", () => {
      rig.style.transform = "rotateX(6deg) rotateY(-8deg)";
      dial.style.setProperty("--glare-x", "30%");
      dial.style.setProperty("--glare-y", "24%");
    });

    // Subtle resting 3D angle
    rig.style.transform = "rotateX(6deg) rotateY(-8deg)";
  }

  function renderAvailabilityGrid() {
    const grid = el("avail-grid");
    grid.innerHTML = "";
    DAY_KEYS.forEach((dayKey) => {
      const cfg = state.availability[dayKey];
      const box = document.createElement("div");
      box.className = "avail-day";
      box.dataset.slot = cfg.slot;

      const capOptions = [20, 30, 35, 40, 45, 50, 60, 75, 90, 105, 110, 120, 135, 150, 180]
        .map((m) => `<option value="${m}" ${cfg.maxMinutes === m ? "selected" : ""}>≤ ${m}m</option>`)
        .join("");

      box.innerHTML = `
        <div class="avail-day-head">
          <span>${DAY_LABELS[dayKey]}</span>
          <span>${cfg.slot === "off" ? "OFF" : `${cfg.maxMinutes}m`}</span>
        </div>
        <button type="button" class="avail-slot-btn" data-cycle-day="${dayKey}">${SLOT_LABELS[cfg.slot]}</button>
        <select class="avail-cap-select" data-cap-day="${dayKey}" ${cfg.slot === "off" ? "disabled" : ""} aria-label="${DAY_LABELS[dayKey]} time budget">
          ${capOptions}
        </select>
      `;

      box.querySelector("[data-cycle-day]").addEventListener("click", () => {
        const nextIdx = (SLOT_CYCLE.indexOf(cfg.slot) + 1) % SLOT_CYCLE.length;
        const nextSlot = SLOT_CYCLE[nextIdx];
        cfg.slot = nextSlot;
        if (nextSlot === "off") cfg.maxMinutes = 0;
        else if (nextSlot === "long") cfg.maxMinutes = 105;
        else if (nextSlot === "quality") cfg.maxMinutes = 60;
        else cfg.maxMinutes = 45;
        state.customWorkouts = {};
        renderStudio();
      });

      box.querySelector("[data-cap-day]").addEventListener("change", (e) => {
        cfg.maxMinutes = Number(e.target.value);
        state.customWorkouts = {};
        renderStudio();
      });

      grid.appendChild(box);
    });
  }

  function renderCustomizer(day, zones, hrZones) {
    const panel = el("customizer-body");
    if (!day || day.isRest || !day.workout) {
      panel.innerHTML = `<p style="font-size:0.84rem;color:var(--ink-3);">Select any active workout card on the left to customize its title, description, or individual steps.</p>`;
      return;
    }

    const w = day.workout;
    const flatEditable = [];
    w.steps.forEach((step, idx) => {
      if (step.stepType === "repeat") {
        flatEditable.push({ idx, isRepeat: true, step });
      } else {
        flatEditable.push({ idx, isRepeat: false, step });
      }
    });

    panel.innerHTML = `
      <div class="field">
        <label class="field-lbl" for="edit-w-name">Workout Title (${day.dayLabel} ${day.date})</label>
        <input id="edit-w-name" class="inp" type="text" value="${w.name.replace(/"/g, "&quot;")}" />
      </div>
      <div class="field">
        <label class="field-lbl" for="edit-w-desc">Workout Description / Fueling Note</label>
        <input id="edit-w-desc" class="inp" type="text" value="${(w.description || "").replace(/"/g, "&quot;")}" />
      </div>
      <div class="field">
        <span class="field-lbl">Steps (Name · Min/Reps · Zone/Rep-Min)</span>
        <div id="step-editor-list" class="step-editor-list"></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="add-step-btn" type="button" class="btn btn-glass btn-sm">+ Add Step</button>
        <button id="reset-day-btn" type="button" class="btn btn-glass btn-sm" ${day.isCustomized ? "" : "disabled"}>Reset Day</button>
      </div>
    `;

    const cloneAndCommit = (mutator) => {
      const copy = JSON.parse(JSON.stringify(day.workout));
      mutator(copy);
      state.customWorkouts[day.date] = copy;
      renderStudio();
    };

    el("edit-w-name").addEventListener("change", (e) => {
      cloneAndCommit((copy) => {
        copy.name = e.target.value.trim() || copy.name;
      });
    });

    el("edit-w-desc").addEventListener("change", (e) => {
      cloneAndCommit((copy) => {
        copy.description = e.target.value.trim();
      });
    });

    const listEl = el("step-editor-list");
    flatEditable.forEach(({ idx, isRepeat, step }) => {
      const row = document.createElement("div");
      row.className = "step-row";

      if (isRepeat) {
        const workSec = step.steps[0]?.stepDuration || 180;
        row.innerHTML = `
          <input type="text" value="${step.steps[0]?.stepName || "Interval"}" aria-label="Repeat interval name" />
          <input type="number" min="1" max="20" value="${step.numberOfIterations}" title="Repeat count (×)" placeholder="reps" aria-label="Repeat count" />
          <input type="number" min="1" max="60" value="${Math.max(1, Math.round(workSec / 60))}" title="Minutes per rep" placeholder="min/rep" aria-label="Rep minutes" />
          <button type="button" class="step-del" title="Remove repeat">×</button>
        `;
        const inputs = row.querySelectorAll("input");
        inputs[0].addEventListener("change", (e) => cloneAndCommit((c) => { c.steps[idx].steps[0].stepName = e.target.value || "Interval"; }));
        inputs[1].addEventListener("change", (e) => cloneAndCommit((c) => { c.steps[idx].numberOfIterations = Math.max(1, Number(e.target.value) || 1); c.steps[idx].stepName = `${c.steps[idx].numberOfIterations}x Repeat`; }));
        inputs[2].addEventListener("change", (e) => cloneAndCommit((c) => { c.steps[idx].steps[0].stepDuration = Math.max(1, Number(e.target.value) || 1) * 60; }));
      } else {
        const mins = Math.max(1, Math.round((step.stepDuration || 300) / 60));
        const curZone = step._zone || "easy";
        row.innerHTML = `
          <input type="text" value="${step.stepName}" aria-label="Step name" />
          <input type="number" min="1" max="240" value="${mins}" title="Duration (min)" aria-label="Step minutes" />
          <select aria-label="Target zone">
            <option value="easy" ${curZone === "easy" || curZone === "warmup" || curZone === "cooldown" ? "selected" : ""}>Easy (E)</option>
            <option value="marathon" ${curZone === "marathon" ? "selected" : ""}>Marathon (M)</option>
            <option value="threshold" ${curZone === "threshold" ? "selected" : ""}>Threshold (T)</option>
            <option value="interval" ${curZone === "interval" ? "selected" : ""}>Interval (I)</option>
            <option value="recovery" ${curZone === "recovery" ? "selected" : ""}>No Target</option>
          </select>
          <button type="button" class="step-del" title="Remove step">×</button>
        `;
        const [nameIn, minIn] = row.querySelectorAll("input");
        const zoneSel = row.querySelector("select");
        nameIn.addEventListener("change", (e) => cloneAndCommit((c) => { c.steps[idx].stepName = e.target.value || "Step"; }));
        minIn.addEventListener("change", (e) => cloneAndCommit((c) => { c.steps[idx].endConditionType = "time"; c.steps[idx].stepDuration = Math.max(1, Number(e.target.value) || 1) * 60; }));
        zoneSel.addEventListener("change", (e) => {
          const z = e.target.value;
          cloneAndCommit((c) => {
            c.steps[idx]._zone = z;
            c.steps[idx].target = z === "recovery" ? noTarget() : paceTarget(zones[z] || zones.easy);
          });
        });
      }

      row.querySelector(".step-del").addEventListener("click", () => {
        if (w.steps.length <= 1) return;
        cloneAndCommit((c) => { c.steps.splice(idx, 1); });
      });

      listEl.appendChild(row);
    });

    el("add-step-btn").addEventListener("click", () => {
      cloneAndCommit((c) => {
        c.steps.push(timeStep("Custom Segment", "interval", 10 * 60, hrZones && state.philosophyId === "trail" ? hrTarget(hrZones.zones[2].range) : paceTarget(zones.threshold), "Custom added step", "threshold"));
      });
    });

    el("reset-day-btn").addEventListener("click", () => {
      delete state.customWorkouts[day.date];
      renderStudio();
    });
  }

  function renderStudio() {
    // Sync top controls
    el("builder-philosophy").value = state.philosophyId;
    el("builder-weeks").value = String(state.weeksCount);
    el("builder-weeks-val").textContent = `${state.weeksCount} wk${state.weeksCount > 1 ? "s" : ""}`;
    el("builder-start-date").value = state.startDate;
    el("builder-deload").value = String(state.deloadEvery);

    document.querySelectorAll("[data-distance]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.distance === state.distanceKey)));
    document.querySelectorAll("[data-unit]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === state.unit)));
    document.querySelectorAll("[data-input-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.inputMode === state.inputMode)));

    const valInput = el("builder-cal-input");
    const valLbl = el("builder-cal-label");
    if (state.inputMode === "vo2max") {
      valLbl.textContent = "Garmin VO2max";
      valInput.placeholder = "51.5";
      if (valInput.value !== state.vo2maxInput) valInput.value = state.vo2maxInput;
    } else if (state.inputMode === "easy") {
      valLbl.textContent = `Easy Pace (${state.unit === "mi" ? "/mi" : "/km"})`;
      valInput.placeholder = state.unit === "mi" ? "9:15" : "5:45";
      if (valInput.value !== state.easyPace) valInput.value = state.easyPace;
    } else {
      valLbl.textContent = `Goal ${DISTANCES[state.distanceKey].label} Time`;
      valInput.placeholder = DISTANCES[state.distanceKey].defaultTime;
      if (valInput.value !== state.goalTime) valInput.value = state.goalTime;
    }

    renderAvailabilityGrid();

    const activeVal =
      state.inputMode === "vo2max"
        ? state.vo2maxInput
        : state.inputMode === "easy"
        ? state.easyPace
        : state.goalTime;

    const zones = calculateZones({
      distanceKey: state.distanceKey,
      inputMode: state.inputMode,
      inputValue: activeVal,
      unit: state.unit,
      vo2maxDirect: state.vo2maxInput,
    });

    if (!zones) {
      el("builder-err").textContent = "Enter a valid race time (e.g. 3:30:00), VO2max (20–90), or pace (5:45).";
      return;
    }
    el("builder-err").textContent = "";
    cachedZones = zones;
    cachedHrZones = calculateHrZones(state.maxHr, state.restingHr);

    // Update 5 pace zones + VDOT
    el("studio-vdot").textContent = zones.vdot.toFixed(1);
    el("eq-5k").textContent = zones.equivalentRaces["5k"];
    el("eq-10k").textContent = zones.equivalentRaces["10k"];
    el("eq-half").textContent = zones.equivalentRaces.half;
    el("eq-mar").textContent = zones.equivalentRaces.marathon;

    el("z-e").textContent = formatPaceRange(zones.easy, state.unit);
    el("z-m").textContent = formatPaceRange(zones.marathon, state.unit);
    el("z-t").textContent = formatPaceRange(zones.threshold, state.unit);
    el("z-i").textContent = formatPaceRange(zones.interval, state.unit);
    el("z-r").textContent = formatPaceRange(zones.repetition, state.unit);

    const blackouts = state.blackoutInput
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));

    const weeks = generateMultiWeekBlock({
      philosophyId: state.philosophyId,
      zones,
      hrZones: cachedHrZones,
      weeksCount: state.weeksCount,
      startDate: state.startDate,
      availability: state.availability,
      blackoutDates: blackouts,
      deloadEvery: state.deloadEvery,
      customWorkouts: state.customWorkouts,
    });
    cachedWeeks = weeks;

    if (state.selectedWeekIdx >= weeks.length) state.selectedWeekIdx = 0;
    const activeWeek = weeks[state.selectedWeekIdx];

    // Render 3D Isometric Multi-Week Skyline
    const maxMins = Math.max(60, ...weeks.map((w) => w.totalMinutes));
    const stage = el("skyline-stage");
    stage.innerHTML = "";
    weeks.forEach((wk, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "iso-week";
      btn.setAttribute("aria-pressed", String(idx === state.selectedWeekIdx));
      btn.title = `Week ${wk.weekNumber} (${wk.phase}): ${wk.activeDays} sessions · ~${wk.totalMinutes} min`;
      const pct = Math.max(18, Math.round((wk.totalMinutes / maxMins) * 95));
      const color = PHASE_COLORS[wk.phase] || "var(--volt)";
      btn.innerHTML = `
        <div class="iso-bar-wrap">
          <div class="iso-prism" style="--bar-h:${pct}%;--phase-color:${color};"></div>
        </div>
        <span class="iso-lbl">W${wk.weekNumber}</span>
      `;
      btn.addEventListener("click", () => {
        state.selectedWeekIdx = idx;
        state.selectedDayDate = null;
        state.watchStepIdx = 0;
        renderStudio();
      });
      stage.appendChild(btn);
    });

    el("active-week-title").textContent = `Week ${activeWeek.weekNumber} of ${weeks.length} · ${activeWeek.phase} Phase (~${activeWeek.totalMinutes} min)`;

    // Pick selected active day in active week
    const activeDays = activeWeek.days.filter((d) => !d.isRest);
    let selectedDay = activeDays.find((d) => d.date === state.selectedDayDate) || activeDays[0] || null;
    if (selectedDay) state.selectedDayDate = selectedDay.date;

    // Render Week Cards
    const cards = el("week-cards");
    cards.innerHTML = "";
    activeWeek.days.forEach((day) => {
      if (day.isRest) {
        const div = document.createElement("div");
        div.className = "w-card rest";
        div.innerHTML = `
          <div class="w-card-top"><span>${day.dayLabel} · ${day.date.slice(5)}</span><span>${day.isBlackout ? "BLACKOUT" : "OFF"}</span></div>
          <div class="w-card-name">${day.isBlackout ? "Skipped (Blackout)" : "Rest / Recovery"}</div>
          <p class="w-card-desc">${day.isBlackout ? "Protected calendar blackout date." : "Scheduled off day around your week."}</p>
        `;
        cards.appendChild(div);
        return;
      }

      const isSel = selectedDay && day.date === selectedDay.date;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `w-card clickable${isSel ? " selected" : ""}`;
      btn.setAttribute("aria-pressed", String(isSel));

      const flatSteps = flattenWatchSteps(day.workout.steps, zones, state.unit);
      const barsHtml = flatSteps
        .map((st) => `<span class="mini-seg ${st.zone}" style="width:${Math.max(4, (st.seconds / Math.max(1, day.totalSeconds)) * 100).toFixed(1)}%"></span>`)
        .join("");

      const linesHtml = summarizeStepLines(day.workout.steps, state.unit)
        .map((l) => `<li><span>${l.label}</span><span class="mono">${l.target}</span></li>`)
        .join("");

      btn.innerHTML = `
        <div class="w-card-top"><span>${day.dayLabel} · ${day.date.slice(5)}</span><span>${Math.round(day.totalSeconds / 60)}m${day.isCustomized ? " · Edited" : ""}</span></div>
        <div class="w-card-name">${day.workout.name}</div>
        <div class="mini-bar" aria-hidden="true">${barsHtml}</div>
        <ul class="w-card-steps">${linesHtml}</ul>
        <p class="w-card-desc">${day.workout.description || ""}</p>
      `;

      btn.addEventListener("click", () => {
        state.selectedDayDate = day.date;
        state.watchStepIdx = 0;
        renderStudio();
      });
      cards.appendChild(btn);
    });

    renderCustomizer(selectedDay, zones, cachedHrZones);
    renderWatch(selectedDay, zones);

    // Output Studio Tabs
    document.querySelectorAll("[data-out-tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.outTab === state.outputTab)));
    const code = el("output-code");
    const foot = el("output-foot-txt");
    const dlBtn = el("download-btn");

    if (state.outputTab === "prompt") {
      code.textContent = buildMcpPrompt({
        philosophyId: state.philosophyId,
        distanceKey: state.distanceKey,
        zones,
        hrZones: cachedHrZones,
        weeks,
        availability: state.availability,
        blackoutDates: blackouts,
        profile: state.profile,
        unit: state.unit,
      });
      foot.textContent = "Paste into Antigravity or Claude connected to open-garmin-coach.";
      dlBtn.style.display = "none";
    } else if (state.outputTab === "json-single" && selectedDay) {
      code.textContent = JSON.stringify(selectedDay.mcpWorkout, null, 2);
      foot.textContent = `Single upload_workout payload for ${selectedDay.date}.`;
      dlBtn.style.display = "inline-flex";
      dlBtn.textContent = "Download workout.json";
    } else if (state.outputTab === "json-week") {
      code.textContent = JSON.stringify(buildBulkPayloadFromWeeks([activeWeek]), null, 2);
      foot.textContent = `Week ${activeWeek.weekNumber} bulk_upload_and_schedule_workouts payload (${activeWeek.activeDays} sessions).`;
      dlBtn.style.display = "inline-flex";
      dlBtn.textContent = `Download week-${activeWeek.weekNumber}.json`;
    } else {
      const fullBulk = buildBulkPayloadFromWeeks(weeks);
      code.textContent = JSON.stringify(fullBulk, null, 2);
      foot.textContent = `Complete ${weeks.length}-week block (${fullBulk.items.length} workouts) validated for bulk_upload_and_schedule_workouts.`;
      dlBtn.style.display = "inline-flex";
      dlBtn.textContent = `Download ${weeks.length}wk-block.json`;
    }
  }

  function renderPhilosophies() {
    const nav = el("phil-nav");
    nav.innerHTML = "";
    Object.values(PHILOSOPHIES).forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "phil-btn";
      btn.setAttribute("aria-selected", String(p.id === state.philosophyId));
      btn.innerHTML = `<strong>${p.shortName}</strong><span>${p.code}</span>`;
      btn.addEventListener("click", () => {
        state.philosophyId = p.id;
        state.customWorkouts = {};
        state.watchStepIdx = 0;
        renderPhilosophies();
        renderStudio();
      });
      nav.appendChild(btn);
    });

    const p = PHILOSOPHIES[state.philosophyId];
    el("phil-name").textContent = p.name;
    el("phil-summary").textContent = p.summary;
    el("phil-principles").innerHTML = p.principles.map((t) => `<li>${t}</li>`).join("");
    el("p-seg-easy").style.width = `${p.intensity.easy}%`;
    el("p-seg-mod").style.width = `${p.intensity.moderate}%`;
    el("p-seg-hard").style.width = `${p.intensity.hard}%`;
    el("p-leg").textContent = `Easy ${p.intensity.easy}% · Tempo/M ${p.intensity.moderate}% · Hard/VO2 ${p.intensity.hard}%`;
    el("phil-chips").innerHTML = p.signatures.map((s) => `<span class="chip">${s}</span>`).join("");
  }

  function renderRoadmap() {
    document.querySelectorAll("[data-rm-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.rmFilter === state.roadmapFilter)));
    const items = state.roadmapFilter === "all" ? ROADMAP_ITEMS : ROADMAP_ITEMS.filter((i) => i.status === state.roadmapFilter);
    const labels = { shipped: "Shipped", planned: "Planned", idea: "Idea" };
    el("roadmap-rows").innerHTML = items
      .map(
        (i) => `
      <div class="rm-row">
        <span class="rm-badge ${i.status}">${labels[i.status]}</span>
        <strong>${i.title}</strong>
        <span style="color:var(--ink-2);font-size:0.86rem;">${i.description}</span>
      </div>`
      )
      .join("");
  }

  function bindEvents() {
    el("theme-toggle").addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));
    el("nav-profile-chip").addEventListener("click", () => el("profile").scrollIntoView({ behavior: "smooth" }));

    // Watch simulator controls
    const stepWatch = (delta) => {
      state.watchStepIdx += delta;
      const wk = cachedWeeks[state.selectedWeekIdx];
      const day = wk?.days.find((d) => d.date === state.selectedDayDate);
      if (day && cachedZones) renderWatch(day, cachedZones);
    };

    el("w-prev").addEventListener("click", () => stepWatch(-1));
    el("w-next-btn").addEventListener("click", () => stepWatch(1));
    el("w-play").addEventListener("click", () => {
      state.watchPlaying = !state.watchPlaying;
      el("w-play").textContent = state.watchPlaying ? "❚❚ Pause" : "▶ Play";
      if (watchTimer) clearInterval(watchTimer);
      if (state.watchPlaying) {
        watchTimer = setInterval(() => stepWatch(1), 2200);
      }
    });

    // Profile JSON file upload & drag-drop
    const handleProfileText = (text) => {
      try {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== "object") throw new Error("Invalid JSON");
        const normalized = parsed.athlete
          ? parsed
          : {
              schema_version: 1,
              athlete: {
                full_name: parsed.full_name || parsed.display_name || "Athlete",
                vo2max_running: parsed.vo2max_running || parsed.vo2max || null,
                resting_hr: parsed.resting_hr || null,
                max_hr: parsed.max_hr || null,
              },
              history: parsed.history || {},
            };
        applyImportedProfile(normalized, true);
      } catch (_) {
        alert("Could not parse Garmin profile JSON. Run: open-garmin-coach profile --out my-profile.json");
      }
    };

    el("profile-file-input").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => handleProfileText(String(reader.result || ""));
      reader.readAsText(file);
    });

    const dz = el("profile-dropzone");
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("dragover");
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => handleProfileText(String(reader.result || ""));
      reader.readAsText(file);
    });

    el("load-demo-profile").addEventListener("click", () => applyImportedProfile(JSON.parse(JSON.stringify(SAMPLE_ATHLETE_PROFILE)), true));
    el("clear-profile").addEventListener("click", () => {
      state.profile = null;
      saveProfileLocal(null);
      ["prof-name", "prof-vo2max", "prof-max-hr", "prof-rest-hr", "prof-weekly-km", "prof-longest-km"].forEach((id) => {
        el(id).value = "";
      });
      state.maxHr = "";
      state.restingHr = "";
      state.inputMode = "goal";
      renderProfileSection();
      renderStudio();
    });

    el("save-manual-profile").addEventListener("click", () => {
      const existing = state.profile || { schema_version: 1, athlete: {}, history: {} };
      const manual = {
        ...existing,
        athlete: {
          ...(existing.athlete || {}),
          full_name: el("prof-name").value.trim() || "My Profile",
          vo2max_running: el("prof-vo2max").value ? Number(el("prof-vo2max").value) : null,
          max_hr: el("prof-max-hr").value ? Number(el("prof-max-hr").value) : null,
          resting_hr: el("prof-rest-hr").value ? Number(el("prof-rest-hr").value) : null,
        },
        history: {
          ...(existing.history || {}),
          avg_weekly_run_km: el("prof-weekly-km").value ? Number(el("prof-weekly-km").value) : null,
          longest_run_km: el("prof-longest-km").value ? Number(el("prof-longest-km").value) : null,
        },
      };
      applyImportedProfile(manual, Boolean(manual.athlete.vo2max_running));
    });

    // Builder philosophy select
    const sel = el("builder-philosophy");
    Object.values(PHILOSOPHIES).forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      sel.appendChild(opt);
    });
    sel.addEventListener("change", (e) => {
      state.philosophyId = e.target.value;
      state.customWorkouts = {};
      state.watchStepIdx = 0;
      renderPhilosophies();
      renderStudio();
    });

    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = SCHEDULE_PRESETS[btn.dataset.preset];
        if (!preset) return;
        state.availability = JSON.parse(JSON.stringify(preset.days));
        state.customWorkouts = {};
        renderStudio();
      });
    });

    document.querySelectorAll("[data-distance]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.distanceKey = btn.dataset.distance;
        state.goalTime = DISTANCES[state.distanceKey].defaultTime;
        renderStudio();
      });
    });

    document.querySelectorAll("[data-unit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.unit = btn.dataset.unit;
        renderStudio();
      });
    });

    document.querySelectorAll("[data-input-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.inputMode = btn.dataset.inputMode;
        renderStudio();
      });
    });

    el("builder-cal-input").addEventListener("input", (e) => {
      if (state.inputMode === "vo2max") state.vo2maxInput = e.target.value;
      else if (state.inputMode === "easy") state.easyPace = e.target.value;
      else state.goalTime = e.target.value;
      renderStudio();
    });

    el("builder-weeks").addEventListener("input", (e) => {
      state.weeksCount = Number(e.target.value);
      renderStudio();
    });

    el("builder-start-date").addEventListener("change", (e) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
        state.startDate = e.target.value;
        state.customWorkouts = {};
        renderStudio();
      }
    });

    el("builder-deload").addEventListener("change", (e) => {
      state.deloadEvery = Number(e.target.value);
      renderStudio();
    });

    el("builder-blackouts").addEventListener("input", (e) => {
      state.blackoutInput = e.target.value;
      renderStudio();
    });

    document.querySelectorAll("[data-out-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.outputTab = btn.dataset.outTab;
        renderStudio();
      });
    });

    el("copy-btn").addEventListener("click", async () => {
      const txt = el("output-code").textContent;
      const btn = el("copy-btn");
      try {
        await navigator.clipboard.writeText(txt);
      } catch (_) {
        const ta = document.createElement("textarea");
        ta.value = txt;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      btn.textContent = "Copied!";
      setTimeout(() => { btn.textContent = "Copy"; }, 1600);
    });

    el("download-btn").addEventListener("click", () => {
      const txt = el("output-code").textContent;
      const name =
        state.outputTab === "json-single"
          ? "open-garmin-coach-workout.json"
          : state.outputTab === "json-week"
          ? `open-garmin-coach-week-${state.selectedWeekIdx + 1}.json`
          : `open-garmin-coach-${state.weeksCount}wk-block.json`;
      const blob = new Blob([txt + "\n"], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });

    document.querySelectorAll("[data-rm-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.roadmapFilter = btn.dataset.rmFilter;
        renderRoadmap();
      });
    });

    el("use-phil-btn").addEventListener("click", () => el("studio").scrollIntoView({ behavior: "smooth" }));
  }

  document.addEventListener("DOMContentLoaded", () => {
    let savedTheme = null;
    try { savedTheme = localStorage.getItem(STORAGE_THEME_KEY); } catch (_) { savedTheme = null; }
    applyTheme(savedTheme === "light" ? "light" : "dark");

    const savedProfile = loadProfileLocal();
    if (savedProfile) {
      state.profile = savedProfile;
      if (savedProfile.athlete?.vo2max_running) state.vo2maxInput = String(savedProfile.athlete.vo2max_running);
      if (savedProfile.athlete?.max_hr) state.maxHr = String(savedProfile.athlete.max_hr);
      if (savedProfile.athlete?.resting_hr) state.restingHr = String(savedProfile.athlete.resting_hr);
    }

    init3DWatchTilt();
    bindEvents();
    renderProfileSection();
    renderPhilosophies();
    renderStudio();
    renderRoadmap();
  });

  root.OPEN_GARMIN_COACH = { REPO_URL };
})(typeof window !== "undefined" ? window : globalThis);
