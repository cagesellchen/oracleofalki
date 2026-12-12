const { app } = require("@azure/functions");
const { isAdmin, installationToken, isPostPath, deletePost } = require("./post");

app.http("posts", {
  methods: ["DELETE"], // Not a simple method, so browsers preflight it and cross-site requests are blocked.
  authLevel: "anonymous", // Access is enforced by staticwebapp.config.json and the admin check below.
  handler: async (request, context) => {
    if (!isAdmin(request.headers.get("x-ms-client-principal"))) return { status: 403, jsonBody: { error: "Admins only." } };
    const path = request.query.get("path");
    if (!isPostPath(path)) return { status: 400, jsonBody: { error: "That isn't a post." } };
    try {
      await deletePost(path, await installationToken());
      return { status: 204 };
    } catch (err) {
      if (err.status === 404) return { status: 404, jsonBody: { error: "That post is already gone." } };
      if (err.status === 409) return { status: 409, jsonBody: { error: "That post just changed. Reload and try again." } };
      context.error(err);
      return { status: 502, jsonBody: { error: "Couldn't delete. Try again in a minute." } };
    }
  },
});
