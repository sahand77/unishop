import { smsTemplate } from "./sms-settings";
import { db } from "./db";
import { mobileNumber, sendTemplate } from "./sms";

export async function advanceFulfillment(id: string, change: { event: "confirm" } | { event: "ship"; trackingCode: string }) {
  if (change.event === "ship" && (!change.trackingCode || change.trackingCode.length > 25)) {
    throw new Error("کد رهگیری باید بین ۱ تا ۲۵ نویسه باشد.");
  }

  const confirming = change.event === "confirm";
  const { rows: [updated] } = await db().query<{ mobile: string }>(`
    UPDATE orders SET fulfillment_status=$1, tracking_code=$2
    WHERE id=$3 AND status='paid' AND fulfillment_status=$4
    RETURNING COALESCE((SELECT mobile FROM customers WHERE customers.id=orders.customer_id), customer::jsonb->>'mobile') AS mobile
  `, [
    confirming ? "awaiting_shipment" : "shipped",
    change.event === "ship" ? change.trackingCode : null,
    id,
    confirming ? "awaiting_confirmation" : "awaiting_shipment",
  ]);
  if (!updated) return "unchanged";

  try {
    const template = await smsTemplate(change.event);
    if (!template.enabled) return "disabled";
    const value = change.event === "ship" ? change.trackingCode : ` شماره سفارش: ${id.slice(0,8)}`;
    await sendTemplate(mobileNumber(updated.mobile), template.templateId, [{ name: template.parameter, value }]);
    return "sent";
  } catch (error) {
    console.error("Order SMS failed", { orderId: id, event: change.event, error });
    return "sms_failed";
  }
}
