"use strict";

const path = require("path");
const fs = require("fs");
const express = require("express");
const admin = require("firebase-admin");

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1";
const DOCS_DIR = path.join(__dirname, "docs");

// Initialize Firebase Admin SDK for verifying client ID tokens on protected API routes
let firebaseConfig = {};
try {
  firebaseConfig = JSON.parse(
    fs.readFileSync(path.join(__dirname, "firebase-applet-config.json"), "utf8")
  );
} catch {
  firebaseConfig = {};
}

if (!admin.apps.length && firebaseConfig.projectId) {
  admin.initializeApp({ projectId: firebaseConfig.projectId });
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
    const model = "gemini-2.5-flash";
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

app.post("/api/coach", requireFirebaseUser, async (req, res) => {
  try {
    const { messages = [], preferences = {}, provider = "gemini", apiKey = "" } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Please enter a message for your coach." });
    }
    if (!apiKey || typeof apiKey !== "string" || apiKey.trim().length < 8) {
      return res.status(400).json({ error: "Paste your Gemini, Claude, or OpenAI API key to chat with an AI coach, or use the built in planner." });
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const systemPrompt = [
      "You are an encouraging running coach inside Open Garmin Coach.",
      `Today is ${todayIso}.`,
      "Respect the athlete preferences below.",
      `PREFERENCES: ${JSON.stringify(preferences)}`,
      "Respond ONLY with valid JSON matching:",
      '{"reply":"2 to 3 sentence coaching response","add":[{"date":"YYYY-MM-DD","workout":{"name":"Title","description":"Note","type":"running","kind":"easy|quality|long","steps":[{"stepName":"Warmup","stepDescription":"Easy jog","endConditionType":"time","stepDuration":600,"stepType":"warmup","target":{"type":"no target","value":null,"unit":null}}]}}]}',
    ].join("\n");

    const raw = await callCoachProvider({
      provider: String(provider).toLowerCase(),
      apiKey: apiKey.trim(),
      systemPrompt,
      messages,
    });

    const cleaned = raw.replace(/```(?:json)?|```/g, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    const parsed = JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
    return res.json({
      reply: String(parsed.reply || "Here is a suggested workout for your calendar."),
      add: Array.isArray(parsed.add) ? parsed.add.slice(0, 14) : [],
    });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : "Coach request failed" });
  }
});

// Fallback routes for clean URLs
app.get("/workouts", (_req, res) => res.sendFile(path.join(DOCS_DIR, "workouts.html")));
app.get("/learn", (_req, res) => res.sendFile(path.join(DOCS_DIR, "learn.html")));
app.get("*", (_req, res) => res.sendFile(path.join(DOCS_DIR, "index.html")));

app.listen(PORT, HOST, () => {
  console.log(`Open Garmin Coach running at http://localhost:${PORT}`);
});
