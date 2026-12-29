// Generated from app/code/local/MMD/WorkflowGuides/Helper/Data.php and workflowguides/index.phtml.
// Static guide content per role. Edit the PHP helper and regenerate; do not hand-edit.

export type WorkflowStep = { type: "ACTION" | "LOGIC"; title: string; description: string };
export type WorkflowGuide = { id: string; title: string; path: string; steps: WorkflowStep[] };
export type WorkflowCategory = { label: string; icon: string; guides: WorkflowGuide[] };

const guides: Record<string, WorkflowGuide> = {
  createClass: { id: "create-class", title: "Create a Class", path: "Dashboard → Create New Class", steps: [
    { type: "ACTION", title: "Enter the course", description: "Type the Course Reference Number (SKU / TGS code), or pick the course from the \"Available Courses\" dropdown." },
    { type: "ACTION", title: "Set the schedule", description: "Course Start Date / End Date and Start / End Time are required. Opening and closing registration dates and venue address details are optional." },
    { type: "ACTION", title: "Pick mode of training", description: "Required: Classroom Facilitated, Synchronous e-Learning, Asynchronous e-Learning, or Blended Learning." },
    { type: "ACTION", title: "Pick course vacancy", description: "Required: Available, Limited, or Fully Booked." },
    { type: "LOGIC", title: "Optionally assign a trainer now", description: "Check \"Assign Trainer\" to add a candidate at creation time, or skip and invite one later from the Trainers tab." },
    { type: "ACTION", title: "Save", description: "The class appears in All Classes with a generated Class ID (e.g. C000042)." },
  ] },
  assignTrainer: { id: "assign-trainer", title: "Assign a Trainer", path: "Class Management → Trainers → Assign trainer", steps: [
    { type: "ACTION", title: "Find the class", description: "Locate the class row you want to staff." },
    { type: "ACTION", title: "Choose a trainer", description: "Select a trainer by name or email from the dropdown, then save the configuration." },
    { type: "LOGIC", title: "Check the status message", description: "An inline message confirms whether the invitation was sent successfully." },
    { type: "LOGIC", title: "Optional controls", description: "\"Pause Invite\" and \"Block Reply\" can be toggled per class if you need to stop the invitation flow temporarily." },
  ] },
  takeAttendance: { id: "take-attendance", title: "Take Attendance", path: "Class Management → E-Attendance", steps: [
    { type: "ACTION", title: "Choose Active or Completed", description: "Switch tabs depending on whether the class has already ended." },
    { type: "ACTION", title: "Select the class", description: "Pick the class from the dropdown to load its roster." },
    { type: "ACTION", title: "Mark attendance", description: "Tick \"Present\" per learner. If left unticked, a \"Reason of Absence\" field appears." },
    { type: "ACTION", title: "Add a walk-in (optional)", description: "Use \"Add Learner\" to register someone who wasn’t already enrolled (Name + Email)." },
    { type: "ACTION", title: "Save", description: "Commits the roster." },
    { type: "LOGIC", title: "Completed classes stay editable", description: "Attendance can still be corrected after the class has ended." },
  ] },
  feedback: { id: "feedback", title: "Feedback", path: "Feedback Form → Form Builder / Responses", steps: [
    { type: "ACTION", title: "Build the form", description: "In Form Builder, add questions (short text, long text, rating, multiple choice) and save — this becomes the single active template." },
    { type: "ACTION", title: "Review responses", description: "In Responses, search/filter by keyword or date range. The grid shows learner, course, class ID, trainer, submission date, and answers." },
    { type: "ACTION", title: "Edit or delete a response", description: "Both actions are available inline on each row." },
    { type: "LOGIC", title: "Learners submit from the storefront", description: "The admin only builds the form and reviews results — learners fill it out from the storefront, not the admin." },
  ] },
  certificateAdmin: { id: "certificate", title: "Generate a Certificate", path: "System Configuration → Certificates", steps: [
    { type: "LOGIC", title: "It’s mostly automatic", description: "A daily cron auto-issues certificates to learners marked Present in attendance — there’s no manual \"generate\" button for the normal flow." },
    { type: "ACTION", title: "Turn on auto-send", description: "Toggle \"Auto-Send Enabled\" under System → Configuration → Certificates. It ships off by default." },
    { type: "LOGIC", title: "Only present learners qualify", description: "A learner must be marked Present in attendance for that class before a certificate is issued." },
  ] },
  certificateTrainer: { id: "certificate", title: "Send a Certificate", path: "Per-class manual send", steps: [
    { type: "LOGIC", title: "It’s mostly automatic", description: "A daily cron auto-issues certificates to learners marked Present — manual sending is only needed if you want to push it early for a specific class." },
    { type: "ACTION", title: "Send for this class", description: "From the class, trigger \"Send Certificates for This Class\" to issue certificates immediately to all present learners who don’t already have one." },
    { type: "LOGIC", title: "Only present learners qualify", description: "Mark attendance before sending, otherwise eligible learners will be skipped." },
  ] },
  updateCourse: { id: "update-course", title: "Update a Course", path: "Manage Courses", steps: [
    { type: "ACTION", title: "Find the course", description: "Locate it in Manage Courses and click Edit." },
    { type: "ACTION", title: "Edit the General tab", description: "Name, SKU, price, description." },
    { type: "ACTION", title: "Edit Trainer Details", description: "Update trainer information associated with the course." },
    { type: "ACTION", title: "Edit Course Information", description: "Outcomes, prerequisites, sessions, and other course-detail fields." },
    { type: "ACTION", title: "Edit Settings", description: "Status, visibility, category." },
    { type: "ACTION", title: "Save", description: "Commits the changes." },
    { type: "LOGIC", title: "SKU prefix guardrail", description: "SKUs starting with \"C\" or \"TGS-\" are reserved for SG-synced courses and can’t be created or edited on country instances." },
  ] },
  conductLesson: { id: "conduct-lesson", title: "Conduct a Lesson", path: "", steps: [
    { type: "LOGIC", title: "There’s no dedicated admin screen for this", description: "A \"lesson\" is the scheduled class session itself — defined by the class’s date, time, and venue. Delivery happens live (in person or online), not inside the admin." },
    { type: "ACTION", title: "Take attendance during or after the session", description: "Use E-Attendance to record who showed up." },
    { type: "ACTION", title: "Feedback is collected afterward", description: "Learners submit course/trainer feedback from the storefront once the class is done." },
  ] },
};

