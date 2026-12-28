import express from "express";
import { cloudOn, cloudPut, cloudSend } from "../cloud.js";
import multer from "multer";
import mongoose from "mongoose";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import os from "os";

/*
  SOS API  (/api/sos)
    POST   /                 send an SOS (works logged in or out; logged-in alerts are linked to the account)
    GET    /mine             my own SOS history                     (login required)
    GET    /active           all active SOS alerts                  (responders only)
    GET    /                 every SOS alert                        (responders only)
    PATCH  /:id/resolve      mark an alert resolved                 (the owner or a responder)
    GET    /media/:file      photo / voice note of an alert         (the owner or a responder)
    GET    /hazards          community hazard reports, last 24 h    (public, no personal data)
    POST   /hazards          report a hazard on the map             (login required, 6 per hour)
    POST   /hazards/:id/confirm   "I can confirm this"             (login required)
    PATCH  /hazards/:id/resolve   mark a hazard cleared            (reporter or a responder)
    POST   /message, GET /lan   offline-chat helpers

  Built so an SOS is NEVER lost: MongoDB -> data/sos.json -> memory.
  Responders are the emails listed in .env  RESPONDER_EMAILS=a@x.com,b@y.com
  Optional automatic SMS: TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM in .env.
*/

const router = express.Router();
const ROOT = process.cwd();
const UPLOAD_DIR = process.env.VERCEL ? "/tmp/sos" : path.join(ROOT, "uploads", "sos");
const DATA_DIR = path.join(ROOT, "data");
const STORE_FILE = path.join(DATA_DIR, "sos.json");

for (const dir of [UPLOAD_DIR, DATA_DIR]) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { console.warn(`⚠️ cannot create ${dir}: ${e.message}`); }
}

/* Who is calling? Uses the login helpers from authroutes.js; if that file cannot load, SOS still works (just not linked to accounts). */
let AUTH = null;
try { AUTH = await import("./authroutes.js"); }
catch (e) { console.warn("⚠️ SOS: login helpers unavailable (" + e.message + ") - SOS history and responder features are off"); }
const currentUser = async (req) => { try { return AUTH ? await AUTH.verifyRequestUser(req) : null; } catch { return null; } };
const isResponder = (u) => Boolean(u && AUTH && u.role === "responder");

/* ---------- model (inline, so this file works in any folder layout) ---------- */
const sosSchema = new mongoose.Schema(
  {
    userId: String,
    phone: String,
    userName: String,
    emergency: { type: String, default: "general" },
    description: String,
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    address: String,
    locationSource: { type: String, default: "none" }, // gps | manual | default | none
    contacts: [{ name: String, phone: String }],
    medical: { bloodGroup: String, allergies: String, conditions: String, medicines: String, notes: String },
    audioPath: String,
    imagePath: String,
    audioUrl: String,
    imageUrl: String,
    shareId: { type: String, index: true },
    shareExpires: Date,
    status: { type: String, enum: ["active", "resolved"], default: "active" },
    resolvedAt: Date,
    resolvedBy: String
  },
  { timestamps: true }
);
const Sos = mongoose.models.Sos || mongoose.model("Sos", sosSchema);

/* ---------- storage layers ---------- */
const withTimeout = (promise, ms, fallback) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(fallback), ms))]);

const memoryStore = [];
let writeChain = Promise.resolve();
const mongoReady = () => mongoose.connection.readyState === 1;
const isObjectId = (id) => /^[a-f\d]{24}$/i.test(String(id));
const idOf = (r) => String(r._id || r.id);
const when = (r) => new Date(r.createdAt || 0).getTime() || 0;
const matches = (r, f) => Object.entries(f || {}).every(([k, v]) => String(r[k]) === String(v));

function readFileStore() {
  try { return JSON.parse(fs.readFileSync(STORE_FILE, "utf8")); } catch { return []; }
}
function mutateFileStore(mutator) {
  const job = writeChain.then(() => {
    const all = readFileStore();
    mutator(all);
    const tmp = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(all, null, 2));
    fs.renameSync(tmp, STORE_FILE);
  });
  writeChain = job.catch(() => {}); // one failed write must not block the next
  return job;
}

