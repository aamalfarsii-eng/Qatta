// ============================================================
// /api/travel-assistant
// GET  → { enabled, map } هل المساعد والخرائط مفعّلة (بدون كشف أي مفتاح)
// POST → يبحث في الويب عن أسعار وأماكن حقيقية ويبني خطة يوم بيوم
//        يرد بأسطر NDJSON: {type:"search",query} ثم {type:"plan",plan} أو {type:"error",error}
// يحتاج ANTHROPIC_API_KEY، والخرائط تحتاج MAPBOX_TOKEN، وأسعار الفنادق المباشرة SERPAPI_KEY (اختياريان)
// ============================================================

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { CATEGORY_KEYS, type CategoryKey } from "@/types/budget";
import { costMeter } from "@/lib/aiCost";
import { applyHotel, chosenHotels, hotelOffer, searchHotels, validStay, type HotelOption } from "@/lib/hotelPrices";
import { holdPoints } from "@/lib/pointsHold";
import { cleanEnvValue, getSupabase } from "@/lib/supabase";
import { PRICE_KINDS, allItems, normalizeTravelPlan, riyadhToday, uniquePlaces, withCoords, type TravelPlan } from "@/lib/travelPlan";

export const runtime = "nodejs";
export const maxDuration = 300;

const DAILY_LIMIT = 8;
const MAX_RESUMES = 2;
const MAX_SEARCHES = 4;
/** كل بحث فنادق يُحسب من باقة SerpApi الشهرية، ومعه بحث ثانٍ لرابط الحجز */
const MAX_HOTEL_SEARCHES = 3;

const RequestSchema = z.object({
  destination: z.string().trim().min(2).max(120),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  travelers: z.number().int().min(1).max(50),
  budget: z.number().min(0).max(10_000_000).nullable(),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
  notes: z.string().max(600).default(""),
  skip: z.array(z.enum(CATEGORY_KEYS as unknown as [CategoryKey, ...CategoryKey[]])).default([]),
});

const ITEM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "categoryKey", "amount", "place", "sourceName", "sourceUrl", "note", "priceKind", "hotelId"],
  properties: {
    title: { type: "string", description: "اسم البند بالعربي، قصير وواضح" },
    categoryKey: { type: "string", enum: [...CATEGORY_KEYS] },
    amount: { type: "number", description: "التكلفة للمجموعة كاملة بعملة الطلب" },
    place: { type: ["string", "null"], description: "اسم المكان كما يُبحث عنه في الخرائط (فندق، مطعم، معلم)، أو null" },
    sourceName: { type: ["string", "null"], description: "اسم الموقع اللي أخذت منه السعر" },
    sourceUrl: { type: ["string", "null"], description: "رابط الصفحة اللي فيها السعر، من نتائج البحث فقط" },
    note: { type: ["string", "null"], description: "ملاحظة قصيرة: تقدير، يحتاج حجز مسبق، سعر للشخص × العدد..." },
    priceKind: { type: "string", enum: [...PRICE_KINDS], description: "dated: المصدر يذكر السعر لنفس التواريخ المطلوبة. from: أقل سعر معلن أو متوسط من صفحة المصدر بلا تواريخ. estimate: تقديرك" },
    hotelId: { type: ["string", "null"], description: "id الفندق المختار من نتائج hotel_prices، أو null" },
  },
} as const;

const SUBMIT_PLAN_TOOL = {
  name: "submit_plan",
  description: "سلّم خطة الرحلة النهائية. استدعها مرة واحدة في النهاية بعد البحث.",
  strict: true,
  eager_input_streaming: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["summary", "fixed", "days", "tips"],
    properties: {
      summary: { type: "string", description: "ملخص الخطة في جملتين" },
      fixed: { type: "array", description: "تكاليف الرحلة كاملة: طيران، الفندق لكل الليالي، تأمين، شريحة اتصال", items: ITEM_SCHEMA },
      days: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["day", "date", "title", "items"],
          properties: {
            day: { type: "integer" },
            date: { type: ["string", "null"], description: "YYYY-MM-DD أو null" },
            title: { type: "string", description: "عنوان اليوم، مثل: المدينة القديمة" },
            items: { type: "array", description: "أكل وفعاليات ومواصلات داخلية لهذا اليوم", items: ITEM_SCHEMA },
          },
        },
      },
      tips: { type: "array", items: { type: "string" }, description: "3 نصائح عملية بحد أقصى" },
    },
  },
};

