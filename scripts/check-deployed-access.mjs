import assert from "node:assert/strict";

const origin = "https://feeledu-attendance.feeledu-pj-managing.workers.dev";
const firstVisit = await fetch(origin.replace("https:", "http:") + "/admin", {
  method: "HEAD",
  redirect: "manual",
  signal: AbortSignal.timeout(15000),
});
assert.ok(
  [301, 302, 307, 308].includes(firstVisit.status),
  "Plain HTTP must redirect before serving the login page",
);
assert.equal(firstVisit.headers.get("location"), origin + "/admin");
async function read(path) {
  return fetch(origin + path, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
}

const bootstrap = await read("/api/bootstrap");
assert.equal(bootstrap.status, 200);
assert.equal(
  (await bootstrap.json()).needsSetup,
  false,
  "Production academy must already be initialized",
);
for (const path of ["/api/admin/me", "/api/kiosk/roster"]) {
  const response = await read(path);
  assert.equal(response.status, 401, path);
  assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/);
}
const page = await read("/admin");
assert.equal(page.status, 200);
assert.match(
  page.headers.get("strict-transport-security") ?? "",
  /max-age=[1-9]\d*/,
);
assert.match(
  page.headers.get("content-security-policy") ?? "",
  /frame-ancestors 'none'/,
);
console.log(
  "Production setup, authentication boundaries, cache and HTTPS headers verified.",
);
