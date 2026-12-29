// The four admin list screens built on AdminListPage: reschedule requests, withdrawal and refund requests, CMS pages
// and all reviews. Read only.
import { adminListsApi } from "./api";
import type { AllReviewRowDto, CacheTypeRowDto, CmsPageRowDto, LearnerGroupRowDto, RefundRowDto, RescheduleRowDto } from "./api";
import { AdminListPage } from "./AdminListPage";
import type { Column } from "./AdminListPage";

const yesNo = (v: boolean) => (v ? "Yes" : "No");
const money = (v: number) => v.toFixed(2);

const rescheduleColumns: Column<RescheduleRowDto>[] = [
  { header: "Submitted", cell: (r) => r.createdAt },
  { header: "Name", cell: (r) => r.name },
  { header: "NRIC", cell: (r) => r.nric || "—" },
  { header: "Email", cell: (r) => r.email },
  { header: "Phone", cell: (r) => r.telephone },
  { header: "Course", cell: (r) => r.course },
  { header: "Code", cell: (r) => r.courseCode },
  { header: "Current start", cell: (r) => r.courseStart || "—" },
  { header: "Requested start", cell: (r) => r.nextStart || "—" },
  { header: "WSQ", cell: (r) => yesNo(r.isWsq) },
  { header: "Status", cell: (r) => r.status },
  { header: "LMS", cell: (r) => r.lmsStatus || "—" },
];

const refundColumns: Column<RefundRowDto>[] = [
  { header: "Submitted", cell: (r) => r.createdAt },
  { header: "Name", cell: (r) => r.name },
  { header: "NRIC", cell: (r) => r.nric || "—" },
  { header: "Email", cell: (r) => r.email },
  { header: "Course", cell: (r) => r.course },
  { header: "Code", cell: (r) => r.courseCode },
  { header: "Order", cell: (r) => r.orderRef || "—" },
  { header: "Net paid", cell: (r) => money(r.netPaid) },
  { header: "SFC claimed", cell: (r) => money(r.skillsfutureClaimed) },
  { header: "Refund", cell: (r) => money(r.refundAmount) },
  { header: "Type", cell: (r) => (r.source === "refund-only" ? "Refund only" : "Withdrawal") },
  { header: "Status", cell: (r) => r.status },
];

const cmsColumns: Column<CmsPageRowDto>[] = [
  { header: "ID", cell: (r) => r.id },
  { header: "Title", cell: (r) => r.title },
  { header: "URL key", cell: (r) => r.identifier },
  { header: "Active", cell: (r) => yesNo(r.active) },
  { header: "Last updated", cell: (r) => r.updatedAt || "—" },
];

const reviewColumns: Column<AllReviewRowDto>[] = [
  { header: "Date", cell: (r) => r.createdAt },
  { header: "Reviewer", cell: (r) => r.nickname },
  { header: "Course", cell: (r) => r.course },
  { header: "Code", cell: (r) => r.sku || "—" },
  { header: "Quote", cell: (r) => r.quote },
  { header: "Score", cell: (r) => r.score.toFixed(1) },
  { header: "Status", cell: (r) => r.status },
  { header: "Featured", cell: (r) => yesNo(r.featured) },
];

export function RescheduleRequestsPage() {
  return (
    <AdminListPage<RescheduleRowDto> title="Reschedule Requests" nouns={["request", "requests"]}
      note="Read only. Requests are moved and answered by the class reschedule workflow, not from this page."
      searchPlaceholder="Name, email or course code" load={adminListsApi.reschedules} columns={rescheduleColumns} />
  );
}

export function WithdrawalRefundPage() {
  return (
    <AdminListPage<RefundRowDto> title="Withdrawal & Refund Requests" nouns={["request", "requests"]}
      note="Read only. Refunds are paid and withdrawals made outside this page."
      searchPlaceholder="Name, email or order" load={adminListsApi.refunds} columns={refundColumns} />
  );
}

const learnerGroupColumns: Column<LearnerGroupRowDto>[] = [
  { header: "ID", cell: (r) => r.id },
  { header: "Group", cell: (r) => r.code },
  { header: "Learners", cell: (r) => r.members },
];

export function LearnerGroupsPage() {
  return (
    <AdminListPage<LearnerGroupRowDto> title="Learner Group" nouns={["group", "groups"]}
      note="Read only. Learners are moved between groups from their account, not from this page."
      searchPlaceholder="Group name" load={adminListsApi.learnerGroups} columns={learnerGroupColumns} />
  );
}

const cacheTypeColumns: Column<CacheTypeRowDto>[] = [
  { header: "Type", cell: (r) => r.code },
  { header: "Label", cell: (r) => r.label },
  { header: "Module", cell: (r) => r.module },
  { header: "Saved setting", cell: (r) => r.setting },
];

export function CacheTypesPage() {
  return (
    <AdminListPage<CacheTypeRowDto> title="Cache Management" nouns={["cache type", "cache types"]}
      note="Read only. Shows each cache type and the setting saved for it; 'Not set' means the default applies. Flushing and enabling are not on this page yet."
      searchPlaceholder="Type or label" load={adminListsApi.cacheTypes} columns={cacheTypeColumns} />
  );
}

export function CmsPagesPage() {
  return (
    <AdminListPage<CmsPageRowDto> title="CMS Pages" nouns={["page", "pages"]}
      note="Read only. Pages are not edited from this page yet."
      searchPlaceholder="Title or URL key" load={adminListsApi.cmsPages} columns={cmsColumns} />
  );
}

export function AllReviewsPage() {
  return (
    <AdminListPage<AllReviewRowDto> title="All Reviews" nouns={["review", "reviews"]}
      note="Read only. Reviews are approved, featured or removed from this page in a later step."
      load={adminListsApi.allReviews} columns={reviewColumns} />
  );
}