const HOTEL_TOOL = {
  name: "hotel_prices",
  description: "أسعار فنادق مباشرة من مواقع الحجز لتواريخ محددة. groupTotal سعر المجموعة كاملة لكل الليالي والغرف مع الضريبة.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["query", "checkIn", "checkOut", "cheapest"],
    properties: {
      query: { type: "string", description: "بالإنجليزي: فنادق في المدينة أو الحي، مثل Hotels in Sultanahmet Istanbul" },
      checkIn: { type: "string", description: "YYYY-MM-DD" },
      checkOut: { type: "string", description: "YYYY-MM-DD" },
      cheapest: { type: "boolean", description: "true لترتيب النتائج بالأرخص إذا الميزانية ضيقة" },
    },
  },
};

const HOTEL_NOTE = `

للفنادق استخدم أداة hotel_prices بدل بحث الويب: مرة واحدة لكل مدينة تبيتون فيها، بتواريخ المبيت فيها، وبحد أقصى ${MAX_HOTEL_SEARCHES} مرات. اختر فندقًا واحدًا لكل مدينة يناسب الميزانية وتقييمه جيد، وضع id في hotelId و groupTotal في amount، بند واحد لكل فندق داخل fixed. التطبيق يضيف رابط الحجز بنفسه. إذا رجعت الأداة بخطأ أو بلا نتائج فابحث في الويب كالمعتاد واجعل hotelId فارغًا.`;

const SYSTEM_PROMPT = `أنت مساعد سفر لتطبيق حسبة (ميزانيات الرحلات الجماعية). المستخدمون عرب من الخليج.
ابحث في الويب عن أسعار حالية وحقيقية: الطيران من مدينة المسافر إذا ذكرها، الفنادق للتواريخ المطلوبة، تذاكر المعالم، متوسط أسعار الأكل والمواصلات.
بعد البحث استدعِ الأداة submit_plan مرة واحدة فقط، ولا تكتب الخطة نصاً.
قواعد:
- كل المبالغ للمجموعة كاملة (عدد المسافرين) وبعملة الطلب. حوّل من العملات الأخرى بسعر صرف اليوم واذكر ذلك في note.
- sourceUrl لازم يكون رابط صفحة ظهرت في نتائج بحثك، وإذا السعر تقدير بدون مصدر محدد فاجعله null واكتب «تقدير» في note.
- الفندق: اختر فندقًا محددًا باسمه، لا وصفًا مثل «فندق 3 نجوم». ضع اسمه في place، ورابط صفحة هذا الفندق نفسه في sourceUrl. المبلغ لكل الليالي وكل الغرف (شخصان في الغرفة)، واكتب في note سعر الليلة × الليالي × الغرف، وهل يشمل الضريبة إن ذكرها المصدر.
- priceKind صادق دائمًا: dated فقط إذا ذكر المصدر السعر لنفس التواريخ. إذا اختلف عدد الأشخاص أو التواريخ أو كان السعر «يبدأ من» فهو from. لا تجعل التقدير يبدو سعرًا مؤكدًا.
- place اسم مكان حقيقي يُبحث عنه في الخرائط، بالإنجليزي إذا كان أوضح.
- التزم بالميزانية إذا وُجدت، وإذا ما تكفي قل ذلك في summary واقترح الأوفر.
- لا تضع بنوداً من التصنيفات المستبعدة.
التصنيفات: transport (طيران ومواصلات)، lodging (إقامة)، activities (فعاليات وتذاكر)، food (أكل)، supplies (أخرى).`;

/** هل المساعد مفعّل؟ */
export function GET() {
  return NextResponse.json({ enabled: Boolean(process.env.ANTHROPIC_API_KEY), map: Boolean(process.env.MAPBOX_TOKEN) });
}

