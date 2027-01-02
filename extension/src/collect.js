/**
 * Reads the page the user clicked the extension on: its JSON-LD blocks, the selected text and the
 * visible text. It runs inside that tab through chrome.scripting.executeScript({ func }), so it is
 * self-contained, with no imports and no outer variables, and it changes nothing on the page.
 * jobposting.js also calls it on a parsed job description, passing that document.
 *
 * The text follows the server's page_text (backend/app/services/job_page.py): menus, headers,
 * footers and scripts left out, one line per block, spaces tidied, cut to 50,000 characters.
 */
export function collectPage(doc = document) {
  const MAX_PAGE_TEXT = 50000;
  const DROPPED = "script, style, noscript, template, svg, nav, header, footer";
  const BLOCKS = new Set([
    "address", "article", "aside", "blockquote", "br", "dd", "div", "dl", "dt", "h1", "h2", "h3", "h4",
    "h5", "h6", "hr", "li", "main", "ol", "p", "pre", "section", "table", "tr", "ul",
  ]);

  function readable(root) {
    const parts = [];
    (function walk(node) {
      if (node.nodeType === 3) {
        parts.push(node.nodeValue);
      } else if (node.nodeType === 1) {
        for (const child of node.childNodes) walk(child);
        if (BLOCKS.has(node.localName)) parts.push("\n");
      }
    })(root);
    return parts
      .join("")
      .split("\n")
      .map((line) => line.split(/\s+/).filter(Boolean).join(" "))
      .filter(Boolean)
      .join("\n");
  }

  let text = "";
  if (doc.body) {
    const body = doc.body.cloneNode(true);
    for (const element of body.querySelectorAll(DROPPED)) element.remove();
    text = readable(body).slice(0, MAX_PAGE_TEXT);
  }
  const view = doc.defaultView;
  return {
    url: doc.location ? doc.location.href : "",
    blocks: Array.from(doc.querySelectorAll('script[type="application/ld+json"]'), (script) => script.textContent || ""),
    selection: view && view.getSelection ? String(view.getSelection()).trim().slice(0, MAX_PAGE_TEXT) : "",
    text,
  };
}
