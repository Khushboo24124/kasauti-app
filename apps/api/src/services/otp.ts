// One-time codes for the customer's agreement. Sent on WhatsApp (Meta Cloud API, authentication template)
// when configured; otherwise shown on the jeweller's screen and labelled as a demo OTP.
import type { Env } from "../env";

export const OTP_MINUTES = 10;

export async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, "0")).join("");
}
export const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");

export async function sendOtp(env: Env, channel: "whatsapp" | "sms", phone10: string, code: string): Promise<{ sent: boolean; how: string }> {
  if (channel === "whatsapp" && env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_OTP_TEMPLATE) {
    const r = await fetch(`https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to: `91${phone10}`, type: "template",
        template: {
          name: env.WHATSAPP_OTP_TEMPLATE, language: { code: "en" },
          components: [{ type: "body", parameters: [{ type: "text", text: code }] }, { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] }],
        },
      }),
    }).catch(() => null);
    if (r?.ok) return { sent: true, how: "WhatsApp" };
    return { sent: false, how: "WhatsApp sending failed; demo OTP shown instead" };
  }
  return { sent: false, how: channel === "sms" ? "SMS sending not connected yet (needs DLT registration)" : "WhatsApp sending not set up yet" };
}