export const workflowRoles: Record<string, WorkflowCategory[]> = {
  admin: [
    { label: "Class Management", icon: "🗂️", guides: [guides.createClass, guides.assignTrainer, guides.takeAttendance] },
    { label: "Feedback & Certificates", icon: "📝", guides: [guides.feedback, guides.certificateAdmin] },
    { label: "Courses", icon: "📘", guides: [guides.updateCourse] },
  ],
  trainer: [
    { label: "Lesson Delivery", icon: "📚", guides: [guides.conductLesson, guides.takeAttendance] },
    { label: "Certificates", icon: "🏅", guides: [guides.certificateTrainer] },
  ],
  developer: [
    { label: "Courses", icon: "📘", guides: [guides.updateCourse] },
  ],
};

export const workflowCategoryIcons: Record<string, string> = {
  "📘": "<svg width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20\"/><path d=\"M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z\"/></svg>",
  "📚": "<svg width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z\"/><path d=\"M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z\"/></svg>",
  "🗂️": "<svg width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z\"/></svg>",
  "📝": "<svg width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 20h9\"/><path d=\"M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z\"/></svg>",
  "🏅": "<svg width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"8\" r=\"7\"/><polyline points=\"8.21 13.89 7 23 12 20 17 23 15.79 13.88\"/></svg>"
};

export const workflowStepIcons: Record<string, string> = {
  "ACTION": "<svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><polygon points=\"13 2 3 14 12 14 11 22 21 10 12 10 13 2\"/></svg>",
  "LOGIC": "<svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.36.16.76.24 1.17.24H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z\"/></svg>"
};
