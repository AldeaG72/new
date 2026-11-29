import "server-only";
import { revalidateTag } from "next/cache";
import { emailHtml, emailOf, sendEmail, siteUrl } from "@/lib/email";
import { redis } from "@/lib/redis";
import { keys } from "@/lib/redis/store";
import { stripe, stripeConfigured } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/server";
import { offerForEvent } from "@/lib/waitlist";

/** Plans offered at checkout. The last instalment must fall at least 7 days before the event. */
export const INSTALMENT_OPTIONS = [3, 6] as const;
export function instalmentsAllowed(n: number, eventStartsAt: string, now = Date.now()) {
  return now + 30 * (n - 1) * 86_400_000 <= new Date(eventStartsAt).getTime() - 7 * 86_400_000;
}

type ChargeResult = { ok: boolean; status: string; error?: string };
type DefaultResult = { status: string; already?: boolean; kept_cents?: number; lines?: { ticket_type_id: string; qty: number }[]; event_id?: string; user_id?: string };

const money = (cents: number, currency: string) => `${(cents / 100).toFixed(2)} ${currency}`;

/**
 * Charges the next unpaid instalment of a plan, off-session, on the card saved at checkout.
 * Seeded demo plans have no real card: their charge is simulated so the flow can be shown.
 * `force` charges before the due date (the admin's "charge now" button).
 */
export async function chargeNextInstalment(planId: string, { force = false } = {}): Promise<ChargeResult> {
  const db = createServiceClient();
  const { data: plan } = await db
    .from("instalment_plans")
    .select("id, order_id, user_id, instalments, currency, status, stripe_customer_id, stripe_payment_method_id, orders(event_id, events(title))")
    .eq("id", planId)
    .single();
  if (!plan) return { ok: false, status: "not_found", error: "plan not found" };
  if (plan.status !== "active") return { ok: false, status: plan.status, error: `plan is ${plan.status}` };
  const { data: next } = await db
    .from("instalment_payments")
    .select("id, seq, amount_cents, due_at, attempts")
    .eq("plan_id", planId)
    .eq("status", "scheduled")
    .order("seq")
    .limit(1)
    .maybeSingle();
  if (!next) return { ok: false, status: "nothing_due" };
  if (!force && new Date(next.due_at).getTime() > Date.now()) return { ok: false, status: "not_due" };

  const title = (plan.orders as unknown as { events: { title: string } | null } | null)?.events?.title ?? "";
  let paymentIntent: string | null = null;
  let error: string | null = null;

  if (plan.stripe_payment_method_id && plan.stripe_customer_id && stripeConfigured()) {
    try {
      const pi = await stripe().paymentIntents.create(
        {
          amount: next.amount_cents,
          currency: plan.currency.toLowerCase(),
          customer: plan.stripe_customer_id,
          payment_method: plan.stripe_payment_method_id,
          off_session: true,
          confirm: true,
          description: `${title}: instalment ${next.seq}/${plan.instalments} (biletzel demo)`,
          metadata: { kind: "instalment", planId, seq: String(next.seq), orderId: plan.order_id },
        },
        { idempotencyKey: `instalment:${next.id}:${next.attempts}` },
      );
      if (pi.status === "succeeded") paymentIntent = pi.id;
      else error = `payment ${pi.status}`;
    } catch (e) {
      error = (e as { message?: string }).message ?? "charge failed";
    }
  } else {
    paymentIntent = `sim_${next.id.slice(0, 8)}_${Date.now()}`; // seeded plan without a real card
  }

  if (paymentIntent) {
    const { data } = await db.rpc("record_instalment_paid", { p_plan_id: planId, p_seq: next.seq, p_payment_intent: paymentIntent });
    const res = data as { status: string } | null;
    const done = res?.status === "completed";
    await sendEmail({
      to: await emailOf(plan.user_id),
      kind: done ? "instalments_completed" : "instalment_paid",
      subject: done ? `Biletele tale sunt gata: ${title}` : `Rata ${next.seq}/${plan.instalments} a fost plătită: ${title}`,
      html: emailHtml({
        title: done ? "Ai plătit toate ratele" : `Rata ${next.seq} din ${plan.instalments} a fost plătită`,
        lines: done
          ? [`Ultima rată (${money(next.amount_cents, plan.currency)}) a fost încasată.`, "Biletele sunt acum disponibile în aplicație, cu codul QR pentru intrare."]
          : [`Am încasat ${money(next.amount_cents, plan.currency)} de pe card.`, "Biletele rămân rezervate pentru tine până la ultima rată."],
        cta: { label: "Biletele mele", href: `${siteUrl()}/tickets` },
      }),
    });
    revalidateTag("events");
    return { ok: true, status: res?.status ?? "active" };
  }

  const { data } = await db.rpc("record_instalment_failed", { p_plan_id: planId, p_seq: next.seq, p_error: error ?? "declined" });
  const res = data as (DefaultResult & { attempts?: number }) | null;
  if (res?.status === "defaulted" && !res.already) await afterDefault(res, title, plan.currency);
  else
    await sendEmail({
      to: await emailOf(plan.user_id),
      kind: "instalment_failed",
      subject: `Plata ratei ${next.seq} nu a reușit: ${title}`,
      html: emailHtml({
        title: "Nu am putut încasa rata",
        lines: [`Cardul a refuzat ${money(next.amount_cents, plan.currency)} (${error ?? "plată refuzată"}).`, "Reîncercăm automat. După 3 încercări eșuate biletele se anulează, iar ce ai plătit până acum nu se returnează."],
        cta: { label: "Biletele mele", href: `${siteUrl()}/tickets` },
      }),
    });
  return { ok: false, status: res?.status ?? "retry", error: error ?? undefined };
}

/** After a default: put the stock back (waitlist first) and tell the fan. */
async function afterDefault(res: DefaultResult, title: string, currency: string) {
  if (redis && res.event_id) for (const l of res.lines ?? []) await redis.incrby(keys.stock(res.event_id, l.ticket_type_id), l.qty);
  if (res.event_id) await offerForEvent(res.event_id);
  revalidateTag("events");
  if (res.user_id)
    await sendEmail({
      to: await emailOf(res.user_id),
      kind: "instalments_defaulted",
      subject: `Biletele au fost anulate: ${title}`,
      html: emailHtml({
        title: "Planul de rate a fost reziliat",
        lines: ["După 3 încercări eșuate de a încasa rata, biletele au fost anulate și au revenit la vânzare.", `Suma plătită până acum (${money(res.kept_cents ?? 0, currency)}) nu se returnează, conform condițiilor plății în rate.`],
      }),
    });
}

/** Daily job: charge every instalment that is due (and retry failed ones after 2 days). */
export async function chargeDueInstalments() {
  const db = createServiceClient();
  const { data } = await db
    .from("instalment_payments")
    .select("plan_id, last_attempt_at, instalment_plans!inner(status)")
    .eq("status", "scheduled")
    .eq("instalment_plans.status", "active")
    .lte("due_at", new Date().toISOString())
    .limit(200);
  const results: Record<string, number> = {};
  const seen = new Set<string>();
  for (const p of data ?? []) {
    if (seen.has(p.plan_id)) continue;
    seen.add(p.plan_id);
    if (p.last_attempt_at && Date.now() - new Date(p.last_attempt_at).getTime() < 2 * 86_400_000) continue;
    const r = await chargeNextInstalment(p.plan_id);
    results[r.status] = (results[r.status] ?? 0) + 1;
  }
  return results;
}
