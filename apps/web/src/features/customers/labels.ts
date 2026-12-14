export const MODE_LABEL: Record<string, string> = { sell: "Old gold sale", exchange: "Old gold exchange", pledge: "Gold loan (girvi)" };
export const STATUS_LABEL: Record<string, string> = { draft: "Recording", otp1: "Waiting for first OTP", testing: "Purity test", otp2: "Waiting for final OTP", approved: "Approved", closed: "Closed", pledged: "Pledged", released: "Released", stopped: "Stopped" };
export const statusBadge = (s: string, paused?: boolean) => paused ? "badge red" : ["approved", "closed", "released"].includes(s) ? "badge green" : s === "stopped" ? "badge red" : s === "pledged" ? "badge" : "badge warn";
export const KINDS = ["ring", "chain", "bangle", "necklace", "earrings", "pendant", "anklet", "coin", "other"];
export const GRADES: [string, string][] = [["9160", "22K (91.6%)"], ["8750", "21K (87.5%)"], ["8330", "20K (83.3%)"], ["7500", "18K (75.0%)"], ["5850", "14K (58.5%)"], ["9990", "24K (99.9%)"]];
