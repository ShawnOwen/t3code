import type { Root, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const parser = unified().use(remarkParse).use(remarkGfm);
const sentenceEnd = /[.!?…:;。！？：；]["'”’)\]]*$/u;

function inlineText(node: RootContent): string {
  if (node.type === "break") return " ";
  if (node.type === "image" || node.type === "imageReference") return node.alt ?? "";
  if (node.type === "html" || node.type === "footnoteReference") return "";
  if ("children" in node) return node.children.map(inlineText).join("");
  return "value" in node ? node.value : "";
}

export function messageSpeechChunks(markdown: string): string[] {
  const paragraphs: string[] = [];
  const code: string[] = [];
  function add(text: string) {
    const paragraph = text.replace(/\s+/gu, " ").trim();
    if (paragraph) paragraphs.push(sentenceEnd.test(paragraph) ? paragraph : `${paragraph}.`);
  }
  function visit(node: Root | RootContent) {
    switch (node.type) {
      case "paragraph":
      case "heading":
        add(inlineText(node));
        break;
      case "tableRow":
        add(
          node.children
            .map((cell) => inlineText(cell).trim())
            .filter(Boolean)
            .join(", "),
        );
        break;
      case "code":
        code.push(node.value);
        break;
      case "footnoteDefinition":
        break;
      default:
        if ("children" in node) node.children.forEach(visit);
    }
  }
  visit(parser.parse(markdown));
  if (paragraphs.length === 0) code.forEach(add);

  // Keep utterances short so long answers continue past browser speech engine limits.
  const limit = 220;
  const chunks: string[] = [];
  let rest = paragraphs.join("\n");
  while (rest.length > limit) {
    const prefix = rest.slice(0, limit);
    const sentence = [...prefix.matchAll(/[.!?。！？]\s/gu)].at(-1);
    const boundary = sentence ? sentence.index + 1 : Math.max(prefix.lastIndexOf(" "), 0);
    let end = boundary || limit;
    if (/[\uD800-\uDBFF]/u.test(rest[end - 1] ?? "")) end -= 1;
    chunks.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}
