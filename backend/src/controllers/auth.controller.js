const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const prisma = require("../config/database");
const { recordActivity } = require("../services/activityLog.service");
const { normalizeEmail, normalizeName } = require("../utils/normalize");
const { getAuthorization } = require("../services/authorization.service");
const { isStaging, isPublicDemoPassword, allowsStagingDemoLogin, stagingSessionClaims } = require("../utils/stagingAccess");
const { normalizeSpecialties } = require("../utils/technicianSpecialties");

const AVATARS_DIR = path.resolve(__dirname, "../../uploads/avatars");

function isSafeAvatarPath(val) {
    if (val === null || val === "") return true;
    if (typeof val !== "string" || !val.startsWith("/uploads/avatars/")) return false;
    const filename = val.slice("/uploads/avatars/".length);
    if (!filename || filename.includes("/") || filename.includes("\\") || filename.includes("..")) return false;
    const resolved = path.resolve(AVATARS_DIR, filename);
    return resolved.startsWith(AVATARS_DIR + path.sep);
}

function safeUnlinkAvatar(fotoProfile) {
    if (!fotoProfile || !isSafeAvatarPath(fotoProfile)) return;
    const filename = fotoProfile.slice("/uploads/avatars/".length);
    const oldFilePath = path.resolve(AVATARS_DIR, filename);
    if (oldFilePath.startsWith(AVATARS_DIR + path.sep) && fs.existsSync(oldFilePath)) {
        try { fs.unlinkSync(oldFilePath); } catch (_) {}
    }
}

async function serializeAuthUser(user) {
    const authorization = await getAuthorization(user.id);
    return {
        id: user.id,
        nama: user.nama,
        username: user.username || (user.email ? user.email.split("@")[0] : `user${user.id}`),
        email: user.email,
        role: user.role,
        spesialisasi: normalizeSpecialties(authorization?.spesialisasi ?? user.spesialisasi),
        foto_profile: user.foto_profile || null,
        is_super_admin: Boolean(authorization?.is_super_admin),
        roles: authorization?.roles || [],
        permissions: authorization?.permissions || []
    };
}

async function findLoginUser(identifier, client = prisma) {
    const cleanId = identifier.toLowerCase();
    // Exact identity always wins. Legacy aliases must never shadow a custom username.
    const exactUsername = await client.user.findUnique({ where: { username: cleanId } });
    if (exactUsername) return exactUsername;
    const exactEmail = await client.user.findUnique({ where: { email: cleanId } });
    if (exactEmail) return exactEmail;
    if (!cleanId.includes("@")) {
        const workshopEmail = await client.user.findUnique({ where: { email: `${cleanId}@workshop.com` } });
        if (workshopEmail) return workshopEmail;
    }

    const aliases = {
        pimpinan: ["arni", "vivero"], superadmin: ["arni", "vivero"],
        arni: ["arni"], owner2: ["arni"], "arni.owner": ["arni"],
        vivero: ["vivero"], owner3: ["vivero"], "vivero.owner": ["vivero"],
        manajer: ["manajer"], maryam: ["manajer"], admin: ["admin"],
        siti: ["siti", "siti.admin"],
        teknisi1: ["teknisi1"], budi: ["teknisi1"]
    };
    for (const username of aliases[cleanId] || []) {
        const user = await client.user.findUnique({ where: { username } });
        if (user) return user;
    }
    const aliasEmails = {
        pimpinan: ["arni@workshop.com", "vivero@workshop.com"],
        superadmin: ["arni@workshop.com", "vivero@workshop.com"],
        arni: ["arni@workshop.com", "arni.owner@workshop.com"],
        owner2: ["arni@workshop.com", "arni.owner@workshop.com"],
        "arni.owner": ["arni@workshop.com", "arni.owner@workshop.com"],
        vivero: ["vivero@workshop.com"], owner3: ["vivero@workshop.com"],
        "vivero.owner": ["vivero@workshop.com"],
        manajer: ["manajer@workshop.com"], maryam: ["manajer@workshop.com"],
        admin: ["admin@workshop.com"],
        siti: ["siti@workshop.com", "siti.admin@workshop.com"],
        teknisi1: ["teknisi1@workshop.com"],
        budi: ["teknisi1@workshop.com"]
    };
    for (const email of aliasEmails[cleanId] || []) {
        const user = await client.user.findUnique({ where: { email } });
        if (user) return user;
    }
    return null;
}

