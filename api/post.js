const crypto = require("node:crypto");

const OWNER = "cagesellchen";
const REPO = "oracleofalki";
const MAX_TITLE = 150;
const MAX_BODY = 100_000;

// Static Web Apps passes the signed-in user as base64 JSON; only its edge can set this header.
function isAdmin(header) {
  try {
    const user = JSON.parse(Buffer.from(header || "", "base64").toString("utf8"));
    return Array.isArray(user.userRoles) && user.userRoles.includes("admin");
  } catch {
    return false;
  }
}

// Drops blank lines around the body but keeps the first line's indentation (an indented code block).
const tidyBody = body => body.replace(/^\s*\n/, "").trimEnd();

// Validates a title and body for publishing or editing; returns them tidied, or { error }.
function checkPost(input) {
  const { title, body } = input || {};
  if (typeof title !== "string" || typeof body !== "string") return { error: "Title and post are required." };
  const t = title.trim();
  const b = tidyBody(body);
  if (!t || !b) return { error: "Title and post are required." };
  if (t.length > MAX_TITLE) return { error: `Title must be ${MAX_TITLE} characters or fewer.` };
  if (/[\u0000-\u001f\u007f]/.test(t)) return { error: "Title must be a single line." };
  if (b.length > MAX_BODY) return { error: "Post is too long." };
  return { title: t, body: b };
}

// Validates input and returns the post's repo path and file contents, or { error }.
function buildPost(input, now = new Date()) {
  const v = checkPost(input);
  if (v.error) return v;
  const { title: t, body: b } = v;
  const slug = t.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80).replace(/^-+|-+$/g, "") || "post";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", hourCycle: "h23", timeZoneName: "longOffset",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(now).map(x => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  // Full timestamp so same-day posts sort newest first.
  const stamp = `${date} ${p.hour}:${p.minute}:${p.second} ${p.timeZoneName.replace("GMT", "").replace(":", "")}`;
  return {
    path: `_posts/${date}-${slug}.md`,
    url: `/blog/${date}-${slug}`,
    title: t,
    content: `---\nlayout: post\ntitle: ${JSON.stringify(t)}\ndate: ${stamp}\n---\n${b}\n`,
  };
}

function appJwt(appId, privateKey, now = Math.floor(Date.now() / 1000)) {
  const part = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const data = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iat: now - 60, exp: now + 540, iss: String(appId) })}`;
  return `${data}.${crypto.sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url")}`;
}

// Portal-pasted keys lose their line breaks (as spaces or literal "\n"); rebuild a valid PEM.
function pem(key) {
  const m = key.replace(/\\n/g, "\n").match(/(-----BEGIN [A-Z ]+-----)([\s\S]+?)(-----END [A-Z ]+-----)/);
  if (!m) return key;
  return `${m[1]}\n${m[2].replace(/\s+/g, "").match(/.{1,64}/g).join("\n")}\n${m[3]}\n`;
}

async function github(path, token, options = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "oracleofalki-admin",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.message || `GitHub ${res.status}`), { status: res.status });
  return json;
}

// Short-lived installation token limited to this repo's contents.
async function installationToken(env = process.env) {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY) throw new Error("GitHub App isn't configured.");
  const jwt = appJwt(env.GITHUB_APP_ID, pem(env.GITHUB_APP_PRIVATE_KEY));
  const { id } = await github(`/repos/${OWNER}/${REPO}/installation`, jwt);
  const { token } = await github(`/app/installations/${id}/access_tokens`, jwt, {
    method: "POST",
    body: JSON.stringify({ repositories: [REPO], permissions: { contents: "write" } }),
  });
  return token;
}

async function commitPost(post, token) {
  await github(`/repos/${OWNER}/${REPO}/contents/${post.path}`, token, {
    method: "PUT",
    body: JSON.stringify({ message: `Post: ${post.title}`, content: Buffer.from(post.content).toString("base64") }),
  });
}

// Only a single post file directly in _posts/, so no other repository path can be edited or deleted.
const isPostPath = path => typeof path === "string" && /^_posts\/\d{4}-\d{2}-\d{2}-[\w-]+\.md$/.test(path);

// Deletes the post at GitHub's current version (sha); if it changes in between, GitHub refuses with 409.
async function deletePost(path, token) {
  const { sha } = await github(`/repos/${OWNER}/${REPO}/contents/${path}`, token);
  await github(`/repos/${OWNER}/${REPO}/contents/${path}`, token, {
    method: "DELETE",
    body: JSON.stringify({ message: `Delete post: ${path.slice(7)}`, sha }),
  });
}

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const TITLE_LINE = /^title:/;

// Splits a post file into its title and markdown body, or returns null if it has no front matter.
function parsePost(content) {
  const m = content.match(FRONT_MATTER);
  if (!m) return null;
  const raw = (m[1].split(/\r?\n/).find(l => TITLE_LINE.test(l)) ?? "title:").slice(6).trim();
  let title = raw;
  if (raw.startsWith("'")) title = raw.slice(1, -1).replaceAll("''", "'");
  else if (raw.startsWith('"')) try { title = JSON.parse(raw); } catch {}
  return { title, body: tidyBody(content.slice(m[0].length)) };
}

// Swaps in a checked title and body, keeping the rest of the front matter (layout, date) and so the post's URL.
function editPost(content, { title, body }) {
  const [, front] = content.match(FRONT_MATTER);
  const lines = front.split(/\r?\n/);
  const i = lines.findIndex(l => TITLE_LINE.test(l));
  lines.splice(i < 0 ? 0 : i, i < 0 ? 0 : 1, `title: ${JSON.stringify(title)}`);
  return `---\n${lines.join("\n")}\n---\n${body}\n`;
}

async function readPost(path, token) {
  const { sha, content } = await github(`/repos/${OWNER}/${REPO}/contents/${path}`, token);
  return { sha, content: Buffer.from(content, "base64").toString("utf8") };
}

async function updatePost(path, content, sha, token) {
  await github(`/repos/${OWNER}/${REPO}/contents/${path}`, token, {
    method: "PUT",
    body: JSON.stringify({ message: `Edit post: ${path.slice(7)}`, content: Buffer.from(content).toString("base64"), sha }),
  });
}

module.exports = {
  isAdmin, checkPost, buildPost, pem, appJwt, installationToken, commitPost, isPostPath, deletePost,
  parsePost, editPost, readPost, updatePost,
};