async function saveSOS(doc) {
  if (mongoReady()) {
    try {
      const created = await withTimeout(Sos.create(doc), 5000, null);
      if (created) return { record: created.toObject(), storage: "mongodb" };
      console.warn("⚠️ MongoDB too slow, falling back to file store");
    } catch (e) {
      console.warn("⚠️ MongoDB save failed, falling back to file store:", e.message);
    }
  }
  const now = new Date().toISOString();
  const record = { _id: crypto.randomUUID(), ...doc, status: "active", createdAt: now, updatedAt: now };
  try {
    await mutateFileStore((all) => { all.unshift(record); });
    return { record, storage: "file" };
  } catch (e) {
    console.error("⚠️ file store failed, keeping SOS in memory:", e.message);
    memoryStore.unshift(record);
    return { record, storage: "memory" };
  }
}

/* every place a record can live, merged and de-duplicated (an alert saved while MongoDB was down stays visible) */
async function listRecords(filter) {
  const rows = [];
  if (mongoReady()) {
    try {
      const m = await withTimeout(Sos.find(filter || {}).sort({ createdAt: -1 }).limit(300).lean(), 5000, null);
      if (m) rows.push(...m);
    } catch (e) { console.warn("⚠️ MongoDB list failed:", e.message); }
  }
  rows.push(...memoryStore.filter((r) => matches(r, filter)), ...readFileStore().filter((r) => matches(r, filter)));
  const seen = new Set();
  return rows.filter((r) => { const k = idOf(r); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => when(b) - when(a));
}

async function findRecord(id) {
  if (mongoReady() && isObjectId(id)) {
    try { const m = await withTimeout(Sos.findById(id).lean(), 5000, undefined); if (m) return m; } catch (_) {}
  }
  return memoryStore.find((r) => idOf(r) === String(id)) || readFileStore().find((r) => idOf(r) === String(id)) || null;
}

async function findByMedia(rel) {
  if (mongoReady()) {
    try { const m = await withTimeout(Sos.findOne({ $or: [{ imagePath: rel }, { audioPath: rel }] }).lean(), 5000, undefined); if (m) return m; } catch (_) {}
  }
  const hit = (r) => r.imagePath === rel || r.audioPath === rel;
  return memoryStore.find(hit) || readFileStore().find(hit) || null;
}

async function updateRecord(id, patch) {
  if (mongoReady() && isObjectId(id)) {
    try {
      const m = await withTimeout(Sos.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean(), 5000, undefined);
      if (m) return m;
    } catch (e) { console.warn("⚠️ MongoDB update failed:", e.message); }
  }
  let updated = null;
  const m = memoryStore.find((r) => idOf(r) === String(id));
  if (m) { Object.assign(m, patch); updated = m; }
  if (readFileStore().some((r) => idOf(r) === String(id))) {
    await mutateFileStore((all) => { const r = all.find((x) => idOf(x) === String(id)); if (r) { Object.assign(r, patch, { updatedAt: new Date().toISOString() }); updated = r; } });
  }
  return updated;
}

/* what each audience may see */
const base = (r) => ({
  id: idOf(r), emergency: r.emergency, description: r.description, status: r.status || "active",
  createdAt: r.createdAt, resolvedAt: r.resolvedAt || null,
  latitude: r.latitude ?? null, longitude: r.longitude ?? null, address: r.address || "", locationSource: r.locationSource || "none",
  hasPhoto: Boolean(r.imagePath), hasAudio: Boolean(r.audioPath), contactsNotified: (r.contacts || []).length, medicalIncluded: Boolean(r.medical)
});
const forOwner = base;
const forResponder = (r) => ({
  ...base(r), userName: r.userName || "", phone: r.phone || "", contacts: r.contacts || [], medical: r.medical || null,
  imageFile: r.imagePath ? path.basename(r.imagePath) : null, audioFile: r.audioPath ? path.basename(r.audioPath) : null
});

/* ---------- helpers ---------- */
const toNumber = (v) => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function toE164(p) {
  let s = String(p || "").replace(/[^+\d]/g, "");
  if (!s) return "";
  if (s.startsWith("+")) return s;
  if (s.startsWith("00")) return "+" + s.slice(2);
  if (s.length === 11 && s.startsWith("0")) s = s.slice(1);
  if (s.length === 10) return "+91" + s; // bare 10-digit numbers assumed Indian
  return "+" + s;
}

function parseContacts(raw) {
  if (!raw) return [];
  try {
    const arr = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(arr)
      ? arr.filter((c) => c && c.phone).slice(0, 20)
          .map((c) => ({ name: String(c.name || "").slice(0, 80), phone: String(c.phone).slice(0, 20) }))
      : [];
  } catch { return []; }
}

const twilioConfigured = () =>
  Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);

