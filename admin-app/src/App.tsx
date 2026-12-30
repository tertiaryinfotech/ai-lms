import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { api } from "./api";
import type { Me, Nav, NavItem, NavSection, ToolGroupDto } from "./api";
import { toolsApi } from "./api";
import { LoginPage } from "./LoginPage";
import { UsersPage } from "./UsersPage";
import { ClassesPage } from "./ClassesPage";
import { BrowseCoursesPage } from "./BrowseCoursesPage";
import { BillingHistoryPage } from "./BillingHistoryPage";
import { CertificateHistoryPage } from "./CertificateHistoryPage";
import { CredentialsPage } from "./CredentialsPage";
import { HelpSupportPage, ProfilePage } from "./AccountPages";
import { Spinner } from "./Spinner";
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
import { RescheduleRequestsPage, WithdrawalRefundPage, AllReviewsPage, LearnerGroupsPage, CacheTypesPage } from "./AdminListPages";
import { ProformaPage } from "./ProformaPage";
import { AttributesPage, FundingTagsPage } from "./CatalogPages";
import { MarketingDashboardPage } from "./MarketingDashboardPage";
import { AdminDashboardPage } from "./AdminDashboardPage";
import { ApiSummaryPage } from "./ApiSummaryPage";
import { AdvsafeContentPage } from "./AdvsafeContentPage";
import { CronJobsPage } from "./CronJobsPage";
import { BulkCoversPage } from "./BulkCoversPage";
import { AuditIssuesPage } from "./AuditIssuesPage";
import { ToolsPage } from "./ToolsPage";
import { NavIcon } from "./NavIcon";
import { getThemePref, setThemePref } from "./theme";
import type { ThemePref } from "./theme";
import { ROLE_ICONS, ROLE_DESCRIPTIONS } from "./roleIcons";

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

  if (phase.kind === "loading") return <div className="login-wrap"><Spinner /></div>;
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
    <div className="role-select-page">
      <div className="role-select-card">
        <div className="rs-logo">
          <img src="/advance-safe-logo.png" alt="Advance Safe Consultants" />
        </div>
        <h1 className="rs-title">Advance Safe Consultants</h1>
        <p className="rs-subtitle">Management System</p>
        <p className="rs-welcome">Welcome back, {me.user?.name}!</p>
        <p className="rs-instruction">You have access to multiple roles. Please select one to continue:</p>
        {me.roles.map((r) => (
          <button key={r.code} type="button" className="role-card" onClick={() => choose(r.code)}>
            <span className="role-card-icon" dangerouslySetInnerHTML={{ __html: ROLE_ICONS[r.code] ?? "" }} />
            <div className="role-card-info">
              <div className="role-card-name">{r.label}</div>
              {ROLE_DESCRIPTIONS[r.code] && <div className="role-card-desc">{ROLE_DESCRIPTIONS[r.code]}</div>}
            </div>
            <span className="role-card-arrow">&#x203A;</span>
          </button>
        ))}
        <p className="msg-error rs-error">{error}</p>
        <div className="rs-footer">
          <button type="button" className="rs-signout" onClick={onSignOut}>Sign in with a different account</button>
          <div className="rs-site-link">
            Browse our courses at<br />
            <a href="https://advsafe-site.vercel.app/">https://advsafe-site.vercel.app/</a>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Live screens by menu id. Each one reads the active role from the server; the menu only decides what is shown. */
