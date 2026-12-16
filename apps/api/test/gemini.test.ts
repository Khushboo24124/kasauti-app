import { afterEach, describe, expect, it, vi } from "vitest";
import { callGemini } from "../src/services/gemini";

const env: any = { GEMINI_API_KEY: "k", GEMINI_MODEL: "main", GEMINI_FALLBACK_MODEL: "backup" };
const env3: any = { ...env, GEMINI_FALLBACK_MODEL: "backup, lite" };
const body = (thinking: boolean) => ({ thinking });
function fake(answers: ((model: string, b: any) => number | "slow")[]) {
  const calls: { model: string; thinking: boolean }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
    const model = /models\/([^:]+):/.exec(url)![1], b = JSON.parse(init.body);
    calls.push({ model, thinking: b.thinking });
    const a = answers[calls.length - 1]?.(model, b) ?? 500;
    if (a === "slow") throw new DOMException("timeout", "TimeoutError");
    return new Response("{}", { status: a });
  }));
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

describe("callGemini", () => {
  it("answers from the main model with low thinking", async () => {
    const calls = fake([() => 200]);
    expect((await callGemini(env, body, 1000))!.status).toBe(200);
    expect(calls).toEqual([{ model: "main", thinking: true }]);
  });
  it("main busy twice: the backup model answers", async () => {
    const calls = fake([() => 503, () => 503, () => 200]);
    expect((await callGemini(env, body, 1000))!.status).toBe(200);
    expect(calls.map(c => c.model)).toEqual(["main", "main", "backup"]);
  });
  it("main too slow: straight to the backup", async () => {
    const calls = fake([() => "slow", () => 200]);
    expect((await callGemini(env, body, 1000))!.status).toBe(200);
    expect(calls.map(c => c.model)).toEqual(["main", "backup"]);
  });
  it("thinking setting refused: same model asked without it", async () => {
    const calls = fake([() => 400, () => 200]);
    expect((await callGemini(env, body, 1000))!.status).toBe(200);
    expect(calls).toEqual([{ model: "main", thinking: true }, { model: "main", thinking: false }]);
  });
  it("a real error (wrong key) is reported, not retried", async () => {
    const calls = fake([() => 403]);
    expect((await callGemini(env, body, 1000))!.status).toBe(403);
    expect(calls.length).toBe(1);
  });
  it("both models busy: reports busy", async () => {
    fake([() => 503, () => 503, () => 503, () => 503]);
    expect((await callGemini(env, body, 1000))!.status).toBe(503);
  });
  it("daily allowance used up: next model at once, without waiting", async () => {
    const calls = fake([() => 429, () => 429, () => 200]);
    expect((await callGemini(env3, body, 1000))!.status).toBe(200);
    expect(calls.map(c => c.model)).toEqual(["main", "backup", "lite"]);
  });
  it("all allowances used up: reports 429; any model only busy: reports busy", async () => {
    fake([() => 429, () => 429, () => 429]);
    expect((await callGemini(env3, body, 1000))!.status).toBe(429);
    fake([() => 429, () => 503, () => 503, () => 404]);
    expect((await callGemini(env3, body, 1000))!.status).toBe(503);
  });
  it("both too slow: nothing", async () => {
    fake([() => "slow", () => "slow"]);
    expect(await callGemini(env, body, 1000)).toBeNull();
  });
});
