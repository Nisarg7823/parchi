const S = ({ children, size = 20 }: { children: React.ReactNode; size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>;
type P = { size?: number };
export const Sunrise = (p: P) => <S {...p}><path d="M3 19h18M7 15a5 5 0 0 1 10 0M12 3v4M9.6 5 12 2.6 14.4 5M4.5 10.5 6 12M19.5 10.5 18 12" /></S>;
export const Sun = (p: P) => <S {...p}><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7" /></S>;
export const Sunset = (p: P) => <S {...p}><path d="M3 19h18M7 15a5 5 0 0 1 10 0M12 2.6v4.4M9.6 4.8 12 7.2 14.4 4.8M4.5 10.5 6 12M19.5 10.5 18 12" /></S>;
export const Moon = (p: P) => <S {...p}><path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2Z" /></S>;
export const Mic = (p: P) => <S {...p}><rect x="9" y="2.5" width="6" height="12" rx="3" /><path d="M5 11.5a7 7 0 0 0 14 0M12 18.5v3" /></S>;
export const SLOTS = [["Morning", Sunrise], ["Afternoon", Sun], ["Evening", Sunset], ["Night", Moon]] as const;
export const Warn = (p: P) => <S {...p}><path d="M12 3 22 20H2Z" /><path d="M12 10v4M12 17v.5" /></S>;
