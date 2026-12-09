const { test } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { isPublicDemoPassword, stagingSessionClaims, verifySessionToken } = require("../../src/utils/stagingAccess");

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
