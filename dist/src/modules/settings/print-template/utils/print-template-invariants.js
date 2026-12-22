"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.collectTemplateInvariantErrors = collectTemplateInvariantErrors;
exports.collectVersionInvariantErrors = collectVersionInvariantErrors;
exports.hasLabelSheet = hasLabelSheet;
exports.collectLabelSheetErrors = collectLabelSheetErrors;
exports.collectLabelBodyErrors = collectLabelBodyErrors;
exports.collectDatasetInvariantErrors = collectDatasetInvariantErrors;
exports.collectDatasetSetInvariantErrors = collectDatasetSetInvariantErrors;
const print_template_error_codes_1 = require("../types/print-template-error-codes");
const print_template_constants_1 = require("../print-template.constants");
const print_template_sql_guards_1 = require("./print-template-sql-guards");
const at = (path, field) => (path ? `${path}.${field}` : field);
function checkTemplateCodeShape(template, errors) {
    if (!print_template_constants_1.PTL_CODE_PATTERN.test(template.ptlCode)) {
        errors.push({
            field: 'ptlCode',
            code: print_template_error_codes_1.PrintTemplateErrorCode.CODE_INVALID,
            message: 'ptlCode may contain only letters, digits, underscore and hyphen',
        });
    }
}
function checkTemplateNotOwnFork(template, errors) {
    if (template.ptlForkedFromId !== null && template.ptlForkedFromId === template.ptlId) {
        errors.push({
            field: 'ptlForkedFromId',
            code: print_template_error_codes_1.PrintTemplateErrorCode.OWN_FORK,
            message: 'A template cannot be forked from itself',
        });
    }
}
function checkTemplateForkPair(template, errors) {
    const hasId = template.ptlForkedFromId !== null;
    const hasRev = template.ptlForkedFromRev !== null;
    if (hasId !== hasRev) {
        errors.push({
            field: hasId ? 'ptlForkedFromRev' : 'ptlForkedFromId',
            code: print_template_error_codes_1.PrintTemplateErrorCode.FORK_PAIR,
            message: 'ptlForkedFromId and ptlForkedFromRev are a pair — send both to record where a clone ' +
                'came from, or neither',
        });
    }
}
function checkTemplateSortOrder(template, errors) {
    if (!Number.isInteger(template.ptlSortOrder) || template.ptlSortOrder < 0) {
        errors.push({
            field: 'ptlSortOrder',
            code: print_template_error_codes_1.PrintTemplateErrorCode.SORT_ORDER_INVALID,
            message: 'ptlSortOrder must be 0 or more',
        });
    }
}
function collectTemplateInvariantErrors(template) {
    const errors = [];
    checkTemplateCodeShape(template, errors);
    checkTemplateNotOwnFork(template, errors);
    checkTemplateForkPair(template, errors);
    checkTemplateSortOrder(template, errors);
    return errors;
}
function checkVersionStatus(version, path, errors) {
    if (!print_template_constants_1.PTV_STATUSES.includes(version.ptvStatus)) {
        errors.push({
            field: at(path, 'ptvStatus'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.STATUS_INVALID,
            message: `ptvStatus must be one of ${print_template_constants_1.PTV_STATUSES.join(', ')}`,
        });
    }
}
function checkVersionEngine(version, path, errors) {
    if (!print_template_constants_1.PTV_ENGINES.includes(version.ptvEngine)) {
        errors.push({
            field: at(path, 'ptvEngine'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.ENGINE_INVALID,
            message: `ptvEngine must be one of ${print_template_constants_1.PTV_ENGINES.join(', ')}`,
        });
    }
}
function checkVersionBody(version, path, errors) {
    const length = version.ptvBody.length;
    if (length < print_template_constants_1.PTV_BODY_MIN_LENGTH || length > print_template_constants_1.PTV_BODY_MAX_LENGTH) {
        errors.push({
            field: at(path, 'ptvBody'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.BODY_SIZE,
            message: `ptvBody must be between ${print_template_constants_1.PTV_BODY_MIN_LENGTH} and ${print_template_constants_1.PTV_BODY_MAX_LENGTH} characters`,
        });
        return;
    }
    if (version.ptvEngine !== print_template_constants_1.PTV_JSON_ENGINE) {
        return;
    }
    let parsed;
    try {
        parsed = JSON.parse(version.ptvBody);
    }
    catch {
        errors.push({
            field: at(path, 'ptvBody'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.BODY_NOT_JSON_OBJECT,
            message: `ptvBody must be a JSON object when ptvEngine is ${print_template_constants_1.PTV_JSON_ENGINE} — it did not parse as JSON`,
        });
        return;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        errors.push({
            field: at(path, 'ptvBody'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.BODY_NOT_JSON_OBJECT,
            message: `ptvBody must be a JSON OBJECT when ptvEngine is ${print_template_constants_1.PTV_JSON_ENGINE} — an array, a number or null will not do`,
        });
    }
}
function checkVersionRevNo(version, path, errors) {
    if (!Number.isInteger(version.ptvRevNo) || version.ptvRevNo <= 0) {
        errors.push({
            field: at(path, 'ptvRevNo'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.REV_NO_INVALID,
            message: 'ptvRevNo must be a positive integer',
        });
    }
}
function checkVersionOrientation(version, path, errors) {
    if (!print_template_constants_1.PTV_ORIENTATIONS.includes(version.ptvOrientation)) {
        errors.push({
            field: at(path, 'ptvOrientation'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.ORIENTATION_INVALID,
            message: `ptvOrientation must be one of ${print_template_constants_1.PTV_ORIENTATIONS.join(', ')}`,
        });
    }
}
function checkVersionGeometry(version, path, errors) {
    if (version.ptvWidthMm !== null && !(version.ptvWidthMm > 0)) {
        errors.push({
            field: at(path, 'ptvWidthMm'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.PAPER_SIZE_INVALID,
            message: 'ptvWidthMm must be greater than 0, or null to take it from the paper',
        });
    }
    if (version.ptvHeightMm !== null && !(version.ptvHeightMm > 0)) {
        errors.push({
            field: at(path, 'ptvHeightMm'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.PAPER_SIZE_INVALID,
            message: 'ptvHeightMm must be greater than 0, or null to take it from the paper',
        });
    }
    const margins = [
        ['ptvMarginTopMm', version.ptvMarginTopMm],
        ['ptvMarginBottomMm', version.ptvMarginBottomMm],
        ['ptvMarginLeftMm', version.ptvMarginLeftMm],
        ['ptvMarginRightMm', version.ptvMarginRightMm],
    ];
    for (const [field, value] of margins) {
        if (!(value >= 0)) {
            errors.push({
                field: at(path, field),
                code: print_template_error_codes_1.PrintTemplateErrorCode.MARGIN_INVALID,
                message: `${field} must be 0 or more`,
            });
        }
    }
    if (version.ptvColumns !== null &&
        (!Number.isInteger(version.ptvColumns) ||
            version.ptvColumns < print_template_constants_1.PTV_COLUMNS_MIN ||
            version.ptvColumns > print_template_constants_1.PTV_COLUMNS_MAX)) {
        errors.push({
            field: at(path, 'ptvColumns'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.COLUMNS_INVALID,
            message: `ptvColumns must be between ${print_template_constants_1.PTV_COLUMNS_MIN} and ${print_template_constants_1.PTV_COLUMNS_MAX}, or null for a ` +
                'page engine where characters per line mean nothing',
        });
    }
}
function checkVersionPublished(version, path, errors) {
    if (version.ptvStatus === 'PUBLISHED' && !version.ptvApprovedBy) {
        errors.push({
            field: at(path, 'ptvApprovedBy'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.APPROVER_REQUIRED,
            message: 'A PUBLISHED version must name its approver in ptvApprovedBy',
        });
    }
}
function checkVersionLang(version, path, errors) {
    if (!print_template_constants_1.PTV_LANG_PATTERN.test(version.ptvLang)) {
        errors.push({
            field: at(path, 'ptvLang'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.LANG_INVALID,
            message: 'ptvLang must look like "en" or "en-IN" — two lower-case letters, optional -REGION',
        });
    }
}
function checkVersionParams(version, path, errors) {
    const params = version.ptvParams;
    if (params === null || params === undefined) {
        return;
    }
    if (!Array.isArray(params)) {
        errors.push({
            field: at(path, 'ptvParams'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.PARAMS_NOT_ARRAY,
            message: 'ptvParams must be a JSON array of prompt declarations, or null',
        });
        return;
    }
    const seen = new Map();
    params.forEach((entry, index) => {
        const field = at(path, `ptvParams[${index}]`);
        if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
            errors.push({
                field,
                code: print_template_error_codes_1.PrintTemplateErrorCode.PARAM_NOT_OBJECT,
                message: 'Each ptvParams entry must be an object',
            });
            return;
        }
        const record = entry;
        const name = record.name;
        if (typeof name !== 'string' || !print_template_constants_1.PTV_PARAM_NAME_PATTERN.test(name)) {
            errors.push({
                field: `${field}.name`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.PARAM_NAME_INVALID,
                message: 'name must be lower snake case, starting with a letter — it is what :name binds',
            });
        }
        else {
            const first = seen.get(name);
            if (first !== undefined) {
                errors.push({
                    field: `${field}.name`,
                    code: print_template_error_codes_1.PrintTemplateErrorCode.PARAM_NAME_TAKEN,
                    message: `Prompts ${first + 1} and ${index + 1} both declare "${name}"`,
                });
            }
            seen.set(name, index);
        }
        if (record.type !== undefined &&
            (typeof record.type !== 'string' ||
                !print_template_constants_1.PTV_PARAM_TYPES.includes(record.type))) {
            errors.push({
                field: `${field}.type`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.PARAM_TYPE_INVALID,
                message: `type must be one of ${print_template_constants_1.PTV_PARAM_TYPES.join(', ')}`,
            });
        }
        if (record.required !== undefined && typeof record.required !== 'boolean') {
            errors.push({
                field: `${field}.required`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.PARAM_REQUIRED_INVALID,
                message: 'required must be true or false',
            });
        }
        if (record.label !== undefined && typeof record.label !== 'string') {
            errors.push({
                field: `${field}.label`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.PARAM_LABEL_INVALID,
                message: 'label must be a string',
            });
        }
    });
}
function collectVersionInvariantErrors(version, path = '') {
    const errors = [];
    checkVersionStatus(version, path, errors);
    checkVersionEngine(version, path, errors);
    checkVersionBody(version, path, errors);
    checkVersionRevNo(version, path, errors);
    checkVersionOrientation(version, path, errors);
    checkVersionGeometry(version, path, errors);
    checkVersionPublished(version, path, errors);
    checkVersionLang(version, path, errors);
    checkVersionParams(version, path, errors);
    return errors;
}
const SHEET_CORE_KEYS = [
    'ptvLabelWidthMm',
    'ptvLabelHeightMm',
    'ptvLabelAcross',
    'ptvLabelDown',
    'ptvLabelDpi',
];
function hasLabelSheet(sheet) {
    return SHEET_CORE_KEYS.some((key) => sheet[key] !== null);
}
function collectLabelSheetErrors(version, isLabelPurpose, path = '') {
    const errors = [];
    const where = path ? `${path}: ` : '';
    if (!isLabelPurpose) {
        const carried = SHEET_CORE_KEYS.find((key) => version[key] !== null) ??
            (version.ptvLabelGapXMm !== 0
                ? 'ptvLabelGapXMm'
                : version.ptvLabelGapYMm !== 0
                    ? 'ptvLabelGapYMm'
                    : version.ptvLabelRotate !== 0
                        ? 'ptvLabelRotate'
                        : null);
        if (carried) {
            errors.push({
                field: carried,
                code: print_template_error_codes_1.PrintTemplateErrorCode.LABEL_SHEET_NOT_LABEL,
                message: `${where}only Item, Pack and Shelf label designs take a label sheet — clear ${carried}, ` +
                    'or give the template a label purpose',
            });
        }
        return errors;
    }
    const missing = SHEET_CORE_KEYS.filter((key) => version[key] === null);
    if (missing.length > 0) {
        errors.push({
            field: missing[0],
            code: print_template_error_codes_1.PrintTemplateErrorCode.LABEL_SHEET_REQUIRED,
            message: `${where}a label design needs its label size, labels across and down, and dpi (missing: ${missing.join(', ')})`,
        });
    }
    const invalid = (field, message) => {
        errors.push({ field, code: print_template_error_codes_1.PrintTemplateErrorCode.LABEL_SHEET_INVALID, message: `${where}${message}` });
    };
    for (const key of ['ptvLabelWidthMm', 'ptvLabelHeightMm']) {
        const value = version[key];
        if (value !== null && !(value > 0 && value <= print_template_constants_1.PTV_LABEL_SIZE_MAX_MM)) {
            invalid(key, `${key} must be more than 0 and at most ${print_template_constants_1.PTV_LABEL_SIZE_MAX_MM} mm`);
        }
    }
    const across = version.ptvLabelAcross;
    if (across !== null && !(Number.isInteger(across) && across >= print_template_constants_1.PTV_LABEL_ACROSS_MIN && across <= print_template_constants_1.PTV_LABEL_ACROSS_MAX)) {
        invalid('ptvLabelAcross', `ptvLabelAcross must be ${print_template_constants_1.PTV_LABEL_ACROSS_MIN} to ${print_template_constants_1.PTV_LABEL_ACROSS_MAX}`);
    }
    const down = version.ptvLabelDown;
    if (down !== null && !(Number.isInteger(down) && down >= print_template_constants_1.PTV_LABEL_DOWN_MIN && down <= print_template_constants_1.PTV_LABEL_DOWN_MAX)) {
        invalid('ptvLabelDown', `ptvLabelDown must be ${print_template_constants_1.PTV_LABEL_DOWN_MIN} to ${print_template_constants_1.PTV_LABEL_DOWN_MAX} (1 = a roll)`);
    }
    for (const key of ['ptvLabelGapXMm', 'ptvLabelGapYMm']) {
        const value = version[key];
        if (!(value >= 0 && value <= print_template_constants_1.PTV_LABEL_GAP_MAX_MM)) {
            invalid(key, `${key} must be 0 or more (at most ${print_template_constants_1.PTV_LABEL_GAP_MAX_MM} mm)`);
        }
    }
    if (!print_template_constants_1.PTV_LABEL_ROTATES.includes(version.ptvLabelRotate)) {
        invalid('ptvLabelRotate', `ptvLabelRotate must be one of ${print_template_constants_1.PTV_LABEL_ROTATES.join(', ')}`);
    }
    const dpi = version.ptvLabelDpi;
    if (dpi !== null && !print_template_constants_1.PTV_LABEL_DPIS.includes(dpi)) {
        invalid('ptvLabelDpi', `ptvLabelDpi must be one of ${print_template_constants_1.PTV_LABEL_DPIS.join(', ')}`);
    }
    if (!print_template_constants_1.PTV_LABEL_PAPER_CODES.includes(version.ptvPaperCode.trim().toUpperCase())) {
        invalid('ptvPaperCode', `a label design prints on ${print_template_constants_1.PTV_LABEL_PAPER_CODES.join(' (a roll) or ')} (a sheet), not ${version.ptvPaperCode}`);
    }
    if (version.ptvEngine !== print_template_constants_1.PTV_JSON_ENGINE) {
        invalid('ptvEngine', `a label design uses the ${print_template_constants_1.PTV_JSON_ENGINE} engine, not ${version.ptvEngine}`);
    }
    return errors;
}
function collectLabelBodyErrors(body, datasets, path = '') {
    const where = path ? `${path}: ` : '';
    const refuse = (why) => [
        {
            field: 'ptvBody',
            code: print_template_error_codes_1.PrintTemplateErrorCode.LABEL_BODY_INVALID,
            message: `${where}a label design must have one band: either a Report header reading the label fields ` +
                `(a MASTER dataset from the ${print_template_constants_1.PTD_LABEL_PROVIDER_CODE} provider), or, with an SQL dataset, ` +
                `a Report header or a Detail band over that SQL dataset — ${why}`,
        },
    ];
    let parsed;
    try {
        parsed = JSON.parse(body);
    }
    catch {
        return refuse('the body is not JSON');
    }
    const bands = parsed?.bands;
    if (!Array.isArray(bands) || bands.length !== 1) {
        return refuse(`it has ${Array.isArray(bands) ? bands.length : 0} bands`);
    }
    const hasSql = datasets.some((dataset) => dataset.ptdSourceKind === 'SQL');
    const band = bands[0];
    const bandDataset = band && band.dataset !== undefined && band.dataset !== null && band.dataset !== ''
        ? band.dataset
        : null;
    if (band && band.type === 'DETAIL' && hasSql) {
        if (bandDataset === null) {
            return refuse('its Detail band names no dataset');
        }
        const named = datasets.find((dataset) => dataset.ptdName === bandDataset);
        if (!named) {
            return refuse(`its Detail band repeats over '${String(bandDataset)}', which this revision has no dataset of`);
        }
        if (named.ptdSourceKind !== 'SQL') {
            return refuse(`its Detail band repeats over '${String(bandDataset)}', which is not an SQL dataset`);
        }
        return [];
    }
    if (!band || band.type !== 'REPORT_HEADER') {
        return refuse(`its band is ${String(band?.type ?? 'of no type')}`);
    }
    if (bandDataset !== null) {
        return refuse('the band must not repeat over a dataset');
    }
    const readsLabel = datasets.some((dataset) => dataset.ptdRole === 'MASTER' &&
        dataset.ptdSourceKind === 'PROVIDER' &&
        (dataset.ptdProviderCode ?? '').toLowerCase() === print_template_constants_1.PTD_LABEL_PROVIDER_CODE);
    if (!readsLabel && !hasSql) {
        return refuse(`no MASTER dataset reads the ${print_template_constants_1.PTD_LABEL_PROVIDER_CODE} provider, and no dataset is SQL`);
    }
    return [];
}
function checkDatasetRole(dataset, path, errors) {
    if (!print_template_constants_1.PTD_ROLES.includes(dataset.ptdRole)) {
        errors.push({
            field: at(path, 'ptdRole'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_ROLE_INVALID,
            message: `ptdRole must be one of ${print_template_constants_1.PTD_ROLES.join(', ')}`,
        });
    }
}
function checkDatasetSourceKind(dataset, path, errors) {
    if (!print_template_constants_1.PTD_SOURCE_KINDS.includes(dataset.ptdSourceKind)) {
        errors.push({
            field: at(path, 'ptdSourceKind'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_SOURCE_KIND_INVALID,
            message: `ptdSourceKind must be one of ${print_template_constants_1.PTD_SOURCE_KINDS.join(', ')}`,
        });
    }
}
function checkDatasetSourceBiconditional(dataset, path, errors) {
    const isProvider = dataset.ptdSourceKind === 'PROVIDER';
    const isSql = dataset.ptdSourceKind === 'SQL';
    if (isProvider !== (dataset.ptdProviderCode !== null)) {
        errors.push({
            field: at(path, 'ptdProviderCode'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_SOURCE_MISMATCH,
            message: isProvider
                ? 'A PROVIDER dataset must name ptdProviderCode'
                : 'ptdProviderCode belongs to a PROVIDER dataset — clear it or set ptdSourceKind to PROVIDER',
        });
    }
    if (isSql !== (dataset.ptdSql !== null)) {
        errors.push({
            field: at(path, 'ptdSql'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_SOURCE_MISMATCH,
            message: isSql
                ? 'A SQL dataset must carry ptdSql'
                : 'ptdSql belongs to a SQL dataset — clear it or set ptdSourceKind to SQL',
        });
    }
}
function checkDatasetMasterIsZero(dataset, path, errors) {
    const isMaster = dataset.ptdRole === 'MASTER';
    const isZero = dataset.ptdDatasetNo === print_template_constants_1.PTD_MASTER_DATASET_NO;
    if (isMaster !== isZero) {
        errors.push({
            field: at(path, 'ptdDatasetNo'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_MASTER_NUMBER,
            message: isMaster
                ? `The MASTER dataset must be number ${print_template_constants_1.PTD_MASTER_DATASET_NO}`
                : `Dataset number ${print_template_constants_1.PTD_MASTER_DATASET_NO} is reserved for the MASTER — number a DETAIL from 1`,
        });
    }
}
function checkDatasetNoRange(dataset, path, errors) {
    if (!Number.isInteger(dataset.ptdDatasetNo) ||
        dataset.ptdDatasetNo < print_template_constants_1.PTD_DATASET_NO_MIN ||
        dataset.ptdDatasetNo > print_template_constants_1.PTD_DATASET_NO_MAX) {
        errors.push({
            field: at(path, 'ptdDatasetNo'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_NO_INVALID,
            message: `ptdDatasetNo must be between ${print_template_constants_1.PTD_DATASET_NO_MIN} and ${print_template_constants_1.PTD_DATASET_NO_MAX}`,
        });
    }
}
function checkDatasetNameShape(dataset, path, errors) {
    if (!print_template_constants_1.PTD_NAME_PATTERN.test(dataset.ptdName)) {
        errors.push({
            field: at(path, 'ptdName'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_NAME_INVALID,
            message: 'ptdName must be lower snake case, starting with a letter — "items", "bill_header"',
        });
    }
}
function checkDatasetProviderShape(dataset, path, errors) {
    if (dataset.ptdProviderCode !== null && !print_template_constants_1.PTD_PROVIDER_PATTERN.test(dataset.ptdProviderCode)) {
        errors.push({
            field: at(path, 'ptdProviderCode'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_PROVIDER_INVALID,
            message: 'ptdProviderCode must be dotted lower snake case — "sales.bill.tax_summary"',
        });
    }
}
function checkDatasetParent(dataset, path, errors) {
    if (dataset.ptdParentNo === null) {
        return;
    }
    if (dataset.ptdParentNo === dataset.ptdDatasetNo) {
        errors.push({
            field: at(path, 'ptdParentNo'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_OWN_PARENT,
            message: 'A dataset cannot be its own parent',
        });
    }
    if (dataset.ptdRole === 'MASTER') {
        errors.push({
            field: at(path, 'ptdParentNo'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_MASTER_HAS_PARENT,
            message: 'The MASTER dataset is the header context and has no parent',
        });
    }
}
function checkDatasetLinkFields(dataset, path, errors) {
    const hasParent = dataset.ptdParentNo !== null;
    const hasLink = dataset.ptdLinkFields !== null;
    if (hasParent !== hasLink) {
        errors.push({
            field: hasParent ? at(path, 'ptdLinkFields') : at(path, 'ptdParentNo'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_LINK_PAIR,
            message: 'ptdParentNo and ptdLinkFields are a pair — a nested dataset must say WHICH dataset it ' +
                'hangs off and HOW the rows match',
        });
    }
    if (dataset.ptdLinkFields !== null && !print_template_constants_1.PTD_LINK_FIELDS_PATTERN.test(dataset.ptdLinkFields)) {
        errors.push({
            field: at(path, 'ptdLinkFields'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_LINK_FIELDS_INVALID,
            message: 'ptdLinkFields must be parent=child pairs, comma separated, no spaces — ' +
                '"sbi_id=line_id" or "sb_id=bill_id,sbi_slno=slno". Both sides are output columns; ' +
                'neither is a bound parameter.',
        });
    }
}
function checkDatasetLimits(dataset, path, errors) {
    if (!Number.isInteger(dataset.ptdRowLimit) ||
        dataset.ptdRowLimit < print_template_constants_1.PTD_ROW_LIMIT_MIN ||
        dataset.ptdRowLimit > print_template_constants_1.PTD_ROW_LIMIT_MAX) {
        errors.push({
            field: at(path, 'ptdRowLimit'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_ROW_LIMIT_INVALID,
            message: `ptdRowLimit must be between ${print_template_constants_1.PTD_ROW_LIMIT_MIN} and ${print_template_constants_1.PTD_ROW_LIMIT_MAX}`,
        });
    }
    if (!Number.isInteger(dataset.ptdTimeoutMs) ||
        dataset.ptdTimeoutMs < print_template_constants_1.PTD_TIMEOUT_MS_MIN ||
        dataset.ptdTimeoutMs > print_template_constants_1.PTD_TIMEOUT_MS_MAX) {
        errors.push({
            field: at(path, 'ptdTimeoutMs'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_TIMEOUT_INVALID,
            message: `ptdTimeoutMs must be between ${print_template_constants_1.PTD_TIMEOUT_MS_MIN} and ${print_template_constants_1.PTD_TIMEOUT_MS_MAX} ms`,
        });
    }
}
function collectDatasetInvariantErrors(dataset, path = '') {
    const errors = [];
    checkDatasetRole(dataset, path, errors);
    checkDatasetSourceKind(dataset, path, errors);
    checkDatasetSourceBiconditional(dataset, path, errors);
    checkDatasetMasterIsZero(dataset, path, errors);
    checkDatasetNoRange(dataset, path, errors);
    checkDatasetNameShape(dataset, path, errors);
    checkDatasetProviderShape(dataset, path, errors);
    checkDatasetParent(dataset, path, errors);
    checkDatasetLinkFields(dataset, path, errors);
    checkDatasetLimits(dataset, path, errors);
    if (dataset.ptdSourceKind === 'SQL' && dataset.ptdSql !== null) {
        errors.push(...(0, print_template_sql_guards_1.collectDatasetSqlErrors)(dataset.ptdSql, at(path, 'ptdSql')));
    }
    return errors;
}
function collectDatasetSetInvariantErrors(datasets) {
    const errors = [];
    const byNumber = new Map();
    const byName = new Map();
    const masters = [];
    datasets.forEach(({ dataset, path }, index) => {
        const clashNumber = byNumber.get(dataset.ptdDatasetNo);
        if (clashNumber !== undefined) {
            errors.push({
                field: at(path, 'ptdDatasetNo'),
                code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_NO_TAKEN,
                message: `Datasets ${clashNumber + 1} and ${index + 1} both claim number ${dataset.ptdDatasetNo}`,
            });
        }
        else {
            byNumber.set(dataset.ptdDatasetNo, index);
        }
        const clashName = byName.get(dataset.ptdName);
        if (clashName !== undefined) {
            errors.push({
                field: at(path, 'ptdName'),
                code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_NAME_TAKEN,
                message: `Datasets ${clashName + 1} and ${index + 1} are both named "${dataset.ptdName}"`,
            });
        }
        else {
            byName.set(dataset.ptdName, index);
        }
        if (dataset.ptdRole === 'MASTER') {
            masters.push(index);
        }
    });
    if (masters.length > 1) {
        const [, second] = masters;
        errors.push({
            field: at(datasets[second].path, 'ptdRole'),
            code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_MASTER_TWICE,
            message: `A version may hold at most one MASTER dataset; rows ${masters
                .map((index) => index + 1)
                .join(', ')} all claim it`,
        });
    }
    datasets.forEach(({ dataset, path }) => {
        if (dataset.ptdParentNo !== null && !byNumber.has(dataset.ptdParentNo)) {
            errors.push({
                field: at(path, 'ptdParentNo'),
                code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_PARENT_MISSING,
                message: `No dataset in this version is numbered ${dataset.ptdParentNo}`,
            });
        }
    });
    errors.push(...collectParentCycleErrors(datasets, byNumber));
    return errors;
}
function collectParentCycleErrors(datasets, byNumber) {
    const errors = [];
    datasets.forEach(({ dataset, path }) => {
        const seen = new Set([dataset.ptdDatasetNo]);
        let parentNo = dataset.ptdParentNo;
        while (parentNo !== null && parentNo !== undefined) {
            if (seen.has(parentNo)) {
                errors.push({
                    field: at(path, 'ptdParentNo'),
                    code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_PARENT_CYCLE,
                    message: `Dataset "${dataset.ptdName}" is nested inside itself through dataset ${parentNo}`,
                });
                return;
            }
            seen.add(parentNo);
            const index = byNumber.get(parentNo);
            if (index === undefined) {
                return;
            }
            parentNo = datasets[index].dataset.ptdParentNo;
        }
    });
    return errors;
}
//# sourceMappingURL=print-template-invariants.js.map