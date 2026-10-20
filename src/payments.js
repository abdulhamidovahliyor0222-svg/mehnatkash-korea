// Telegram Stars (XTR). Digital goods only: provider_token is empty. Everything is gated by PAYMENTS_ENABLED (default false).
// Legal guard: nothing here charges for job search or job placement (Employment Security Act) — only AI credits / study & forms consulting.
import { PRODUCTS } from "./config.js";
import { t } from "./i18n.js";

export const premiumUI = (env) => String(env?.PREMIUM_UI_ENABLED || "false").toLowerCase() === "true";
export const paymentsOn = (env) => String(env.PAYMENTS_ENABLED || "false").toLowerCase() === "true";

export async function sendInvoice(ctx, product, extra = "") {
  const p = PRODUCTS[product];
  if (!p || !paymentsOn(ctx.env)) return null;
  const L = ctx.lang;
  const tk = { premium_30: ["inv_month_t", "inv_month_d"], ai_pack_50: ["inv_pack_t", "inv_pack_d"], consult_60: ["inv_consult_t", "inv_consult_d"] }[product];
  return await ctx.tg.call("sendInvoice", {
    chat_id: ctx.chatId, title: t(L, tk[0]).slice(0, 32), description: t(L, tk[1]).slice(0, 255),
    payload: `${product}:${ctx.u.id}${extra ? `:${extra}` : ""}`, provider_token: "", currency: "XTR", prices: [{ label: t(L, tk[0]).slice(0, 32), amount: p.stars }],
  });
}

export async function onPreCheckout(env, store, tg, q) {
  const [product, uid] = String(q.invoice_payload || "").split(":");
  const p = PRODUCTS[product];
  const ok = paymentsOn(env) && p && +uid === q.from.id && q.currency === "XTR" && q.total_amount === p.stars;
  await tg.call("answerPreCheckoutQuery", ok ? { pre_checkout_query_id: q.id, ok: true } : { pre_checkout_query_id: q.id, ok: false, error_message: "Payments are not available right now." });
  return ok;
}

export async function onSuccessfulPayment(env, store, tg, msg) {
  const sp = msg.successful_payment;
  const [product, uid, extra] = String(sp.invoice_payload || "").split(":");
  const p = PRODUCTS[product];
  await store.addPayment({ charge_id: sp.telegram_payment_charge_id, user_id: msg.from.id, product, stars: sp.total_amount, status: "paid" });
  if (!p || +uid !== msg.from.id) return null;
  if (p.kind === "premium") await store.grant(msg.from.id, "premium", p.days);
  if (p.kind === "pack") await store.grant(msg.from.id, "pack", 0, p.credits);
  if (p.kind === "consult" && extra) await store.db.prepare("UPDATE bookings SET status = 'paid' WHERE id = ? AND user_id = ?").bind(+extra, msg.from.id).run();
  return product;
}

export async function refund(env, store, tg, uid, chargeId) {
  const pay = await store.payment(chargeId);
  if (!pay || pay.user_id !== uid) return "unknown charge";
  await tg.call("refundStarPayment", { user_id: uid, telegram_payment_charge_id: chargeId });
  await store.setPaymentStatus(chargeId, "refunded");
  const p = PRODUCTS[pay.product];
  if (p?.kind === "premium") await store.revoke(uid, "premium");
  return "refunded";
}
