const test = require("node:test");
const assert = require("node:assert");
const { buildComment, allow } = require("./comment");

const post = "/blog/2026-12-12-welcome";

test("buildComment keeps safe formatting and strips scripts, handlers and bad links", () => {
  const c = buildComment({
    post, name: "  Ann  ",
    html: `<p onclick="x()"><b>Hi</b> <script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">bad</a> <a href="https://ex.com" style="x">ok</a></p>`,
  }, new Date("2026-12-12T20:00:00Z"));
  assert.equal(c.name, "Ann");
  assert.equal(c.partitionKey, "_blog_2026-12-12-welcome");
  assert.match(c.rowKey, /^1797105600000-[0-9a-f-]{36}$/);
  assert.equal(c.html, `<p><b>Hi</b> <a rel="nofollow ugc noopener" target="_blank">bad</a> <a href="https://ex.com" rel="nofollow ugc noopener" target="_blank">ok</a></p>`);
});

test("buildComment keeps the editor's formatting", () => {
  const html = `<p><strong>b</strong> <em>i</em> <del>s</del> <code>c</code></p><ul><li><p>one</p></li></ul><ol><li>two</li></ol><blockquote><p>q</p></blockquote><pre><code>x</code></pre>`;
  assert.equal(buildComment({ post, name: "A", html }).html, html);
});

test("buildComment turns headings into paragraphs and drops other formatting", () => {
  assert.equal(buildComment({ post, name: "A", html: `<h1>Big</h1><p><u>under</u> <span>s</span></p>` }).html, `<p>Big</p><p>under s</p>`);
});

test("buildComment strips XSS payloads", () => {
  const payloads = [
    `<img src=x onerror=alert(1)>`, `<svg onload=alert(1)>`, `<iframe src="https://ex.com"></iframe>`, `<style>p{}</style>`,
    `<a href="javascript:alert(1)">`, `<a href=" JaVaScRiPt:alert(1)">`, `<a href="data:text/html,<script>alert(1)</script>">`,
    `<a href="mailto:a@b.c">`, `<p style="x" onmouseover="alert(1)" class="c">`, `<math><mi xlink:href="javascript:alert(1)">`,
    `<scr<script>ipt>alert(1)</script>`, `<form action="https://ex.com"><input></form>`,
  ];
  for (const p of payloads) {
    const { html } = buildComment({ post, name: "A", html: `${p}ok` });
    assert.doesNotMatch(html, /<(img|svg|iframe|style|script|form|input|math)|on\w+=|javascript:|data:|mailto:|style=|class=/i, p);
  }
});

test("buildComment rejects bad input", () => {
  assert.ok(buildComment({ post: "/blog/../x", name: "A", html: "hi" }).error);
  assert.ok(buildComment({ post, name: "", html: "hi" }).error);
  assert.ok(buildComment({ post, name: "A\nB", html: "hi" }).error);
  assert.ok(buildComment({ post, name: "A", html: "<script>x</script><p> </p>" }).error);
  assert.ok(buildComment({ post, name: "A", html: "x".repeat(1001) }).error);
  assert.ok(buildComment({ post, name: "A", html: "<b></b>".repeat(3000) + "x" }).error);
});

test("buildComment limits visible text, not markup", () => {
  assert.ok(!buildComment({ post, name: "A", html: `<p><b>${"&amp;".repeat(1000)}</b></p>` }).error);
});

test("allow counts per key and stops at the limit", async () => {
  const rows = new Map();
  const client = {
    async createEntity(e) { if (rows.has(e.rowKey)) throw { statusCode: 409 }; rows.set(e.rowKey, { ...e, etag: "1" }); },
    async getEntity(_, k) { return rows.get(k); },
    async updateEntity(e, _, { etag }) {
      if (rows.get(e.rowKey).etag !== etag) throw { statusCode: 412 };
      rows.set(e.rowKey, { ...rows.get(e.rowKey), ...e, etag: String(Number(etag) + 1) });
    },
  };
  const results = [];
  for (let i = 0; i < 4; i++) results.push(await allow("k", 3, client));
  assert.deepEqual(results, [true, true, true, false]);
  assert.equal(await allow("other", 3, client), true);
});
