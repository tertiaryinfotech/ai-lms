// Marketing → Blog & SMM → Blog Posts (read only). Lists the posts with status, schedule, likes and CTA courses.
import { blogApi } from "./api";
import type { BlogPostRowDto } from "./api";
import { AdminListPage } from "./AdminListPage";
import type { Column } from "./AdminListPage";

const columns: Column<BlogPostRowDto>[] = [
  { header: "ID", cell: (r) => r.id },
  { header: "Title", cell: (r) => r.title },
  { header: "Slug", cell: (r) => r.slug },
  { header: "Status", cell: (r) => r.status },
  { header: "Scheduled for", cell: (r) => r.scheduledFor || "—" },
  { header: "Published", cell: (r) => r.publishedAt || "—" },
  { header: "Likes", cell: (r) => r.likes },
  { header: "CTA courses", cell: (r) => r.ctaCourses || "—" },
  { header: "Updated", cell: (r) => r.updatedAt },
];

export function BlogPostsPage() {
  return (
    <AdminListPage<BlogPostRowDto>
      title="Blog Posts"
      note="Every blog post with its status and schedule. Read only: posts are written and reviewed in the Blog editor."
      load={(q, page, status) => blogApi.posts(q, page, status)}
      columns={columns}
      searchPlaceholder="Search title or slug"
      nouns={["post", "posts"]}
      filter={{
        label: "Status",
        options: [
          { value: "", label: "All" },
          { value: "0", label: "Draft" },
          { value: "1", label: "Published" },
          { value: "2", label: "Pending Review" },
          { value: "3", label: "Scheduled" },
          { value: "4", label: "Changes Requested" },
        ],
      }}
    />
  );
}
