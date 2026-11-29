import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = await mkdtemp(path.join(os.tmpdir(), "hmlnd-studio-security-"));
const port = 43600 + Math.floor(Math.random() * 500);
const origin = `http://127.0.0.1:${port}`;
const siteUrl = "https://hmlnd.netlify.app";
const secret = `security-smoke-${randomUUID()}-${randomUUID()}`;
let child;
let output = "";

function signProxy({ deployContext = "production", exp = Math.floor(Date.now() / 1000) + 30, url = siteUrl } = {}) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ deploy_context: deployContext, exp, iss: "netlify", netlify_id: randomUUID(), site_url: url }),
  ).toString("base64url");
  const body = `${header}.${payload}`;
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

async function request(route, { method = "GET", signed = true, token, originHeader, ip, body } = {}) {
  const headers = {};
  if (signed) headers["x-nf-sign"] = token || signProxy();
  if (originHeader !== undefined) headers.origin = originHeader;
  if (ip) headers["x-forwarded-for"] = ip;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(`${origin}${route}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { response, body: await response.json() };
}

try {
  child = spawn(process.execPath, [path.join(root, "scripts/studio-server.mjs")], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      STUDIO_API_PORT: "4310",
      STUDIO_DATA_DIR: dataDir,
      STUDIO_PIN_PEPPER: `pin-${secret}`,
      STUDIO_PROXY_SECRET: secret,
      STUDIO_PROXY_SITE_URL: siteUrl,
      STUDIO_ALLOWED_ORIGINS: `${siteUrl},https://hmlnd.com`,
      STUDIO_BOOTSTRAP_EMAIL: "security-smoke@test.invalid",
      STUDIO_BOOTSTRAP_PASSWORD: `temporary-${randomUUID()}-${randomUUID()}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  let healthy = false;
  for (let attempt = 0; attempt < 300; attempt++) {
    if (child.exitCode !== null) throw new Error(`Production API exited early: ${output}`);
    try {
      const response = await fetch(`${origin}/healthz`);
      if (response.status === 200) {
        assert.deepEqual(await response.json(), { status: "ok" });
        healthy = true;
        break;
      }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  assert.ok(healthy, `PORT-bound production health endpoint did not start: ${output}`);
  assert.match(output, /listening on 0\.0\.0\.0:/, "hosted mode binds to 0.0.0.0");

  assert.equal((await request("/api/site/home", { signed: false })).response.status, 403);
  const validTokenParts = signProxy().split(".");
  assert.equal(
    (await request("/api/site/home", { token: `${validTokenParts[0]}.${validTokenParts[1]}.${Buffer.alloc(32).toString("base64url")}` })).response.status,
    403,
    "forged proxy JWS signature is rejected",
  );
  assert.equal(
    (await request("/api/site/home", { token: signProxy({ url: "https://other.netlify.app" }) }))
      .response.status,
    403,
    "proxy JWS from another site is rejected",
  );
  assert.equal(
    (await request("/api/site/home", { token: signProxy({ deployContext: "deploy-preview" }) }))
      .response.status,
    403,
    "non-production deploy context is rejected",
  );
  assert.equal(
    (await request("/api/site/home", { token: signProxy({ exp: Math.floor(Date.now() / 1000) - 1 }) }))
      .response.status,
    403,
    "expired proxy JWS is rejected",
  );
  assert.equal((await request("/api/site/home")).response.status, 200);

  const credentials = { email: "owner@test.invalid", password: "wrong-password" };
  assert.equal(
    (
      await request("/api/studio/login", {
        method: "POST",
        originHeader: "https://attacker.invalid",
        body: credentials,
      })
    ).response.status,
    403,
    "unapproved mutation Origin is rejected",
  );
  assert.equal(
    (
      await request("/api/studio/login", {
        method: "POST",
        body: credentials,
      })
    ).response.status,
    403,
    "missing mutation Origin is rejected in hosted mode",
  );
  assert.equal(
    (
      await request("/api/studio/login", {
        method: "POST",
        originHeader: siteUrl,
        body: credentials,
      })
    ).response.status,
    401,
    "approved Origin reaches existing password authentication",
  );

  for (let attempt = 0; attempt < 8; attempt++) {
    assert.equal(
      (
        await request("/api/studio/login", {
          method: "POST",
          originHeader: siteUrl,
          ip: "198.51.100.99, 203.0.113.10",
          body: credentials,
        })
      ).response.status,
      401,
    );
  }
  assert.equal(
    (
      await request("/api/studio/login", {
        method: "POST",
        originHeader: siteUrl,
        ip: "198.51.100.99, 203.0.113.11",
        body: credentials,
      })
    ).response.status,
    401,
    "separate forwarded client IP has an independent login rate-limit bucket",
  );
  assert.equal(
    (
      await request("/api/studio/login", {
        method: "POST",
        originHeader: siteUrl,
        ip: "198.51.100.99, 203.0.113.10",
        body: credentials,
      })
    ).response.status,
    429,
    "same forwarded client IP is rate limited",
  );
  console.log("Studio production API security smoke test passed: PORT/host, health, signed proxy, origin policy and forwarded-IP rate limiting.");
} finally {
  if (child && child.exitCode === null) {
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
  }
  await rm(dataDir, { recursive: true, force: true });
}
