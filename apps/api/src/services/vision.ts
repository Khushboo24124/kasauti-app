// Reads numbers and text off photos with Google Gemini (JSON output). It never judges purity from a photo of the piece.
import type { Env } from "../env";
import { HttpError } from "../lib/http";
import { callGemini } from "./gemini";

type Schema = Record<string, unknown>;
const S = (props: Record<string, string>): Schema => ({
  type: "OBJECT",
  properties: Object.fromEntries(Object.entries(props).map(([k, t]) => [k, { type: t, nullable: true }])),
});

export const READERS: Record<string, { prompt: string; schema: Schema }> = {
  weight: {
    prompt: "This is a photo of a jewellery weighing scale display. Read the weight shown, in grams. If the display is not readable, return null.",
    schema: S({ grams: "NUMBER" }),
  },
  id_doc: {
    prompt: "This is an Indian identity document: an Aadhaar card (front or back), an e-Aadhaar letter (a full printed page, the card part is usually at the bottom), or a PAN card. It may be rotated. Read the holder's name, the date of birth (printed as DOB, Date of Birth or जन्म तिथि, often DD/MM/YYYY: return it as YYYY-MM-DD), or if only a Year of Birth (जन्म वर्ष) is printed, return that year in yearOfBirth and leave dob null. Return only the LAST 4 characters of the Aadhaar or PAN number. Never return the full ID number. docType is aadhaar or pan.",
    schema: S({ docType: "STRING", name: "STRING", dob: "STRING", yearOfBirth: "NUMBER", last4: "STRING" }),
  },
  bill: {
    prompt: "This is an old jewellery purchase bill. Read the shop name, bill date (YYYY-MM-DD), the karat written for the item (like 22K), the item description and its net gold weight in grams.",
    schema: S({ shop: "STRING", date: "STRING", karat: "STRING", item: "STRING", weightG: "NUMBER" }),
  },
  bis: {
    prompt: "This is a screenshot of the BIS CARE app's hallmark verification result. Read the HUID (6 characters), article type, purity (like 22K916 or 18K750), gross weight in grams, date of hallmarking (YYYY-MM-DD), the assaying and hallmarking centre name, and the jeweller registration number.",
    schema: S({ huid: "STRING", articleType: "STRING", purity: "STRING", grossWeightG: "NUMBER", hallmarkDate: "STRING", ahc: "STRING", jewellerReg: "STRING" }),
  },
  report: {
    prompt: "This is a gold purity test report from a lab or testing shop (it may be photographed sideways or upside down), or the result screen of a karat meter (XRF). Read: the lab or machine name, its address, the serial or report number, the test date (YYYY-MM-DD) and time, the customer name written on it, the sample type (for example RAWA, DHELA, ornament), the sample weight in grams, the gold purity as a percentage (for example 74.62), the karat shown (for example 17.91), the fine gold weight in grams, and every other metal listed with its percentage. Copy numbers exactly as printed; use null for anything not printed.",
    schema: {
      type: "OBJECT",
      properties: {
        ...Object.fromEntries(Object.entries({ lab: "STRING", address: "STRING", reportNo: "STRING", date: "STRING", time: "STRING", customerName: "STRING", sampleType: "STRING", sampleWeightG: "NUMBER", purityPct: "NUMBER", karat: "NUMBER", fineG: "NUMBER" }).map(([k, t]) => [k, { type: t, nullable: true }])),
        elements: { type: "ARRAY", nullable: true, items: { type: "OBJECT", properties: { name: { type: "STRING" }, pct: { type: "NUMBER" } } } },
      },
    },
  },
};

// The jeweller's spoken verdict after a shop check (touchstone, acid or melting), in any Indian language.
READERS.voice = {
  prompt: "This is a jeweller's voice note, in Hindi, English or another Indian language, giving their verdict on a piece of gold jewellery they have just tested in the shop. Write down exactly what they said (transcript, in the language spoken). Give the purity they state: purityPct as a percentage if they say one (for example 91.6), and karat as a number if they say a karat (for example 22 for '22 carat' or 'baais carat'). Give the test method if they say it: touchstone (kasauti), acid, or melt (melting, gala ke). If no purity or karat is stated, return null for both. Never guess a purity that was not said.",
  schema: { type: "OBJECT", properties: { transcript: { type: "STRING" }, purityPct: { type: "NUMBER", nullable: true }, karat: { type: "NUMBER", nullable: true }, technique: { type: "STRING", nullable: true } }, required: ["transcript"] } as any,
};

export async function readPhoto(env: Env, kind: keyof typeof READERS, mime: string, base64: string): Promise<Record<string, any>> {
  if (!env.GEMINI_API_KEY) throw new HttpError(503, "photo reading is not set up yet (GEMINI_API_KEY missing)");
  const reader = READERS[kind];
  const r = await callGemini(env, thinking => ({
    contents: [{ parts: [{ inline_data: { mime_type: mime, data: base64 } }, { text: reader.prompt }] }],
    generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: reader.schema, ...(thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}) },
  }), 30000);
  if (!r) throw new HttpError(502, "the photo reader is taking too long; try again");
  const what = kind === "voice" ? "voice note" : "photo";
  if (r.status === 429) throw new HttpError(503, "the photo reader has used up today's free Gemini allowance; it resets at 1:30 pm. To avoid this, turn on billing for the Gemini key");
  if (r.status === 503) throw new HttpError(503, "the photo reader is busy right now; try again in a minute");
  if (!r.ok) throw new HttpError(502, `photo reader error (${r.status}); retake the photo or try again`);
  const j: any = await r.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
  try { return JSON.parse(text); } catch { throw new HttpError(422, what === "voice note" ? "could not understand the voice note; record it again, clearly" : "could not read the photo clearly; retake it straight on, in good light"); }
}
