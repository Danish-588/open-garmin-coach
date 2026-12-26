"use strict";

/**
 * Pure Node.js Garmin Connect SSO + OAuth1/OAuth2 + API bridge for Open Garmin Coach.
 * Zero external dependencies (uses Node 22 built-in fetch + crypto).
 * Supports:
 *  - Garmin Connect email/password login with automatic MFA challenge handling
 *  - Direct GARTH_TOKEN import (base64-encoded [oauth1, oauth2] JSON)
 *  - Automatic OAuth2 token refresh using OAuth1 token
 *  - Athlete profile (display name, VO2max, resting HR, recent runs)
 *  - Live Garmin Connect calendar (completed activities + scheduled workouts)
 *  - Creating & scheduling structured workouts straight to Garmin Connect
 */

const crypto = require("crypto");

const OAUTH_CONSUMER_URL = "https://thegarth.s3.amazonaws.com/oauth_consumer.json";
const MOBILE_UA = "com.garmin.android.apps.connectmobile";
const CSRF_RE = /name="_csrf"\s+value="(.+?)"/;
const TITLE_RE = /<title>(.+?)<\/title>/i;
const TICKET_RE = /embed\?ticket=([^"']+)/;

let cachedConsumer = null;

async function getOAuthConsumer() {
  if (cachedConsumer) return cachedConsumer;
  const resp = await fetch(OAUTH_CONSUMER_URL);
  if (!resp.ok) throw new Error("Could not load Garmin OAuth consumer config.");
  cachedConsumer = await resp.json();
  return cachedConsumer;
}

function pctEncode(str) {
  return encodeURIComponent(String(str)).replace(/[!'()*]/g, (c) =>
    "%" + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

function buildOAuth1Header({
  method,
  url,
  consumerKey,
  consumerSecret,
  token = "",
  tokenSecret = "",
  extraParams = {},
}) {
  const parsed = new URL(url);
  const baseUrl = `${parsed.origin}${parsed.pathname}`;
  const oauthParams = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_version: "1.0",
  };
  if (token) oauthParams.oauth_token = token;

  const sigParams = [];
  for (const [k, v] of parsed.searchParams.entries()) {
    sigParams.push([pctEncode(k), pctEncode(v)]);
  }
  for (const [k, v] of Object.entries(extraParams)) {
    sigParams.push([pctEncode(k), pctEncode(v)]);
  }
  for (const [k, v] of Object.entries(oauthParams)) {
    sigParams.push([pctEncode(k), pctEncode(v)]);
  }
  sigParams.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));

  const paramString = sigParams.map(([k, v]) => `${k}=${v}`).join("&");
  const baseString = `${method.toUpperCase()}&${pctEncode(baseUrl)}&${pctEncode(paramString)}`;
  const signingKey = `${pctEncode(consumerSecret)}&${pctEncode(tokenSecret)}`;
  const signature = crypto.createHmac("sha1", signingKey).update(baseString).digest("base64");

  oauthParams.oauth_signature = signature;
  const headerVal = Object.keys(oauthParams)
    .sort()
    .map((k) => `${pctEncode(k)}="${pctEncode(oauthParams[k])}"`)
    .join(", ");
  return `OAuth ${headerVal}`;
}

class CookieJar {
  constructor() {
    this.map = new Map();
  }
  ingest(resp) {
    const setCookies = typeof resp.headers.getSetCookie === "function" ? resp.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const pair = raw.split(";")[0];
      const eq = pair.indexOf("=");
      if (eq > 0) {
        const name = pair.slice(0, eq).trim();
        const val = pair.slice(eq + 1).trim();
        this.map.set(name, val);
      }
    }
  }
  header() {
    return Array.from(this.map.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
}

async function ssoFetch(jar, url, { method = "GET", referer = null, form = null } = {}) {
  const headers = {
    "User-Agent": MOBILE_UA,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  };
  const cookie = jar.header();
  if (cookie) headers.Cookie = cookie;
  if (referer) headers.Referer = referer;
  let body = undefined;
  if (form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(form).toString();
  }
  const resp = await fetch(url, { method, headers, body, redirect: "manual" });
  jar.ingest(resp);

  // Follow redirects manually so cookies are preserved across hops
  if (resp.status >= 300 && resp.status < 400 && resp.headers.get("location")) {
    const nextUrl = new URL(resp.headers.get("location"), url).toString();
    return ssoFetch(jar, nextUrl, { method: "GET", referer: url });
  }
  const text = await resp.text();
  return { status: resp.status, url, text };
}

async function exchangeTicketForTokens(ticket, domain = "garmin.com") {
  const consumer = await getOAuthConsumer();
  const loginUrl = `https://sso.${domain}/sso/embed`;
  const preauthUrl =
    `https://connectapi.${domain}/oauth-service/oauth/preauthorized` +
    `?ticket=${encodeURIComponent(ticket)}&login-url=${encodeURIComponent(loginUrl)}&accepts-mfa-tokens=true`;

  const oauth1Auth = buildOAuth1Header({
    method: "GET",
    url: preauthUrl,
    consumerKey: consumer.consumer_key,
    consumerSecret: consumer.consumer_secret,
  });

  const r1 = await fetch(preauthUrl, {
    method: "GET",
    headers: { "User-Agent": MOBILE_UA, Authorization: oauth1Auth },
  });
  const t1 = await r1.text();
  if (!r1.ok) throw new Error(`Garmin OAuth1 exchange failed (HTTP ${r1.status}).`);
  const parsed = new URLSearchParams(t1);
  const oauth1 = {
    oauth_token: parsed.get("oauth_token") || "",
    oauth_token_secret: parsed.get("oauth_token_secret") || "",
    mfa_token: parsed.get("mfa_token") || null,
    mfa_expiration_timestamp: parsed.get("mfa_expiration_timestamp") || null,
    domain,
  };
  if (!oauth1.oauth_token || !oauth1.oauth_token_secret) {
    throw new Error("Garmin did not return a valid OAuth1 token.");
  }

  const oauth2 = await exchangeOAuth1ForOAuth2(oauth1);
  return { oauth1, oauth2 };
}

async function exchangeOAuth1ForOAuth2(oauth1, attempt = 1) {
  const consumer = await getOAuthConsumer();
  const domain = oauth1.domain || "garmin.com";
  const url = `https://connectapi.${domain}/oauth-service/oauth/exchange/user/2.0`;
  const extraParams = oauth1.mfa_token ? { mfa_token: oauth1.mfa_token } : {};
  const authHeader = buildOAuth1Header({
    method: "POST",
    url,
    consumerKey: consumer.consumer_key,
    consumerSecret: consumer.consumer_secret,
    token: oauth1.oauth_token,
    tokenSecret: oauth1.oauth_token_secret,
    extraParams,
  });

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "User-Agent": MOBILE_UA,
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: authHeader,
    },
    body: new URLSearchParams(extraParams).toString(),
  });
  if (resp.status === 429 && attempt < 2) {
    await new Promise((r) => setTimeout(r, 1500 + Math.floor(Math.random() * 600)));
    return exchangeOAuth1ForOAuth2(oauth1, attempt + 1);
  }
  if (resp.status === 429) {
    throw new Error(
      "Garmin temporarily rate-limited cloud token refresh (HTTP 429). Wait 2 minutes or paste a fresh token from open-garmin-coach login --export-token."
    );
  }
  if (!resp.ok) throw new Error(`Garmin OAuth2 exchange failed (HTTP ${resp.status}).`);
  const token = await resp.json();
  const now = Math.floor(Date.now() / 1000);
  token.expires_at = now + Number(token.expires_in || 3600);
  token.refresh_token_expires_at = now + Number(token.refresh_token_expires_in || 86400);
  return token;
}

