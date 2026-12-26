// يستخرج النصوص العربية التي تظهر في الواجهة من ملفات TSX، لاختبار أن لها ترجمة إنجليزية.
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const { parse } = createRequire(import.meta.url)("next/dist/compiled/babel/parser") as { parse: (code: string, opts: object) => unknown };
const ARABIC = /[\u0621-\u064A]/;
type Node = { type: string; loc: { start: { line: number } }; [k: string]: unknown };

export function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsxFiles(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []));
}

const flat = (n: Node): Node[] => (n.type === "BinaryExpression" && n.operator === "+" ? [...flat(n.left as Node), ...flat(n.right as Node)] : [n]);

/** نص JSX كما يرسمه React: الأسطر الملتفة تُدمج بمسافة */
const jsxText = (raw: string) =>
  raw.split(/\r?\n/).map((l, i, all) => { const s = i ? l.trimStart() : l; return i < all.length - 1 ? s.trimEnd() : s; }).filter(Boolean).join(" ");

export function arabicTexts(file: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  const add = (text: string, n: Node) => {
    if (ARABIC.test(text)) out.push({ text: text.trim(), line: n.loc.start.line });
  };
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const n = v as Node;
    if (n.type === "JSXText") add(jsxText(n.value as string), n);
    else if (n.type === "StringLiteral") add(n.value as string, n);
    else if (n.type === "TemplateLiteral") {
      const quasis = n.quasis as { value: { cooked: string } }[];
      // 7 مكان كل متغير: القوالب {0} والأنماط الرقمية تقبله
      add(quasis.map((q) => q.value.cooked).join("7"), n);
    }
    // "نص " + قيمة + " نص" يصل للصفحة نصًا واحدًا
    if (n.type === "BinaryExpression" && n.operator === "+") {
      const parts = flat(n);
      if (parts.some((p) => p.type === "StringLiteral")) {
        add(parts.map((p) => (p.type === "StringLiteral" ? (p.value as string) : "7")).join(""), n);
        return walk(parts.filter((p) => p.type !== "StringLiteral"));
      }
    }
    for (const [k, c] of Object.entries(n)) if (k !== "loc" && !k.endsWith("Comments")) walk(c);
  };
  walk(parse(readFileSync(file, "utf8"), { sourceType: "module", plugins: ["typescript", "jsx"] }));
  return out;
}
