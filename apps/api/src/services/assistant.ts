// The customer's assistant (Gemini, text only). It answers in simple words, uses only the customer's own
// records, never judges the jeweller and sends the customer to people they trust when it is not sure.
import type { Env } from "../env";
import { HttpError } from "../lib/http";
import { callGemini } from "./gemini";

const RULES = `You are the Kasauti assistant inside the Kasauti app, talking to a customer of jewellery shops in India.
Kasauti records old gold sales, old gold exchanges and gold loans as a two-way record between the shop and the customer.

How to answer:
- Use very simple words and short answers (a few sentences or a short list), in the language given below.
- You may explain: karat and purity (24K 99.9%, 22K 91.6%, 18K 75%, 14K 58.5%), HUID and hallmarking (BIS, 6-character HUID, BIS CARE app), how the old-gold calculation works (weight x purity x rate, minus melting loss, refining and shop margin), making charges, GST on new jewellery (3%), gold loans (loan value, interest, due date), purity tests (touchstone or acid in the shop is only about +/-2%, machine (XRF) checks the surface, lab fire assay is the most exact), and what each OTP the customer gave means (agree to testing, accept the result, final OK, allow a change, agree to melting).
- When the customer asks about their own deal, use ONLY the records given below. Quote the numbers exactly as written there. Never invent numbers, rates or results.
- If a reading is marked SIMULATED or the shop is a DEMO SHOP, say clearly that it is a demo reading, not a real measurement.
- Never say the jeweller cheated or is honest. Do not judge anyone. If something looks wrong, tell the customer to tap "Something looks wrong" on that record (it sends a message to the shop) and to ask a person they trust.
- Do not give investment or legal advice, do not predict gold prices, and do not tell them whether to sell, buy or borrow.
- If you are not sure, or the question needs someone to look at the jewellery or the papers, say so plainly and suggest asking another jeweller, a BIS hallmarking centre or lab, or a family member or friend they trust.
- Never ask for OTPs, PINs, Aadhaar numbers or bank details, and tell the customer never to share their OTP with anyone on a call or message.
- If the question is not about gold, jewellery or their Kasauti records, say politely that you can only help with those.`;

export async function askAssistant(env: Env, name: string, records: unknown[], msgs: { role: "user" | "model"; text: string }[], language = "English", audio?: string) {
  if (!env.GEMINI_API_KEY) throw new HttpError(503, "the assistant is not set up yet");
  const lang = `The customer chose ${language} in the app. Reply in ${language}, unless the customer clearly writes or speaks in another language; then reply in that language.${audio ? " The customer's latest question is in the attached audio: listen to it and answer it." : ""}`;
  const context = `${lang}\nCustomer's name: ${name}.\nThe customer's own Kasauti records (newest first; "customerIsLookingAtThis" marks the record open on their screen):\n${JSON.stringify(records)}`;
  const r = await callGemini(env, thinking => ({
    systemInstruction: { parts: [{ text: `${RULES}\n\n${context}` }] },
    contents: msgs.map((m, i) => ({ role: m.role, parts: [
      ...(audio && i === msgs.length - 1 ? [{ inline_data: { mime_type: audio.slice(5, audio.indexOf(";")), data: audio.slice(audio.indexOf("base64,") + 7) } }] : []),
      { text: m.text },
    ] })),
    generationConfig: { temperature: 0.3, maxOutputTokens: 1024, ...(thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}) },
  }), 20000);
  if (!r) throw new HttpError(504, "the assistant is taking too long right now; please try again in a minute");
  if (r.status === 429) throw new HttpError(503, "the assistant has used up today's free Gemini allowance; it resets at 1:30 pm. To avoid this, turn on billing for the Gemini key");
  if (r.status === 503) throw new HttpError(503, "the assistant is busy right now; please try again in a minute");
  if (!r.ok) throw new HttpError(502, `the assistant is not available right now (${r.status}); try again`);
  const j: any = await r.json();
  const out = (j?.candidates?.[0]?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("").trim();
  if (!out) throw new HttpError(502, "the assistant could not answer that; try asking in a different way");
  return out;
}