async function startGarminLogin(email, password, domain = "garmin.com") {
  const jar = new CookieJar();
  const sso = `https://sso.${domain}/sso`;
  const ssoEmbed = `${sso}/embed`;
  const embedParams = new URLSearchParams({
    id: "gauth-widget",
    embedWidget: "true",
    gauthHost: sso,
  });
  const signinParams = new URLSearchParams({
    id: "gauth-widget",
    embedWidget: "true",
    gauthHost: ssoEmbed,
    service: ssoEmbed,
    source: ssoEmbed,
    redirectAfterAccountLoginUrl: ssoEmbed,
    redirectAfterAccountCreationUrl: ssoEmbed,
  });

  const embedUrl = `${sso}/embed?${embedParams.toString()}`;
  const signinUrl = `${sso}/signin?${signinParams.toString()}`;

  const r0 = await ssoFetch(jar, embedUrl);
  if (r0.status === 429 || r0.status === 403) {
    throw new Error(
      "Garmin temporarily rate-limited direct cloud sign in. Use the Session Token tab to paste a token from open-garmin-coach login --export-token."
    );
  }

  const r1 = await ssoFetch(jar, signinUrl, { referer: embedUrl });
  const csrfMatch = CSRF_RE.exec(r1.text);
  if (!csrfMatch) {
    throw new Error(
      "Garmin SSO did not return a sign in form (likely Cloudflare protection). Try the Session Token tab."
    );
  }

  const r2 = await ssoFetch(jar, signinUrl, {
    method: "POST",
    referer: signinUrl,
    form: {
      username: email,
      password,
      embed: "true",
      _csrf: csrfMatch[1],
    },
  });

  const title = (TITLE_RE.exec(r2.text)?.[1] || "").trim();
  if (title.includes("MFA")) {
    const mfaCsrf = CSRF_RE.exec(r2.text)?.[1];
    if (!mfaCsrf) throw new Error("Garmin requested MFA, but could not parse the verification form.");
    return {
      status: "needs_mfa",
      pendingMfa: {
        jar,
        domain,
        signinParams: signinParams.toString(),
        csrf: mfaCsrf,
        referer: r2.url,
        createdAt: Date.now(),
      },
    };
  }

  if (title !== "Success") {
    throw new Error("Invalid Garmin email or password, or Garmin blocked the login attempt.");
  }

  const ticketMatch = TICKET_RE.exec(r2.text);
  if (!ticketMatch) throw new Error("Could not extract Garmin login ticket.");
  const tokens = await exchangeTicketForTokens(ticketMatch[1], domain);
  return { status: "connected", tokens };
}

