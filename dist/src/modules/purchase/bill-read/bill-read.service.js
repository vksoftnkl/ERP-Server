"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PurchaseBillReadService = exports.BR_SVC = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const party_gstin_duplicate_1 = require("../../../common/party/party-gstin-duplicate");
const purchase_errors_1 = require("../common/purchase.errors");
const purchase_doc_helpers_1 = require("../common/purchase-doc.helpers");
const purchase_unknown_supplier_1 = require("../common/purchase-unknown-supplier");
const bill_read_supplier_1 = require("./bill-read.supplier");
const purchase_settings_1 = require("../common/purchase-settings");
const purchase_invoice_service_1 = require("../invoice/purchase-invoice.service");
const bill_read_parser_1 = require("./bill-read.parser");
const bill_read_yield_1 = require("./bill-read.yield");
const bill_read_match_1 = require("./bill-read.match");
const bill_read_repository_1 = require("./bill-read.repository");
const bill_read_types_1 = require("./bill-read.types");
exports.BR_SVC = {
    DUPLICATE_BILL: 'BR_DUPLICATE_BILL',
    SUPPLIER_NOT_FOUND: 'BR_SUPPLIER_NOT_FOUND',
    SUPPLIER_BY_NAME: 'BR_SUPPLIER_BY_NAME',
    SUPPLIER_AMBIGUOUS: 'BR_SUPPLIER_AMBIGUOUS',
    SUPPLIER_GSTIN_DIFFERS: 'BR_SUPPLIER_GSTIN_DIFFERS',
    GST_RATE_NOT_OURS: 'BR_GST_RATE_NOT_OURS',
    GST_DIFFERS: 'BR_GST_DIFFERS',
    HSN_DIFFERS: 'BR_HSN_DIFFERS',
    UNIT_NOT_ITEMS: 'BR_UNIT_NOT_ITEMS',
    ITEM_AMBIGUOUS: 'BR_ITEM_AMBIGUOUS',
};
const norm = (s) => s.trim().toUpperCase();
const digits = (s) => (s ?? '').replace(/\D/g, '');
const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const NEEDED = ['name', 'qty', 'rate', 'amount'];
const blank = (page, key) => ({ value: null, raw: '', page, box: null, conf: 0, state: NEEDED.includes(key) ? 'LOOK' : 'OK' });
let PurchaseBillReadService = class PurchaseBillReadService {
    prisma;
    learned;
    invoices;
    constructor(prisma, learned, invoices) {
        this.prisma = prisma;
        this.learned = learned;
        this.invoices = invoices;
    }
    get db() { return this.prisma; }
    async parse(dto) {
        const { companyId, branchId } = dto;
        const [branch] = await this.prisma.$queryRaw `
      SELECT upper(btrim(COALESCE(NULLIF(btrim(b.br_gstin_no), ''), c.comp_gstin_no))) AS gstin
        FROM public.branch_master b JOIN public.companys c ON c.comp_id = b.br_comp_id
       WHERE b.br_id = ${branchId}::uuid AND b.br_comp_id = ${companyId}::uuid`;
        if (!branch)
            (0, purchase_errors_1.purNotFound)('This branch is not a branch of the company.', purchase_errors_1.PUR.NOT_FOUND, 'branchId');
        const ourGstin = branch.gstin || null;
        let given = null;
        if (dto.supplierId) {
            await (0, purchase_unknown_supplier_1.assertNotUnknownSupplier)(this.db, [{ id: dto.supplierId, field: 'supplierId' }]);
            const s = await (0, purchase_doc_helpers_1.supplierRow)(this.db, dto.supplierId);
            const problem = (0, purchase_doc_helpers_1.supplierCompanyProblem)(s, companyId, 'supplierId');
            if (problem)
                (0, purchase_errors_1.purRefuse)(problem.message, problem.code, problem.field);
            given = s;
        }
        const kind = dto.pages.every((p) => p.source === 'PDF_TEXT') ? 'PDF' : 'SCAN';
        const today = todayIst();
        const rows = [];
        const read = (layout) => (0, bill_read_parser_1.parseBillAsync)(dto.pages, { layout, buyerGstin: ourGstin, today, rows });
        let saved = !dto.layout && given ? await this.learned.activeLayout(companyId, given.sup_id, kind) : null;
        let parsed = await read(dto.layout ?? saved?.layout ?? null);
        const checks = [];
        const printed = parsed.gstins.find((g) => g.role === 'SUPPLIER') ?? null;
        const sureGstin = printed?.valid ? printed.value : !printed && parsed.einvoice?.sellerGstin && parsed.einvoice.sellerGstin !== ourGstin ? parsed.einvoice.sellerGstin : null;
        const nameRead = parsed.supplierName?.name ?? null;
        const supplier = { id: given?.sup_id ?? null, name: given?.sup_name ?? null, how: given ? 'GIVEN' : 'NONE', gstinRead: printed?.value ?? sureGstin, nameRead };
        let gstinNobodys = false;
        if (!given && sureGstin) {
            const found = await this.activeFirst(await this.suppliersByGstin(companyId, sureGstin));
            if (found.length === 1) {
                supplier.id = found[0].id;
                supplier.name = found[0].name;
                supplier.how = 'GSTIN';
                saved = dto.layout ? null : await this.learned.activeLayout(companyId, found[0].id, kind);
                if (saved) {
                    const again = await read(saved.layout);
                    if (again.layoutUsed === 'GIVEN')
                        parsed = again;
                    else
                        saved = null;
                }
            }
            else if (found.length > 1) {
                checks.push({ code: exports.BR_SVC.SUPPLIER_AMBIGUOUS, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `GSTIN ${sureGstin} is on ${found.length} suppliers (${found.slice(0, 3).map((f) => f.name).join(', ')}${found.length > 3 ? ' …' : ''}). Pick the supplier.` });
            }
            else
                gstinNobodys = true;
        }
        if (!given && !supplier.id && parsed.supplierName && !checks.some((c) => c.code === exports.BR_SVC.SUPPLIER_AMBIGUOUS)) {
            const m = (0, bill_read_supplier_1.supplierByName)(parsed.supplierName.rows, await this.supplierNames(companyId), nameRead);
            if (m.kind === 'ONE') {
                supplier.id = m.supplier.id;
                supplier.name = m.supplier.name;
                supplier.how = 'NAME';
                checks.push({ code: exports.BR_SVC.SUPPLIER_BY_NAME, level: 'LOOK', lineNo: null, cells: ['gstin'], message: sureGstin
                        ? `${m.supplier.name} is taken by the name on the bill (${nameRead}): no supplier has its GSTIN ${sureGstin}. Check the supplier, and add this GSTIN to its master.`
                        : `${m.supplier.name} is taken by the name on the bill (${nameRead}): its GSTIN could not be read. Check the supplier.` });
                saved = dto.layout ? null : await this.learned.activeLayout(companyId, m.supplier.id, kind);
                if (saved) {
                    const again = await read(saved.layout);
                    if (again.layoutUsed === 'GIVEN')
                        parsed = again;
                    else
                        saved = null;
                }
                gstinNobodys = false;
            }
            else if (m.kind === 'MANY') {
                checks.push({ code: exports.BR_SVC.SUPPLIER_AMBIGUOUS, level: 'LOOK', lineNo: null, cells: ['gstin'],
                    message: `The name on the bill (${nameRead}) fits ${m.suppliers.length} suppliers (${m.suppliers.slice(0, 3).map((f) => f.name).join(', ')}${m.suppliers.length > 3 ? ' …' : ''}). Pick the supplier.` });
                gstinNobodys = false;
            }
            else if (!sureGstin) {
                checks.push({ code: exports.BR_SVC.SUPPLIER_NOT_FOUND, level: 'LOOK', lineNo: null, cells: ['gstin'],
                    message: `The bill is from ${nameRead}, which is not one of our suppliers (its GSTIN could not be read). Pick the supplier, or add it in the Supplier master.` });
            }
        }
        if (gstinNobodys) {
            checks.push({ code: exports.BR_SVC.SUPPLIER_NOT_FOUND, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `${nameRead ? `${nameRead}: no supplier` : 'No supplier'} has GSTIN ${sureGstin}. Pick the supplier, or add this GSTIN to its master.` });
        }
        if (given && sureGstin) {
            const theirs = await this.suppliersByGstin(companyId, sureGstin);
            if (!theirs.some((t) => t.id.toLowerCase() === given.sup_id.toLowerCase())) {
                checks.push({ code: exports.BR_SVC.SUPPLIER_GSTIN_DIFFERS, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `The bill prints GSTIN ${sureGstin}, which is not one of ${given.sup_name}'s.` });
            }
        }
        const layoutUsed = parsed.layoutUsed === 'GENERAL' ? 'GENERAL' : dto.layout || !saved ? 'GIVEN' : { id: saved.id, kind: saved.kind, version: saved.version };
        let duplicate = null;
        let waitingGrns = 0;
        const billNo = typeof parsed.header.billNo.value === 'string' ? parsed.header.billNo.value : null;
        if (supplier.id) {
            if (billNo) {
                const dup = await this.duplicateOf(companyId, supplier.id, billNo, dto.accYear);
                if (dup) {
                    duplicate = { piId: dup.pi_id, accYear: dup.pi_acc_year, refno: dup.pi_refno };
                    const settings = await (0, purchase_settings_1.loadPurchaseSettings)(this.db, companyId, branchId);
                    checks.push({ code: exports.BR_SVC.DUPLICATE_BILL, level: settings.duplicateBillMode === 'WARN' ? 'LOOK' : 'ERROR', lineNo: null, cells: ['billNo'],
                        message: `Supplier invoice ${billNo} is already entered as ${dup.pi_refno}${dup.br ? ` (${dup.br})` : ''}.` });
                }
            }
            const pending = await this.invoices.grnLines({ companyId, branchId, supplierId: supplier.id });
            waitingGrns = new Set(pending.filter((l) => !l.isUnknownSupplier).map((l) => l.grnId)).size;
        }
        const matches = await this.matchLines(companyId, supplier.id, dto.accYear, parsed, checks, (page) => dto.pages[page - 1]?.source === 'OCR');
        return {
            supplier, duplicate, waitingGrns,
            header: Object.fromEntries(bill_read_types_1.BR_HEADER_KEYS.map((k) => [k, parsed.header[k]])),
            lines: parsed.lines.map((l, i) => ({ lineNo: l.lineNo, page: l.page,
                cells: Object.fromEntries(bill_read_types_1.BR_LINE_KEYS.map((k) => [k, l.cells[k] ?? blank(l.page, k)])), match: matches[i] })),
            checks: [...parsed.checks, ...checks],
            layoutUsed, detectedLayout: parsed.detectedLayout, einvoice: parsed.einvoice,
        };
    }
    async suppliersByGstin(companyId, gstin) {
        const holders = (await (0, party_gstin_duplicate_1.findGstinHolders)(this.prisma, { gstin, companyId })).filter((h) => h.kind === 'SUPPLIER').map((h) => ({ id: h.id, name: h.name }));
        const byAddress = await this.prisma.$queryRaw `
      SELECT DISTINCT s.sup_id AS id, s.sup_name AS name
        FROM accounts.acc_ship_addrs a JOIN purchase.suppliers s ON s.sup_id = a.saa_ledger_id
       WHERE upper(btrim(a.saa_gstin)) = ${norm(gstin)} AND a.saa_addr_type IN ('BILL_TO', 'BOTH', 'BILLING') AND a.saa_is_active AND NOT a.saa_is_deleted
         AND NOT s.sup_is_deleted AND (s.sup_company_id IS NULL OR s.sup_company_id = ${companyId}::uuid)`;
        const out = [...holders];
        for (const b of byAddress)
            if (!out.some((o) => o.id.toLowerCase() === b.id.toLowerCase()))
                out.push(b);
        return out;
    }
    async supplierNames(companyId) {
        return this.prisma.$queryRaw `
      SELECT s.sup_id AS id, s.sup_name AS name
        FROM purchase.suppliers s
       WHERE NOT s.sup_is_deleted AND s.sup_is_active AND (s.sup_company_id IS NULL OR s.sup_company_id = ${companyId}::uuid)
         AND NOT EXISTS (SELECT 1 FROM public.app_setting_value v
                          WHERE v.asv_setting_key = ${purchase_unknown_supplier_1.GRN_UNKNOWN_SUPPLIER_KEY} AND NOT v.asv_is_deleted AND lower(btrim(v.asv_value)) = lower(s.sup_id::text))`;
    }
    async activeFirst(found) {
        if (found.length < 2)
            return found;
        const rows = await this.prisma.$queryRaw `
      SELECT sup_id AS id FROM purchase.suppliers WHERE sup_id = ANY(${found.map((f) => f.id)}::uuid[]) AND sup_is_active`;
        const on = new Set(rows.map((r) => r.id.toLowerCase()));
        return on.size ? found.filter((f) => on.has(f.id.toLowerCase())) : found;
    }
    async duplicateOf(companyId, supplierId, billNo, accYear) {
        const rows = await this.prisma.$queryRaw `
      SELECT pi.pi_id, btrim(pi.pi_acc_year) AS pi_acc_year, pi.pi_refno, b.br_name AS br FROM purchase.pur_invoice pi
        LEFT JOIN public.branch_master b ON b.br_id = pi.pi_branch_id
       WHERE pi.pi_company_id = ${companyId}::uuid AND pi.pi_supplier_id = ${supplierId}::uuid
         AND upper(trim(pi.pi_supplier_inv_no)) = upper(trim(${billNo}))
         AND pi.pi_acc_year = ${accYear}::bpchar AND pi.pi_is_deleted = false AND pi.pi_status <> 'CANCELLED'
       LIMIT 1`;
        return rows[0] ?? null;
    }
    async matchLines(companyId, supplierId, accYear, parsed, checks, ocrPage) {
        const lines = parsed.lines;
        const text = (l, k) => { const v = l.cells[k]?.value; return typeof v === 'string' && v.trim() ? v.trim() : null; };
        const number = (l, k) => { const v = l.cells[k]?.value; return typeof v === 'number' ? v : null; };
        const barcodes = [...new Set(lines.map((l) => text(l, 'barcode')).filter((v) => !!v))];
        const codes = [...new Set(lines.map((l) => text(l, 'code')).filter((v) => !!v).map(norm))];
        const names = lines.map((l) => { const n = text(l, 'name'); return n ? (0, bill_read_match_1.normaliseBillItemName)(n).slice(0, bill_read_match_1.BR_NAME_LETTERS) || null : null; });
        const byBarcode = new Map();
        if (barcodes.length) {
            const rows = await this.prisma.$queryRaw `
        SELECT btrim(im.item_default_barcode) AS code, im.item_id FROM inventory.item_master im
         WHERE btrim(im.item_default_barcode) = ANY(${barcodes}::text[]) AND NOT im.item_is_deleted AND im.item_is_active
           AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)
        UNION
        SELECT btrim(psi.psi_supplier_barcode), psi.psi_item_id FROM purchase.pur_supplier_item psi
          JOIN inventory.item_master im ON im.item_id = psi.psi_item_id
         WHERE ${supplierId}::uuid IS NOT NULL AND psi.psi_supplier_id = ${supplierId}::uuid AND btrim(psi.psi_supplier_barcode) = ANY(${barcodes}::text[])
           AND psi.psi_is_active AND NOT psi.psi_is_deleted AND (psi.psi_company_id IS NULL OR psi.psi_company_id = ${companyId}::uuid)
           AND NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)`;
            for (const r of rows)
                (byBarcode.get(r.code) ?? byBarcode.set(r.code, new Set()).get(r.code)).add(r.item_id);
        }
        const byCode = new Map();
        if (supplierId && codes.length) {
            const rows = await this.prisma.$queryRaw `
        SELECT upper(btrim(psi.psi_supplier_item_code)) AS code, psi.psi_item_id AS item_id FROM purchase.pur_supplier_item psi
          JOIN inventory.item_master im ON im.item_id = psi.psi_item_id
         WHERE psi.psi_supplier_id = ${supplierId}::uuid AND upper(btrim(psi.psi_supplier_item_code)) = ANY(${codes}::text[])
           AND psi.psi_is_active AND NOT psi.psi_is_deleted AND (psi.psi_company_id IS NULL OR psi.psi_company_id = ${companyId}::uuid)
           AND NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)`;
            for (const r of rows)
                (byCode.get(r.code) ?? byCode.set(r.code, new Set()).get(r.code)).add(r.item_id);
        }
        const learnedRows = supplierId ? await this.learned.learnedNames(companyId, supplierId, [...new Set(names.filter((n) => !!n))]) : [];
        const byLearned = new Map(learnedRows.map((r) => [r.nameNorm, r]));
        const [, y] = /^(\d{4})-\d{4}$/.exec(accYear) ?? [];
        const years = y ? [accYear, `${Number(y) - 1}-${y}`] : [accYear];
        let theirs = [];
        if (supplierId) {
            const rows = await this.prisma.$queryRaw `
        WITH sold AS (
          SELECT pii.pii_item_id AS item_id, (array_agg(pii.pii_mrp ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC, pii.pii_line_no DESC, pii.pii_id DESC))[1] AS mrp, max(pi.pi_doc_date) AS last_on
            FROM purchase.pur_invoice pi JOIN purchase.pur_invoice_item pii ON pii.pii_pi_id = pi.pi_id AND pii.pii_acc_year = pi.pi_acc_year
           WHERE pi.pi_acc_year = ANY(${years}::bpchar[]) AND pii.pii_acc_year = ANY(${years}::bpchar[])
             AND pi.pi_company_id = ${companyId}::uuid AND pi.pi_supplier_id = ${supplierId}::uuid AND NOT pi.pi_is_deleted AND pi.pi_status <> 'CANCELLED' AND NOT pii.pii_is_deleted
           GROUP BY pii.pii_item_id
          UNION ALL
          SELECT psi.psi_item_id, NULL::numeric, NULL::date FROM purchase.pur_supplier_item psi
           WHERE psi.psi_supplier_id = ${supplierId}::uuid AND psi.psi_is_active AND NOT psi.psi_is_deleted AND (psi.psi_company_id IS NULL OR psi.psi_company_id = ${companyId}::uuid))
        SELECT im.item_id, im.item_name_en AS item_name, NULLIF(btrim(im.item_hsn_code), '') AS hsn, t.tax_rate_perc AS pct, max(s.mrp) AS mrp
          FROM sold s JOIN inventory.item_master im ON im.item_id = s.item_id
          LEFT JOIN inventory.tax_rate_master t ON t.tax_id = im.item_default_tax_id
         WHERE NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)
         GROUP BY im.item_id, im.item_name_en, im.item_hsn_code, t.tax_rate_perc
         ORDER BY max(s.last_on) DESC NULLS LAST, im.item_id
         LIMIT 5000`;
            theirs = rows.map((r) => ({ itemId: r.item_id, itemName: r.item_name, hsn: r.hsn, gstPct: r.pct === null ? null : Number(r.pct), mrp: r.mrp === null ? null : Number(r.mrp) }));
        }
        const breathe = (0, bill_read_yield_1.breather)();
        const index = await (0, bill_read_yield_1.runStepsAsync)(bill_read_match_1.BrItemIndex.build(theirs), breathe);
        const itemOf = (l, i) => {
            const none = { itemId: null, itemName: null, uomId: null, taxId: null, how: 'NONE', candidates: [] };
            const one = (set, how, what) => {
                if (!set?.size)
                    return null;
                if (set.size > 1) {
                    checks.push({ code: exports.BR_SVC.ITEM_AMBIGUOUS, level: 'LOOK', lineNo: l.lineNo, cells: ['name'], message: `Line ${l.lineNo}: ${what} is on ${set.size} of our items. Pick the item.` });
                    return null;
                }
                return { ...none, itemId: [...set][0], how };
            };
            const bc = text(l, 'barcode'), cd = text(l, 'code'), nm = names[i];
            const hit = (bc ? one(byBarcode.get(bc), 'BARCODE', `barcode ${bc}`) : null) ?? (cd ? one(byCode.get(norm(cd)), 'CODE', `the supplier's code ${cd}`) : null);
            if (hit)
                return hit;
            const learnt = nm ? byLearned.get(nm) : undefined;
            if (learnt)
                return { ...none, itemId: learnt.itemId, uomId: learnt.uomId, how: 'LEARNED' };
            if (!nm)
                return none;
            const ranked = index.rank({ name: nm, hsn: text(l, 'hsn'), gstPct: number(l, 'gst'), mrp: number(l, 'mrp') });
            return ranked.pick ? { ...none, itemId: ranked.pick.itemId, how: 'SIMILAR', candidates: ranked.candidates } : { ...none, candidates: ranked.candidates };
        };
        const out = [];
        for (let i = 0; i < lines.length; i++) {
            out.push(itemOf(lines[i], i));
            await breathe();
        }
        const ids = [...new Set(out.map((m) => m.itemId).filter((v) => !!v))];
        const items = new Map();
        const units = new Map();
        const buyUom = new Map();
        if (ids.length) {
            const rows = await this.prisma.$queryRaw `
        SELECT im.item_id, im.item_name_en AS item_name, NULLIF(btrim(im.item_hsn_code), '') AS hsn, im.item_default_tax_id AS tax_id, t.tax_rate_perc AS tax_pct, im.item_purchase_uom_id AS purchase_uom_id
          FROM inventory.item_master im LEFT JOIN inventory.tax_rate_master t ON t.tax_id = im.item_default_tax_id
         WHERE im.item_id = ANY(${ids}::uuid[]) AND NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)`;
            for (const r of rows)
                items.set(r.item_id, r);
            const us = await this.prisma.$queryRaw `
        SELECT iuc.iuc_id, iuc.iuc_item_id AS item_id, u.unit_name, u.unit_alias, u.unit_code, u.unit_uqc::text AS unit_uqc, iuc.iuc_is_base_unit AS is_base, COALESCE(iuc.iuc_is_default_unit, false) AS is_default
          FROM inventory.item_unit_conversion iuc LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
         WHERE iuc.iuc_item_id = ANY(${ids}::uuid[]) AND NOT iuc.iuc_is_deleted AND COALESCE(iuc.iuc_is_active, true)
         ORDER BY iuc.iuc_unit_slno`;
            for (const u of us)
                (units.get(u.item_id) ?? units.set(u.item_id, []).get(u.item_id)).push(u);
            if (supplierId) {
                const bs = await this.prisma.$queryRaw `
          SELECT psi_item_id AS item_id, psi_buy_uom_id AS uom FROM purchase.pur_supplier_item
           WHERE psi_supplier_id = ${supplierId}::uuid AND psi_item_id = ANY(${ids}::uuid[]) AND psi_buy_uom_id IS NOT NULL AND psi_is_active AND NOT psi_is_deleted
             AND (psi_company_id IS NULL OR psi_company_id = ${companyId}::uuid)
           ORDER BY psi_company_id NULLS LAST`;
                for (const b of bs)
                    if (!buyUom.has(b.item_id))
                        buyUom.set(b.item_id, b.uom);
            }
        }
        const taxes = await this.prisma.$queryRaw `
      SELECT tax_id, tax_rate_perc AS pct FROM inventory.tax_rate_master
       WHERE tax_is_active AND NOT tax_is_deleted ORDER BY (tax_taxability = 'TAXABLE') DESC, tax_sort_order, tax_name`;
        lines.forEach((l, i) => {
            const m = out[i];
            const nameCell = l.cells.name;
            const item = m.itemId ? items.get(m.itemId) : undefined;
            if (!item) {
                out[i] = { itemId: null, itemName: null, uomId: null, taxId: null, how: 'NONE', candidates: m.candidates };
                if (nameCell && nameCell.state === 'OK')
                    nameCell.state = 'LOOK';
                return;
            }
            m.itemName = item.item_name;
            const printedName = text(l, 'name');
            const wrongCode = m.how === 'CODE' && ocrPage(l.page) && !!printedName && (0, bill_read_match_1.namesDisagree)(printedName, item.item_name);
            const unsure = m.how === 'SIMILAR' || wrongCode || (m.how === 'LEARNED' && ocrPage(l.page));
            if (nameCell)
                nameCell.state = unsure ? (nameCell.state === 'ERROR' ? 'ERROR' : 'LOOK') : 'OK';
            const gst = number(l, 'gst');
            const own = item.tax_pct === null ? null : Number(item.tax_pct);
            if (gst === null)
                m.taxId = item.tax_id;
            else if (own !== null && own === gst)
                m.taxId = item.tax_id;
            else {
                const rate = taxes.find((t) => Number(t.pct) === gst);
                m.taxId = rate?.tax_id ?? null;
                const cell = l.cells.gst;
                if (cell && cell.state === 'OK')
                    cell.state = 'LOOK';
                if (!rate)
                    checks.push({ code: exports.BR_SVC.GST_RATE_NOT_OURS, level: 'LOOK', lineNo: l.lineNo, cells: ['gst'], message: `Line ${l.lineNo}: GST ${gst} % is not one of our tax rates.` });
                else if (own !== null)
                    checks.push({ code: exports.BR_SVC.GST_DIFFERS, level: 'LOOK', lineNo: l.lineNo, cells: ['gst'], message: `Line ${l.lineNo}: the bill says GST ${gst} %, ${item.item_name} is kept at ${own} %.` });
            }
            const hsnCell = l.cells.hsn, hsn = digits(text(l, 'hsn')), ours = digits(item.hsn);
            if (hsnCell && hsn && ours) {
                if (hsn.startsWith(ours) || ours.startsWith(hsn)) {
                    if (hsnCell.state === 'LOOK' && m.how !== 'SIMILAR' && !wrongCode)
                        hsnCell.state = 'OK';
                }
                else {
                    if (hsnCell.state === 'OK')
                        hsnCell.state = 'LOOK';
                    checks.push({ code: exports.BR_SVC.HSN_DIFFERS, level: 'LOOK', lineNo: l.lineNo, cells: ['hsn'], message: `Line ${l.lineNo}: the bill says HSN ${hsn}, ${item.item_name} is kept under ${ours}.` });
                }
            }
            const mine = units.get(item.item_id) ?? [];
            const printedUnit = text(l, 'unit');
            const byName = printedUnit ? mine.find((u) => (0, bill_read_match_1.sameUnit)(printedUnit, [u.unit_name, u.unit_alias, u.unit_code, u.unit_uqc])) : undefined;
            const has = (id) => (id && mine.some((u) => u.iuc_id === id) ? id : null);
            const fallback = has(m.uomId) ?? has(buyUom.get(item.item_id)) ?? has(item.purchase_uom_id) ?? mine.find((u) => u.is_default)?.iuc_id ?? mine.find((u) => u.is_base)?.iuc_id ?? mine[0]?.iuc_id ?? null;
            m.uomId = byName?.iuc_id ?? fallback;
            if (printedUnit && !byName) {
                const cell = l.cells.unit;
                if (cell && cell.state === 'OK')
                    cell.state = 'LOOK';
                const used = mine.find((u) => u.iuc_id === fallback);
                checks.push({ code: exports.BR_SVC.UNIT_NOT_ITEMS, level: 'LOOK', lineNo: l.lineNo, cells: ['unit'], message: `Line ${l.lineNo}: ${printedUnit} is not a unit of ${item.item_name}${used?.unit_name ? `; ${used.unit_name} is offered` : ''}.` });
            }
        });
        return out;
    }
};
exports.PurchaseBillReadService = PurchaseBillReadService;
exports.PurchaseBillReadService = PurchaseBillReadService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, bill_read_repository_1.BillReadLearnRepository, purchase_invoice_service_1.PurchaseInvoiceService])
], PurchaseBillReadService);
//# sourceMappingURL=bill-read.service.js.map