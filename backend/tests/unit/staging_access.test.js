const { test } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { isPublicDemoPassword, allowsStagingDemoLogin, stagingSessionClaims, verifySessionToken } = require("../../src/utils/stagingAccess");

test("staging rejects tokens from the old demo login and accepts private sign-ins", () => {
    const previous = { APP_ENV: process.env.APP_ENV, JWT_SECRET: process.env.JWT_SECRET };
    process.env.APP_ENV = "staging";
    process.env.JWT_SECRET = "test-signing-secret";
    try {
        const oldSession = jwt.sign({ id: 1 }, process.env.JWT_SECRET);
        const privateSession = jwt.sign({ id: 1, ...stagingSessionClaims() }, process.env.JWT_SECRET);
        assert.throws(() => verifySessionToken(oldSession), { name: "JsonWebTokenError" });
        assert.equal(verifySessionToken(privateSession).id, 1);
        assert.equal(isPublicDemoPassword("password123"), true);
        assert.equal(isPublicDemoPassword("only-an-example-of-a-private-password"), false);
        process.env.APP_ENV = "production";
        assert.equal(verifySessionToken(oldSession).id, 1);
    } finally {
        for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test("demo credentials belong to the named staging accounts and can be disabled with their sessions", () => {
    const previous = Object.fromEntries(["APP_ENV", "JWT_SECRET", "STAGING_DEMO_LOGIN"].map(name => [name, process.env[name]]));
    process.env.APP_ENV = "staging";
    process.env.JWT_SECRET = "test-signing-secret";
    process.env.STAGING_DEMO_LOGIN = "true";
    try {
        assert.equal(allowsStagingDemoLogin("admin", "password123"), true);
        assert.equal(allowsStagingDemoLogin("arni", "password123"), false);
        assert.equal(allowsStagingDemoLogin("another-account", "password123"), false);
        const demo = jwt.sign({ id: 1, ...stagingSessionClaims(true) }, process.env.JWT_SECRET);
        assert.equal(verifySessionToken(demo).stagingDemoSession, true);
        process.env.STAGING_DEMO_LOGIN = "false";
        assert.throws(() => verifySessionToken(demo), { name: "JsonWebTokenError" });
        assert.equal(allowsStagingDemoLogin("admin", "password123"), false);
        process.env.APP_ENV = "production";
        process.env.STAGING_DEMO_LOGIN = "true";
        assert.equal(allowsStagingDemoLogin("admin", "password123"), false);
        assert.throws(() => verifySessionToken(demo), { name: "JsonWebTokenError" });
    } finally {
        for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});
