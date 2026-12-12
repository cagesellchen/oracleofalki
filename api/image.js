const crypto = require("node:crypto");
const { BlobServiceClient } = require("@azure/storage-blob");

const MAX_BYTES = 10 * 1024 * 1024;

// Identifies an allowed image from its first bytes, ignoring any claimed name or type. SVG is never allowed.
function imageType(bytes) {
  const ascii = (start, end) => bytes.subarray(start, end).toString("latin1");
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return { ext: "png", type: "image/png" };
  if (["GIF87a", "GIF89a"].includes(ascii(0, 6))) return { ext: "gif", type: "image/gif" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { ext: "webp", type: "image/webp" };
  return null;
}

let container;
// Uploads to the public-read "images" container under a random name and returns its URL.
async function upload(bytes, { ext, type }) {
  if (!process.env.COMMENTS_STORAGE_CONNECTION_STRING) throw new Error("Image storage isn't configured.");
  container ??= BlobServiceClient.fromConnectionString(process.env.COMMENTS_STORAGE_CONNECTION_STRING).getContainerClient("images");
  const blob = container.getBlockBlobClient(`${crypto.randomUUID()}.${ext}`);
  await blob.uploadData(bytes, { blobHTTPHeaders: { blobContentType: type, blobCacheControl: "public, max-age=31536000, immutable" } });
  return blob.url;
}

module.exports = { MAX_BYTES, imageType, upload };
