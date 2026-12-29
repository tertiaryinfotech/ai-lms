// PostgreSQL store for the trainer sign-up (src/trainerSignup.ts). The checks, the mail and the messages are the MySQL
// module's; this file supplies the class lookup and the account write in one transaction (pqTx), with the role rows
// written by the PostgreSQL role writer. The course-name lookup finds the product name attribute by entity type code,
// rather than the fixed entity type id the MySQL query uses.

import { pq, pqTx } from "../pgdb.js";
import { randomPassword, hashPassword } from "../passwords.js";
import { writeRoles } from "./usersWritesPg.js";
import { siteToday } from "../classes.js";
import { registerTrainer, type SignupMail, type SignupRun, type SignupStore, type TrainerSignupInput, type TrainerSignupResult } from "../trainerSignup.js";
import { sendHtmlMail } from "../mail.js";

export const pgSignupStore: SignupStore = {
  async openClass(classId) {
    const [row] = await pq<SignupRun>(
      `SELECT cr.run_id, cr.class_id, cr.course_start_date, cr.course_start_time,
              (SELECT v.value FROM catalog_product_entity_varchar v
                 JOIN eav_attribute a ON a.attribute_id = v.attribute_id AND a.attribute_code = 'name'
                  AND a.entity_type_id = (SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product')
                WHERE v.entity_id = cr.product_id AND v.store_id = 0 LIMIT 1) AS course_name
         FROM course_runs cr
        WHERE cr.class_id = ? AND COALESCE(cr.course_end_date, cr.course_start_date) >= ?
        LIMIT 1`,
      [classId, siteToday()],
    );
    return row ?? null;
  },
  async account(email, name) {
    return pqTx(async (tx) => {
      const [found] = await tx.q<{ user_id: number }>("SELECT user_id FROM admin_user WHERE LOWER(email) = ? LIMIT 1", [email]);
      if (found) return { created: false, existingId: Number(found.user_id) };
      const parts = name.split(" ");
      const first = parts[0].slice(0, 32);
      const last = (parts.length > 1 ? parts.slice(1).join(" ") : "-").slice(0, 32);
      const hash = await hashPassword(randomPassword());
      const [res] = await tx.q<{ user_id: number }>(
        `INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change)
         VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 0, 0, 0, 0) RETURNING user_id`,
        [first, last, email.slice(0, 128), email.slice(0, 40), hash]);
      await writeRoles(tx, Number(res.user_id), ["trainer"]);
      return { created: true, existingId: 0 };
    });
  },
};

export const registerTrainerPg = (input: TrainerSignupInput, mail: SignupMail = sendHtmlMail): Promise<TrainerSignupResult> =>
  registerTrainer(input, pgSignupStore, mail);
