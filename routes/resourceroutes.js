import express from "express";
import Resource from "../models/resource.js";

const router = express.Router();

/* GET ALL (with category filter) */
router.get("/", async (req, res) => {
  try {
    const filter = {};

    if (req.query.category) {
      filter.category = req.query.category;
    }

    const resources = await Resource.find(filter);
    res.json(resources);
  } catch (error) {
    res.status(500).json({
      message: "Server error",
      error: error.message,
    });
  }
});

/* CREATE - only your team: needs ADMIN_KEY from .env in the x-admin-key header */
router.post("/", async (req, res) => {
  const key = process.env.ADMIN_KEY;
  if (!key || req.get("x-admin-key") !== key) return res.status(403).json({ success: false, message: "Not allowed" });
  try {
    const resource = await Resource.create(req.body);
    res.status(201).json({ success: true, resource });
  } catch (error) {
    res.status(400).json({ success: false, message: "Invalid resource" });
  }
});

export default router; // ✅ THIS WAS MISSING
