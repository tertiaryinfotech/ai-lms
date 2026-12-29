// Parity check: the class writes (create, edit, assign trainer, add learner) run through src/classWrites.ts (MySQL)
// and src/pg/classWritesPg.ts (PostgreSQL) against the same fixture: a C-prefix course C880960, three staff accounts
// and one storefront learner, all with IDs 8809xx. Class IDs and run IDs are assigned by each database, so they are
// replaced before comparing (the format C###### is still checked). Everything fixture-made is removed afterwards.
//   node --env-file=.env --import tsx scripts/pg/parity-class-writes.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/classWrites.js";
import * as pgm from "../../src/pg/classWritesPg.js";
import { siteToday } from "../../src/classes.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]>; dateOf: (col: string) => string };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params), dateOf: (c) => `DATE_FORMAT(${c}, '%Y-%m-%d')` };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params), dateOf: (c) => `to_char(${c}, 'YYYY-MM-DD')` };

const SKU = "C880960";
const ACTOR = 880972;
const TRAINER = 880970;
const NOT_TRAINER = 880971;
const LEARNER = "learner@parity.test";

const today = siteToday();
const shift = (days: number) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function clean(db: Db) {
  const [p] = await db.run<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = ?", [SKU]);
  if (p) {
    const pid = Number(p.entity_id);
    await db.run("DELETE FROM course_run_enrolments WHERE product_id = ?", [pid]);
    await db.run("DELETE FROM course_runs WHERE product_id = ?", [pid]);
    await db.run("DELETE FROM mmd_product_trainer WHERE product_id = ?", [pid]);
    await db.run("DELETE FROM course_learner_excludes WHERE product_id = ?", [pid]);
    await db.run("DELETE FROM catalog_product_entity_datetime WHERE entity_id = ?", [pid]);
    await db.run("DELETE FROM catalog_product_entity WHERE entity_id = ?", [pid]);
  }
  await db.run("DELETE FROM course_runs WHERE created_by = 'parity-actor'");
  await db.run("DELETE FROM mmd_user_role_map WHERE user_id IN (?, ?, ?)", [TRAINER, NOT_TRAINER, ACTOR]);
  await db.run("DELETE FROM admin_user WHERE user_id IN (?, ?, ?)", [TRAINER, NOT_TRAINER, ACTOR]);
  await db.run("DELETE FROM customer_entity WHERE entity_id = 880980");
}

async function seed(db: Db) {
  await clean(db);
  await db.run(
    `INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at)
     VALUES (4, 4, 'simple', ?, 0, 0, NOW(), NOW())`, [SKU]);
  for (const [id, first, email, role] of [
    [TRAINER, "Parity", "trainer@parity.test", "trainer"],
    [NOT_TRAINER, "Plain", "plain@parity.test", null],
    [ACTOR, "Parity", "parity-admin@parity.test", null],
  ] as const) {
    await db.run(
      `INSERT INTO admin_user (user_id, firstname, lastname, email, username, password, is_active) VALUES (?, ?, 'Staff', ?, ?, 'x', 1)`,
      [id, first, email, email]);
    if (role) await db.run(`INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, ?, 1, NOW())`, [id, role]);
  }
  await db.run(
    `INSERT INTO customer_entity (entity_id, email, website_id, group_id, store_id, is_active, created_at, updated_at)
     VALUES (880980, ?, 1, 1, 1, 1, NOW(), NOW())`, [LEARNER]);
}

/** The class rows of the fixture course, without IDs, with the class-change marks. */
async function rowsOf(db: Db) {
  const [p] = await db.run<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = ?", [SKU]);
  const pid = Number(p.entity_id);
  const rows = await db.run(
    `SELECT class_id, ${db.dateOf("course_start_date")} AS start_date, ${db.dateOf("reg_open_date")} AS reg_open,
            venue_street, vacancy, wheelchair, mode_of_training, admin_email, created_by,
            trainer_user_id, gcal_guests_hash, trainer_invite_due, class_mail_due
       FROM course_runs WHERE product_id = ? ORDER BY start_date, venue_street`, [pid]);
  const enrolments = await db.run(
    "SELECT learner_email, learner_name FROM course_run_enrolments WHERE product_id = ? ORDER BY learner_email", [pid]);
  const trainers = await db.run("SELECT user_id FROM mmd_product_trainer WHERE product_id = ? ORDER BY user_id", [pid]);
  return { rows, enrolments, trainers };
}

type Ctx = { runId: number | null; classId: string | null };

async function attempt<T>(fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (err: any) {
    // Class ids are assigned by each database, so the message is compared with them replaced
    return { error: `${err?.status ?? ""} ${String(err?.message ?? err).replace(/C\d{6}/g, "C######")}` };
  }
}

/** Replaces the DB-assigned ids and checks the class id format; everything else is compared as is. */
function scrub(value: any, key = ""): any {
  if (Array.isArray(value)) return value.map((v) => scrub(v));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = scrub(v, k);
    return out;
  }
  if (key === "runId") return "RUN";
  if (key === "classId" || key === "class_id") {
    return typeof value === "string" && /^C\d{6}$/.test(value) ? "C######" : `BAD:${value}`;
  }
  if (key === "trainerRequested" || key === "trainerAdded" || key === "changed" || key === "trainer" || key === "learner") return value;
  return value;
}

type Lib = typeof my | typeof pgm;
type Step = { label: string; run: (lib: Lib, ctx: Ctx, db: Db) => Promise<unknown> };

