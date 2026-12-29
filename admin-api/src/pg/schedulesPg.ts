// PostgreSQL source for the Manage Class Schedule reads (src/schedules.ts). The rules are the MySQL module's; only the
// queries differ: `IN (?)` becomes `= ANY(?)`, DATE_SUB(UTC_TIMESTAMP(), INTERVAL n MONTH) becomes the UTC timestamp
// minus an interval.

import { pq } from "../pgdb.js";
import {
  DEMAND_MONTHS,
  distributionReport,
  listSchedules,
  type DemandRecord,
  type LinkRecord,
  type NameRecord,
  type ScheduleSource,
  type StatusRelRecord,
  type TemplateRecord,
} from "../schedules.js";

export const pgScheduleSource: ScheduleSource = {
  async templateRows() {
    return pq<TemplateRecord>("SELECT group_id, title, is_active, hash_options FROM custom_options_group ORDER BY group_id");
  },
  async statusAttrId() {
    const [row] = await pq<{ attribute_id: number }>(
      `SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
        WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'status' LIMIT 1`);
    return row?.attribute_id ?? 0;
  },
  async statusRelations(status, groupIds) {
    return pq<StatusRelRecord>(
      `SELECT DISTINCT r.group_id, r.product_id, st.value FROM custom_options_relation r
         JOIN catalog_product_entity_int st ON st.entity_id = r.product_id AND st.store_id = 0 AND st.attribute_id = ?
        WHERE r.group_id = ANY(?)`, [status, groupIds]);
  },
  async activeLinks(status, groupIds) {
    return pq<LinkRecord>(
      `SELECT DISTINCT r.group_id, r.product_id, TRIM(e.sku) AS sku FROM custom_options_relation r
         JOIN catalog_product_entity_int st ON st.entity_id = r.product_id AND st.store_id = 0 AND st.value = 1 AND st.attribute_id = ?
         JOIN catalog_product_entity e ON e.entity_id = r.product_id
        WHERE r.group_id = ANY(?)`, [status, groupIds]);
  },
  async demand(productIds) {
    return pq<DemandRecord>(
      `SELECT i.product_id, SUM(i.qty_ordered) AS qty FROM sales_flat_order_item i
         JOIN sales_flat_order o ON o.entity_id = i.order_id
        WHERE i.parent_item_id IS NULL AND o.state <> 'canceled'
          AND o.created_at >= (now() AT TIME ZONE 'UTC') - INTERVAL '${DEMAND_MONTHS} months'
          AND i.product_id = ANY(?)
        GROUP BY i.product_id`, [productIds]);
  },
  async nameAttrId() {
    const [nameAttr] = await pq<{ attribute_id: number }>(
      `SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
        WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name' LIMIT 1`);
    return nameAttr ? Number(nameAttr.attribute_id) : null;
  },
  async names(nameAttr, productIds) {
    return pq<NameRecord>(
      "SELECT entity_id, value FROM catalog_product_entity_varchar WHERE attribute_id = ? AND store_id = 0 AND entity_id = ANY(?)",
      [nameAttr, productIds]);
  },
};

export const listSchedulesPg = (type = "") => listSchedules(type, pgScheduleSource);
export const distributionReportPg = (type = "") => distributionReport(type, pgScheduleSource);
