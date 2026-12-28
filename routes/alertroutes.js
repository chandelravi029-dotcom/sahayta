import express from "express";
import { adminOnly } from "./adminonly.js";
import { getAlerts, addAlert } from "../controllers/alertcontroller.js";

const router = express.Router();

router.get("/", getAlerts);
router.post("/", adminOnly, addAlert);

export default router;
