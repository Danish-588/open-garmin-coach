"use strict";

const path = require("path");
const fs = require("fs");
const express = require("express");
const admin = require("firebase-admin");
const { getFirestore } = require("firebase-admin/firestore");
const garminBridge = require("./garmin-bridge");

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1";
const DOCS_DIR = path.join(__dirname, "docs");

// Per-user in-memory Garmin session cache keyed by verified Firebase UID
const garminSessions = new Map();
const pendingMfaMap = new Map();
const inFlightRestores = new Map();
const restoreCooldowns = new Map();

// Initialize Firebase Admin SDK for verifying client ID tokens & persisting per-user Garmin tokens in Firestore
let firebaseConfig = {};
try {
  firebaseConfig = JSON.parse(
    fs.readFileSync(path.join(__dirname, "firebase-applet-config.json"), "utf8")
  );
} catch {
  firebaseConfig = {};
}

let adminDb = null;
if (!admin.apps.length && firebaseConfig.projectId) {
  admin.initializeApp({ projectId: firebaseConfig.projectId });
}
if (admin.apps.length) {
  adminDb = firebaseConfig.firestoreDatabaseId
    ? getFirestore(admin.app(), firebaseConfig.firestoreDatabaseId)
    : getFirestore(admin.app());
}

async function persistGarminToken(uid, session) {
  if (!adminDb || !uid) return;
  const token = garminBridge.exportGarthToken(session);
  if (!token) return;
  try {
    await adminDb.collection("garmin_tokens").doc(uid).set({
      garthToken: token,
      updatedAt: Date.now(),
    });
  } catch (err) {
    console.warn("Could not persist Garmin token to Firestore:", err?.message || err);
  }
}

async function deletePersistedGarminToken(uid) {
  if (!adminDb || !uid) return;
  try {
    await adminDb.collection("garmin_tokens").doc(uid).delete();
  } catch {
    // ignore
  }
}

function attachSessionHooks(uid, session) {
  session.onTokenRefreshed = (s) => persistGarminToken(uid, s);
  return session;
}

async function getOrRestoreGarminSession(uid) {
  const cached = garminSessions.get(uid);
  if (cached) return cached;
  if (!adminDb || !uid) return null;
  if ((restoreCooldowns.get(uid) || 0) > Date.now()) return null;
  if (inFlightRestores.has(uid)) return inFlightRestores.get(uid);

  const task = (async () => {
    try {
      const snap = await adminDb.collection("garmin_tokens").doc(uid).get();
      if (!snap.exists) return null;
      const raw = snap.data()?.garthToken;
      if (!raw) return null;
      const tokens = await garminBridge.importGarthToken(raw);
      const session = attachSessionHooks(uid, {
        oauth1: tokens.oauth1,
        oauth2: tokens.oauth2,
        connectedAt: Date.now(),
      });
      if (tokens.refreshed) {
        await persistGarminToken(uid, session);
      }
      session.profile = await garminBridge.fetchGarminProfile(session);
      garminSessions.set(uid, session);
      restoreCooldowns.delete(uid);
      return session;
    } catch (err) {
      const msg = err?.message || String(err);
      console.warn("Could not restore persisted Garmin token:", msg);
      if (msg.includes("429")) {
        restoreCooldowns.set(uid, Date.now() + 30000);
      }
      return null;
    } finally {
      inFlightRestores.delete(uid);
    }
  })();

  inFlightRestores.set(uid, task);
  return task;
}

app.use(express.json({ limit: "1mb" }));

// Serve the unified Open Garmin Coach web app
app.use(
  express.static(DOCS_DIR, {
    extensions: ["html"],
    maxAge: "10m",
  })
);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "open-garmin-coach" });
});

async function requireFirebaseUser(req, res, next) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Sign in with Google to use the AI coach." });
  }
  const idToken = authHeader.slice(7).trim();
  try {
    req.user = await admin.auth().verifyIdToken(idToken);
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired sign in token. Please sign in again." });
  }
}

