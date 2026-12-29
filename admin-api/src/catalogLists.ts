// Catalogue reads for the developer sidebar (read only), as the PHP admin lists them:
//   - Funding Tags  → Magento's tag module (Mage_Adminhtml_Block_Tag_Grid_All): tag ⨝ tag_relation for the use counts.
//     The MMD badges (WSQ, SkillsFuture Credit, PSEA, …) are tag rows, so this is the list of funding badges.
//   - Attributes    → Mage_Adminhtml_Block_Catalog_Product_Attribute_Grid: visible product attributes (is_visible = 1).
//   - Manage Categories → Mage_Adminhtml_Block_Catalog_Category_Tree: every category, nested by parent, siblings by position.
// Nothing here renames, retags, or moves anything.

import { q } from "./db.js";

export const TAG_PAGE_SIZE = 50;
export const ATTRIBUTE_PAGE_SIZE = 50;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

const TAG_STATUS: Record<number, string> = { [-1]: "Disabled", 0: "Pending", 1: "Approved" };
const ATTRIBUTE_SCOPE: Record<number, string> = { 0: "Store View", 1: "Global", 2: "Website" };

function paging(total: number, requested: number | undefined, size: number) {
  const pages = total > 0 ? Math.ceil(total / size) : 1;
  const page = Math.min(Math.max(1, Math.floor(requested ?? 1) || 1), pages);
  return { page, pages, offset: (page - 1) * size };
}

// ---- Funding Tags ----------------------------------------------------------

export type FundingTagRow = { id: number; name: string; status: string; uses: number; products: number };
export type FundingTagList = { page: number; pages: number; total: number; rows: FundingTagRow[] };

export async function listFundingTags(opts: { q?: string; page?: number }): Promise<FundingTagList> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE t.name LIKE ?" : "";
  const params: string[] = term ? [`%${escapeLike(term)}%`] : [];
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM tag t ${where}`, params);
  const total = Number(count?.n ?? 0);
  const { page, pages, offset } = paging(total, opts.page, TAG_PAGE_SIZE);
  const rows = await q<{ tag_id: number; name: string | null; status: number; uses: number; products: number }>(
    `SELECT t.tag_id, t.name, t.status,
            COUNT(r.tag_relation_id) AS uses,
            COUNT(DISTINCT r.product_id) AS products
       FROM tag t
       LEFT JOIN tag_relation r ON r.tag_id = t.tag_id
       ${where}
      GROUP BY t.tag_id, t.name, t.status
      ORDER BY t.name ASC, t.tag_id ASC
      LIMIT ? OFFSET ?`, [...params, TAG_PAGE_SIZE, offset]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.tag_id), name: r.name ?? "", status: TAG_STATUS[Number(r.status)] ?? String(r.status),
      uses: Number(r.uses), products: Number(r.products),
    })),
  };
}

// ---- Attributes ------------------------------------------------------------

export type AttributeRow = {
  id: number; code: string; label: string; input: string; backendType: string; scope: string;
  visibleOnFront: boolean; searchable: boolean; filterable: boolean; comparable: boolean;
};
export type AttributeList = { page: number; pages: number; total: number; rows: AttributeRow[] };

export async function listAttributes(opts: { q?: string; page?: number }): Promise<AttributeList> {
  const term = (opts.q ?? "").trim();
  const search = term ? " AND (a.attribute_code LIKE ? OR a.frontend_label LIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like] : [];
  const base = `FROM eav_attribute a
       JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id AND t.entity_type_code = 'catalog_product'
       JOIN catalog_eav_attribute ca ON ca.attribute_id = a.attribute_id
      WHERE ca.is_visible = 1${search}`;
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n ${base}`, params);
  const total = Number(count?.n ?? 0);
  const { page, pages, offset } = paging(total, opts.page, ATTRIBUTE_PAGE_SIZE);
  const rows = await q<{ attribute_id: number; attribute_code: string; frontend_label: string | null; frontend_input: string | null;
    backend_type: string; is_global: number; is_visible_on_front: number; is_searchable: number; is_filterable: number; is_comparable: number }>(
    `SELECT a.attribute_id, a.attribute_code, a.frontend_label, a.frontend_input, a.backend_type,
            ca.is_global, ca.is_visible_on_front, ca.is_searchable, ca.is_filterable, ca.is_comparable
       ${base}
      ORDER BY a.attribute_code ASC
      LIMIT ? OFFSET ?`, [...params, ATTRIBUTE_PAGE_SIZE, offset]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.attribute_id), code: r.attribute_code, label: r.frontend_label ?? "", input: r.frontend_input ?? "",
      backendType: r.backend_type, scope: ATTRIBUTE_SCOPE[Number(r.is_global)] ?? String(r.is_global),
      visibleOnFront: Number(r.is_visible_on_front) === 1, searchable: Number(r.is_searchable) === 1,
      filterable: Number(r.is_filterable) === 1, comparable: Number(r.is_comparable) === 1,
    })),
  };
}

// ---- Manage Categories -----------------------------------------------------

export type CategoryNode = { id: number; name: string; depth: number; active: boolean; products: number; children: number };

type CategoryRecord = { entity_id: number; parent_id: number; level: number; position: number; children_count: number;
  name: string | null; is_active: number | null; products: number };

// The category tree, flattened depth-first (parent before children) so the page can indent it. Every category
// below the root catalog is listed: the tree is small, so it is not paged.
export async function listCategoryTree(): Promise<CategoryNode[]> {
  const rows = await q<CategoryRecord>(
    `SELECT e.entity_id, e.parent_id, e.level, e.position, e.children_count,
            (SELECT v.value FROM catalog_category_entity_varchar v
               JOIN eav_attribute a ON a.attribute_id = v.attribute_id
               JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id AND t.entity_type_code = 'catalog_category'
              WHERE v.entity_id = e.entity_id AND v.store_id = 0 AND a.attribute_code = 'name' LIMIT 1) AS name,
            (SELECT i.value FROM catalog_category_entity_int i
               JOIN eav_attribute a ON a.attribute_id = i.attribute_id
               JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id AND t.entity_type_code = 'catalog_category'
              WHERE i.entity_id = e.entity_id AND i.store_id = 0 AND a.attribute_code = 'is_active' LIMIT 1) AS is_active,
            (SELECT COUNT(*) FROM catalog_category_product cp WHERE cp.category_id = e.entity_id) AS products
       FROM catalog_category_entity e
      WHERE e.level >= 1
      ORDER BY e.position ASC, e.entity_id ASC`, []);
  const byParent = new Map<number, CategoryRecord[]>();
  for (const r of rows) {
    const list = byParent.get(Number(r.parent_id)) ?? [];
    list.push(r);
    byParent.set(Number(r.parent_id), list);
  }
  const out: CategoryNode[] = [];
  const seen = new Set<number>();
  const walk = (parentId: number, depth: number) => {
    for (const r of byParent.get(parentId) ?? []) {
      const id = Number(r.entity_id);
      if (seen.has(id)) continue; // guards a corrupt parent loop
      seen.add(id);
      out.push({
        id, name: r.name ?? `Category ${id}`, depth,
        active: Number(r.is_active ?? 0) === 1, products: Number(r.products), children: Number(r.children_count),
      });
      walk(id, depth + 1);
    }
  };
  // Start at the top level: the children of the root catalog (level 1 rows share one parent).
  const top = rows.find((r) => Number(r.level) === 1);
  if (top) walk(Number(top.parent_id), 0);
  return out;
}