const screens: Record<string, (ctx: { actorId: number; isTrainingProvider: boolean; role: string }) => ReactNode> = {
  "admin-users": (c) => <UsersPage view="admin" actorId={c.actorId} isTrainingProvider={c.isTrainingProvider} />,
  "manage-learners": (c) => <UsersPage view="learner" actorId={c.actorId} isTrainingProvider={c.isTrainingProvider} />,
  "manage-trainers": (c) => <UsersPage view="trainer" actorId={c.actorId} isTrainingProvider={c.isTrainingProvider} />,
  classes: () => <ClassesPage key="all" bucket="all" />,
  "browse-courses": () => <BrowseCoursesPage />,
  "billing-history": () => <BillingHistoryPage />,
  "certificate-history": () => <CertificateHistoryPage />,
  credentials: () => <CredentialsPage />,
  "my-classes": ({ role }) => <ClassesPage key="my-classes" bucket="all" scope={role === "learner" ? "learner" : "trainer"} />,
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
  cms: () => <AdvsafeContentPage kind="pages" />,
  faqs: () => <AdvsafeContentPage kind="faqs" />,
  schedules: () => <AdvsafeContentPage kind="classes" />,
  "website-registrations": () => <AdvsafeContentPage kind="registrations" />,
  "reviews-all": () => <AllReviewsPage />,
  categories: () => <AdvsafeContentPage kind="categories" />,
  attributes: () => <AttributesPage />,
  "funding-tags": () => <FundingTagsPage />,
  "marketing-dashboard": () => <MarketingDashboardPage />,
  dashboard: () => <AdminDashboardPage />,
  "tp-dashboard": () => <AdminDashboardPage title="TP Dashboard" />,
  "learner-groups": () => <LearnerGroupsPage />,
  cache: () => <CacheTypesPage />,
  "api-summary": () => <ApiSummaryPage />,
  "currency-symbols": () => <SystemListPage mode="currency-symbols" />,
  blog: () => <AdvsafeContentPage kind="blog" />,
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

const NEXT_THEME: Record<ThemePref, ThemePref> = { system: "light", light: "dark", dark: "system" };
const THEME_GLYPH: Record<ThemePref, string> = { system: "◐", light: "☀", dark: "☾" };
// Simple line icons (24×24 grid) for the Switch role panel.
const ROLE_ICON: Record<string, string> = {
  learner: "M22 10L12 5 2 10l10 5 10-5z M6 12v5c3 2 9 2 12 0v-5",
  trainer: "M3 4h18v12H3z M12 16v4 M8 20h8",
  admin: "M4 21v-6 M4 11V3 M12 21v-10 M12 7V3 M20 21v-4 M20 13V3 M2 15h4 M10 7h4 M18 17h4",
  training_provider: "M4 2h16v20H4z M9 6h2 M13 6h2 M9 10h2 M13 10h2 M9 14h2 M13 14h2 M10 22v-4h4v4",
  developer: "M16 18l6-6-6-6 M8 6l-6 6 6 6",
  marketing: "M3 11v2h4l9 5V6L7 11H3z M19 9a3 3 0 010 6",
};

const TOOL_GROUP_IDS = new Set([
  "agentic-ai", "blockchain", "cyber-security", "data-analytics", "doe", "ed-tools", "finance-tools", "genai", "hr-tools",
  "ml-tools", "networking", "project-mgt", "quantum", "six-sigma", "spc", "statistical", "sustainability", "virtual-tools",
]);

/** A tool group in the sidebar. Its tools open underneath, each in a new tab, as in ai-mms; the header still opens the group's page. */
function ToolGroupItem({ item, active, onSelect }: { item: NavItem; active: boolean; onSelect: (item: NavItem) => void }) {
  const [open, setOpen] = useState(false);
  const [tools, setTools] = useState<ToolGroupDto["tools"] | null>(null);
  const [error, setError] = useState("");

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && tools === null && !error) {
      toolsApi.group(item.id)
        .then((group) => setTools(group.tools))
        .catch((err) => setError(err instanceof Error ? err.message : "The tools could not be loaded."));
    }
  };

  return (
    <>
      <button className={"nav-item" + (active ? " active" : "")} aria-expanded={open} onClick={() => { onSelect(item); toggle(); }}>
        <NavIcon id={item.id} />
        <span className="label">{item.label}</span>
        <svg className="nav-caret" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div className="nav-sub">
          {error && <span className="nav-sub-note">{error}</span>}
          {!error && tools === null && <Spinner inline label="Loading…" />}
          {tools?.map((tool) => (
            <a key={tool.url} className="nav-sub-item" href={tool.url} target="_blank" rel="noopener noreferrer">{tool.label}</a>
          ))}
        </div>
      )}
    </>
  );
}

/** One sidebar group. Groups after the first fold open and shut, as in ai-mms; the first group ("Menu") stays open. */
function SidebarSection({ section, folds, selectedId, onSelect }: {
  section: NavSection;
  folds: boolean;
  selectedId: string | null;
  onSelect: (item: NavItem) => void;
}) {
  const [open, setOpen] = useState(true);
  const body = (
    <>
      {section.items.map((item) =>
        TOOL_GROUP_IDS.has(item.id) ? (
          <ToolGroupItem key={`${item.id}-${item.label}`} item={item} active={selectedId === item.id} onSelect={onSelect} />
        ) : (
          <button
            key={`${item.id}-${item.label}`}
            className={"nav-item" + (selectedId === item.id ? " active" : "")}
            onClick={() => onSelect(item)}
          >
            <NavIcon id={item.id} />
            <span className="label">{item.label}</span>
          </button>
        ),
      )}
    </>
  );
  if (!folds) {
    return (
      <div>
        <div className="nav-section">{section.label}</div>
        {body}
      </div>
    );
  }
  return (
    <div>
      <button className="nav-section nav-fold" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>{section.label}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && body}
    </div>
  );
}

