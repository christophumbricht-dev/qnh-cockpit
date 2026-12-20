// The small part of Markdown our rule files use → HTML: headings, lists (one nested level), tables, bold, code.
// Everything is escaped first, so no HTML of a file reaches the page. Tested in tests/social-rules.test.mjs.
import { esc } from "../format.js";

// code first (its content stays as it is), then bold, which may hold code
const inline = (t) => {
  const codes = [];
  return esc(String(t).replace(/\u0000/g, "").replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`))
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\u0000(\d+)\u0000/g, (_, n) => `<code>${esc(codes[n])}</code>`);
};

export function rulesHtml(md) {
  const out = [], open = [];   // open = stack of list tags
  let para = [], table = [];
  const flushPara = () => { if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`); para = []; };
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.filter((r) => !/^\|[\s:|-]+\|$/.test(r)).map((r) => r.replace(/^\||\|$/g, "").split("|"));
    out.push(`<div class="table-wrap"><table class="kon-table">${rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${inline(c.trim())}</td>` : `<th>${inline(c.trim())}</th>`)).join("")}</tr>`).join("")}</table></div>`);
    table = [];
  };
  const closeTo = (n) => { while (open.length > n) out.push(`</li></${open.pop()}>`); };
  for (const raw of String(md ?? "").split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (/^\|.*\|$/.test(line)) { flushPara(); closeTo(0); table.push(line); continue; }
    flushTable();
    const head = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^(\s*)(?:([-*])|(\d+)\.)\s+(.*)$/.exec(line);
    if (!line.trim()) flushPara();
    else if (head) { flushPara(); closeTo(0); const h = Math.min(6, head[1].length + 2); out.push(`<h${h}>${inline(head[2])}</h${h}>`); }
    else if (item) {
      flushPara();
      const tag = item[2] ? "ul" : "ol";
      const level = item[1].length >= 2 && open.length ? 2 : 1;
      closeTo(level);
      if (open.length === level && open[level - 1] !== tag) closeTo(level - 1);
      if (open.length === level) out.push("</li><li>");
      else { open.push(tag); out.push(tag === "ol" && item[3] !== "1" ? `<ol start="${Number(item[3])}"><li>` : `<${tag}><li>`); }
      out.push(inline(item[4]));
    }
    else if (open.length && /^\s/.test(line)) out.push(` ${inline(line.trim())}`);
    else { closeTo(0); para.push(line.trim()); }
  }
  flushPara(); flushTable(); closeTo(0);
  return out.join("");
}

// the text of one section («## title») of a file, without its heading
export function section(md, title) {
  const lines = String(md).split(/\r?\n/);
  const from = lines.findIndex((l) => l.replace(/^#+\s+/, "") === title && /^#/.test(l));
  if (from < 0) return null;
  const depth = /^#+/.exec(lines[from])[0].length;
  const rest = lines.slice(from + 1);
  const to = rest.findIndex((l) => /^#+\s/.test(l) && /^#+/.exec(l)[0].length <= depth);
  return (to < 0 ? rest : rest.slice(0, to)).join("\n").trim();
}
