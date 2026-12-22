/** Fictional sample data, dated around "today" so the prototype always has live, late and past work. */
import { addDays, lastDay, makeDate, parseDate } from "../../src/lib/dates";
import { PROTECTED, TABS, dateSerial, type TabKey } from "../../backend/core/book";
import type { Comment, Priority, Status, Task } from "../../src/lib/types";

type T = [title: string, category: string, description: string];
interface Person { id: string; name: string; title: string; department: string; access: "admin" | "employee"; done: number; open: Status[]; late: number; pool: T[] }

const PEOPLE: Person[] = [
  { id: "demo-arjun", name: "Arjun Mehta", title: "Team Manager", department: "Management", access: "admin", done: 5, open: ["In Progress"], late: 0, pool: [
    ["Monthly Team Review", "Management", "Reviewed team output and agreed next month's focus."],
    ["Quarterly Budget Allocation", "Finance", "Budget split by department and shared for sign-off."],
    ["Website Content Updates", "Website", "Refreshed service pages and team bios."],
    ["Intern Performance Check-in", "People", "One-to-one feedback session with written notes."],
    ["Client Strategy Session", "Clients", "Workshop with the client's leadership team."],
    ["Board Meeting Slides", "Management", "Draft deck covering results, risks and next steps."],
  ] },
  { id: "demo-maya", name: "Maya Okafor", title: "Marketing Lead", department: "Marketing", access: "employee", done: 4, open: ["In Progress"], late: 0, pool: [
    ["Competitor Analysis", "Research", "Reviewed five direct competitors and summarised gaps."],
    ["Event Landing Page", "Website", "Page live with registration form and tracking verified."],
    ["Social Media Ads Launch", "Advertising", "Paid campaign launched on two channels."],
    ["Weekly Marketing Newsletter", "Email", "Sent to the full subscriber list."],
    ["Influencer Outreach", "Partnerships", "Outreach emails sent; following up on replies."],
  ] },
  { id: "demo-daniel", name: "Daniel Reyes", title: "Sales Executive", department: "Sales", access: "employee", done: 4, open: ["In Progress", "Not Started"], late: 1, pool: [
    ["Client Outreach Batch", "Outreach", "Personalised emails to 50 qualified prospects."],
    ["Follow-up with Warm Leads", "Outreach", "Calls booked with leads from last month's event."],
    ["Sales Presentation", "Collateral", "Updated deck with new pricing and case studies."],
    ["Discovery Call Notes", "Clients", "Notes written up and shared with the team."],
    ["CRM Pipeline Cleanup", "Operations", "Closing stale deals and correcting contact records."],
    ["Proposal for New Client", "Clients", "Scope and pricing drafted; waiting on legal wording."],
    ["Partner Referral Plan", "Partnerships", "Outline of referral terms and target partners."],
  ] },
  { id: "demo-lena", name: "Lena Hoffmann", title: "Content Specialist", department: "Marketing", access: "employee", done: 4, open: [], late: 0, pool: [
    ["Blog: Working with AI Teams", "Content", "1,200-word article published on the blog."],
    ["Product Video Storyboard", "Video", "Twelve-frame storyboard approved."],
    ["Website Copywriting", "Website", "New copy for three service pages."],
    ["SEO Optimization Report", "Research", "Keyword review with recommended page changes."],
  ] },
  { id: "demo-sofia", name: "Sofia Lindqvist", title: "Marketing & Sales Intern", department: "Marketing", access: "employee", done: 3, open: ["Under Review", "Blocked"], late: 0, pool: [
    ["Marketing Data Audit", "Data", "Checked campaign data for gaps and duplicates."],
    ["Competitor Ad Research", "Research", "Collected 30 ad examples with notes."],
    ["Weekly Analytics Summary", "Data", "One-page summary of traffic and conversions."],
    ["Lead Database Entry", "Data", "New leads entered and ready for a manager's check."],
    ["Graphic Asset Sorting", "Design", "Waiting for access to the shared design folder."],
  ] },
  { id: "demo-noah", name: "Noah Tremblay", title: "Operations Coordinator", department: "Operations", access: "employee", done: 0, open: [], late: 0, pool: [
    ["Vendor Contract Review", "Operations", "Checked renewal dates and terms."],
    ["Onboarding Checklist Update", "People", "Rewrote the first-week checklist."],
    ["Office Equipment Inventory", "Operations", "Counted and tagged shared equipment."],
  ] },
];
const PRIO: Priority[] = ["High", "Medium", "Medium", "Low", "Critical"];

const FIRST_YEAR = 2026, LAST_YEAR = 2032;
type SampleTask = Omit<Task, "code" | "archivedAt" | "createdAt" | "updatedAt" | "demo">;

