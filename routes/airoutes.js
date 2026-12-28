// ============================================
// SAHAYTA AI ROUTES
// ============================================

import express from "express";
import { analyzeEmergency } from "../services/aiService.js";

const router = express.Router();

// ============================================
// AI TEST ROUTE
// ============================================

router.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Sahayta AI route working"
    });
});

// ============================================
// ANALYZE EMERGENCY
// ============================================

router.post("/analyze", async (req, res) => {

    try {

        const { description } = req.body;

        if (
            !description ||
            typeof description !== "string" ||
            !description.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Emergency description is required."
            });
        }

        const result =
            await analyzeEmergency(description);

        return res.status(200).json(result);

    } catch (error) {

        console.error(
            "AI route error:",
            error
        );

        return res.status(200).json({
            success: false,
            message: "AI analysis unavailable.",
            category: "Other",
            severity: "High",
            priorityScore: 70,
            peopleAffected: 0,
            vulnerablePeople: [],
            recommendedAction:
                "Human verification required",
            reason:
                "AI service temporarily unavailable."
        });
    }
});

// ============================================
// EXPORT ROUTER
// ============================================

export default router;