import { startChatServer } from "./chatserver.js";

import express from "express";
import path from "path";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "url";

// Existing Sahayta routes
import authRoutes from "./routes/authroutes.js";
import sosRoutes from "./routes/sosroutes.js";
import locationRoutes from "./routes/locationroutes.js";
import resourceRoutes from "./routes/resourceroutes.js";
import alertRoutes from "./routes/alertroutes.js";
import aiRoutes from "./routes/airoutes.js";

// Community Verification Center route
import communityRoutes from "./routes/communityroutes.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// -------------------------------
// MIDDLEWARE
// -------------------------------

app.use(cors());

app.use(express.json({ limit: "2mb" }));

app.use(
    express.urlencoded({
        extended: true,
        limit: "2mb"
    })
);

// Never hand out private files (accounts, SOS data, keys) as static files
app.use((req, res, next) => {
    let p;
    try { p = decodeURIComponent(req.path).replace(/\\/g, "/").toLowerCase(); }
    catch { return res.sendStatus(400); }
    if (p.startsWith("/api/")) return next();
    const privateDir = /\/(data|routes|models|controllers|services|node_modules|_backup[^/]*)(\/|$)|\/uploads[. ]*\/+sos/.test(p);
    const badType = /\./.test(p) && !/\.(html|css|js|png|jpe?g|gif|webp|svg|ico|mp4|webm|pdf|woff2?)$/.test(p);
    if (/\/uploads\/.*\.(html?|svg|js)[. ]*$/.test(p) || privateDir || badType || p === "/server.js") return res.sendStatus(404);
    next();
});

// Serve HTML, CSS, JavaScript and uploaded community evidence
app.use(express.static(__dirname));

// -------------------------------
// API ROUTES
// -------------------------------

// Vercel: connect to MongoDB (once per instance) before handling a request
let dbPromise = null;
function connectDb() {
    const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
    if (!uri || mongoose.connection.readyState === 1) return Promise.resolve();
    dbPromise ||= mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 })
        .catch((e) => console.error("MongoDB connection failed:", e.message))
        .finally(() => { dbPromise = null; });
    return dbPromise;
}
if (process.env.VERCEL) {
    app.set("trust proxy", 1);
    app.use(async (_req, _res, next) => { await connectDb(); next(); });
}

app.use("/api/auth", authRoutes);
app.use("/api/sos", sosRoutes);
app.use("/api/location", locationRoutes);
app.use("/api/resources", resourceRoutes);
app.use("/api/alerts", alertRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/community", communityRoutes);
// Server health check
app.get("/health", (_req, res) => {
    res.json({
        success: true,
        message: "Sahayta server is running",
        database:
            mongoose.connection.readyState === 1
                ? "connected"
                : "disconnected"
    });
});


// Database status endpoint
app.get("/db-check", (_req, res) => {
    const connected =
        mongoose.connection.readyState === 1;

    res.status(connected ? 200 : 503).json({
        success: connected,
        message: connected
            ? "MongoDB is connected"
            : "MongoDB is not connected",
        readyState: mongoose.connection.readyState
    });
});

// -------------------------------
// HOME PAGE
// -------------------------------

app.get("/", (_req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

// Serve other HTML pages by filename
app.get("/:page.html", (req, res, next) => {
    const pageName = req.params.page;

    // Only serve simple filenames from the project root
    if (
        !/^[a-zA-Z0-9_-]+$/.test(pageName)
    ) {
        return res.status(400).send("Invalid page name");
    }

    const filePath = path.join(
        __dirname,
        `${pageName}.html`
    );

    res.sendFile(filePath, (error) => {
        if (error) {
            next();
        }
    });
});

// -------------------------------
// 404 HANDLER
// -------------------------------

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found",
        path: req.originalUrl
    });
});

// -------------------------------
// ERROR HANDLER
// -------------------------------

app.use((err, req, res, next) => {
    console.error("SERVER ERROR:", err);

    if (res.headersSent) {
        return next(err);
    }

    // Handle file-upload errors from Multer
    if (err.name === "MulterError") {
        return res.status(400).json({
            success: false,
            message: err.message
        });
    }

    res.status(err.status || 500).json({
        success: false,
        message:
            process.env.NODE_ENV === "development"
                ? err.message
                : "Internal server error"
    });
});

// -------------------------------
// DATABASE + SERVER STARTUP
// -------------------------------

async function startServer() {
    try {
        const mongoUri =
            process.env.MONGODB_URI ||
            process.env.MONGO_URI;

        if (mongoUri) {
            await mongoose.connect(mongoUri);

            console.log("MongoDB connected successfully");
        } else {
            console.warn(
                "WARNING: MONGODB_URI/MONGO_URI is missing. " +
                "The server will start, but database features will not work."
            );
        }

        app.listen(PORT, () => {
            console.log("==================================");
            console.log("SAHAYTA SERVER STARTED");
            console.log(`URL: http://localhost:${PORT}`);
            console.log(
                `MongoDB: ${
                    mongoose.connection.readyState === 1
                        ? "Connected"
                        : "Disconnected"
                }`
            );
            console.log("==================================");
        });
    } catch (error) {
        console.error(
            "MongoDB connection failed:",
            error.message
        );

        // Keep the web server running so health checks
        // can show the database connection problem.
        app.listen(PORT, () => {
            console.log(
                `Sahayta server running at http://localhost:${PORT}`
            );
            console.log(
                "Database features are unavailable until MongoDB connects."
            );
        });
    }
}

if (!process.env.VERCEL) {
    startServer();
    startChatServer(); // offline chat relay on port 3001
}

export default app;
