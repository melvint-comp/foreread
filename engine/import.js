/**
 * Open a manuscript file without sending it anywhere: Markdown, plain text, Word (.docx)
 * and simple LaTeX. Word and LaTeX become Markdown headings and paragraphs.
 */

const MAX_FILE = 20_000_000;

/** @param {File} file @returns {Promise<{ text: string, note: string }>} */
export async function openManuscript(file) {
  if (file.size > MAX_FILE) throw new Error("This file is over 20 MB. Save the text on its own and open that.");
  const kind = file.name.toLowerCase().split(".").pop();
  if (kind === "docx") return { text: await fromDocx(await file.arrayBuffer()), note: "Opened from Word. Tables, equations and images were left out." };
  if (kind === "tex") return { text: fromTex(await file.text()), note: "Opened from LaTeX. Macros, tables and equations are shown as written." };
  if (kind === "md" || kind === "markdown" || kind === "txt" || file.type.startsWith("text/")) return { text: await file.text(), note: "" };
  throw new Error("Open a .docx, .tex, .md or .txt file. For a PDF, copy the text and paste it.");
}

/** @param {ArrayBuffer} buffer */
export async function fromDocx(buffer) {
  const xml = await unzipEntry(buffer, "word/document.xml");
  if (!xml) throw new Error("This does not look like a Word document. Save it again as .docx and retry.");
  return wordToMarkdown(xml);
}

/** @param {string} xml */
export function wordToMarkdown(xml) {
  const out = [];
  let sawTitle = false;
  // Tables would read as loose words, so they are dropped before paragraphs are read.
  for (const [, paragraph] of xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, "").matchAll(/<w:p[ >]([\s\S]*?)<\/w:p>/g)) {
    const style = /<w:pStyle w:val="([^"]+)"/.exec(paragraph)?.[1] ?? "";
    const text = [...paragraph.replace(/<w:del [\s\S]*?<\/w:del>/g, "").matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(?:tab|br)[ /]/g)]
      .map((m) => (m[1] === undefined ? " " : decode(m[1]))).join("").trim();
    if (!text) continue;
    const level = /^(?:Heading|heading|Ttulo|berschrift|Titre)\s?(\d)$/.exec(style)?.[1];
    if (/^Title$/i.test(style)) { out.push(`# ${text}`); sawTitle = true; }
    else if (level) out.push(`${"#".repeat(Math.min(Number(level) + 1, 6))} ${text}`);
    else if (/<w:numPr>/.test(paragraph)) out.push(`- ${text}`);
    else if (/^(abstract|introduction|methods|materials and methods|results|discussion|conclusions?|references|acknowledge?ments?)$/i.test(text)) out.push(`## ${text}`);
    else out.push(text);
  }
  if (!sawTitle && out.length && !out[0].startsWith("#")) out[0] = `# ${out[0]}`;
  return out.join("\n\n");
}

/** @param {string} source */
export function fromTex(source) {
  let text = source.replace(/(^|[^\\])%.*$/gm, "$1");
  /** @param {string} name */
  const arg = (name) => new RegExp(`\\\\${name}(?:\\[[^\\]]*\\])?\\{((?:[^{}]|\\{[^{}]*\\})*)\\}`).exec(text)?.[1].replace(/\\\\|\\and\b/g, ", ").replace(/\s+/g, " ").trim() ?? "";
  const title = arg("title");
  const author = arg("author");
  text = text.replace(/^[\s\S]*?\\begin\{document\}/, "").replace(/\\end\{document\}[\s\S]*$/, "").replace(/\\(?:maketitle|title|author|date)\b(?:\[[^\]]*\])?(?:\{(?:[^{}]|\{[^{}]*\})*\})?/g, "");
  text = text
    .replace(/\\begin\{abstract\}/g, "\n\n## Abstract\n\n").replace(/\\end\{abstract\}/g, "\n\n")
    .replace(/\\begin\{thebibliography\}(?:\{[^}]*\})?/g, "\n\n## References\n\n").replace(/\\bibitem(?:\[[^\]]*\])?\{[^}]*\}/g, "\n- ")
    .replace(/\\section\*?\{([^}]*)\}/g, "\n\n## $1\n\n").replace(/\\subsection\*?\{([^}]*)\}/g, "\n\n### $1\n\n").replace(/\\subsubsection\*?\{([^}]*)\}/g, "\n\n#### $1\n\n")
    .replace(/\\(?:emph|textit)\{([^}]*)\}/g, "*$1*").replace(/\\textbf\{([^}]*)\}/g, "**$1**")
    .replace(/\\(?:url|href)\{([^}]*)\}(?:\{([^}]*)\})?/g, (_, url, label) => label ?? url)
    .replace(/\\item\b/g, "\n- ").replace(/\\(?:begin|end)\{(?:itemize|enumerate|thebibliography)\}/g, "\n")
    .replace(/\\label\{[^}]*\}/g, "").replace(/~/g, " ").replace(/``|''/g, '"').replace(/\\([%&_#$])/g, "$1")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return [title && `# ${title}`, author, text].filter(Boolean).join("\n\n");
}

/** @param {string} text */
function decode(text) {
  return text.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[\da-f]+);/gi, (_, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return /** @type {Record<string, string>} */ ({ lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" })[e.toLowerCase()];
  });
}

/** Read one file from a zip, using the browser's own inflater. @param {ArrayBuffer} buffer @param {string} wanted */
async function unzipEntry(buffer, wanted) {
  const view = new DataView(buffer);
  let tail = buffer.byteLength - 22;
  while (tail >= 0 && view.getUint32(tail, true) !== 0x06054b50) tail -= 1;
  if (tail < 0) return null;
  let at = view.getUint32(tail + 16, true);
  for (let n = view.getUint16(tail + 10, true); n > 0 && view.getUint32(at, true) === 0x02014b50; n -= 1) {
    const [size, full, nameLength] = [view.getUint32(at + 20, true), view.getUint32(at + 24, true), view.getUint16(at + 28, true)];
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength));
    if (name === wanted) {
      if (full > 60_000_000) throw new Error("This Word document is too large to open here.");
      const local = view.getUint32(at + 42, true);
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = new Uint8Array(buffer, start, size);
      if (view.getUint16(at + 10, true) === 0) return new TextDecoder().decode(data);
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(stream).text();
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return null;
}