async function callCoachProvider({ provider, apiKey, systemPrompt, messages }) {
  if (provider === "gemini") {
    const model = "gemini-3.5-flash-lite";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const contents = messages.slice(-8).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: String(m.content || "") }],
    }));
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature: 0.4, responseMimeType: "application/json" },
      }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error?.message || `Gemini HTTP ${resp.status}`);
    return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  }

  if (provider === "anthropic") {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 2048,
        system: systemPrompt,
        messages: messages.slice(-8).map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: String(m.content || ""),
        })),
      }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error?.message || `Anthropic HTTP ${resp.status}`);
    return (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  }

  if (provider === "openai") {
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          ...messages.slice(-8).map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content || ""),
          })),
        ],
      }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error?.message || `OpenAI HTTP ${resp.status}`);
    return data.choices?.[0]?.message?.content || "";
  }

  throw new Error("Unsupported AI provider");
}

const COACH_MODELS = {
  gemini: "gemini-3.5-flash-lite",
  anthropic: "claude-sonnet-4-20250514",
  openai: "gpt-4o-mini",
};

function maskSecret(k) {
  const s = String(k || "").trim();
  if (s.length <= 10) return "••••";
  return `${s.slice(0, 6)}…${s.slice(-4)}`;
}

async function getSavedCoachKey(uid) {
  if (!adminDb || !uid) return null;
  try {
    const snap = await adminDb.collection("coach_keys").doc(uid).get();
    if (!snap.exists) return null;
    const d = snap.data();
    if (!d?.apiKey) return null;
    return { provider: d.provider || "gemini", apiKey: d.apiKey };
  } catch {
    return null;
  }
}

async function saveCoachKey(uid, provider, apiKey) {
  if (!adminDb || !uid || !apiKey) return;
  try {
    await adminDb.collection("coach_keys").doc(uid).set({
      provider: String(provider || "gemini").toLowerCase(),
      apiKey: String(apiKey).trim(),
      updatedAt: Date.now(),
    });
  } catch (err) {
    console.warn("Could not persist coach API key:", err?.message || err);
  }
}

app.get("/api/coach/key", requireFirebaseUser, async (req, res) => {
  const saved = await getSavedCoachKey(req.user.uid);
  if (!saved) return res.json({ configured: false });
  return res.json({
    configured: true,
    provider: saved.provider,
    masked: maskSecret(saved.apiKey),
    model: COACH_MODELS[saved.provider] || saved.provider,
  });
});

app.post("/api/coach/key", requireFirebaseUser, async (req, res) => {
  const { provider = "gemini", apiKey = "" } = req.body || {};
  const trimmed = String(apiKey || "").trim();
  if (trimmed.length < 12) {
    return res.status(400).json({ error: "API key looks too short. Paste your full key." });
  }
  const prov = String(provider || "gemini").toLowerCase();
  if (!COACH_MODELS[prov]) {
    return res.status(400).json({ error: "Unsupported AI provider." });
  }
  await saveCoachKey(req.user.uid, prov, trimmed);
  return res.json({
    configured: true,
    provider: prov,
    masked: maskSecret(trimmed),
    model: COACH_MODELS[prov],
  });
});

app.delete("/api/coach/key", requireFirebaseUser, async (req, res) => {
  if (adminDb && req.user?.uid) {
    try {
      await adminDb.collection("coach_keys").doc(req.user.uid).delete();
    } catch {
      // ignore
    }
  }
  return res.json({ ok: true });
});

