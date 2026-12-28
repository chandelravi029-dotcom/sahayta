
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import { cloudPut } from "../cloud.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const uploadDir = process.env.VERCEL
    ? "/tmp/community"
    : path.join(__dirname, "..", "uploads", "community");

fs.mkdirSync(uploadDir, { recursive: true });

// Configure evidence file uploads
const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, uploadDir);
    },

    filename: (_req, file, cb) => {
        const safe = file.originalname.replace(
            /[^a-zA-Z0-9._-]/g,
            "_"
        );

        cb(
            null,
            `${Date.now()}-${Math.random()
                .toString(36)
                .slice(2, 8)}-${safe}`
        );
    }
});

const upload = multer({
    storage,
    limits: {
        fileSize: 10 * 1024 * 1024,
        files: 5
    },
    fileFilter: (_req, file, cb) => {
        const allowed = [
            "image/png",
            "image/jpeg",
            "application/pdf"
        ];

        cb(null, allowed.includes(file.mimetype));
    }
});

// Evidence schema
const evidenceSchema = new mongoose.Schema(
    {
        name: String,
        type: String,
        size: Number,
        url: String
    },
    { _id: false }
);

// Community verification report schema
const verificationSchema = new mongoose.Schema(
    {
        type: {
            type: String,
            enum: [
                "shelter",
                "medical",
                "traffic",
                "safety",
                "resources",
                "other"
            ],
            required: true
        },

        urgency: {
            type: String,
            enum: [
                "critical",
                "high",
                "medium",
                "low"
            ],
            required: true
        },

        location: {
            type: String,
            required: true,
            trim: true,
            maxlength: 300
        },

        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2000
        },

        anonymous: {
            type: Boolean,
            default: false
        },

        reporterName: {
            type: String,
            default: "Community Contributor"
        },

        status: {
            type: String,
            enum: [
                "pending",
                "verified",
                "disputed",
                "needs_info"
            ],
            default: "pending"
        },

        confirmations: {
            type: Number,
            default: 0
        },

        disputes: {
            type: Number,
            default: 0
        },

        infoRequests: {
            type: Number,
            default: 0
        },

        verifiedAt: Date,

        evidence: {
            type: [evidenceSchema],
            default: []
        }
    },
    { timestamps: true }
);

const Verification =
    mongoose.models.CommunityVerification ||
    mongoose.model(
        "CommunityVerification",
        verificationSchema
    );

// MongoDB connection check
function dbReady() {
    return mongoose.connection.readyState === 1;
}

function requireDb(res) {
    if (!dbReady()) {
        res.status(503).json({
            success: false,
            message:
                "MongoDB is not connected. Check your MongoDB connection and restart the server."
        });

        return false;
    }

    return true;
}

// GET /api/community
router.get("/", (_req, res) => {
    res.json({
        success: true,
        message: "Sahayta community route working"
    });
});

// GET /api/community/stats
router.get("/stats", async (_req, res) => {
    if (!requireDb(res)) return;

    try {
        const start = new Date();
        start.setHours(0, 0, 0, 0);

        const [
            totalContributions,
            pendingReview,
            urgentRequests,
            verifiedToday
        ] = await Promise.all([
            Verification.countDocuments(),

            Verification.countDocuments({
                status: "pending"
            }),

            Verification.countDocuments({
                status: "pending",
                urgency: {
                    $in: ["critical", "high"]
                }
            }),

            Verification.countDocuments({
                status: "verified",
                verifiedAt: {
                    $gte: start
                }
            })
        ]);

        res.json({
            success: true,
            stats: {
                totalContributions,
                pendingReview,
                urgentRequests,
                verifiedToday
            }
        });
    } catch (error) {
        console.error("Community stats error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load community statistics."
        });
    }
});

// GET /api/community/verifications
router.get("/verifications", async (req, res) => {
    if (!requireDb(res)) return;

    try {
        const page = Math.max(
            1,
            Number(req.query.page) || 1
        );

        const limit = Math.min(
            50,
            Math.max(1, Number(req.query.limit) || 6)
        );

        const filter = {
            status: req.query.status === "verified" ? "verified" : "pending"
        };

        if (
            req.query.type &&
            req.query.type !== "all"
        ) {
            filter.type = req.query.type;
        }

        if (
            req.query.urgency &&
            req.query.urgency !== "all"
        ) {
            filter.urgency = req.query.urgency;
        }

        const [items, total, pendingCount] =
            await Promise.all([
                Verification.find(filter)
                    .sort({ createdAt: -1 })
                    .skip((page - 1) * limit)
                    .limit(limit)
                    .lean(),

                Verification.countDocuments(filter),

                Verification.countDocuments({
                    status: "pending"
                })
            ]);

        res.json({
            success: true,

            verifications: items.map(item => ({
                ...item,
                id: String(item._id)
            })),

            pendingCount,
            total,
            page,
            limit,
            hasMore: page * limit < total
        });
    } catch (error) {
        console.error(
            "Community verifications error:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Unable to load verification requests.",
            verifications: []
        });
    }
});

