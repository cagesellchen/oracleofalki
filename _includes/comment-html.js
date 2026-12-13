// The server already sanitizes comments; this keeps the same allow-list in the browser as a second guard.
const TAGS = new Set(["P", "DIV", "BR", "STRONG", "B", "EM", "I", "S", "DEL", "CODE", "PRE", "UL", "OL", "LI", "BLOCKQUOTE", "A"]);
// Like the server: drop these with their contents; unwrap other unknown tags and keep their text.
const DROP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "OPTION", "NOSCRIPT", "TEMPLATE"]);
const cleanComment = html => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const el of [...doc.body.querySelectorAll("*")]) {
    if (!TAGS.has(el.tagName)) { DROP.has(el.tagName) ? el.remove() : el.replaceWith(...el.childNodes); continue; }
    const href = el.getAttribute("href");
    for (const a of [...el.attributes]) el.removeAttribute(a.name);
    if (el.tagName === "A" && /^https?:\/\//i.test(href ?? "")) Object.assign(el, { href, rel: "nofollow ugc noopener", target: "_blank" });
  }
  return [...doc.body.childNodes];
};