// Texts cost money and this API is unauthenticated, so cap them: 5 per minute / 30 per hour per client.
const smsHits = new Map();
function smsAllowed(ip) {
  const now = Date.now();
  const hits = (smsHits.get(ip) || []).filter((t) => now - t < 3600000);
  const lastMinute = hits.filter((t) => now - t < 60000).length;
  if (lastMinute >= 5 || hits.length >= 30) { smsHits.set(ip, hits); return false; }
  hits.push(now); smsHits.set(ip, hits);
  return true;
}

async function sendSMS(contacts, text, ip = "unknown") {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = process.env;
  if (!twilioConfigured() || !contacts.length) return 0;
  if (!smsAllowed(ip)) { console.warn(`⚠️ SMS rate limit hit for ${ip}`); return 0; }
  contacts = contacts.slice(0, 5);
  try {
    const mod = await import("twilio");
    const client = (mod.default || mod)(sid, token);
    const jobs = contacts
      .map((c) => toE164(c.phone)).filter(Boolean)
      .map((to) => client.messages.create({ to, from, body: text }));
    const results = await withTimeout(Promise.allSettled(jobs), 10000, []);
    const sent = results.filter((r) => r.status === "fulfilled").length;
    results.filter((r) => r.status === "rejected").forEach((r) => console.warn("⚠️ SMS failed:", r.reason?.message));
    return sent;
  } catch (e) {
    console.warn("⚠️ Twilio unavailable:", e.message);
    return 0;
  }
}