function userClient(token: string) {
  const url = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/+$/, "");
  const key = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/** إحداثيات الأماكن من Mapbox (بحث قريب من الوجهة) */
async function geocode(names: string[], destination: string, token: string): Promise<Map<string, { lat: number; lng: number }>> {
  const out = new Map<string, { lat: number; lng: number }>();
  const find = async (q: string, near?: { lat: number; lng: number }) => {
    const u = new URL("https://api.mapbox.com/search/geocode/v6/forward");
    u.searchParams.set("q", q);
    u.searchParams.set("limit", "1");
    u.searchParams.set("access_token", token);
    if (near) u.searchParams.set("proximity", `${near.lng},${near.lat}`);
    const r = await fetch(u, { signal: AbortSignal.timeout(6000) }).catch(() => null);
    if (!r?.ok) return null;
    const j = (await r.json().catch(() => null)) as { features?: { geometry?: { coordinates?: [number, number] } }[] } | null;
    const c = j?.features?.[0]?.geometry?.coordinates;
    return c ? { lng: c[0], lat: c[1] } : null;
  };
  const center = await find(destination);
  const results = await Promise.all(names.slice(0, 20).map((n) => find(`${n}, ${destination}`, center ?? undefined)));
  names.slice(0, 20).forEach((n, i) => {
    const c = results[i];
    // نتجاهل أي مكان طلع بعيد جداً عن الوجهة (أكثر من ~150 كم)
    if (c && (!center || Math.hypot(c.lat - center.lat, c.lng - center.lng) < 1.5)) out.set(n, c);
  });
  return out;
}

