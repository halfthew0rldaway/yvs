const crypto = require("crypto");
const jwt = require("jsonwebtoken");

// These public credentials belong only to the named demo accounts.
const ownerDemoPasswords = new Map([
    ["arni", "0a833d1f38244c283d158dda9484c6f836b34e4cca0d0bd51012f32b985969d6"],
    ["vivero", "ea46db7038489e27f365a291d032b6f7c02158758dbae79b93552a510acd737e"],
]);
const staffDemoAccounts = new Set(["admin", "siti.admin", "teknisi1"]);
const staffDemoPassword = "ef92b778bafe771e89245b89ecbc08a44a4e166c06659911881f383d4473e94f";
const publicDemoPasswords = new Set([...ownerDemoPasswords.values(), staffDemoPassword]);

function passwordFingerprint(password) {
    return typeof password === "string" ? crypto.createHash("sha256").update(password).digest("hex") : null;
}

function isStaging() {
    return process.env.APP_ENV === "staging";
}

function isPublicDemoPassword(password) {
    return publicDemoPasswords.has(passwordFingerprint(password));
}

function stagingDemoEnabled() {
    return isStaging() && process.env.STAGING_DEMO_LOGIN === "true";
}

function allowsStagingDemoLogin(username, password) {
    if (!stagingDemoEnabled()) return false;
    const expected = ownerDemoPasswords.get(username) || (staffDemoAccounts.has(username) ? staffDemoPassword : null);
    return Boolean(expected && expected === passwordFingerprint(password));
}

function stagingSessionClaims(demoSession = false) {
    if (!isStaging()) return {};
    return demoSession ? { privateStagingSession: true, stagingDemoSession: true } : { privateStagingSession: true };
}

function verifySessionToken(token) {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    if (isStaging() && claims.privateStagingSession !== true) {
        throw new jwt.JsonWebTokenError("Sesi staging lama. Silakan login kembali.");
    }
    if (claims.stagingDemoSession && !stagingDemoEnabled()) {
        throw new jwt.JsonWebTokenError("Sesi demo staging telah dinonaktifkan.");
    }
    return claims;
}

module.exports = { isStaging, isPublicDemoPassword, allowsStagingDemoLogin, stagingSessionClaims, verifySessionToken };