/* ---------- upload (voice note + snapshot) ---------- */
const EXT = {
  "audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/aac": ".aac",
  "audio/mpeg": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/3gpp": ".3gp", "video/webm": ".webm",
  "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic"
};
const baseType = (m) => String(m || "").split(";")[0].trim().toLowerCase();

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) =>
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString("hex")}${EXT[baseType(file.mimetype)] || ".bin"}`) // never trust client names
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 2 },
  // unsupported attachment => silently skipped, the SOS itself still goes through
  fileFilter: (req, file, cb) => cb(null, Boolean(EXT[baseType(file.mimetype)]))
});

const handleUpload = (req, res, next) =>
  upload.fields([{ name: "audio", maxCount: 1 }, { name: "image", maxCount: 1 }])(req, res, (err) => {
    if (err) {
      console.warn("⚠️ upload error:", err.message);
      return res.status(413).json({ success: false, retryWithoutMedia: true, message: `Attachment rejected: ${err.message}` });
    }
    next();
  });

/* ---------- send an SOS ---------- */
const truthy = (v) => v === true || v === "true" || v === "1" || v === 1;

async function createSOS(req, res) {
  try {
    const body = req.body || {};
    let latitude = toNumber(body.latitude);
    let longitude = toNumber(body.longitude);
    if (latitude === null || longitude === null ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      latitude = null; longitude = null; // location is optional — never reject an SOS over it
    }

    const files = req.files || {};
    const audio = files.audio?.[0];
    const image = files.image?.[0];

    const user = await currentUser(req);       // null when nobody is logged in - SOS still works

    // Medical ID: attached only if the person asked for it AND saved one (read from the server, not trusted from the browser)
    let medical;
    if (user && truthy(body.includeMedical) && AUTH) {
      try {
        const m = await AUTH.getMedical(user.id);
        if (m && m.includeInSos !== false && (m.bloodGroup || m.allergies || m.conditions || m.medicines || m.notes)) {
          medical = { bloodGroup: m.bloodGroup, allergies: m.allergies, conditions: m.conditions, medicines: m.medicines, notes: m.notes };
        }
      } catch (e) { console.warn("⚠️ medical lookup failed:", e.message); }
    }

    const doc = {
      userId: user ? user.id : undefined,
      phone: String(body.phone || "NA").slice(0, 20),
      userName: String(body.userName || (user && user.name) || "").slice(0, 80),
      emergency: String(body.emergency || "general").slice(0, 30),
      description: String(body.description || "").slice(0, 500),
      latitude,
      longitude,
      address: String(body.address || "").slice(0, 300),
      locationSource: latitude !== null ? String(body.locationSource || "gps").slice(0, 10) : "none",
      contacts: parseContacts(body.contacts),
      medical,
      audioPath: audio ? `uploads/sos/${audio.filename}` : undefined,
      imagePath: image ? `uploads/sos/${image.filename}` : undefined
    };
    if (audio || image) { // private link to the photo / voice note, valid for 48 hours
      doc.shareId = crypto.randomBytes(18).toString("base64url");
      doc.shareExpires = new Date(Date.now() + 48 * 3600000).toISOString();
    }
    // online storage; if it fails the SOS is still saved
    if (cloudOn()) {
      for (const [file, key] of [[audio, "audioUrl"], [image, "imageUrl"]]) {
        if (!file) continue;
        try { doc[key] = await cloudPut(file.path); }
        catch (e) { console.warn("⚠️ cloud upload failed:", e.message); }
      }
    }
    const publicBase = String(process.env.PUBLIC_URL || "").replace(/\/+$/, "");
    const sharePath = doc.shareId ? `/api/sos/s/${doc.shareId}` : "";

    const { record, storage } = await saveSOS(doc);

    // live push - deliberately NO personal data: responders' dashboards reload the list through the authenticated API
    try {
      const wss = req.app.get("wss");
      if (wss) {
        const msg = JSON.stringify({ type: "NEW_SOS", id: idOf(record), emergency: record.emergency, createdAt: record.createdAt });
        wss.clients.forEach((c) => { if (c.readyState === 1) c.send(msg); });
      }
    } catch (e) { console.warn("⚠️ broadcast failed:", e.message); }

    // optional automatic SMS (only if Twilio is configured)
    const mapsUrl = latitude !== null && doc.locationSource !== "default" ? ` https://maps.google.com/?q=${latitude},${longitude}` : " Location unknown.";
    const med = medical ? ` Medical: ${[medical.bloodGroup, medical.allergies && "allergy " + medical.allergies].filter(Boolean).join(", ")}`.slice(0, 110) : "";
    const smsText = `SOS (${doc.emergency}): ${doc.description || "Emergency"}${mapsUrl}${doc.phone !== "NA" ? ` Call: ${doc.phone}` : ""}${med}${sharePath && publicBase ? ` Photo/voice: ${publicBase}${sharePath}` : ""} - Sahayta`;
    const smsSent = await sendSMS(doc.contacts, smsText, req.ip);

    res.set("Cache-Control", "no-store");
    // On Vercel "memory" means the alert will be lost: never report that as sent
    if (process.env.VERCEL && storage === "memory" && !smsSent) {
      return res.status(503).json({ success: false, message: "SOS could not be saved. Use WhatsApp, SMS or call 112." });
    }
    return res.status(201).json({ success: true, message: "SOS created successfully", storage, smsSent, smsConfigured: twilioConfigured(), linkedToAccount: Boolean(user), medicalIncluded: Boolean(medical), sos: forOwner(record), shareUrl: sharePath ? (publicBase || `${req.protocol}://${req.get("host")}`) + sharePath : "" });
  } catch (err) {
    console.error("❌ SOS ERROR:", err);
    return res.status(500).json({ success: false, message: "Server error while saving SOS" });
  }
}

