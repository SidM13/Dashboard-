export const STATUSES = ["Not Started", "In Progress", "Under Review", "Completed", "Blocked"] as const;
export type Status = (typeof STATUSES)[number];
export const PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Calendar dates are plain YYYY-MM-DD strings so they never shift with time zones. */
export type DateStr = string;
export type AccessRole = "admin" | "employee" | "none";

export interface Employee {
  id: string;
  name: string;
  title: string;
  department: string;
  managerId: string | null;
  email: string;
  avatar: string | null;
  active: boolean;
  access: AccessRole;
  createdAt: string;
  demo?: boolean;
}

export interface Task {
  id: string;
  code: string;
  title: string;
  category: string;
  description: string;
  assigneeId: string;
  priority: Priority;
  status: Status;
  assignedDate: DateStr | null;
  dueDate: DateStr | null;
  completedDate: DateStr | null;
  deliveryLink: string;
  notes: string;
  archivedAt: string | null;
  /** The month (YYYY-MM) of the tab this task is on, when the spreadsheet has a tab per month. */
  month?: string | null;
  createdAt: string;
  updatedAt: string;
  demo?: boolean;
}

export type TaskInput = Pick<
  Task,
  | "title" | "category" | "description" | "assigneeId" | "priority" | "status"
  | "assignedDate" | "dueDate" | "completedDate" | "deliveryLink" | "notes"
>;

export type EmployeeInput = Pick<
  Employee,
  "name" | "title" | "department" | "managerId" | "email" | "avatar" | "active" | "access"
>;

export interface Comment {
  id: string;
  taskId: string;
  authorId: string | null;
  authorName: string;
  authorRole: AccessRole;
  message: string;
  createdAt: string;
}

export type ActivityAction =
  | "Task created" | "Task edited" | "Task assigned" | "Task reassigned" | "Status updated"
  | "Task completed" | "Task archived" | "Task restored" | "Manager comment" | "Employee comment"
  | "Employee added" | "Employee updated" | "Settings updated" | "Google Sheets sync";

export interface FieldChange { field: string; from: string; to: string }

export interface Activity {
  id: string;
  taskId: string | null;
  employeeId: string | null;
  actorId: string | null;
  actorName: string;
  /** The Google account that made the change. Blank for changes made before this was recorded. */
  actorEmail: string;
  action: ActivityAction;
  subject: string;
  changes: FieldChange[];
  at: string;
}

export interface Notification {
  id: string;
  recipientId: string;
  title: string;
  body: string;
  taskId: string | null;
  at: string;
}

export interface Settings {
  companyName: string;
  departments: string[];
  categories: string[];
  taskPrefix: string;
  reminderDays: number;
  employeesCanComplete: boolean;
  firstYear: number;
  lastYear: number;
  timeZone: string;
}

/** "connected" only ever means the server has just read the real spreadsheet successfully. */
export interface SyncInfo {
  state: "connected" | "demo" | "error";
  lastSync: string;
  message?: string;
  /** False until a manager approves the app's extra tabs. Until then the app only reads. */
  canWrite: boolean;
  /** The rest is sent to managers only. */
  title?: string; tab?: string; url?: string; issues?: string[]; unnumbered?: number; missingTabs?: { title: string; holds: string }[]; /** App tabs that need protecting or a newer column. */ outdatedTabs?: string[];
}

export interface DB {
  sync: SyncInfo;
  employees: Employee[];
  tasks: Task[];
  comments: Comment[];
  notifications: Notification[];
  readKeys: string[];
  settings: Settings;
}

export type Basis = "due" | "assigned" | "completed";
export interface Period { year: number; month: number; basis: Basis } // month is 0-11