export function samplePayload(today: string) {
  const now = parseDate(today);
  const Y = now.getFullYear(), M = now.getMonth();
  const stamp = (d: string) => new Date(`${d}T10:00:00`).toISOString();
  const id = (p: Person) => p.id;
  const employees = PEOPLE.map((p) => ({ id: id(p), name: p.name, title: p.title, department: p.department, managerId: p === PEOPLE[0] ? null : id(PEOPLE[0]) }));
  const tasks: SampleTask[] = [];

  let n = 1;
  const add = (p: Person, def: T, status: Status, due: string | null, prio: Priority) => {
    let assigned = due ? addDays(due, -12) : addDays(today, -4);
    if (assigned > today) assigned = today;
    let completed: string | null = null;
    if (status === "Completed") { completed = addDays(due!, -(n % 3)); if (completed > today) completed = today; if (completed < assigned) completed = assigned; }
    const taskId = `DEMO-${String(n).padStart(4, "0")}`;
    n++;
    tasks.push({
      id: taskId, title: def[0], category: def[1], description: def[2], assigneeId: id(p), priority: prio, status,
      assignedDate: assigned, dueDate: due, completedDate: completed,
      deliveryLink: status === "Completed" && n % 2 ? `https://example.com/deliverables/${n}` : "",
      notes: status === "Blocked" ? "Needs folder permissions from the design team." : status === "In Progress" ? "First draft is done." : "",
    });
  };

  for (let back = 5; back >= -1; back--) {
    const first = new Date(Y, M - back, 1);
    const y = first.getFullYear(), m = first.getMonth();
    if (y < FIRST_YEAR || y > LAST_YEAR) continue;
    const end = lastDay(y, m);
    PEOPLE.forEach((p, pi) => {
      if (back > 0) {
        const count = Math.min(p.pool.length, 3 + ((pi + back) % 3));
        for (let i = 0; i < count; i++) {
          const missed = i === count - 1 && (pi * 3 + back) % 5 === 0;
          add(p, p.pool[i], missed ? "In Progress" : "Completed", makeDate(y, m, Math.min(end, 6 + i * 5)), PRIO[(pi + i) % 5]);
        }
      } else if (back === 0) {
        let i = 0;
        for (; i < p.done; i++) add(p, p.pool[i], "Completed", makeDate(y, m, Math.max(1, Math.min(now.getDate(), 4 + i * 4))), PRIO[(pi + i) % 5]);
        p.open.forEach((s, k) => add(p, p.pool[i++], s, makeDate(y, m, Math.min(end, now.getDate() + 3 + k * 3)), PRIO[(pi + i) % 5]));
        for (let k = 0; k < p.late; k++) add(p, p.pool[i++], "In Progress", addDays(today, -2), "High");
      } else if (p.done) {
        for (let i = 0; i < 2; i++) add(p, p.pool[i], "Not Started", makeDate(y, m, 10 + i * 8), PRIO[(pi + i) % 5]);
      }
    });
  }
  add(PEOPLE[1], ["Brand Guidelines Refresh", "Design", "Collect feedback on the current guidelines. No deadline agreed yet."], "Not Started", null, "Low");

  const say = (who: Person, title: string, by: Person, message: string, day: number): Omit<Comment, "id">[] => tasks
    .filter((t) => t.assigneeId === id(who) && t.title === title && t.dueDate?.startsWith(today.slice(0, 7))).slice(0, 1)
    .map((t) => ({ taskId: t.id, authorId: id(by), authorName: by.name, authorRole: by.access, message, createdAt: stamp(addDays(today, day)) }));
  const comments = [
    ...say(PEOPLE[1], "Event Landing Page", PEOPLE[0], "Great work on the landing page!", -3),
    ...say(PEOPLE[1], "Influencer Outreach", PEOPLE[1], "Outreach is ongoing. I hope to wrap up by the end of the week.", -2),
    ...say(PEOPLE[4], "Graphic Asset Sorting", PEOPLE[4], "I still can't open the shared folder.", -1),
  ];
  return { employees, tasks, comments };
}

export type Cell = string | number | null;
export interface Tab { sheetId: number; title: string; rows: Cell[][]; /** Set when only the app may edit it. */ locked?: boolean; columns?: number }
export const HEAD = ["Task ID", "Category", "Task / Deliverable", "Assignee", "Priority", "Status", "Due Date", "Delivery Link / Notes"];
export const TASK_TAB = 355974980;
/** The sample data laid out as a spreadsheet, the way the app stores it. */
export function sampleBook(today: string, accounts = true): { title: string; tabs: Tab[] } {
  const { employees, tasks, comments } = samplePayload(today), who = new Map(employees.map((e) => [e.id, e.name])), at = (d: string | null) => `${d ?? today}T09:00:00.000Z`;
  const mail = (e: { name: string }) => `${e.name.split(" ")[0].toLowerCase()}@demo.test`, tab = (k: TabKey, i: number, rows: Cell[][]): Tab => ({ sheetId: 1000 + i, title: TABS[k].title, rows: [[...TABS[k].columns], ...rows], ...(PROTECTED.includes(k) && { locked: true }) });
  return { title: "NEX3 sample spreadsheet", tabs: [
    { sheetId: 0, title: "Read me", rows: [["Fictional sample data"]] },
    { sheetId: TASK_TAB, title: "To Do's", rows: [["Team tasks"], HEAD, ...tasks.map((t) => [t.id, t.category, t.title, who.get(t.assigneeId)!, t.priority, t.status, t.dueDate ? dateSerial(t.dueDate) : null, [t.deliveryLink, t.notes].filter(Boolean).join("\n")])] },
    tab("employees", 1, employees.map((e, i) => [e.id, e.name, e.title, e.department, e.managerId, accounts ? mail(e) : "", accounts ? (i ? "Employee" : "Manager") : "None", "Yes", at(tasks[0].assignedDate), ""])),
    tab("details", 2, tasks.map((t) => [t.id, t.description, t.assignedDate, t.completedDate, "", at(t.assignedDate), at(t.completedDate ?? t.assignedDate)])),
    tab("comments", 3, comments.map((c, i) => [`demo-comment-${i}`, c.taskId, c.authorId, c.authorName, c.authorRole === "admin" ? "Manager" : "Employee", c.message, c.createdAt])),
    tab("activity", 4, tasks.map((t, i) => [`demo-entry-${i}`, at(t.assignedDate), t.id, t.assigneeId, employees[0].id, employees[0].name, "Task created", `${t.id} · ${t.title}`, "[]"])),
    tab("settings", 5, []),
  ] };
}
