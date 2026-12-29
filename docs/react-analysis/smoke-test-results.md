# Smoke test: every sidebar screen, both roles (2026-12-28)

Run in a browser against the local admin app (port 5175) and admin API (port 3300), signed in with the local test account.

- **OK**: the screen loaded with no console errors, no failed `/api/` calls and no visible error box. It does not check that the data is correct.
- **PLACEHOLDER**: the screen says "not converted yet".
- **ISSUES**: none in this run.

| Role | Status | Screen |
|---|---|---|
| admin | PLACEHOLDER | Admin Dashboard |
| admin | OK | Admin Calendar |
| admin | PLACEHOLDER | Agentic Workflows |
| admin | OK | Registrations |
| admin | OK | Invoices |
| admin | OK | Transactions |
| admin | OK | Pro Forma Invoice |
| admin | OK | Manage Learners |
| admin | OK | Manage Trainers |
| admin | OK | All Classes |
| admin | OK | Create New Class |
| admin | OK | Ongoing Classes |
| admin | OK | Upcoming Classes |
| admin | OK | Completed Classes |
| admin | OK | E-Attendance |
| admin | OK | Reschedule Requests |
| admin | OK | Withdrawal & Refund Requests |
| admin | PLACEHOLDER | View Learners |
| admin | PLACEHOLDER | Learner Group |
| admin | PLACEHOLDER | Create Learners |
| admin | PLACEHOLDER | Assign Learners |
| admin | PLACEHOLDER | View Trainer |
| admin | PLACEHOLDER | Create Trainer |
| admin | PLACEHOLDER | Assign Trainer |
| admin | OK | Manage Courses |
| admin | OK | All Schedules |
| admin | OK | Schedule Distribution |
| training_provider | PLACEHOLDER | TP Dashboard |
| training_provider | OK | CMS |
| training_provider | OK | Manage Categories |
| training_provider | OK | Admin Users |
| training_provider | OK | Audit Issues |
| training_provider | OK | Cron Jobs |
| training_provider | PLACEHOLDER | Cache Management |
| training_provider | OK | Index Management |
| training_provider | PLACEHOLDER | Manage Currency |
| training_provider | OK | Rates |
| training_provider | OK | Symbols |
| training_provider | OK | Email Templates |
| training_provider | OK | Manage Stores |
| training_provider | OK | Order Statuses |
| training_provider | PLACEHOLDER | GST |
| training_provider | PLACEHOLDER | Open Configuration |
| training_provider | PLACEHOLDER | Credentials |
| training_provider | OK | API Summary |
| training_provider | OK | Bulk AI Covers |
| training_provider | PLACEHOLDER | Agentic Workflows |

**Not covered by this run:** whether each OK screen shows correct numbers, forms that save, and any write action. Marketing and learner or trainer portal screens were not in the sidebar for these test roles.
