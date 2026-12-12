const test = require("node:test");
const assert = require("node:assert");
const { imageType } = require("./image");

const bytes = s => Buffer.from(s, "latin1");

test("imageType recognizes allowed images by their bytes", () => {
  assert.equal(imageType(bytes("\xff\xd8\xff\xe0rest")).type, "image/jpeg");
  assert.equal(imageType(bytes("\x89PNG\r\n\x1a\nrest")).ext, "png");
  assert.equal(imageType(bytes("GIF89arest")).type, "image/gif");
  assert.equal(imageType(bytes("RIFF\0\0\0\0WEBPVP8 ")).type, "image/webp");
});

test("imageType rejects SVG, HTML, other formats and short input", () => {
  for (const s of ["<svg xmlns='http://www.w3.org/2000/svg'/>", "<?xml version='1.0'?><svg/>", "<html><script>x</script>", "%PDF-1.7", "RIFF\0\0\0\0WAVE", "\xff\xd8", ""]) {
    assert.equal(imageType(bytes(s)), null, JSON.stringify(s));
  }
});
