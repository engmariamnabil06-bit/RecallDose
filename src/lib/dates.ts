import { useCallback } from "react";
import { useLanguage } from "./i18n";

/**
 * One place decides how a date is written.
 *
 * An Arabic page shows Arabic month names and a 24-hour clock; the digits stay
 * Latin, because that is what the site uses everywhere else and what the
 * material uses. English pages keep the en-GB shape. `toLocaleString()` with no
 * locale was printing "12/27/2026, 9:24:12 PM" onto an Arabic page.
 */
export function useDateFormat() {
  const { isArabic } = useLanguage();
  const locale = isArabic ? "ar-EG-u-nu-latn" : "en-GB";

  const date = useCallback(
    (value: string | number | Date) =>
      new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(new Date(value)),
    [locale]
  );
  const time = useCallback(
    (value: string | number | Date) =>
      new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value)),
    [locale]
  );
  const dateTime = useCallback(
    (value: string | number | Date) =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric", month: "long", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: false,
      }).format(new Date(value)),
    [locale]
  );

  return { date, time, dateTime };
}
