/* ==========================================================================
   open-garmin-coach — Interactive Explorer, Workout & MCP Prompt Builder
   Zero-build Vanilla JS · Generates make_payload-compatible Garmin MCP JSON
   ========================================================================== */

(function (root) {
  "use strict";

  const REPO_URL = "https://github.com/Danish-588/open-garmin-coach";
  const KM_PER_MILE = 1.609344;

  const DISTANCES = {
    "5k": { label: "5K", km: 5.0, defaultTime: "22:00", longFactor: 0.65 },
    "10k": { label: "10K", km: 10.0, defaultTime: "46:00", longFactor: 0.78 },
    half: { label: "Half", km: 21.0975, defaultTime: "1:42:00", longFactor: 0.9 },
    marathon: { label: "Marathon", km: 42.195, defaultTime: "3:35:00", longFactor: 1.05 },
    ultra50k: { label: "50K Ultra", km: 50.0, defaultTime: "5:15:00", longFactor: 1.2 },
  };

  const PHILOSOPHIES = {
    daniels: {
      id: "daniels",
      name: "Jack Daniels (VDOT)",
      shortName: "Daniels VDOT",
      tagline: "Precision pace zones (E / M / T / I / R)",
      summary:
        "Purpose-driven training built around five physiological pace intensities calibrated to current race fitness rather than wishful goal pace.",
      principles: [
        "Every workout targets a specific physiological system: Easy (aerobic base), Marathon (steady stamina), Threshold (lactate clearance), Interval (VO2max), or Repetition (economy).",
        "Cruise intervals (broken threshold reps with short 60s recoveries) accumulate quality threshold volume with lower strain than an all-out tempo.",
        "Quality sessions are spaced with easy recovery days so you hit exact target paces without overreaching.",
      ],
      intensity: { easy: 78, moderate: 14, hard: 8 },
      signatures: [
        "Cruise Intervals (T)",
        "1000m VO2max Repeats (I)",
        "E + M Finish Long Run",
        "Easy + Strides",
      ],
    },
    pfitzinger: {
      id: "pfitzinger",
      name: "Pete Pfitzinger",
      shortName: "Pfitzinger",
      tagline: "High aerobic volume & medium-long runs",
      summary:
        "Aerobic powerhouse approach emphasizing high-end endurance runs, midweek medium-long runs, and sustained lactate threshold tempos.",
      principles: [
        "Combines a signature midweek medium-long run with a weekend long run to build deep fatigue resistance.",
        "Uses continuous lactate threshold tempos (20–40 min) and progressive endurance runs rather than frequent short track intervals.",
        "Explicitly separates true recovery jogs from steady general aerobic days to absorb high weekly mileage.",
      ],
      intensity: { easy: 76, moderate: 18, hard: 6 },
      signatures: [
        "Midweek Medium-Long Run",
        "Continuous LT Tempo",
        "General Aerobic + Strides",
        "Progressive Long Run",
      ],
    },
    higdon: {
      id: "higdon",
      name: "Hal Higdon",
      shortName: "Hal Higdon",
      tagline: "Accessible, gradual progression",
      summary:
        "Approachable, sustainable schedules that prioritize consistency, gradual long-run buildup, and simple race-pace familiarity.",
      principles: [
        "Builds aerobic durability steadily through manageable midweek runs and a single centerpiece weekend long run.",
        "Keeps intensity approachable with conversational easy days and goal-pace runs instead of complex multi-zone workouts.",
        "Integrates dedicated rest and cross-training days to minimize injury risk for busy or newer endurance runners.",
      ],
      intensity: { easy: 84, moderate: 12, hard: 4 },
      signatures: [
        "Conversational Long Run",
        "Goal-Pace Run",
        "Midweek Easy Aerobic",
        "Rest & Cross-Training",
      ],
    },
    polarized: {
      id: "polarized",
      name: "80/20 Polarized (Fitzgerald)",
      shortName: "80/20 Polarized",
      tagline: "80% low intensity · 20% high intensity",
      summary:
        "Avoids the moderate 'gray zone' by keeping roughly four-fifths of weekly time truly easy so hard sessions can be executed with crisp quality.",
      principles: [
        "Roughly 80% of weekly running time stays comfortably below ventilatory threshold (conversational easy effort).",
        "The remaining ~20% is deliberate moderate-to-high intensity (intervals, hills, or threshold repeats) on fresh legs.",
        "Strict discipline on easy days unlocks higher sustainable volume and faster recovery between quality workouts.",
      ],
      intensity: { easy: 80, moderate: 6, hard: 14 },
      signatures: [
        "Strict Easy Aerobic Runs",
        "3-Min VO2max Intervals",
        "Easy + Short Strides",
        "Low-Intensity Long Run",
      ],
    },
    hansons: {
      id: "hansons",
      name: "Hanson's Marathon Method",
      shortName: "Hanson's",
      tagline: "Cumulative fatigue & SOS workouts",
      summary:
        "Trains you to run goal pace on tired legs through consistent weekly frequency, two midweek 'Something of Substance' days, and balanced long runs.",
      principles: [
        "Spreads volume evenly across 5–6 days so cumulative fatigue simulates the late miles of a race without overly long single runs.",
        "Features two structured midweek SOS sessions: speed/strength intervals plus a steady goal-pace tempo.",
        "Caps long runs proportionally so recovery stays quick and week-over-week consistency stays high.",
      ],
      intensity: { easy: 70, moderate: 22, hard: 8 },
      signatures: [
        "SOS Speed / Strength Repeats",
        "SOS Goal-Pace Tempo",
        "Cumulative-Fatigue Long Run",
        "Consistent Easy Days",
      ],
    },
    norwegian: {
      id: "norwegian",
      name: "Norwegian Sub-Threshold",
      shortName: "Norwegian",
      tagline: "Controlled lactate & sub-threshold reps",
      summary:
        "Maximizes threshold development through high-volume, tightly controlled sub-threshold intervals that stay just below lactate turnpoint.",
      principles: [
        "Favors repeatable sub-threshold intervals (3–10 min reps with short 45–60s rests) over exhausting all-out efforts.",
        "Emphasizes restraint: finishing threshold sets feeling like you could do one more rep keeps recovery rapid.",
        "Pairs frequent controlled threshold volume with relaxed aerobic singles and light neuromuscular strides.",
      ],
      intensity: { easy: 75, moderate: 21, hard: 4 },
      signatures: [
        "5×6 min Sub-Threshold",
        "10×3 min Controlled T",
        "Relaxed Aerobic Singles",
        "Easy + Hill / Flat Strides",
      ],
    },
    trail: {
      id: "trail",
      name: "Trail & Ultra",
      shortName: "Trail & Ultra",
      tagline: "Time-on-feet & effort/HR hill work",
      summary:
        "Prioritizes duration, vertical gain, fueling practice, and heart-rate/effort pacing where terrain makes flat pace targets unreliable.",
      principles: [
        "Uses time-on-feet and heart-rate/effort zones rather than flat road paces on technical or hilly terrain.",
        "Builds climbing strength and eccentric downhill durability through uphill repeats and rolling endurance runs.",
        "Employs back-to-back weekend aerobic sessions to practice fueling, hydration, and running on fatigued legs.",
      ],
      intensity: { easy: 82, moderate: 13, hard: 5 },
      signatures: [
        "HR-Guided Uphill Repeats",
        "Time-on-Feet Endurance Run",
        "Back-to-Back Fatigue Run",
        "Fueling & Hiking Practice",
      ],
    },
  };

  const ROADMAP_ITEMS = [
    {
      status: "shipped",
      title: "FastMCP 4.x & garth==0.6.3 stability",
      description:
        "Full test suite migrated to FastMCP 4.x, garth pinned to 0.6.3 (avoiding 0.8.0 HTTP 429 login blocks), and garth.save fallthrough fixed.",
    },
    {
      status: "shipped",
      title: "Workout-level descriptions",
      description:
        "Preserves workout-level description notes (fueling, start times, effort cues) natively inside make_payload and Garmin Connect.",
    },
    {
      status: "shipped",
      title: "Interactive login CLI & GARTH_TOKEN cloud auth",
      description:
        "Run open-garmin-coach login with getpass + MFA, or export a GARTH_TOKEN for headless cloud environments with --export-token.",
    },
    {
      status: "shipped",
      title: "Bulk upload-and-schedule MCP tool",
      description:
        "Upload and schedule an entire training block in one tool call with built-in request pacing, local pre-validation, and partial-failure reporting.",
    },
    {
      status: "planned",
      title: "Long-term garth replacement",
      description:
        "Replace deprecated garth auth layer with a maintained Garmin Connect OAuth/SSO client before publishing to PyPI.",
    },
    {
      status: "planned",
      title: "Update & unschedule workout tools",
      description:
        "Add update_workout and unschedule_workout MCP tools so AI coaches can modify or reschedule existing calendar workouts cleanly.",
    },
    {
      status: "planned",
      title: "Built-in VDOT & HR zone helper tool",
      description:
        "Expose deterministic pace and heart-rate zone calculation directly as an MCP tool so LLMs never hallucinate pace math.",
    },
    {
      status: "planned",
      title: "Streamable HTTP remote deployment",
      description:
        "Optional remote MCP transport mode with token authentication for hosted cloud coaches and mobile clients.",
    },
    {
      status: "idea",
      title: "Plan-as-code diff sync",
      description:
        "Maintain a training block in a versioned JSON/YAML file and sync only changed workouts to Garmin Connect without duplicates.",
    },
    {
      status: "idea",
      title: "Trail, hiking, Hyrox & strength exercise maps",
      description:
        "Expand verified Garmin sportType mappings and structured strength exercise steps beyond road running, cycling, and swimming.",
    },
    {
      status: "idea",
      title: "Adaptive calendar & recovery feedback",
      description:
        "Combine get_calendar and recent activity telemetry so AI coaches can automatically dial back workouts after high fatigue.",
    },
  ];

  // =========================================================================
  // Pure Math & Formatting Helpers
  // =========================================================================

  function round2(n) {
    return Math.round(n * 100) / 100;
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

  function formatPace(minPerKm, unit) {
    const val = unit === "mi" ? minPerKm * KM_PER_MILE : minPerKm;
    const totalSec = Math.round(val * 60);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function formatPaceRange(rangeMinPerKm, unit) {
    const fast = Math.min(rangeMinPerKm[0], rangeMinPerKm[1]);
    const slow = Math.max(rangeMinPerKm[0], rangeMinPerKm[1]);
    const suffix = unit === "mi" ? "/mi" : "/km";
    return `${formatPace(fast, unit)}–${formatPace(slow, unit)} ${suffix}`;
  }

  function formatDurationMinutes(seconds) {
    const mins = Math.round(seconds / 60);
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }

  /**
   * Calculate Easy, Marathon, Threshold, and Interval pace zones (in decimal min/km).
   */
  function calculateZones({ distanceKey, inputMode, inputValue, unit }) {
    const dist = DISTANCES[distanceKey] || DISTANCES.marathon;
    let p5k;
    let p10k;
    let pMar;

    if (inputMode === "easy") {
      const sec = parseTimeToSeconds(inputValue);
      if (!sec || sec < 150 || sec > 900) return null;
      const easyMidMinPerKm = unit === "mi" ? sec / 60 / KM_PER_MILE : sec / 60;
      pMar = easyMidMinPerKm / 1.16;
      const tMar = pMar * 60 * 42.195;
      p10k = (tMar * Math.pow(10 / 42.195, 1.06)) / 60 / 10;
      p5k = (tMar * Math.pow(5 / 42.195, 1.06)) / 60 / 5;
    } else {
      const totalSec = parseTimeToSeconds(inputValue);
      if (!totalSec || totalSec < 600 || totalSec > 43200) return null;
      const t5k = totalSec * Math.pow(5 / dist.km, 1.06);
      const t10k = totalSec * Math.pow(10 / dist.km, 1.06);
      const tMar = totalSec * Math.pow(42.195 / dist.km, 1.06);
      p5k = t5k / 60 / 5;
      p10k = t10k / 60 / 10;
      pMar = tMar / 60 / 42.195;
    }

    const clamp = (v) => round2(Math.max(2.6, Math.min(11.0, v)));

    return {
      easy: [clamp(pMar * 1.11), clamp(pMar * 1.21)],
      marathon: [clamp(pMar * 0.99), clamp(pMar * 1.02)],
      threshold: [clamp(p10k * 1.01), clamp(p10k * 1.05)],
      interval: [clamp(p5k * 0.96), clamp(p5k * 1.0)],
    };
  }

  function paceTarget(range) {
    return {
      type: "pace",
      value: [round2(range[0]), round2(range[1])],
      unit: "min_per_km",
    };
  }

  function hrTarget(low, high) {
    return {
      type: "heart rate",
      value: [low, high],
      unit: "bpm",
    };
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

  /**
   * Strip internal UI fields (`_zone`) so emitted JSON strictly matches make_payload schema.
   */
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
      const inner = step.steps.reduce((acc, s) => acc + estimateStepSeconds(s, zones), 0);
      return step.numberOfIterations * inner;
    }
    if (step.endConditionType === "time") {
      return step.stepDuration;
    }
    const factor = step.distanceUnit === "km" ? 1000 : step.distanceUnit === "mile" ? 1609.344 : 1;
    const meters = step.stepDistance * factor;
    let minPerKm = (zones.easy[0] + zones.easy[1]) / 2;
    if (step.target && step.target.type === "pace" && Array.isArray(step.target.value)) {
      minPerKm = (step.target.value[0] + step.target.value[1]) / 2;
    }
    return Math.round((meters / 1000) * minPerKm * 60);
  }

  function flattenStepBars(steps, zones) {
    const bars = [];
    for (const step of steps) {
      if (step.stepType === "repeat") {
        for (let i = 0; i < step.numberOfIterations; i += 1) {
          for (const child of step.steps) {
            bars.push({
              zone: child._zone || child.stepType,
              seconds: estimateStepSeconds(child, zones),
            });
          }
        }
      } else {
        bars.push({
          zone: step._zone || step.stepType,
          seconds: estimateStepSeconds(step, zones),
        });
      }
    }
    return bars;
  }

  function summarizeStepLines(steps, unit) {
    const fmtStep = (s) => {
      const dur =
        s.endConditionType === "distance"
          ? `${s.stepDistance} ${s.distanceUnit}`
          : `${Math.round(s.stepDuration / 60) >= 1 && s.stepDuration % 60 === 0 ? `${s.stepDuration / 60} min` : `${s.stepDuration}s`}`;
      let tgt = "Effort";
      if (s.target && s.target.type === "pace") {
        tgt = formatPaceRange(s.target.value, unit);
      } else if (s.target && s.target.type === "heart rate") {
        tgt = `${s.target.value[0]}–${s.target.value[1]} bpm`;
      }
      return { label: `${s.stepName} · ${dur}`, target: tgt };
    };

    const lines = [];
    for (const s of steps) {
      if (s.stepType === "repeat") {
        const main = s.steps[0];
        const rec = s.steps[1];
        const mainText = fmtStep(main);
        const recDur = rec
          ? rec.endConditionType === "distance"
            ? `${rec.stepDistance}${rec.distanceUnit}`
            : `${rec.stepDuration}s`
          : "";
        lines.push({
          label: `${s.numberOfIterations}× ${mainText.label}${recDur ? ` / ${recDur} rec` : ""}`,
          target: mainText.target,
        });
      } else {
        lines.push(fmtStep(s));
      }
    }
    return lines;
  }

  function nextMondayISO() {
    const now = new Date();
    const day = now.getDay();
    const diff = (8 - day) % 7 || 7;
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
    const y = target.getFullYear();
    const m = String(target.getMonth() + 1).padStart(2, "0");
    const d = String(target.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function addDaysISO(iso, offset) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d + offset);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
      dt.getDate()
    ).padStart(2, "0")}`;
  }

  /**
   * Generate a structured 7-day sample week for the selected philosophy, distance, zones, and days/week.
   */
  function generateSampleWeek({ philosophyId, distanceKey, zones, daysPerWeek }) {
    const dist = DISTANCES[distanceKey] || DISTANCES.marathon;
    const lf = dist.longFactor;
    const longMin = Math.round(90 * lf);
    const medLongMin = Math.round(65 * lf);
    const easyMin = Math.round(40 * Math.min(1.1, lf + 0.15));

    const easyStrides = {
      name: `${PHILOSOPHIES[philosophyId].shortName} — Easy + Strides`,
      description:
        "Relaxed aerobic run followed by 4 relaxed 20s strides for cadence and running economy.",
      steps: [
        timeStep("Easy Aerobic", "interval", easyMin * 60, paceTarget(zones.easy), "Conversational effort", "easy"),
        repeatStep(4, [
          timeStep("Stride", "interval", 20, paceTarget(zones.interval), "Fast, smooth, relaxed form", "interval"),
          timeStep("Walk/Jog Recovery", "recovery", 40, noTarget(), "Full recovery before next stride", "recovery"),
        ]),
      ],
    };

    const recoveryRun = {
      name: "Recovery Shakeout",
      description: "Very easy effort strictly for blood flow and recovery. Keep cadence light.",
      steps: [
        timeStep("Easy Recovery", "recovery", 30 * 60, paceTarget(zones.easy), "Keep effort strictly conversational", "easy"),
      ],
    };

    const easyMidweek = {
      name: "Aerobic Base Run",
      description: "Steady conversational aerobic mileage to build mitochondrial density without excess strain.",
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
          description: "4×6 min at Threshold (T) pace with crisp 60s jog recoveries. Controlled 'comfortably hard' effort.",
          steps: [
            timeStep("Warm-up", "warmup", 12 * 60, paceTarget(zones.easy), "Easy jog + light drills", "warmup"),
            repeatStep(4, [
              timeStep("Threshold Cruise", "interval", 6 * 60, paceTarget(zones.threshold), "Smooth T-pace rhythm", "threshold"),
              timeStep("Jog Recovery", "recovery", 60, noTarget(), "Easy 60s float", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Easy cooldown jog", "cooldown"),
          ],
        };
        qualityB = {
          name: "Daniels — VO2max Intervals",
          description: "5×1000m at Interval (I) pace with 3-minute jog recoveries to raise aerobic ceiling.",
          steps: [
            timeStep("Warm-up", "warmup", 12 * 60, paceTarget(zones.easy), "Easy jog + 2 strides", "warmup"),
            repeatStep(5, [
              distStep("VO2max 1000m", "interval", 1, "km", paceTarget(zones.interval), "Hold consistent I pace", "interval"),
              timeStep("Jog Recovery", "recovery", 180, noTarget(), "Easy jog recovery", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Relaxed cooldown", "cooldown"),
          ],
        };
        longRun = {
          name: "Daniels — E/M Long Run",
          description: "Aerobic long run with a steady Marathon-pace closing segment. Practice race fueling every 35–40 min.",
          steps: [
            timeStep("Easy Aerobic", "interval", Math.round(longMin * 0.72) * 60, paceTarget(zones.easy), "Relaxed E pace", "easy"),
            timeStep("Marathon Finish", "interval", Math.round(longMin * 0.28) * 60, paceTarget(zones.marathon), "Lock into steady M rhythm", "marathon"),
          ],
        };
        break;

      case "pfitzinger":
        qualityA = {
          name: "Pfitz — Lactate Threshold Tempo",
          description: "Continuous lactate threshold tempo between easy warmup and cooldown. Stay smooth and rhythmic.",
          steps: [
            timeStep("Warm-up", "warmup", 15 * 60, paceTarget(zones.easy), "Gradual aerobic warmup", "warmup"),
            timeStep("LT Tempo", "interval", 24 * 60, paceTarget(zones.threshold), "Sustained threshold effort", "threshold"),
            timeStep("Cool-down", "cooldown", 12 * 60, paceTarget(zones.easy), "Easy cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "Pfitz — Midweek Medium-Long Run",
          description: "Signature midweek aerobic stamina builder. Start easy and settle into strong aerobic rhythm.",
          steps: [
            timeStep("Aerobic Warm-in", "warmup", 15 * 60, paceTarget(zones.easy), "Settle in comfortably", "warmup"),
            timeStep("Medium-Long Aerobic", "interval", Math.max(35, medLongMin - 15) * 60, paceTarget(zones.easy), "Steady aerobic endurance", "easy"),
          ],
        };
        longRun = {
          name: "Pfitz — Progressive Long Run",
          description: "Long endurance run progressing cleanly from easy pace into marathon rhythm over the final quarter.",
          steps: [
            timeStep("Endurance Base", "interval", Math.round(longMin * 0.75) * 60, paceTarget(zones.easy), "Relaxed aerobic base", "easy"),
            timeStep("Strong Finish", "interval", Math.round(longMin * 0.25) * 60, paceTarget(zones.marathon), "Controlled marathon finish", "marathon"),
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
          description: "Unrushed conversational long run. Focus on time on feet, hydration, and finishing with energy to spare.",
          steps: [
            timeStep("Long Easy Run", "interval", longMin * 60, paceTarget(zones.easy), "Conversational pace throughout", "easy"),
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
              timeStep("Hard Interval", "interval", 3 * 60, paceTarget(zones.interval), "Strong Zone 4-5 effort", "interval"),
              timeStep("Easy Recovery", "recovery", 2 * 60, noTarget(), "Drop HR fully", "recovery"),
            ]),
            timeStep("Easy Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Relaxed cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "80/20 — Strict Low-Intensity Run",
          description: "Part of the 80% easy budget. Avoid drifting into moderate pace; stay strictly conversational.",
          steps: [
            timeStep("Low-Intensity Aerobic", "interval", (easyMin + 10) * 60, paceTarget(zones.easy), "Strict easy discipline", "easy"),
          ],
        };
        longRun = {
          name: "80/20 — Easy Endurance Long Run",
          description: "Pure low-intensity endurance volume to build aerobic efficiency while preserving recovery.",
          steps: [
            timeStep("Easy Long Run", "interval", longMin * 60, paceTarget(zones.easy), "Keep effort strictly easy", "easy"),
          ],
        };
        break;

      case "hansons":
        qualityA = {
          name: "Hanson's — SOS Speed / Strength",
          description: "Midweek SOS #1: 6×800m repeats with 400m easy jog recovery to build speed-endurance.",
          steps: [
            timeStep("Warm-up", "warmup", 12 * 60, paceTarget(zones.easy), "Easy aerobic warmup", "warmup"),
            repeatStep(6, [
              distStep("SOS 800m", "interval", 800, "m", paceTarget(zones.interval), "Even splits across all reps", "interval"),
              distStep("400m Jog", "recovery", 400, "m", noTarget(), "Relaxed recovery jog", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Easy cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "Hanson's — SOS Goal-Pace Tempo",
          description: "Midweek SOS #2: Sustained goal-pace tempo to dial in exact race economy on tired legs.",
          steps: [
            timeStep("Warm-up", "warmup", 10 * 60, paceTarget(zones.easy), "Easy warmup", "warmup"),
            distStep("Goal-Pace Tempo", "interval", Math.max(5, Math.round(8 * lf)), "km", paceTarget(zones.marathon), "Steady goal race pace", "marathon"),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Easy cooldown", "cooldown"),
          ],
        };
        longRun = {
          name: "Hanson's — Cumulative-Fatigue Long Run",
          description: "Balanced long run on pre-fatigued legs. Stay steady and fuel every 35 min; no need to race it.",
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
              timeStep("Easy Rest", "recovery", 60, noTarget(), "Relaxed 60s recovery", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, paceTarget(zones.easy), "Easy cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "Norwegian — 10×3 min Controlled T",
          description: "High-volume, low-strain threshold reps with crisp 45s recoveries. Prioritize smooth form over speed.",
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
          description: "6×3 min steady uphill climbs guided by heart rate rather than pace. Jog/hike easily back down.",
          steps: [
            timeStep("Easy Trail Warm-up", "warmup", 12 * 60, hrTarget(125, 142), "Relaxed aerobic warmup", "warmup"),
            repeatStep(6, [
              timeStep("Uphill Climb", "interval", 3 * 60, hrTarget(158, 172), "Strong uphill hiking/running effort", "threshold"),
              timeStep("Easy Downhill Recovery", "recovery", 2 * 60, hrTarget(120, 140), "Controlled downhill recovery", "recovery"),
            ]),
            timeStep("Cool-down", "cooldown", 10 * 60, hrTarget(120, 138), "Easy trail cooldown", "cooldown"),
          ],
        };
        qualityB = {
          name: "Trail — Rolling Aerobic Time-on-Feet",
          description: "Steady aerobic trail effort guided by Zone 2 heart rate. Power-hike steep grades to keep effort even.",
          steps: [
            timeStep("Zone 2 Trail Run", "interval", (easyMin + 15) * 60, hrTarget(128, 145), "Effort-based trail pacing", "easy"),
          ],
        };
        longRun = {
          name: "Trail — Long Endurance + Fueling Practice",
          description: "Extended time-on-feet session. Practice 60g carbs/hr, electrolytes, and steady Zone 2 climbing effort.",
          steps: [
            timeStep("Endurance Time-on-Feet", "interval", Math.round(longMin * 1.15) * 60, hrTarget(128, 146), "Even effort across terrain", "easy"),
          ],
        };
        break;
    }

    // Map active days cleanly across Mon(0)..Sun(6) for 3..7 days/week
    const templates = {
      3: { 1: qualityA, 3: easyStrides, 6: longRun },
      4: { 1: qualityA, 3: easyStrides, 4: qualityB, 6: longRun },
      5: { 1: qualityA, 2: recoveryRun, 3: qualityB, 5: easyStrides, 6: longRun },
      6: { 0: easyMidweek, 1: qualityA, 2: recoveryRun, 3: qualityB, 5: easyStrides, 6: longRun },
      7: {
        0: easyMidweek,
        1: qualityA,
        2: recoveryRun,
        3: qualityB,
        4: recoveryRun,
        5: easyStrides,
        6: longRun,
      },
    };

    const chosen = templates[daysPerWeek] || templates[5];
    const startMonday = nextMondayISO();
    const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

    return dayNames.map((dayName, idx) => {
      const date = addDaysISO(startMonday, idx);
      const raw = chosen[idx] || null;
      if (!raw) {
        return { dayName, date, isRest: true, workout: null, mcpWorkout: null };
      }
      const totalSeconds = raw.steps.reduce((acc, s) => acc + estimateStepSeconds(s, zones), 0);
      return {
        dayName,
        date,
        isRest: false,
        workout: raw,
        mcpWorkout: sanitizeWorkoutForMCP(raw),
        totalSeconds,
        bars: flattenStepBars(raw.steps, zones),
      };
    });
  }

  function buildMcpPrompt({ philosophyId, distanceKey, zones, daysPerWeek, unit, week }) {
    const phil = PHILOSOPHIES[philosophyId];
    const dist = DISTANCES[distanceKey];
    const startDate = week[0].date;
    const activeNames = week
      .filter((d) => !d.isRest)
      .map((d) => `  - ${d.dayName} (${d.date}): ${d.workout.name}`)
      .join("\n");

    return [
      `You are my running coach using the open-garmin-coach MCP server.`,
      `Design and upload a structured training week following the ${phil.name} philosophy for a ${dist.label} goal (${daysPerWeek} run days/week), starting Monday ${startDate}.`,
      ``,
      `Target Training Zones (${unit === "mi" ? "min/mi display; convert all JSON pace values to decimal min_per_km" : "min/km"}):`,
      `- Easy (E): ${formatPaceRange(zones.easy, unit)} (${zones.easy[0]}–${zones.easy[1]} min_per_km)`,
      `- Marathon / Steady (M): ${formatPaceRange(zones.marathon, unit)} (${zones.marathon[0]}–${zones.marathon[1]} min_per_km)`,
      `- Threshold (T): ${formatPaceRange(zones.threshold, unit)} (${zones.threshold[0]}–${zones.threshold[1]} min_per_km)`,
      `- Interval (I): ${formatPaceRange(zones.interval, unit)} (${zones.interval[0]}–${zones.interval[1]} min_per_km)`,
      ``,
      `Planned Week Structure:`,
      activeNames,
      ``,
      `Instructions for MCP execution:`,
      `1. Include a concise workout-level "description" on every workout (fueling cues, effort notes, logistics).`,
      `2. Use "type": "running" and decimal min_per_km values for pace targets (or "heart rate" in bpm for trail/effort sessions).`,
      `3. Upload and schedule the full week in one call using \`bulk_upload_and_schedule_workouts\` with \`delay_seconds=1.0\` to respect Garmin rate limits.`,
      `4. Report back every created \`workoutId\`, \`workoutScheduleId\`, and any partial failures.`,
    ].join("\n");
  }

  function buildBulkPayload(week) {
    return {
      items: week
        .filter((d) => !d.isRest)
        .map((d) => ({
          workout: d.mcpWorkout,
          date: d.date,
        })),
      delay_seconds: 1.0,
    };
  }

  // Export pure helpers for Node.js verification if running outside browser
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      DISTANCES,
      PHILOSOPHIES,
      ROADMAP_ITEMS,
      calculateZones,
      generateSampleWeek,
      buildMcpPrompt,
      buildBulkPayload,
      sanitizeWorkoutForMCP,
      parseTimeToSeconds,
    };
    return;
  }

  // =========================================================================
  // Browser UI State & Rendering
  // =========================================================================

  const state = {
    theme: "dark",
    philosophyId: "daniels",
    distanceKey: "marathon",
    inputMode: "goal", // "goal" | "easy"
    unit: "km", // "km" | "mi"
    goalTime: DISTANCES.marathon.defaultTime,
    easyPace: "5:45",
    daysPerWeek: 5,
    selectedDayIndex: null,
    outputTab: "prompt", // "prompt" | "json-single" | "json-bulk"
    roadmapFilter: "all",
  };

  function el(id) {
    return document.getElementById(id);
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("ogc-theme", theme);
    } catch (_) {
      // Ignore storage restrictions
    }
    const label = el("theme-toggle-label");
    if (label) {
      label.textContent = theme === "dark" ? "Light" : "Dark";
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem("ogc-theme");
    } catch (_) {
      saved = null;
    }
    if (saved === "light" || saved === "dark") {
      applyTheme(saved);
    } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
      applyTheme("light");
    } else {
      applyTheme("dark");
    }
  }

  function renderPhilosophyTabs() {
    const container = el("philosophy-tabs");
    container.innerHTML = "";
    Object.values(PHILOSOPHIES).forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "philosophy-tab";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(p.id === state.philosophyId));
      btn.innerHTML = `
        <span class="philosophy-tab-name">${p.shortName}</span>
        <span class="philosophy-tab-tag">${p.tagline}</span>
      `;
      btn.addEventListener("click", () => {
        state.philosophyId = p.id;
        el("builder-philosophy").value = p.id;
        renderPhilosophyExplorer();
        renderBuilder();
      });
      container.appendChild(btn);
    });
  }

  function renderPhilosophyExplorer() {
    renderPhilosophyTabs();
    const p = PHILOSOPHIES[state.philosophyId];
    el("phil-title").textContent = p.name;
    el("phil-summary").textContent = p.summary;

    const ul = el("phil-principles");
    ul.innerHTML = p.principles
      .map((item) => `<li><span class="principle-dot" aria-hidden="true"></span><span>${item}</span></li>`)
      .join("");

    el("seg-easy").style.width = `${p.intensity.easy}%`;
    el("seg-moderate").style.width = `${p.intensity.moderate}%`;
    el("seg-hard").style.width = `${p.intensity.hard}%`;
    el("leg-easy").textContent = `Easy ${p.intensity.easy}%`;
    el("leg-moderate").textContent = `Tempo / M ${p.intensity.moderate}%`;
    el("leg-hard").textContent = `Hard / VO2 ${p.intensity.hard}%`;

    el("phil-signatures").innerHTML = p.signatures
      .map((s) => `<span class="signature-chip">${s}</span>`)
      .join("");
  }

  function syncBuilderControls() {
    el("builder-philosophy").value = state.philosophyId;

    document.querySelectorAll("[data-distance]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.distance === state.distanceKey));
    });
    document.querySelectorAll("[data-input-mode]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.inputMode === state.inputMode));
    });
    document.querySelectorAll("[data-unit]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.unit === state.unit));
    });

    const valueInput = el("builder-pace-input");
    const valueLabel = el("builder-pace-label");
    if (state.inputMode === "easy") {
      valueLabel.textContent = `Easy Pace (${state.unit === "mi" ? "MM:SS /mi" : "MM:SS /km"})`;
      valueInput.placeholder = state.unit === "mi" ? "9:15" : "5:45";
      if (valueInput.value !== state.easyPace) valueInput.value = state.easyPace;
    } else {
      const distLabel = DISTANCES[state.distanceKey].label;
      valueLabel.textContent = `Goal ${distLabel} Time (H:MM:SS or MM:SS)`;
      valueInput.placeholder = DISTANCES[state.distanceKey].defaultTime;
      if (valueInput.value !== state.goalTime) valueInput.value = state.goalTime;
    }

    el("builder-days").value = String(state.daysPerWeek);
    el("builder-days-value").textContent = `${state.daysPerWeek} days`;
  }

  function renderBuilder() {
    syncBuilderControls();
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
          ? "Enter a valid pace like 5:45 (min/km) or 9:15 (min/mi)."
          : "Enter a valid race time like 22:00 or 3:35:00.";
      return;
    }
    errEl.textContent = "";

    // Pace zones strip
    el("zone-easy-val").textContent = formatPaceRange(zones.easy, state.unit);
    el("zone-marathon-val").textContent = formatPaceRange(zones.marathon, state.unit);
    el("zone-threshold-val").textContent = formatPaceRange(zones.threshold, state.unit);
    el("zone-interval-val").textContent = formatPaceRange(zones.interval, state.unit);

    // Sample week
    const week = generateSampleWeek({
      philosophyId: state.philosophyId,
      distanceKey: state.distanceKey,
      zones,
      daysPerWeek: state.daysPerWeek,
    });

    const activeIndices = week.map((d, idx) => (!d.isRest ? idx : -1)).filter((i) => i >= 0);
    if (state.selectedDayIndex === null || !activeIndices.includes(state.selectedDayIndex)) {
      state.selectedDayIndex = activeIndices[0] ?? 0;
    }

    const weekGrid = el("week-grid");
    weekGrid.innerHTML = "";
    week.forEach((day, idx) => {
      if (day.isRest) {
        const card = document.createElement("div");
        card.className = "day-card rest";
        card.innerHTML = `
          <div class="day-top">
            <span class="day-label">${day.dayName} · ${day.date}</span>
            <span class="day-duration">Rest</span>
          </div>
          <div class="day-title">Rest / Mobility</div>
          <p class="day-desc">Full recovery or light cross-training so key sessions stay sharp.</p>
        `;
        weekGrid.appendChild(card);
        return;
      }

      const card = document.createElement("button");
      card.type = "button";
      card.className = `day-card clickable${idx === state.selectedDayIndex ? " selected" : ""}`;
      card.setAttribute("aria-pressed", String(idx === state.selectedDayIndex));

      const barHtml = day.bars
        .map((b) => {
          const pct = Math.max(3, (b.seconds / day.totalSeconds) * 100);
          return `<span class="step-seg ${b.zone}" style="width:${pct.toFixed(1)}%"></span>`;
        })
        .join("");

      const linesHtml = summarizeStepLines(day.workout.steps, state.unit)
        .map((l) => `<li><span>${l.label}</span><span class="mono">${l.target}</span></li>`)
        .join("");

      card.innerHTML = `
        <div class="day-top">
          <span class="day-label">${day.dayName} · ${day.date}</span>
          <span class="day-duration">~${formatDurationMinutes(day.totalSeconds)}</span>
        </div>
        <div class="day-title">${day.workout.name}</div>
        <div class="step-bar" aria-hidden="true">${barHtml}</div>
        <ul class="step-lines">${linesHtml}</ul>
        <p class="day-desc">${day.workout.description}</p>
      `;

      card.addEventListener("click", () => {
        state.selectedDayIndex = idx;
        renderBuilder();
      });

      weekGrid.appendChild(card);
    });

    // Output tabs
    document.querySelectorAll("[data-output-tab]").forEach((btn) => {
      btn.setAttribute("aria-selected", String(btn.dataset.outputTab === state.outputTab));
    });

    const selectedDay = week[state.selectedDayIndex];
    const codeViewer = el("output-code");
    const footnote = el("output-footnote-text");

    if (state.outputTab === "prompt") {
      codeViewer.textContent = buildMcpPrompt({
        philosophyId: state.philosophyId,
        distanceKey: state.distanceKey,
        zones,
        daysPerWeek: state.daysPerWeek,
        unit: state.unit,
        week,
      });
      footnote.textContent =
        "Paste directly into Antigravity, Claude Desktop, or any MCP client connected to open-garmin-coach.";
    } else if (state.outputTab === "json-single") {
      codeViewer.textContent = JSON.stringify(selectedDay.mcpWorkout, null, 2);
      footnote.textContent = `Showing ${selectedDay.dayName} (${selectedDay.workout.name}) — valid upload_workout payload (pace units in decimal min_per_km for make_payload).`;
    } else {
      codeViewer.textContent = JSON.stringify(buildBulkPayload(week), null, 2);
      footnote.textContent =
        "Valid bulk_upload_and_schedule_workouts payload for the entire week with 1.0s pacing between Garmin requests.";
    }
  }

  function renderRoadmap() {
    document.querySelectorAll("[data-roadmap-filter]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.roadmapFilter === state.roadmapFilter));
    });

    const grid = el("roadmap-grid");
    const filtered =
      state.roadmapFilter === "all"
        ? ROADMAP_ITEMS
        : ROADMAP_ITEMS.filter((item) => item.status === state.roadmapFilter);

    const labels = { shipped: "Shipped", planned: "Planned", idea: "Community Idea" };
    grid.innerHTML = filtered
      .map(
        (item) => `
        <article class="roadmap-card">
          <span class="status-badge ${item.status}">${labels[item.status]}</span>
          <h3>${item.title}</h3>
          <p>${item.description}</p>
        </article>
      `
      )
      .join("");
  }

  function bindEvents() {
    el("theme-toggle").addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    el("load-into-builder").addEventListener("click", () => {
      el("builder").scrollIntoView({ behavior: "smooth" });
    });

    // Populate philosophy dropdown
    const select = el("builder-philosophy");
    Object.values(PHILOSOPHIES).forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      select.appendChild(opt);
    });
    select.addEventListener("change", (e) => {
      state.philosophyId = e.target.value;
      renderPhilosophyExplorer();
      renderBuilder();
    });

    document.querySelectorAll("[data-distance]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.distanceKey = btn.dataset.distance;
        state.goalTime = DISTANCES[state.distanceKey].defaultTime;
        renderBuilder();
      });
    });

    document.querySelectorAll("[data-input-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.inputMode = btn.dataset.inputMode;
        renderBuilder();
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
        renderBuilder();
      });
    });

    el("builder-pace-input").addEventListener("input", (e) => {
      if (state.inputMode === "easy") {
        state.easyPace = e.target.value;
      } else {
        state.goalTime = e.target.value;
      }
      renderBuilder();
    });

    el("builder-days").addEventListener("input", (e) => {
      state.daysPerWeek = Number(e.target.value);
      renderBuilder();
    });

    document.querySelectorAll("[data-output-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.outputTab = btn.dataset.outputTab;
        renderBuilder();
      });
    });

    el("copy-output-btn").addEventListener("click", async () => {
      const text = el("output-code").textContent;
      const btn = el("copy-output-btn");
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "Copied!";
      } catch (_) {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        btn.textContent = "Copied!";
      }
      setTimeout(() => {
        btn.textContent = "Copy";
      }, 1800);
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
    renderPhilosophyExplorer();
    renderBuilder();
    renderRoadmap();
  });

  // Expose repo constant for any diagnostic checks
  root.OPEN_GARMIN_COACH = { REPO_URL };
})(typeof window !== "undefined" ? window : globalThis);
