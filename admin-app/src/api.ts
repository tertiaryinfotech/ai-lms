// Thin client for admin-api. Every call sends the session cookie (same origin through the Vite proxy).

export type RoleInfo = { code: string; label: string };
export type Me = {
  user: { id: number; name: string; email: string } | null;
  roles: RoleInfo[];
  activeRole: string | null;
  needsRoleSelect: boolean;
  forcePasswordChange: boolean;
};
export type NavItem = { id: string; label: string; status: "planned" | "live" };
export type NavSection = { label: string; items: NavItem[] };
export type Nav = { role: string; sections: NavSection[] };

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// Reads are kept for a minute so switching tabs or roles is instant. Any write (POST) clears every
// cached read, so a saved change shows at once; errors are never cached.
const READ_CACHE_MS = 60_000;
const readCache = new Map<string, { at: number; data: unknown }>();

// Counts requests in flight, so the page can show one spinner while anything is still loading.
type BusyListener = (busy: boolean) => void;
const busyListeners = new Set<BusyListener>();
let inFlight = 0;

export function onApiBusy(listener: BusyListener): () => void {
  busyListeners.add(listener);
  return () => { busyListeners.delete(listener); };
}

function trackInFlight(delta: number) {
  inFlight += delta;
  busyListeners.forEach((listener) => listener(inFlight > 0));
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const isRead = body === undefined;
  if (isRead) {
    const hit = readCache.get(path);
    if (hit && Date.now() - hit.at < READ_CACHE_MS) return hit.data as T;
  } else {
    readCache.clear();
  }
  trackInFlight(1);
  try {
    const res = await fetch(path, {
      method: isRead ? "GET" : "POST",
      headers: isRead ? undefined : { "content-type": "application/json" },
      body: isRead ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, (json as { error?: string; message?: string }).error ?? (json as { message?: string }).message ?? "Something went wrong.");
    if (isRead) readCache.set(path, { at: Date.now(), data: json });
    return json as T;
  } finally {
    trackInFlight(-1);
  }
}

export const api = {
  me: () => call<Me>("/api/auth/me"),
  login: (email: string, password: string) => call<{ ok: true }>("/api/auth/login", { email, password }),
  sendCode: (email: string) => call<{ message: string }>("/api/auth/code/send", { email }),
  verifyCode: (email: string, code: string) => call<{ ok: true }>("/api/auth/code/verify", { email, code }),
  chooseRole: (role: string) => call<{ ok: true }>("/api/auth/role", { role }),
  logout: () => call<{ ok: true }>("/api/auth/logout", {}),
  nav: () => call<Nav>("/api/nav"),
};

export type UserRowDto = {
  id: number;
  name: string;
  email: string;
  tel: string;
  created: string;
  roles: { code: string; label: string }[];
  active: boolean;
};
export type UserList = {
  view: "admin" | "trainer" | "learner";
  kpis: { total: number; active: number; inactive: number };
  page: number;
  pages: number;
  total: number;
  rows: UserRowDto[];
};
export type StaffDetailDto = {
  id: number;
  firstname: string;
  lastname: string;
  email: string;
  tel: string;
  active: boolean;
  roles: string[];
  staffRoles: { code: string; label: string }[];
};
export type StaffInputDto = {
  firstname: string;
  lastname: string;
  email: string;
  password?: string;
  is_active: 0 | 1;
  roles: string[];
};

export type ClassState = "Pending" | "Confirmed" | "Cancelled";
export type ClassRowDto = {
  runId: number;
  classId: string;
  courseCode: string;
  courseTitle: string;
  startDate: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  trainer: string | null;
  invitation: { status: string; trainerName: string } | null;
  learners: number;
  status: ClassState;
  createdBy: string | null;
  invitationPaused: boolean;
};
export type ClassListDto = {
  bucket: "all" | "ongoing" | "upcoming" | "completed";
  title: string;
  q: string;
  page: number;
  pages: number;
  total: number;
  rows: ClassRowDto[];
};
export type ClassDetailDto = {
  run: {
    runId: number; classId: string; courseCode: string; courseTitle: string; productId: number;
    startDate: string; endDate: string | null; startTime: string | null; endTime: string | null;
    numSessions: number | null; regOpenDate: string | null; regCloseDate: string | null;
    modeOfTraining: number; venue: string; room: string; postalCode: string; virtualLink: string;
    whatsappGroupLink: string; vacancy: string; status: ClassState;
    venueBlock: string; venueStreet: string; venueBuilding: string; venueFloor: string; venueUnit: string;
    wheelchair: boolean; adminEmail: string;
  };
  trainer: { name: string; email: string; tel: string } | null;
  learners: { name: string; email: string; addedAt: string }[];
  invitations: { trainerName: string; trainerEmail: string; status: string; sentAt: string | null; respondedAt: string | null }[];
};

export type CalendarClassDto = {
  runId: number; classId: string; title: string; sku: string; dates: string; mode: string; venue: string;
  trainer: string | null; status: ClassState; enrolled: number; startTime: string | null; endTime: string | null;
  meet: string;
};
export type CalendarDayDto = { runId: number; date: string; start: string | null; end: string | null; dayNumber: number };
export type CalendarDto = { start: string; end: string; classes: CalendarClassDto[]; days: CalendarDayDto[]; holidays: { date: string; name: string }[] };

export const calendarApi = {
  range: (start: string, end: string) => call<CalendarDto>(`/api/calendar?start=${start}&end=${end}`),
  feedLink: () => call<{ url: string }>("/api/calendar/feed-link"),
};

export type RegistrationRowDto = {
  id: number; regNo: string; regDate: string; learner: string; email: string; course: string;
  courseDate: string; courseTime: string; store: string; total: number; paymentMethod: string;
  status: string; statusLabel: string;
};
export type RegistrationListDto = { page: number; pages: number; total: number; rows: RegistrationRowDto[]; statuses: { code: string; label: string }[] };
export type RegistrationDetailDto = RegistrationRowDto & {
  billing: { name: string; email: string; telephone: string; company: string };
  items: { id: number; name: string; sku: string; qty: number; price: number; rowTotal: number; options: { label: string; value: string }[]; learners: { name: string; email: string }[] }[];
  history: { at: string; status: string; comment: string }[];
  changeable: { code: string; label: string }[];
};

export const registrationsApi = {
  list: (q: string, status: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    return call<RegistrationListDto>(`/api/registrations?${params}`);
  },
  detail: (id: number) => call<RegistrationDetailDto>(`/api/registrations/${id}`),
  setStatus: (id: number, status: string) => call<{ ok: true }>(`/api/registrations/${id}/status`, { status }),
};

export type CourseRowDto = { id: number; sku: string; name: string; status: "Enabled" | "Disabled"; type: string; level: string; duration: number; price: number };
export type CourseListDto = { page: number; pages: number; total: number; rows: CourseRowDto[] };
export type LessonLinkDto = { type: "web" | "doc" | "act" | "yt" | "qz"; title?: string; url?: string; qid?: number };
export type LessonTopicDto = { title: string; subsecs: { title: string; links: LessonLinkDto[] }[] };
export type LessonStateDto = { topics: LessonTopicDto[]; legacy: boolean };
export type QuizQuestionDto = { id?: string; question: string; options: string[]; correct: number };
export type QuizDto = { quizId: number; title: string; questions: QuizQuestionDto[] };
export type CourseDetailDto = {
  id: number; sku: string; name: string; status: "Enabled" | "Disabled"; price: number; duration: number;
  levelId: number | null; levelOptions: { id: number; label: string }[];
};

export type BillingRowDto = { orderNumber: string; courseTitle: string; courseCode: string; type: string; invoiceNumber: string; date: string; status: string; isPaid: boolean; grandTotal: number };
export type BillingHistoryDto = { rows: BillingRowDto[]; totals: { billed: number; paid: number; pending: number } };

export type CertificateRowDto = { runId: number; classId: string; courseTitle: string; startDate: string; endDate: string; issued: boolean; downloadUrl: string | null };
export type CertificateHistoryDto = { rows: CertificateRowDto[] };

export const certificateHistoryApi = {
  list: () => call<CertificateHistoryDto>("/api/certificate-history"),
};

export type CredentialItemDto = { label: string; configured: boolean };
export const profileApi = {
  saveName: (firstname: string, lastname: string) => send<{ ok: true }>("PUT", "/api/profile", { firstname, lastname }),
  changePassword: (current: string, password: string) => call<{ ok: true }>("/api/profile/password", { current, password }),
};

export const credentialsApi = {
  list: () => call<{ items: CredentialItemDto[] }>("/api/credentials"),
};

export const billingApi = {
  history: () => call<BillingHistoryDto>("/api/billing-history"),
};

export const browseApi = {
  list: (q: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    return call<CourseListDto>(`/api/browse-courses?${params}`);
  },
};

export type AdvsafeCourseDto = {
  id: number; slug: string; title: string; subtitle: string; category: string; duration: string; enabled: boolean;
  code: string; fee: string; excerpt: string; image: string; banner: string; overview: string;
  outcomes: string[]; outline: string[];
};
export type AdvsafeCourseInput = Omit<AdvsafeCourseDto, "id" | "slug">;
export const ADVSAFE_CATEGORIES = [
  { slug: "first-aid", name: "First Aid" }, { slug: "fire-safety", name: "Fire Safety" },
  { slug: "traffic-control", name: "Traffic Control" }, { slug: "workplace-safety", name: "Workplace Safety" },
  { slug: "soft-skills", name: "Soft Skills" },
] as const;
export const advsafeCoursesApi = {
  get: (id: number) => call<AdvsafeCourseDto>(`/api/advsafe/courses/${id}`),
  save: (id: number, input: AdvsafeCourseInput) => call<AdvsafeCourseDto>(`/api/advsafe/courses/${id}`, input),
};

export type AdvsafeContentKind = "categories" | "blog" | "pages" | "faqs" | "classes" | "registrations";

export const advsafeContentApi = {
  list: (kind: AdvsafeContentKind) => call<Record<string, unknown>[]>(`/api/advsafe/content/${kind}`),
  get: (kind: AdvsafeContentKind, id: number) => call<Record<string, unknown>>(`/api/advsafe/content/${kind}/${id}`),
  save: (kind: AdvsafeContentKind, id: number, input: Record<string, unknown>) =>
    call<Record<string, unknown>>(`/api/advsafe/content/${kind}/${id}`, input),
};

export const coursesApi = {
  list: (q: string, status: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    return call<CourseListDto>(`/api/courses?${params}`);
  },
  setEnabled: (id: number, enabled: boolean) => call<{ ok: true; status: "Enabled" | "Disabled" }>(`/api/courses/${id}/status`, { enabled }),
  detail: (id: number) => call<CourseDetailDto>(`/api/courses/${id}`),
  description: (id: number) => call<{ body: string; hasLesson: boolean }>(`/api/courses/${id}/description`),
  badges: (id: number) => call<{ badges: string[] }>(`/api/courses/${id}/badges`),
  saveBadges: (id: number, badges: string[]) => call<{ ok: true; badges: string[] }>(`/api/courses/${id}/badges`, { badges }),
  lesson: (id: number) => call<LessonStateDto>(`/api/courses/${id}/lesson`),
  quiz: (id: number, quizId: number) => call<QuizDto>(`/api/courses/${id}/quizzes/${quizId}`),
  createQuiz: (id: number, input: { title: string; questions: QuizQuestionDto[] }) => call<QuizDto>(`/api/courses/${id}/quizzes`, input),
  saveQuiz: (id: number, quizId: number, input: { title: string; questions: QuizQuestionDto[] }) => call<QuizDto>(`/api/courses/${id}/quizzes/${quizId}`, input),
  saveLesson: (id: number, topics: LessonTopicDto[]) => call<{ ok: true } & LessonStateDto>(`/api/courses/${id}/lesson`, { topics }),
  seo: (id: number) => call<{ metaTitle: string; metaDescription: string; metaKeyword: string }>(`/api/courses/${id}/seo`),
  saveSeo: (id: number, seo: { metaTitle: string; metaDescription: string; metaKeyword: string }) =>
    call<{ ok: true; metaTitle: string; metaDescription: string; metaKeyword: string; warnings: string[] }>(`/api/courses/${id}/seo`, seo),
  saveDescription: (id: number, body: string) => call<{ ok: true; body: string; hasLesson: boolean }>(`/api/courses/${id}/description`, { body }),
  saveOverview: (id: number, input: { name: string; price: number; duration: number; levelId: number | null }) =>
    call<{ ok: true } & CourseDetailDto>(`/api/courses/${id}/overview`, input),
};

export type ScheduleType = "wsq" | "nonwsq";
export type ScheduleListRowDto = {
  id: number; title: string; scheduleType: ScheduleType; scheduleTypeLabel: string; durationCode: string;
  isActive: boolean; activeProducts: number; disabledProducts: number; products: number;
};
export type DistributionCourseDto = { id: number; sku: string; name: string; demand: number };
export type DistributionTemplateDto = {
  id: number; title: string; code: string; label: string; type: ScheduleType; letter: string; isActive: boolean;
  balanceable: boolean; runs: number; demand: number; courses: DistributionCourseDto[];
};
export type DistributionReportDto = {
  series: { letter: string; label: string; schedules: number; courses: number; demand: number; runs: number; ratio: number; templateIds: number[] }[];
  templates: DistributionTemplateDto[];
  moves: { letter: string; course: DistributionCourseDto; from: string; fromCount: number; to: string; toCount: number }[];
  recommendations: { kind: "Load" | "Frequency" | "Capacity" | "Demand"; text: string }[];
};

export const schedulesApi = {
  list: (type: string) => call<{ rows: ScheduleListRowDto[] }>(`/api/schedules${type ? "?type=" + type : ""}`),
  distribution: (type: string) => call<DistributionReportDto>(`/api/schedules/distribution${type ? "?type=" + type : ""}`),
};

export type AttendanceSessionDto = { key: string; day: number; ampm: string; date: string; label: string };
export type AttendanceMarkDto = { present: boolean; minutes: number | null; reason: string };
export type AttendanceLearnerDto = {
  name: string; email: string; phone: string; isWalkin: boolean; marks: Record<string, AttendanceMarkDto>; sessionsPresent: number;
};
export type AttendanceViewDto = {
  run: { runId: number; classId: string; courseSku: string; courseTitle: string; productId: number;
    startDate: string; endDate: string; startTime: string; endTime: string };
  sessionSource: "handover" | "order dates" | "date span";
  sessions: AttendanceSessionDto[];
  roster: AttendanceLearnerDto[];
};

export type CertificateLearnerDto = {
  email: string; name: string; phone: string; presentSessions: number; attendancePct: number;
  meetsAttendance: boolean; certStatus: string; certNo: string; sentAt: string;
};
export type CertificateRosterDto = { thresholdPct: number; totalSessions: number; learners: CertificateLearnerDto[] };

export const certificatesApi = {
  roster: (runId: number) => call<CertificateRosterDto>(`/api/certificates/${runId}`),
};

export type SalesPage<T> = { page: number; pages: number; total: number; rows: T[] };
export type InvoiceRowDto = {
  id: number; invoiceNumber: string; orderNumber: string; billingName: string;
  grandTotal: number; currency: string; state: string; createdAt: string;
};
export type TransactionRowDto = {
  id: number; orderNumber: string; transactionId: string; parentTransactionId: string;
  type: string; isClosed: boolean; createdAt: string;
};

export type StoreRowDto = { storeId: number; website: string; group: string; store: string; code: string; active: boolean };
export type OrderStatusRowDto = { status: string; label: string; state: string; isDefault: boolean };
export type EmailTemplateRowDto = { id: number; name: string; subject: string; type: string; addedAt: string; updatedAt: string };
export type CurrencySymbolRowDto = { code: string; symbol: string };
export type IndexerRowDto = { id: number; code: string; mode: string; status: string; updateRequired: boolean; endedAt: string };
export type CurrencyRatesDto = { base: string; allowed: string[]; rates: { from: string; to: string; rate: number }[] };
export const systemApi = {
  stores: () => call<{ rows: StoreRowDto[] }>("/api/system/stores"),
  orderStatuses: () => call<{ rows: OrderStatusRowDto[] }>("/api/system/order-statuses"),
  emailTemplates: (q: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    return call<SalesPage<EmailTemplateRowDto>>(`/api/system/email-templates?${params}`);
  },
  currencyRates: () => call<CurrencyRatesDto>("/api/system/currency-rates"),
  indexers: () => call<{ rows: IndexerRowDto[] }>("/api/system/indexers"),
  currencySymbols: () => call<{ rows: CurrencySymbolRowDto[] }>("/api/system/currency-symbols"),
};

export type LeadRowDto = {
  id: number; createdAt: string; name: string; email: string; telephone: string; company: string;
  topic: string; pax: string; dates: string; message: string; status: string;
};
export type LeadKindDto = "general" | "corporate" | "customised";
export const leadsApi = {
  list: (kind: LeadKindDto, q: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    return call<SalesPage<LeadRowDto>>(`/api/leads/${kind}?${params}`);
  },
};

export type FeaturedReviewRowDto = {
  id: number; createdAt: string; nickname: string; course: string; sku: string; quote: string; score: number; approved: boolean;
};
export type FeaturedReviewListDto = SalesPage<FeaturedReviewRowDto> & { live: number; hidden: number };
export const reviewsApi = {
  featured: (page: number) => call<FeaturedReviewListDto>(`/api/reviews/featured?page=${page}`),
};

export type SearchTermRowDto = {
  id: number; term: string; results: number; uses: number; synonymFor: string; redirect: string; displayInTerms: boolean; updatedAt: string;
};
export const searchTermsApi = {
  list: (q: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    return call<SalesPage<SearchTermRowDto>>(`/api/search-terms?${params}`);
  },
};

export type UrlRewriteRowDto = { id: number; type: string; idPath: string; requestPath: string; targetPath: string; options: string };
export const urlRewritesApi = {
  list: (q: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    return call<SalesPage<UrlRewriteRowDto>>(`/api/url-rewrites?${params}`);
  },
};

export type SitemapRowDto = { id: number; filename: string; path: string; link: string; generatedAt: string };
export const sitemapsApi = {
  list: () => call<{ rows: SitemapRowDto[] }>("/api/sitemaps"),
};

export type HiringRowDto = {
  id: number; createdAt: string; name: string; email: string; telephone: string; roles: string; nationality: string;
  institution: string; race: string; gender: string; qualification: string; maritalStatus: string; ageRange: string;
  yearsExperience: string; expertise: string; linkedin: string; message: string; status: string;
};
export type HiringTypeDto = "hiring" | "associate" | "interns";
export const hiringApi = {
  list: (type: HiringTypeDto, q: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    return call<SalesPage<HiringRowDto>>(`/api/hiring/${type}?${params}`);
  },
};

export type AffiliateRowDto = {
  id: number; name: string; code: string; email: string; phone: string; active: boolean; clicks: number;
  commission: number; referrals: number; attended: number; payable: number; paid: number; trackingPath: string;
};
export const affiliatesApi = {
  list: () => call<{ rows: AffiliateRowDto[] }>("/api/affiliates"),
};

export type CatalogRuleRowDto = { id: number; name: string; from: string; to: string; active: boolean; priority: number; action: string; discount: number };
export type CartRuleRowDto = { id: number; name: string; from: string; to: string; active: boolean; priority: number; timesUsed: number };
export const promotionsApi = {
  catalog: () => call<{ rows: CatalogRuleRowDto[] }>("/api/promotions/catalog"),
  cart: () => call<{ rows: CartRuleRowDto[] }>("/api/promotions/cart"),
};

export type FormTemplateRowDto = { id: number; title: string; active: boolean; sections: number; questions: number; updatedAt: string };
export const formTemplatesApi = {
  list: () => call<{ rows: FormTemplateRowDto[] }>("/api/form-templates"),
};

// Admin lists (read only). Each returns the SalesPage shape; the rows are typed in the list pages.
function listQuery(q: string, page: number): string {
  const params = new URLSearchParams({ page: String(page) });
  if (q.trim()) params.set("q", q.trim());
  return params.toString();
}
export type AdminDashboardDto = {
  today: string; ongoing: number; upcoming: number; completed: number; learnersOngoing: number;
};
export const adminDashboardApi = {
  get: () => call<AdminDashboardDto>("/api/dashboard/admin"),
};
export const adminListsApi = {
  reschedules: (q: string, page: number) => call<SalesPage<RescheduleRowDto>>(`/api/requests/reschedule?${listQuery(q, page)}`),
  refunds: (q: string, page: number) => call<SalesPage<RefundRowDto>>(`/api/requests/refund?${listQuery(q, page)}`),
  cmsPages: (q: string, page: number) => call<SalesPage<CmsPageRowDto>>(`/api/cms-pages?${listQuery(q, page)}`),
  learnerGroups: (q: string, page: number) => call<SalesPage<LearnerGroupRowDto>>(`/api/learner-groups?${listQuery(q, page)}`),
  cacheTypes: (q: string, page: number) => call<SalesPage<CacheTypeRowDto>>(`/api/cache-types?${listQuery(q, page)}`),
  allReviews: (_q: string, page: number) => call<SalesPage<AllReviewRowDto>>(`/api/reviews/all?page=${page}`),
};
export type RescheduleRowDto = {
  id: number; createdAt: string; name: string; nric: string; email: string; telephone: string; course: string;
  courseCode: string; courseStart: string; nextStart: string; isWsq: boolean; status: string; lmsStatus: string; message: string;
};
export type RefundRowDto = {
  id: number; createdAt: string; name: string; nric: string; email: string; telephone: string; course: string;
  courseCode: string; orderRef: string; netPaid: number; skillsfutureClaimed: number; refundAmount: number;
  source: string; status: string; message: string;
};
export type CmsPageRowDto = { id: number; title: string; identifier: string; active: boolean; updatedAt: string };
export type LearnerGroupRowDto = { id: number; code: string; members: number };
export type CacheTypeRowDto = { id: number; code: string; label: string; module: string; setting: string };
export type AllReviewRowDto = {
  id: number; createdAt: string; nickname: string; sku: string; course: string; status: string; featured: boolean;
  quote: string; score: number;
};

export const salesApi = {
  invoices: (q: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    return call<SalesPage<InvoiceRowDto>>(`/api/invoices?${params}`);
  },
  transactions: (q: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    return call<SalesPage<TransactionRowDto>>(`/api/transactions?${params}`);
  },
};

export type ProformaOrderDto = {
  orderId: number; increment: string; created: string; customer: string; grand: string; courses: string[]; selfSponsored: boolean;
};

export const proformaApi = {
  lookup: (orderNo: string) => call<{ orders: ProformaOrderDto[] }>(`/api/proforma?order_no=${encodeURIComponent(orderNo.trim())}`),
};

export const attendanceApi = {
  view: (runId: number) => call<AttendanceViewDto>(`/api/attendance/${runId}`),
};

export const classesApi = {
  list:(bucket: string, q: string, page: number, scope?: "trainer" | "learner") => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    const base = scope === "trainer" ? "my-classes" : scope === "learner" ? "learner-classes" : "classes";
    return call<ClassListDto>(`/api/${base}/${bucket}?${params}`);
  },
  detail: (runId: number) => call<ClassDetailDto>(`/api/classes/run/${runId}`),
  create: (body: ClassCreateDto) => call<{ ok: true; runId: number; classId: string; trainerAdded: boolean; trainerRequested: boolean }>("/api/classes", body),
  assignTrainer: (runId: number, userId: number) => call<{ ok: true; classId: string; trainer: string }>(`/api/classes/run/${runId}/trainer`, { user_id: userId }),
  addLearner: (runId: number, email: string, name: string) => call<{ ok: true; classId: string; learner: string }>(`/api/classes/run/${runId}/learners`, { email, name }),
  update: (runId: number, body: ClassEditDto) => send<{ ok: true; classId: string; changed: string[] }>("PATCH", `/api/classes/run/${runId}`, body),
};