app.post("/api/coach", requireFirebaseUser, async (req, res) => {
  try {
    const {
      messages = [],
      preferences = null,
      zones = null,
      upcomingRuns = [],
      garminProfile = null,
      provider = "gemini",
      apiKey = "",
    } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Please enter a message for your coach." });
    }

    let prov = String(provider || "gemini").toLowerCase();
    let effectiveKey = String(apiKey || "").trim();
    if (effectiveKey.length >= 12) {
      await saveCoachKey(req.user.uid, prov, effectiveKey);
    } else {
      const saved = await getSavedCoachKey(req.user.uid);
      if (saved?.apiKey) {
        effectiveKey = saved.apiKey;
        prov = saved.provider || prov;
      }
    }
    if (!effectiveKey || effectiveKey.length < 8) {
      return res.status(400).json({ error: "Paste your Gemini, Claude, or OpenAI API key to chat with an AI coach, or use the built in planner." });
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const promptLines = [
      "You are an encouraging running coach inside Open Garmin Coach.",
      `Today is ${todayIso}.`,
      "When the athlete asks to add, build, or adjust workouts, return structured Garmin-ready workouts in the 'add' array so they can add them to their calendar in one click. If they are just asking a question, return an empty 'add' array.",
    ];
    if (preferences) promptLines.push(`ATHLETE_PREFERENCES: ${JSON.stringify(preferences)}`);
    if (zones) promptLines.push(`PACE_ZONES: ${JSON.stringify(zones)}`);
    if (Array.isArray(upcomingRuns) && upcomingRuns.length) {
      promptLines.push(`UPCOMING_CALENDAR: ${JSON.stringify(upcomingRuns.slice(0, 14))}`);
    }
    if (garminProfile) promptLines.push(`GARMIN_STATS: ${JSON.stringify(garminProfile)}`);
    promptLines.push(
      "Respond ONLY with valid JSON matching:",
      '{"reply":"2 to 3 sentence coaching response","add":[{"date":"YYYY-MM-DD","workout":{"name":"Title","description":"Note","type":"running","kind":"easy|quality|long","steps":[{"stepName":"Warmup","stepDescription":"Easy jog","endConditionType":"time","stepDuration":600,"stepType":"warmup","target":{"type":"no target","value":null,"unit":null}}]}}]}'
    );
    const systemPrompt = promptLines.join("\n");

    const raw = await callCoachProvider({
      provider: prov,
      apiKey: effectiveKey,
      systemPrompt,
      messages,
    });

    const cleaned = raw.replace(/```(?:json)?|```/g, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    const parsed = JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
    return res.json({
      reply: String(parsed.reply || "Here is a suggested workout for your calendar."),
      add: Array.isArray(parsed.add) ? parsed.add.slice(0, 28) : [],
      model: COACH_MODELS[prov] || prov,
    });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : "Coach request failed" });
  }
});

// ---------------- Garmin Connect API Routes (scoped per verified Firebase UID) ----------------

app.get("/api/garmin/status", requireFirebaseUser, async (req, res) => {
  const sess = await getOrRestoreGarminSession(req.user.uid);
  if (!sess) return res.json({ connected: false, profile: null });
  return res.json({
    connected: true,
    profile: sess.profile || null,
    hasToken: true,
  });
});

app.get("/api/garmin/export-token", requireFirebaseUser, async (req, res) => {
  const sess = await getOrRestoreGarminSession(req.user.uid);
  if (!sess) return res.status(401).json({ error: "Connect Garmin first." });
  return res.json({ garthToken: garminBridge.exportGarthToken(sess) });
});

app.post("/api/garmin/login", requireFirebaseUser, async (req, res) => {
  try {
    const { email = "", password = "", domain = "garmin.com" } = req.body || {};
    if (!email.trim() || !password) {
      return res.status(400).json({ error: "Enter both your Garmin Connect email and password." });
    }
    const allowedDomain = domain === "garmin.cn" ? "garmin.cn" : "garmin.com";
    const result = await garminBridge.startGarminLogin(email.trim(), password, allowedDomain);
    if (result.status === "needs_mfa") {
      pendingMfaMap.set(req.user.uid, result.pendingMfa);
      return res.json({ status: "needs_mfa" });
    }
    const session = { ...result.tokens, connectedAt: Date.now() };
    session.profile = await garminBridge.fetchGarminProfile(session);
    garminSessions.set(req.user.uid, session);
    pendingMfaMap.delete(req.user.uid);
    await persistGarminToken(req.user.uid, session);
    return res.json({ status: "connected", profile: session.profile });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Garmin sign in failed." });
  }
});

app.post("/api/garmin/mfa", requireFirebaseUser, async (req, res) => {
  try {
    const pending = pendingMfaMap.get(req.user.uid);
    if (!pending || Date.now() - pending.createdAt > 5 * 60 * 1000) {
      pendingMfaMap.delete(req.user.uid);
      return res.status(400).json({ error: "MFA challenge expired. Please sign in again." });
    }
    const code = String(req.body?.code || "").trim();
    if (!code) return res.status(400).json({ error: "Enter the 6 digit verification code from Garmin." });
    const result = await garminBridge.completeGarminMfa(pending, code);
    const session = { ...result.tokens, connectedAt: Date.now() };
    session.profile = await garminBridge.fetchGarminProfile(session);
    garminSessions.set(req.user.uid, session);
    pendingMfaMap.delete(req.user.uid);
    await persistGarminToken(req.user.uid, session);
    return res.json({ status: "connected", profile: session.profile });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "MFA verification failed." });
  }
});

