/* open-garmin-coach local web app client */
(() => {
  "use strict";

  const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const DAY_LABELS = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

  const state = {
    csrf: "",
    session: null,
    profile: null,
    prefs: null,
    view: "calendar",
    calMode: "month",
    cursor: new Date(),
    calItems: [],
    mfaToken: "",
    chatMessages: [],
    lastPlan: null,
    dragPayload: null,
    newCommDays: new Set(),
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatMin(secs) {
    const m = Math.round((Number(secs) || 0) / 60);
    if (m <= 0) return "";
    if (m >= 60) {
      const h = Math.floor(m / 60);
      const r = m % 60;
      return r ? `${h}h ${r}m` : `${h}h`;
    }
    return `${m}m`;
  }

  function classifyWorkout(title) {
    const t = String(title || "").toLowerCase();
    if (t.includes("race")) return "race";
    if (t.includes("long")) return "long";
    if (t.includes("threshold") || t.includes("tempo") || t.includes("interval") || t.includes("vo2") || t.includes("hill") || t.includes("track")) {
      return "quality";
    }
    return "easy";
  }

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add("hidden"), 2800);
  }

  function setSyncStatus(text, cls = "") {
    const pill = $("sync-pill");
    pill.textContent = text;
    pill.className = "sync-pill" + (cls ? ` ${cls}` : "");
  }

  async function api(path, { method = "GET", body = null } = {}) {
    const headers = { Accept: "application/json" };
    if (state.csrf) headers["X-Coach-Token"] = state.csrf;
    if (body !== null) headers["Content-Type"] = "application/json";
    const resp = await fetch(path, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || `Request failed (${resp.status})`);
    }
    return data;
  }

  /* ---- Theme ---- */
  function initTheme() {
    const saved = localStorage.getItem("ogc-theme") || "light";
    document.documentElement.setAttribute("data-theme", saved);
    $("theme-toggle").addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("ogc-theme", next);
    });
  }

  /* ---- Auth & Boot ---- */
  async function boot() {
    initTheme();
    bindEvents();
    try {
      const sess = await api("/api/session");
      state.csrf = sess.csrf_token || "";
      state.session = sess;
      if (sess.authenticated) {
        await enterApp();
      } else {
        showAuth();
      }
    } catch (err) {
      showAuth(err.message);
    }
  }

  function showAuth(errMsg = "") {
    $("app-shell").classList.add("hidden");
    $("auth-view").classList.remove("hidden");
    $("login-form").classList.remove("hidden");
    $("mfa-form").classList.add("hidden");
    const errEl = $("auth-error");
    if (errMsg) {
      errEl.textContent = errMsg;
      errEl.classList.remove("hidden");
    } else {
      errEl.classList.add("hidden");
    }
  }

  async function enterApp() {
    $("auth-view").classList.add("hidden");
    $("app-shell").classList.remove("hidden");
    setSyncStatus(state.session?.demo ? "Demo Mode" : "Saved to Garmin ✓", state.session?.demo ? "demo" : "");
    updateCoachBadge();

    const [prefs, profile] = await Promise.all([
      api("/api/preferences"),
      api("/api/profile").catch(() => null),
    ]);
    state.prefs = prefs;
    state.profile = profile;

    renderMetrics();
    renderPreferences();
    await loadCalendar();

    if (state.chatMessages.length === 0) {
      state.chatMessages.push({
        role: "assistant",
        content: "Hi! Ask me to build a training block, adjust your week, or add a run. Every suggestion is previewed before syncing to Garmin.",
      });
      renderChat();
    }
  }

  function updateCoachBadge() {
    const ai = state.session?.ai;
    const badge = $("coach-mode-badge");
    const status = $("ai-status-line");
    if (ai?.configured && !state.session?.demo) {
      badge.textContent = `${ai.provider} · ${ai.model}`;
      if (status) status.textContent = `Connected: ${ai.provider} (${ai.model}, key ${ai.key_hint})`;
    } else {
      badge.textContent = "Local no-AI mode";
      if (status) status.textContent = "Not configured (using local no-AI mode — paste a free Gemini key anytime)";
    }
  }

  /* ---- Metrics Strip ---- */
  function renderMetrics() {
    const a = state.profile?.athlete || {};
    const r = state.profile?.readiness || {};
    const h = state.profile?.history || {};
    const units = state.prefs?.units || "km";
    const factor = units === "mi" ? 0.621371 : 1;

    $("m-vo2").textContent = a.vo2max_running != null ? String(a.vo2max_running) : "—";
    $("m-readiness").textContent = r.score != null ? `${r.score} / 100` : "—";
    $("m-rhr").textContent = a.resting_hr != null ? `${a.resting_hr} bpm` : "—";
    $("m-vol").textContent = h.avg_weekly_run_km != null ? `${(h.avg_weekly_run_km * factor).toFixed(1)} ${units}` : "—";

    const todayIso = isoDate(new Date());
    const upcoming = (state.prefs?.races || []).filter((rc) => rc.date >= todayIso);
    const primary = upcoming.find((rc) => rc.priority === "A") || upcoming[0];
    if (primary) {
      const daysLeft = Math.max(0, Math.round((new Date(primary.date) - new Date(todayIso)) / 86400000));
      $("m-race").textContent = `${primary.name} · ${daysLeft}d`;
    } else {
      $("m-race").textContent = "Add a race →";
    }
  }

  /* ---- Calendar ---- */
  async function loadCalendar() {
    const y = state.cursor.getFullYear();
    const m = state.cursor.getMonth() + 1;
    setSyncStatus("Loading…", "syncing");
    try {
      // Load current month plus adjacent months when week/month spans boundary
      const prevD = new Date(y, m - 2, 1);
      const nextD = new Date(y, m, 1);
      const calls = [api(`/api/calendar?year=${y}&month=${m}`)];
      if (state.calMode === "week" || state.cursor.getDate() <= 7) {
        calls.push(api(`/api/calendar?year=${prevD.getFullYear()}&month=${prevD.getMonth() + 1}`).catch(() => ({ items: [] })));
      }
      if (state.calMode === "week" || state.cursor.getDate() >= 22) {
        calls.push(api(`/api/calendar?year=${nextD.getFullYear()}&month=${nextD.getMonth() + 1}`).catch(() => ({ items: [] })));
      }
      const results = await Promise.all(calls);
      const merged = [];
      const seen = new Set();
      for (const r of results) {
        for (const it of r.items || []) {
          const key = `${it.kind}:${it.id}:${it.date}`;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(it);
          }
        }
      }
      state.calItems = merged;
      renderCalendar();
      setSyncStatus(state.session?.demo ? "Demo Mode" : "Saved to Garmin ✓", state.session?.demo ? "demo" : "");
    } catch (err) {
      setSyncStatus("Sync error", "demo");
      toast(err.message);
    }
  }

  const LOCAL_TEMPLATES = [
    {
      kind: "easy",
      name: "Easy Aerobic + Strides",
      description: "Conversational run finished with 4x20s smooth strides.",
      type: "running",
      steps: [
        { stepName: "Easy Aerobic", stepDescription: "Conversational", endConditionType: "time", stepDuration: 2400, stepType: "interval", target: { type: "pace", value: [5.35, 5.75], unit: "min_per_km" } },
        {
          stepName: "4x Strides",
          stepType: "repeat",
          numberOfIterations: 4,
          steps: [
            { stepName: "Stride", stepDescription: "Smooth turnover", endConditionType: "time", stepDuration: 20, stepType: "interval", target: { type: "no target", value: null, unit: null } },
            { stepName: "Walk/Jog", stepDescription: "Full recovery", endConditionType: "time", stepDuration: 40, stepType: "recovery", target: { type: "no target", value: null, unit: null } },
          ],
        },
      ],
    },
    {
      kind: "quality",
      name: "Threshold Cruise 4x6m",
      description: "Controlled threshold reps with 60s float jogs.",
      type: "running",
      steps: [
        { stepName: "Warm-up", stepDescription: "Easy jog", endConditionType: "time", stepDuration: 600, stepType: "warmup", target: { type: "pace", value: [5.4, 5.8], unit: "min_per_km" } },
        {
          stepName: "4x6m Threshold",
          stepType: "repeat",
          numberOfIterations: 4,
          steps: [
            { stepName: "Threshold Rep", stepDescription: "Comfortably hard", endConditionType: "time", stepDuration: 360, stepType: "interval", target: { type: "pace", value: [4.35, 4.5], unit: "min_per_km" } },
            { stepName: "Jog Float", stepDescription: "60s easy", endConditionType: "time", stepDuration: 60, stepType: "recovery", target: { type: "no target", value: null, unit: null } },
          ],
        },
        { stepName: "Cool-down", stepDescription: "Easy jog", endConditionType: "time", stepDuration: 600, stepType: "cooldown", target: { type: "pace", value: [5.5, 5.9], unit: "min_per_km" } },
      ],
    },
    {
      kind: "quality",
      name: "VO2max 5x3m Intervals",
      description: "5K effort intervals with 2m easy jog recoveries.",
      type: "running",
      steps: [
        { stepName: "Warm-up", stepDescription: "Easy jog", endConditionType: "time", stepDuration: 600, stepType: "warmup", target: { type: "pace", value: [5.4, 5.8], unit: "min_per_km" } },
        {
          stepName: "5x3m VO2max",
          stepType: "repeat",
          numberOfIterations: 5,
          steps: [
            { stepName: "Interval Rep", stepDescription: "Strong steady drive", endConditionType: "time", stepDuration: 180, stepType: "interval", target: { type: "pace", value: [4.1, 4.3], unit: "min_per_km" } },
            { stepName: "Jog Recovery", stepDescription: "Drop HR smoothly", endConditionType: "time", stepDuration: 120, stepType: "recovery", target: { type: "no target", value: null, unit: null } },
          ],
        },
        { stepName: "Cool-down", stepDescription: "Easy jog", endConditionType: "time", stepDuration: 480, stepType: "cooldown", target: { type: "pace", value: [5.5, 5.9], unit: "min_per_km" } },
      ],
    },
    {
      kind: "long",
      name: "Progressive Long Run (95m)",
      description: "75m relaxed aerobic base + 20m steady marathon rhythm.",
      type: "running",
      steps: [
        { stepName: "Aerobic Base", stepDescription: "Conversational", endConditionType: "time", stepDuration: 4500, stepType: "interval", target: { type: "pace", value: [5.35, 5.75], unit: "min_per_km" } },
        { stepName: "Steady Finish", stepDescription: "Marathon rhythm", endConditionType: "time", stepDuration: 1200, stepType: "interval", target: { type: "pace", value: [4.7, 4.9], unit: "min_per_km" } },
      ],
    },
    {
      kind: "easy",
      name: "Recovery Shakeout (30m)",
      description: "Gentle flush run to promote recovery.",
      type: "running",
      steps: [
        { stepName: "Recovery Jog", stepDescription: "Strictly conversational", endConditionType: "time", stepDuration: 1800, stepType: "interval", target: { type: "no target", value: null, unit: null } },
      ],
    },
  ];

  function renderLocalTemplateShelf() {
    const shelf = $("local-template-shelf");
    if (!shelf) return;
    shelf.innerHTML = LOCAL_TEMPLATES.map(
      (t, idx) => `<div class="tpl-pill" draggable="true" data-ltpl="${idx}">
        <i class="dot dot-${t.kind}"></i>${esc(t.name)}
      </div>`
    ).join("");
    shelf.querySelectorAll(".tpl-pill").forEach((pill) => {
      pill.addEventListener("dragstart", (e) => {
        state.dragPayload = { kind: "template", template: LOCAL_TEMPLATES[Number(pill.dataset.ltpl)] };
        e.dataTransfer.effectAllowed = "copy";
      });
      pill.addEventListener("click", () => {
        openStructuredWorkoutDrawer({ mode: "add", defaultDate: isoDate(new Date()), initialWorkout: LOCAL_TEMPLATES[Number(pill.dataset.ltpl)] });
      });
    });
  }

  function renderCalendar() {
    renderLocalTemplateShelf();
    const grid = $("calendar-grid");
    const todayIso = isoDate(new Date());
    const y = state.cursor.getFullYear();
    const m = state.cursor.getMonth();

    const byDate = {};
    for (const it of state.calItems) {
      (byDate[it.date] ||= []).push(it);
    }

    // Index life overlays from saved preferences (races, travel, recurring commitments)
    const raceByDate = {};
    for (const r of state.prefs?.races || []) (raceByDate[r.date] ||= []).push(r);

    const travelForDate = (iso) =>
      (state.prefs?.travel_ranges || []).find((t) => iso >= t.start && iso <= (t.end || t.start));

    const commByDow = {};
    for (const c of state.prefs?.commitments || []) {
      for (const d of c.days || []) (commByDow[d] ||= []).push(c);
    }

    let dates = [];
    if (state.calMode === "week") {
      const dow = (state.cursor.getDay() + 6) % 7;
      const mon = new Date(y, m, state.cursor.getDate() - dow);
      for (let i = 0; i < 7; i++) {
        dates.push(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
      }
      const end = dates[6];
      $("cal-month-label").textContent =
        `${mon.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${end.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
    } else {
      const first = new Date(y, m, 1);
      const startOffset = (first.getDay() + 6) % 7;
      const start = new Date(y, m, 1 - startOffset);
      for (let i = 0; i < 42; i++) {
        dates.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
      }
      $("cal-month-label").textContent = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    }

    const units = state.prefs?.units || "km";
    const factor = units === "mi" ? 0.621371 : 1;

    // Visible range summary
    const visSet = new Set(dates.map(isoDate));
    const visItems = state.calItems.filter((it) => visSet.has(it.date));
    const schedCount = visItems.filter((it) => it.kind === "workout").length;
    const doneKm = visItems.filter((it) => it.kind === "activity").reduce((a, b) => a + (b.distanceKm || 0), 0);
    if ($("cal-summary")) {
      $("cal-summary").textContent = `${schedCount} scheduled · ${(doneKm * factor).toFixed(1)} ${units} logged`;
    }

    grid.innerHTML = dates
      .map((d) => {
        const iso = isoDate(d);
        const dowKey = DAYS[(d.getDay() + 6) % 7];
        const other = state.calMode === "month" && d.getMonth() !== m ? " other-month" : "";
        const isToday = iso === todayIso ? " today" : "";
        const wkClass = state.calMode === "week" ? " week-mode" : "";
        const travel = travelForDate(iso);
        const travelCls = travel ? " is-travel" : "";

        const lifeTags = [
          ...(raceByDate[iso] || []).map((r) => `<div class="cal-life-tag race-tag">🏁 [${esc(r.priority)}] ${esc(r.name)}</div>`),
          ...(travel ? [`<div class="cal-life-tag">✈ ${esc(travel.label)}</div>`] : []),
          ...(commByDow[dowKey] || []).slice(0, 1).map((c) => `<div class="cal-life-tag">${esc(c.label)}</div>`),
        ].join("");

        const dayItems = byDate[iso] || [];
        const chips = dayItems
          .map((it) => {
            if (it.kind === "activity") {
              const dist = it.distanceKm ? `${(it.distanceKm * factor).toFixed(1)} ${units}` : formatMin(it.durationSecs);
              const hr = it.avgHr ? ` · ${it.avgHr} bpm` : "";
              return `<div class="cal-chip activity" title="Completed: ${esc(it.title)}">
                <span class="cal-chip-title">✓ ${esc(it.title)}</span>
                <span class="cal-chip-meta mono">${esc(dist)}${esc(hr)}</span>
              </div>`;
            }
            const kindCls = classifyWorkout(it.title);
            const dur = formatMin(it.durationSecs);
            return `<div class="cal-chip ${kindCls}" draggable="true"
              data-sid="${esc(it.scheduleId)}" data-wid="${esc(it.workoutId)}" data-date="${esc(iso)}"
              title="${esc(it.title)}">
              <span class="cal-chip-title">${esc(it.title)}</span>
              ${dur ? `<span class="cal-chip-meta mono">${esc(dur)}</span>` : ""}
            </div>`;
          })
          .join("");

        return `<div class="cal-cell${other}${isToday}${wkClass}${travelCls}" data-date="${iso}">
          <div class="cal-cell-head">
            <span class="cal-day-num mono">${d.getDate()}</span>
            <button class="cal-add-mini" data-add-date="${iso}" title="Add run on ${iso}">+</button>
          </div>
          ${lifeTags}
          ${chips}
        </div>`;
      })
      .join("");

    // Bind drag & drop + click handlers
    grid.querySelectorAll(".cal-chip[draggable='true']").forEach((chip) => {
      chip.addEventListener("dragstart", (e) => {
        state.dragPayload = {
          kind: "move",
          scheduleId: chip.dataset.sid,
          workoutId: chip.dataset.wid,
          fromDate: chip.dataset.date,
        };
        e.dataTransfer.effectAllowed = "move";
      });
      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        openWorkoutDrawer(chip.dataset.sid, chip.dataset.wid, chip.dataset.date);
      });
    });

    grid.querySelectorAll(".cal-cell").forEach((cell) => {
      cell.addEventListener("dragover", (e) => {
        if (!state.dragPayload) return;
        e.preventDefault();
        cell.classList.add("drag-over");
      });
      cell.addEventListener("dragleave", () => cell.classList.remove("drag-over"));
      cell.addEventListener("drop", async (e) => {
        e.preventDefault();
        cell.classList.remove("drag-over");
        const drag = state.dragPayload;
        state.dragPayload = null;
        const toDate = cell.dataset.date;
        if (!drag || !toDate) return;
        if (drag.kind === "template") {
          const { kind: _k, ...clean } = JSON.parse(JSON.stringify(drag.template));
          setSyncStatus("Scheduling…", "syncing");
          try {
            await api("/api/schedule", { method: "POST", body: { date: toDate, workout: clean } });
            await loadCalendar();
            toast(`Scheduled ${clean.name} on ${toDate} ✓`);
          } catch (err) {
            toast(err.message);
          }
          return;
        }
        if (drag.fromDate === toDate) return;
        await moveWorkout(drag.scheduleId, drag.workoutId, toDate);
      });
    });

    grid.querySelectorAll(".cal-add-mini").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openAddWorkoutDrawer(btn.dataset.addDate);
      });
    });
  }

  async function moveWorkout(scheduleId, workoutId, toDate) {
    setSyncStatus("Saving…", "syncing");
    try {
      await api("/api/move", {
        method: "POST",
        body: { scheduleId, workoutId, to_date: toDate },
      });
      await loadCalendar();
      toast(`Moved to ${toDate} · Saved to Garmin ✓`);
    } catch (err) {
      setSyncStatus("Sync error", "demo");
      toast(err.message);
    }
  }

  /* ---- Full Structured Step-by-Step Workout Builder Drawer ---- */
  function openDrawer(title, html) {
    $("drawer-title").textContent = title;
    $("drawer-body").innerHTML = html;
    $("drawer-backdrop").classList.remove("hidden");
    $("workout-drawer").classList.remove("hidden");
  }

  function closeDrawer() {
    $("drawer-backdrop").classList.add("hidden");
    $("workout-drawer").classList.add("hidden");
  }

  function normalizeGarminSteps(detail, fallbackDurMin, fallbackName) {
    if (Array.isArray(detail?.steps) && detail.steps.length) {
      return JSON.parse(JSON.stringify(detail.steps));
    }
    const rawSteps = detail?.workoutSegments?.[0]?.workoutSteps;
    if (Array.isArray(rawSteps) && rawSteps.length) {
      const convert = (s) => {
        if (s.type === "RepeatGroupDTO" || s.stepType?.stepTypeKey === "repeat") {
          return {
            stepName: s.description || "Repeat",
            stepType: "repeat",
            numberOfIterations: s.numberOfIterations || 3,
            steps: (s.workoutSteps || []).map(convert),
          };
        }
        const stKey = s.stepType?.stepTypeKey || "interval";
        const isDist = s.endCondition?.conditionTypeKey === "distance";
        return {
          stepName: s.description || stKey,
          stepDescription: s.description || "",
          endConditionType: isDist ? "distance" : "time",
          ...(isDist
            ? { stepDistance: Math.max(0.1, Number(s.endConditionValue || 1000) / 1000), distanceUnit: "km" }
            : { stepDuration: Math.max(15, Number(s.endConditionValue || 600)) }),
          stepType: stKey,
          target: { type: "no target", value: null, unit: null },
        };
      };
      return rawSteps.map(convert);
    }
    return [
      {
        stepName: fallbackName || "Main Set",
        stepDescription: "Steady aerobic run",
        endConditionType: "time",
        stepDuration: Math.max(10, fallbackDurMin || 40) * 60,
        stepType: "interval",
        target: { type: "no target", value: null, unit: null },
      },
    ];
  }

  function openStructuredWorkoutDrawer({ mode, scheduleId = null, workoutId = null, defaultDate, initialWorkout }) {
    const draft = {
      date: defaultDate || isoDate(new Date()),
      workout: JSON.parse(JSON.stringify(initialWorkout)),
    };
    delete draft.workout.kind;

    const renderBody = () => {
      const w = draft.workout;
      const timelineSegs = [];
      for (const s of w.steps || []) {
        if (s.stepType === "repeat" && Array.isArray(s.steps)) {
          const n = Math.min(10, Math.max(1, Number(s.numberOfIterations) || 1));
          for (let i = 0; i < n; i++) {
            for (const sub of s.steps) {
              timelineSegs.push({ type: sub.stepType || "interval", weight: Math.max(15, Number(sub.stepDuration) || 90) });
            }
          }
        } else {
          timelineSegs.push({ type: s.stepType || "easy", weight: Math.max(30, Number(s.stepDuration) || 300) });
        }
      }
      const timelineHtml = timelineSegs
        .map((g) => `<div class="timeline-seg ${esc(g.type)}" style="flex:${g.weight} 1 0;"></div>`)
        .join("");

      const renderStep = (step, idx, pidx = null) => {
        const attr = pidx === null ? `data-idx="${idx}"` : `data-pidx="${pidx}" data-idx="${idx}"`;
        if (step.stepType === "repeat") {
          const nested = (step.steps || []).map((sub, si) => renderStep(sub, si, idx)).join("");
          return `<div class="step-item repeat-box">
            <div class="step-row-top">
              <strong style="font-size:12px;">Repeat Block</strong>
              <div style="display:flex;align-items:center;gap:6px;">
                <label style="font-size:11px;color:var(--muted);">Reps
                  <input type="number" min="1" max="30" value="${step.numberOfIterations || 4}" class="ls-reps" ${attr} style="width:52px;padding:3px 5px;font-size:12px;" />
                </label>
                <button type="button" class="btn btn-ghost btn-sm ls-rm" ${attr}>✕</button>
              </div>
            </div>
            <div class="step-nested">${nested}</div>
          </div>`;
        }
        const isDist = step.endConditionType === "distance";
        const val = isDist ? step.stepDistance || 1 : Math.round(((step.stepDuration || 300) / 60) * 10) / 10;
        const tType = step.target?.type || "no target";
        const tVal = Array.isArray(step.target?.value) ? `${step.target.value[0]}-${step.target.value[1]}` : step.target?.value ?? "";
        return `<div class="step-item">
          <div class="step-row-top">
            <select class="ls-type" ${attr} style="width:auto;padding:4px 6px;font-size:12px;">
              ${["warmup", "interval", "recovery", "rest", "cooldown"]
                .map((t) => `<option value="${t}"${t === step.stepType ? " selected" : ""}>${t}</option>`)
                .join("")}
            </select>
            <input type="text" class="ls-name" ${attr} value="${esc(step.stepName || "")}" placeholder="Step name" style="flex:1;padding:4px 7px;font-size:12px;" />
            <button type="button" class="btn btn-ghost btn-sm ls-rm" ${attr}>✕</button>
          </div>
          <div class="step-grid">
            <label class="field">
              <span>Amount</span>
              <input type="number" step="0.1" min="0.1" class="ls-val" ${attr} value="${val}" style="padding:4px 6px;font-size:12px;" />
            </label>
            <label class="field">
              <span>Unit</span>
              <select class="ls-unit" ${attr} style="padding:4px 5px;font-size:12px;">
                <option value="min"${!isDist ? " selected" : ""}>min</option>
                <option value="km"${isDist && step.distanceUnit === "km" ? " selected" : ""}>km</option>
                <option value="m"${isDist && step.distanceUnit === "m" ? " selected" : ""}>m</option>
                <option value="mile"${isDist && step.distanceUnit === "mile" ? " selected" : ""}>mi</option>
              </select>
            </label>
            <label class="field">
              <span>Target</span>
              <div style="display:flex;gap:3px;">
                <select class="ls-ttype" ${attr} style="padding:4px 3px;font-size:11px;">
                  <option value="no target"${tType === "no target" ? " selected" : ""}>None</option>
                  <option value="pace"${tType === "pace" ? " selected" : ""}>Pace</option>
                  <option value="heart rate"${tType === "heart rate" ? " selected" : ""}>HR</option>
                </select>
                ${tType !== "no target" ? `<input type="text" class="ls-tval" ${attr} value="${esc(tVal)}" placeholder="${tType === "pace" ? "4.4-4.6" : "140-155"}" style="padding:4px 5px;font-size:11px;" />` : ""}
              </div>
            </label>
          </div>
        </div>`;
      };

      openDrawer(
        mode === "edit" ? w.name || "Edit Workout" : "Build Workout",
        `<div class="stack-md">
          <div class="step-timeline">${timelineHtml}</div>
          <div class="form-grid-2">
            <label class="field">
              <span>Date</span>
              <input id="sb-date" type="date" value="${esc(draft.date)}" />
            </label>
            <label class="field">
              <span>Sport</span>
              <select id="sb-sport">
                ${["running", "cycling", "swimming", "cardio", "strength"]
                  .map((sp) => `<option value="${sp}"${sp === (w.type || "running") ? " selected" : ""}>${sp}</option>`)
                  .join("")}
              </select>
            </label>
          </div>
          <label class="field">
            <span>Workout Name</span>
            <input id="sb-name" type="text" value="${esc(w.name || "")}" />
          </label>
          <label class="field">
            <span>Coach Notes</span>
            <textarea id="sb-desc" rows="2">${esc(w.description || "")}</textarea>
          </label>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span style="font-size:12px;font-weight:600;color:var(--muted);">STEPS (${(w.steps || []).length})</span>
            <div style="display:flex;gap:6px;">
              <button type="button" id="sb-add-step" class="btn btn-secondary btn-sm">+ Step</button>
              <button type="button" id="sb-add-repeat" class="btn btn-secondary btn-sm">+ Repeat</button>
            </div>
          </div>
          <div id="sb-steps" class="steps-editor">${(w.steps || []).map((s, i) => renderStep(s, i)).join("")}</div>
          <div class="modal-actions">
            <button id="drawer-save-btn" class="btn btn-primary" style="flex:1">${mode === "edit" ? "Save to Garmin" : "Schedule on Garmin"}</button>
            ${mode === "edit" ? `<button id="drawer-del-btn" class="btn btn-danger">Remove</button>` : ""}
          </div>
        </div>`
      );

      const ref = (el) => {
        const i = Number(el.dataset.idx);
        return el.dataset.pidx !== undefined ? w.steps[Number(el.dataset.pidx)].steps[i] : w.steps[i];
      };

      $("sb-date").addEventListener("change", (e) => (draft.date = e.target.value));
      $("sb-sport").addEventListener("change", (e) => (w.type = e.target.value));
      $("sb-name").addEventListener("input", (e) => (w.name = e.target.value));
      $("sb-desc").addEventListener("input", (e) => (w.description = e.target.value));

      $("sb-add-step").addEventListener("click", () => {
        w.steps.push({ stepName: "Run Segment", stepDescription: "", endConditionType: "time", stepDuration: 600, stepType: "interval", target: { type: "no target", value: null, unit: null } });
        renderBody();
      });
      $("sb-add-repeat").addEventListener("click", () => {
        w.steps.push({
          stepName: "4x Intervals",
          stepType: "repeat",
          numberOfIterations: 4,
          steps: [
            { stepName: "Work Rep", stepDescription: "Strong effort", endConditionType: "time", stepDuration: 240, stepType: "interval", target: { type: "pace", value: [4.35, 4.55], unit: "min_per_km" } },
            { stepName: "Recovery Jog", stepDescription: "Easy float", endConditionType: "time", stepDuration: 90, stepType: "recovery", target: { type: "no target", value: null, unit: null } },
          ],
        });
        renderBody();
      });

      const stepsBox = $("sb-steps");
      stepsBox.querySelectorAll(".ls-type").forEach((el) => el.addEventListener("change", () => { ref(el).stepType = el.value; renderBody(); }));
      stepsBox.querySelectorAll(".ls-name").forEach((el) => el.addEventListener("input", () => { ref(el).stepName = el.value; }));
      stepsBox.querySelectorAll(".ls-reps").forEach((el) => el.addEventListener("change", () => { ref(el).numberOfIterations = Math.max(1, parseInt(el.value, 10) || 1); renderBody(); }));
      stepsBox.querySelectorAll(".ls-val, .ls-unit").forEach((el) =>
        el.addEventListener("change", () => {
          const box = el.closest(".step-item");
          const s = ref(el);
          const v = Math.max(0.1, parseFloat(box.querySelector(".ls-val").value) || 1);
          const u = box.querySelector(".ls-unit").value;
          if (u === "min") {
            s.endConditionType = "time";
            s.stepDuration = Math.round(v * 60);
            delete s.stepDistance;
            delete s.distanceUnit;
          } else {
            s.endConditionType = "distance";
            s.stepDistance = v;
            s.distanceUnit = u;
            delete s.stepDuration;
          }
          renderBody();
        })
      );
      stepsBox.querySelectorAll(".ls-ttype").forEach((el) =>
        el.addEventListener("change", () => {
          const s = ref(el);
          if (el.value === "no target") s.target = { type: "no target", value: null, unit: null };
          else if (el.value === "pace") s.target = { type: "pace", value: [4.5, 4.8], unit: "min_per_km" };
          else s.target = { type: "heart rate", value: [140, 155], unit: "bpm" };
          renderBody();
        })
      );
      stepsBox.querySelectorAll(".ls-tval").forEach((el) =>
        el.addEventListener("change", () => {
          const s = ref(el);
          const parts = el.value.split("-").map((x) => parseFloat(x.trim())).filter(Number.isFinite);
          if (parts.length >= 2) s.target.value = [parts[0], parts[1]];
          else if (parts.length === 1) s.target.value = parts[0];
        })
      );
      stepsBox.querySelectorAll(".ls-rm").forEach((el) =>
        el.addEventListener("click", () => {
          const i = Number(el.dataset.idx);
          if (el.dataset.pidx !== undefined) w.steps[Number(el.dataset.pidx)].steps.splice(i, 1);
          else w.steps.splice(i, 1);
          renderBody();
        })
      );

      $("drawer-save-btn").addEventListener("click", async () => {
        if (!w.steps.length) return toast("Add at least one step");
        setSyncStatus("Saving…", "syncing");
        try {
          if (mode === "edit") {
            await api(`/api/workout/${encodeURIComponent(workoutId)}`, { method: "PUT", body: { workout: w } });
            if (draft.date && draft.date !== defaultDate) {
              await api("/api/move", { method: "POST", body: { scheduleId, workoutId, to_date: draft.date } });
            }
          } else {
            await api("/api/schedule", { method: "POST", body: { date: draft.date, workout: w } });
          }
          closeDrawer();
          await loadCalendar();
          toast("Saved to Garmin ✓");
        } catch (err) {
          toast(err.message);
        }
      });

      if ($("drawer-del-btn")) {
        $("drawer-del-btn").addEventListener("click", async () => {
          setSyncStatus("Removing…", "syncing");
          try {
            await api(`/api/schedule/${encodeURIComponent(scheduleId)}`, { method: "DELETE" });
            closeDrawer();
            await loadCalendar();
            toast("Removed from calendar ✓");
          } catch (err) {
            toast(err.message);
          }
        });
      }
    };

    renderBody();
  }

  async function openWorkoutDrawer(scheduleId, workoutId, iso) {
    const item = state.calItems.find((x) => x.scheduleId === scheduleId || x.workoutId === workoutId);
    openDrawer(item?.title || "Workout", `<p class="muted">Loading workout details…</p>`);
    let detail = null;
    try {
      detail = await api(`/api/workout/${encodeURIComponent(workoutId)}`);
    } catch {
      detail = null;
    }

    const name = detail?.name || detail?.workoutName || item?.title || "Scheduled Run";
    const desc = detail?.description || item?.description || "";
    const durMin = Math.max(15, Math.round((item?.durationSecs || 2700) / 60));
    const workout = {
      name,
      description: desc,
      type: detail?.type || "running",
      steps: normalizeGarminSteps(detail, durMin, name),
    };
    openStructuredWorkoutDrawer({
      mode: "edit",
      scheduleId,
      workoutId,
      defaultDate: iso,
      initialWorkout: workout,
    });
  }

  function openAddWorkoutDrawer(defaultDate) {
    const mins = state.prefs?.easy_run?.typical_minutes || 45;
    openStructuredWorkoutDrawer({
      mode: "add",
      defaultDate: defaultDate || isoDate(new Date()),
      initialWorkout: {
        name: "Easy Aerobic Run",
        description: "Conversational aerobic run",
        type: "running",
        steps: [
          {
            stepName: "Easy Aerobic",
            stepDescription: "Conversational effort",
            endConditionType: "time",
            stepDuration: mins * 60,
            stepType: "interval",
            target: { type: "no target", value: null, unit: null },
          },
        ],
      },
    });
  }

  /* ---- Preferences UI ---- */
  function renderDayPills(containerId, selectedList, onToggle) {
    const selected = new Set(selectedList || []);
    const box = $(containerId);
    box.innerHTML = DAYS.map(
      (d) => `<button type="button" class="day-pill${selected.has(d) ? " active" : ""}" data-day="${d}">${DAY_LABELS[d]}</button>`
    ).join("");
    box.querySelectorAll(".day-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const d = btn.dataset.day;
        if (selected.has(d)) selected.delete(d);
        else selected.add(d);
        btn.classList.toggle("active");
        onToggle(DAYS.filter((k) => selected.has(k)));
      });
    });
  }

  function renderPreferences() {
    const p = state.prefs;
    if (!p) return;

    $("pref-max-sessions").value = p.max_sessions_per_week;
    $("val-max-sessions").textContent = p.max_sessions_per_week;
    $("pref-max-quality").value = p.max_quality_per_week;
    $("val-max-quality").textContent = p.max_quality_per_week;
    $("pref-no-b2b").checked = !!p.no_back_to_back_hard;

    renderDayPills("pref-quality-days", p.quality_days, (days) => (p.quality_days = days));
    renderDayPills("pref-long-days", p.long_run.preferred_days, (days) => (p.long_run.preferred_days = days));
    renderDayPills("pref-easy-days", p.easy_run.preferred_days, (days) => (p.easy_run.preferred_days = days));
    renderDayPills("new-comm-days", [...state.newCommDays], (days) => (state.newCommDays = new Set(days)));

    $("pref-day-caps").innerHTML = DAYS.map(
      (d) => `<div class="day-cap-box">
        <span>${DAY_LABELS[d]}</span>
        <input type="number" min="0" max="360" step="5" data-cap-day="${d}" value="${p.day_caps[d] ?? 0}" />
      </div>`
    ).join("");
    $("pref-day-caps").querySelectorAll("input").forEach((inp) => {
      inp.addEventListener("change", () => {
        p.day_caps[inp.dataset.capDay] = Math.max(0, parseInt(inp.value, 10) || 0);
      });
    });

    $("pref-long-max").value = p.long_run.max_minutes;
    $("val-long-max").textContent = `${p.long_run.max_minutes} min`;
    $("pref-long-terrain").value = p.long_run.terrain;

    $("pref-easy-mins").value = p.easy_run.typical_minutes;
    $("pref-easy-pace").value = p.easy_run.pace_cap_min_per_km ?? "";
    $("pref-easy-hr").value = p.easy_run.hr_cap_bpm ?? "";

    $("pref-units").value = p.units;
    $("pref-target-mode").value = p.target_mode;
    $("pref-philosophy").value = p.philosophy;
    $("pref-warmup").value = p.warmup_minutes;
    $("pref-cooldown").value = p.cooldown_minutes;
    $("pref-existing-policy").value = p.existing_workouts_policy;
    $("pref-notes").value = p.notes || "";

    renderCommitments();
    renderTravel();
    renderRaces();
    updateCoachBadge();
  }

  function renderCommitments() {
    const list = state.prefs.commitments || [];
    $("commitments-list").innerHTML = list.length
      ? list
          .map(
            (c, idx) => `<div class="item-row">
              <div><strong>${esc(c.label)}</strong> <span class="muted">· ${c.days.map((d) => DAY_LABELS[d]).join(", ")} (${esc(c.type)})</span></div>
              <button type="button" class="btn btn-ghost btn-sm" data-rm-comm="${idx}">Remove</button>
            </div>`
          )
          .join("")
      : `<p class="muted">No recurring commitments added yet.</p>`;
    $("commitments-list").querySelectorAll("[data-rm-comm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.prefs.commitments.splice(Number(btn.dataset.rmComm), 1);
        renderCommitments();
      });
    });
  }

  function renderTravel() {
    const list = state.prefs.travel_ranges || [];
    $("travel-list").innerHTML = list.length
      ? list
          .map(
            (t, idx) => `<div class="item-row">
              <div><strong>${esc(t.label)}</strong> <span class="mono muted">${esc(t.start)} → ${esc(t.end)}</span> <span class="muted">(${t.mode === "easy_only" ? "Easy only" : "Blocked"})</span></div>
              <button type="button" class="btn btn-ghost btn-sm" data-rm-travel="${idx}">Remove</button>
            </div>`
          )
          .join("")
      : `<p class="muted">No travel or blocked dates.</p>`;
    $("travel-list").querySelectorAll("[data-rm-travel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.prefs.travel_ranges.splice(Number(btn.dataset.rmTravel), 1);
        renderTravel();
      });
    });
  }

  function renderRaces() {
    const list = state.prefs.races || [];
    $("races-list").innerHTML = list.length
      ? list
          .map(
            (r, idx) => `<div class="item-row">
              <div><strong>[${esc(r.priority)}] ${esc(r.name)}</strong> <span class="mono muted">${esc(r.date)} · ${esc(r.distance.toUpperCase())}${r.goal_time ? ` · ${esc(r.goal_time)}` : ""}</span></div>
              <button type="button" class="btn btn-ghost btn-sm" data-rm-race="${idx}">Remove</button>
            </div>`
          )
          .join("")
      : `<p class="muted">No upcoming races added yet.</p>`;
    $("races-list").querySelectorAll("[data-rm-race]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.prefs.races.splice(Number(btn.dataset.rmRace), 1);
        renderRaces();
      });
    });
  }

  async function savePreferencesNow() {
    const p = state.prefs;
    p.onboarding_completed = true;
    p.max_sessions_per_week = Number($("pref-max-sessions").value);
    p.max_quality_per_week = Number($("pref-max-quality").value);
    p.no_back_to_back_hard = $("pref-no-b2b").checked;
    p.long_run.max_minutes = Number($("pref-long-max").value);
    p.long_run.terrain = $("pref-long-terrain").value;
    p.easy_run.typical_minutes = Number($("pref-easy-mins").value) || 45;
    p.easy_run.pace_cap_min_per_km = $("pref-easy-pace").value ? Number($("pref-easy-pace").value) : null;
    p.easy_run.hr_cap_bpm = $("pref-easy-hr").value ? Number($("pref-easy-hr").value) : null;
    p.units = $("pref-units").value;
    p.target_mode = $("pref-target-mode").value;
    p.philosophy = $("pref-philosophy").value;
    p.warmup_minutes = Number($("pref-warmup").value) || 10;
    p.cooldown_minutes = Number($("pref-cooldown").value) || 10;
    p.existing_workouts_policy = $("pref-existing-policy").value;
    p.notes = $("pref-notes").value.trim();

    state.prefs = await api("/api/preferences", { method: "PUT", body: p });
    renderMetrics();
    renderCalendar();
    toast("Preferences saved ✓");
  }

  /* ---- Build Plan Modal ---- */
  function openPlanModal() {
    const nextMon = new Date();
    const diff = (8 - nextMon.getDay()) % 7 || 7;
    nextMon.setDate(nextMon.getDate() + diff);
    $("plan-start").value = isoDate(nextMon);
    $("plan-preview-out").innerHTML = "";
    $("plan-apply-btn").classList.add("hidden");
    state.lastPlan = null;
    $("drawer-backdrop").classList.remove("hidden");
    $("plan-modal").classList.remove("hidden");
  }

  function closePlanModal() {
    $("drawer-backdrop").classList.add("hidden");
    $("plan-modal").classList.add("hidden");
  }

  /* ---- Coach Chat ---- */
  function renderChat() {
    const box = $("coach-messages");
    box.innerHTML = state.chatMessages
      .map((m, idx) => {
        let preview = "";
        const acts = m.actions;
        const count = acts ? (acts.add?.length || 0) + (acts.move?.length || 0) + (acts.remove?.length || 0) : 0;
        if (count > 0 && !m.applied) {
          const lines = [
            ...(acts.add || []).slice(0, 6).map((a) => `<li><strong>+ Add</strong> ${esc(a.date)} · ${esc(a.name || a.workout?.name)}</li>`),
            ...(acts.move || []).slice(0, 4).map((mv) => `<li><strong>→ Move</strong> ${esc(mv.title)} to ${esc(mv.to_date)}</li>`),
            ...(acts.remove || []).slice(0, 4).map((rm) => `<li><strong>− Remove</strong> ${esc(rm.title)} (${esc(rm.date)})</li>`),
          ];
          const extra = count > lines.length ? `<li>…and ${count - lines.length} more</li>` : "";
          preview = `<div class="action-preview">
            <strong>Proposed changes (${count})</strong>
            <ul>${lines.join("")}${extra}</ul>
            <div class="modal-actions">
              <button class="btn btn-primary btn-sm" data-apply-msg="${idx}">Apply to Garmin</button>
              <button class="btn btn-ghost btn-sm" data-dismiss-msg="${idx}">Dismiss</button>
            </div>
          </div>`;
        } else if (m.applied) {
          preview = `<div class="muted" style="margin-top:6px;font-size:12px;">✓ Synced to Garmin</div>`;
        }
        return `<div class="msg ${m.role}">${esc(m.content)}${preview}</div>`;
      })
      .join("");
    box.scrollTop = box.scrollHeight;

    box.querySelectorAll("[data-apply-msg]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const msg = state.chatMessages[Number(btn.dataset.applyMsg)];
        btn.disabled = true;
        setSyncStatus("Syncing…", "syncing");
        try {
          await api("/api/plan/apply", { method: "POST", body: { actions: msg.actions } });
          msg.applied = true;
          renderChat();
          await loadCalendar();
          toast("Applied to Garmin ✓");
        } catch (err) {
          btn.disabled = false;
          toast(err.message);
        }
      });
    });
    box.querySelectorAll("[data-dismiss-msg]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const msg = state.chatMessages[Number(btn.dataset.dismissMsg)];
        msg.actions = null;
        renderChat();
      });
    });
  }

  async function sendCoachMessage(text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    state.chatMessages.push({ role: "user", content: trimmed });
    renderChat();
    $("coach-input").value = "";
    $("coach-send").disabled = true;
    try {
      const payloadMsgs = state.chatMessages.map((m) => ({ role: m.role, content: m.content }));
      const res = await api("/api/coach", {
        method: "POST",
        body: { messages: payloadMsgs, calendar_items: state.calItems },
      });
      state.chatMessages.push({
        role: "assistant",
        content: res.reply,
        actions: res.actions,
      });
      renderChat();
    } catch (err) {
      state.chatMessages.push({ role: "assistant", content: `Sorry, I hit an error: ${err.message}` });
      renderChat();
    } finally {
      $("coach-send").disabled = false;
    }
  }

  /* ---- Event Bindings ---- */
  function bindEvents() {
    $("login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("auth-error").classList.add("hidden");
      $("login-submit").disabled = true;
      try {
        const res = await api("/api/login", {
          method: "POST",
          body: {
            email: $("login-email").value.trim(),
            password: $("login-password").value,
          },
        });
        if (res.status === "mfa_required") {
          state.mfaToken = res.mfa_token;
          $("login-form").classList.add("hidden");
          $("mfa-form").classList.remove("hidden");
          $("mfa-code").focus();
        } else {
          state.session = res.session;
          await enterApp();
        }
      } catch (err) {
        $("auth-error").textContent = err.message;
        $("auth-error").classList.remove("hidden");
      } finally {
        $("login-submit").disabled = false;
      }
    });

    $("mfa-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("auth-error").classList.add("hidden");
      $("mfa-submit").disabled = true;
      try {
        const res = await api("/api/login/mfa", {
          method: "POST",
          body: { mfa_token: state.mfaToken, code: $("mfa-code").value.trim() },
        });
        state.session = res.session;
        await enterApp();
      } catch (err) {
        $("auth-error").textContent = err.message;
        $("auth-error").classList.remove("hidden");
      } finally {
        $("mfa-submit").disabled = false;
      }
    });

    $("mfa-back").addEventListener("click", () => showAuth());

    $("try-demo-btn").addEventListener("click", async () => {
      const sess = await api("/api/demo", { method: "POST" });
      state.session = sess;
      await enterApp();
    });

    $("logout-btn").addEventListener("click", async () => {
      const sess = await api("/api/logout", { method: "POST" });
      state.session = sess;
      showAuth();
    });

    // Top nav tabs
    document.querySelectorAll(".nav-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        state.view = tab.dataset.view;
        document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t === tab));
        $("view-calendar").classList.toggle("hidden", state.view !== "calendar");
        $("view-preferences").classList.toggle("hidden", state.view !== "preferences");
      });
    });

    $("m-race-pill").addEventListener("click", () => {
      document.querySelector('.nav-tab[data-view="preferences"]').click();
      document.querySelector('.pref-tab[data-ptab="races"]').click();
    });

    // Calendar navigation
    $("cal-prev").addEventListener("click", () => {
      if (state.calMode === "week") state.cursor.setDate(state.cursor.getDate() - 7);
      else state.cursor.setMonth(state.cursor.getMonth() - 1);
      loadCalendar();
    });
    $("cal-next").addEventListener("click", () => {
      if (state.calMode === "week") state.cursor.setDate(state.cursor.getDate() + 7);
      else state.cursor.setMonth(state.cursor.getMonth() + 1);
      loadCalendar();
    });
    $("cal-today").addEventListener("click", () => {
      state.cursor = new Date();
      loadCalendar();
    });
    $("mode-month").addEventListener("click", () => {
      state.calMode = "month";
      $("mode-month").classList.add("active");
      $("mode-week").classList.remove("active");
      loadCalendar();
    });
    $("mode-week").addEventListener("click", () => {
      state.calMode = "week";
      $("mode-week").classList.add("active");
      $("mode-month").classList.remove("active");
      loadCalendar();
    });
    $("add-workout-btn").addEventListener("click", () => openAddWorkoutDrawer());

    // Drawer / Modal close
    $("drawer-close").addEventListener("click", closeDrawer);
    $("drawer-backdrop").addEventListener("click", () => {
      closeDrawer();
      closePlanModal();
    });

    // Preferences subtabs
    document.querySelectorAll(".pref-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        const key = tab.dataset.ptab;
        document.querySelectorAll(".pref-tab").forEach((t) => t.classList.toggle("active", t === tab));
        document.querySelectorAll(".pref-panel").forEach((p) => p.classList.toggle("hidden", p.dataset.panel !== key));
      });
    });

    $("pref-max-sessions").addEventListener("input", (e) => ($("val-max-sessions").textContent = e.target.value));
    $("pref-max-quality").addEventListener("input", (e) => ($("val-max-quality").textContent = e.target.value));
    $("pref-long-max").addEventListener("input", (e) => ($("val-long-max").textContent = `${e.target.value} min`));
    $("save-prefs-btn").addEventListener("click", () => savePreferencesNow().catch((e) => toast(e.message)));

    $("add-comm-btn").addEventListener("click", () => {
      const label = $("new-comm-label").value.trim();
      const days = DAYS.filter((d) => state.newCommDays.has(d));
      if (!label || !days.length) return toast("Add a label and pick at least one day");
      const type = $("new-comm-type").value;
      state.prefs.commitments.push({
        id: `c-${Date.now()}`,
        label,
        days,
        type,
        max_run_minutes: type === "time_limit" ? 30 : null,
      });
      $("new-comm-label").value = "";
      state.newCommDays.clear();
      renderDayPills("new-comm-days", [], (ds) => (state.newCommDays = new Set(ds)));
      renderCommitments();
    });

    $("add-travel-btn").addEventListener("click", () => {
      const start = $("new-travel-start").value;
      const end = $("new-travel-end").value || start;
      if (!start) return toast("Pick a start date");
      state.prefs.travel_ranges.push({
        id: `t-${Date.now()}`,
        label: $("new-travel-label").value.trim() || "Travel",
        start,
        end,
        mode: $("new-travel-mode").value,
      });
      $("new-travel-label").value = "";
      renderTravel();
    });

    $("add-race-btn").addEventListener("click", () => {
      const name = $("new-race-name").value.trim();
      const rdate = $("new-race-date").value;
      if (!name || !rdate) return toast("Add a race name and date");
      state.prefs.races.push({
        id: `r-${Date.now()}`,
        name,
        date: rdate,
        distance: $("new-race-dist").value,
        goal_time: $("new-race-goal").value.trim(),
        priority: $("new-race-prio").value,
      });
      $("new-race-name").value = "";
      $("new-race-goal").value = "";
      renderRaces();
    });

    $("save-ai-btn").addEventListener("click", async () => {
      const key = $("ai-key").value.trim();
      if (!key) return toast("Paste an API key first");
      try {
        const ai = await api("/api/ai/config", {
          method: "PUT",
          body: { provider: $("ai-provider").value, api_key: key },
        });
        state.session.ai = ai;
        $("ai-key").value = "";
        updateCoachBadge();
        toast("AI key saved locally (0600) ✓");
      } catch (err) {
        toast(err.message);
      }
    });

    $("clear-ai-btn").addEventListener("click", async () => {
      const ai = await api("/api/ai/config", { method: "DELETE" });
      state.session.ai = ai;
      updateCoachBadge();
      toast("AI key removed");
    });

    // Plan modal
    $("open-plan-btn").addEventListener("click", openPlanModal);
    $("plan-close").addEventListener("click", closePlanModal);
    $("plan-weeks").addEventListener("input", (e) => ($("plan-weeks-val").textContent = `${e.target.value} weeks`));
    $("plan-preview-btn").addEventListener("click", async () => {
      $("plan-preview-out").innerHTML = `<p class="muted">Building personalized block…</p>`;
      try {
        const block = await api("/api/plan/generate", {
          method: "POST",
          body: {
            weeks: Number($("plan-weeks").value),
            until_race: $("plan-until-race").checked,
            start_date: $("plan-start").value || undefined,
          },
        });
        state.lastPlan = block;
        const items = block.bulk_payload?.items || [];
        $("plan-preview-out").innerHTML =
          `<p class="muted"><strong>${items.length} workouts</strong> across ${block.weeks} weeks (${block.start_date} → ${block.end_date})</p>` +
          items
            .slice(0, 14)
            .map((it) => `<div class="step-row"><span class="mono muted">${esc(it.date)}</span><span>${esc(it.workout.name)}</span></div>`)
            .join("") +
          (items.length > 14 ? `<p class="muted">…and ${items.length - 14} more sessions</p>` : "");
        $("plan-apply-btn").classList.remove("hidden");
      } catch (err) {
        $("plan-preview-out").innerHTML = `<div class="alert-error">${esc(err.message)}</div>`;
      }
    });

    $("plan-apply-btn").addEventListener("click", async () => {
      if (!state.lastPlan) return;
      $("plan-apply-btn").disabled = true;
      setSyncStatus("Syncing plan…", "syncing");
      try {
        await api("/api/plan/apply", {
          method: "POST",
          body: { actions: { add: state.lastPlan.bulk_payload.items, move: [], remove: [] } },
        });
        closePlanModal();
        await loadCalendar();
        toast(`Synced ${state.lastPlan.total_workouts} workouts to Garmin ✓`);
      } catch (err) {
        toast(err.message);
      } finally {
        $("plan-apply-btn").disabled = false;
      }
    });

    // Coach drawer
    $("toggle-coach-btn").addEventListener("click", () => $("coach-pane").classList.toggle("hidden"));
    $("close-coach-btn").addEventListener("click", () => $("coach-pane").classList.add("hidden"));
    $("coach-form").addEventListener("submit", (e) => {
      e.preventDefault();
      sendCoachMessage($("coach-input").value);
    });
    document.querySelectorAll(".coach-chips .chip").forEach((chip) => {
      chip.addEventListener("click", () => sendCoachMessage(chip.dataset.prompt));
    });
  }

  boot();
})();