// The MySQL and PostgreSQL modules export the same names except for the suffix, mapped here.
const pick = (lib: "my" | "pg"): Lib => (lib === "my" ? my : pgm) as Lib;
const fns = (lib: "my" | "pg") => {
  const m: any = pick(lib);
  return {
    createClass: m.createClass ?? m.createClassPg,
    updateClass: m.updateClass ?? m.updateClassPg,
    assignTrainer: m.assignTrainer ?? m.assignTrainerPg,
    addLearner: m.addLearner ?? m.addLearnerPg,
  };
};

const BASIC = {
  course_sku: SKU, start_date: shift(5), end_date: shift(7), start_time: "09:00", end_time: "18:00",
  venue_street: "1 Parity Rd", vacancy: "A", mode_of_training: 1, admin_email: "ops@parity.test",
};

const steps: Step[] = [
  {
    label: "create a class",
    run: async (lib, ctx) => {
      const f = fns(lib === my ? "my" : "pg");
      const r = await attempt(() => f.createClass(ACTOR, BASIC));
      if ("runId" in r) { ctx.runId = r.runId; ctx.classId = r.classId; }
      return r;
    },
  },
  {
    label: "create a class with a trainer candidate",
    run: async (lib) => fns(lib === my ? "my" : "pg").createClass(ACTOR, {
      ...BASIC, start_date: shift(20), end_date: shift(21), venue_street: "2 Parity Rd", trainer_user_id: TRAINER,
    }),
  },
  {
    label: "refuse a non-C course code",
    run: async (lib) => attempt(() => fns(lib === my ? "my" : "pg").createClass(ACTOR, { ...BASIC, course_sku: "TGS-880961" })),
  },
  {
    label: "refuse a bad start date",
    run: async (lib) => attempt(() => fns(lib === my ? "my" : "pg").createClass(ACTOR, { ...BASIC, start_date: "2026-13-40" })),
  },
  {
    label: "refuse an end date before the start",
    run: async (lib) => attempt(() => fns(lib === my ? "my" : "pg").createClass(ACTOR, { ...BASIC, end_date: shift(1), start_date: shift(9) })),
  },
  {
    label: "edit the venue and vacancy",
    run: async (lib, ctx) => attempt(() => fns(lib === my ? "my" : "pg").updateClass(ctx.runId!, { venue_street: "3 Parity Rd", vacancy: "l" })),
  },
  {
    label: "refuse an edit with no change",
    run: async (lib, ctx) => attempt(() => fns(lib === my ? "my" : "pg").updateClass(ctx.runId!, { vacancy: "L" })),
  },
  {
    label: "refuse a date change",
    run: async (lib, ctx) => attempt(() => fns(lib === my ? "my" : "pg").updateClass(ctx.runId!, { start_time: "10:00" })),
  },
  {
    label: "assign an active trainer",
    run: async (lib, ctx) => attempt(() => fns(lib === my ? "my" : "pg").assignTrainer(ctx.runId!, TRAINER)),
  },
  {
    label: "refuse the same trainer again",
    run: async (lib, ctx) => attempt(() => fns(lib === my ? "my" : "pg").assignTrainer(ctx.runId!, TRAINER)),
  },
  {
    label: "refuse a person without the trainer role",
    run: async (lib, ctx) => attempt(() => fns(lib === my ? "my" : "pg").assignTrainer(ctx.runId!, NOT_TRAINER)),
  },
  {
    label: "add an existing learner",
    run: async (lib, ctx) => attempt(() => fns(lib === my ? "my" : "pg").addLearner(ctx.runId!, { email: LEARNER.toUpperCase(), name: "Parity Learner" })),
  },
  {
    label: "refuse the same learner again",
    run: async (lib, ctx) => attempt(() => fns(lib === my ? "my" : "pg").addLearner(ctx.runId!, { email: LEARNER, name: "Parity Learner" })),
  },
  {
    label: "refuse an email with no storefront account",
    run: async (lib, ctx) => attempt(() => fns(lib === my ? "my" : "pg").addLearner(ctx.runId!, { email: "nobody@parity.test", name: "Nobody" })),
  },
];

async function runSteps(lib: "my" | "pg", db: Db) {
  const ctx: Ctx = { runId: null, classId: null };
  const out: Record<string, unknown> = {};
  for (const step of steps) {
    out[step.label] = scrub(await step.run(pick(lib), ctx, db));
  }
  out["final state"] = scrub(await rowsOf(db));
  return out;
}

/** First path where two JSON values differ, for the report. */
function firstDiff(a: any, b: any, path = ""): string | null {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstDiff(a[k], b[k], `${path}.${k}`);
      if (d) return d;
    }
  }
  return `${path}: mysql=${JSON.stringify(a)} postgres=${JSON.stringify(b)}`;
}

async function main() {
  await seed(mysql);
  await seed(postgres);
  let failures = 0;
  try {
    const mine = await runSteps("my", mysql);
    const theirs = await runSteps("pg", postgres);
    for (const key of Object.keys(mine)) {
      const d = firstDiff(mine[key], theirs[key]);
      if (d) {
        failures++;
        console.log(`DIFF ${key}: ${d.slice(0, 400)}`);
      }
    }
    console.log(`compared ${Object.keys(mine).length} steps, ${failures} difference(s)`);
    console.log("postgres final state:", JSON.stringify(theirs["final state"]));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
