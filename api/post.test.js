const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const { isAdmin, buildPost, pem, appJwt } = require("./post");

const principal = roles => Buffer.from(JSON.stringify({ userRoles: roles })).toString("base64");

test("only the admin role is an admin", () => {
  assert.equal(isAdmin(principal(["anonymous", "authenticated", "admin"])), true);
  assert.equal(isAdmin(principal(["anonymous", "authenticated"])), false);
  assert.equal(isAdmin(undefined), false);
  assert.equal(isAdmin("not base64 json"), false);
});

test("post path is built server-side from a safe slug and Seattle date", () => {
  const post = buildPost({ title: " ../../Hello, Alki! ", body: "Hi\n" }, new Date("2026-12-13T05:00:00Z"));
  assert.equal(post.path, "_posts/2026-12-12-hello-alki.md");
  assert.equal(post.url, "/2026/12/12/hello-alki.html");
  assert.equal(post.content, '---\nlayout: post\ntitle: "../../Hello, Alki!"\ndate: 2026-12-12 21:00:00 -0800\n---\nHi\n');
  assert.match(buildPost({ title: "t", body: "x" }, new Date("2026-07-01T19:05:09Z")).content, /\ndate: 2026-07-01 12:05:09 -0700\n/);
  assert.match(buildPost({ title: "☕", body: "x" }).path, /-post\.md$/);
  assert.match(buildPost({ title: "a ".repeat(70), body: "x" }).path, /-a(-a)*\.md$/);
});

test("bad input is rejected", () => {
  for (const input of [null, {}, { title: "t" }, { title: " ", body: "x" }, { title: 1, body: "x" },
    { title: "a\nlayout: evil", body: "x" }, { title: "x".repeat(151), body: "x" }, { title: "t", body: "x".repeat(100_001) }]) {
    assert.ok(buildPost(input).error, JSON.stringify(input));
  }
});

test("app JWT is RS256-signed for the app", () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwt = appJwt(123, privateKey.export({ type: "pkcs1", format: "pem" }), 1000);
  const [header, payload, sig] = jwt.split(".");
  assert.ok(crypto.verify("RSA-SHA256", Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(sig, "base64url")));
  assert.deepEqual(JSON.parse(Buffer.from(payload, "base64url")), { iat: 940, exp: 1540, iss: "123" });
});

test("keys pasted without line breaks still sign", () => {
  const key = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" });
  for (const stored of [key, key.replace(/\n/g, " "), key.replace(/\n/g, "\\n")]) {
    assert.ok(appJwt(1, pem(stored)), JSON.stringify(stored.slice(0, 40)));
  }
});
