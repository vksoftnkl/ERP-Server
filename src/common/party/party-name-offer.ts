import { Prisma } from '@prisma/client';
import { wordingFor } from '../error-wording/error-wording';

/**
 * Customer Import plan rev 3 (04-12), decisions 37–55, §4.5 / §5.5 — "the name is already
 * used" offer. Names stay unique per company (uq_led_name_company / uq_led_name_shared); when
 * a NEW customer's name is taken, the refusal offers two unique names instead of only
 * refusing:
 *   - "<name> (<area>)"   for wholesale / business customers;
 *   - "<name> (<mobile>)" for supermarket / retail customers (last 10 digits, no spaces).
 * Only names that are themselves free are usable. "Looks like the same customer" facts (the
 * same mobile / the same area as a CUSTOMER holder) ride along as warnings; they block
 * nothing (decision 50).
 *
 * One helper for the Customer card (/customers/create) and, later, the import, so there is
 * one rule. It sits in common/party so suppliers can reuse it (decision 46).
 */

/** A suggestion that is free but too long, or a name nobody can form: see NameSuggestion. */
export const PARTY_NAME_OFFER_TAKEN = 'PARTY_NAME_OFFER_TAKEN';
export const PARTY_NAME_OFFER_NO_MOBILE = 'PARTY_NAME_OFFER_NO_MOBILE';
export const PARTY_NAME_OFFER_TOO_LONG = 'PARTY_NAME_OFFER_TOO_LONG';
/** looksSame[] warnings (rev 3): not refusals, not reasons. */
export const PARTY_NAME_OFFER_SAME_AREA = 'PARTY_NAME_OFFER_SAME_AREA';
export const PARTY_NAME_OFFER_SAME_MOBILE = 'PARTY_NAME_OFFER_SAME_MOBILE';

/** cus_name / led_name are varchar(200); a name is never cut (decision 40). */
export const PARTY_NAME_MAX_LENGTH = 200;

export type NameHolderKind = 'CUSTOMER' | 'SUPPLIER' | 'PARTY' | 'LEDGER';

/** One live ledger in reach holding a name, with its role. */
export interface NameHolder {
  id: string;
  name: string;
  kind: NameHolderKind;
  companyId: string | null;
  /** CUSTOMER only (else null): cus_area_id, its arm_name, cus_phone1 as stored, cus_created_on. */
  areaId: string | null;
  areaName: string | null;
  phone: string | null;
  createdOn: Date | null;
}

/** The holder as the refusal carries it; areaName / mobile for a CUSTOMER holder only. */
export interface NameOfferHolder {
  id: string;
  name: string;
  kind: NameHolderKind;
  areaName?: string | null;
  /** Digits only; the last 10 when there are 10 or more. */
  mobile?: string | null;
}

export type NameSuggestionKind = 'AREA' | 'MOBILE';
export type NameSuggestionReason =
  | typeof PARTY_NAME_OFFER_TAKEN
  | typeof PARTY_NAME_OFFER_NO_MOBILE
  | typeof PARTY_NAME_OFFER_TOO_LONG;

export interface NameSuggestion {
  kind: NameSuggestionKind;
  /** null only for MOBILE / NO_MOBILE: there is no 10-digit mobile to form a name with. */
  name: string | null;
  /** No live ledger in reach has this name (case and spaces ignored). */
  free: boolean;
  /** free, formed, and not over 200 characters. */
  usable: boolean;
  reason: NameSuggestionReason | null;
  reasonText: string | null;
}

export interface NameLooksSame {
  by: 'AREA' | 'MOBILE';
  value: string;
  code: typeof PARTY_NAME_OFFER_SAME_AREA | typeof PARTY_NAME_OFFER_SAME_MOBILE;
  text: string;
}

export interface NameOffer {
  holder: NameOfferHolder | null;
  suggestions: NameSuggestion[];
  looksSame: NameLooksSame[];
  /** 'yes' when at least one suggestion is usable; it picks the wording variant (offer=yes|no). */
  offer: 'yes' | 'no';
}