/** Fields the edit form sends. Dates and times are not editable yet (see admin-api classWrites). */
export type ClassEditDto = {
  venue_block: string; venue_street: string; venue_building: string; venue_floor: string; venue_unit: string;
  postal_code: string; room: string; reg_open_date: string; reg_close_date: string; wheelchair: boolean;
  mode_of_training: number; admin_email: string; virtual_link: string; vacancy: string;
};
export type ClassCreateDto = ClassEditDto & {
  course_sku: string; start_date: string; end_date: string; start_time: string; end_time: string; trainer_user_id: number;
};

export const usersApi = {
  list: (view: string, q: string, status: string, page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    return call<UserList>(`/api/users/${view}?${params}`);
  },
  detail: (id: number) => call<StaffDetailDto>(`/api/users/staff/${id}`),
  create: (body: StaffInputDto) => call<{ ok: true; id: number }>("/api/users/staff", body),
  update: (id: number, body: Partial<StaffInputDto>) => send<{ ok: true }>("PATCH", `/api/users/staff/${id}`, body),
  toggle: (id: number) => call<{ ok: true; active: boolean }>(`/api/users/staff/${id}/toggle`, {}),
  remove: (id: number) => send<{ ok: true }>("DELETE", `/api/users/staff/${id}`),
  createLearner: (body: { firstname: string; lastname: string; email: string }) =>
    call<{ ok: true; id: number }>("/api/users/learners", body),
  importFromLms: () =>
    call<{ ok: true; fetched: number; created: number; rolesAdded: number; skipped: number; errors: number; errorMessages: string[] }>("/api/trainer-import", {}),
  calendarEmails: (id: number) => call<{ emails: string[] }>(`/api/users/staff/${id}/calendar-emails`),
  saveCalendarEmails: (id: number, emails: string, original: string) =>
    call<{ ok: true; emails: string[] }>(`/api/users/staff/${id}/calendar-emails`, { emails, original }),
};

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (json as { error?: string }).error ?? "Something went wrong.");
  return json as T;
}

