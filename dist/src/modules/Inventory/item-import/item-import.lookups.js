"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadItemImportMasters = loadItemImportMasters;
exports.loadPriceLevels = loadPriceLevels;
exports.matchMaster = matchMaster;
exports.rateOf = rateOf;
exports.matchTax = matchTax;
exports.loadItemHolders = loadItemHolders;
const client_1 = require("@prisma/client");
const party_name_offer_1 = require("../../../common/party/party-name-offer");
const dec = (value) => new client_1.Prisma.Decimal(value ?? 0);
async function loadItemImportMasters(client, scope) {
    const [units, groups, brands, categories, sections, taxes, presets, suppliers, godowns] = await Promise.all([
        client.$queryRaw `
      SELECT unit_id::text AS id, unit_name AS name, unit_alias AS alias, unit_code AS code,
             unit_decimal_count::int AS decimals
        FROM inventory.item_unit_master
       WHERE unit_is_active AND NOT unit_is_deleted
       ORDER BY unit_name`,
        client.$queryRaw `
      SELECT itg_id::text AS id, itg_name AS name, itg_alias AS alias, itg_short AS short,
             itg_default_tax_id::text AS tax_id, itg_default_hsn AS hsn, itg_default_uom_id::text AS unit_id,
             itg_track_preset_id::text AS preset_id
        FROM inventory.item_group_master
       WHERE itg_is_active AND NOT itg_is_deleted
       ORDER BY itg_name`,
        client.$queryRaw `
      SELECT brand_id::text AS id, brand_name AS name, brand_alias AS alias, brand_short AS short
        FROM inventory.item_brand_master
       WHERE brand_is_active AND NOT brand_is_deleted
       ORDER BY brand_name`,
        client.$queryRaw `
      SELECT category_id::text AS id, category_name AS name, category_alias AS alias, category_short AS short,
             category_default_tax_id::text AS tax_id, category_default_hsn AS hsn,
             category_default_uom_id::text AS unit_id
        FROM inventory.item_category_master
       WHERE category_is_active AND NOT category_is_deleted
       ORDER BY category_name`,
        client.$queryRaw `
      SELECT sec_id::text AS id, sec_name AS name, sec_alias AS alias, sec_short AS short
        FROM inventory.item_section_master
       WHERE sec_is_active AND NOT sec_is_deleted
       ORDER BY sec_name`,
        client.$queryRaw `
      SELECT tax_id::text AS id, tax_name AS name, tax_code AS code, tax_rate_perc AS rate,
             tax_cess_perc AS cess, tax_acess_perc AS acess,
             tax_cess_per_unit AS cess_unit, tax_acess_per_unit AS acess_unit
        FROM inventory.tax_rate_master
       WHERE tax_is_active AND NOT tax_is_deleted
       ORDER BY tax_sort_order NULLS LAST, tax_name`,
        client.$queryRaw `
      SELECT spt_id::text AS id, spt_name AS name, spt_code AS code
        FROM stock.stock_track_preset
       WHERE spt_is_active AND NOT spt_is_deleted
         AND (spt_company_id IS NULL OR spt_company_id = ${scope.companyId}::uuid)
       ORDER BY spt_name`,
        client.$queryRaw `
      SELECT sup_id::text AS id, sup_name AS name, sup_short AS short
        FROM purchase.suppliers
       WHERE sup_is_active AND NOT sup_is_deleted
         AND (sup_company_id IS NULL OR sup_company_id = ${scope.companyId}::uuid)
       ORDER BY sup_name`,
        client.$queryRaw `
      SELECT gdl_id::text AS id, gdl_name AS name, gdl_short AS short, gdl_code AS code
        FROM inventory.godown_locations
       WHERE gdl_is_active AND NOT gdl_is_deleted AND gdl_branch_id = ${scope.branchId}::uuid
       ORDER BY gdl_name`,
    ]);
    return {
        units: units.map((u) => ({ id: u.id, name: u.name, others: [u.alias, u.code], decimals: u.decimals ?? 0 })),
        groups: groups.map((g) => ({
            id: g.id,
            name: g.name,
            others: [g.alias, g.short],
            taxId: g.tax_id,
            hsn: g.hsn,
            unitId: g.unit_id,
            presetId: g.preset_id,
        })),
        brands: brands.map((b) => ({ id: b.id, name: b.name, others: [b.alias, b.short] })),
        categories: categories.map((c) => ({
            id: c.id,
            name: c.name,
            others: [c.alias, c.short],
            taxId: c.tax_id,
            hsn: c.hsn,
            unitId: c.unit_id,
        })),
        sections: sections.map((s) => ({ id: s.id, name: s.name, others: [s.alias, s.short] })),
        taxes: taxes.map((t) => ({
            id: t.id,
            name: t.name,
            others: [t.code],
            rate: dec(t.rate),
            cessPerc: dec(t.cess).plus(dec(t.acess)),
            cessQty: dec(t.cess_unit).plus(dec(t.acess_unit)),
        })),
        presets: presets.map((p) => ({ id: p.id, name: p.name, others: [p.code], code: p.code })),
        suppliers: suppliers.map((s) => ({ id: s.id, name: s.name, others: [s.short] })),
        godowns: godowns.map((g) => ({ id: g.id, name: g.name, others: [g.short, g.code] })),
    };
}
async function loadPriceLevels(client) {
    const rows = await client.$queryRaw `
    SELECT price_lvl_id::int AS id, price_lvl_name AS name, price_lvl_short AS short,
           (price_lvl_is_active AND NOT COALESCE("price_lvl_isDeleted", false)) AS active
      FROM fixed.price_levels
     WHERE price_lvl_id BETWEEN 1 AND 4
     ORDER BY price_lvl_id`;
    return rows;
}
const MASTER_INDEXES = new WeakMap();
function pushTo(map, key, entry) {
    const list = map.get(key);
    if (list) {
        list.push(entry);
    }
    else {
        map.set(key, [entry]);
    }
}
function indexOf(entries) {
    const cached = MASTER_INDEXES.get(entries);
    if (cached && cached.size === entries.length) {
        return cached;
    }
    const index = { size: entries.length, exact: new Map(), key: new Map(), other: new Map() };
    for (const entry of entries) {
        pushTo(index.exact, entry.name.trim(), entry);
        pushTo(index.key, (0, party_name_offer_1.nameKey)(entry.name), entry);
        for (const other of entry.others) {
            if (other !== null && other.trim() !== '') {
                pushTo(index.other, (0, party_name_offer_1.nameKey)(other), entry);
            }
        }
    }
    MASTER_INDEXES.set(entries, index);
    return index;
}
function matchMaster(value, entries) {
    const typed = value.trim();
    const index = indexOf(entries);
    const typedKey = (0, party_name_offer_1.nameKey)(typed);
    for (const found of [index.exact.get(typed), index.key.get(typedKey), index.other.get(typedKey)]) {
        if (!found || found.length === 0) {
            continue;
        }
        const hits = new Map();
        for (const entry of found) {
            hits.set(entry.id, entry);
        }
        if (hits.size === 1) {
            return { kind: 'OK', entry: [...hits.values()][0] };
        }
        return { kind: 'MANY', names: [...hits.values()].map((entry) => entry.name) };
    }
    return { kind: 'NONE' };
}
function rateOf(value) {
    const text = value.trim().replace(/\s*%$/, '');
    return /^\d+(\.\d+)?$/.test(text) ? new client_1.Prisma.Decimal(text) : null;
}
function matchTax(value, taxes) {
    const byName = matchMaster(value, taxes);
    if (byName.kind !== 'NONE') {
        return byName;
    }
    const rate = rateOf(value);
    if (!rate) {
        return byName;
    }
    const hits = taxes.filter((tax) => tax.rate.equals(rate));
    if (hits.length === 1) {
        return { kind: 'OK', entry: hits[0] };
    }
    return hits.length > 1 ? { kind: 'RATE_MANY', names: hits.map((tax) => tax.name) } : { kind: 'NONE' };
}
async function loadItemHolders(client, input) {
    const lower = (list) => [...new Set(list.map((v) => v.trim().toLowerCase()).filter((v) => v !== ''))];
    const upper = [...new Set(input.barcodes.map((v) => v.trim().toUpperCase()).filter((v) => v !== ''))];
    const names = [...new Set(input.names.map((v) => (0, party_name_offer_1.nameKey)(v)).filter((v) => v !== ''))];
    const codes = lower(input.codes);
    const skus = lower(input.skus);
    const [nameRows, codeRows, skuRows, barcodeRows] = await Promise.all([
        names.length
            ? client.$queryRaw `
          SELECT item_name_en AS name, item_created_on AS created_on
            FROM inventory.item_master
           WHERE NOT item_is_deleted
             AND (item_company_id IS NULL OR item_company_id = ${input.companyId}::uuid)
             AND lower(item_name_en) = ANY(${names}::text[])
           ORDER BY item_created_on`
            : Promise.resolve([]),
        codes.length
            ? client.$queryRaw `
          SELECT lower(item_code) AS value, item_name_en AS name
            FROM inventory.item_master
           WHERE NOT item_is_deleted AND item_code IS NOT NULL
             AND (item_company_id IS NULL OR item_company_id = ${input.companyId}::uuid)
             AND lower(item_code) = ANY(${codes}::text[])`
            : Promise.resolve([]),
        skus.length
            ? client.$queryRaw `
          SELECT lower(item_sku) AS value, item_name_en AS name
            FROM inventory.item_master
           WHERE NOT item_is_deleted AND item_sku IS NOT NULL
             AND (item_company_id IS NULL OR item_company_id = ${input.companyId}::uuid)
             AND lower(item_sku) = ANY(${skus}::text[])`
            : Promise.resolve([]),
        upper.length
            ? client.$queryRaw `
          SELECT upper(m.item_default_barcode) AS value, m.item_name_en AS name
            FROM inventory.item_master m
           WHERE NOT m.item_is_deleted AND upper(m.item_default_barcode) = ANY(${upper}::text[])
          UNION
          SELECT upper(e.ean_code), m.item_name_en
            FROM inventory.item_ean_codes e
            JOIN inventory.item_master m ON m.item_id = e.ean_item_id AND NOT m.item_is_deleted
           WHERE NOT e.ean_is_deleted AND upper(e.ean_code) = ANY(${upper}::text[])`
            : Promise.resolve([]),
    ]);
    const holders = { names: new Map(), codes: new Map(), skus: new Map(), barcodes: new Map() };
    for (const row of nameRows) {
        const key = (0, party_name_offer_1.nameKey)(row.name);
        if (!holders.names.has(key)) {
            holders.names.set(key, { name: row.name, createdOn: row.created_on });
        }
    }
    for (const row of codeRows)
        holders.codes.set(row.value, row.name);
    for (const row of skuRows)
        holders.skus.set(row.value, row.name);
    for (const row of barcodeRows) {
        if (!holders.barcodes.has(row.value))
            holders.barcodes.set(row.value, row.name);
    }
    return holders;
}
//# sourceMappingURL=item-import.lookups.js.map