import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { api } from "./api";
import type { Me, Nav, NavItem } from "./api";
import { LoginPage } from "./LoginPage";
import { UsersPage } from "./UsersPage";
import { ClassesPage } from "./ClassesPage";
import { CalendarPage } from "./CalendarPage";
import { RegistrationsPage } from "./RegistrationsPage";
import { CoursesPage } from "./CoursesPage";
import { SchedulesPage } from "./SchedulesPage";
import { EAttendancePage } from "./EAttendancePage";
import { SalesListPage } from "./SalesPage";
import { SystemListPage } from "./SystemPages";
import { LeadsPage } from "./LeadsPage";
import { FeaturedReviewsPage } from "./FeaturedReviewsPage";
import { SearchTermsPage } from "./SearchTermsPage";
import { UrlRewritesPage } from "./UrlRewritesPage";
import { SitemapsPage } from "./SitemapsPage";
import { HiringPage } from "./HiringPage";
import { AffiliatesPage } from "./AffiliatesPage";
import { PriceRulesPage } from "./PriceRulesPage";
import { FormTemplatesPage } from "./FormTemplatesPage";
import { RescheduleRequestsPage, WithdrawalRefundPage, CmsPagesPage, AllReviewsPage, LearnerGroupsPage, CacheTypesPage } from "./AdminListPages";
import { ProformaPage } from "./ProformaPage";
import { CategoriesPage, AttributesPage, FundingTagsPage } from "./CatalogPages";
import { MarketingDashboardPage } from "./MarketingDashboardPage";
import { AdminDashboardPage } from "./AdminDashboardPage";
import { ApiSummaryPage } from "./ApiSummaryPage";
import { BlogPostsPage } from "./BlogPostsPage";
import { CronJobsPage } from "./CronJobsPage";
import { BulkCoversPage } from "./BulkCoversPage";
import { AuditIssuesPage } from "./AuditIssuesPage";
import { ToolsPage } from "./ToolsPage";
import { getThemePref, setThemePref } from "./theme";
import type { ThemePref } from "./theme";

type Phase =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "pick-role"; me: Me }
  | { kind: "shell"; me: Me; nav: Nav };

export function App() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const me = await api.me();
      if (me.forcePasswordChange) {
        setPhase({ kind: "signed-out" });
        return;
      }
      if (me.needsRoleSelect || !me.activeRole) {
        setPhase({ kind: "pick-role", me });
        return;
      }
      const nav = await api.nav();
      setPhase({ kind: "shell", me, nav });
    } catch {
      setPhase({ kind: "signed-out" });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (phase.kind === "loading") return <div className="login-wrap muted">Loading…</div>;
  if (phase.kind === "signed-out") return <LoginPage onSignedIn={load} />;
  if (phase.kind === "pick-role") return <RolePicker me={phase.me} onChosen={load} onSignOut={() => { api.logout().then(load); }} />;
  return <Shell me={phase.me} nav={phase.nav} onRoleChanged={load} onSignOut={() => { api.logout().then(load); }} />;
}

function RolePicker({ me, onChosen, onSignOut }: { me: Me; onChosen: () => void; onSignOut: () => void }) {
  const [error, setError] = useState("");
  async function choose(role: string) {
    setError("");
    try {
      await api.chooseRole(role);
      onChosen();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch role.");
    }
  }
  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>Choose a role</h1>
        <p className="sub">Signed in as {me.user?.name}. Pick the role to work in.</p>
        <div className="role-list">
          {me.roles.map((r) => (
            <button key={r.code} className="role-option" onClick={() => choose(r.code)}>
              <strong>{r.label}</strong>
              <span>Open the {r.label} menu</span>
            </button>
          ))}
        </div>
        <div className="row-end" style={{ marginTop: 14 }}>
          <span className="msg-error">{error}</span>
          <button className="btn-link btn" onClick={onSignOut}>Sign out</button>
        </div>
      </div>
    </div>
  );
}