// Flood guard: 5 reports per hour per address
const posts = new Map();
function postLimit(req, res, next) {
    const now = Date.now();
    const hits = (posts.get(req.ip) || []).filter(t => now - t < 3600000);
    if (hits.length >= 5) return res.status(429).json({ success: false, message: "Too many reports. Please try again later." });
    posts.set(req.ip, [...hits, now]);
    next();
}

// POST /api/community/verifications
router.post(
    "/verifications",
    postLimit,
    upload.array("evidenceFiles", 5),
    async (req, res) => {
        if (!requireDb(res)) return;

        try {
            const {
                type,
                urgency,
                location,
                description
            } = req.body;

            if (
                !type ||
                !urgency ||
                !String(location || "").trim() ||
                !String(description || "").trim()
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Please complete all required fields."
                });
            }

            const allowedTypes = [
                "shelter",
                "medical",
                "traffic",
                "safety",
                "resources",
                "other"
            ];

            const allowedUrgency = [
                "critical",
                "high",
                "medium",
                "low"
            ];

            if (
                !allowedTypes.includes(type) ||
                !allowedUrgency.includes(urgency)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid report type or urgency."
                });
            }

            const files = await Promise.all((req.files || []).map(async file => ({
                name: file.originalname,
                type: file.mimetype,
                size: file.size,
                url:
                    (await cloudPut(file.path, { isPrivate: false })) ||
                    "/uploads/community/" + encodeURIComponent(file.filename)
            })));

            const item = await Verification.create({
                type,
                urgency,
                location: String(location).trim(),
                description: String(description).trim(),

                anonymous:
                    String(req.body.anonymous) === "true",

                evidence: files
            });

            res.status(201).json({
                success: true,
                message: "Report submitted",

                verification: {
                    ...item.toObject(),
                    id: String(item._id)
                }
            });
        } catch (error) {
            console.error(
                "Community report submission error:",
                error
            );

            res.status(500).json({
                success: false,
                message: "Unable to submit the report."
            });
        }
    }
);

// GET /api/community/impact
router.get("/impact", async (_req, res) => {
    if (!requireDb(res)) return;

    try {
        const recent = await Verification.find({
            status: "verified"
        })
            .sort({ verifiedAt: -1 })
            .limit(5)
            .lean();

        const grouped = await Verification.aggregate([
            {
                $match: {
                    confirmations: { $gt: 0 }
                }
            },
            {
                $group: {
                    _id: {
                        $cond: [
                            "$anonymous",
                            "Anonymous contributor",
                            "Community contributor"
                        ]
                    },
                    verifications: {
                        $sum: 1
                    }
                }
            },
            {
                $sort: {
                    verifications: -1
                }
            },
            {
                $limit: 5
            }
        ]);

        const contributors = grouped.map(item => ({
            name: item._id,
            verifications: item.verifications,

            // Internal illustrative score, not an independently
            // validated trustworthiness assessment.
            trustScore: Math.min(
                5,
                3 + item.verifications * 0.1
            )
        }));

        res.json({
            success: true,
            recent,
            contributors
        });
    } catch (error) {
        console.error("Community impact error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to load community impact.",
            recent: [],
            contributors: []
        });
    }
});

// Team review: needs ADMIN_KEY from .env in the x-admin-key header
router.patch("/verifications/:id", express.json(), async (req, res) => {
    const key = process.env.ADMIN_KEY;
    if (!key || req.get("x-admin-key") !== key) return res.status(403).json({ success: false });
    const { status } = req.body || {};
    if (!["verified", "disputed"].includes(status) || !mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false });
    try {
        const item = await Verification.findByIdAndUpdate(req.params.id, { status, verifiedAt: status === "verified" ? new Date() : null });
        res.status(item ? 200 : 404).json({ success: Boolean(item) });
    } catch { res.status(500).json({ success: false }); }
});

// Public feedback: counts only (one vote per device per report). Only the team can change the status.
const voted = new Set();
router.patch("/verifications/:id/:action", async (req, res) => {
    const field = { verify: "confirmations", confirm: "confirmations", dispute: "disputes", "more-info": "infoRequests" }[req.params.action];
    const { id } = req.params;
    if (!field || !mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid request" });
    const vote = `${req.ip}|${id}|${field}`;
    if (voted.has(vote)) return res.status(429).json({ success: false, message: "You already responded to this report" });
    try {
        const item = await Verification.findByIdAndUpdate(id, { $inc: { [field]: 1 } }, { new: true });
        if (!item) return res.status(404).json({ success: false, message: "Report not found" });
        voted.add(vote);
        res.json({ success: true, verification: item });
    } catch { res.status(500).json({ success: false, message: "Could not save" }); }
});

export default router;
