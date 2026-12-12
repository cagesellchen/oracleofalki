const { app } = require("@azure/functions");
const { isAdmin, buildPost, installationToken, commitPost } = require("./post");

app.http("publish", {
  methods: ["POST"],
  authLevel: "anonymous", // Access is enforced by staticwebapp.config.json and the admin check below.
  handler: async (request, context) => {
    if (!isAdmin(request.headers.get("x-ms-client-principal"))) return { status: 403, jsonBody: { error: "Admins only." } };
    // Requiring JSON forces a CORS preflight, which blocks cross-site form posts.
    if (!(request.headers.get("content-type") || "").startsWith("application/json")) {
      return { status: 415, jsonBody: { error: "Send JSON." } };
    }
    const post = buildPost(await request.json().catch(() => null));
    if (post.error) return { status: 400, jsonBody: { error: post.error } };
    try {
      await commitPost(post, await installationToken());
      return { jsonBody: { url: post.url } };
    } catch (err) {
      if (err.status === 422) return { status: 409, jsonBody: { error: "There's already a post with that title today. Try a different title." } };
      context.error(err);
      return { status: 502, jsonBody: { error: "Couldn't publish. Try again in a minute." } };
    }
  },
});
