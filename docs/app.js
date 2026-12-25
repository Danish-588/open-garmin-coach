/* ==========================================================================
   open-garmin-coach — Interactive Watch Simulator, VDOT Engine & MCP Builder
   Zero-build Vanilla JS · Mirrors garmin_workouts_mcp/zones.py & make_payload
   ========================================================================== */

(function (root) {
  "use strict";

  const REPO_URL = "https://github.com/Danish-588/open-garmin-coach";
  const KM_PER_MILE = 1.609344;

  const DISTANCES = {
    "5k": { label: "5K", km: 5.0, defaultTime: "22:00", longFactor: 0.65 },
    "10k": { label: "10K", km: 10.0, defaultTime: "45:00", longFactor: 0.78 },
    half: { label: "Half", km: 21.0975, defaultTime: "1:40:00", longFactor: 0.9 },
    marathon: { label: "Marathon", km: 42.195, defaultTime: "3:30:00", longFactor: 1.05 },
    ultra50k: { label: "50K Ultra", km: 50.0, defaultTime: "5:05:00", longFactor: 1.2 },
  };

  // Same Daniels-Gilbert VDOT intensity fractions as garmin_workouts_mcp/zones.py
  const VDOT_BANDS = {
    easy: [0.65, 0.74],
    marathon: [0.79, 0.84],
    threshold: [0.86, 0.89],
    interval: [0.95, 1.0],
    repetition: [1.05, 1.1],
  };

  const ZONE_COLORS = {
    warmup: "#eab308",
    easy: "#18b8a6",
    marathon: "#38bdf8",
    threshold: "#f59e0b",
    interval: "#ef4444",
    repetition: "#fb7185",
    recovery: "#64748b",
    rest: "#64748b",
    cooldown: "#60a5fa",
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
        "Every session targets a distinct physiological system: Easy (aerobic base), Marathon (steady stamina), Threshold (lactate clearance), Interval (VO2max), or Repetition (economy).",
        "Cruise intervals break threshold work into repeatable 5–8 min segments with 60s jogs, accumulating threshold volume without excess fatigue.",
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
        "Protects dedicated rest and cross-training days so newer or busy runners arrive healthy at the start line.",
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
        "Holding back on easy days unlocks higher sustainable volume and sharper quality days.",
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
        "Distributes mileage evenly across 5–6 days so cumulative fatigue trains late-race resilience without marathon-length training runs.",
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

  const ROADMAP_ITEMS = [
    {
      status: "shipped",
      title: "v0.8.0 · VDOT & HR zones tool + CLI",
      description:
        "Deterministic Daniels-Gilbert VDOT pace zones, equivalent race predictions, and Karvonen/%MaxHR zones exposed as calculate_training_zones MCP tool and open-garmin-coach zones CLI.",
    },
    {
      status: "shipped",
      title: "v0.8.0 · Update & unschedule workout tools",
      description:
        "Added update_workout (in-place PUT edits) and unschedule_workout (remove from calendar without deleting templates), plus offline open-garmin-coach validate CLI.",
    },
    {
      status: "shipped",
      title: "v0.7.0 · Bulk scheduling, descriptions & GARTH_TOKEN",
      description:
        "FastMCP 4.x test suite, garth==0.6.3 pin, workout-level descriptions, interactive MFA login CLI, GARTH_TOKEN cloud auth, and rate-limited bulk_upload_and_schedule_workouts.",
    },
    {
      status: "planned",
      title: "Long-term garth auth replacement",
      description:
        "Replace deprecated garth auth layer with a maintained Garmin Connect OAuth/SSO client before publishing to PyPI.",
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
      title: "Trail, hiking, Hyrox & strength libraries",
      description:
        "Expand verified Garmin sportType mappings and structured strength exercise step templates beyond running, cycling, and swimming.",
    },
    {
      status: "idea",
      title: "Adaptive calendar & recovery feedback",
      description:
        "Pair get_calendar and recent activity telemetry so AI coaches can automatically adjust upcoming workouts after high fatigue or travel.",
    },
  ];

  // =========================================================================
  // Daniels & Gilbert (1979) VDOT & Karvonen HR Math (mirrors zones.py)
  // =========================================================================

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function vo2Cost(velMPerMin) {
    return -4.6 + 0.182258 * velMPerMin + 0.000104 * velMPerMin * velMPerMin;
  }

  function percentVo2Max(durationMin) {
    return (
      0.8 +
      0.1894393 * Math.exp(-0.012778 * durationMin) +
      0.2989558 * Math.exp(-0.1932605 * durationMin)
    );
  }

  function velocityForVo2(targetVo2) {
    const a = 0.000104;
    const b = 0.182258;
    const c = -(4.6 + targetVo2);
    return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  }

  function predictRaceSeconds(vdot, distanceKm) {
    let lo = (distanceKm / 0.45) * 60;
    let hi = (distanceKm / 0.06) * 60;
    for (let i = 0; i < 50; i += 1) {
      const mid = (lo + hi) / 2;
      const durMin = mid / 60;
      const vel = (distanceKm * 1000) / durMin;
      if (vo2Cost(vel) / percentVo2Max(durMin) > vdot) {
        lo = mid;
      } else {
        hi = mid;
      }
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
      const [m, s] = nums;
      if (s >= 60) return null;
      return m * 60 + s;
    }
    const [h, m, s] = nums;
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }

  function formatDurationClock(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function formatPace(minPerKm, unit) {
    const val = unit === "mi" ? minPerKm * KM_PER_MILE : minPerKm;
    const totalSec = Math.round(val * 60);
    return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`;
  }

  function formatPaceRange(rangeMinPerKm, unit) {
    const fast = Math.min(rangeMinPerKm[0], rangeMinPerKm[1]);
    const slow = Math.max(rangeMinPerKm[0], rangeMinPerKm[1]);
    return `${formatPace(fast, unit)}–${formatPace(slow, unit)} ${unit === "mi" ? "/mi" : "/km"}`;
  }

  function formatDurationMinutes(seconds) {
    const mins = Math.round(seconds / 60);
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }

  function calculateZones({ distanceKey, inputMode, inputValue, unit }) {
    const dist = DISTANCES[distanceKey] || DISTANCES.marathon;
    let vdot;

    if (inputMode === "easy") {
      const sec = parseTimeToSeconds(inputValue);
      if (!sec || sec < 180 || sec > 900) return null;
      const easyMidMinPerKm = unit === "mi" ? sec / 60 / KM_PER_MILE : sec / 60;
      const easyVel = 1000 / easyMidMinPerKm;
      vdot = vo2Cost(easyVel) / 0.695; // midpoint of Easy 0.65–0.74 VDOT band
    } else {
      const totalSec = parseTimeToSeconds(inputValue);
      if (!totalSec || totalSec < 600 || totalSec > 43200) return null;
      const durMin = totalSec / 60;
      const vel = (dist.km * 1000) / durMin;
      vdot = vo2Cost(vel) / percentVo2Max(durMin);
    }

    if (!Number.isFinite(vdot) || vdot < 20 || vdot > 90) return null;
    const roundedVdot = Math.round(vdot * 10) / 10;

    const zones = { vdot: roundedVdot };
    for (const [name, [lowFrac, highFrac]] of Object.entries(VDOT_BANDS)) {
      const fast = round2(1000 / velocityForVo2(roundedVdot * highFrac));
      const slow = round2(1000 / velocityForVo2(roundedVdot * lowFrac));
      zones[name] = [fast, slow];
    }

    zones.equivalentRaces = {
      "5k": formatDurationClock(predictRaceSeconds(roundedVdot, 5.0)),
      "10k": formatDurationClock(predictRaceSeconds(roundedVdot, 10.0)),
      half: formatDurationClock(predictRaceSeconds(roundedVdot, 21.0975)),
      marathon: formatDurationClock(predictRaceSeconds(roundedVdot, 42.195)),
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
  // Workout Step Builders (make_payload compatible)
  // =========================================================================

  function paceTarget(range) {
    return { type: "pace", value: [round2(range[0]), round2(range[1])], unit: "min_per_km" };
  }

  function hrTarget(low, high) {
    return { type: "heart rate", value: [low, high], unit: "bpm" };
  }

  function noTarget() {
    return { type: "no target", value: null, unit: null };
  }

  function timeStep(stepName, stepType, seconds, target, stepDescription, zoneClass) {
    return {
      stepName,
      stepDescription: stepDescription || stepName,
      stepType,
      endConditionType: "time",
      stepDuration: seconds,
      target,
      _zone: zoneClass || stepType,
    };
  }

  function distStep(stepName, stepType, distance, distanceUnit, target, stepDescription, zoneClass) {
    return {
      stepName,
      stepDescription: stepDescription || stepName,
      stepType,
      endConditionType: "distance",
      stepDistance: distance,
      distanceUnit,
      target,
      _zone: zoneClass || stepType,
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
    function cleanStep(step) {
      if (step.stepType === "repeat") {
        return {
          stepName: step.stepName,
          stepType: "repeat",
          numberOfIterations: step.numberOfIterations,
          steps: step.steps.map(cleanStep),
        };
      }
      const out = {
        stepName: step.stepName,
        stepDescription: step.stepDescription,
        endConditionType: step.endConditionType,
        stepType: step.stepType,
        target: step.target,
      };
      if (step.endConditionType === "distance") {
        out.stepDistance = step.stepDistance;
        out.distanceUnit = step.distanceUnit;
      } else {
        out.stepDuration = step.stepDuration;
      }
      return out;
    }

    return {
      name: workout.name,
      description: workout.description,
      type: "running",
      steps: workout.steps.map(cleanStep),
    };
  }

  function estimateStepSeconds(step, zones) {
    if (step.stepType === "repeat") {
      return step.numberOfIterations * step.steps.reduce((acc, s) => acc + estimateStepSeconds(s, zones), 0);
    }
    if (step.endConditionType === "time") return step.stepDuration;
    const factor = step.distanceUnit === "km" ? 1000 : step.distanceUnit === "mile" ? 1609.344 : 1;
    const meters = step.stepDistance * factor;
    let minPerKm = (zones.easy[0] + zones.easy[1]) / 2;
    if (step.target && step.target.type === "pace" && Array.isArray(step.target.value)) {
      minPerKm = (step.target.value[0] + step.target.value[1]) / 2;
    }
    return Math.round((meters / 1000) * minPerKm * 60);
  }

  /**
   * Unroll nested repeat groups into a linear array of watch-screen steps so users can
   * step through every interval on the simulated watch face.
   */
  function flattenWatchSteps(steps, zones, unit) {
    const out = [];
    function formatTargetText(target) {
      if (!target || target.type === "no target") return "No Target · Easy";
      if (target.type === "pace") return formatPaceRange(target.value, unit);
      if (target.type === "heart rate") return `${target.value[0]}–${target.value[1]} bpm`;
      return target.type;
    }
    function formatPrimaryMeasure(s) {
      if (s.endConditionType === "distance") return `${s.stepDistance} ${s.distanceUnit}`;
      return formatDurationClock(s.stepDuration);
    }

    for (const step of steps) {
      if (step.stepType === "repeat") {
        for (let rep = 1; rep <= step.numberOfIterations; rep += 1) {
          for (const child of step.steps) {
            out.push({
              title: child.stepName,
              badge: `Rep ${rep}/${step.numberOfIterations} · ${child.stepType}`,
              measure: formatPrimaryMeasure(child),
              targetText: formatTargetText(child.target),
              zone: child._zone || child.stepType,
              seconds: estimateStepSeconds(child, zones),
            });
          }
        }
      } else {
        out.push({
          title: step.stepName,
          badge: step.stepType,
          measure: formatPrimaryMeasure(step),
          targetText: formatTargetText(step.target),
          zone: step._zone || step.stepType,
          seconds: estimateStepSeconds(step, zones),
        });
      }
    }
    return out;
  }

  function summarizeStepLines(steps, unit) {
    const fmtStep = (s) => {
      const dur =
        s.endConditionType === "distance"
          ? `${s.stepDistance} ${s.distanceUnit}`
          : s.stepDuration % 60 === 0 && s.stepDuration >= 60
          ? `${s.stepDuration / 60} min`
          : `${s.stepDuration}s`;
      let tgt = "Easy";
      if (s.target && s.target.type === "pace") tgt = formatPaceRange(s.target.value, unit);
      else if (s.target && s.target.type === "heart rate") tgt = `${s.target.value[0]}–${s.target.value[1]} bpm`;
      return { label: `${s.stepName} · ${dur}`, target: tgt };
    };

    const lines = [];
    for (const s of steps) {
      if (s.stepType === "repeat") {
        const main = fmtStep(s.steps[0]);
        const rec = s.steps[1];
        const recTxt = rec
          ? rec.endConditionType === "distance"
            ? `${rec.stepDistance}${rec.distanceUnit}`
            : `${rec.stepDuration}s`
          : "";
        lines.push({
          label: `${s.numberOfIterations}× ${main.label}${recTxt ? ` / ${recTxt}` : ""}`,
          target: main.target,
        });
      } else {
        lines.push(fmtStep(s));
      }
    }
    return lines;
  }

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

  function generateSampleWeek({ philosophyId, distanceKey, zones, daysPerWeek, hrZones }) {
    const dist = DISTANCES[distanceKey] || DISTANCES.marathon;
    const lf = dist.longFactor;
    const longMin = Math.round(90 * lf);
    const medLongMin = Math.round(65 * lf);
    const easyMin = Math.round(40 * Math.min(1.1, lf + 0.15));

    const z2Hr = hrZones ? hrZones.zones[1].range : [128, 145];
    const z4Hr = hrZones ? hrZones.zones[3].range : [158, 172];
    const z1Hr = hrZones ? hrZones.zones[0].range : [120, 138];

    const easyStrides = {
      name: `${PHILOSOPHIES[philosophyId].shortName} — Easy + Strides`,
      description:
        "Relaxed aerobic base followed by 4 smooth 20s strides for cadence and neuromuscular pop.",
      steps: [
        timeStep("Easy Aerobic", "interval", easyMin * 60, paceTarget(zones.easy), "Conversational effort", "easy"),
        repeatStep(4, [
          timeStep("Stride", "interval", 20, paceTarget(zones.repetition || zones.interval), "Fast, smooth, relaxed form", "interval"),
          timeStep("Walk/Jog Recovery", "recovery", 40, noTarget(), "Full recovery before next stride", "recovery"),
        ]),
      ],
    };

    const recoveryRun = {
      name: "Recovery Shakeout",
      description: "Gentle shakeout strictly for blood flow and recovery. Keep effort completely conversational.",
      steps: [
        timeStep("Easy Recovery", "recovery", 30 * 60, paceTarget(zones.easy), "Strictly easy effort", "easy"),
      ],
    };

    const easyMidweek = {
      name: "Aerobic Base Run",
      description: "Steady aerobic mileage to reinforce endurance without accumulating heavy fatigue.",
      steps: [
        timeStep("Easy Run", "interval", (easyMin + 5) * 60, paceTarget(zones.easy), "Relaxed aerobic pace", "easy"),
      ],
    };

    let qualityA;
    let qualityB;
    let longRun;

    switch (philosophyId) {
      case "daniels":
        qualityA = {
          name: "Daniels — Threshold Cruise Intervals",
          description: "4×6 min at Threshold (T) pace with 60s jogs. Controlled 'comfortably hard' rhythm.",
          steps: [
            timeStep("Warm-up", "warmup", 12 * 60, paceTarget(zones.easy), "Easy jog + drills", "warmup"),
            repeatStep(4, [
              timeStep("Threshold Cruise", "interval", 6 * 60, paceTarget(zones.threshold), "Smooth T-pace rhythm", "threshold"),
              timeStep("Jog Recovery", "recovery", 60, noTarget(), "Easy 60s float", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Relaxed cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "Daniels — VO2max Intervals",
          description: "5×1000m at Interval (I) pace with 3-min jog recoveries to raise aerobic ceiling.",
          steps: [
            timeStep("Warm-up", "warmup", 12 * 60, paceTarget(zones.easy), "Easy jog + 2 strides", "warmup"),
            repeatStep(5, [
              distStep("VO2max 1000m", "interval", 1, "km", paceTarget(zones.interval), "Even I-pace splits", "interval"),
              timeStep("Jog Recovery", "recovery", 180, noTarget(), "Easy jog recovery", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Easy cooldown", "cooldown"),
          ],
        };
        longRun = {
          name: "Daniels — E/M Long Run",
          description: "Aerobic long run finishing at steady Marathon (M) pace. Practice race fueling every 35–40 min.",
          steps: [
            timeStep("Easy Aerobic", "interval", Math.round(longMin * 0.72) * 60, paceTarget(zones.easy), "Relaxed E pace", "easy"),
            timeStep("Marathon Finish", "interval", Math.round(longMin * 0.28) * 60, paceTarget(zones.marathon), "Steady M rhythm", "marathon"),
          ],
        };
        break;

      case "pfitzinger":
        qualityA = {
          name: "Pfitz — Lactate Threshold Tempo",
          description: "Continuous lactate threshold tempo between easy warmup and cooldown.",
          steps: [
            timeStep("Warm-up", "warmup", 15 * 60, paceTarget(zones.easy), "Gradual aerobic warmup", "warmup"),
            timeStep("LT Tempo", "interval", 24 * 60, paceTarget(zones.threshold), "Sustained threshold effort", "threshold"),
            timeStep("Cool-down", "cooldown", 12 * 60, paceTarget(zones.easy), "Easy cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "Pfitz — Midweek Medium-Long Run",
          description: "Signature midweek aerobic stamina builder. Start easy and settle into steady aerobic rhythm.",
          steps: [
            timeStep("Aerobic Warm-in", "warmup", 15 * 60, paceTarget(zones.easy), "Settle in comfortably", "warmup"),
            timeStep("Medium-Long Aerobic", "interval", Math.max(35, medLongMin - 15) * 60, paceTarget(zones.easy), "Steady aerobic endurance", "easy"),
          ],
        };
        longRun = {
          name: "Pfitz — Progressive Long Run",
          description: "Long endurance run progressing smoothly into marathon pace over the closing quarter.",
          steps: [
            timeStep("Endurance Base", "interval", Math.round(longMin * 0.75) * 60, paceTarget(zones.easy), "Relaxed aerobic base", "easy"),
            timeStep("Strong Finish", "interval", Math.round(longMin * 0.25) * 60, paceTarget(zones.marathon), "Controlled M finish", "marathon"),
          ],
        };
        break;

      case "higdon":
        qualityA = {
          name: "Higdon — Goal-Pace Run",
          description: "Accessible midweek pace session to rehearse rhythm and fueling without redlining.",
          steps: [
            timeStep("Warm-up", "warmup", 10 * 60, paceTarget(zones.easy), "Easy warmup", "warmup"),
            timeStep("Steady Goal Pace", "interval", 25 * 60, paceTarget(zones.marathon), "Relaxed race rhythm", "marathon"),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Easy jog home", "cooldown"),
          ],
        };
        qualityB = easyStrides;
        longRun = {
          name: "Higdon — Weekend Long Run",
          description: "Unrushed conversational long run. Focus on hydration, fueling, and finishing strong.",
          steps: [
            timeStep("Long Easy Run", "interval", longMin * 60, paceTarget(zones.easy), "Conversational throughout", "easy"),
          ],
        };
        break;

      case "polarized":
        qualityA = {
          name: "80/20 — High-Intensity Intervals",
          description: "Part of the 20% hard budget: 6×3 min crisp intervals with 2 min easy jog recoveries.",
          steps: [
            timeStep("Easy Warm-up", "warmup", 12 * 60, paceTarget(zones.easy), "Keep Zone 2 easy", "warmup"),
            repeatStep(6, [
              timeStep("Hard Interval", "interval", 3 * 60, paceTarget(zones.interval), "Strong VO2 effort", "interval"),
              timeStep("Easy Recovery", "recovery", 2 * 60, noTarget(), "Drop HR fully", "recovery"),
            ]),
            timeStep("Easy Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Relaxed cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "80/20 — Strict Low-Intensity Run",
          description: "Part of the 80% easy budget. Avoid drifting into moderate gray-zone pace.",
          steps: [
            timeStep("Low-Intensity Aerobic", "interval", (easyMin + 10) * 60, paceTarget(zones.easy), "Strict easy discipline", "easy"),
          ],
        };
        longRun = {
          name: "80/20 — Easy Endurance Long Run",
          description: "Pure low-intensity endurance volume to build aerobic efficiency while staying fresh.",
          steps: [
            timeStep("Easy Long Run", "interval", longMin * 60, paceTarget(zones.easy), "Strictly easy effort", "easy"),
          ],
        };
        break;

      case "hansons":
        qualityA = {
          name: "Hanson's — SOS Speed / Strength",
          description: "Midweek SOS #1: 6×800m repeats with 400m easy jog recovery for speed-endurance.",
          steps: [
            timeStep("Warm-up", "warmup", 12 * 60, paceTarget(zones.easy), "Easy warmup", "warmup"),
            repeatStep(6, [
              distStep("SOS 800m", "interval", 800, "m", paceTarget(zones.interval), "Even splits across reps", "interval"),
              distStep("400m Jog", "recovery", 400, "m", noTarget(), "Relaxed recovery jog", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Easy cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "Hanson's — SOS Goal-Pace Tempo",
          description: "Midweek SOS #2: Sustained goal-pace tempo to lock in race economy on tired legs.",
          steps: [
            timeStep("Warm-up", "warmup", 10 * 60, paceTarget(zones.easy), "Easy warmup", "warmup"),
            distStep("Goal-Pace Tempo", "interval", Math.max(5, Math.round(8 * lf)), "km", paceTarget(zones.marathon), "Steady goal race pace", "marathon"),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Easy cooldown", "cooldown"),
          ],
        };
        longRun = {
          name: "Hanson's — Cumulative-Fatigue Long Run",
          description: "Balanced long run on pre-fatigued legs. Stay steady and fuel every 35 min.",
          steps: [
            timeStep("Steady Long Run", "interval", Math.min(145, longMin) * 60, paceTarget(zones.easy), "Controlled aerobic effort", "easy"),
          ],
        };
        break;

      case "norwegian":
        qualityA = {
          name: "Norwegian — 5×6 min Sub-Threshold",
          description: "Controlled sub-threshold repeats with 60s easy rest. Finish feeling like you could do one more rep.",
          steps: [
            timeStep("Warm-up", "warmup", 12 * 60, paceTarget(zones.easy), "Relaxed warmup", "warmup"),
            repeatStep(5, [
              timeStep("Sub-Threshold 6m", "interval", 6 * 60, paceTarget(zones.threshold), "Controlled below LT2", "threshold"),
              timeStep("Easy Rest", "recovery", 60, noTarget(), "Relaxed 60s float", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Easy cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "Norwegian — 10×3 min Controlled T",
          description: "High-volume, low-strain threshold reps with crisp 45s recoveries. Prioritize smooth form.",
          steps: [
            timeStep("Warm-up", "warmup", 12 * 60, paceTarget(zones.easy), "Easy warmup", "warmup"),
            repeatStep(10, [
              timeStep("Controlled T 3m", "interval", 3 * 60, paceTarget(zones.threshold), "Stay strictly controlled", "threshold"),
              timeStep("Short Recovery", "recovery", 45, noTarget(), "45s easy float", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Relaxed cooldown", "cooldown"),
          ],
        };
        longRun = {
          name: "Norwegian — Relaxed Aerobic Long Run",
          description: "Steady aerobic endurance run keeping heart rate and perceived effort relaxed.",
          steps: [
            timeStep("Aerobic Long Run", "interval", longMin * 60, paceTarget(zones.easy), "Relaxed aerobic volume", "easy"),
          ],
        };
        break;

      case "trail":
      default:
        qualityA = {
          name: "Trail — HR-Guided Uphill Repeats",
          description: "6×3 min steady uphill climbs guided by heart rate rather than flat pace. Jog or hike easily back down.",
          steps: [
            timeStep("Trail Warm-up", "warmup", 12 * 60, hrTarget(z2Hr[0], z2Hr[1]), "Relaxed Zone 2 warmup", "warmup"),
            repeatStep(6, [
              timeStep("Uphill Climb", "interval", 3 * 60, hrTarget(z4Hr[0], z4Hr[1]), "Strong uphill climbing effort", "threshold"),
              timeStep("Downhill Recovery", "recovery", 2 * 60, hrTarget(z1Hr[0], z1Hr[1]), "Controlled downhill recovery", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, hrTarget(z1Hr[0], z1Hr[1]), "Easy trail cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "Trail — Rolling Time-on-Feet",
          description: "Steady Zone 2 trail effort. Power-hike steep grades to keep heart rate even.",
          steps: [
            timeStep("Zone 2 Trail Run", "interval", (easyMin + 15) * 60, hrTarget(z2Hr[0], z2Hr[1]), "Effort-based trail pacing", "easy"),
          ],
        };
        longRun = {
          name: "Trail — Long Endurance + Fueling",
          description: "Extended time-on-feet session. Practice 60g carbs/hr, electrolytes, and steady Zone 2 climbing.",
          steps: [
            timeStep("Endurance Time-on-Feet", "interval", Math.round(longMin * 1.15) * 60, hrTarget(z2Hr[0], z2Hr[1]), "Even effort across terrain", "easy"),
          ],
        };
        break;
    }

    const templates = {
      3: { 1: qualityA, 3: easyStrides, 6: longRun },
      4: { 1: qualityA, 3: easyStrides, 4: qualityB, 6: longRun },
      5: { 1: qualityA, 2: recoveryRun, 3: qualityB, 5: easyStrides, 6: longRun },
      6: { 0: easyMidweek, 1: qualityA, 2: recoveryRun, 3: qualityB, 5: easyStrides, 6: longRun },
      7: { 0: easyMidweek, 1: qualityA, 2: recoveryRun, 3: qualityB, 4: recoveryRun, 5: easyStrides, 6: longRun },
    };

    const chosen = templates[daysPerWeek] || templates[5];
    const startMonday = nextMondayISO();
    const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

    return dayNames.map((dayName, idx) => {
      const date = addDaysISO(startMonday, idx);
      const raw = chosen[idx] || null;
      if (!raw) return { dayName, date, isRest: true, workout: null, mcpWorkout: null };
      const totalSeconds = raw.steps.reduce((acc, s) => acc + estimateStepSeconds(s, zones), 0);
      return {
        dayName,
        date,
        isRest: false,
        workout: raw,
        mcpWorkout: sanitizeWorkoutForMCP(raw),
        totalSeconds,
      };
    });
  }

  function buildMcpPrompt({ philosophyId, distanceKey, zones, daysPerWeek, unit, week, hrZones }) {
    const phil = PHILOSOPHIES[philosophyId];
    const dist = DISTANCES[distanceKey];
    const activeNames = week
      .filter((d) => !d.isRest)
      .map((d) => `  - ${d.dayName} (${d.date}): ${d.workout.name}`)
      .join("\n");

    const lines = [
      `You are my running coach connected to the open-garmin-coach MCP server.`,
      `Design, upload, and schedule a structured training week following ${phil.name} for a ${dist.label} (${daysPerWeek} run days/week), starting Monday ${week[0].date}.`,
      ``,
      `Calculated Fitness & Pace Zones (VDOT ${zones.vdot}):`,
      `- Easy (E): ${formatPaceRange(zones.easy, unit)} (json: [${zones.easy[0]}, ${zones.easy[1]}] min_per_km)`,
      `- Marathon (M): ${formatPaceRange(zones.marathon, unit)} (json: [${zones.marathon[0]}, ${zones.marathon[1]}] min_per_km)`,
      `- Threshold (T): ${formatPaceRange(zones.threshold, unit)} (json: [${zones.threshold[0]}, ${zones.threshold[1]}] min_per_km)`,
      `- Interval (I): ${formatPaceRange(zones.interval, unit)} (json: [${zones.interval[0]}, ${zones.interval[1]}] min_per_km)`,
      `- Repetition (R): ${formatPaceRange(zones.repetition, unit)} (json: [${zones.repetition[0]}, ${zones.repetition[1]}] min_per_km)`,
    ];

    if (hrZones) {
      lines.push(
        `- Heart Rate (${hrZones.method}): ` +
          hrZones.zones.map((z) => `${z.id} ${z.range[0]}–${z.range[1]}`).join(" · ") +
          ` bpm`
      );
    }

    lines.push(
      ``,
      `Planned Week:`,
      activeNames,
      ``,
      `Execution Rules:`,
      `1. Optionally verify or refine zones via \`calculate_training_zones\`.`,
      `2. Include a workout-level "description" on every session (fueling cues, effort notes, logistics).`,
      `3. Use "type": "running" and decimal min_per_km values for pace targets (or "heart rate" in bpm for trail climbs).`,
      `4. Upload and schedule the full week in one call using \`bulk_upload_and_schedule_workouts\` with \`delay_seconds=1.0\`.`,
      `5. Return every \`workoutId\`, \`workoutScheduleId\`, and any partial failure so I can inspect or reschedule.`
    );
    return lines.join("\n");
  }

  function buildBulkPayload(week) {
    return {
      items: week
        .filter((d) => !d.isRest)
        .map((d) => ({ workout: d.mcpWorkout, date: d.date })),
      delay_seconds: 1.0,
    };
  }

  // Export for Node.js + Python CI cross-validation
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      DISTANCES,
      PHILOSOPHIES,
      ROADMAP_ITEMS,
      calculateZones,
      calculateHrZones,
      generateSampleWeek,
      buildMcpPrompt,
      buildBulkPayload,
      flattenWatchSteps,
      sanitizeWorkoutForMCP,
      parseTimeToSeconds,
    };
    return;
  }

  // =========================================================================
  // Browser State & Rendering
  // =========================================================================

  const state = {
    theme: "light",
    philosophyId: "daniels",
    distanceKey: "marathon",
    inputMode: "goal",
    unit: "km",
    goalTime: DISTANCES.marathon.defaultTime,
    easyPace: "5:45",
    maxHr: "",
    restingHr: "",
    daysPerWeek: 5,
    selectedDayIndex: null,
    watchStepIndex: 0,
    outputTab: "prompt",
    roadmapFilter: "all",
  };

  function el(id) {
    return document.getElementById(id);
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("ogc-theme-v2", theme);
    } catch (_) {
      // ignore storage errors
    }
    el("theme-toggle-label").textContent = theme === "light" ? "Night Run" : "Daylight";
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem("ogc-theme-v2");
    } catch (_) {
      saved = null;
    }
    if (saved === "light" || saved === "dark") {
      applyTheme(saved);
    } else {
      applyTheme("light");
    }
  }

  function renderWatchSimulator(day, zones) {
    if (!day || day.isRest) return;
    const steps = flattenWatchSteps(day.workout.steps, zones, state.unit);
    if (state.watchStepIndex >= steps.length) state.watchStepIndex = 0;
    if (state.watchStepIndex < 0) state.watchStepIndex = steps.length - 1;

    const current = steps[state.watchStepIndex];
    const next = steps[state.watchStepIndex + 1];

    el("watch-step-meta").textContent = `${state.watchStepIndex + 1}/${steps.length} · ${current.badge.toUpperCase()}`;
    el("watch-step-name").textContent = current.title;
    el("watch-duration").textContent = current.measure;
    el("watch-target-pill").textContent = current.targetText;
    el("watch-next").textContent = next ? `NEXT: ${next.measure} ${next.title}` : "FINAL STEP · FINISH";
    el("watch-workout-caption").textContent = `${day.dayName} · ${day.workout.name}`;

    const ring = el("watch-ring-progress");
    const circumference = 2 * Math.PI * 118;
    const progress = (state.watchStepIndex + 1) / steps.length;
    ring.style.strokeDasharray = `${circumference}`;
    ring.style.strokeDashoffset = `${circumference * (1 - progress)}`;
    ring.style.stroke = ZONE_COLORS[current.zone] || "#f59e0b";
  }

  function renderPhilosophyDossier() {
    const index = el("dossier-index");
    index.innerHTML = "";
    Object.values(PHILOSOPHIES).forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dossier-item";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(p.id === state.philosophyId));
      btn.innerHTML = `
        <span class="dossier-item-title">${p.shortName}</span>
        <span class="dossier-item-meta">${p.code}</span>
      `;
      btn.addEventListener("click", () => {
        state.philosophyId = p.id;
        state.watchStepIndex = 0;
        renderPhilosophyDossier();
        renderStudio();
      });
      index.appendChild(btn);
    });

    const p = PHILOSOPHIES[state.philosophyId];
    el("phil-title").textContent = p.name;
    el("phil-summary").textContent = p.summary;
    el("phil-principles").innerHTML = p.principles.map((txt) => `<li>${txt}</li>`).join("");
    el("seg-easy").style.width = `${p.intensity.easy}%`;
    el("seg-moderate").style.width = `${p.intensity.moderate}%`;
    el("seg-hard").style.width = `${p.intensity.hard}%`;
    el("leg-easy").textContent = `Easy ${p.intensity.easy}%`;
    el("leg-moderate").textContent = `Tempo / M ${p.intensity.moderate}%`;
    el("leg-hard").textContent = `Hard / VO2 ${p.intensity.hard}%`;
    el("phil-signatures").innerHTML = p.signatures.map((s) => `<span class="chip">${s}</span>`).join("");
  }

  function syncControls() {
    el("builder-philosophy").value = state.philosophyId;
    document.querySelectorAll("[data-distance]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.distance === state.distanceKey));
    });
    document.querySelectorAll("[data-input-mode]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.inputMode === state.inputMode));
    });
    document.querySelectorAll("[data-unit]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.unit === state.unit));
    });

    const inp = el("builder-pace-input");
    const lbl = el("builder-pace-label");
    if (state.inputMode === "easy") {
      lbl.textContent = `Easy Pace (${state.unit === "mi" ? "MM:SS /mi" : "MM:SS /km"})`;
      inp.placeholder = state.unit === "mi" ? "9:15" : "5:45";
      if (inp.value !== state.easyPace) inp.value = state.easyPace;
    } else {
      lbl.textContent = `Goal ${DISTANCES[state.distanceKey].label} Time`;
      inp.placeholder = DISTANCES[state.distanceKey].defaultTime;
      if (inp.value !== state.goalTime) inp.value = state.goalTime;
    }

    el("builder-days").value = String(state.daysPerWeek);
    el("builder-days-value").textContent = `${state.daysPerWeek} days`;
  }

  let latestWeek = [];
  let latestZones = null;

  function renderStudio() {
    syncControls();
    const inputVal = state.inputMode === "easy" ? state.easyPace : state.goalTime;
    const zones = calculateZones({
      distanceKey: state.distanceKey,
      inputMode: state.inputMode,
      inputValue: inputVal,
      unit: state.unit,
    });

    const errEl = el("builder-input-error");
    if (!zones) {
      errEl.textContent =
        state.inputMode === "easy"
          ? "Enter a valid pace like 5:45 (/km) or 9:15 (/mi)."
          : "Enter a realistic finish time like 22:00 or 3:30:00.";
      return;
    }
    errEl.textContent = "";
    latestZones = zones;

    const hrZones = calculateHrZones(state.maxHr, state.restingHr);

    // VDOT & Equivalent Races strip
    el("vdot-number").textContent = zones.vdot.toFixed(1);
    el("equiv-5k").textContent = zones.equivalentRaces["5k"];
    el("equiv-10k").textContent = zones.equivalentRaces["10k"];
    el("equiv-half").textContent = zones.equivalentRaces.half;
    el("equiv-marathon").textContent = zones.equivalentRaces.marathon;

    // 5 Pace zones
    el("zone-easy-val").textContent = formatPaceRange(zones.easy, state.unit);
    el("zone-marathon-val").textContent = formatPaceRange(zones.marathon, state.unit);
    el("zone-threshold-val").textContent = formatPaceRange(zones.threshold, state.unit);
    el("zone-interval-val").textContent = formatPaceRange(zones.interval, state.unit);
    el("zone-repetition-val").textContent = formatPaceRange(zones.repetition, state.unit);

    // Optional HR zones strip
    const hrStrip = el("hr-strip");
    if (hrZones) {
      hrStrip.classList.add("visible");
      hrStrip.innerHTML =
        `<strong>HR Zones (${hrZones.method}):</strong>` +
        hrZones.zones
          .map((z) => `<span class="hr-pill">${z.id} ${z.name} ${z.range[0]}–${z.range[1]} bpm</span>`)
          .join("");
    } else {
      hrStrip.classList.remove("visible");
      hrStrip.innerHTML = "";
    }

    // Generate week
    const week = generateSampleWeek({
      philosophyId: state.philosophyId,
      distanceKey: state.distanceKey,
      zones,
      daysPerWeek: state.daysPerWeek,
      hrZones,
    });
    latestWeek = week;

    const activeIndices = week.map((d, i) => (!d.isRest ? i : -1)).filter((i) => i >= 0);
    if (state.selectedDayIndex === null || !activeIndices.includes(state.selectedDayIndex)) {
      state.selectedDayIndex = activeIndices[0] ?? 0;
      state.watchStepIndex = 0;
    }

    const ledger = el("week-grid");
    ledger.innerHTML = "";
    week.forEach((day, idx) => {
      if (day.isRest) {
        const div = document.createElement("div");
        div.className = "day-tile rest";
        div.innerHTML = `
          <div class="day-meta"><span>${day.dayName} · ${day.date}</span><span>Rest</span></div>
          <div class="day-name">Rest / Mobility</div>
          <p class="day-note">Recover cleanly so key sessions stay sharp.</p>
        `;
        ledger.appendChild(div);
        return;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `day-tile active${idx === state.selectedDayIndex ? " selected" : ""}`;
      btn.setAttribute("aria-pressed", String(idx === state.selectedDayIndex));

      const watchSteps = flattenWatchSteps(day.workout.steps, zones, state.unit);
      const barHtml = watchSteps
        .map((st) => {
          const pct = Math.max(3, (st.seconds / day.totalSeconds) * 100);
          return `<span class="step-seg ${st.zone}" style="width:${pct.toFixed(1)}%"></span>`;
        })
        .join("");

      const summaryHtml = summarizeStepLines(day.workout.steps, state.unit)
        .map((l) => `<li><span>${l.label}</span><span class="mono">${l.target}</span></li>`)
        .join("");

      btn.innerHTML = `
        <div class="day-meta"><span>${day.dayName} · ${day.date}</span><span>~${formatDurationMinutes(day.totalSeconds)}</span></div>
        <div class="day-name">${day.workout.name}</div>
        <div class="step-bar" aria-hidden="true">${barHtml}</div>
        <ul class="step-summary">${summaryHtml}</ul>
        <p class="day-note">${day.workout.description}</p>
      `;

      btn.addEventListener("click", () => {
        state.selectedDayIndex = idx;
        state.watchStepIndex = 0;
        renderStudio();
      });

      ledger.appendChild(btn);
    });

    const selectedDay = week[state.selectedDayIndex];
    renderWatchSimulator(selectedDay, zones);

    // Sync Output Tabs
    document.querySelectorAll("[data-output-tab]").forEach((t) => {
      t.setAttribute("aria-selected", String(t.dataset.outputTab === state.outputTab));
    });

    const codeEl = el("output-code");
    const footEl = el("output-footnote-text");
    const downloadBtn = el("download-json-btn");

    if (state.outputTab === "prompt") {
      codeEl.textContent = buildMcpPrompt({
        philosophyId: state.philosophyId,
        distanceKey: state.distanceKey,
        zones,
        daysPerWeek: state.daysPerWeek,
        unit: state.unit,
        week,
        hrZones,
      });
      footEl.textContent = "Paste into Antigravity, Claude Desktop, or any MCP client running open-garmin-coach.";
      downloadBtn.style.display = "none";
    } else if (state.outputTab === "json-single") {
      codeEl.textContent = JSON.stringify(selectedDay.mcpWorkout, null, 2);
      footEl.textContent = `Valid upload_workout JSON for ${selectedDay.dayName}. Test locally: open-garmin-coach validate workout.json`;
      downloadBtn.style.display = "inline-flex";
      downloadBtn.textContent = "Download workout.json";
    } else {
      codeEl.textContent = JSON.stringify(buildBulkPayload(week), null, 2);
      footEl.textContent = "Valid bulk_upload_and_schedule_workouts payload. Test locally: open-garmin-coach validate week-schedule.json";
      downloadBtn.style.display = "inline-flex";
      downloadBtn.textContent = "Download week.json";
    }

    // Live CLI zones snippet
    const hrFlags =
      state.maxHr && Number(state.maxHr) >= 100
        ? ` \\\n  --max-hr ${state.maxHr}${state.restingHr ? ` --resting-hr ${state.restingHr}` : ""}`
        : "";
    const cliDist = state.distanceKey === "ultra50k" ? "50k" : state.distanceKey;
    const cliTime = state.inputMode === "goal" ? state.goalTime : zones.equivalentRaces["10k"];
    const cliDistFinal = state.inputMode === "goal" ? cliDist : "10k";
    el("live-cli-zones").textContent =
      `# Compute these exact zones from your terminal\n` +
      `open-garmin-coach zones -d ${cliDistFinal} -t ${cliTime}${hrFlags}\n\n` +
      `# Validate any downloaded workout or bulk JSON offline\n` +
      `open-garmin-coach validate examples/bulk_week_schedule.json`;
  }

  function renderRoadmap() {
    document.querySelectorAll("[data-roadmap-filter]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.roadmapFilter === state.roadmapFilter));
    });
    const list = el("roadmap-list");
    const items =
      state.roadmapFilter === "all"
        ? ROADMAP_ITEMS
        : ROADMAP_ITEMS.filter((i) => i.status === state.roadmapFilter);
    const labels = { shipped: "Shipped", planned: "Planned", idea: "Community Idea" };
    list.innerHTML = items
      .map(
        (item) => `
      <div class="roadmap-row">
        <span class="badge ${item.status}">${labels[item.status]}</span>
        <div class="roadmap-row-title">${item.title}</div>
        <div class="roadmap-row-desc">${item.description}</div>
      </div>`
      )
      .join("");
  }

  function bindEvents() {
    el("theme-toggle").addEventListener("click", () => {
      applyTheme(state.theme === "light" ? "dark" : "light");
    });

    el("watch-prev").addEventListener("click", () => {
      state.watchStepIndex -= 1;
      if (latestZones && latestWeek[state.selectedDayIndex]) {
        renderWatchSimulator(latestWeek[state.selectedDayIndex], latestZones);
      }
    });

    el("watch-next-btn").addEventListener("click", () => {
      state.watchStepIndex += 1;
      if (latestZones && latestWeek[state.selectedDayIndex]) {
        renderWatchSimulator(latestWeek[state.selectedDayIndex], latestZones);
      }
    });

    el("load-into-builder").addEventListener("click", () => {
      el("builder").scrollIntoView({ behavior: "smooth" });
    });

    const select = el("builder-philosophy");
    Object.values(PHILOSOPHIES).forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      select.appendChild(opt);
    });
    select.addEventListener("change", (e) => {
      state.philosophyId = e.target.value;
      state.watchStepIndex = 0;
      renderPhilosophyDossier();
      renderStudio();
    });

    document.querySelectorAll("[data-distance]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.distanceKey = btn.dataset.distance;
        state.goalTime = DISTANCES[state.distanceKey].defaultTime;
        renderStudio();
      });
    });

    document.querySelectorAll("[data-input-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.inputMode = btn.dataset.inputMode;
        renderStudio();
      });
    });

    document.querySelectorAll("[data-unit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextUnit = btn.dataset.unit;
        if (nextUnit !== state.unit && state.inputMode === "easy") {
          const sec = parseTimeToSeconds(state.easyPace);
          if (sec) {
            const convertedMin =
              nextUnit === "mi" ? (sec / 60) * KM_PER_MILE : sec / 60 / KM_PER_MILE;
            state.easyPace = formatPace(convertedMin, "km");
          }
        }
        state.unit = nextUnit;
        renderStudio();
      });
    });

    el("builder-pace-input").addEventListener("input", (e) => {
      if (state.inputMode === "easy") state.easyPace = e.target.value;
      else state.goalTime = e.target.value;
      renderStudio();
    });

    el("builder-max-hr").addEventListener("input", (e) => {
      state.maxHr = e.target.value.trim();
      renderStudio();
    });

    el("builder-rest-hr").addEventListener("input", (e) => {
      state.restingHr = e.target.value.trim();
      renderStudio();
    });

    el("builder-days").addEventListener("input", (e) => {
      state.daysPerWeek = Number(e.target.value);
      renderStudio();
    });

    document.querySelectorAll("[data-output-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.outputTab = btn.dataset.outputTab;
        renderStudio();
      });
    });

    el("copy-output-btn").addEventListener("click", async () => {
      const text = el("output-code").textContent;
      const btn = el("copy-output-btn");
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "Copied";
      } catch (_) {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        btn.textContent = "Copied";
      }
      setTimeout(() => {
        btn.textContent = "Copy";
      }, 1600);
    });

    el("download-json-btn").addEventListener("click", () => {
      const text = el("output-code").textContent;
      const filename =
        state.outputTab === "json-single"
          ? "open-garmin-coach-workout.json"
          : "open-garmin-coach-week.json";
      const blob = new Blob([text + "\n"], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });

    document.querySelectorAll("[data-roadmap-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.roadmapFilter = btn.dataset.roadmapFilter;
        renderRoadmap();
      });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    bindEvents();
    renderPhilosophyDossier();
    renderStudio();
    renderRoadmap();
  });

  root.OPEN_GARMIN_COACH = { REPO_URL };
})(typeof window !== "undefined" ? window : globalThis);
