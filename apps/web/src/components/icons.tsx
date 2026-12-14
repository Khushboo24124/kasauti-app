// Line icons drawn in the text colour. No emoji anywhere in the app.
type P = { size?: number; className?: string };
const S = ({ size = 18, className, children }: P & { children: React.ReactNode }) => (
  <svg className={"ico-svg " + (className ?? "")} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const IconSpeaker = (p: P) => <S {...p}><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" /><path d="M15.5 9a4 4 0 0 1 0 6" /><path d="M18 6.5a7.5 7.5 0 0 1 0 11" /></S>;
export const IconStop = (p: P) => <S {...p}><rect x="6.5" y="6.5" width="11" height="11" rx="1.5" /></S>;
export const IconHome = (p: P) => <S {...p}><path d="M4 11 12 4l8 7" /><path d="M6 10v10h12V10" /><path d="M10 20v-5h4v5" /></S>;
export const IconBill = (p: P) => <S {...p}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></S>;
export const IconScale = (p: P) => <S {...p}><path d="M12 4v16M7 20h10M5 7h14" /><path d="M5 7 2.5 13a3 3 0 0 0 5 0z" /><path d="M19 7l-2.5 6a3 3 0 0 0 5 0z" /></S>;
export const IconStore = (p: P) => <S {...p}><path d="M4 9 5.5 4h13L20 9" /><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9" /><path d="M5.5 11.5V20h13v-8.5" /><path d="M10 20v-4.5h4V20" /></S>;
export const IconChart = (p: P) => <S {...p}><path d="M4 20h16" /><path d="M7 16v-5M12 16V7M17 16v-8" /></S>;
export const IconPlus = (p: P) => <S {...p}><path d="M12 5v14M5 12h14" /></S>;
export const IconBook = (p: P) => <S {...p}><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></S>;
export const IconChat = (p: P) => <S {...p}><path d="M5 5h14v10H10l-4 4v-4H5z" /></S>;
export const IconTag = (p: P) => <S {...p}><path d="M3.5 12.5 12 4h8v8l-8.5 8.5z" /><circle cx="16" cy="8" r="1.3" /></S>;
export const IconPrint = (p: P) => <S {...p}><path d="M7 9V4h10v5" /><rect x="4" y="9" width="16" height="7" rx="1.5" /><path d="M7 14h10v6H7z" /></S>;
export const IconAlert = (p: P) => <S {...p}><path d="M12 4 2.8 19.5h18.4z" /><path d="M12 10v4.5M12 17.2v.1" /></S>;
export const IconSeal = (p: P) => <S {...p}><path d="M12 3 5 6v5c0 4.4 3 8 7 10 4-2 7-5.6 7-10V6z" /><path d="m9 12 2 2 4-4" /></S>;
export const IconCheck = (p: P) => <S {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></S>;
export const IconX = (p: P) => <S {...p}><path d="M6 6l12 12M18 6 6 18" /></S>;
export const IconBang = (p: P) => <S {...p}><path d="M12 6v8M12 18v.1" /></S>;
export const IconInfo = (p: P) => <S {...p}><path d="M12 10.5V18M12 6.5v.1" /></S>;
export const IconClock = (p: P) => <S {...p}><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></S>;
export const IconCamera = (p: P) => <S {...p}><path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.3" /></S>;
export const IconReply = (p: P) => <S {...p}><path d="M10 7 5 12l5 5" /><path d="M5 12h9a5 5 0 0 1 5 5v1" /></S>;
export const IconChevron = ({ open, ...p }: P & { open?: boolean }) => <S {...p}><path d={open ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} /></S>;
export const IconBank = (p: P) => <S {...p}><path d="M3.5 9 12 4l8.5 5" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3.5 20h17" /></S>;
export const IconArrow = (p: P) => <S {...p}><path d="M9 6l6 6-6 6" /></S>;
