import { createLogger, isUuid } from "@acknowleg/core";
import { isUniqueViolation, withTenant } from "@acknowleg/db";
import { z } from "zod";
import { applySubscription, subscriptionSchema } from "./subscription";

const log = createLogger("billing");

const eventSchema = z.object({ event_id: z.string(), event_type: z.string(), data: z.unknown() });

/**
 * BIL-02: applies a verified Paddle notification. Subscription events carry the organization in
 * `custom_data.organizationId` (set by the server on the checkout transaction and copied to the
 * subscription); the event's customer must also be that organization's billing customer, so
 * custom data alone cannot move a plan onto another tenant. Each event id is applied once.
 */
export async function handlePaddleEvent(
  raw: unknown,
): Promise<{ status: "applied" | "ignored" | "duplicate"; reason?: string }> {
  const event = eventSchema.safeParse(raw);
  if (!event.success) return { status: "ignored", reason: "not an event" };
  if (!event.data.event_type.startsWith("subscription.")) return { status: "ignored", reason: event.data.event_type };
  const sub = subscriptionSchema.safeParse(event.data.data);
  if (!sub.success) return { status: "ignored", reason: "unexpected subscription shape" };
  const organizationId = sub.data.custom_data?.organizationId;
  if (typeof organizationId !== "string" || !isUuid(organizationId))
    return { status: "ignored", reason: "no organization" };

  try {
    return await withTenant(organizationId, async (tx) => {
      const account = await tx.billingAccount.findFirst({ where: { organizationId } });
      if (!account || account.customerId !== sub.data.customer_id) {
        log.warn(
          { eventId: event.data.event_id, organizationId },
          "billing event customer does not match the organization",
        );
        return { status: "ignored" as const, reason: "customer mismatch" };
      }
      await tx.billingEvent.create({ data: { id: event.data.event_id, organizationId, type: event.data.event_type } });
      await applySubscription(tx, organizationId, sub.data);
      return { status: "applied" as const };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { status: "duplicate" };
    throw error;
  }
}
