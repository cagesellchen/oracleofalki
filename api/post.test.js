const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const { isAdmin, checkPost, buildPost, pem, appJwt, isPostPath, deletePost, parsePost, editPost, updatePost } = require("./post");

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
  assert.equal(post.url, "/blog/2026-12-12-hello-alki");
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

test("only post files directly in _posts can be deleted", () => {
  for (const ok of ["_posts/2026-12-12-welcome.md", "_posts/2026-01-02-Old_Post.md"]) assert.ok(isPostPath(ok), ok);
  for (const bad of [undefined, "", "README.md", "_config.yml", "_posts/../README.md", "_posts/2026-12-12-x.md/../../a.md",
    "_posts/sub/2026-12-12-x.md", "/_posts/2026-12-12-x.md", "_posts/2026-12-12-x.html", "_posts/2026-12-12-x.markdown", "_posts/welcome.md", "_posts/2026-12-12-a b.md"]) {
    assert.ok(!isPostPath(bad), bad);
  }
});

test("delete sends the file's current sha", async t => {
  const calls = [];
  t.mock.method(global, "fetch", async (url, opts = {}) => {
    calls.push({ url, method: opts.method || "GET", body: opts.body && JSON.parse(opts.body) });
    return new Response(JSON.stringify({ sha: "abc123" }), { status: 200 });
  });
  await deletePost("_posts/2026-12-12-test.md", "tok");
  assert.deepEqual(calls.map(c => [c.method, c.url]), [
    ["GET", "https://api.github.com/repos/cagesellchen/oracleofalki/contents/_posts/2026-12-12-test.md"],
    ["DELETE", "https://api.github.com/repos/cagesellchen/oracleofalki/contents/_posts/2026-12-12-test.md"],
  ]);
  assert.deepEqual(calls[1].body, { message: "Delete post: 2026-12-12-test.md", sha: "abc123" });
});

test("editing keeps the date and layout and swaps only the title and body", () => {
  const file = '---\nlayout: post\ntitle: "Old"\ndate: 2026-12-12 21:00:00 -0800\n---\nOld body\n';
  assert.deepEqual(parsePost(file), { title: "Old", body: "Old body" });
  assert.deepEqual(parsePost("---\ntitle: 'It''s here'\n---\n![a](/x.png)\n"), { title: "It's here", body: "![a](/x.png)" });
  assert.equal(parsePost("no front matter"), null);
  // Indentation and trailing-space line breaks are markdown, so they survive loading and saving.
  const md = "    code first\nline one  \nline two";
  assert.equal(parsePost(`---\ntitle: x\n---\n\n${md}\n\n`).body, md);
  assert.equal(checkPost({ title: "x", body: `\n${md}\n` }).body, md);
  assert.equal(editPost(file, { title: 'New "one"', body: "**New**" }),
    '---\nlayout: post\ntitle: "New \\"one\\""\ndate: 2026-12-12 21:00:00 -0800\n---\n**New**\n');
});

test("an edit is saved against the sha the admin loaded", async t => {
  const calls = [];
  t.mock.method(global, "fetch", async (url, opts) => {
    calls.push({ url, method: opts.method, body: JSON.parse(opts.body) });
    return new Response("{}", { status: 200 });
  });
  await updatePost("_posts/2026-12-12-test.md", "x", "loaded-sha", "tok");
  assert.equal(calls[0].method, "PUT");
  assert.deepEqual({ ...calls[0].body, content: undefined }, { message: "Edit post: 2026-12-12-test.md", sha: "loaded-sha", content: undefined });
});

test("the posts endpoint refuses non-admins and non-post paths", async () => {
  const functions = require("@azure/functions");
  let handler;
  const real = functions.app.http;
  functions.app.http = (_, o) => { handler = o.handler; };
  require("./posts");
  functions.app.http = real;
  const call = (roles, path, method = "GET") => handler({
    method, headers: new Headers({ "x-ms-client-principal": principal(roles) }),
    query: new URLSearchParams({ path }), json: async () => ({ title: "t", body: "b", sha: "s" }),
  }, { error() {} });
  for (const method of ["GET", "PUT", "DELETE"]) {
    assert.equal((await call(["authenticated"], "_posts/2026-12-12-test.md", method)).status, 403);
    assert.equal((await call(["admin"], "_config.yml", method)).status, 400);
    assert.equal((await call(["admin"], "_posts/../_config.yml", method)).status, 400);
  }
});