/** Live screens by menu id. Each one reads the active role from the server; the menu only decides what is shown. */
const screens: Record<string, (ctx: { actorId: number; isTrainingProvider: boolean }) => ReactNode> = {
  "admin-users": (c) => <UsersPage view="admin" actorId={c.actorId} isTrainingProvider={c.isTrainingProvider} />,
  "manage-learners": (c) => <UsersPage view="learner" actorId={c.actorId} isTrainingProvider={c.isTrainingProvider} />,
  "manage-trainers": (c) => <UsersPage view="trainer" actorId={c.actorId} isTrainingProvider={c.isTrainingProvider} />,
  classes: () => <ClassesPage key="all" bucket="all" />,
  "class-ongoing": () => <ClassesPage key="ongoing" bucket="ongoing" />,
  "class-upcoming": () => <ClassesPage key="upcoming" bucket="upcoming" />,
  "class-completed": () => <ClassesPage key="completed" bucket="completed" />,
  "class-create": () => <ClassesPage key="create" bucket="all" startCreate />,
  "admin-calendar": () => <CalendarPage />,
  registrations: () => <RegistrationsPage />,
  "manage-courses": () => <CoursesPage />,
  "e-attendance": () => <EAttendancePage />,
  invoices: () => <SalesListPage mode="invoices" />,
  transactions: () => <SalesListPage mode="transactions" />,
  stores: () => <SystemListPage mode="stores" />,
  "order-statuses": () => <SystemListPage mode="order-statuses" />,
  "currency-rates": () => <SystemListPage mode="currency-rates" />,
  "email-templates": () => <SystemListPage mode="email-templates" />,
  index: () => <SystemListPage mode="index" />,
  "leads-general": () => <LeadsPage key="general" kind="general" />,
  "leads-corporate": () => <LeadsPage key="corporate" kind="corporate" />,
  "leads-customised": () => <LeadsPage key="customised" kind="customised" />,
  "reviews-featured": () => <FeaturedReviewsPage />,
  "search-terms": () => <SearchTermsPage />,
  "url-rewrite": () => <UrlRewritesPage />,
  sitemap: () => <SitemapsPage />,
  "hiring-full-time": () => <HiringPage key="hiring" type="hiring" />,
  "hiring-associate": () => <HiringPage key="associate" type="associate" />,
  "hiring-interns": () => <HiringPage key="interns" type="interns" />,
  affiliate: () => <AffiliatesPage />,
  "promo-catalog": () => <PriceRulesPage kind="catalog" />,
  "promo-cart": () => <PriceRulesPage kind="cart" />,
  "form-builder": () => <FormTemplatesPage />,
  "reschedule-requests": () => <RescheduleRequestsPage />,
  "withdrawal-refund": () => <WithdrawalRefundPage />,
  cms: () => <CmsPagesPage />,
  "reviews-all": () => <AllReviewsPage />,
  categories: () => <CategoriesPage />,
  attributes: () => <AttributesPage />,
  "funding-tags": () => <FundingTagsPage />,
  "marketing-dashboard": () => <MarketingDashboardPage />,
  dashboard: () => <AdminDashboardPage />,
  "learner-groups": () => <LearnerGroupsPage />,
  cache: () => <CacheTypesPage />,
  "api-summary": () => <ApiSummaryPage />,
  "currency-symbols": () => <SystemListPage mode="currency-symbols" />,
  blog: () => <BlogPostsPage />,
  "cron-jobs": () => <CronJobsPage />,
  "bulk-ai-covers": () => <BulkCoversPage />,
  "audit-issues": () => <AuditIssuesPage />,
  "ed-tools": () => <ToolsPage groupId="ed-tools" />,
  "project-mgt": () => <ToolsPage groupId="project-mgt" />,
  "six-sigma": () => <ToolsPage groupId="six-sigma" />,
  "cyber-security": () => <ToolsPage groupId="cyber-security" />,
  networking: () => <ToolsPage groupId="networking" />,
  "finance-tools": () => <ToolsPage groupId="finance-tools" />,
  "hr-tools": () => <ToolsPage groupId="hr-tools" />,
  "data-analytics": () => <ToolsPage groupId="data-analytics" />,
  "ml-tools": () => <ToolsPage groupId="ml-tools" />,
  statistical: () => <ToolsPage groupId="statistical" />,
  doe: () => <ToolsPage groupId="doe" />,
  spc: () => <ToolsPage groupId="spc" />,
  sustainability: () => <ToolsPage groupId="sustainability" />,
  blockchain: () => <ToolsPage groupId="blockchain" />,
  quantum: () => <ToolsPage groupId="quantum" />,
  genai: () => <ToolsPage groupId="genai" />,
  "agentic-ai": () => <ToolsPage groupId="agentic-ai" />,
  "virtual-tools": () => <ToolsPage groupId="virtual-tools" />,
  proforma: () => <ProformaPage />,
  "schedules-all": () => <SchedulesPage mode="all" />,
  "schedule-distribution": () => <SchedulesPage mode="distribution" />,
  "trainer-calendar": () => <CalendarPage title="Trainer Calendar" />,
  "learner-calendar": () => <CalendarPage title="Learner Calendar" />,
};

