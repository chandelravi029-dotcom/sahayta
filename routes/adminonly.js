// Team-only routes: the x-admin-key header must match ADMIN_KEY
export function adminOnly(req, res, next) {
  const key = process.env.ADMIN_KEY;
  if (!key || req.get("x-admin-key") !== key) return res.status(403).json({ success: false, message: "Not allowed" });
  next();
}