/** `{holderWord}` / `{holder}` of the CUSTOMER_NAME_EXISTS wording. */
export interface NameExistsParams {
  holderWord: string;
  holder: string;
}

type NameClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

const HOLDER_WORD: Record<NameHolderKind, string> = {
  CUSTOMER: 'customer',
  SUPPLIER: 'supplier',
  PARTY: 'account',
  LEDGER: 'account',
};

const KIND_RANK: Record<NameHolderKind, number> = { CUSTOMER: 0, SUPPLIER: 1, PARTY: 2, LEDGER: 3 };

/**
 * The user's words while the catalogue has no row for a code yet (the rows are seeded with
 * the plan's P0). The catalogue's line wins as soon as it is loaded.
 */
const FALLBACK_LINE: Record<string, string> = {
  [PARTY_NAME_OFFER_TAKEN]: '"{name}" is also used already.',
  [PARTY_NAME_OFFER_NO_MOBILE]: 'There is no 10-digit mobile to add to the name.',
  [PARTY_NAME_OFFER_TOO_LONG]: '"{name}" would be longer than 200 letters.',
  [PARTY_NAME_OFFER_SAME_AREA]:
    'Looks like the same customer: "{holder}" is in the same area {area}.',
  [PARTY_NAME_OFFER_SAME_MOBILE]:
    'Looks like the same customer: "{holder}" has the same mobile {mobile}.',
};

