"use client";

import { Mascot } from "@/components/art/Mascot";
import { useEffect, useState } from "react";
import type { HouseholdMember, MemberRole } from "@/types/plan";
import { ROLE_HINTS, ROLE_LABELS } from "@/types/plan";
import { memberShares } from "@/lib/plan";
import { activityText, formatMonth } from "@/lib/monthly";
import { homeCountry, formatPhoneDisplay, isValidPhone, normalizePhone } from "@/lib/phone";
import { contactsSupported, pickContacts, pickProblem } from "@/lib/contacts";
import { Badge, Button, canAutoFocus, Card, EmptyState, Field, Segmented, Sheet, TextInput, cx } from "../ui";
import { ApprovePerson, usePendingPeople } from "../participants/ApprovePerson";
import type { PlanCtx } from "./PlanHome";
import { dateLocale } from "@/lib/i18n";

export function FamilyView({ ctx }: { ctx: PlanCtx }) {
  const { plan, money } = ctx;
  const [editing, setEditing] = useState<HouseholdMember | null>(null);
  const [inviting, setInviting] = useState(false);
  const alone = plan.members.length <= 1;
  const waiting = usePendingPeople(plan.household.id, ctx.mode === "cloud" && ctx.manager, plan.members.filter((m) => !m.profileId && m.phoneNormalized).map((m) => m.id).join());
  const shares = memberShares(plan, ctx.monthKey);

  return (
    <div className="space-y-4">
      {alone ? (
        <Card className="overflow-hidden">
          <EmptyState art={<Mascot mood="hello" size={140} className="mx-auto" />} title="البيت الحين فيك أنت بس">
            أضف زوجتك أو أهلك برقم الجوال، وكل واحد يسجّل دخله ومصاريفه في نفس الخطة. تختار لكل واحد دوره.
          </EmptyState>
        </Card>
      ) : (
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <Mascot mood="hello" size={84} className="shrink-0" />
            <div>
              <p className="font-display text-lg font-bold text-teal-900">{plan.household.name}</p>
              <p className="text-xs text-ink-500">{plan.members.length} أفراد يشاركون الخطة</p>
            </div>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <ul className="divide-y divide-teal-900/[0.06]">
          {plan.members.map((m) => {
            const owner = m.profileId === plan.household.ownerId;
            const linked = !!m.profileId;
            return (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                <span aria-hidden className={cx("grid size-10 shrink-0 place-items-center rounded-full font-display text-base font-bold", owner ? "bg-teal-900 text-white" : "bg-teal-50 text-teal-900")}>
                  {m.displayName.trim().charAt(0) || "؟"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {m.displayName}
                    {m.id === ctx.meId && <span className="text-ink-500"> (أنت)</span>}
                  </p>
                  <p className="text-xs text-ink-500">
                    {m.phoneNormalized ? <span className="num">{formatPhoneDisplay(m.phoneNormalized)}</span> : "بدون رقم"}
                    {!linked && m.phoneNormalized && ctx.mode === "cloud" ? (waiting.of(m.id) ? " · بانتظار موافقتك" : " · بانتظار تسجيله في حسبة") : ""}
                  </p>
                  {!linked && waiting.of(m.id) && (
                    <ApprovePerson pending={waiting.of(m.id)!} notify={ctx.notify} onApproved={(w) => { waiting.drop(w.rowId); void ctx.saveMember({ ...m, profileId: w.person }); }} />
                  )}
                </div>
                <Badge tone={m.role === "manager" ? "teal" : m.role === "member" ? "save" : "neutral"}>{ROLE_LABELS[m.role]}</Badge>
                {ctx.manager && !owner && (
                  <button className="text-xs font-semibold text-teal-700" onClick={() => setEditing(m)}>
                    تعديل
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {ctx.manager && (
          <button onClick={() => setInviting(true)} className="press w-full border-t border-teal-900/[0.06] py-3 text-sm font-semibold text-teal-700 hover:bg-teal-50/60">
            + أضف فرداً
          </button>
        )}
      </Card>

      {ctx.mode === "local" && (
        <p className="text-center text-xs text-ink-500">الوضع المحلي: الأفراد للتنظيم فقط. المشاركة الفعلية تحتاج الحساب السحابي.</p>
      )}

      {!alone && shares.length > 0 && (
        <Card className="p-4">
          <p className="font-display text-lg font-bold text-teal-900">نصيب كل فرد في {formatMonth(ctx.monthKey)}</p>
          <p className="text-xs text-ink-500">الأسطر الخاصة تدخل في المجموع بدون اسم.</p>
          <ul className="mt-3 space-y-2">
            {shares.map((s) => {
              const max = Math.max(...shares.map((x) => Math.max(x.income, x.spent)), 1);
              return (
                <li key={s.ownerId}>
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold">{ctx.nameOf(s.ownerId)}</span>
                    <span className="text-xs text-ink-500">
                      دخل <span className="num">{money(s.income)}</span> · صرف <span className="num">{money(s.spent)}</span>
                    </span>
                  </div>
                  <div className="mt-1 flex h-1.5 gap-1">
                    <span className="bar-fill rounded-full bg-teal-700" style={{ width: `${(s.income / max) * 50}%` }} />
                    <span className="bar-fill rounded-full bg-saffron-500" style={{ width: `${(s.spent / max) * 50}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {plan.activity.length > 0 && (
        <Card className="p-4">
          <p className="font-display text-lg font-bold text-teal-900">سجل التغييرات</p>
          <ol className="mt-2 space-y-2">
            {plan.activity.slice(0, 25).map((a) => (
              <li key={a.id} className="flex gap-3 text-sm">
                <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-saffron-500" />
                <div className="min-w-0">
                  <p>
                    <b>{a.actorName || "أحد الأفراد"}</b> {activityText(a.summary)}
                  </p>
                  <p className="text-xs text-ink-500">
                    {new Intl.DateTimeFormat(dateLocale(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(a.at))}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <Sheet open={inviting || !!editing} onClose={() => { setInviting(false); setEditing(null); }} title={editing ? editing.displayName : "فرد جديد في البيت"}>
        {(inviting || editing) && (
          <MemberForm
            key={editing?.id ?? "new"}
            ctx={ctx}
            member={editing}
            onDone={() => {
              setInviting(false);
              setEditing(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function MemberForm({ ctx, member, onDone }: { ctx: PlanCtx; member: HouseholdMember | null; onDone: () => void }) {
  const [name, setName] = useState(member?.displayName ?? "");
  const [phone, setPhone] = useState(member?.phoneNormalized ?? "");
  const [role, setRole] = useState<MemberRole>(member?.role ?? "member");
  const [confirm, setConfirm] = useState(false);
  const normalized = phone.trim() ? normalizePhone(phone, homeCountry()) : null;
  const phoneBad = !!phone.trim() && !isValidPhone(normalized);
  const [canPick, setCanPick] = useState(false);
  useEffect(() => setCanPick(contactsSupported()), []);
  const [pickMsg, setPickMsg] = useState<string | null>(null);
  const fromContacts = async () => {
    setPickMsg(null);
    const res = await pickContacts();
    const one = res.contacts[0];
    if (!one) return setPickMsg(pickProblem(res));
    if (one.name) setName(one.name);
    if (one.phoneNormalized) setPhone(formatPhoneDisplay(one.phoneNormalized));
  };
  const hasLines = member ? ctx.plan.lines.some((l) => l.ownerId === member.id) : false;

  return (
    <div className="space-y-4">
      {!member && canPick && <Button variant="secondary" className="w-full" onClick={() => void fromContacts()}>من الجهات</Button>}
      {pickMsg && <p role="alert" className="rounded-xl bg-sand-100 px-3 py-2 text-sm text-over-600">{pickMsg}</p>}
      <Field label="الاسم">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="أم محمد، سارة…" autoFocus={!member && canAutoFocus()} />
      </Field>
      <Field label="رقم الجوال" hint={phoneBad ? "الرقم غير صحيح" : "يرتبط بحسابه في حسبة ويشوف الخطة متى سجّل بنفس الرقم"}>
        <TextInput dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={homeCountry() === "966" ? "05xxxxxxxx" : "رقم الجوال"} />
      </Field>
      <Field label="الدور" group>
        <Segmented
          value={role}
          onChange={setRole}
          options={(["manager", "member", "viewer"] as const).map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
        />
        <p className="mt-1.5 text-xs text-ink-500">{ROLE_HINTS[role]}</p>
      </Field>
      <Button
        size="lg"
        className="w-full"
        disabled={!name.trim() || phoneBad}
        onClick={async () => {
          const next: HouseholdMember = {
            id: member?.id ?? crypto.randomUUID(),
            householdId: ctx.plan.household.id,
            profileId: member?.profileId ?? null,
            displayName: name.trim(),
            phoneNormalized: normalized,
            role,
            createdAt: member?.createdAt ?? new Date().toISOString(),
          };
          if (await ctx.saveMember(next, member ? "حُفظ" : `أُضيف ${next.displayName}`)) onDone();
        }}
      >
        {member ? "حفظ" : "إضافة"}
      </Button>
      {member &&
        (hasLines ? (
          <p className="text-center text-xs text-ink-500">له أسطر في الخطة، فلا يُزال. تقدر تخليه مشاهداً.</p>
        ) : confirm ? (
          <Button variant="danger" className="w-full" onClick={async () => {
            if (await ctx.removeMember(member.id, "أُزيل من البيت")) onDone();
          }}>
            تأكيد الإزالة
          </Button>
        ) : (
          <button className="w-full text-center text-xs font-semibold text-ink-500 hover:text-over-600" onClick={() => setConfirm(true)}>
            إزالة من البيت
          </button>
        ))}
    </div>
  );
}
