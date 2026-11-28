// Locale-aware formatting helpers (EN / RO). Amounts are integer minor units.
const CITY_TZ: Record<string, string> = {
  "Cluj-Napoca": "Europe/Bucharest",
  "București": "Europe/Bucharest",
  Berlin: "Europe/Berlin",
  Amsterdam: "Europe/Amsterdam",
  Barcelona: "Europe/Madrid",
  Lisboa: "Europe/Lisbon",
  Budapest: "Europe/Budapest",
  Praha: "Europe/Prague",
  Wien: "Europe/Vienna",
  Warszawa: "Europe/Warsaw",
};

const intlLocale = (locale: string) => (locale === "ro" ? "ro-RO" : "en-GB");

export function cityTimeZone(city?: string | null) {
  return (city && CITY_TZ[city]) || "Europe/Bucharest";
}

export function formatMoney(cents: number, currency: string, locale: string) {
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export function formatEventDate(iso: string, locale: string, city?: string | null) {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: cityTimeZone(city),
  }).format(new Date(iso));
}

/** Compact relative label for cards: "45 min", "2 h", "3 d". */
export function shortUntil(iso: string, now = Date.now()) {
  const mins = Math.max(1, Math.round((new Date(iso).getTime() - now) / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.round(hours / 24)} d`;
}

export function formatNumber(n: number, locale: string) {
  return new Intl.NumberFormat(intlLocale(locale)).format(n);
}
