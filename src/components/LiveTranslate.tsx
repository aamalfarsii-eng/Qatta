"use client";

// يترجم الواجهة للإنجليزية وهي تُرسم: كل نص أو placeholder أو عنوان له ترجمة في القاموس يُستبدل.
// لا يلمس حقول الإدخال ولا ما عليه translate="no" (أسماء المستخدمين وبياناتهم).
// النص العربي يبقى هو الأصل في الكود، فلو غاب نص من القاموس يظهر بالعربي ولا ينكسر شيء.

import { useEffect } from "react";
import { getLang, translate } from "@/lib/i18n";

const ATTRS = ["placeholder", "title", "aria-label"];
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE"]);
/** حقول الكتابة: لا نلمس ما كتبه المستخدم، لكن التلميح واسم الحقل من الواجهة فيُترجمان */
const FIELDS = new Set(["TEXTAREA", "INPUT"]);

export function LiveTranslate() {
  useEffect(() => {
    if (getLang() !== "en") return;
    const skip = (el: Element) => SKIP.has(el.tagName) || el.getAttribute("translate") === "no" || (el as HTMLElement).isContentEditable;
    const fixText = (n: Text) => {
      const v = n.nodeValue;
      if (!v) return;
      const p = n.parentElement;
      if (p && p.closest("[translate=no],textarea")) return;
      const o = translate(v, "en");
      if (o != null && o !== v) n.nodeValue = o;
      // «(» «2» «)» نصوص متجاورة: استبدال أولها لا يعيد رسم اتجاه البقية في Chrome، فيبقى القوس الأخير مقلوبًا
      else if (/^\s*[()[\]]/.test(v)) n.nodeValue = "\u200E" + v;
    };
    const fixEl = (el: Element) => {
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (!v) continue;
        const o = translate(v, "en");
        if (o != null && o !== v) el.setAttribute(a, o);
      }
    };
    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return fixText(root as Text);
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const el = root as Element;
      if (FIELDS.has(el.tagName) && !el.closest("[translate=no]")) return fixEl(el);
      if (skip(el) || el.closest("[translate=no]")) return;
      fixEl(el);
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => {
          if (n.nodeType !== Node.ELEMENT_NODE) return NodeFilter.FILTER_ACCEPT;
          const e = n as Element;
          if (!skip(e)) return NodeFilter.FILTER_ACCEPT;
          if (FIELDS.has(e.tagName) && e.getAttribute("translate") !== "no") fixEl(e);
          return NodeFilter.FILTER_REJECT;
        },
      });
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.nodeType === Node.TEXT_NODE) fixText(n as Text);
        else fixEl(n as Element);
      }
    };
    walk(document.body);
    const fixTitle = () => {
      const tt = translate(document.title, "en");
      if (tt && tt !== document.title) document.title = tt;
    };
    fixTitle();
    // Next يضبط العنوان بعد التحميل، فنراقب <head> أيضًا
    const head = new MutationObserver(fixTitle);
    head.observe(document.head, { subtree: true, childList: true, characterData: true });
    const mo = new MutationObserver((recs) => {
      for (const r of recs) {
        if (r.type === "characterData") fixText(r.target as Text);
        else if (r.type === "attributes") fixEl(r.target as Element);
        else r.addedNodes.forEach(walk);
      }
    });
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    return () => {
      mo.disconnect();
      head.disconnect();
    };
  }, []);
  return null;
}
