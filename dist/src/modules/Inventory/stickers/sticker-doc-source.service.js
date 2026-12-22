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
exports.StickerDocSourceService = exports.docLineKey = exports.STICKER_AFTER_POST_VALUES = exports.STICKER_AFTER_POST_SETTING = exports.STICKER_DOC_TYPES = void 0;
exports.docRuleOf = docRuleOf;
exports.asStickerDocType = asStickerDocType;
exports.neededLabels = neededLabels;
exports.foldDocCounts = foldDocCounts;
exports.docState = docState;
exports.docTotals = docTotals;
exports.docFactsInput = docFactsInput;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const sticker_lines_service_1 = require("./sticker-lines.service");
const sticker_errors_1 = require("./sticker.errors");
const sticker_rules_1 = require("./sticker.rules");
const sticker_pack_label_1 = require("./sticker-pack-label");
const sticker_error_codes_1 = require("./types/sticker-error-codes");
exports.STICKER_DOC_TYPES = ['PURCHASE_BILL', 'SHORTAGE_RECEIPT', 'STOCK_CONVERSION'];
exports.STICKER_AFTER_POST_SETTING = 'purchase.labels_after_post';
exports.STICKER_AFTER_POST_VALUES = ['ASK', 'ALWAYS', 'NEVER'];
const DOC_WORDS = {
    PURCHASE_BILL: 'This purchase bill',
    SHORTAGE_RECEIPT: 'This shortage receipt',
    STOCK_CONVERSION: 'This Make',
};
function docRuleOf(docType) {
    return docType === 'STOCK_CONVERSION' ? 'MAKE' : null;
}
function asStickerDocType(value) {
    const upper = (value ?? '').trim().toUpperCase();
    return exports.STICKER_DOC_TYPES.includes(upper)
        ? upper
        : null;
}
function neededLabels(base, defFactor) {
    if (base.lessThanOrEqualTo(0)) {
        return 0;
    }
    const factor = defFactor.isZero() ? new client_1.Prisma.Decimal(1) : defFactor;
    const whole = base.dividedBy(factor).toDecimalPlaces(6, client_1.Prisma.Decimal.ROUND_HALF_UP).floor();
    return Math.max(1, whole.toNumber());
}
function foldDocCounts(input) {
    const lineById = new Map(input.lines.map((line) => [line.lineId, line]));
    const byKey = new Map();
    for (const alloc of input.allocs) {
        const line = lineById.get(alloc.lineId);
        if (!line) {
            continue;
        }
        const key = `${line.itemId}|${alloc.lotId}`;
        let entry = byKey.get(key);
        if (!entry) {
            entry = {
                itemId: line.itemId,
                lotId: alloc.lotId,
                itemName: line.itemName,
                ticked: line.ticked,
                defUnitId: line.defUnitId,
                defFactor: line.defFactor,
                base: new client_1.Prisma.Decimal(0),
                needed: 0,
                printedRaw: 0,
                carriedRaw: 0,
                printed: 0,
                carried: 0,
                left: 0,
                reprinted: 0,
                lines: [],
                order: [line.lineNo, alloc.rowNo],
                asked: null,
            };
            byKey.set(key, entry);
        }
        entry.base = entry.base.plus(alloc.qty.times(line.factor));
        if (alloc.labels !== undefined) {
            entry.asked = (entry.asked ?? 0) + Math.max(0, Math.trunc(alloc.labels));
        }
        if (!entry.lines.some((seen) => seen.lineId === line.lineId)) {
            entry.lines.push({ lineId: line.lineId, lineNo: line.lineNo, grnRefno: line.grnRefno });
        }
        if (line.lineNo < entry.order[0] ||
            (line.lineNo === entry.order[0] && alloc.rowNo < entry.order[1])) {
            entry.order = [line.lineNo, alloc.rowNo];
        }
    }
    const jobs = new Map(input.jobs.map((sum) => [`${sum.itemId}|${sum.lotId}`, sum]));
    const carried = new Map();
    for (const carry of input.carries) {
        const key = `${carry.itemId}|${carry.lotId}`;
        carried.set(key, (carried.get(key) ?? 0) + carry.labels);
    }
    const entries = [];
    for (const [key, entry] of byKey) {
        const { defFactor, asked, ...rest } = entry;
        rest.needed = asked !== null ? asked : neededLabels(rest.base, defFactor);
        rest.printedRaw = jobs.get(key)?.printed ?? 0;
        rest.reprinted = jobs.get(key)?.reprinted ?? 0;
        rest.carriedRaw = carried.get(key) ?? 0;
        rest.printed = Math.min(rest.printedRaw, rest.needed);
        rest.carried = Math.min(rest.carriedRaw, rest.needed - rest.printed);
        rest.left = rest.needed - rest.printed - rest.carried;
        rest.lines.sort((left, right) => left.lineNo - right.lineNo);
        entries.push(rest);
    }
    return entries.sort((left, right) => left.order[0] - right.order[0] ||
        left.order[1] - right.order[1] ||
        left.itemId.localeCompare(right.itemId) ||
        left.lotId.localeCompare(right.lotId));
}
function docState(entries) {
    const needed = entries.reduce((sum, entry) => sum + entry.needed, 0);
    if (needed === 0) {
        return 'NONE';
    }
    const done = entries.reduce((sum, entry) => sum + entry.printedRaw + entry.carriedRaw, 0);
    if (done === 0) {
        return 'NOT';
    }
    return entries.every((entry) => entry.printedRaw + entry.carriedRaw >= entry.needed)
        ? 'DONE'
        : 'PART';
}
function docTotals(entries) {
    return entries.reduce((sum, entry) => ({
        needed: sum.needed + entry.needed,
        printed: sum.printed + entry.printed,
        carried: sum.carried + entry.carried,
        left: sum.left + entry.left,
    }), { needed: 0, printed: 0, carried: 0, left: 0 });
}
const docLineKey = (entry) => `D:${entry.lines[0]?.lineId ?? ''}:${entry.lotId}`;
exports.docLineKey = docLineKey;
let StickerDocSourceService = class StickerDocSourceService {
    prisma;
    requestContext;
    lines;
    constructor(prisma, requestContext, lines) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.lines = lines;
    }
    async fromDoc(q) {
        await this.lines.assertRight('view');
        const scope = await this.lines.scopeFor(q);
        const docType = this.docTypeOf(q.docType);
        const head = await this.loadHead(this.prisma, { ...q, docType });
        this.assertPosted(head);
        const counts = await this.readCounts(this.prisma, head);
        const stickerOnly = q.stickerOnly ?? true;
        const linesTicked = counts.lines.filter((line) => line.ticked).length;
        if (stickerOnly && linesTicked === 0) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_NOTHING_TICKED, `${this.docName(head)} has no line whose item is ticked Sticker (stickerOnly)`, 'stickerOnly', { params: { doc: this.docName(head) } });
        }
        const entries = counts.entries.filter((entry) => entry.needed > 0 && (!stickerOnly || entry.ticked));
        const facts = docLineFactsOf(counts.lines);
        const built = await this.lines.buildLines(scope, entries.map((entry) => ({
            key: (0, exports.docLineKey)(entry),
            itemId: entry.itemId,
            unitId: entry.defUnitId,
            lotId: entry.lotId,
            labels: Math.min(Math.max(entry.left, 1), sticker_rules_1.STICKER_MAX_LABELS_PER_LINE),
            ...docFactsInput(facts.get(entry.lines[0]?.lineId ?? '')),
        })));
        const lines = built.map((entry, index) => {
            const counted = entries[index];
            const first = counted.lines[0];
            return {
                ...entry.line,
                labels: Math.min(counted.left, sticker_rules_1.STICKER_MAX_LABELS_PER_LINE),
                srcDocType: head.docType,
                srcDocId: head.docId,
                srcAccYear: head.accYear,
                srcRefno: head.refno,
                srcLineId: first.lineId,
                srcLineNo: first.lineNo,
                srcLineNos: counted.lines.map((line) => line.lineNo),
                srcGrnRefno: first.grnRefno,
                needed: counted.needed,
                printed: counted.printed,
                carried: counted.carried,
                left: counted.left,
                reprinted: counted.reprinted,
            };
        });
        return {
            doc: {
                docType: head.docType,
                rule: docRuleOf(head.docType),
                docId: head.docId,
                accYear: head.accYear,
                refno: head.refno,
                docDate: (0, sticker_rules_1.dmyText)(head.docDate),
                status: head.status,
                supplierId: head.supplierId,
                supplierName: head.supplierName,
                sourceKind: head.sourceKind,
                fromGrns: this.fromGrns(counts.lines),
                linesAll: counts.lines.length,
                linesTicked,
            },
            lines,
            skipped: {
                notTicked: stickerOnly
                    ? counts.lines
                        .filter((line) => !line.ticked)
                        .map((line) => ({ lineNo: line.lineNo, itemName: line.itemName }))
                    : [],
            },
            assignment: scope.assignment,
        };
    }
    async state(q) {
        await this.lines.assertRight('view');
        await this.lines.assertBranchInCompany(q.companyId, q.branchId);
        const docType = this.docTypeOf(q.docType);
        const head = await this.loadHead(this.prisma, { ...q, docType });
        const counts = await this.readCounts(this.prisma, head);
        const ticked = counts.entries.filter((entry) => entry.ticked);
        const totals = docTotals(ticked);
        const keys = new Set(ticked.map((entry) => `${entry.itemId}|${entry.lotId}`));
        const carriedFrom = new Map();
        for (const carry of counts.carries) {
            if (!keys.has(`${carry.itemId}|${carry.lotId}`)) {
                continue;
            }
            const key = `${carry.fromId}|${carry.fromYear}`;
            const row = carriedFrom.get(key) ?? {
                docId: carry.fromId,
                accYear: carry.fromYear,
                refno: carry.fromRefno,
                labels: 0,
            };
            row.labels += carry.labels;
            carriedFrom.set(key, row);
        }
        return {
            docType: head.docType,
            rule: docRuleOf(head.docType),
            docId: head.docId,
            accYear: head.accYear,
            refno: head.refno,
            status: head.status,
            sourceKind: head.sourceKind,
            fromGrns: this.fromGrns(counts.lines),
            linesAll: counts.lines.length,
            linesTicked: counts.lines.filter((line) => line.ticked).length,
            ...totals,
            state: docState(ticked),
            jobs: await this.jobsOf(head),
            carriedFrom: [...carriedFrom.values()].sort((left, right) => (left.refno ?? '').localeCompare(right.refno ?? '')),
            afterPost: await this.afterPost(q.companyId, q.branchId, this.requestContext.getDeviceId()),
        };
    }
    async prepareDocJob(args) {
        const docType = this.docTypeOf(args.source.docType, 'source.docType');
        const head = await this.loadHead(this.prisma, {
            companyId: args.companyId,
            branchId: args.branchId,
            docType,
            docId: args.source.docId,
            accYear: args.source.accYear,
        });
        this.assertPosted(head);
        const counts = await this.readCounts(this.prisma, head);
        const names = new Map(counts.lines.map((line) => [line.itemId, line.itemName]));
        const lines = args.lines.map((line) => ({
            ...line,
            itemName: line.itemName ?? names.get(line.itemId) ?? null,
        }));
        this.checkDocLines(head, counts, lines);
        return {
            source: {
                docType: head.docType,
                docId: head.docId,
                accYear: head.accYear,
                refno: head.refno,
            },
            head,
            lineFacts: docLineFactsOf(counts.lines),
            guard: async (tx) => {
                await this.lockDocument(tx, head);
                const now = await this.loadHead(tx, {
                    companyId: args.companyId,
                    branchId: args.branchId,
                    docType,
                    docId: head.docId,
                    accYear: head.accYear,
                });
                this.assertPosted(now);
                this.checkLeft(now, (await this.readCounts(tx, now)).entries, lines);
            },
        };
    }
    async checkDocResend(tx, args) {
        const docType = this.docTypeOf(args.source.docType, 'jobId');
        await this.lockDocument(tx, {
            companyId: args.companyId,
            branchId: args.branchId,
            docId: args.source.docId,
        });
        const head = await this.loadHead(tx, {
            companyId: args.companyId,
            branchId: args.branchId,
            docType,
            docId: args.source.docId,
            accYear: args.source.accYear,
        });
        this.assertPosted(head);
        if (args.lines.length > 0) {
            const counts = await this.readCounts(tx, head);
            const names = new Map(counts.lines.map((line) => [line.itemId, line.itemName]));
            this.checkLeft(head, counts.entries, args.lines.map((line) => ({
                ...line,
                itemName: line.itemName ?? names.get(line.itemId) ?? null,
            })));
        }
    }
    refuseManualDocLines(lines) {
        const index = lines.findIndex((line) => !!line.srcLineId);
        if (index >= 0) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_LINE_NOT_ON_DOC, `Line ${index + 1} names a document line (srcLineId) but the job has no source document; ` +
                'a manual job holds no document line', 'srcLineId', { line: index + 1, params: { doc: 'its document' } });
        }
    }
    checkDocLines(head, counts, lines) {
        const byLine = new Map(counts.lines.map((line) => [line.lineId, line]));
        const lotsOf = new Map();
        for (const entry of counts.entries) {
            for (const line of entry.lines) {
                const lots = lotsOf.get(line.lineId) ?? new Set();
                lots.add(entry.lotId);
                lotsOf.set(line.lineId, lots);
            }
        }
        const doc = this.docName(head);
        lines.forEach((line, index) => {
            const lineNo = index + 1;
            const item = line.itemName ?? line.itemId;
            const notOnDoc = (why, field) => (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_LINE_NOT_ON_DOC, `Line ${lineNo}: ${why}`, field, {
                line: lineNo,
                params: { doc, item },
            });
            if (!line.srcLineId) {
                return notOnDoc(`a job from ${doc} holds only its lines, and this one names no srcLineId`, 'srcLineId');
            }
            const docLine = byLine.get(line.srcLineId);
            if (!docLine) {
                return notOnDoc(`srcLineId ${line.srcLineId} is not a line of ${doc}`, 'srcLineId');
            }
            if (docLine.itemId !== line.itemId) {
                return notOnDoc(`line ${docLine.lineNo} of ${doc} is another item, not ${item}`, 'itemId');
            }
            if (!line.lotId || !lotsOf.get(docLine.lineId)?.has(line.lotId)) {
                return notOnDoc(line.lotId
                    ? `lot ${line.lotId} did not come in on line ${docLine.lineNo} of ${doc}`
                    : `a line from ${doc} names its lot (lotId)`, 'lotId');
            }
            if (!docLine.defUnitId || docLine.defUnitId !== line.unitId) {
                (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_LINE_NOT_ON_DOC, head.docType === 'STOCK_CONVERSION'
                    ? `Line ${lineNo}: ${item} prints from ${doc} in the Make line's own unit only ` +
                        `(${docLine.defUnitId ?? 'none'}): one label per pack`
                    : `Line ${lineNo}: ${item} prints from ${doc} in its default unit only (C2)`, 'unitId', { rule: head.docType === 'STOCK_CONVERSION' ? 'MAKE_UNIT' : 'UNIT', line: lineNo, params: { doc, item } });
            }
        });
    }
    checkLeft(head, entries, lines) {
        const byKey = new Map(entries.map((entry) => [`${entry.itemId}|${entry.lotId}`, entry]));
        const asked = new Map();
        lines.forEach((line, index) => {
            const key = `${line.itemId}|${line.lotId ?? ''}`;
            const seen = asked.get(key) ?? {
                labels: 0,
                firstLine: index + 1,
                itemName: line.itemName ?? line.itemId,
            };
            seen.labels += line.labels;
            asked.set(key, seen);
        });
        const doc = this.docName(head);
        for (const [key, want] of asked) {
            const entry = byKey.get(key);
            const needed = entry?.needed ?? 0;
            const printed = entry?.printed ?? 0;
            const carried = entry?.carried ?? 0;
            const left = entry?.left ?? 0;
            if (want.labels <= left) {
                continue;
            }
            const [itemId, lotId] = key.split('|');
            const meta = { itemId, lotId, needed, printed, carried, left };
            const params = { doc, item: want.itemName, printed: printed + carried, needed, left };
            if (left === 0) {
                (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_OVER_LEFT, `${want.itemName}: ${printed + carried} of ${needed} labels of ${doc} are printed; nothing is ` +
                    `left (asked ${want.labels}). Reprint in Printed jobs prints more`, 'labels', { line: want.firstLine, params, meta });
            }
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_OVER_LEFT, `${want.itemName}: only ${left} labels of ${doc} are left to print, asked ${want.labels}`, 'labels', { rule: 'LEFT', line: want.firstLine, params, meta });
        }
    }
    docTypeOf(value, field = 'docType') {
        const docType = asStickerDocType(value);
        if (!docType) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_TYPE_INVALID, `docType "${value}" is not PURCHASE_BILL, SHORTAGE_RECEIPT or STOCK_CONVERSION`, field);
        }
        return docType;
    }
    async loadHead(db, args) {
        const rows = args.docType === 'STOCK_CONVERSION'
            ? await db.$queryRaw `
            SELECT h.scv_id AS doc_id, h.scv_acc_year::text AS acc_year, h.scv_company_id AS company_id,
                   h.scv_branch_id AS branch_id, COALESCE(h.scv_refno, '') AS refno,
                   h.scv_doc_date::text AS doc_date, h.scv_status AS status, h.scv_is_deleted AS is_deleted,
                   NULL::uuid AS supplier_id, NULL::text AS supplier_name, NULL::text AS supplier_short,
                   NULL::text AS source_kind, h.scv_mode AS mode
              FROM stock.stock_conversion h
             WHERE h.scv_id = ${args.docId}::uuid AND h.scv_acc_year = ${args.accYear}::char(9)`
            : args.docType === 'PURCHASE_BILL'
                ? await db.$queryRaw `
            SELECT p.pi_id AS doc_id, p.pi_acc_year::text AS acc_year, p.pi_company_id AS company_id,
                   p.pi_branch_id AS branch_id, COALESCE(p.pi_refno, '') AS refno,
                   p.pi_doc_date::text AS doc_date, p.pi_status AS status, p.pi_is_deleted AS is_deleted,
                   p.pi_supplier_id AS supplier_id, s.sup_name AS supplier_name,
                   NULLIF(btrim(s.sup_short), '') AS supplier_short,
                   p.pi_source_kind::text AS source_kind
              FROM purchase.pur_invoice p
              LEFT JOIN purchase.suppliers s ON s.sup_id = p.pi_supplier_id
             WHERE p.pi_id = ${args.docId}::uuid AND p.pi_acc_year = ${args.accYear}::char(9)`
                : await db.$queryRaw `
            SELECT r.psr_id AS doc_id, r.psr_acc_year::text AS acc_year, r.psr_company_id AS company_id,
                   r.psr_branch_id AS branch_id, COALESCE(r.psr_refno, '') AS refno,
                   r.psr_doc_date::text AS doc_date, r.psr_status AS status, r.psr_is_deleted AS is_deleted,
                   r.psr_supplier_id AS supplier_id, s.sup_name AS supplier_name,
                   NULLIF(btrim(s.sup_short), '') AS supplier_short,
                   NULL::text AS source_kind
              FROM purchase.pur_shortage_receipt r
              LEFT JOIN purchase.suppliers s ON s.sup_id = r.psr_supplier_id
             WHERE r.psr_id = ${args.docId}::uuid AND r.psr_acc_year = ${args.accYear}::char(9)`;
        const row = rows[0];
        if (!row || row.is_deleted || row.company_id !== args.companyId) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_NOT_FOUND, `No ${args.docType} ${args.docId} (${args.accYear}) in this company`, 'docId', { params: { doc: DOC_WORDS[args.docType] } });
        }
        const head = {
            docType: args.docType,
            docId: row.doc_id,
            accYear: row.acc_year,
            companyId: row.company_id,
            branchId: row.branch_id,
            refno: row.refno,
            docDate: (0, sticker_rules_1.isoDay)(row.doc_date),
            status: row.status,
            supplierId: row.supplier_id,
            supplierName: row.supplier_name,
            supplierShort: row.supplier_short ?? null,
            sourceKind: row.source_kind,
            mode: row.mode ?? null,
        };
        if (head.docType === 'STOCK_CONVERSION' && head.mode !== 'MAKE') {
            const doc = head.refno.trim() || 'This Break';
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_TYPE_INVALID, `${doc} is a ${head.mode ?? 'stock conversion'}, not a Make: it makes no packs, so it has no stickers`, 'docId', { rule: 'BREAK', params: { doc } });
        }
        if (row.branch_id !== args.branchId) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_OTHER_BRANCH, `${this.docName(head)} belongs to another branch; its stickers print there (Q17)`, 'branchId', { params: { doc: this.docName(head) } });
        }
        return head;
    }
    assertPosted(head) {
        if (head.status !== 'POSTED') {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DOC_NOT_POSTED, `${this.docName(head)} is ${head.status}; only a posted document gives stickers`, 'docId', { params: { doc: this.docName(head), status: head.status.toLowerCase() } });
        }
    }
    async lockDocument(tx, head) {
        const key = `STICKER_DOC|${head.companyId}|${head.branchId}|${head.docId}`;
        await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtextextended(${key}::text, 0)))::int AS locked`;
    }
    docName(head) {
        return head.refno.trim() || DOC_WORDS[head.docType];
    }
    async readCounts(db, head) {
        const ln = this.linesSql(head);
        const lineRows = await db.$queryRaw `
      WITH ln AS (${ln})
      SELECT ln.line_id, ln.line_no, ln.item_id, ln.factor, ln.grn_line_id, ln.grn_id,
             ln.grn_year::text AS grn_year, g.grn_refno,
             i.item_name_en AS item_name, COALESCE(i.item_barcode_sticker, false) AS ticked,
             ln.typed_labels, ln.own_unit_id,
             u.iuc_id AS def_unit_id, COALESCE(u.factor, 1) AS def_factor
        FROM ln
        JOIN inventory.item_master i ON i.item_id = ln.item_id
        LEFT JOIN purchase.pur_grn g ON g.grn_id = ln.grn_id AND g.grn_acc_year = ln.grn_year
        LEFT JOIN LATERAL (
              SELECT c.iuc_id,
                     COALESCE(NULLIF(c.iuc_to_base_factor, 0), 1) AS factor
                FROM inventory.item_unit_conversion c
               WHERE c.iuc_item_id = i.item_id
                 AND CASE WHEN ln.own_unit_id IS NULL THEN c.iuc_is_deleted = false
                          ELSE c.iuc_id = ln.own_unit_id END
               ORDER BY c.iuc_is_default_unit DESC, c.iuc_is_base_unit DESC, c.iuc_unit_slno
               LIMIT 1) u ON true
       ORDER BY ln.line_no, ln.line_id`;
        const make = head.docType === 'STOCK_CONVERSION';
        const allocRows = make
            ? await db.$queryRaw `
          SELECT x.scvi_id AS line_id, x.scvi_lot_id AS lot_id, x.scvi_qty AS qty,
                 1 AS row_no, x.scvi_stickers::int AS labels
            FROM stock.stock_conversion_item x
           WHERE x.scvi_conversion_id = ${head.docId}::uuid
             AND x.scvi_acc_year = ${head.accYear}::char(9)
             AND x.scvi_is_deleted = false
             AND x.scvi_stickers > 0
             AND x.scvi_lot_id IS NOT NULL`
            : await db.$queryRaw `
      WITH ln AS (${ln})
      SELECT ln.line_id, a.pia_lot_id AS lot_id, SUM(a.pia_qty + a.pia_free_qty) AS qty,
             MIN(a.pia_row_no)::int AS row_no
        FROM ln
        JOIN purchase.pur_item_alloc a
          ON a.pia_doc_type = ln.alloc_type
         AND a.pia_line_id = ln.alloc_line_id
         AND a.pia_acc_year = ln.alloc_year
         AND a.pia_is_deleted = false
       WHERE a.pia_bucket = 'SALEABLE'
         AND a.pia_lot_id IS NOT NULL
       GROUP BY ln.line_id, a.pia_lot_id`;
        const makeFacts = make
            ? await this.readMakeFacts(db, head)
            : new Map();
        const jobRows = await db.$queryRaw `
      SELECT l.lbjl_item_id AS item_id, l.lbjl_lot_id AS lot_id,
             COALESCE(SUM(l.lbjl_labels) FILTER (
               WHERE j.lbj_kind = 'PRINT' AND l.lbjl_reprint_of_line_id IS NULL), 0)::int AS printed,
             COALESCE(SUM(l.lbjl_labels) FILTER (
               WHERE j.lbj_kind = 'REPRINT' OR l.lbjl_reprint_of_line_id IS NOT NULL), 0)::int AS reprinted
        FROM inventory.label_job j
        JOIN inventory.label_job_line l
          ON l.lbjl_job_id = j.lbj_id AND l.lbjl_acc_year = j.lbj_acc_year
       WHERE j.lbj_src_doc_id = ${head.docId}::uuid
         AND j.lbj_src_acc_year = ${head.accYear}::char(9)
         AND j.lbj_src_doc_type = ${head.docType}
         AND j.lbj_status <> 'FAILED'
         AND l.lbjl_lot_id IS NOT NULL
       GROUP BY l.lbjl_item_id, l.lbjl_lot_id`;
        const lines = lineRows.map((row) => ({
            lineId: row.line_id,
            lineNo: Number(row.line_no),
            itemId: row.item_id,
            itemName: row.item_name,
            ticked: row.ticked === true || row.typed_labels === true,
            factor: new client_1.Prisma.Decimal(row.factor),
            defUnitId: row.own_unit_id ?? row.def_unit_id,
            defFactor: new client_1.Prisma.Decimal(row.def_factor),
            grnLineId: row.grn_line_id,
            grnId: row.grn_id,
            grnYear: row.grn_year,
            grnRefno: row.grn_refno,
            ...(makeFacts.has(row.line_id) ? { make: makeFacts.get(row.line_id) } : {}),
        }));
        const carries = head.docType === 'PURCHASE_BILL' && lines.some((line) => line.grnLineId)
            ? await this.readCarries(db, head, ln)
            : [];
        const entries = foldDocCounts({
            lines,
            allocs: allocRows.map((row) => ({
                lineId: row.line_id,
                lotId: row.lot_id,
                qty: new client_1.Prisma.Decimal(row.qty),
                rowNo: Number(row.row_no ?? 0),
                ...(row.labels !== undefined && row.labels !== null ? { labels: Number(row.labels) } : {}),
            })),
            jobs: jobRows.map((row) => ({
                itemId: row.item_id,
                lotId: row.lot_id,
                printed: Number(row.printed),
                reprinted: Number(row.reprinted),
            })),
            carries,
        });
        return { lines, entries, carries };
    }
    async readCarries(db, head, ln) {
        const rows = await db.$queryRaw `
      WITH ln AS (${ln}),
      from_bills AS (
        SELECT DISTINCT ln.item_id, x.pi_id AS from_id, x.pi_acc_year AS from_year, x.pi_refno AS from_refno
          FROM ln
          JOIN purchase.pur_invoice_item xl
            ON xl.pii_src_doc_type = 'GRN'
           AND xl.pii_src_item_id = ln.grn_line_id
           AND xl.pii_src_doc_year = ln.grn_year
           AND xl.pii_src_item_id IS NOT NULL
           AND xl.pii_is_deleted = false
           AND xl.pii_item_id = ln.item_id
          JOIN purchase.pur_invoice x
            ON x.pi_id = xl.pii_pi_id
           AND x.pi_acc_year = xl.pii_acc_year
           AND x.pi_status = 'CANCELLED'
         WHERE ln.grn_line_id IS NOT NULL
           AND x.pi_id <> ${head.docId}::uuid
      )
      SELECT f.from_id, f.from_year::text AS from_year, f.from_refno,
             l.lbjl_item_id AS item_id, l.lbjl_lot_id AS lot_id, SUM(l.lbjl_labels)::int AS labels
        FROM from_bills f
        JOIN inventory.label_job j
          ON j.lbj_src_doc_id = f.from_id
         AND j.lbj_src_acc_year = f.from_year
         AND j.lbj_src_doc_type = 'PURCHASE_BILL'
        JOIN inventory.label_job_line l
          ON l.lbjl_job_id = j.lbj_id
         AND l.lbjl_acc_year = j.lbj_acc_year
         AND l.lbjl_item_id = f.item_id
       WHERE j.lbj_kind = 'PRINT'
         AND j.lbj_status <> 'FAILED'
         AND l.lbjl_reprint_of_line_id IS NULL
         AND l.lbjl_lot_id IS NOT NULL
       GROUP BY f.from_id, f.from_year, f.from_refno, l.lbjl_item_id, l.lbjl_lot_id`;
        return rows.map((row) => ({
            fromId: row.from_id,
            fromYear: row.from_year,
            fromRefno: row.from_refno,
            itemId: row.item_id,
            lotId: row.lot_id,
            labels: Number(row.labels),
        }));
    }
    async readMakeFacts(db, head) {
        const rows = await db.$queryRaw `
      SELECT x.scvi_id AS line_id, h.scv_doc_date::text AS packed_on,
             x.scvi_expiry_date::text AS use_by, NULLIF(btrim(x.scvi_batch_no), '') AS batch_no,
             COALESCE(r.lines, 0)::int AS recipe_lines, r.qty, r.uqc, r.unit_name
        FROM stock.stock_conversion_item x
        JOIN stock.stock_conversion h
          ON h.scv_id = x.scvi_conversion_id AND h.scv_acc_year = x.scvi_acc_year
        LEFT JOIN LATERAL (
              SELECT count(DISTINCT u.scvu_recipe_line_no) AS lines,
                     (array_agg(u.scvu_qty_per_1 ORDER BY u.scvu_recipe_line_no, u.scvu_choice_no))[1] AS qty,
                     (array_agg(m.unit_uqc ORDER BY u.scvu_recipe_line_no, u.scvu_choice_no))[1] AS uqc,
                     (array_agg(m.unit_name ORDER BY u.scvu_recipe_line_no, u.scvu_choice_no))[1] AS unit_name
                FROM stock.stock_conversion_use u
                JOIN inventory.item_master n ON n.item_id = u.scvu_input_item_id
                LEFT JOIN inventory.item_unit_master m ON m.unit_id = n.item_base_unit_id
               WHERE u.scvu_conversion_id = x.scvi_conversion_id
                 AND u.scvu_acc_year = x.scvi_acc_year
                 AND u.scvu_item_line_no = x.scvi_line_no
                 AND u.scvu_is_deleted = false) r ON true
       WHERE x.scvi_conversion_id = ${head.docId}::uuid
         AND x.scvi_acc_year = ${head.accYear}::char(9)
         AND x.scvi_is_deleted = false`;
        return new Map(rows.map((row) => [
            row.line_id,
            {
                packedOn: (0, sticker_rules_1.isoDay)(row.packed_on),
                useBy: (0, sticker_rules_1.isoDay)(row.use_by),
                batchNo: row.batch_no ?? null,
                recipe: (0, sticker_pack_label_1.recipeOf)(Number(row.recipe_lines ?? 0), row.qty, row.uqc, row.unit_name),
            },
        ]));
    }
    async docLineFacts(source) {
        if (!source || asStickerDocType(source.docType) !== 'STOCK_CONVERSION') {
            return new Map();
        }
        return this.readMakeFacts(this.prisma, source);
    }
    linesSql(head) {
        if (head.docType === 'STOCK_CONVERSION') {
            return client_1.Prisma.sql `
        SELECT x.scvi_id AS line_id, x.scvi_line_no AS line_no, x.scvi_item_id AS item_id,
               1::numeric AS factor,
               x.scvi_uom_id AS own_unit_id,
               (x.scvi_stickers > 0) AS typed_labels,
               NULL::text AS alloc_type,
               NULL::uuid AS alloc_line_id,
               NULL::character(9) AS alloc_year,
               NULL::uuid AS grn_line_id,
               NULL::uuid AS grn_id,
               NULL::character(9) AS grn_year
          FROM stock.stock_conversion_item x
         WHERE x.scvi_conversion_id = ${head.docId}::uuid
           AND x.scvi_acc_year = ${head.accYear}::char(9)
           AND x.scvi_is_deleted = false`;
        }
        if (head.docType === 'PURCHASE_BILL') {
            return client_1.Prisma.sql `
        SELECT l.pii_id AS line_id, l.pii_line_no AS line_no, l.pii_item_id AS item_id,
               COALESCE(NULLIF(l.pii_to_base_factor, 0), 1) AS factor,
               NULL::uuid AS own_unit_id,
               false AS typed_labels,
               CASE WHEN l.pii_src_doc_type = 'GRN' THEN 'GRN' ELSE 'PURCHASE_BILL' END AS alloc_type,
               CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id ELSE l.pii_id END AS alloc_line_id,
               CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year ELSE l.pii_acc_year END AS alloc_year,
               CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id END AS grn_line_id,
               CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_id END AS grn_id,
               CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year END AS grn_year
          FROM purchase.pur_invoice_item l
         WHERE l.pii_pi_id = ${head.docId}::uuid
           AND l.pii_acc_year = ${head.accYear}::char(9)
           AND l.pii_is_deleted = false`;
        }
        return client_1.Prisma.sql `
      SELECT l.psri_id AS line_id, l.psri_line_no AS line_no, l.psri_item_id AS item_id,
             COALESCE(NULLIF(l.psri_to_base_factor, 0), 1) AS factor,
             NULL::uuid AS own_unit_id,
             false AS typed_labels,
             'SHORTAGE_RECEIPT'::text AS alloc_type,
             l.psri_id AS alloc_line_id,
             l.psri_acc_year AS alloc_year,
             NULL::uuid AS grn_line_id,
             NULL::uuid AS grn_id,
             NULL::character(9) AS grn_year
        FROM purchase.pur_shortage_receipt_item l
       WHERE l.psri_psr_id = ${head.docId}::uuid
         AND l.psri_acc_year = ${head.accYear}::char(9)
         AND l.psri_is_deleted = false`;
    }
    fromGrns(lines) {
        const seen = new Map();
        for (const line of lines) {
            if (line.grnId && line.grnYear && !seen.has(`${line.grnId}|${line.grnYear}`)) {
                seen.set(`${line.grnId}|${line.grnYear}`, {
                    grnId: line.grnId,
                    accYear: line.grnYear,
                    refno: line.grnRefno,
                });
            }
        }
        return [...seen.values()].sort((left, right) => (left.refno ?? '').localeCompare(right.refno ?? ''));
    }
    async jobsOf(head) {
        const rows = await this.prisma.$queryRaw `
      SELECT j.lbj_id, j.lbj_refno, j.lbj_acc_year::text AS lbj_acc_year, j.lbj_label_count,
             j.lbj_kind, j.lbj_status, j.lbj_printed_on,
             (j.lbj_kind = 'REPRINT' OR EXISTS (
                SELECT 1 FROM inventory.label_job_line l
                 WHERE l.lbjl_job_id = j.lbj_id AND l.lbjl_acc_year = j.lbj_acc_year
                   AND l.lbjl_reprint_of_line_id IS NOT NULL)) AS reprint
        FROM inventory.label_job j
       WHERE j.lbj_src_doc_id = ${head.docId}::uuid
         AND j.lbj_src_acc_year = ${head.accYear}::char(9)
         AND j.lbj_src_doc_type = ${head.docType}
       ORDER BY j.lbj_printed_on, j.lbj_id`;
        return rows.map((row) => ({
            jobId: row.lbj_id,
            jobNo: row.lbj_refno,
            accYear: row.lbj_acc_year,
            labels: Number(row.lbj_label_count),
            kind: row.lbj_kind,
            reprint: row.reprint === true,
            status: row.lbj_status,
            printedOn: (0, sticker_rules_1.istDateTimeText)(row.lbj_printed_on),
        }));
    }
    async afterPost(companyId, branchId, deviceId) {
        const [row] = await this.prisma.$queryRaw `
      SELECT out_effective_value AS value
        FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid,
                                              ${deviceId}::uuid, NULL::uuid)
       WHERE out_asd_key = ${exports.STICKER_AFTER_POST_SETTING}`;
        const value = (row?.value ?? '').trim().toUpperCase();
        return exports.STICKER_AFTER_POST_VALUES.includes(value)
            ? value
            : 'ASK';
    }
    async docLabelFacts(source) {
        const docType = asStickerDocType(source.docType);
        if (!docType) {
            return { docDate: null, supplierCode: null };
        }
        const [row] = docType === 'STOCK_CONVERSION'
            ? await this.prisma.$queryRaw `
            SELECT h.scv_doc_date::text AS d, NULL::text AS short
              FROM stock.stock_conversion h
             WHERE h.scv_id = ${source.docId}::uuid AND h.scv_acc_year = ${source.accYear}::char(9)`
            : docType === 'PURCHASE_BILL'
                ? await this.prisma.$queryRaw `
            SELECT p.pi_doc_date::text AS d, NULLIF(btrim(s.sup_short), '') AS short
              FROM purchase.pur_invoice p
              LEFT JOIN purchase.suppliers s ON s.sup_id = p.pi_supplier_id
             WHERE p.pi_id = ${source.docId}::uuid AND p.pi_acc_year = ${source.accYear}::char(9)`
                : await this.prisma.$queryRaw `
            SELECT r.psr_doc_date::text AS d, NULLIF(btrim(s.sup_short), '') AS short
              FROM purchase.pur_shortage_receipt r
              LEFT JOIN purchase.suppliers s ON s.sup_id = r.psr_supplier_id
             WHERE r.psr_id = ${source.docId}::uuid AND r.psr_acc_year = ${source.accYear}::char(9)`;
        return { docDate: (0, sticker_rules_1.dmyText)(row?.d ?? null), supplierCode: row?.short ?? null };
    }
};
exports.StickerDocSourceService = StickerDocSourceService;
exports.StickerDocSourceService = StickerDocSourceService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        sticker_lines_service_1.StickerLinesService])
], StickerDocSourceService);
function docLineFactsOf(lines) {
    return new Map(lines
        .filter((line) => line.make)
        .map((line) => [line.lineId, line.make]));
}
function docFactsInput(facts) {
    return facts
        ? { docFacts: { mfgDate: facts.packedOn, expiryDate: facts.useBy, batchNo: facts.batchNo } }
        : {};
}
//# sourceMappingURL=sticker-doc-source.service.js.map