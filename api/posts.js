const { app } = require("@azure/functions");
const { isAdmin, installationToken, isPostPath, deletePost, checkPost, parsePost, editPost, readPost, updatePost } = require("./post");

// GET loads a post for editing, PUT saves an edit, DELETE removes it. Always /api/posts?path=_posts/....
app.http("posts", {
  methods: ["GET", "PUT", "DELETE"], // PUT and DELETE aren't simple methods, so browsers preflight them and cross-site requests are blocked.
  authLevel: "anonymous", // Access is enforced by staticwebapp.config.json and the admin check below.
  handler: async (request, context) => {
    if (!isAdmin(request.headers.get("x-ms-client-principal"))) return { status: 403, jsonBody: { error: "Admins only." } };
    const path = request.query.get("path");
    if (!isPostPath(path)) return { status: 400, jsonBody: { error: "That isn't a post." } };
    const input = request.method === "PUT" ? await request.json().catch(() => null) : null;
    const edit = input && checkPost(input);
    if (request.method === "PUT" && (!edit || edit.error)) return { status: 400, jsonBody: { error: edit?.error || "Title and post are required." } };
    try {
      const token = await installationToken();
      if (request.method === "DELETE") {
        await deletePost(path, token);
        return { status: 204 };
      }
      const file = await readPost(path, token);
      const post = parsePost(file.content);
      if (!post) return { status: 422, jsonBody: { error: "That post can't be edited here." } };
      if (request.method === "GET") return { jsonBody: { ...post, sha: file.sha } };
      // Saving against the sha the admin loaded makes GitHub refuse (409) if the post changed since.
      await updatePost(path, editPost(file.content, edit), String(input.sha), token);
      return { status: 204 };
    } catch (err) {
      if (err.status === 404) return { status: 404, jsonBody: { error: "That post is already gone." } };
      if (err.status === 409) return { status: 409, jsonBody: { error: "That post just changed. Reload and try again." } };
      context.error(err);
      return { status: 502, jsonBody: { error: `Couldn't ${{ GET: "load the post", PUT: "save", DELETE: "delete" }[request.method]}. Try again in a minute.` } };
    }
  },
});
