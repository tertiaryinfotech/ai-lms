// Advance Safe content for the admin: categories, blog posts, CMS pages and FAQs, one list-and-editor screen per kind.
// Data: admin-api sql/pg/advsafe-content.sql (tables as_category, as_blog_post, as_cms_page, as_faq); save rules:
// admin-api src/pg/advsafeContentPg.ts. Slugs are read-only: the storefront addresses pages by slug.
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { advsafeContentApi } from "./api";
import type { AdvsafeContentKind } from "./api";

type Row = Record<string, unknown> & { id: number };
type Field = { key: string; label: string; type: "text" | "textarea" | "number" | "bool" | "json"; readOnly?: boolean };

const KINDS: Record<AdvsafeContentKind, { title: string; noun: string; list: string[]; fields: Field[] }> = {
  registrations: {
    title: "Website Registrations", noun: "registration", list: ["contact_name", "course_name", "class_dates", "sponsorship", "status"],
    fields: [
      { key: "course_name", label: "Course", type: "text", readOnly: true },
      { key: "class_dates", label: "Class dates", type: "text", readOnly: true },
      { key: "sponsorship", label: "Sponsorship (self or company)", type: "text", readOnly: true },
      { key: "company_name", label: "Company name", type: "text", readOnly: true },
      { key: "company_uen", label: "Company UEN", type: "text", readOnly: true },
      { key: "company_existing", label: "Existing company", type: "bool", readOnly: true },
      { key: "contact_name", label: "Contact name", type: "text", readOnly: true },
      { key: "contact_email", label: "Contact email", type: "text", readOnly: true },
      { key: "contact_phone", label: "Contact phone", type: "text", readOnly: true },
      { key: "trainees", label: "Trainees (JSON)", type: "json", readOnly: true },
      { key: "status", label: "Status (new, confirmed or cancelled)", type: "text" },
      { key: "notes", label: "Staff notes", type: "textarea" },
    ],
  },
  classes: {
    title: "Course Schedules", noun: "class", list: ["course_name", "venue", "fee_excl_gst", "enabled"],
    fields: [
      { key: "course_slug", label: "Course code (storefront slug)", type: "text" },
      { key: "course_name", label: "Course name", type: "text" },
      { key: "dates", label: "Course dates (JSON list)", type: "json" },
      { key: "assessment", label: "Assessment dates (JSON list)", type: "json" },
      { key: "venue", label: "Venue", type: "text" },
      { key: "language", label: "Language", type: "text" },
      { key: "fee_excl_gst", label: "Fee excl. GST (SGD)", type: "number" },
      { key: "sort_order", label: "Sort order", type: "number" },
      { key: "enabled", label: "Enabled", type: "bool" },
    ],
  },
  categories: {
    title: "Manage Categories", noun: "category", list: ["name", "slug", "sort_order", "enabled"],
    fields: [
      { key: "name", label: "Name", type: "text" },
      { key: "slug", label: "Slug (read-only)", type: "text", readOnly: true },
      { key: "sort_order", label: "Sort order", type: "number" },
      { key: "enabled", label: "Enabled", type: "bool" },
    ],
  },
  blog: {
    title: "Blog Posts", noun: "post", list: ["title", "post_date", "enabled"],
    fields: [
      { key: "title", label: "Title", type: "text" },
      { key: "slug", label: "Slug (read-only)", type: "text", readOnly: true },
      { key: "post_date", label: "Date", type: "text" },
      { key: "excerpt", label: "Excerpt", type: "textarea" },
      { key: "image", label: "Image path", type: "text" },
      { key: "sort_order", label: "Sort order", type: "number" },
      { key: "enabled", label: "Enabled", type: "bool" },
      { key: "blocks", label: "Body (content blocks, JSON)", type: "json" },
    ],
  },
  pages: {
    title: "CMS Pages", noun: "page", list: ["title", "slug", "enabled"],
    fields: [
      { key: "title", label: "Title", type: "text" },
      { key: "slug", label: "Slug (read-only)", type: "text", readOnly: true },
      { key: "banner", label: "Banner image path", type: "text" },
      { key: "sort_order", label: "Sort order", type: "number" },
      { key: "enabled", label: "Enabled", type: "bool" },
      { key: "blocks", label: "Content (content blocks, JSON)", type: "json" },
    ],
  },
  faqs: {
    title: "FAQs", noun: "FAQ", list: ["question", "enabled"],
    fields: [
      { key: "question", label: "Question", type: "textarea" },
      { key: "answer", label: "Answer", type: "textarea" },
      { key: "sort_order", label: "Sort order", type: "number" },
      { key: "enabled", label: "Enabled", type: "bool" },
    ],
  },
};

