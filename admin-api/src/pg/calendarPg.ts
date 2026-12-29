// PostgreSQL dialect for the Admin, Trainer and Learner calendars (src/calendar.ts). The rules, the scope and the status
// are the MySQL module's; only the class-rows SQL differs: to_char for the dates, `~` for the C-code regular expression,
// and NULLS FIRST on the start time, which MySQL sorts first.

import { pq } from "../pgdb.js";
import { calendarFor, type CalendarDialect, type CalendarResult, type Viewer } from "../calendar.js";
import { HANDOVER_JOIN } from "../classes.js";

export const pgCalendarDialect: CalendarDialect = {
  query: (sql, params) => pq(sql, params),
  classRowsSql: (scope) => `SELECT cr.run_id, cr.class_id, cr.product_id,
            COALESCE(NULLIF(TRIM(pe.sku), ''), cr.course_sku) AS course_sku,
            to_char(cr.course_start_date, 'YYYY-MM-DD') AS start_date,
            to_char(cr.course_end_date, 'YYYY-MM-DD') AS end_date,
            cr.course_start_time, cr.course_end_time, cr.trainer_user_id, cr.trainer_option_id,
            cr.mode_of_training, cr.room, cr.virtual_link, cr.venue_block, cr.venue_street, cr.venue_building,
            cr.venue_floor, cr.venue_unit, cr.postal_code,
            (SELECT cw.google_meet_url FROM course_courseware cw WHERE cw.product_id = cr.product_id LIMIT 1) AS google_meet_url,
            COALESCE(pn.value, '(deleted product)') AS course_title,
            COALESCE(en.enrolled, 0) AS enrolled,
            COALESCE(NULLIF(TRIM(CONCAT(COALESCE(tu.firstname, ''), ' ', COALESCE(tu.lastname, ''))), ''), tov.value, '') AS trainer_name,
            tl.active AS link_active, tl.result_json AS link_result, tl.sessions_json AS link_sessions
       FROM course_runs cr
       LEFT JOIN catalog_product_entity pe ON pe.entity_id = cr.product_id
       LEFT JOIN catalog_product_entity_varchar pn
              ON pn.entity_id = cr.product_id AND pn.store_id = 0
             AND pn.attribute_id = (SELECT a.attribute_id FROM eav_attribute a
                                      JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
                                     WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name' LIMIT 1)
       LEFT JOIN (SELECT run_id, COUNT(*) AS enrolled FROM course_run_enrolments GROUP BY run_id) en ON en.run_id = cr.run_id
       LEFT JOIN admin_user tu ON tu.user_id = cr.trainer_user_id
       LEFT JOIN eav_attribute_option_value tov ON tov.option_id = cr.trainer_option_id AND tov.store_id = 0
       ${HANDOVER_JOIN}
      WHERE cr.course_start_date IS NOT NULL
        AND cr.course_start_date <= ?
        AND COALESCE(cr.course_end_date, cr.course_start_date) >= ?
        AND COALESCE(NULLIF(TRIM(pe.sku), ''), cr.course_sku) ~ '^C[0-9]'
        ${scope}
      ORDER BY cr.course_start_date ASC, cr.course_start_time ASC NULLS FIRST`,
};

export const calendarForPg = (viewer: Viewer, start: string, end: string): Promise<CalendarResult> =>
  calendarFor(viewer, start, end, pgCalendarDialect);
