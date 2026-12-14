export const inr = (s: string | number, dec = 2) => "₹" + Number(s).toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec });
export const inr0 = (s: string | number) => inr(s, 0);
export const grams = (s: string | number) => `${Number(s).toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} g`;
export const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
