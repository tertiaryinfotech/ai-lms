// Developer catalogue screens (read only): Funding Tags, Attributes and Manage Categories, as the PHP admin lists them.
import { useEffect, useState } from "react";
import { catalogApi } from "./api";
import type { AttributeRowDto, CategoryNodeDto, FundingTagRowDto } from "./api";
import { AdminListPage } from "./AdminListPage";
import type { Column } from "./AdminListPage";

const yesNo = (v: boolean) => (v ? "Yes" : "No");

const tagColumns: Column<FundingTagRowDto>[] = [
  { header: "Tag", cell: (r) => r.name },
  { header: "Status", cell: (r) => r.status },
  { header: "Uses", cell: (r) => r.uses },
  { header: "Products", cell: (r) => r.products },
];

const attributeColumns: Column<AttributeRowDto>[] = [
  { header: "Code", cell: (r) => r.code },
  { header: "Label", cell: (r) => r.label || "—" },
  { header: "Input", cell: (r) => r.input || "—" },
  { header: "Type", cell: (r) => r.backendType },
  { header: "Scope", cell: (r) => r.scope },
  { header: "Visible on front", cell: (r) => yesNo(r.visibleOnFront) },
  { header: "Searchable", cell: (r) => yesNo(r.searchable) },
  { header: "Layered nav", cell: (r) => yesNo(r.filterable) },
  { header: "Comparable", cell: (r) => yesNo(r.comparable) },
];

export function FundingTagsPage() {
  return (
    <AdminListPage<FundingTagRowDto>
      title="Funding Tags"
      note="Tags on the courses, including the funding badges (WSQ, SkillsFuture Credit, PSEA, IBF and others). Read only: badges are set on the course."
      load={catalogApi.fundingTags}
      columns={tagColumns}
      searchPlaceholder="Search tags"
      nouns={["tag", "tags"]}
    />
  );
}

export function AttributesPage() {
  return (
    <AdminListPage<AttributeRowDto>
      title="Attributes"
      note="Visible product attributes, as the product attribute grid lists them. Read only."
      load={catalogApi.attributes}
      columns={attributeColumns}
      searchPlaceholder="Search attributes"
      nouns={["attribute", "attributes"]}
    />
  );
}

export function CategoriesPage() {
  const [rows, setRows] = useState<CategoryNodeDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    catalogApi.categories().then((d) => setRows(d.rows))
      .catch((err) => setError(err instanceof Error ? err.message : "The categories could not be loaded."));
  }, []);

  return (
    <section aria-label="Manage Categories">
      <h2 className="card-title">Manage Categories</h2>
      <p className="muted small">The category tree, nested as on the storefront menu. Read only: categories are edited on the course records.</p>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Category</th><th>ID</th><th>Enabled</th><th>Products</th><th>Subcategories</th></tr></thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td style={{ paddingLeft: 12 + r.depth * 18 }}>{r.name}</td>
                <td>{r.id}</td>
                <td>{yesNo(r.active)}</td>
                <td>{r.products}</td>
                <td>{r.children}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && (
              <tr><td colSpan={5} className="table-empty">No categories found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
