// ترميز بيانات الحدث داخل رابط المشاركة (#d=...) للوضع المحلي بدون قاعدة بيانات،
// حتى يفتح الرابط على أي جهاز للقراءة فقط.

import type { EventBundle } from "../types/budget.ts";

function bytesToB64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function encodeBundle(bundle: EventBundle): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(bundle));
  if (typeof CompressionStream !== "undefined") {
    return "z." + bytesToB64url(await pipe(json, new CompressionStream("deflate-raw")));
  }
  return "j." + bytesToB64url(json);
}

export async function decodeBundle(code: string): Promise<EventBundle | null> {
  try {
    const [kind, data] = [code.slice(0, 2), code.slice(2)];
    let bytes = b64urlToBytes(data);
    if (kind === "z.") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as EventBundle;
    return parsed && parsed.event && Array.isArray(parsed.items) ? parsed : null;
  } catch {
    return null;
  }
}
