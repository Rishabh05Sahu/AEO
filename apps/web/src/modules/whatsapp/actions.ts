"use server";

import { connectWhatsApp, disconnectWhatsApp, setMyWhatsAppNumber } from "@statwide/domain/whatsapp";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const alertsPath = (orgSlug: string) => `/o/${orgSlug}/settings/alerts`;
const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

export async function setMyWhatsAppAction(orgSlug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("whatsapp.my_number", async () => {
    const number = text(form, "number");
    await setMyWhatsAppNumber(ctx, number);
    revalidatePath(alertsPath(orgSlug));
    return number.trim() ? "WhatsApp lead alerts on for this number" : "WhatsApp lead alerts off";
  });
}

export async function connectWhatsAppAction(orgSlug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("whatsapp.connect", async () => {
    await connectWhatsApp(ctx, {
      phoneNumberId: text(form, "phoneNumberId"),
      accessToken: text(form, "accessToken"),
      templateName: text(form, "templateName"),
      templateLanguage: text(form, "templateLanguage") || undefined,
    });
    revalidatePath(alertsPath(orgSlug));
    return "WhatsApp connected";
  });
}

export async function disconnectWhatsAppAction(orgSlug: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("whatsapp.disconnect", async () => {
    await disconnectWhatsApp(ctx);
    revalidatePath(alertsPath(orgSlug));
    return "WhatsApp disconnected";
  });
}