/* ---------- guards ---------- */
async function needUser(req, res) {
  if (!AUTH) { res.status(503).json({ success: false, message: "Login service unavailable" }); return null; }
  const u = await currentUser(req);
  if (!u) { res.status(401).json({ success: false, message: "Please log in" }); return null; }
  return u;
}
async function needResponder(req, res) {
  const u = await needUser(req, res); if (!u) return null;
  if (!isResponder(u)) { res.status(403).json({ success: false, message: "Responder access only" }); return null; }
  return u;
}

/* ---------- hazard reports (crowd-sourced; shown on the Crisis Map for 24 hours) ---------- */
const hazardSchema = new mongoose.Schema(
  {
    userId: String,
    type: { type: String, default: "other" },
    note: String,
    latitude: Number,
    longitude: Number,
    status: { type: String, enum: ["active", "resolved"], default: "active" },
    confirmedBy: [String],
    resolvedAt: Date
  },
  { timestamps: true }
);
const Hazard = mongoose.models.Hazard || mongoose.model("Hazard", hazardSchema);
const HAZARD_FILE = path.join(DATA_DIR, "hazards.json");
const HAZARD_TYPES = ["flood", "fire", "road", "accident", "landslide", "power", "other"];
const HAZARD_TTL_MS = 24 * 3600 * 1000;
let hazChain = Promise.resolve();

const readHazards = () => { try { return JSON.parse(fs.readFileSync(HAZARD_FILE, "utf8")); } catch { return []; } };
function mutateHazards(mutator) {
  const job = hazChain.then(() => {
    const all = readHazards(); mutator(all);
    const tmp = `${HAZARD_FILE}.tmp`; fs.writeFileSync(tmp, JSON.stringify(all, null, 2)); fs.renameSync(tmp, HAZARD_FILE);
  });
  hazChain = job.catch(() => {});
  return job;
}
async function saveHazard(doc) {
  if (mongoReady()) {
    try { const c = await withTimeout(Hazard.create(doc), 5000, null); if (c) return c.toObject(); } catch (e) { console.warn("⚠️ MongoDB hazard save failed, using file store:", e.message); }
  }
  const now = new Date().toISOString();
  const rec = { _id: crypto.randomUUID(), ...doc, status: "active", createdAt: now, updatedAt: now };
  await mutateHazards((all) => { all.unshift(rec); });
  return rec;
}
async function listHazards() {
  const rows = [];
  if (mongoReady()) {
    try { const m = await withTimeout(Hazard.find({ status: "active" }).sort({ createdAt: -1 }).limit(300).lean(), 5000, null); if (m) rows.push(...m); } catch (e) { console.warn("⚠️ MongoDB hazard list failed:", e.message); }
  }
  rows.push(...readHazards().filter((h) => h.status === "active"));
  const seen = new Set(), since = Date.now() - HAZARD_TTL_MS;
  return rows.filter((h) => { const k = idOf(h); if (seen.has(k)) return false; seen.add(k); return when(h) >= since; }).sort((a, b) => when(b) - when(a));
}
async function findHazard(id) {
  if (mongoReady() && isObjectId(id)) { try { const m = await withTimeout(Hazard.findById(id).lean(), 5000, undefined); if (m) return m; } catch (_) {} }
  return readHazards().find((h) => idOf(h) === String(id)) || null;
}
async function changeHazard(id, { set, addConfirm }) {
  if (mongoReady() && isObjectId(id)) {
    try {
      const update = addConfirm ? { $addToSet: { confirmedBy: addConfirm } } : { $set: set };
      const m = await withTimeout(Hazard.findByIdAndUpdate(id, update, { new: true }).lean(), 5000, undefined);
      if (m) return m;
    } catch (e) { console.warn("⚠️ MongoDB hazard update failed:", e.message); }
  }
  let updated = null;
  if (readHazards().some((h) => idOf(h) === String(id))) {
    await mutateHazards((all) => {
      const h = all.find((x) => idOf(x) === String(id)); if (!h) return;
      if (addConfirm) { h.confirmedBy = Array.from(new Set([...(h.confirmedBy || []), addConfirm])); } else Object.assign(h, set);
      h.updatedAt = new Date().toISOString(); updated = h;
    });
  }
  return updated;
}
// no reporter identity is ever sent to the map - only whether the viewer is the reporter / already confirmed it
const hazardView = (h, uid) => ({
  id: idOf(h), type: h.type, note: h.note || "", latitude: h.latitude, longitude: h.longitude, createdAt: h.createdAt,
  confirmations: (h.confirmedBy || []).length, mine: Boolean(uid) && String(h.userId) === uid, confirmedByMe: Boolean(uid) && (h.confirmedBy || []).includes(uid)
});
const hazardPosts = new Map();
function hazardAllowed(uid) {
  const now = Date.now(), hits = (hazardPosts.get(uid) || []).filter((t) => now - t < 3600000);
  if (hits.length >= 6) { hazardPosts.set(uid, hits); return false; }
  hits.push(now); hazardPosts.set(uid, hits); return true;
}
function pushEvent(req, payload) {
  try { const wss = req.app.get("wss"); if (wss) { const m = JSON.stringify(payload); wss.clients.forEach((c) => { if (c.readyState === 1) c.send(m); }); } } catch (e) { console.warn("⚠️ broadcast failed:", e.message); }
}