async function completeGarminMfa(pendingMfa, mfaCode) {
  const { jar, domain, signinParams, csrf, referer } = pendingMfa;
  const sso = `https://sso.${domain}/sso`;
  const mfaUrl = `${sso}/verifyMFA/loginEnterMfaCode?${signinParams}`;
  const res = await ssoFetch(jar, mfaUrl, {
    method: "POST",
    referer,
    form: {
      "mfa-code": String(mfaCode || "").trim(),
      embed: "true",
      _csrf: csrf,
      fromPage: "setupEnterMfaCode",
    },
  });
  const title = (TITLE_RE.exec(res.text)?.[1] || "").trim();
  if (title !== "Success") {
    throw new Error("Invalid or expired MFA code. Please try again.");
  }
  const ticketMatch = TICKET_RE.exec(res.text);
  if (!ticketMatch) throw new Error("Could not extract Garmin ticket after MFA.");
  const tokens = await exchangeTicketForTokens(ticketMatch[1], domain);
  return { status: "connected", tokens };
}

async function importGarthToken(rawToken) {
  let decoded;
  try {
    const trimmed = String(rawToken || "").trim();
    const jsonStr = trimmed.startsWith("[")
      ? trimmed
      : Buffer.from(trimmed, "base64").toString("utf8");
    decoded = JSON.parse(jsonStr);
  } catch {
    throw new Error("Invalid GARTH_TOKEN format. Paste the full base64 token from open-garmin-coach login --export-token.");
  }

  if (!Array.isArray(decoded) || decoded.length < 2 || !decoded[0]?.oauth_token) {
    throw new Error("Token is missing Garmin OAuth credentials.");
  }
  const oauth1 = decoded[0];
  let oauth2 = decoded[1];
  let refreshed = false;
  const now = Math.floor(Date.now() / 1000);
  if (!oauth2?.access_token || !oauth2?.expires_at || oauth2.expires_at < now + 60) {
    oauth2 = await exchangeOAuth1ForOAuth2(oauth1);
    refreshed = true;
  }
  return { oauth1, oauth2, refreshed };
}

