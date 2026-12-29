// PostgreSQL port of the Registration status change (src/registrations.ts changeRegistrationStatus): one
// transaction, the order row locked, the status and state set, and a history row written. The rules and the
// labels are the MySQL module's (CHANGEABLE, statusLabels from ./registrationsPg).

import { pqTx } from "../pgdb.js";
import { UserError } from "../users.js";
import { CHANGEABLE } from "../registrations.js";
import { statusLabels } from "./registrationsPg.js";

export async function changeRegistrationStatus(id: number, target: unknown, actorName: string): Promise<void> {
  const code = String(target ?? "");
  const change = CHANGEABLE[code];
  if (!change) throw new UserError(422, "This order status cannot be set here.");
  const labels = await statusLabels();
  await pqTx(async (tx) => {
    const rows = await tx.q<{ status: string }>("SELECT status FROM sales_flat_order WHERE entity_id = ? FOR UPDATE", [id]);
    if (!rows.length) throw new UserError(404, "Registration not found.");
    const current = String(rows[0].status);
    if (!Object.hasOwn(CHANGEABLE, current)) throw new UserError(422, "Only a Pending or Processing registration can be changed here.");
    if (current === code) throw new UserError(400, "The registration already has this status.");
    const label = labels.get(code) ?? change.label;
    await tx.q("UPDATE sales_flat_order SET status = ?, state = ?, updated_at = CURRENT_TIMESTAMP WHERE entity_id = ?", [code, change.state, id]);
    await tx.q(
      `INSERT INTO sales_flat_order_status_history (parent_id, is_customer_notified, is_visible_on_front, comment, status, created_at, entity_name)
       VALUES (?, 0, 0, ?, ?, CURRENT_TIMESTAMP, 'order')`,
      [id, `Status changed to ${label} by ${actorName || "staff"}.`, code],
    );
  });
}
