"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ITEM_SELECT = void 0;
exports.itemJoins = itemJoins;
function itemJoins(itemIdExpr) {
    return `
      LEFT JOIN inventory.item_master im ON im.item_id = ${itemIdExpr}
      LEFT JOIN inventory.item_group_master ig ON ig.itg_id = im.item_group_id
      LEFT JOIN inventory.item_group_master igp ON igp.itg_id = ig.itg_parent_id
      LEFT JOIN inventory.item_brand_master ib ON ib.brand_id = im.item_brand_id
      LEFT JOIN inventory.item_unit_master ibu ON ibu.unit_id = im.item_base_unit_id`;
}
exports.ITEM_SELECT = `
       im.item_name_en::text AS item_name,
       NULLIF(btrim(im.item_name_ta), '')::text AS item_name_tamil,
       im.item_code::text AS item_code,
       ig.itg_name::text AS group_name,
       igp.itg_name::text AS parent_group_name,
       ib.brand_name::text AS brand_name`;
//# sourceMappingURL=catalogue.types.js.map