async function ensureFreshOAuth2(session) {
  const now = Math.floor(Date.now() / 1000);
  if (session.oauth2?.access_token && (session.oauth2.expires_at || 0) >= now + 60) {
    return session.oauth2.access_token;
  }
  if (!session._refreshPromise) {
    session._refreshPromise = exchangeOAuth1ForOAuth2(session.oauth1)
      .then(async (fresh) => {
        session.oauth2 = fresh;
        if (typeof session.onTokenRefreshed === "function") {
          try {
            await session.onTokenRefreshed(session);
          } catch {
            // non-fatal
          }
        }
        return fresh.access_token;
      })
      .finally(() => {
        session._refreshPromise = null;
      });
  }
  return session._refreshPromise;
}

async function garminApi(session, apiPath, { method = "GET", body = null } = {}) {
  const token = await ensureFreshOAuth2(session);
  const domain = session.oauth1?.domain || "garmin.com";
  const url = `https://connectapi.${domain}${apiPath}`;
  const headers = {
    "User-Agent": MOBILE_UA,
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    "DI-Backend": `connectapi.${domain}`,
  };
  if (body !== null) headers["Content-Type"] = "application/json";
  const resp = await fetch(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  if (resp.status === 204) return null;
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`Garmin API ${method} ${apiPath} failed (HTTP ${resp.status}): ${text.slice(0, 160)}`);
  }
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

async function fetchGarminProfile(session) {
  const today = new Date().toISOString().slice(0, 10);
  const profile = { displayName: "Garmin Athlete", vo2max: null, restingHr: null, recentRuns: 0, weeklyKm: 0 };

  try {
    const social = await garminApi(session, "/userprofile-service/socialProfile");
    if (social) {
      profile.displayName = social.fullName || social.displayName || profile.displayName;
      profile.userName = social.displayName || null;
      profile.avatarUrl = social.profileImageUrlMedium || social.profileImageUrlSmall || null;
    }
  } catch {
    // non-fatal
  }

  try {
    const maxmet = await garminApi(session, `/metrics-service/metrics/maxmet/latest/${today}`);
    const entry = Array.isArray(maxmet) ? maxmet[0] : maxmet;
    const vo2 = entry?.generic?.vo2MaxPreciseValue || entry?.generic?.vo2MaxValue || entry?.running?.vo2MaxValue;
    if (vo2) profile.vo2max = Math.round(Number(vo2) * 10) / 10;
  } catch {
    // non-fatal
  }

  try {
    if (profile.userName) {
      const summary = await garminApi(
        session,
        `/usersummary-service/usersummary/daily/${encodeURIComponent(profile.userName)}?calendarDate=${today}`
      );
      if (summary?.restingHeartRate) profile.restingHr = Number(summary.restingHeartRate);
    }
  } catch {
    // non-fatal
  }

  try {
    const acts = await garminApi(session, "/activitylist-service/activities/search/activities?limit=14&start=0");
    if (Array.isArray(acts)) {
      const cutoff = Date.now() - 7 * 86400 * 1000;
      let distM = 0;
      let runs = 0;
      for (const a of acts) {
        const typeKey = String(a.activityType?.typeKey || "").toLowerCase();
        if (!typeKey.includes("run")) continue;
        const startMs = Date.parse(a.startTimeLocal || a.startTimeGMT || "");
        if (!Number.isNaN(startMs) && startMs >= cutoff) {
          distM += Number(a.distance || 0);
          runs += 1;
        }
      }
      profile.recentRuns = runs;
      profile.weeklyKm = Math.round((distM / 1000) * 10) / 10;
    }
  } catch {
    // non-fatal
  }

  return profile;
}