/* ---------- routes (specific paths first) ---------- */
router.get("/mine", async (req, res) => {
  try {
    const u = await needUser(req, res); if (!u) return;
    const rows = await listRecords({ userId: u.id });
    res.set("Cache-Control", "no-store");
    res.json({ success: true, sos: rows.slice(0, 20).map(forOwner) });
  } catch (err) { res.status(500).json({ success: false, message: "Could not load your SOS history" }); }
});

router.get("/active", async (req, res) => {
  try {
    const u = await needResponder(req, res); if (!u) return;
    const rows = await listRecords({ status: "active" });
    res.set("Cache-Control", "no-store");
    res.json({ success: true, sos: rows.slice(0, 50).map(forResponder) });
  } catch (err) { res.status(500).json({ success: false, message: "Could not load active alerts" }); }
});

router.get("/media/:file", async (req, res) => {
  try {
    const u = await needUser(req, res); if (!u) return;
    const file = String(req.params.file || "");
    if (!/^[\w.-]+$/.test(file) || file !== path.basename(file)) return res.status(400).json({ success: false, message: "Bad file name" });
    const rec = await findByMedia(`uploads/sos/${file}`);
    if (!rec) return res.status(404).json({ success: false, message: "File not found" });
    if (!isResponder(u) && String(rec.userId) !== u.id) return res.status(403).json({ success: false, message: "Not allowed" });
    res.set("Cache-Control", "private, no-store");
    const url = rec.imagePath === `uploads/sos/${file}` ? rec.imageUrl : rec.audioUrl;
    if (url) return cloudSend(res, url);
    res.sendFile(path.join(UPLOAD_DIR, file), (err) => { if (err && !res.headersSent) res.status(404).json({ success: false, message: "File not found" }); });
  } catch (err) { res.status(500).json({ success: false, message: "Could not load the file" }); }
});

router.patch("/:id/resolve", async (req, res) => {
  try {
    const u = await needUser(req, res); if (!u) return;
    const rec = await findRecord(req.params.id);
    if (!rec) return res.status(404).json({ success: false, message: "Alert not found" });
    if (!isResponder(u) && String(rec.userId) !== u.id) return res.status(403).json({ success: false, message: "Not allowed" });
    const updated = await updateRecord(req.params.id, { status: "resolved", resolvedAt: new Date().toISOString(), resolvedBy: u.id });
    if (!updated) return res.status(500).json({ success: false, message: "Could not update the alert" });
    res.json({ success: true, sos: isResponder(u) ? forResponder(updated) : forOwner(updated) });
  } catch (err) { res.status(500).json({ success: false, message: "Could not update the alert" }); }
});

