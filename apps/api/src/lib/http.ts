// Errors the API returns as { error, field } with a status code.
import { InputError } from "../domain/units";

export class HttpError extends Error {
  constructor(public status: number, message: string, public field?: string) { super(message); }
}

export const PHONE_RE = /^[6-9]\d{9}$/;
export const cleanPhone = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
export const text = (v: unknown, max: number) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);

/** Map any thrown error to a JSON response body and status. */
export function toResponse(err: unknown): { status: number; body: { error: string; field?: string } } {
  if (err instanceof HttpError) return { status: err.status, body: { error: err.message, field: err.field } };
  if (err instanceof InputError) return { status: 400, body: { error: `${err.field}: ${err.message}`, field: err.field } };
  console.error(err);
  return { status: 500, body: { error: "Something went wrong on the server" } };
}
