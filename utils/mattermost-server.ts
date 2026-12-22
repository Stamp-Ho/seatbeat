import "server-only";

import { createAdminClient } from "@/utils/supabase/admin";
import { createSeatLossMessage, getMattermostWebhook, postMattermostWebhook, type SeatLossNotification } from "@/utils/mattermost";

/** Called only with an event ID returned by an authenticated, successful bid RPC. */
export async function deliverSeatLossNotification(eventId: number) {
  const admin = createAdminClient();
  const { data: event, error } = await admin.from("seat_loss_notifications")
    .update({ status: "sending" }).eq("id", eventId).eq("status", "pending")
    .select("id,class_id,payload").maybeSingle();
  if (error) {
    console.error("Mattermost notification claim failed", { eventId, code: error.code });
    return;
  }
  if (!event) return;
  let status = "sent";
  let failure: string | null = null;
  try {
    const webhook = getMattermostWebhook(event.class_id, process.env.MATTERMOST_CLASS_WEBHOOKS);
    const text = createSeatLossMessage(event.payload as SeatLossNotification, process.env.APP_URL);
    if (!webhook || !text) {
      status = "skipped";
      failure = !webhook ? "webhook_not_configured" : "no_valid_mentions";
    } else {
      await postMattermostWebhook(webhook, text);
    }
  } catch {
    status = "failed";
    failure = "webhook_delivery_failed";
    console.error("Mattermost notification delivery failed", { eventId });
  }
  const { error: updateError } = await admin.from("seat_loss_notifications").update({
    status, failure_reason: failure, processed_at: new Date().toISOString(),
  }).eq("id", eventId).eq("status", "sending");
  if (updateError) console.error("Mattermost notification status update failed", { eventId, code: updateError.code });
}