/** Trimmed, runs of spaces as one, lower case: how two names are compared. */
export function nameKey(name: string | null | undefined): string {
  return (name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** The digits of a phone; the last 10 when there are 10 or more, else null ("+91 98430 11223" → "9843011223"). */
export function lastTenDigits(raw: string | null | undefined): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/** The digits of a phone for display: the last 10 when there are 10 or more; null when none. */
function displayMobile(raw: string | null | undefined): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) {
    return null;
  }
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function endsWithBracket(name: string, inner: string): boolean {
  return nameKey(name).replace(/\s+\(/g, '(').endsWith(`(${nameKey(inner)})`);
}

/**
 * "<name> (<area>)", the area as stored (trimmed). null when there is no area, or when the
 * name already ends with that bracket.
 */
export function nameWithArea(name: string, areaName: string | null | undefined): string | null {
  const base = name.trim();
  const area = (areaName ?? '').trim();
  if (!base || !area || endsWithBracket(base, area)) {
    return null;
  }
  return `${base} (${area})`;
}

/**
 * "<name> (<last 10 digits>)". null when the mobile has fewer than 10 digits, or when the
 * name already ends with that bracket.
 */
export function nameWithMobile(name: string, mobile: string | null | undefined): string | null {
  const base = name.trim();
  const ten = lastTenDigits(mobile);
  if (!base || !ten || endsWithBracket(base, ten)) {
    return null;
  }
  return `${base} (${ten})`;
}

/** Characters as Postgres counts them for varchar(n) (code points). */
function charLength(text: string): number {
  return [...text].length;
}

/**
 * The live ledgers in reach whose name is one of `names` (case and spaces ignored), each with
 * its role. Reach is the ledger pre-check's (account-ledger-masters.service.ts
 * ensureNameIsUnique, decision 41): a company sees its own ledgers and the shared ones; a
 * shared save (companyId null) sees every ledger. One query.
 */
export async function loadNameHolders(
  client: NameClient,
  input: { names: readonly (string | null | undefined)[]; companyId: string | null; excludeId?: string | null },
): Promise<NameHolder[]> {
  const keys = [...new Set(input.names.map(nameKey).filter((key) => key.length > 0))];
  if (keys.length === 0) {
    return [];
  }
  const rows = await client.$queryRaw<
    {
      id: string;
      name: string;
      company_id: string | null;
      ledger_type: string | null;
      is_customer: boolean;
      is_supplier: boolean;
      area_id: string | null;
      area_name: string | null;
      phone: string | null;
      created_on: Date | null;
    }[]
  >`
    SELECT l.led_id AS id, l.led_name AS name, l.led_company_id AS company_id,
           l.led_ledger_type AS ledger_type,
           (c.cus_id IS NOT NULL) AS is_customer, (s.sup_id IS NOT NULL) AS is_supplier,
           c.cus_area_id AS area_id, a.arm_name AS area_name, c.cus_phone1 AS phone,
           c.cus_created_on AS created_on
      FROM accounts.acc_ledger_master l
      LEFT JOIN sales.customers c ON c.cus_id = l.led_id AND c.cus_is_deleted = false
      LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
      LEFT JOIN purchase.suppliers s ON s.sup_id = l.led_id AND s.sup_is_deleted = false
     WHERE l.led_is_deleted = false
       AND lower(btrim(regexp_replace(l.led_name, '\\s+', ' ', 'g'))) = ANY(${keys}::text[])
       AND (${input.companyId}::uuid IS NULL OR l.led_company_id IS NULL
            OR l.led_company_id = ${input.companyId}::uuid)
       AND (${input.excludeId ?? null}::uuid IS NULL OR l.led_id <> ${input.excludeId ?? null}::uuid)`;
  return rows.map((row) => {
    const kind: NameHolderKind = row.is_customer
      ? 'CUSTOMER'
      : row.is_supplier
        ? 'SUPPLIER'
        : row.ledger_type === 'PARTY'
          ? 'PARTY'
          : 'LEDGER';
    const customer = kind === 'CUSTOMER';
    return {
      id: row.id,
      name: row.name,
      kind,
      companyId: row.company_id,
      areaId: customer ? row.area_id : null,
      areaName: customer ? (row.area_name?.trim() ?? null) : null,
      phone: customer ? row.phone : null,
      createdOn: customer ? row.created_on : null,
    };
  });
}

/**
 * Who holds `name`, of the holders read. More than one (a shared ledger and a company one
 * from before rule 3, or a shared save seeing every company): the exact name first, then a
 * customer, a supplier, a party account, another account; a company's own before a shared one.
 */
export function holderOf(name: string, holders: readonly NameHolder[]): NameHolder | null {
  const key = nameKey(name);
  const exact = name.trim().toLowerCase();
  const matches = holders.filter((holder) => nameKey(holder.name) === key);
  matches.sort(
    (a, b) =>
      Number(a.name.trim().toLowerCase() !== exact) - Number(b.name.trim().toLowerCase() !== exact) ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      Number(a.companyId === null) - Number(b.companyId === null) ||
      a.name.localeCompare(b.name),
  );
  return matches[0] ?? null;
}

/** The holder as the refusal carries it. */
export function offerHolderOf(holder: NameHolder): NameOfferHolder {
  return holder.kind === 'CUSTOMER'
    ? {
        id: holder.id,
        name: holder.name,
        kind: holder.kind,
        areaName: holder.areaName,
        mobile: displayMobile(holder.phone),
      }
    : { id: holder.id, name: holder.name, kind: holder.kind };
}

/**
 * `{holderWord}` / `{holder}` for the wording. With no holder read (the lookup failed, or
 * found nobody the pre-check found), every holder is an account and its name is the one sent.
 */
export function nameExistsParams(holder: NameHolder | NameOfferHolder | null, name: string): NameExistsParams {
  return holder
    ? { holderWord: HOLDER_WORD[holder.kind], holder: holder.name }
    : { holderWord: HOLDER_WORD.LEDGER, holder: name.trim() };
}

/** The catalogue's line for a note code with its placeholders filled; the fallback until it loads. */
function lineFor(code: string, params: Record<string, string>): string {
  const words = wordingFor({ code, params });
  if (words) {
    return words.line;
  }
  const template = FALLBACK_LINE[code] ?? '';
  return template.replace(/\{([A-Za-z]+)\}/g, (whole, key: string) => params[key] ?? whole);
}

function suggestion(
  kind: NameSuggestionKind,
  name: string,
  holders: readonly NameHolder[],
): NameSuggestion {
  const key = nameKey(name);
  const free = !holders.some((holder) => nameKey(holder.name) === key);
  let reason: NameSuggestionReason | null = null;
  if (charLength(name) > PARTY_NAME_MAX_LENGTH) {
    reason = PARTY_NAME_OFFER_TOO_LONG;
  } else if (!free) {
    reason = PARTY_NAME_OFFER_TAKEN;
  }
  return {
    kind,
    name,
    free,
    usable: reason === null,
    reason,
    reasonText: reason ? lineFor(reason, { name }) : null,
  };
}

/**
 * The offer for a refused NEW name (§4.5, rev 3):
 *   - suggestions: AREA then MOBILE. AREA is left out when it cannot be formed (no area, or
 *     the name already ends with it); MOBILE with fewer than 10 digits is NO_MOBILE (name
 *     null), and is left out when the name already ends with it. A formed name is TAKEN when
 *     a ledger in `holders` has it, TOO_LONG over 200 characters.
 *   - looksSame (CUSTOMER holder only): AREA when `areaId` is the holder's area, MOBILE when
 *     the last 10 digits equal the holder's. Warnings; they leave the suggestions usable.
 * `holders` must hold every ledger read for the name and both suggestions (loadNameHolders).
 */
export function buildNameOffer(input: {
  name: string;
  areaId: string | null | undefined;
  areaName: string | null | undefined;
  mobile: string | null | undefined;
  holders: readonly NameHolder[];
}): NameOffer {
  const name = input.name.trim();
  const holder = holderOf(name, input.holders);
  const suggestions: NameSuggestion[] = [];
  const withArea = nameWithArea(name, input.areaName);
  if (withArea) {
    suggestions.push(suggestion('AREA', withArea, input.holders));
  }
  const ten = lastTenDigits(input.mobile);
  if (!ten) {
    suggestions.push({
      kind: 'MOBILE',
      name: null,
      free: false,
      usable: false,
      reason: PARTY_NAME_OFFER_NO_MOBILE,
      reasonText: lineFor(PARTY_NAME_OFFER_NO_MOBILE, {}),
    });
  } else {
    const withMobile = nameWithMobile(name, ten);
    if (withMobile) {
      suggestions.push(suggestion('MOBILE', withMobile, input.holders));
    }
  }
  const looksSame: NameLooksSame[] = [];
  if (holder?.kind === 'CUSTOMER') {
    if (input.areaId && holder.areaId && input.areaId === holder.areaId) {
      const area = holder.areaName ?? input.areaName?.trim() ?? '';
      looksSame.push({
        by: 'AREA',
        value: area,
        code: PARTY_NAME_OFFER_SAME_AREA,
        text: lineFor(PARTY_NAME_OFFER_SAME_AREA, { holder: holder.name, area }),
      });
    }
    const holderTen = lastTenDigits(holder.phone);
    if (ten && holderTen && ten === holderTen) {
      looksSame.push({
        by: 'MOBILE',
        value: ten,
        code: PARTY_NAME_OFFER_SAME_MOBILE,
        text: lineFor(PARTY_NAME_OFFER_SAME_MOBILE, { holder: holder.name, mobile: ten }),
      });
    }
  }
  return {
    holder: holder ? offerHolderOf(holder) : null,
    suggestions,
    looksSame,
    offer: suggestions.some((item) => item.usable) ? 'yes' : 'no',
  };
}

/** The offer's candidate names (the name, then each formable suggestion), for loadNameHolders. */
export function offerCandidateNames(
  name: string,
  areaName: string | null | undefined,
  mobile: string | null | undefined,
): string[] {
  return [name, nameWithArea(name, areaName), nameWithMobile(name, mobile)].filter(
    (candidate): candidate is string => typeof candidate === 'string' && candidate.trim() !== '',
  );
}