app.post("/api/garmin/import-token", requireFirebaseUser, async (req, res) => {
  try {
    const rawToken = String(req.body?.token || "").trim();
    if (!rawToken) return res.status(400).json({ error: "Paste your GARTH_TOKEN string first." });
    restoreCooldowns.delete(req.user.uid);
    const tokens = await garminBridge.importGarthToken(rawToken);
    const session = attachSessionHooks(req.user.uid, {
      oauth1: tokens.oauth1,
      oauth2: tokens.oauth2,
      connectedAt: Date.now(),
    });
    session.profile = await garminBridge.fetchGarminProfile(session);
    garminSessions.set(req.user.uid, session);
    pendingMfaMap.delete(req.user.uid);
    await persistGarminToken(req.user.uid, session);
    return res.json({ status: "connected", profile: session.profile });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Could not import Garmin token." });
  }
});

app.post("/api/garmin/disconnect", requireFirebaseUser, async (req, res) => {
  garminSessions.delete(req.user.uid);
  pendingMfaMap.delete(req.user.uid);
  restoreCooldowns.delete(req.user.uid);
  await deletePersistedGarminToken(req.user.uid);
  return res.json({ ok: true });
});

app.get("/api/garmin/calendar", requireFirebaseUser, async (req, res) => {
  try {
    const sess = await getOrRestoreGarminSession(req.user.uid);
    if (!sess) return res.status(401).json({ error: "Connect Garmin first to load your Garmin calendar." });
    const now = new Date();
    const year = Math.max(2015, Math.min(2035, Number(req.query.year) || now.getFullYear()));
    const month = Math.max(0, Math.min(11, Number(req.query.month ?? now.getMonth())));
    const items = await garminBridge.fetchGarminCalendar(sess, year, month);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : "Could not load Garmin calendar." });
  }
});

app.get("/api/garmin/workout/:workoutId", requireFirebaseUser, async (req, res) => {
  try {
    const sess = await getOrRestoreGarminSession(req.user.uid);
    if (!sess) return res.status(401).json({ error: "Connect Garmin first to edit Garmin workouts." });
    const workout = await garminBridge.fetchGarminWorkout(sess, req.params.workoutId);
    return res.json({ workout });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : "Could not load Garmin workout." });
  }
});

app.get("/api/garmin/activity/:activityId", requireFirebaseUser, async (req, res) => {
  try {
    const sess = await getOrRestoreGarminSession(req.user.uid);
    if (!sess) return res.status(401).json({ error: "Connect Garmin first to view activity details." });
    const activity = await garminBridge.fetchGarminActivity(sess, req.params.activityId);
    return res.json({ activity });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : "Could not load Garmin activity." });
  }
});

app.post("/api/garmin/push", requireFirebaseUser, async (req, res) => {
  try {
    const sess = await getOrRestoreGarminSession(req.user.uid);
    if (!sess) return res.status(401).json({ error: "Connect Garmin first to send workouts to your watch." });
    const { workout, date = null } = req.body || {};
    if (!workout || !Array.isArray(workout.steps) || workout.steps.length === 0) {
      return res.status(400).json({ error: "Workout must include at least one step." });
    }
    const result = await garminBridge.pushAndScheduleWorkout(sess, workout, date);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : "Could not push workout to Garmin." });
  }
});

app.delete("/api/garmin/schedule/:scheduleId", requireFirebaseUser, async (req, res) => {
  try {
    const sess = await getOrRestoreGarminSession(req.user.uid);
    if (!sess) return res.status(401).json({ error: "Connect Garmin first." });
    const result = await garminBridge.unscheduleGarminWorkout(sess, req.params.scheduleId);
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : "Could not unschedule Garmin workout." });
  }
});

// Fallback routes for clean URLs
app.get("/workouts", (_req, res) => res.sendFile(path.join(DOCS_DIR, "workouts.html")));
app.get("/learn", (_req, res) => res.sendFile(path.join(DOCS_DIR, "learn.html")));
app.get("*", (_req, res) => res.sendFile(path.join(DOCS_DIR, "index.html")));

app.listen(PORT, HOST, () => {
  console.log(`Open Garmin Coach running at http://localhost:${PORT}`);
});