async function fetchGarminCalendar(session, year, monthZeroIndexed) {
  const data = await garminApi(session, `/calendar-service/year/${year}/month/${monthZeroIndexed}`);
  const items = Array.isArray(data?.calendarItems) ? data.calendarItems : [];
  return items.map((item) => ({
    id: `garmin-${item.itemType}-${item.id}`,
    garminId: item.id,
    workoutId: item.workoutId || null,
    itemType: item.itemType, // "activity" | "workout" | "event"
    date: item.date,
    title: item.title || (item.itemType === "activity" ? "Garmin Activity" : "Garmin Workout"),
    sport: item.sportTypeKey || item.activityTypeDTO?.typeKey || "running",
    durationSecs: Number(item.duration || 0) / (item.itemType === "activity" ? 1000 : 1),
    distanceKm: item.distance ? Math.round((Number(item.distance) / 100000) * 10) / 10 : null,
  }));
}

const SPORT_MAP = {
  running: { sportTypeId: 1, sportTypeKey: "running", displayOrder: 1 },
  cycling: { sportTypeId: 2, sportTypeKey: "cycling", displayOrder: 2 },
  swimming: { sportTypeId: 4, sportTypeKey: "swimming", displayOrder: 4 },
  strength: { sportTypeId: 5, sportTypeKey: "strength_training", displayOrder: 5 },
  cardio: { sportTypeId: 6, sportTypeKey: "cardio_training", displayOrder: 6 },
};

const STEP_TYPE_MAP = {
  warmup: { stepTypeId: 1, stepTypeKey: "warmup", displayOrder: 1 },
  cooldown: { stepTypeId: 2, stepTypeKey: "cooldown", displayOrder: 2 },
  interval: { stepTypeId: 3, stepTypeKey: "interval", displayOrder: 3 },
  recovery: { stepTypeId: 4, stepTypeKey: "recovery", displayOrder: 4 },
  rest: { stepTypeId: 5, stepTypeKey: "rest", displayOrder: 5 },
  repeat: { stepTypeId: 6, stepTypeKey: "repeat", displayOrder: 6 },
};

function paceMinPerKmToMps(minPerKm) {
  const v = Number(minPerKm);
  if (!v || v <= 0) return null;
  return 1000 / (v * 60);
}

function buildGarminStep(step, orderCounter) {
  const order = orderCounter.next++;
  if (step.stepType === "repeat") {
    return {
      type: "RepeatGroupDTO",
      stepOrder: order,
      stepType: STEP_TYPE_MAP.repeat,
      numberOfIterations: Math.max(1, Number(step.numberOfIterations) || 2),
      smartRepeat: false,
      workoutSteps: (step.steps || []).map((s) => buildGarminStep(s, orderCounter)),
    };
  }

  const endIsDist = step.endConditionType === "distance";
  let endConditionValue = Number(step.stepDuration) || 300;
  let endCondition = { conditionTypeId: 2, conditionTypeKey: "time", displayOrder: 2 };
  if (endIsDist) {
    const dist = Number(step.stepDistance) || 1;
    const unit = step.distanceUnit || "km";
    endConditionValue = unit === "m" ? dist : unit === "mi" ? dist * 1609.34 : dist * 1000;
    endCondition = { conditionTypeId: 3, conditionTypeKey: "distance", displayOrder: 3 };
  }

  let targetType = { workoutTargetTypeId: 1, workoutTargetTypeKey: "no.target", displayOrder: 1 };
  let targetValueOne = null;
  let targetValueTwo = null;

  if (step.target?.type === "pace" && Array.isArray(step.target.value) && step.target.value.length === 2) {
    const factor = step.target.unit === "min_per_mi" ? 1.60934 : 1;
    const mpsA = paceMinPerKmToMps(Number(step.target.value[0]) / factor);
    const mpsB = paceMinPerKmToMps(Number(step.target.value[1]) / factor);
    if (mpsA && mpsB) {
      targetType = { workoutTargetTypeId: 6, workoutTargetTypeKey: "pace.zone", displayOrder: 6 };
      targetValueOne = Math.min(mpsA, mpsB);
      targetValueTwo = Math.max(mpsA, mpsB);
    }
  } else if (step.target?.type === "heart rate" && Array.isArray(step.target.value) && step.target.value.length === 2) {
    targetType = { workoutTargetTypeId: 4, workoutTargetTypeKey: "heart.rate.zone", displayOrder: 4 };
    targetValueOne = Math.min(Number(step.target.value[0]), Number(step.target.value[1]));
    targetValueTwo = Math.max(Number(step.target.value[0]), Number(step.target.value[1]));
  }

  return {
    type: "ExecutableStepDTO",
    stepOrder: order,
    stepType: STEP_TYPE_MAP[step.stepType] || STEP_TYPE_MAP.interval,
    description: step.stepDescription || step.stepName || null,
    endCondition,
    endConditionValue,
    targetType,
    targetValueOne,
    targetValueTwo,
  };
}

