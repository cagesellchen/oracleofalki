const crypto = require("node:crypto");
const { app } = require("@azure/functions");
const { isAdmin } = require("./post");
const { POST_URL, buildComment, view, partition, comments, list, isOpen, setOpen, allow } = require("./comment");

const ID = /^\d+-[0-9a-f-]{36}$/;
const PER_VISITOR_HOURLY = 5;
const SITE_HOURLY = 60;

// Requiring JSON forces a CORS preflight, which blocks cross-site form posts. undefined = not JSON.
const json = request => (request.headers.get("content-type") || "").startsWith("application/json")
  ? request.json().catch(() => null)
  : Promise.resolve(undefined);
const admin = request => isAdmin(request.headers.get("x-ms-client-principal"));
const forbidden = { status: 403, jsonBody: { error: "Admins only." } };
const notJson = { status: 415, jsonBody: { error: "Send JSON." } };

// Hashed so raw IP addresses are never stored.
function visitor(request) {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim()
    .replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, "$1").replace(/^\[(.+)\]:\d+$/, "$1");
  return crypto.createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

// Reading and posting are public; deleting is admin-only (also enforced in staticwebapp.config.json).
async function handle(request) {
  const post = request.query.get("post");
  if (request.method === "GET") {
    if (!POST_URL.test(post || "")) return { status: 400, jsonBody: { error: "Unknown post." } };
    return { jsonBody: { open: await isOpen(), comments: await list(await comments(), post) } };
  }
  if (request.method === "POST") {
    const input = await json(request);
    if (input === undefined) return notJson;
    if (!(await isOpen())) return { status: 403, jsonBody: { error: "Commenting has been temporarily disabled.", closed: true } };
    // Hidden "website" field: only bots fill it in. Pretend it worked.
    if (input && input.website) return { status: 204 };
    const entity = buildComment(input);
    if (entity.error) return { status: 400, jsonBody: { error: entity.error } };
    const hour = Math.floor(Date.now() / 3_600_000);
    if (!(await allow(`${visitor(request)}-${hour}`, PER_VISITOR_HOURLY)) || !(await allow(`site-${hour}`, SITE_HOURLY))) {
      return { status: 429, jsonBody: { error: "Too many comments right now. Try again later." } };
    }
    await (await comments()).createEntity(entity);
    return { status: 201, jsonBody: view(entity) };
  }
  if (!admin(request)) return forbidden;
  const id = request.query.get("id");
  if (!POST_URL.test(post || "") || !ID.test(id || "")) return { status: 400, jsonBody: { error: "Unknown comment." } };
  try {
    await (await comments()).deleteEntity(partition(post), id);
  } catch (err) {
    if (err.statusCode !== 404) throw err;
  }
  return { status: 204 };
}

const safely = handler => async (request, context) => {
  try {
    return await handler(request);
  } catch (err) {
    context.error(err);
    return { status: 502, jsonBody: { error: "Comments are unavailable right now. Try again in a minute." } };
  }
};

app.http("comments", { route: "comments", methods: ["GET", "POST", "DELETE"], authLevel: "anonymous", handler: safely(handle) });

// Admin-only via staticwebapp.config.json and the checks below.
app.http("allComments", {
  route: "comments/all",
  methods: ["GET"],
  authLevel: "anonymous",
  handler: safely(async request => {
    if (!admin(request)) return forbidden;
    return { jsonBody: { open: await isOpen(), comments: (await list(await comments())).reverse() } };
  }),
});

app.http("commentSettings", {
  route: "comments/settings",
  methods: ["PUT"],
  authLevel: "anonymous",
  handler: safely(async request => {
    if (!admin(request)) return forbidden;
    const input = await json(request);
    if (input === undefined) return notJson;
    if (typeof input?.open !== "boolean") return { status: 400, jsonBody: { error: "Send { open: true|false }." } };
    await setOpen(input.open);
    return { jsonBody: { open: input.open } };
  }),
});
