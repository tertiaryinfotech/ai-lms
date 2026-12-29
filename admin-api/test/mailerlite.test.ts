// MailerLite subscribe rules against a local fake MailerLite server. Nothing leaves the machine.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server, type IncomingMessage, type ServerResponse } from "node:http";
import { subscribeToMailerlite } from "../src/mailerlite.js";

let server: Server;
let base = "";
let subscribers: Record<string, string> = {}; // email -> status
let posts: any[] = [];
let failPost = false;

before(async () => {
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const send = (code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
      if (req.headers.authorization !== "Bearer test-key") return send(401, { message: "bad key" });
      if (req.method === "GET" && req.url?.startsWith("/subscribers/")) {
        const email = decodeURIComponent(req.url.slice("/subscribers/".length));
        return subscribers[email] ? send(200, { data: { email, status: subscribers[email] } }) : send(404, { message: "not found" });
      }
      if (req.method === "POST" && req.url === "/subscribers") {
        if (failPost) return send(500, { message: "down" });
        posts.push(JSON.parse(raw));
        return send(200, { data: {} });
      }
      send(404, {});
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as { port: number };
  base = `http://127.0.0.1:${port}`;
});

after(() => {
  delete process.env.MAILERLITE_API_BASE;
  delete process.env.MAILERLITE_API_KEY;
  delete process.env.MAILERLITE_GROUP_ID;
  server.close();
});

function configure(on: boolean) {
  if (on) {
    process.env.MAILERLITE_API_BASE = base;
    process.env.MAILERLITE_API_KEY = "test-key";
    process.env.MAILERLITE_GROUP_ID = "grp-1";
  } else {
    delete process.env.MAILERLITE_API_KEY;
    delete process.env.MAILERLITE_GROUP_ID;
  }
  subscribers = {};
  posts = [];
  failPost = false;
}

test("no key or no group: skipped, nothing is sent", async () => {
  configure(false);
  assert.equal(await subscribeToMailerlite("lead@example.test", "Lead"), "skipped");
  assert.equal(posts.length, 0);
});

test("a new address is added to the group with its name", async () => {
  configure(true);
  assert.equal(await subscribeToMailerlite("New.Lead@Example.test ", "New Lead"), "sent");
  assert.deepEqual(posts, [{ email: "new.lead@example.test", groups: ["grp-1"], fields: { name: "New Lead" } }]);
});

test("an unsubscribed address is never re-added", async () => {
  configure(true);
  subscribers["gone@example.test"] = "unsubscribed";
  assert.equal(await subscribeToMailerlite("gone@example.test", "Gone"), "unsubscribed");
  assert.equal(posts.length, 0);
});

test("a bounced or junk address is blocked, not re-added", async () => {
  configure(true);
  subscribers["bounce@example.test"] = "bounced";
  subscribers["junk@example.test"] = "junk";
  assert.equal(await subscribeToMailerlite("bounce@example.test", ""), "blocked");
  assert.equal(await subscribeToMailerlite("junk@example.test", ""), "blocked");
  assert.equal(posts.length, 0);
});

test("a MailerLite error is reported as failed, not thrown", async () => {
  configure(true);
  failPost = true;
  assert.equal(await subscribeToMailerlite("err@example.test", "Err"), "failed");
});
