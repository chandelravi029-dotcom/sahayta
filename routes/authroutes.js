import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import fs from "fs";
import path from "path";
import crypto from "crypto";

/*
  Sahayta auth API  (/api/auth)
    POST /signup  { name, email, password }  -> creates the account and signs you in
    POST /login   { email, password }        -> { success, token, user }
    GET  /me      Authorization: Bearer ...  -> { success, user }
    GET/PUT/DELETE /medical   (login required)  -> the user's Medical ID, stored in MongoDB (or data/medical.json)

  Roles: put responder emails in .env   RESPONDER_EMAILS=alice@example.com,bob@example.com
         those accounts can see active SOS alerts on the dashboard. Everyone else is a normal user.

  Works even when MongoDB is down: accounts then live in data/users.json (passwords are bcrypt-hashed).
  Login checks MongoDB first, then that file, so accounts from either place keep working.
  If JWT_SECRET is missing from .env a random one is created once in data/jwt-secret.txt.
*/

const router = express.Router();
const DATA_DIR = path.join(process.cwd(), "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const SECRET_FILE = path.join(DATA_DIR, "jwt-secret.txt");
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (_) {}

/* ---------- user model: reuse yours (models/user.js) when it exists, otherwise define one ---------- */
let User;
try {
  User = (await import("../models/user.js")).default;
} catch (_) {
  const schema = new mongoose.Schema(
    { name: { type: String, required: true }, email: { type: String, required: true, unique: true }, password: { type: String, required: true } },
    { timestamps: true }
  );
  User = mongoose.models.User || mongoose.model("User", schema);
}

/* ---------- helpers ---------- */
const mongoReady = () => mongoose.connection.readyState === 1;
const withTimeout = (p, ms, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isStr = (v) => typeof v === "string";

let secretCache = null;
function jwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET; // read lazily: dotenv may load after this file
  if (secretCache) return secretCache;
  try { secretCache = fs.readFileSync(SECRET_FILE, "utf8").trim(); } catch (_) {}
  if (!secretCache) {
    secretCache = crypto.randomBytes(48).toString("hex");
    try { fs.writeFileSync(SECRET_FILE, secretCache, { mode: 0o600 }); } catch (_) {}
    console.warn("⚠️ JWT_SECRET is not set in .env — using a generated secret from data/jwt-secret.txt. Add JWT_SECRET=<long random text> to .env for production.");
  }
  return secretCache;
}

let writeChain = Promise.resolve();
function readUsersFile() { try { return JSON.parse(fs.readFileSync(USERS_FILE, "utf8")); } catch { return []; } }
function addUserToFile(user) {
  const job = writeChain.then(() => {
    const all = readUsersFile(); all.push(user);
    const tmp = `${USERS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(all, null, 2)); fs.renameSync(tmp, USERS_FILE);
  });
  writeChain = job.catch(() => {});
  return job;
}

const responderEmails = () => String(process.env.RESPONDER_EMAILS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
export const isResponderEmail = (email) => responderEmails().includes(String(email || "").trim().toLowerCase());
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: isResponderEmail(u.email) ? "responder" : "user" });

async function findByEmail(email) {
  if (mongoReady()) {
    try {
      const u = await withTimeout(User.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, "i") }).lean(), 5000, undefined);
      if (u) return { id: String(u._id), name: u.name, email: u.email, password: u.password };
    } catch (e) { console.warn("⚠️ MongoDB lookup failed:", e.message); }
  }
  const f = readUsersFile().find((u) => String(u.email).toLowerCase() === email);
  return f ? { id: f.id, name: f.name, email: f.email, password: f.password } : null;
}

async function findById(id) {
  if (mongoReady() && mongoose.Types.ObjectId.isValid(id)) {
    try {
      const u = await withTimeout(User.findById(id).lean(), 5000, undefined);
      if (u) return { id: String(u._id), name: u.name, email: u.email };
    } catch (_) {}
  }
  const f = readUsersFile().find((u) => u.id === id);
  return f ? { id: f.id, name: f.name, email: f.email } : null;
}

async function createUser({ name, email, passwordHash }) {
  if (mongoReady()) {
    try {
      const u = await withTimeout(User.create({ name, email, password: passwordHash }), 5000, null);
      if (u) return { id: String(u._id), name: u.name, email: u.email };
    } catch (e) {
      if (e && e.code === 11000) { const dup = new Error("exists"); dup.code = "EXISTS"; throw dup; }
      console.warn("⚠️ MongoDB save failed, using file store:", e.message);
    }
  } else {
    console.warn("⚠️ MongoDB is offline — new account stored in data/users.json");
  }
  // Vercel cannot keep files: say so instead of losing the account
  if (process.env.VERCEL) { const down = new Error("database unavailable"); down.code = "NODB"; throw down; }
  const user = { id: crypto.randomUUID(), name, email, password: passwordHash, createdAt: new Date().toISOString() };
  await addUserToFile(user);
  return { id: user.id, name, email };
}

/* ---------- Medical ID (one record per user) ---------- */
const medicalSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true },
    bloodGroup: String, allergies: String, conditions: String, medicines: String, notes: String,
    includeInSos: { type: Boolean, default: true }
  },
  { timestamps: true }
);
const Medical = mongoose.models.Medical || mongoose.model("Medical", medicalSchema);
const MEDICAL_FILE = path.join(DATA_DIR, "medical.json");
const BLOOD_GROUPS = ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Unknown"];

function readMedicalFile() { try { return JSON.parse(fs.readFileSync(MEDICAL_FILE, "utf8")); } catch { return {}; } }
function writeMedicalFile(mutator) {
  const job = writeChain.then(() => {
    const all = readMedicalFile(); mutator(all);
    const tmp = `${MEDICAL_FILE}.tmp`; fs.writeFileSync(tmp, JSON.stringify(all, null, 2)); fs.renameSync(tmp, MEDICAL_FILE);
  });
  writeChain = job.catch(() => {});
  return job;
}
const clip = (v, n) => (isStr(v) ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
function cleanMedical(m) {
  return {
    bloodGroup: BLOOD_GROUPS.includes(m.bloodGroup) ? m.bloodGroup : "",
    allergies: clip(m.allergies, 300), conditions: clip(m.conditions, 300), medicines: clip(m.medicines, 300), notes: clip(m.notes, 500),
    includeInSos: m.includeInSos !== false,
    updatedAt: m.updatedAt || null
  };
}

export async function getMedical(userId) {
  if (mongoReady()) {
    try {
      const m = await withTimeout(Medical.findOne({ userId: String(userId) }).lean(), 5000, undefined);
      if (m) return cleanMedical(m);
    } catch (e) { console.warn("⚠️ MongoDB medical lookup failed:", e.message); }
  }
  const f = readMedicalFile()[String(userId)];
  return f ? cleanMedical(f) : null;
}
async function saveMedical(userId, input) {
  const data = cleanMedical(input); delete data.updatedAt;
  if (mongoReady()) {
    try {
      const m = await withTimeout(Medical.findOneAndUpdate({ userId: String(userId) }, { $set: data }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean(), 5000, null);
      if (m) return cleanMedical(m);
    } catch (e) { console.warn("⚠️ MongoDB medical save failed, using file store:", e.message); }
  }
  const record = { ...data, updatedAt: new Date().toISOString() };
  await writeMedicalFile((all) => { all[String(userId)] = record; });
  return cleanMedical(record);
}
async function deleteMedical(userId) {
  if (mongoReady()) { try { await withTimeout(Medical.deleteOne({ userId: String(userId) }), 5000, null); } catch (_) {} }
  await writeMedicalFile((all) => { delete all[String(userId)]; });
}

/* Other route files (SOS history, responder desk) use this to find out who is calling. Never throws. */
export async function verifyRequestUser(req) {
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return null;
    const id = jwt.verify(token, jwtSecret()).userId;
    const u = await findById(id);
    return u ? { id: u.id, name: u.name, email: u.email, role: isResponderEmail(u.email) ? "responder" : "user" } : null;
  } catch { return null; }
}

const signToken = (user) => jwt.sign({ userId: user.id }, jwtSecret(), { expiresIn: "7d" });

/* ---------- brute-force guard: 8 failed logins / 15 min per address + email ---------- */
const fails = new Map();
const failKey = (req, email) => `${req.ip}|${email}`;
function tooManyFails(key) {
  const now = Date.now();
  const list = (fails.get(key) || []).filter((t) => now - t < 15 * 60 * 1000);
  fails.set(key, list);
  return list.length >= 8;
}

let dummyHash = null; // compared against when the email is unknown, so timing doesn't reveal which emails exist
const dummyCompare = (pw) => bcrypt.compare(pw, (dummyHash ||= bcrypt.hashSync("sahayta-dummy-password", 10)));

/* ---------- routes ---------- */
router.get("/", (req, res) => res.json({ success: true, message: "Auth route working", database: mongoReady() ? "mongodb" : "file (MongoDB offline)" }));

router.post("/signup", async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (![name, email, password].every(isStr) || !name.trim() || !email.trim() || !password) {
      return res.status(400).json({ success: false, message: "Name, email and password are required" });
    }
    const cleanName = name.trim().slice(0, 80);
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: "Please enter a valid email address" });
    }
    if (password.length < 6) return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
    if (Buffer.byteLength(password) > 72) return res.status(400).json({ success: false, message: "Password is too long (max 72 characters)" });

    if (await findByEmail(cleanEmail)) {
      return res.status(400).json({ success: false, message: "An account with this email already exists — please log in" });
    }
    const user = await createUser({ name: cleanName, email: cleanEmail, passwordHash: await bcrypt.hash(password, 10) });
    res.status(201).json({ success: true, message: "Signup successful", token: signToken(user), user: publicUser(user) });
  } catch (err) {
    if (err && err.code === "EXISTS") return res.status(400).json({ success: false, message: "An account with this email already exists — please log in" });
    if (err && err.code === "NODB") return res.status(503).json({ success: false, message: "The database is unavailable. Please try again in a minute." });
    console.error("Signup error:", err.message);
    res.status(500).json({ success: false, message: "Server error while creating your account" });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!isStr(email) || !isStr(password) || !email.trim() || !password) {
      return res.status(400).json({ success: false, message: "Email and password required" });
    }
    const cleanEmail = email.trim().toLowerCase();
    const key = failKey(req, cleanEmail);
    if (tooManyFails(key)) return res.status(429).json({ success: false, message: "Too many attempts. Please wait a few minutes and try again." });

    const user = await findByEmail(cleanEmail);
    const match = user ? await bcrypt.compare(password, user.password) : (await dummyCompare(password), false);
    if (!match) {
      fails.get(key).push(Date.now());
      return res.status(400).json({ success: false, message: "Invalid email or password" });
    }
    fails.delete(key);
    res.json({ success: true, token: signToken(user), user: publicUser(user) });
  } catch (err) {
    console.error("Login error:", err.message);
    res.status(500).json({ success: false, message: "Server error while logging in" });
  }
});

/* Use on any route that should need a login:  router.get("/x", requireAuth, handler)  ->  req.userId */
export function requireAuth(req, res, next) {
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ success: false, message: "Please log in" });
    req.userId = jwt.verify(token, jwtSecret()).userId;
    next();
  } catch {
    res.status(401).json({ success: false, message: "Your session expired — please log in again" });
  }
}

router.get("/me", requireAuth, async (req, res) => {
  try {
    const user = await findById(req.userId);
    if (!user) return res.status(401).json({ success: false, message: "Account not found" });
    res.json({ success: true, user: publicUser(user) });
  } catch (err) {
    res.status(500).json({ success: false, message: "Server error" });
  }
});

/* ---------- Medical ID ---------- */
router.get("/medical", requireAuth, async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    res.json({ success: true, medical: await getMedical(req.userId) });
  } catch (err) { res.status(500).json({ success: false, message: "Could not load your Medical ID" }); }
});

router.put("/medical", requireAuth, async (req, res) => {
  try {
    const b = req.body || {};
    if (b.bloodGroup !== undefined && !BLOOD_GROUPS.includes(b.bloodGroup)) {
      return res.status(400).json({ success: false, message: "Choose a valid blood group" });
    }
    res.set("Cache-Control", "no-store");
    res.json({ success: true, medical: await saveMedical(req.userId, b) });
  } catch (err) {
    console.error("Medical save error:", err.message);
    res.status(500).json({ success: false, message: "Could not save your Medical ID" });
  }
});

router.delete("/medical", requireAuth, async (req, res) => {
  try { await deleteMedical(req.userId); res.json({ success: true }); }
  catch (err) { res.status(500).json({ success: false, message: "Could not remove your Medical ID" }); }
});

export default router;