/**
 * Resolução determinística de datas naturais em português (e ISO) para as
 * ferramentas do TimeBot.
 *
 * Pura e sem I/O: ancora sempre no `today` do usuário (YYYY-MM-DD) para evitar
 * deriva de fuso horário em servidores UTC.
 */

import { addDays, startOfISOWeek, subDays } from "date-fns";
import { formatLocalDate, parseLocalDate } from "@/lib/utils";

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const BR_DATE_PATTERN = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/;

/** Offsets from ISO Monday (0 = segunda ... 6 = domingo). */
const WEEKDAY_OFFSETS: ReadonlyArray<{ pattern: RegExp; offset: number }> = [
  { pattern: /\bseg(?:unda)?(?:-?feira)?\b/, offset: 0 },
  { pattern: /\bter(?:ca)?(?:-?feira)?\b/, offset: 1 },
  { pattern: /\bqua(?:rta)?(?:-?feira)?\b/, offset: 2 },
  { pattern: /\bqui(?:nta)?(?:-?feira)?\b/, offset: 3 },
  { pattern: /\bsex(?:ta)?(?:-?feira)?\b/, offset: 4 },
  { pattern: /\bsab(?:ado)?\b/, offset: 5 },
  { pattern: /\bdom(?:ingo)?\b/, offset: 6 },
];

function stripAccents(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function isValidIsoDate(iso: string): boolean {
  const match = ISO_DATE_PATTERN.exec(iso);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export interface ResolveDateOptions {
  /**
   * When true (default for logging/suggestions), a bare weekday that falls
   * later in the current ISO week wraps back 7 days to the most recent past
   * occurrence, since future dates cannot be logged.
   */
  preferPast?: boolean;
}

/**
 * Resolves ISO (`YYYY-MM-DD`), Brazilian (`DD/MM`, `DD/MM/YYYY`), relative
 * (`hoje`, `ontem`, `anteontem`, `amanhã`) and weekday references (`terça`,
 * `terça-feira`, `segunda passada`, `sexta desta semana`).
 *
 * Returns `null` when the input cannot be understood or represents a calendar
 * date that does not exist (e.g. `2026-02-31`).
 */
export function parseNaturalDate(
  raw: string | undefined | null,
  today: string,
  options: ResolveDateOptions = {},
): string | null {
  if (!raw || !raw.trim()) return null;

  const preferPast = options.preferPast ?? true;
  const normalized = stripAccents(raw);
  const anchor = parseLocalDate(today);

  if (ISO_DATE_PATTERN.test(normalized)) {
    return isValidIsoDate(normalized) ? normalized : null;
  }

  const brMatch = BR_DATE_PATTERN.exec(normalized);
  if (brMatch) {
    const day = Number(brMatch[1]);
    const month = Number(brMatch[2]);
    let year = anchor.getFullYear();
    if (brMatch[3]) {
      const parsedYear = Number(brMatch[3]);
      year = brMatch[3].length === 2 ? 2000 + parsedYear : parsedYear;
    }

    const candidate = `${year}-${pad2(month)}-${pad2(day)}`;
    if (!isValidIsoDate(candidate)) return null;

    // Without explicit year, avoid jumping into next year when talking about
    // late December during early January.
    if (!brMatch[3] && preferPast && candidate > today) {
      const previousYear = `${year - 1}-${pad2(month)}-${pad2(day)}`;
      if (isValidIsoDate(previousYear)) return previousYear;
    }

    return candidate;
  }

  if (normalized === "hoje" || normalized === "today") return today;
  if (normalized === "ontem" || normalized === "yesterday") {
    return formatLocalDate(subDays(anchor, 1));
  }
  if (normalized === "anteontem") {
    return formatLocalDate(subDays(anchor, 2));
  }
  if (normalized === "amanha" || normalized === "tomorrow") {
    return formatLocalDate(addDays(anchor, 1));
  }

  const weekday = WEEKDAY_OFFSETS.find((entry) =>
    entry.pattern.test(normalized),
  );
  if (weekday) {
    const monday = startOfISOWeek(anchor);
    const inCurrentWeek = addDays(monday, weekday.offset);
    const isLastWeek = /\b(passad[ao]|anterior|ultima|ultimo)\b/.test(
      normalized,
    );
    const isExplicitThisWeek = /\b(desta|dessa|nesta|nessa|esta)\b/.test(
      normalized,
    );

    if (isLastWeek) {
      return formatLocalDate(subDays(inCurrentWeek, 7));
    }

    const currentIso = formatLocalDate(inCurrentWeek);
    if (!isExplicitThisWeek && preferPast && currentIso > today) {
      return formatLocalDate(subDays(inCurrentWeek, 7));
    }

    return currentIso;
  }

  return null;
}

/**
 * Convenience wrapper that falls back to `defaultDate` (usually `today` or the
 * active workspace date) when `raw` is omitted, while still returning `null`
 * for an explicit but invalid date string when `strict` is set.
 */
export function resolveNaturalDate(
  raw: string | undefined | null,
  today: string,
  defaultDate: string = today,
  options: ResolveDateOptions = {},
): string {
  if (!raw || !raw.trim()) return defaultDate;
  return parseNaturalDate(raw, today, options) ?? defaultDate;
}