/* delete one of your own alerts */
router.delete("/:id", async (req, res) => {
  try {
    const u = await needUser(req, res); if (!u) return;
    const id = req.params.id;
    const rec = await findRecord(id);
    if (!rec) return res.status(404).json({ success: false, message: "Alert not found" });
    if (String(rec.userId) !== u.id) return res.status(403).json({ success: false, message: "Not allowed" });
    if (mongoReady() && isObjectId(id)) await Sos.findByIdAndDelete(id);
    const at = memoryStore.findIndex((r) => idOf(r) === String(id));
    if (at >= 0) memoryStore.splice(at, 1);
    if (readFileStore().some((r) => idOf(r) === String(id))) {
      await mutateFileStore((all) => { const i = all.findIndex((r) => idOf(r) === String(id)); if (i >= 0) all.splice(i, 1); });
    }
    res.json({ success: true });
  } catch (err) { res.status(500).json({ success: false, message: "Could not delete the alert" }); }
});

/* ---------- hazard reports ---------- */
router.get("/hazards", async (req, res) => {
  try {
    const u = await currentUser(req);                 // optional: only used to mark "mine" / "confirmed by me"
    res.set("Cache-Control", "no-store");
    res.json({ success: true, hazards: (await listHazards()).map((h) => hazardView(h, u && u.id)) });
  } catch (err) { res.status(500).json({ success: false, message: "Could not load hazard reports" }); }
});

router.post("/hazards", async (req, res) => {
  try {
    const u = await needUser(req, res); if (!u) return;
    const b = req.body || {};
    const type = HAZARD_TYPES.includes(b.type) ? b.type : null;
    const lat = toNumber(b.latitude), lng = toNumber(b.longitude);
    if (!type) return res.status(400).json({ success: false, message: "Choose a hazard type" });
    if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) return res.status(400).json({ success: false, message: "Pick a valid location on the map" });
    if (!hazardAllowed(u.id)) return res.status(429).json({ success: false, message: "You have reported several hazards recently. Please try again later." });
    const h = await saveHazard({ userId: u.id, type, note: String(b.note || "").replace(/\s+/g, " ").trim().slice(0, 200), latitude: lat, longitude: lng, confirmedBy: [u.id] });
    pushEvent(req, { type: "NEW_HAZARD", id: idOf(h) });
    res.status(201).json({ success: true, hazard: hazardView(h, u.id) });
  } catch (err) { console.error("❌ hazard error:", err); res.status(500).json({ success: false, message: "Could not save the hazard report" }); }
});

router.post("/hazards/:id/confirm", async (req, res) => {
  try {
    const u = await needUser(req, res); if (!u) return;
    const h = await findHazard(req.params.id);
    if (!h || h.status !== "active") return res.status(404).json({ success: false, message: "Hazard not found" });
    const updated = await changeHazard(req.params.id, { addConfirm: u.id });
    if (!updated) return res.status(500).json({ success: false, message: "Could not confirm" });
    res.json({ success: true, hazard: hazardView(updated, u.id) });
  } catch (err) { res.status(500).json({ success: false, message: "Could not confirm" }); }
});

router.patch("/hazards/:id/resolve", async (req, res) => {
  try {
    const u = await needUser(req, res); if (!u) return;
    const h = await findHazard(req.params.id);
    if (!h) return res.status(404).json({ success: false, message: "Hazard not found" });
    if (!isResponder(u) && String(h.userId) !== u.id) return res.status(403).json({ success: false, message: "Only the reporter or a responder can clear this" });
    const updated = await changeHazard(req.params.id, { set: { status: "resolved", resolvedAt: new Date().toISOString() } });
    if (!updated) return res.status(500).json({ success: false, message: "Could not update" });
    pushEvent(req, { type: "NEW_HAZARD", id: String(req.params.id) });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ success: false, message: "Could not update" }); }
});

