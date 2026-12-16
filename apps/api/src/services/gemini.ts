// One way to call Gemini for the photo reader and the assistant.
// - "low" thinking: these are simple tasks; the default (high) thinking is several times slower.
// - Gemini is sometimes overloaded (503) or rate-limited (429): wait a moment and ask the backup model.
// - If a model refuses the thinking setting (400), ask it again without it.
// Returns the Response, or null if nothing answered in time.
import type { Env } from "../env";

export async function callGemini(env: Env, body: (thinking: boolean) => object, timeoutMs: number): Promise<Response | null> {
  const models = [env.GEMINI_MODEL || "gemini-3.8-flash", env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash"]
    .filter((m, i, a) => a.indexOf(m) === i);
  let last: Response | null = null;
  for (const model of models) {
    let thinking = true;
    for (let attempt = 0; attempt < 3; attempt++) {
      let r: Response | null = null;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST", signal: AbortSignal.timeout(timeoutMs),
          headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY! },
          body: JSON.stringify(body(thinking)),
        });
      } catch { r = null; }
      if (!r) break;                                                          // too slow: go to the next model
      if (r.status === 400 && thinking) { thinking = false; continue; }   // setting refused: same model, without it
      if (r.ok) return r;
      if (![429, 500, 503, 404].includes(r.status)) return r;                 // a real error (bad key, bad photo): report it
      last = r;
      if (r.status === 404) break;                                       // model not available to this key: next model
      if (attempt === 0) { await new Promise(res => setTimeout(res, 1200)); continue; }  // busy: one more try
      break;                                                                  // still busy or slow: next model
    }
  }
  return last;
}
