const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assets = path.join(__dirname, "../public");
const origin = "https://virtue.minimalcollector.com";

test("manifest and Apple icon point to square PNGs at the declared sizes", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(assets, "manifest.webmanifest")));
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some(icon => icon.purpose === "maskable"));
  for (const icon of [...manifest.icons, { src: "/icons/apple-touch-icon.png", sizes: "180x180" }]) {
    const png = fs.readFileSync(path.join(assets, icon.src));
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
  }
});

test("worker forwards online navigations and handles only offline app documents", async () => {
  const handlers = {};
  let online = true;
  let fetches = 0;
  const worker = fs.readFileSync(path.join(assets, "sw.js"), "utf8");
  vm.runInNewContext(worker, {
    self: { location: { origin }, addEventListener: (name, fn) => { handlers[name] = fn; } },
    URL, Response,
    fetch: async (_req, options) => {
      fetches++;
      assert.equal(options.cache, "no-cache");
      if (!online) throw new TypeError("offline");
      return new Response("online content");
    },
  });
  const handle = (url, method = "GET", mode = "navigate") => {
    let result;
    handlers.fetch({ request: { url: new URL(url, origin).href, method, mode }, respondWith: p => { result = p; } });
    return result;
  };
  assert.equal(await (await handle("/deeds")).text(), "online content");
  online = false;
  const response = await handle("/add?test=private");
  assert.equal(response.headers.get("cache-control"), "no-store");
  const offline = await response.text();
  assert.match(offline, /지금은 오프라인/);
  assert.doesNotMatch(offline, /private/);
  assert.equal(handle("/api/score", "POST", "cors"), undefined);
  assert.equal(handle("/api/score"), undefined);
  assert.equal(handle("/deeds", "GET", "cors"), undefined);
  assert.equal(handle("https://other.example/"), undefined);
  assert.equal(fetches, 2);
});