// Login (Utama: Username, tetap mendukung Email sebagai alternatif)
async function login(req, res) {
    try {
        const { username, email, password, rememberMe } = req.body;
        const identifier = (username || email || "").trim();

        if (!identifier || !password) {
            return res.status(400).json({ message: "Username dan password wajib diisi" });
        }

        const cleanId = identifier.toLowerCase();
        const demoSession = isStaging() && isPublicDemoPassword(password);
        if (demoSession && !allowsStagingDemoLogin(cleanId, password)) {
            return res.status(401).json({ message: "Username atau password salah" });
        }

        const user = await findLoginUser(identifier);
        if (!user) {
            return res.status(401).json({ message: "Username atau password salah" });
        }

        if (user.is_active === false) {
            return res.status(403).json({
                message: "Akun ini telah dinonaktifkan (mantan staf). Hubungi Pimpinan/Super Admin.",
                code: "ACCOUNT_DEACTIVATED"
            });
        }

        const valid = demoSession ? user.username === cleanId : await bcrypt.compare(password, user.password);
        if (!valid) {
            return res.status(401).json({ message: "Username atau password salah" });
        }

        // Auto-heal: jika username di database masih NULL (akun sebelum migrasi), sinkronkan otomatis dari email prefix atau identifier
        if (!user.username) {
            const rawPrefix = user.email ? user.email.split("@")[0] : (cleanId.includes("@") ? cleanId.split("@")[0] : cleanId);
            const fallbackUsername = (rawPrefix || `user${user.id}`).replace(/[^a-z0-9._-]/g, "") || `user${user.id}`;
            try {
                await prisma.user.update({
                    where: { id: user.id },
                    data: { username: fallbackUsername }
                });
                user.username = fallbackUsername;
            } catch (_) {}
        }

        // Ingat Saya: 30 hari vs 1 hari (atau JWT_EXPIRES_IN)
        const expiresIn = rememberMe ? "30d" : (process.env.JWT_EXPIRES_IN || "1d");
        const resolvedUsername = user.username || (user.email ? user.email.split("@")[0] : `user${user.id}`);

        const token = jwt.sign(
            { id: user.id, nama: user.nama, username: resolvedUsername, email: user.email, role: user.role, auth_version: user.auth_version ?? 0, ...stagingSessionClaims(demoSession) },
            process.env.JWT_SECRET,
            { expiresIn }
        );

        // Catat aktivitas login ke Audit Log
        await recordActivity({
            userId: user.id,
            userNama: user.nama,
            action: `Masuk ke dalam sistem (Login: ${resolvedUsername})${rememberMe ? " [Ingat Saya: Aktif]" : ""}`,
            entity: "user"
        });

        return res.json({
            message: "Login berhasil",
            token,
            rememberMe: Boolean(rememberMe),
            expiresIn,
            user: await serializeAuthUser({ ...user, username: resolvedUsername }),
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Refresh token / perpanjang masa aktif sesi
async function refreshSession(req, res) {
    try {
        const user = await prisma.user.findUnique({
            where: { id: req.user.id },
            select: { id: true, nama: true, username: true, email: true, role: true, foto_profile: true, auth_version: true },
        });

        if (!user) {
            return res.status(404).json({ message: "User tidak ditemukan" });
        }

        const rememberMe = req.body?.rememberMe ?? false;
        const expiresIn = rememberMe ? "30d" : (process.env.JWT_EXPIRES_IN || "1d");
        const resolvedUsername = user.username || (user.email ? user.email.split("@")[0] : `user${user.id}`);

        const token = jwt.sign(
            { id: user.id, nama: user.nama, username: resolvedUsername, email: user.email, role: user.role, auth_version: user.auth_version ?? 0, ...stagingSessionClaims(req.user.stagingDemoSession === true) },
            process.env.JWT_SECRET,
            { expiresIn }
        );

        return res.json({
            message: "Sesi berhasil diperbarui",
            token,
            rememberMe: Boolean(rememberMe),
            expiresIn,
            user: await serializeAuthUser({ ...user, username: resolvedUsername }),
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal memperbarui sesi", error: error.message });
    }
}

// Logout (client-side, token dihapus di frontend)
async function logout(req, res) {
    if (req.user) {
        await recordActivity({
            userId: req.user.id,
            userNama: req.user.nama || req.user.username || "Staff",
            action: "Keluar dari sistem (Logout)",
            entity: "user"
        });
    }
    return res.json({ message: "Logout berhasil" });
}

// Mengambil data user yang sedang login
async function me(req, res) {
    try {
        const user = await prisma.user.findUnique({
            where: { id: req.user.id },
            select: { id: true, nama: true, username: true, email: true, role: true, foto_profile: true },
        });

        if (!user) {
            return res.status(404).json({ message: "User tidak ditemukan" });
        }

        return res.json(await serializeAuthUser(user));
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Update Profil (Nama, Email, Password, Foto Profile)
async function updateProfile(req, res) {
    try {
        const { nama, username, email, currentPassword, newPassword, foto_profile } = req.body;
        const userId = req.user.id;

        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user) return res.status(404).json({ message: "User tidak ditemukan" });

        const dataToUpdate = {};

        // Validasi dan update username jika diubah
        if (username && username.trim().toLowerCase() !== (user.username || "").toLowerCase()) {
            const cleanUsername = username.trim().toLowerCase();
            const existingUser = await prisma.user.findFirst({ where: { username: cleanUsername } });
            if (existingUser) return res.status(400).json({ message: "Username sudah digunakan oleh akun lain" });
            dataToUpdate.username = cleanUsername;
        }

        // Validasi dan update email jika diubah
        const cleanEmail = email ? normalizeEmail(email) : undefined;
        if (cleanEmail && cleanEmail !== user.email) {
            const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
            if (existingUser) return res.status(400).json({ message: "Email sudah digunakan oleh akun lain" });
            dataToUpdate.email = cleanEmail;
        }

        if (nama) dataToUpdate.nama = normalizeName(nama);
        if (foto_profile !== undefined) {
            if (!isSafeAvatarPath(foto_profile)) {
                return res.status(400).json({ message: "Path foto profil tidak valid" });
            }
            dataToUpdate.foto_profile = foto_profile || null;
        }

        // Ubah password jika form diisi
        if (newPassword && !currentPassword) {
            return res.status(400).json({ message: "Password lama wajib diisi untuk mengubah password" });
        }
        if (currentPassword && !newPassword) {
            return res.status(400).json({ message: "Password baru wajib diisi" });
        }
        if (currentPassword && newPassword) {
            const valid = await bcrypt.compare(currentPassword, user.password);
            if (!valid) return res.status(400).json({ message: "Password lama tidak sesuai" });
            if (isStaging() && isPublicDemoPassword(newPassword)) {
                return res.status(400).json({ message: "Gunakan kata sandi pribadi untuk staging." });
            }
            if (newPassword.length < 6) return res.status(400).json({ message: "Password baru minimal 6 karakter" });
            
            dataToUpdate.password = await bcrypt.hash(newPassword, 10);
            dataToUpdate.auth_version = { increment: 1 };
        }

        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: dataToUpdate,
            select: { id: true, nama: true, username: true, email: true, role: true, foto_profile: true }
        });

        await recordActivity({
            userId: req.user.id,
            userNama: updatedUser.nama,
            action: `Memperbarui profil akun (Nama: ${updatedUser.nama}, Email: ${updatedUser.email})`,
            entity: "user"
        });

        return res.json({ message: "Profil berhasil diperbarui", user: updatedUser });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan sistem", error: error.message });
    }
}

// Upload & update foto profil user aktif
async function uploadProfilePhoto(req, res) {
    try {
        const userId = req.user.id;
        if (!req.file) {
            return res.status(400).json({ message: "Tidak ada file foto yang diunggah" });
        }

        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user) return res.status(404).json({ message: "User tidak ditemukan" });

        // Hapus avatar lama jika ada dan file berada di local uploads/avatars/
        safeUnlinkAvatar(user.foto_profile);

        const newAvatarUrl = `/uploads/avatars/${req.file.filename}`;

        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: { foto_profile: newAvatarUrl },
            select: { id: true, nama: true, username: true, email: true, role: true, foto_profile: true }
        });

        await recordActivity({
            userId: req.user.id,
            userNama: updatedUser.nama,
            action: "Memperbarui foto profil akun",
            entity: "user"
        });

        return res.json({
            message: "Foto profil berhasil diperbarui",
            foto_profile: newAvatarUrl,
            user: updatedUser
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal mengunggah foto profil", error: error.message });
    }
}

// Hapus foto profil user aktif (kembali ke avatar inisial)
async function removeProfilePhoto(req, res) {
    try {
        const userId = req.user.id;
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user) return res.status(404).json({ message: "User tidak ditemukan" });

        safeUnlinkAvatar(user.foto_profile);

        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: { foto_profile: null },
            select: { id: true, nama: true, username: true, email: true, role: true, foto_profile: true }
        });

        await recordActivity({
            userId: req.user.id,
            userNama: updatedUser.nama,
            action: "Menghapus foto profil akun",
            entity: "user"
        });

        return res.json({
            message: "Foto profil berhasil dihapus",
            user: updatedUser
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menghapus foto profil", error: error.message });
    }
}

module.exports = { login, logout, refreshSession, me, updateProfile, uploadProfilePhoto, removeProfilePhoto, findLoginUser };