function buildGarminWorkoutPayload(workout) {
  const sportType = SPORT_MAP[workout.type] || SPORT_MAP.running;
  const counter = { next: 1 };
  const workoutSteps = (workout.steps || []).map((s) => buildGarminStep(s, counter));
  return {
    workoutName: String(workout.name || "Open Garmin Coach Workout").slice(0, 120),
    description: String(workout.description || "").slice(0, 1000),
    sportType,
    workoutSegments: [
      {
        segmentOrder: 1,
        sportType,
        workoutSteps,
      },
    ],
  };
}

function parseGarminStep(dto) {
  if (!dto) return null;
  const stKey = dto.stepType?.stepTypeKey || "interval";
  if (dto.type === "RepeatGroupDTO" || stKey === "repeat") {
    return {
      stepName: `${dto.numberOfIterations || 2}x Repeat`,
      stepType: "repeat",
      numberOfIterations: Math.max(1, Number(dto.numberOfIterations) || 2),
      steps: (dto.workoutSteps || []).map(parseGarminStep).filter(Boolean),
    };
  }
  const endKey = dto.endCondition?.conditionTypeKey || "time";
  const step = {
    stepName: dto.description || stKey.charAt(0).toUpperCase() + stKey.slice(1),
    stepDescription: dto.description || "",
    stepType: STEP_TYPE_MAP[stKey] ? stKey : "interval",
    target: { type: "no target", value: null, unit: null },
  };
  if (endKey === "distance" && Number(dto.endConditionValue) > 0) {
    const meters = Number(dto.endConditionValue);
    step.endConditionType = "distance";
    if (meters >= 1000 && meters % 100 === 0) {
      step.stepDistance = Math.round((meters / 1000) * 100) / 100;
      step.distanceUnit = "km";
    } else {
      step.stepDistance = Math.round(meters);
      step.distanceUnit = "m";
    }
  } else {
    step.endConditionType = "time";
    step.stepDuration = Math.max(30, Math.round(Number(dto.endConditionValue) || 300));
  }

  const tKey = dto.targetType?.workoutTargetTypeKey || "no.target";
  if (tKey === "pace.zone" && dto.targetValueOne > 0 && dto.targetValueTwo > 0) {
    const p1 = Math.round((1000 / (Number(dto.targetValueTwo) * 60)) * 100) / 100;
    const p2 = Math.round((1000 / (Number(dto.targetValueOne) * 60)) * 100) / 100;
    step.target = { type: "pace", value: [Math.min(p1, p2), Math.max(p1, p2)], unit: "min_per_km" };
  } else if (tKey === "heart.rate.zone" && dto.targetValueOne > 0 && dto.targetValueTwo > 0) {
    step.target = {
      type: "heart rate",
      value: [Math.round(Number(dto.targetValueOne)), Math.round(Number(dto.targetValueTwo))],
      unit: "bpm",
    };
  }
  return step;
}