// Developer catalogue reads (read only): funding tags, product attributes, and the category tree.
export type FundingTagRowDto = { id: number; name: string; status: string; uses: number; products: number };
export type AttributeRowDto = {
  id: number; code: string; label: string; input: string; backendType: string; scope: string;
  visibleOnFront: boolean; searchable: boolean; filterable: boolean; comparable: boolean;
};
export type CategoryNodeDto = { id: number; name: string; depth: number; active: boolean; products: number; children: number };

export const catalogApi = {
  fundingTags: (q: string, page: number) => call<SalesPage<FundingTagRowDto>>(`/api/funding-tags?${listQuery(q, page)}`),
  attributes: (q: string, page: number) => call<SalesPage<AttributeRowDto>>(`/api/attributes?${listQuery(q, page)}`),
  categories: () => call<{ rows: CategoryNodeDto[] }>("/api/categories"),
};

// Marketing Dashboard (read only): local lead and blog figures.
export type MarketingDashboardDto = {
  leadsLast30d: number; leadsBySource: { source: string; count: number }[]; blogsLast30d: number;
};
export const marketingDashboardApi = {
  get: () => call<MarketingDashboardDto>("/api/marketing/dashboard"),
};

// Marketing Dashboard ranked cards (read only): views, sign-ups, search terms for a period (months or "all") and top N.
export type TopKeyDto = "views" | "signups" | "searches";
export type TopItemDto = { id: number; name: string; sku: string; value: number; results: number | null };
export type TopListDto = { key: TopKeyDto; period: string; type: string; since: string | null; rows: TopItemDto[] };
// Marketing Dashboard "Latest" cards (read only).
export type LatestSignupDto = {
  id: number; orderNumber: string; createdAt: string; learner: string; email: string; courseName: string; sku: string; type: "funded" | "nonwsq";
};
export type LatestSearchDto = { id: number; term: string; results: number; popularity: number; updatedAt: string; type: "hit" | "zero" };
export const marketingLatestApi = {
  signups: (type: string, n: number) =>
    call<{ rows: LatestSignupDto[] }>(`/api/marketing/latest-signups?type=${encodeURIComponent(type)}&n=${n}`),
  searches: (filter: string, n: number) =>
    call<{ rows: LatestSearchDto[] }>(`/api/marketing/latest-searches?filter=${encodeURIComponent(filter)}&n=${n}`),
};
export const marketingTopApi = {
  list: (key: TopKeyDto, period: string, n: number, type: string) =>
    call<TopListDto>(`/api/marketing/top?key=${key}&period=${encodeURIComponent(period)}&n=${n}&type=${encodeURIComponent(type)}`),
};

