// Marketing → Course Reviews → Form Builder (read only): the feedback form templates, with how many sections and questions
// each holds. The sections are JSON in mmd_feedback_form_template. Nothing here creates, edits, activates or deletes a
// template; the builder itself is not ported yet.

import { q } from "./db.js";

export type FormTemplateRow = {
  id: number; title: string; active: boolean; sections: number; questions: number; updatedAt: string;
};

type Section = { questions?: unknown[] } & Record<string, unknown>;

// A template's JSON is read defensively: a malformed row shows zero sections rather than failing the whole list.
export function countSections(json: string): { sections: number; questions: number } {
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return { sections: 0, questions: 0 };
    const questions = (parsed as Section[]).reduce((n, s) => n + (Array.isArray(s?.questions) ? s.questions.length : 0), 0);
    return { sections: parsed.length, questions };
  } catch {
    return { sections: 0, questions: 0 };
  }
}

export async function listFormTemplates(): Promise<FormTemplateRow[]> {
  const rows = await q<{ template_id: number; title: string; sections: string; is_active: number; updated_at: string }>(
    `SELECT template_id, title, sections, is_active, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at
       FROM mmd_feedback_form_template ORDER BY template_id ASC`);
  return rows.map((r) => {
    const c = countSections(r.sections);
    return { id: Number(r.template_id), title: r.title, active: Number(r.is_active) === 1, sections: c.sections, questions: c.questions, updatedAt: r.updated_at };
  });
}
