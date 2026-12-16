// One way to call Gemini for the photo reader and the assistant.
// - "low" thinking: these are simple tasks; the default (high) thinking is several times slower.
// - Gemini is sometimes overloaded (503): try again once, then the backup models. A model whose free daily
//   allowance is used up (429) is skipped at once.
// - If a model refuses the thinking setting (400), ask it again without it.
// Returns the Response, or null if nothing answered in time.
import type { Env } from "../env";

export async function callGemini(env: Env, body: (thinking: boolean) => object, timeoutMs: number): Promise<Response | null> {
  // main model, then backups; the Lite models get a bigger free daily allowance
  const backups = (env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite").split(",").map(m => m.trim()).filter(Boolean);
  const models = [env.GEMINI_MODEL || "gemini-3.8-flash", ...backups].filter((m, i, a) => a.indexOf(m) === i);
  let last: Response | null = null;
  const end = Date.now() + 50_000;                                             // never keep anyone waiting much longer than this
  for (const model of models) {
    if (Date.now() > end - 3000) break;
    let thinking = true;
    for (let attempt = 0; attempt < 3; attempt++) {
      let r: Response | null = null;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST", signal: AbortSignal.timeout(Math.max(3000, Math.min(timeoutMs, end - Date.now()))),
          headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY! },
          body: JSON.stringify(body(thinking)),
        });
      } catch { r = null; }
      if (!r) break;                                                          // too slow: go to the next model
      if (r.status === 400 && thinking) { thinking = false; continue; }   // setting refused: same model, without it
      if (r.ok) return r;
      if (![429, 500, 503, 404].includes(r.status)) return r;                 // a real error (bad key, bad photo): report it
      // what to tell the user if nothing answers: "busy" (503) over "allowance used up" (429) over anything else
      const rank = (x: Response | null) => x ? ({ 503: 3, 429: 2 } as Record<number, number>)[x.status] ?? 1 : 0;
      if (rank(r) >= rank(last)) last = r;
      if (r.status === 404 || r.status === 429) break;                        // not available, or daily allowance used up: next model
      if (attempt === 0) { await new Promise(res => setTimeout(res, 1200)); continue; }  // busy: one more try
      break;                                                                  // still busy or slow: next model
    }
  }
  return last;
}