// API Summary (read only): endpoint docs and whether each auth key is set on this site.
export type ApiEndpointDto = { method: string; path: string; authKey: string | null; title: string; description: string };
export type ApiCategoryDto = { title: string; description: string; endpoints: ApiEndpointDto[] };
export type ApiKeyDto = { id: string; label: string; header: string; configPath: string; set: boolean };
export type ApiSummaryDto = { endpointTotal: number; categories: ApiCategoryDto[]; keys: ApiKeyDto[] };
export const apiSummaryApi = {
  get: () => call<ApiSummaryDto>("/api/api-summary"),
};

// Blog & SMM → Blog Posts (read only).
export type BlogPostRowDto = {
  id: number; title: string; slug: string; status: string; statusCode: number;
  scheduledFor: string; publishedAt: string; updatedAt: string; likes: number; ctaCourses: string;
};
export const blogApi = {
  posts: (q: string, page: number, status: string) => {
    const params = new URLSearchParams({ page: String(page) });
    if (q.trim()) params.set("q", q.trim());
    if (status !== "") params.set("status", status);
    return call<SalesPage<BlogPostRowDto>>(`/api/blog/posts?${params.toString()}`);
  },
};

// System → Cron Jobs (read only): heartbeat and the latest runs.
export type CronRunDto = { id: number; jobCode: string; status: string; scheduledAt: string; executedAt: string; finishedAt: string; messages: string };
export type CronStatusDto = { lastExecutedAt: string; overduePending: number; errorsLastDay: number; runs: CronRunDto[] };
export const cronJobsApi = {
  get: () => call<CronStatusDto>("/api/cron-jobs"),
  configured: () => call<ConfiguredJobsDto>("/api/cron-jobs/configured"),
  marketingLog: () => call<{ found: boolean; lines: string[] }>("/api/cron-jobs/marketing-log"),
};
export type ConfiguredJobDto = {
  code: string; schedule: string; runModel: string; lastRunAt: string; lastStatus: string; lastMessage: string;
};
export type ConfiguredJobsDto = { configFound: boolean; jobs: ConfiguredJobDto[] };