/* Offline-chat message -> text the saved contacts too */
router.post("/message", async (req, res) => {
  try {
    const b = req.body || {};
    const text = String(b.text || "").trim().slice(0, 300);
    if (!text) return res.status(400).json({ success: false, message: "Message is empty" });
    const lat = toNumber(b.latitude), lng = toNumber(b.longitude);
    const maps = lat !== null && lng !== null ? ` https://maps.google.com/?q=${lat},${lng}` : "";
    const phone = String(b.phone || "").slice(0, 20);
    const smsText = `${text}${maps}${phone && phone !== "NA" ? ` Call: ${phone}` : ""} - Sahayta chat`;
    const smsSent = await sendSMS(parseContacts(b.contacts), smsText, req.ip);
    res.json({ success: true, smsSent, smsConfigured: twilioConfigured() });
  } catch (err) {
    console.error("❌ message error:", err);
    res.status(500).json({ success: false, message: "Could not send message" });
  }
});

/* Addresses nearby phones on the same Wi-Fi / hotspot can open to join the chat */
router.get("/lan", (req, res) => {
  const port = req.socket.localPort;
  const urls = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family === "IPv4" && !i.internal) urls.push(`http://${i.address}:${port}/sos_emergency_activation.html`);
    }
  }
  res.json({ success: true, urls });
});

/* Everything (was public before - it exposed phone numbers and locations - now responders only) */
router.get("/", async (req, res) => {
  try {
    const u = await needResponder(req, res); if (!u) return;
    res.set("Cache-Control", "no-store");
    res.json({ success: true, sos: (await listRecords({})).slice(0, 200).map(forResponder) });
  } catch (err) { res.status(500).json({ success: false, message: "Could not load alerts" }); }
});
/* ---------- private share link (no login: the long random id is the key) ---------- */
async function findShared(id) {
  if (!/^[A-Za-z0-9_-]{24}$/.test(id)) return null;
  let r = null;
  if (mongoReady()) {
    try { r = await withTimeout(Sos.findOne({ shareId: id }).lean(), 5000, null); } catch (_) {}
  }
  r = r || [...memoryStore, ...readFileStore()].find((x) => x.shareId === id);
  return r && new Date(r.shareExpires) > new Date() ? r : null;
}
const privateHeaders = (res) => res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" });

router.get("/s/:id", async (req, res) => {
  privateHeaders(res);
  const r = await findShared(req.params.id);
  if (!r) return res.status(404).send("This link is invalid or has expired.");
  const base = `${req.baseUrl}/s/${req.params.id}`;
  res.type("html").send(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sahayta SOS</title>${r.imagePath ? `<meta property="og:title" content="Sahayta SOS"><meta property="og:image" content="${String(process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`).replace(/[^A-Za-z0-9:\/.\-]/g, "")}${base}/image"><meta property="og:image:type" content="image/jpeg">` : ""}
<body style="font-family:sans-serif;max-width:480px;margin:auto;padding:16px">
<h2>Sahayta SOS</h2>
${r.imagePath ? `<img src="${base}/image" alt="SOS photo" style="width:100%">` : ""}
${r.audioPath ? `<p>Voice note:</p><audio controls src="${base}/audio" style="width:100%"></audio>` : ""}
<p><a href="tel:112">Call 112</a></p></body>`);
});

router.get("/s/:id/:kind", async (req, res) => {
  privateHeaders(res);
  const r = await findShared(req.params.id);
  const rel = r && (req.params.kind === "image" ? r.imagePath : req.params.kind === "audio" ? r.audioPath : null);
  if (!rel) return res.sendStatus(404);
  const url = req.params.kind === "image" ? r.imageUrl : r.audioUrl;
  if (url) return cloudSend(res, url);
  res.sendFile(path.join(UPLOAD_DIR, path.basename(rel)), (err) => { if (err && !res.headersSent) res.sendStatus(404); });
});

router.post("/", handleUpload, createSOS);

export default router;