const { app } = require("@azure/functions");
const { isAdmin } = require("./post");
const { MAX_BYTES, imageType, upload } = require("./image");

app.http("images", {
  methods: ["POST"],
  authLevel: "anonymous", // Access is enforced by staticwebapp.config.json and the admin check below.
  handler: async (request, context) => {
    if (!isAdmin(request.headers.get("x-ms-client-principal"))) return { status: 403, jsonBody: { error: "Admins only." } };
    // A non-form content type forces a CORS preflight, which blocks cross-site uploads.
    if (request.headers.get("content-type") !== "application/octet-stream") return { status: 415, jsonBody: { error: "Send the raw image." } };
    const tooBig = { status: 413, jsonBody: { error: "Images must be 10 MB or smaller." } };
    if (Number(request.headers.get("content-length")) > MAX_BYTES) return tooBig;
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length > MAX_BYTES) return tooBig;
    const kind = imageType(bytes);
    if (!kind) return { status: 400, jsonBody: { error: "Only JPEG, PNG, GIF and WebP images are allowed." } };
    try {
      return { status: 201, jsonBody: { url: await upload(bytes, kind) } };
    } catch (err) {
      context.error(err);
      return { status: 502, jsonBody: { error: "Couldn't upload the image. Try again in a minute." } };
    }
  },
});