function Shell({ me, nav, onRoleChanged, onSignOut }: { me: Me; nav: Nav; onRoleChanged: () => void; onSignOut: () => void }) {
  const [selected, setSelected] = useState<NavItem | null>(null);
  const [accountView, setAccountView] = useState<"profile" | "help" | null>(null);
  const [pref, setPref] = useState<ThemePref>(getThemePref());
  const [menuOpen, setMenuOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const activeLabel = me.roles.find((r) => r.code === nav.role)?.label ?? nav.role;
  const initials = (me.user?.name ?? "?").split(" ").filter(Boolean).slice(0, 2).map((s) => s[0]).join("").toUpperCase();

  return (
    <>
      <header className="topbar">
        <div className="brand"><img src="/advance-safe-logo.png" alt="Advance Safe Consultants" height={32} style={{ display: "block", marginBottom: 4 }} /><span>Management System</span></div>
        <div className="topbar-right">
          <button
            className="icon-btn"
            aria-label={`Theme: ${pref}. Change theme`}
            title={`Theme: ${pref}`}
            onClick={() => { const next = NEXT_THEME[pref]; setThemePref(next); setPref(next); }}
          >
            {THEME_GLYPH[pref]}
          </button>
          <div className="role-switch">
            <button className="view-as" aria-haspopup="menu" aria-expanded={roleOpen} onClick={() => { setRoleOpen((open) => !open); setMenuOpen(false); }}>
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" fill="none" stroke="currentColor" strokeWidth="2" />
                <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
              <span className="view-as-label">View As:</span>
              <span className="view-as-value">{activeLabel}</span>
              <span aria-hidden="true">▾</span>
            </button>
            {roleOpen && (
              <>
                <div className="role-backdrop" onClick={() => setRoleOpen(false)} />
                <div className="role-menu" role="menu" aria-label="Switch role">
                  <div className="role-menu-title">Switch role</div>
                  {me.roles.map((r) => (
                    <button
                      key={r.code}
                      role="menuitemradio"
                      aria-checked={r.code === nav.role}
                      className={"role-item" + (r.code === nav.role ? " current" : "")}
                      onClick={async () => {
                        setRoleOpen(false);
                        if (r.code !== nav.role) {
                          await api.chooseRole(r.code);
                          onRoleChanged();
                        }
                      }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                        <path d={ROLE_ICON[r.code] ?? ROLE_ICON.learner} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span>{r.label}</span>
                      {r.code === nav.role && <span className="role-check" aria-hidden="true">✓</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="avatar-wrap">
            <button className="avatar" aria-label="Account menu" aria-expanded={menuOpen} onClick={() => { setMenuOpen((open) => !open); setRoleOpen(false); }}>
              {initials}
            </button>
            {menuOpen && (
              <div className="avatar-menu" role="menu">
                <div className="avatar-who">
                  <strong>{me.user?.name ?? "Signed in"}</strong>
                  {me.user?.email && <span>{me.user.email}</span>}
                </div>
                <button className="avatar-item" role="menuitem" onClick={() => { setAccountView("profile"); setMenuOpen(false); }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                  My Profile
                </button>
                <button className="avatar-item" role="menuitem" onClick={() => { setAccountView("help"); setMenuOpen(false); }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  Help and Support
                </button>
                <button className="avatar-item" role="menuitem" onClick={onSignOut}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <nav className="sidebar" aria-label="Admin menu">
        {nav.sections.map((section, index) => (
          <SidebarSection
            key={section.label}
            section={section}
            folds={index > 0}
            selectedId={selected?.id ?? null}
            onSelect={(item) => { setAccountView(null); setSelected(item); }}
          />
        ))}
      </nav>

      <main className="content">
        {accountView === "profile" ? <ProfilePage me={me} /> : accountView === "help" ? <HelpSupportPage /> : selected && screens[selected.id] ? (
          screens[selected.id]({ actorId: me.user?.id ?? 0, isTrainingProvider: nav.role === "training_provider", role: nav.role })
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