export function AdvsafeContentPage({ kind }: { kind: AdvsafeContentKind }) {
  const def = KINDS[kind];
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Record<string, string | number | boolean> | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setRows((await advsafeContentApi.list(kind)) as Row[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load.");
    }
  }, [kind]);

  useEffect(() => { setEditing(null); setForm(null); setNotice(""); setQuery(""); load(); }, [load]);

  function open(row: Row) {
    setError("");
    setNotice("");
    setEditing(row);
    const f: Record<string, string | number | boolean> = {};
    for (const field of def.fields) {
      const v = row[field.key];
      f[field.key] = field.type === "json" ? JSON.stringify(v ?? [], null, 2) : (v as string | number | boolean) ?? "";
    }
    setForm(f);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!editing || !form) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const input: Record<string, unknown> = {};
      for (const field of def.fields) {
        if (field.readOnly) continue;
        const v = form[field.key];
        if (field.type === "json") {
          try {
            input[field.key] = JSON.parse(String(v));
          } catch {
            throw new Error(`${field.label} is not valid JSON.`);
          }
        } else {
          input[field.key] = v;
        }
      }
      await advsafeContentApi.save(kind, editing.id, input);
      setNotice(`${def.noun[0].toUpperCase()}${def.noun.slice(1)} saved.`);
      setEditing(null);
      setForm(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  const shown = (rows ?? []).filter((r) =>
    !query.trim() || def.list.some((k) => String(r[k] ?? "").toLowerCase().includes(query.trim().toLowerCase())));

  if (editing && form) {
    return (
      <section aria-label={def.title}>
        <h2>Edit {def.noun}</h2>
        <form onSubmit={save} className="content-editor">
          {def.fields.map((field) => (
            <label key={field.key} className="field">
              <span className="field-label">{field.label}</span>
              {field.type === "bool" ? (
                <input type="checkbox" checked={Boolean(form[field.key])} onChange={(e) => setForm({ ...form, [field.key]: e.target.checked })} />
              ) : field.type === "textarea" || field.type === "json" ? (
                <textarea rows={field.type === "json" ? 14 : 4} value={String(form[field.key] ?? "")} readOnly={field.readOnly}
                  onChange={(e) => setForm({ ...form, [field.key]: e.target.value })} />
              ) : (
                <input type={field.type === "number" ? "number" : "text"} value={String(form[field.key] ?? "")} readOnly={field.readOnly}
                  onChange={(e) => setForm({ ...form, [field.key]: field.type === "number" ? Number(e.target.value) : e.target.value })} />
              )}
            </label>
          ))}
          {error && <p role="alert" className="form-error">{error}</p>}
          <div className="form-actions">
            <button type="button" onClick={() => { setEditing(null); setForm(null); setError(""); }}>Cancel</button>
            <button type="submit" disabled={saving}>{saving ? "Saving..." : "Save"}</button>
          </div>
        </form>
      </section>
    );
  }

  return (
    <section aria-label={def.title}>
      <h2>{def.title}</h2>
      <div className="toolbar">
        <input type="search" placeholder={`Search ${def.title.toLowerCase()}`} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search" />
        <span>{rows ? `${shown.length} of ${rows.length}` : ""}</span>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {rows === null && !error && <p>Loading...</p>}
      {rows && (
        <table className="data-table">
          <thead>
            <tr>
              {def.list.map((k) => <th key={k}>{def.fields.find((f) => f.key === k)?.label.replace(" (read-only)", "") ?? k}</th>)}
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.id}>
                {def.list.map((k) => (
                  <td key={k}>{k === "enabled" ? (row[k] ? "Yes" : "No") : String(row[k] ?? "")}</td>
                ))}
                <td><button type="button" onClick={() => open(row)}>Edit</button></td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={def.list.length + 1}>No {def.title.toLowerCase()} found.</td></tr>}
          </tbody>
        </table>
      )}
    </section>
  );
}
