// Node-based smoke test against a running api instance, using the
// actual built package (dist/index.js) — proves the real published
// artifact works, not just the TypeScript source.
import { Cryden, CrydenError, MemoryStorageAdapter } from "../dist/index.js";

const baseUrl = process.argv[2];
if (!baseUrl) {
  console.error("usage: node main.mjs <base-url>");
  process.exit(1);
}

const email = `sdk-smoketest-${Date.now()}@example.com`;
const password = "SmokeTestPass123!";

// Node has no localStorage — explicit MemoryStorageAdapter, proving
// the pluggable-storage design actually works, not just compiles.
const cryden = new Cryden({ baseUrl, storage: new MemoryStorageAdapter() });

let failed = false;
async function check(name, fn) {
  try {
    await fn();
    console.log(`OK   ${name}`);
  } catch (err) {
    console.log(`FAIL ${name}: ${err.message}`);
    failed = true;
    process.exit(1);
  }
}

await check("signup", async () => {
  const result = await cryden.signUp(email, password);
  if (!result.user_id) throw new Error("expected user_id in response");
});

await check("duplicate signup rejected with correct error code", async () => {
  try {
    await cryden.signUp(email, password);
    throw new Error("expected an error, got success");
  } catch (err) {
    if (!(err instanceof CrydenError)) throw err;
    if (err.code !== "user_exists") throw new Error(`expected user_exists, got ${err.code}`);
  }
});

await check("login", async () => {
  const tokens = await cryden.login(email, password);
  if (!tokens.accessToken || !tokens.refreshToken) throw new Error("expected both tokens");
});

await check("isAuthenticated reflects stored tokens", async () => {
  if (!cryden.isAuthenticated()) throw new Error("expected isAuthenticated() to be true after login");
});

await check("wrong password rejected with correct error code", async () => {
  try {
    await cryden.login(email, "wrong-password");
    throw new Error("expected an error, got success");
  } catch (err) {
    if (!(err instanceof CrydenError)) throw err;
    if (err.code !== "invalid_credentials") throw new Error(`expected invalid_credentials, got ${err.code}`);
  }
});

await check("verify (authenticated request)", async () => {
  const result = await cryden.verify();
  if (!result.user_id) throw new Error("expected user_id in verify response");
});

await check("listSessions (authenticated request)", async () => {
  const sessions = await cryden.listSessions();
  if (!Array.isArray(sessions)) throw new Error("expected an array of sessions");
  if (sessions.length < 1) throw new Error("expected at least 1 active session");
});

await check("changePassword clears local tokens (matches engine's revoke-all-sessions behavior)", async () => {
  await cryden.changePassword(password, "NewSmokeTestPass456!");
  if (cryden.isAuthenticated()) {
    throw new Error("expected isAuthenticated() to be false after changePassword");
  }
});

await check("old access token now invalid after changePassword", async () => {
  try {
    await cryden.verify();
    throw new Error("expected an error, got success — old session should be dead");
  } catch (err) {
    if (!(err instanceof CrydenError)) throw err;
    // Correctly reports "not authenticated" locally since tokens were cleared
    if (err.code !== "invalid_access_token") throw new Error(`expected invalid_access_token, got ${err.code}`);
  }
});

if (!failed) {
  console.log("\nALL CHECKS PASSED");
}
