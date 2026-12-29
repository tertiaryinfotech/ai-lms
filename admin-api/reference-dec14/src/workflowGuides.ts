// Workflow Guides in the admin: per-role, read-only step-by-step reference. Matches
// app/design/adminhtml/default/default/template/workflowguides/index.phtml and the content in
// api/src/workflowGuideData.ts (generated from MMD_WorkflowGuides_Helper_Data).

import { escapeHtml } from "./emailTemplate.js";
import { workflowCategoryIcons, workflowRoles, workflowStepIcons, type WorkflowCategory, type WorkflowGuide } from "./workflowGuideData.js";

/** Roles that get a Workflow Guides tab (MMD_WorkflowGuides_Helper_Data::allowedRoles). */
export const workflowAllowedRoles = ["admin", "trainer", "developer"];

/** The role whose guides are shown: the first allowed role the staff member holds. */
export function workflowRoleFor(roles: string[]) {
  return workflowAllowedRoles.find((r) => roles.includes(r)) ?? "";
}

/** Same selection as the PHP template: the requested guide id, else the first guide of the role. */
function activeGuide(categories: WorkflowCategory[], requested: string): { guide: WorkflowGuide; category: WorkflowCategory } | null {
  for (const category of categories) {
    for (const guide of category.guides) {
      if (requested === "" || guide.id === requested) return { guide, category };
    }
  }
  return null;
}

/** The guide content area: header, path, and the numbered steps with their ACTION / LOGIC badges. */
export function workflowGuidePageHtml(roles: string[], requested: string) {
  const role = workflowRoleFor(roles);
  const categories = role ? workflowRoles[role] ?? [] : [];
  const active = activeGuide(categories, requested);
  if (!active) {
    return `<div class="wfg-wrap"><div class="wfg-empty">No guides are available for your role yet.</div></div>`;
  }
  const { guide, category } = active;
  const icon = workflowCategoryIcons[category.icon] ?? escapeHtml(category.icon);
  const steps = guide.steps.map((step, i) => {
    const type = step.type.toLowerCase();
    return `<div class="wfg-step wfg-step-${type}">
        <div class="wfg-step-num">${i + 1}</div>
        <div class="wfg-step-body">
          <div class="wfg-step-title-row">
            <span class="wfg-step-emoji">${workflowStepIcons[step.type]}</span>
            <span class="wfg-step-title">${escapeHtml(step.title)}</span>
            <span class="wfg-badge wfg-badge-${type}">${escapeHtml(step.type)}</span>
          </div>
          <p class="wfg-step-desc">${escapeHtml(step.description)}</p>
        </div>
      </div>`;
  }).join("\n");
  return `<div class="wfg-wrap">
    <div class="wfg-guide-header">
      <h2 class="wfg-guide-title"><span class="wfg-guide-icon">${icon}</span>${escapeHtml(guide.title)}</h2>
      ${guide.path ? `<p class="wfg-guide-path">${escapeHtml(guide.path)}</p>` : ""}
    </div>
    <div class="wfg-steps-label">Workflow Steps</div>
    <div class="wfg-steps">
      ${steps}
    </div>
  </div>`;
}
