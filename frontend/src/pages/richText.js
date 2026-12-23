const allowedTags = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "UL", "OL", "LI", "SPAN"]);

export function sanitizeRichText(html = "") {
  const documentCopy = new DOMParser().parseFromString(String(html), "text/html");
  const clean = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.COMMENT_NODE) { child.remove(); return; }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      clean(child);
      if (!allowedTags.has(child.tagName)) { child.replaceWith(...child.childNodes); return; }
      const inlineStyle = child.tagName === "SPAN" ? child.getAttribute("style") || "" : "";
      const color = inlineStyle.match(/(?:^|;)\s*color\s*:\s*(#[0-9a-f]{6})\s*(?:;|$)/i)?.[1] || "";
      [...child.attributes].forEach((attribute) => child.removeAttribute(attribute.name));
      if (/^#[0-9a-f]{6}$/i.test(color)) child.setAttribute("style", `color: ${color}`);
    });
  };
  clean(documentCopy.body);
  return documentCopy.body.innerHTML;
}
