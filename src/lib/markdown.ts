/**
 * GitHub-flavoured markdown as HTML safe to inject: the desk's questions and comments are rendered, not shown
 * raw, and sanitized first — this page holds the person's token, so script in an issue body must die here.
 * Browser-only (the island is client:only); importing this under SSR would find no DOM for the sanitizer.
 */
import DOMPurify from "dompurify";
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: true });

// A link in a question or comment leaves for GitHub in its own tab and never keeps a handle on this page.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

export function renderMarkdown(md: string): string {
  return DOMPurify.sanitize(marked.parse(md, { async: false }) as string);
}
