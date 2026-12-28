/* Cloudinary storage for SOS photos, voice notes and report evidence (used when CLOUDINARY_URL is set) */
import { Readable } from "stream";

async function sdk() {
  const { v2 } = await import("cloudinary");
  v2.config(true); // re-read CLOUDINARY_URL after dotenv has loaded
  return v2;
}
export const cloudOn = () => Boolean(process.env.CLOUDINARY_URL);

/* private files get a signed URL that only the server uses */
export async function cloudPut(file, { isPrivate = true } = {}) {
  if (!cloudOn()) return null;
  const c = await sdk();
  const r = await c.uploader.upload(file, { resource_type: "auto", folder: "sahayta", type: isPrivate ? "authenticated" : "upload" });
  return isPrivate
    ? c.url(r.public_id, { resource_type: r.resource_type, type: "authenticated", sign_url: true, secure: true, format: r.format, version: r.version })
    : r.secure_url;
}

/* stream a stored file through our own server, so login / expiry checks still apply */
export async function cloudSend(res, url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return res.sendStatus(404);
    res.type(r.headers.get("content-type") || "application/octet-stream");
    Readable.fromWeb(r.body).pipe(res);
  } catch { if (!res.headersSent) res.sendStatus(502); }
}
