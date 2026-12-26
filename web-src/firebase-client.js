import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const googleProvider = new GoogleAuthProvider();

const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
};

function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function getStandaloneUrl() {
  const url = new URL(window.location.href);
  if (url.hostname === "127.0.0.1") {
    url.hostname = "localhost";
  }
  return url;
}

async function signInWithGoogle() {
  const standaloneUrl = getStandaloneUrl();
  if (window.location.hostname === "127.0.0.1") {
    window.location.replace(standaloneUrl.toString());
    return null;
  }
  try {
    const res = await signInWithPopup(auth, googleProvider);
    return res.user;
  } catch (err) {
    const code = err?.code || "";
    if (
      window.self !== window.top ||
      code === "auth/popup-blocked" ||
      code === "auth/popup-closed-by-user" ||
      code === "auth/cancelled-popup-request" ||
      code === "auth/unauthorized-domain"
    ) {
      const wrapped = new Error(err?.message || "Popup sign in blocked");
      wrapped.code = code || "auth/popup-blocked";
      wrapped.standaloneUrl = standaloneUrl.toString();
      throw wrapped;
    }
    throw err;
  }
}

async function ensureSignedIn() {
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  if (auth.currentUser) return auth.currentUser;
  return signInWithGoogle();
}

async function signOutUser() {
  await signOut(auth);
}

async function getIdToken() {
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const user = await ensureSignedIn();
  if (!user) return null;
  return user.getIdToken();
}

function subscribeUserData({ onAuth, onWorkouts, onPreferences }) {
  let unsubWorkouts = null;
  let unsubPrefs = null;

  return onAuthStateChanged(auth, (user) => {
    if (unsubWorkouts) {
      unsubWorkouts();
      unsubWorkouts = null;
    }
    if (unsubPrefs) {
      unsubPrefs();
      unsubPrefs = null;
    }

    onAuth(user);
    if (!user) return;

    const workoutsQ = query(
      collection(db, "workouts"),
      where("ownerId", "==", user.uid)
    );
    unsubWorkouts = onSnapshot(
      workoutsQ,
      (snap) => {
        const items = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          let steps = [];
          try {
            steps = JSON.parse(d.stepsJson || "[]");
          } catch {
            steps = [];
          }
          items.push({
            id: docSnap.id,
            date: d.date,
            workout: {
              name: d.name,
              description: d.description || "",
              type: d.type || "running",
              kind: d.kind || "easy",
              steps,
            },
          });
        });
        items.sort((a, b) => String(a.date).localeCompare(String(b.date)));
        onWorkouts(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, "workouts")
    );

    const prefRef = doc(db, "preferences", user.uid);
    unsubPrefs = onSnapshot(
      prefRef,
      (docSnap) => {
        if (!docSnap.exists()) {
          onPreferences(null);
          return;
        }
        const d = docSnap.data();
        onPreferences({
          units: d.units || "km",
          philosophy: d.philosophy || "daniels",
          distance: d.distance || "half",
          goalTime: d.goalTime || "1:42:00",
          runsPerWeek: Number(d.runsPerWeek) || 5,
          longRunDay: Number(d.longRunDay ?? 6),
          longRunMaxMin: Number(d.longRunMaxMin) || 120,
          easyCapMin: Number(d.easyCapMin) || 45,
          easyHrCap: Number(d.easyHrCap) || 0,
          commitments: JSON.parse(d.commitmentsJson || "[]"),
          races: JSON.parse(d.racesJson || "[]"),
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, `preferences/${user.uid}`)
    );
  });
}

async function saveWorkout(entry) {
  const user = await ensureSignedIn();
  if (!user) return null;
  const docId = String(entry.id || `w-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "");
  const payload = {
    ownerId: user.uid,
    date: String(entry.date || "").slice(0, 10),
    name: String(entry.workout?.name || "Workout").slice(0, 120),
    description: String(entry.workout?.description || "").slice(0, 1000),
    type: String(entry.workout?.type || "running").slice(0, 32),
    kind: String(entry.workout?.kind || "easy").slice(0, 24),
    stepsJson: JSON.stringify(entry.workout?.steps || []).slice(0, 20000),
    updatedAt: Date.now(),
  };
  try {
    await setDoc(doc(db, "workouts", docId), payload);
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workouts/${docId}`);
  }
}

async function deleteWorkout(workoutId) {
  const user = await ensureSignedIn();
  if (!user) return;
  const docId = String(workoutId).replace(/[^a-zA-Z0-9_-]/g, "");
  try {
    await deleteDoc(doc(db, "workouts", docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `workouts/${docId}`);
  }
}

async function savePreferences(prefs) {
  const user = await ensureSignedIn();
  if (!user) return;
  const payload = {
    ownerId: user.uid,
    units: String(prefs.units || "km").slice(0, 8),
    philosophy: String(prefs.philosophy || "daniels").slice(0, 32),
    distance: String(prefs.distance || "half").slice(0, 16),
    goalTime: String(prefs.goalTime || "1:42:00").slice(0, 16),
    runsPerWeek: Math.max(1, Math.min(7, Number(prefs.runsPerWeek) || 5)),
    longRunDay: Math.max(0, Math.min(6, Number(prefs.longRunDay ?? 6))),
    longRunMaxMin: Math.max(30, Math.min(360, Number(prefs.longRunMaxMin) || 120)),
    easyCapMin: Math.max(15, Math.min(180, Number(prefs.easyCapMin) || 45)),
    easyHrCap: Math.max(0, Math.min(220, Number(prefs.easyHrCap) || 0)),
    commitmentsJson: JSON.stringify(prefs.commitments || []).slice(0, 8000),
    racesJson: JSON.stringify(prefs.races || []).slice(0, 8000),
    updatedAt: Date.now(),
  };
  try {
    await setDoc(doc(db, "preferences", user.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `preferences/${user.uid}`);
  }
}

async function getPreferencesOnce() {
  if (!auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, "preferences", auth.currentUser.uid));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `preferences/${auth.currentUser.uid}`);
  }
}

window.OGCFirebase = {
  auth,
  signInWithGoogle,
  ensureSignedIn,
  signOutUser,
  getIdToken,
  subscribeUserData,
  saveWorkout,
  deleteWorkout,
  savePreferences,
  getPreferencesOnce,
};
window.dispatchEvent(new CustomEvent("ogc:firebase-ready"));
