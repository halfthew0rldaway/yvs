const crypto = require("crypto");
const jwt = require("jsonwebtoken");

// Fingerprints of the passwords distributed by previous demo builds.
const publicDemoPasswords = new Set([
    "0a833d1f38244c283d158dda9484c6f836b34e4cca0d0bd51012f32b985969d6",
    "ea46db7038489e27f365a291d032b6f7c02158758dbae79b93552a510acd737e",
    "ef92b778bafe771e89245b89ecbc08a44a4e166c06659911881f383d4473e94f",
]);

function isStaging() {
    return process.env.APP_ENV === "staging";
}

function isPublicDemoPassword(password) {
    return typeof password === "string"
        && publicDemoPasswords.has(crypto.createHash("sha256").update(password).digest("hex"));
}

function stagingSessionClaims() {
    return isStaging() ? { privateStagingSession: true } : {};
}

function verifySessionToken(token) {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    if (isStaging() && claims.privateStagingSession !== true) {
        throw new jwt.JsonWebTokenError("Sesi staging lama. Silakan login kembali.");
    }
    return claims;
}

module.exports = { isStaging, isPublicDemoPassword, stagingSessionClaims, verifySessionToken };
