const crypto = require("node:crypto");
const sanitizeHtml = require("sanitize-html");
const { TableClient, odata } = require("@azure/data-tables");

const MAX_NAME = 60;
const MAX_TEXT = 1000;
// Markup around MAX_TEXT visible characters stays well under this.
const MAX_HTML = 20_000;
// Jekyll post URLs, e.g. /blog/2026-12-12-welcome.
const POST_URL = /^\/blog\/\d{4}-\d{2}-\d{2}-[\w-]{1,100}$/;

const SANITIZE = {
  // What the comment editor produces (_includes/comment-html.js keeps the same list); no images, styles or scripts.
  allowedTags: ["p", "div", "br", "strong", "b", "em", "i", "s", "del", "code", "pre", "ul", "ol", "li", "blockquote", "a"],
  allowedAttributes: { a: ["href", "rel", "target"] }, // rel and target are always overwritten below.
  allowedSchemes: ["http", "https"],
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", { rel: "nofollow ugc noopener", target: "_blank" }),
    // Pasted headings keep their text as plain paragraphs.
    ...Object.fromEntries(["h1", "h2", "h3", "h4", "h5", "h6"].map(h => [h, "p"])),
  },
};

// Table keys can't contain "/", so the post URL is stored with "_" instead.
const partition = post => post.replaceAll("/", "_");

// Validates a visitor's comment and returns the entity to store, or { error }.
function buildComment(input, now = new Date()) {
  const { post, name, html } = input || {};
  if (typeof post !== "string" || !POST_URL.test(post)) return { error: "Unknown post." };
  if (typeof name !== "string" || typeof html !== "string") return { error: "Name and comment are required." };
  const n = name.trim();
  if (!n || n.length > MAX_NAME || /[\u0000-\u001f\u007f]/.test(n)) return { error: `Name must be one line of ${MAX_NAME} characters or fewer.` };
  if (html.length > MAX_HTML) return { error: "Comment is too long." };
  const clean = sanitizeHtml(html, SANITIZE).trim();
  const text = sanitizeHtml(clean, { allowedTags: [], allowedAttributes: {} })
    .replace(/&(amp|lt|gt);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">" })[e]).trim();
  if (!text) return { error: "Name and comment are required." };
  if (text.length > MAX_TEXT) return { error: `Comment must be ${MAX_TEXT} characters or fewer.` };
  return {
    partitionKey: partition(post),
    rowKey: `${now.getTime()}-${crypto.randomUUID()}`,
    post, name: n, html: clean, createdAt: now.toISOString(),
  };
}

const view = e => ({ id: e.rowKey, post: e.post, name: e.name, html: e.html, createdAt: e.createdAt });

const tables = {};
// Opens a table, creating it on first use; createTable is a no-op when it already exists.
function table(name) {
  if (!tables[name]) {
    if (!process.env.COMMENTS_STORAGE_CONNECTION_STRING) return Promise.reject(new Error("Comments storage isn't configured."));
    const client = TableClient.fromConnectionString(process.env.COMMENTS_STORAGE_CONNECTION_STRING, name);
    tables[name] = client.createTable().then(() => client, err => { delete tables[name]; throw err; });
  }
  return tables[name];
}
const comments = () => table("comments");
// Holds the "allow new comments" switch and rate-limit counters.
const meta = () => table("commentmeta");

async function isOpen() {
  try {
    return (await (await meta()).getEntity("settings", "comments")).open !== false;
  } catch (err) {
    if (err.statusCode === 404) return true;
    throw err;
  }
}

async function setOpen(open) {
  await (await meta()).upsertEntity({ partitionKey: "settings", rowKey: "comments", open });
}

// Counts a hit against key; false once limit is reached. ETags keep concurrent instances from double-counting.
async function allow(key, limit, client) {
  client ??= await meta();
  try {
    await client.createEntity({ partitionKey: "rate", rowKey: key, count: 1 });
    return true;
  } catch (err) {
    if (err.statusCode !== 409) throw err;
  }
  const e = await client.getEntity("rate", key);
  if (e.count >= limit) return false;
  try {
    await client.updateEntity({ partitionKey: "rate", rowKey: key, count: e.count + 1 }, "Merge", { etag: e.etag });
    return true;
  } catch (err) {
    if (err.statusCode === 412) return false; // Lost a race with another submission; count it as limited.
    throw err;
  }
}

async function list(client, post) {
  const filter = post ? { queryOptions: { filter: odata`PartitionKey eq ${partition(post)}` } } : undefined;
  const out = [];
  for await (const e of client.listEntities(filter)) out.push(view(e));
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

module.exports = { POST_URL, buildComment, view, partition, comments, list, isOpen, setOpen, allow };