function Shell({ me, nav, onRoleChanged, onSignOut }: { me: Me; nav: Nav; onRoleChanged: () => void; onSignOut: () => void }) {
  const [selected, setSelected] = useState<NavItem | null>(null);
  const [pref, setPref] = useState<ThemePref>(getThemePref());
  const activeLabel = me.roles.find((r) => r.code === nav.role)?.label ?? nav.role;
  const otherRoles = me.roles.filter((r) => r.code !== nav.role);

  return (
    <>
      <header className="topbar">
        <div className="brand">Advance Safe Consultants <span>Management System</span></div>
        <div className="topbar-right">
          <div className="theme-switch" role="group" aria-label="Theme">
            {(["system", "light", "dark"] as const).map((t) => (
              <button key={t} aria-pressed={pref === t} onClick={() => { setThemePref(t); setPref(t); }}>
                {t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
          <span className="role-pill">{activeLabel}</span>
          {otherRoles.length > 0 && (
            <select
              className="input"
              style={{ height: 28, padding: "2px 8px", fontSize: 12 }}
              aria-label="Switch role"
              value=""
              onChange={async (e) => {
                await api.chooseRole(e.target.value);
                onRoleChanged();
              }}
            >
              <option value="" disabled>Switch role…</option>
              {otherRoles.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
            </select>
          )}
          <button className="btn" style={{ height: 28, fontSize: 12 }} onClick={onSignOut}>Sign out</button>
        </div>
      </header>

      <nav className="sidebar" aria-label="Admin menu">
        {nav.sections.map((section) => (
          <div key={section.label}>
            <div className="nav-section">{section.label}</div>
            {section.items.map((item) => (
              <button
                key={`${item.id}-${item.label}`}
                className={"nav-item" + (selected?.id === item.id ? " active" : "")}
                onClick={() => setSelected(item)}
              >
                <span className="dot" aria-hidden="true" />
                <span className="label">{item.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>

      <main className="content">
        {selected && screens[selected.id] ? (
          screens[selected.id]({ actorId: me.user?.id ?? 0, isTrainingProvider: nav.role === "training_provider" })
        ) : selected ? (
          <section>
            <h1 className="page-title">{selected.label}</h1>
            <div className="card placeholder-note">
              <p className="muted" style={{ margin: 0 }}>
                This screen is not converted yet. It is planned for its slice in
                docs/react-analysis/conversion-plan.md.
              </p>
            </div>
          </section>
        ) : (
          <section>
            <h1 className="page-title">{activeLabel} dashboard</h1>
            <div className="card placeholder-note">
              <dl className="kv">
                <dt>Signed in as</dt><dd>{me.user?.name} ({me.user?.email})</dd>
                <dt>Role</dt><dd>{activeLabel}</dd>
                <dt>Menu items</dt><dd>{nav.sections.reduce((n, s) => n + s.items.length, 0)}</dd>
              </dl>
              <p className="muted" style={{ marginTop: 12 }}>Choose an item from the menu.</p>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
