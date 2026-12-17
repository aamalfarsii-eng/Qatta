// المستخلصات المحفوظة: كل مستخلص سجل في project_records (kind = 'claim') مربوط بعقده.
// الدورة: مسودة ← مرفوع للاعتماد ← معتمد (مقفل) أو مرفوض (يرجع مسودة للتعديل).
// الاعتماد والرفض لمالك المشروع، والخادم يختم الاسم والوقت (ترحيل 202612190003).

import type { ClaimRow } from "./contract.ts";

export type ClaimStatus = "draft" | "submitted" | "approved" | "rejected";
export const CLAIM_STATUS: Record<ClaimStatus, string> = { draft: "مسودة", submitted: "مرفوع للاعتماد", approved: "معتمد", rejected: "مرفوض" };

/** محتوى المستخلص كما رُفع (يُحفظ في body) */
export interface ClaimSnapshot {
  v: 1;
  number: number;
  rows: ClaimRow[];
  retentionPercent: number;
  earned: number;
  retention: number;
  paid: number;
  net: number;
}

export interface SavedClaim {
  id: string;
  contractId: string;
  title: string;
  status: ClaimStatus;
  snapshot: ClaimSnapshot | null;
  net: number;
  decidedByName: string | null;
  decidedAt: string | null;
  note: string | null;
  updatedAt: string;
}

type Row = Record<string, unknown>;

export function parseSnapshot(body: unknown): ClaimSnapshot | null {
  if (typeof body !== "string" || !body) return null;
  try {
    const s = JSON.parse(body) as Partial<ClaimSnapshot>;
    if (s.v !== 1 || !Array.isArray(s.rows) || typeof s.net !== "number") return null;
    return s as ClaimSnapshot;
  } catch {
    return null;
  }
}

export function toClaim(r: Row): SavedClaim {
  const snapshot = parseSnapshot(r.body);
  const status = (["draft", "submitted", "approved", "rejected"] as const).find((s) => s === r.claim_status) ?? "draft";
  return {
    id: String(r.id),
    contractId: String(r.contract_id ?? ""),
    title: String(r.title ?? ""),
    status,
    snapshot,
    net: r.amount == null ? (snapshot?.net ?? 0) : Number(r.amount),
    decidedByName: r.decided_by_name == null ? null : String(r.decided_by_name),
    decidedAt: r.decided_at == null ? null : String(r.decided_at),
    note: r.decision_note == null ? null : String(r.decision_note),
    updatedAt: String(r.updated_at ?? ""),
  };
}

/** رقم المستخلص التالي للعقد: أكبر رقم محفوظ + 1 (ولا يقل عن الدفعات القديمة المسماة «مستخلص») */
export function nextClaimNumber(saved: SavedClaim[], legacyCount = 0): number {
  const max = saved.reduce((m, c) => Math.max(m, c.snapshot?.number ?? 0), 0);
  return Math.max(max, legacyCount) + 1;
}

/** ما الذي يقدر يسويه هذا المستخدم بالمستخلص الآن */
export function claimActions(c: Pick<SavedClaim, "status">, isOwner: boolean) {
  return {
    edit: c.status === "draft",
    submit: c.status === "draft",
    decide: isOwner && c.status === "submitted",
    reopen: c.status === "rejected",
    pay: c.status === "approved",
  };
}

