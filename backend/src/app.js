require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const morgan = require("morgan");

const authRoutes = require("./routes/auth.routes");
const customerRoutes = require("./routes/customer.routes");
const customerRegistrationRoutes = require("./routes/customer-registration.routes");
const perangkatRoutes = require("./routes/perangkat.routes");
const tiketServisRoutes = require("./routes/tiket-servis.routes");
const diagnosisRoutes = require("./routes/diagnosis.routes");
const logPerbaikanRoutes = require("./routes/log-perbaikan.routes");
const sparepartRoutes = require("./routes/sparepart.routes");
const invoiceRoutes = require("./routes/invoice.routes");
const trackingRoutes = require("./routes/tracking.routes");
const dashboardRoutes = require("./routes/dashboard.routes");
const brandRoutes = require("./routes/brand.routes");
const userRoutes = require("./routes/user.routes");
const repairWikiRoutes = require("./routes/repair-wiki.routes");
const notificationRoutes = require("./routes/notification.routes");
const loanerRoutes = require("./routes/loaner.routes");
const rmaRoutes = require("./routes/rma.routes");
const realtimeRoutes = require("./routes/realtime.routes");
const chatRoutes = require("./routes/chat.routes");
const databaseRoutes = require("./routes/database.routes");
const staffSignatureRoutes = require("./routes/staffSignature.routes");
const sopRoutes = require("./routes/sop.routes");
const recruitmentRoutes = require("./routes/recruitment.routes");
const supplierRoutes = require("./routes/supplier.routes");
const activityLogRoutes = require("./routes/activity-log.routes");
const attendanceRoutes = require("./routes/attendance.routes");
const roleRoutes = require("./routes/role.routes");
const marketingRoutes = require("./routes/marketing.routes");
const financeRoutes = require("./routes/finance.routes");
const refurbishRoutes = require("./routes/refurbish.routes");
const whatsappRoutes = require("./routes/whatsapp.routes");
const activityLogger = require("./middleware/activityLogger");
const sanitizeRequest = require("./middleware/sanitizeRequest");
const errorHandler = require("./middleware/errorHandler");
const { generalApiLimiter } = require("./middleware/rateLimiter");
const { authenticate } = require("./middleware/auth");

const app = express();
const PORT = process.env.PORT || 5000;

// Trust proxy for Docker / Caddy reverse proxy (essential for correct IP in rate limiter & logs)
app.set("trust proxy", 1);

// 1. Security Headers (configured to allow cross-origin assets for uploads)
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// 2. HTTP Request Logger (redacts query ?token=... JWTs so SSE auth tokens never leak to container logs)
morgan.token("sanitized-url", (req) => {
    const raw = req.originalUrl || req.url || "";
    return raw.replace(/([?&]token=)[^&\s]+/gi, "$1[REDACTED]");
});
const morganFormat = process.env.NODE_ENV === "production"
    ? ':remote-addr - :remote-user [:date[clf]] ":method :sanitized-url HTTP/:http-version" :status :res[content-length] ":referrer" ":user-agent"'
    : ":method :sanitized-url :status :response-time ms - :res[content-length]";
app.use(morgan(morganFormat));

// 3. Response Compression (Gzip / Brotli)
app.use(compression());

// 4. CORS Whitelist
const allowedOrigins = [
    process.env.FRONTEND_URL,
    "http://localhost:5173",
    "http://localhost:3000",
    "https://staging.101.32.127.55.sslip.io",
    "https://staging.komputerawet.com",
    "https://komputerawet.com",
    "https://www.komputerawet.com",
    "capacitor://localhost",
    "ionic://localhost",
    "http://localhost",
    "https://localhost"
].filter(Boolean);

app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (mobile apps, curl, native Capacitor, server-side)
        if (!origin) return callback(null, true);
        if (
            allowedOrigins.includes(origin) || 
            origin.endsWith(".101.32.127.55.sslip.io") || 
            origin.endsWith(".komputerawet.com") ||
            /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        ) {
            return callback(null, true);
        }
        return callback(new Error("Akses ditolak oleh kebijakan CORS"));
    },
    credentials: true
}));