async function fetchGarminWorkout(session, workoutId) {
  const safeId = String(workoutId || "").replace(/[^0-9]/g, "");
  if (!safeId) throw new Error("Invalid Garmin workout ID.");
  const data = await garminApi(session, `/workout-service/workout/${safeId}`);
  const sportKey = data?.sportType?.sportTypeKey || "running";
  const rawSteps = data?.workoutSegments?.[0]?.workoutSteps || [];
  return {
    name: data?.workoutName || "Garmin Workout",
    description: data?.description || "",
    type: SPORT_MAP[sportKey] ? sportKey : "running",
    steps: rawSteps.map(parseGarminStep).filter(Boolean),
  };
}

async function pushAndScheduleWorkout(session, workout, dateIso) {
  const payload = buildGarminWorkoutPayload(workout);
  const created = await garminApi(session, "/workout-service/workout", {
    method: "POST",
    body: payload,
  });
  const workoutId = created?.workoutId;
  if (!workoutId) throw new Error("Garmin created the workout but did not return a workoutId.");
  if (dateIso) {
    await garminApi(session, `/workout-service/schedule/${workoutId}`, {
      method: "POST",
      body: { date: dateIso },
    });
  }
  return { workoutId, date: dateIso || null };
}

async function unscheduleGarminWorkout(session, scheduleId) {
  const safeId = String(scheduleId || "").replace(/[^0-9]/g, "");
  if (!safeId) throw new Error("Invalid Garmin schedule ID.");
  await garminApi(session, `/workout-service/schedule/${safeId}`, { method: "DELETE" });
  return { ok: true, scheduleId: safeId };
}

async function fetchGarminActivity(session, activityId) {
  const safeId = String(activityId || "").replace(/[^0-9]/g, "");
  if (!safeId) throw new Error("Invalid Garmin activity ID.");
  const data = await garminApi(session, `/activity-service/activity/${safeId}`);
  const s = data?.summaryDTO || data || {};
  const distM = Number(s.distance || data?.distance || 0);
  const durSecs = Number(s.duration || data?.duration || 0);
  const movingSecs = Number(s.movingDuration || durSecs || 0);
  const avgSpeed = Number(s.averageSpeed || data?.averageSpeed || (durSecs > 0 && distM > 0 ? distM / durSecs : 0));
  const startLocal = String(s.startTimeLocal || data?.startTimeLocal || "");
  return {
    activityId: safeId,
    title: data?.activityName || s.activityName || "Completed Run",
    date: startLocal ? startLocal.slice(0, 10) : null,
    startTime: startLocal ? startLocal.slice(11, 16) : null,
    sport: data?.activityTypeDTO?.typeKey || "running",
    distanceKm: distM > 0 ? Math.round((distM / 1000) * 100) / 100 : null,
    durationSecs: durSecs > 0 ? Math.round(durSecs) : null,
    movingDurationSecs: movingSecs > 0 ? Math.round(movingSecs) : null,
    avgSpeedMps: avgSpeed > 0 ? avgSpeed : null,
    avgHr: s.averageHR ? Math.round(Number(s.averageHR)) : null,
    maxHr: s.maxHR ? Math.round(Number(s.maxHR)) : null,
    elevationGainM: s.elevationGain != null ? Math.round(Number(s.elevationGain)) : null,
    calories: s.calories ? Math.round(Number(s.calories)) : null,
    avgCadence: s.averageRunCadence ? Math.round(Number(s.averageRunCadence)) : null,
    aerobicEffect: s.trainingEffect != null ? Math.round(Number(s.trainingEffect) * 10) / 10 : null,
    trainingEffectLabel: s.trainingEffectLabel || null,
    description: data?.description || null,
    garminUrl: `https://connect.garmin.com/modern/activity/${safeId}`,
  };
}

function exportGarthToken(session) {
  if (!session?.oauth1 || !session?.oauth2) return null;
  return Buffer.from(JSON.stringify([session.oauth1, session.oauth2]), "utf8").toString("base64");
}

module.exports = {
  startGarminLogin,
  completeGarminMfa,
  importGarthToken,
  exportGarthToken,
  fetchGarminProfile,
  fetchGarminCalendar,
  fetchGarminWorkout,
  fetchGarminActivity,
  pushAndScheduleWorkout,
  unscheduleGarminWorkout,
  buildGarminWorkoutPayload,
};