/** صورة خريطة ثابتة بالأماكن، ترجع data URL عشان يبقى المفتاح في الخادم */
async function staticMap(points: { lat: number; lng: number }[], token: string): Promise<string | null> {
  if (!points.length) return null;
  const pins = points
    .slice(0, 20)
    .map((p, i) => `pin-s-${i < 9 ? i + 1 : "circle"}+e0785a(${p.lng.toFixed(5)},${p.lat.toFixed(5)})`)
    .join(",");
  const url = `https://api.mapbox.com/styles/v1/mapbox/light-v11/static/${pins}/auto/640x360@2x?padding=40&access_token=${encodeURIComponent(token)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r?.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 1_500_000) return null;
  return `data:${r.headers.get("content-type") || "image/png"};base64,${buf.toString("base64")}`;
}

function userPrompt(q: z.infer<typeof RequestSchema>): string {
  const lines = [
    `الوجهة: ${q.destination}`,
    q.startDate ? `من ${q.startDate}${q.endDate ? ` إلى ${q.endDate}` : ""}` : "التواريخ غير محددة (افترض رحلة 4 أيام بعد شهر)",
    `عدد المسافرين: ${q.travelers}`,
    q.budget ? `الميزانية: ${q.budget} ${q.currency.toUpperCase()}` : "بدون ميزانية محددة (اقترح خطة متوسطة)",
    `العملة المطلوبة للمبالغ: ${q.currency.toUpperCase()}`,
  ];
  if (q.skip.length) lines.push(`تصنيفات مستبعدة (محجوزة مسبقاً): ${q.skip.join(", ")}`);
  if (q.notes.trim()) lines.push(`ملاحظات المسافر: ${q.notes.trim()}`);
  return lines.join("\n");
}

const EN_NOTE = "\n\nThe user reads the app in English. Write every text field of the plan (titles, names, notes, tips and the summary) in English, not Arabic.";

export async function POST(req: Request) {
  const en = req.headers.get("x-hasba-lang") === "en";
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: "مساعد السفر يحتاج تفعيل الذكاء الاصطناعي في إعدادات الموقع (ANTHROPIC_API_KEY).", code: "needs_key" },
      { status: 503 },
    );
  }

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const sb = getSupabase();
  const user = token && sb ? (await sb.auth.getUser(token).catch(() => null))?.data.user : null;
  if (!user) return NextResponse.json({ error: "سجّل دخولك عشان تستخدم مساعد السفر" }, { status: 401 });

  let q: z.infer<typeof RequestSchema>;
  try {
    q = RequestSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "اكتب الوجهة وعدد المسافرين" }, { status: 400 });
  }

  // حد يومي لكل مستخدم
  const { data: left, error: limitErr } = await userClient(token).rpc("bump_ai_usage", { p_kind: "travel", p_limit: DAILY_LIMIT });
  if (limitErr) return NextResponse.json({ error: "تعذّر التحقق من حد الاستخدام، جرّب بعد شوي" }, { status: 503 });
  if (typeof left === "number" && left < 0) {
    return NextResponse.json({ error: `وصلت الحد اليومي (${DAILY_LIMIT} خطط). جرّب بكرة.` }, { status: 429 });
  }

  const hold = await holdPoints(token, "travel");
  if (!hold.ok) return NextResponse.json({ error: hold.error, code: "points" }, { status: hold.status });

  const currency = q.currency.toUpperCase();
  const today = riyadhToday();
  const mapToken = process.env.MAPBOX_TOKEN?.trim();
  const hotelKey = process.env.SERPAPI_KEY?.trim();
  // بلا تواريخ لا يوجد سعر حقيقي لفندق
  const wantHotels = Boolean(hotelKey) && !q.skip.includes("lodging") && validStay(q.startDate, q.endDate, today);
  const enc = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(enc.encode(JSON.stringify(obj) + "\n"));
      const meter = costMeter(token, "travel");
      let ok = false;
      try {
        const client = new Anthropic();
        let searchesUsed = 0;
        const messages: Anthropic.Beta.BetaMessageParam[] = [
          { role: "user", content: `اليوم ${today}.\n${userPrompt(q)}` },
        ];
        let container: string | undefined;
        let raw: unknown = null;
        const hotels = new Map<string, HotelOption>();
        let hotelCalls = 0;
        let webPending = false;

        // جولات أداة الفنادق لا تُنقص من جولات الإكمال
        for (let round = 0; round <= MAX_RESUMES + 1 + hotelCalls && raw == null; round++) {
          const searchesLeft = MAX_SEARCHES - searchesUsed;
          const tools = [
            ...(searchesLeft > 0 || webPending
              ? [{ type: "web_search_20260318", name: "web_search", max_uses: Math.max(1, searchesLeft) }]
              : []),
            ...(wantHotels ? [HOTEL_TOOL] : []),
            SUBMIT_PLAN_TOOL,
          ] as unknown as Anthropic.Beta.BetaToolUnion[];
          const stream = client.beta.messages.stream({
            model: "claude-sonnet-5-5",
            max_tokens: 16000,
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            system: SYSTEM_PROMPT + (wantHotels ? HOTEL_NOTE : "") + (en ? EN_NOTE : ""),
            output_config: { effort: "medium" },
            tools,
            messages,
            ...(container ? { container } : {}),
          });
          stream.on("contentBlock", (block) => {
            if (block.type === "server_tool_use" && block.name === "web_search") {
              searchesUsed++;
              const query = (block.input as { query?: unknown } | null)?.query;
              if (typeof query === "string") send({ type: "search", query });
            }
          });
          const msg = meter.add(await stream.finalMessage());
          if (msg.container?.id) container = msg.container.id;

          if (msg.stop_reason === "refusal") throw new Error("refusal");
          const call = msg.content.find((b) => b.type === "tool_use" && b.name === "submit_plan");
          if (call && call.type === "tool_use") {
            if (msg.stop_reason === "max_tokens") throw new Error("too_long");
            raw = call.input;
            break;
          }
          // الخادم وقف في نص البحث: نرجع رده كما هو ونكمل
          messages.push({ role: "assistant", content: msg.content });
          const asks = msg.content.filter((b) => b.type === "tool_use" && b.name === "hotel_prices");
          if (asks.length) {
            // بحث ويب طُلب مع الأداة نفسها ينفذ في الجولة التالية، فلا نسحب أداته
            const answered = new Set(msg.content.flatMap((b) => ("tool_use_id" in b ? [b.tool_use_id] : [])));
            webPending = msg.content.some((b) => b.type === "server_tool_use" && !answered.has(b.id));
            const results: Anthropic.Beta.BetaToolResultBlockParam[] = await Promise.all(
              asks.map(async (b) => {
                const tool = b as Anthropic.Beta.BetaToolUseBlock;
                const reply = (content: string, is_error = false) => ({ type: "tool_result" as const, tool_use_id: tool.id, content, is_error });
                const a = tool.input as { query?: unknown; checkIn?: unknown; checkOut?: unknown; cheapest?: unknown };
                const query = typeof a.query === "string" ? a.query.trim().slice(0, 150) : "";
                if (!query || !validStay(a.checkIn, a.checkOut, today)) return reply("تواريخ أو كلمة بحث غير صالحة", true);
                if (hotelCalls >= MAX_HOTEL_SEARCHES) return reply("انتهى عدد مرات البحث عن الفنادق", true);
                const n = ++hotelCalls;
                send({ type: "search", query });
                const stay = { checkIn: a.checkIn as string, checkOut: a.checkOut as string, travelers: q.travelers, currency };
                const found = await searchHotels(query, a.cheapest === true, stay, hotelKey!, `h${n}-`);
                if (!found) return reply("أسعار الفنادق المباشرة غير متاحة الآن. ابحث في الويب.", true);
                found.forEach((h) => hotels.set(h.id, h));
                return reply(found.length ? JSON.stringify(found.map(({ id, name, stars, rating, reviews, groupTotal }) => ({ id, name, stars, rating, reviews, groupTotal, currency }))) : "لا نتائج. ابحث في الويب.");
              }),
            );
            messages.push({ role: "user", content: results });
            continue;
          }
          webPending = false;
          if (msg.stop_reason !== "pause_turn") {
            if (msg.stop_reason === "max_tokens") throw new Error("too_long");
            messages.push({ role: "user", content: "سلّم الخطة الآن باستدعاء submit_plan." });
          }
        }
        if (raw == null) throw new Error("no_plan");

        let plan: TravelPlan = normalizeTravelPlan(raw, { currency, today, skip: q.skip });
        const picked = chosenHotels(raw, plan, hotels);
        if (picked.size) {
          send({ type: "status", text: "يقرأ أسعار الفنادق من مواقع الحجز" });
          const priced = new Map(
            await Promise.all(
              allItems(plan).flatMap((it) => {
                const h = picked.get(it.id);
                return h ? [hotelOffer(h, hotelKey!).then((o) => [it.id, applyHotel(it, h, o, en)] as const)] : [];
              }),
            ),
          );
          const swap = <T extends { id: string }>(it: T) => (priced.get(it.id) as T | undefined) ?? it;
          plan = { ...plan, fixed: plan.fixed.map(swap), days: plan.days.map((d) => ({ ...d, items: d.items.map(swap) })) };
        }
        if (mapToken) {
          send({ type: "status", text: "أحدد الأماكن على الخريطة" });
          const coords = await geocode(uniquePlaces(plan).map((p) => p.name), q.destination, mapToken);
          plan = withCoords(plan, coords);
          plan.mapImage = await staticMap([...coords.values()], mapToken);
        }
        ok = true;
        // خطة بلا أي بحث (الويب أو أسعار الفنادق) أسعارها تقدير، فلا تُحسب عليه
        await hold.settle(searchesUsed > 0 || hotels.size > 0);
        send({ type: "plan", plan });
      } catch (err) {
        await hold.settle(false);
        const error =
          err instanceof Anthropic.AuthenticationError
            ? "مفتاح الذكاء الاصطناعي غير صالح"
            : err instanceof Anthropic.RateLimitError
              ? "طلبات كثيرة، جرّب بعد شوي"
              : err instanceof Anthropic.APIError
                ? `خطأ من خدمة الذكاء الاصطناعي (${err.status})`
                : err instanceof Error && err.message === "refusal"
                  ? "ما قدر المساعد يكمل هذا الطلب، جرّب صياغة ثانية"
                  : "ما قدرت أكمل الخطة، جرّب مرة ثانية";
        send({ type: "error", error });
      } finally {
        await meter.save(ok);
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