// Bulk AI Covers → candidate list (read only). Default is the WSQ (TGS-) courses, as the PHP page.
export type CoverCandidateDto = { id: number; sku: string; name: string; coverUrl: string; hasCover: boolean };
export const coversApi = {
  // mode: "wsq" (enabled WSQ courses), "missing" (enabled WSQ courses with no cover), "all" (every enabled course).
  bulk: (q: string, page: number, mode: string) => {
    const scope = mode === "all" ? "wsq_only=0" : mode === "missing" ? "wsq_only=1&missing_only=1" : "wsq_only=1";
    return call<SalesPage<CoverCandidateDto>>(`/api/covers/bulk?${listQuery(q, page)}&${scope}`);
  },
};

// System → Audit Issues (read only).
export type AuditIssueRowDto = {
  id: number; status: string; statusLabel: string; severity: string; category: string; title: string;
  detail: string; entity: string; source: string; foundAt: string; fixSummary: string;
};
export const auditIssuesApi = {
  list: (q: string, page: number, status: string) =>
    call<SalesPage<AuditIssueRowDto>>(`/api/audit-issues?${listQuery(q, page)}${status ? `&status=${encodeURIComponent(status)}` : ""}`),
  scanners: () => call<{ scanners: AuditScannerDto[] }>("/api/audit-issues/scanners"),
};
export type AuditScannerDto = { code: string; label: string; cron: string; lastRunAt: string; logged: number; fixed: number; status: string };

// Trainer → Ed Tools … Virtual Tools (read only): one group of external tool links.
export type ToolGroupDto = { id: string; label: string; tools: { label: string; url: string }[] };
export const toolsApi = {
  group: (id: string) => call<ToolGroupDto>(`/api/tools/${encodeURIComponent(id)}`),
};