// 5. Body Parsers
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// 6. Global Request Sanitizer (Deep trim, normalize common fields, XSS protection)
app.use(sanitizeRequest);

// 7. General API Rate Limiter
app.use("/api", generalApiLimiter);

// 8. Static & Protected Media Uploads
// Sensitive employee data (attendance selfies, doctor notes / leave evidence) require authentication.
// Decode percent-encoded paths first to prevent /uploads/%61ttendance/... bypasses.
const uploadsRoot = require("path").join(__dirname, "../uploads");
app.use("/uploads", (req, res, next) => {
    let decodedPath;
    try {
        decodedPath = decodeURIComponent(req.path || "");
    } catch {
        return res.status(400).json({ message: "Path tidak valid" });
    }
    const normalized = require("path").posix.normalize(decodedPath).toLowerCase();
    if (
        normalized === "/attendance" ||
        normalized.startsWith("/attendance/") ||
        normalized === "/leaves" ||
        normalized.startsWith("/leaves/")
    ) {
        return authenticate(req, res, next);
    }
    return next();
}, express.static(uploadsRoot));

// 9. Activity Logger
app.use(activityLogger);

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/roles", roleRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/perangkat", perangkatRoutes);
app.use("/api/tiket-servis", tiketServisRoutes);
app.use("/api/sparepart", sparepartRoutes);
app.use("/api/customer", customerRoutes);
app.use("/api/customer-registration", customerRegistrationRoutes);
app.use("/api/brand", brandRoutes);
app.use("/api/diagnosis", diagnosisRoutes);
app.use("/api/log-perbaikan", logPerbaikanRoutes);
app.use("/api/invoice", invoiceRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/tracking", trackingRoutes);
app.use("/api/repair-wiki", repairWikiRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/loaner", loanerRoutes);
app.use("/api/rma", rmaRoutes);
app.use("/api/realtime", realtimeRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/database", databaseRoutes);
app.use("/api/staff-signatures", staffSignatureRoutes);
app.use("/api/sop", sopRoutes);
app.use("/api/recruitment", recruitmentRoutes);
app.use("/api/supplier", supplierRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/activity-logs", activityLogRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/marketing", marketingRoutes);
app.use("/api/finance", financeRoutes);
app.use("/api/refurbish", refurbishRoutes);
app.use("/api/whatsapp", whatsappRoutes);

// Health check endpoints
app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: Date.now() });
});

app.get("/", (req, res) => {
    res.json({ 
        message: "YVS Computer API - Running",
        environment: process.env.NODE_ENV || "development",
        status: "healthy"
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ message: "Endpoint tidak ditemukan" });
});

// Centralized Global Error Handler
app.use(errorHandler);

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server berjalan di port ${PORT}`);

    // Auto-backfill username untuk akun lama yang username-nya masih NULL di database
    (async () => {
        try {
            const prisma = require("./config/database");
            const nullUsers = await prisma.user.findMany({
                where: { username: null }
            });
            if (nullUsers && nullUsers.length > 0) {
                console.log(`[BOOT] Menemukan ${nullUsers.length} akun tanpa username. Memulai auto-backfill...`);
                for (const u of nullUsers) {
                    const baseUser = (u.email.split("@")[0] || `user${u.id}`)
                        .toLowerCase()
                        .replace(/[^a-z0-9._-]/g, "");
                    const exists = await prisma.user.findFirst({ where: { username: baseUser } });
                    const finalUser = exists ? `${baseUser}${u.id}` : baseUser;
                    await prisma.user.update({
                        where: { id: u.id },
                        data: { username: finalUser }
                    });
                    console.log(`[BOOT] -> Berhasil menetapkan username @${finalUser} untuk ${u.email}`);
                }
            }
        } catch (err) {
            console.warn("[BOOT] Catatan: Auto-backfill username dilewati:", err.message);
        }
    })();
});

module.exports = app;
