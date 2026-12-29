// Configuration / Developer → Bulk AI Covers (read only): the enabled WSQ courses and whether each has a cover. The
// cover rendering and upload are not on this screen.
import { coversApi } from "./api";
import type { CoverCandidateDto } from "./api";
import { AdminListPage } from "./AdminListPage";
import type { Column } from "./AdminListPage";

const columns: Column<CoverCandidateDto>[] = [
  { header: "SKU", cell: (r) => r.sku },
  { header: "Course", cell: (r) => r.name || "—" },
  { header: "Cover", cell: (r) => (r.hasCover ? "Yes" : "No") },
  { header: "Cover URL", cell: (r) => (r.coverUrl ? <span className="muted small">{r.coverUrl}</span> : "—") },
];

export function BulkCoversPage() {
  return (
    <AdminListPage<CoverCandidateDto>
      title="Bulk AI Covers"
      note="Enabled WSQ (TGS-) courses and whether each has a cover image. Read only: covers are rendered from the course page."
      load={(q, page, mode) => coversApi.bulk(q, page, mode)}
      columns={columns}
      searchPlaceholder="Search SKU or course"
      nouns={["course", "courses"]}
      filter={{
        label: "Show",
        options: [
          { value: "wsq", label: "WSQ courses" },
          { value: "missing", label: "WSQ courses without a cover" },
          { value: "all", label: "All enabled courses" },
        ],
      }}
    />
  );
}
