// مستخرج نصوص PDF بسيط (خادم فقط) — يفك ضغط FlateDecode ويقرأ أوامر النص Tj/TJ.
// يعمل مع أغلب تذاكر وحجوزات PDF المولدة آلياً؛ ملفات PDF الممسوحة ضوئياً تحتاج الذكاء الاصطناعي.

import { inflateSync } from "node:zlib";

function decodePdfString(s: string): string {
  return s
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\(\d{1,3})/g, (_, o: string) => String.fromCharCode(parseInt(o, 8)))
    .replace(/\\\\/g, "\\");
}

function decodeHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  if (clean.length >= 4 && clean.toUpperCase().startsWith("FEFF")) {
    let out = "";
    for (let i = 4; i + 3 < clean.length; i += 4) out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
    return out;
  }
  let out = "";
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const c = parseInt(clean.slice(i, i + 2), 16);
    if (c >= 32 && c < 127) out += String.fromCharCode(c);
  }
  return out;
}

function textFromContent(content: string): string {
  const out: string[] = [];
  const re = /\[((?:[^\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]+)>\s*Tj|(T\*|ET|Td|TD)/g;
  for (const m of content.matchAll(re)) {
    if (m[1] != null) {
      const parts: string[] = [];
      for (const p of m[1].matchAll(/\(((?:[^()\\]|\\.)*)\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g)) {
        if (p[1] != null) parts.push(decodePdfString(p[1]));
        else if (p[2] != null) parts.push(decodeHexString(p[2]));
        else if (p[3] != null && Number(p[3]) < -200) parts.push(" ");
      }
      out.push(parts.join(""));
    } else if (m[2] != null) out.push(decodePdfString(m[2]));
    else if (m[3] != null) out.push(decodeHexString(m[3]));
    else if (m[4]) out.push(m[4] === "ET" || m[4] === "T*" ? "\n" : " ");
  }
  return out.join("").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

export function extractPdfText(buf: Buffer): string {
  const bin = buf.toString("latin1");
  const chunks: string[] = [];
  const streamRe = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(bin))) {
    const start = m.index + m[0].length;
    const end = bin.indexOf("endstream", start);
    if (end < 0) break;
    const raw = buf.subarray(start, end);
    let content: string | null = null;
    try {
      content = inflateSync(raw).toString("latin1");
    } catch {
      const asText = raw.toString("latin1");
      if (/\bBT\b/.test(asText)) content = asText;
    }
    if (content && /\bBT\b/.test(content)) {
      const t = textFromContent(content);
      if (t) chunks.push(t);
    }
    streamRe.lastIndex = end + 9;
  }
  return chunks.join("\n").slice(0, 20000);
}
