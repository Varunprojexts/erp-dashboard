import type { LucideIcon } from 'lucide-react';
import {
  House,
  NotebookPen,
  Target,
  Building2,
  FolderKanban,
  Users,
  CalendarRange,
  ClipboardCheck,
  Wallet,
  Receipt,
  Boxes,
  Truck,
  FileText,
  FileStack,
  FolderLock,
  BarChart3,
  Settings,
} from 'lucide-react';

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  group: 'Daily work' | 'Money' | 'More';
  /** matches this href and any sub-route under it */
  matchPrefix?: boolean;
}

/** Every module, grouped by how often it is used: the first group is what is needed each day. */
export const NAV_ITEMS: NavItem[] = [
  { title: 'Overview', href: '/overview', icon: House, group: 'Daily work' },
  { title: 'Daily Entry', href: '/daily', icon: NotebookPen, group: 'Daily work', matchPrefix: true },
  { title: 'Employees', href: '/employees', icon: Users, group: 'Daily work', matchPrefix: true },
  { title: 'Attendance', href: '/attendance', icon: ClipboardCheck, group: 'Daily work', matchPrefix: true },
  { title: 'Projects', href: '/projects', icon: FolderKanban, group: 'Daily work', matchPrefix: true },
  { title: 'Payroll', href: '/payroll', icon: Wallet, group: 'Money', matchPrefix: true },
  { title: 'Expenses & Finance', href: '/finance', icon: Receipt, group: 'Money', matchPrefix: true },
  { title: 'Invoices & Payments', href: '/invoices', icon: FileStack, group: 'Money', matchPrefix: true },
  { title: 'Quotations', href: '/quotations', icon: FileText, group: 'Money', matchPrefix: true },
  { title: 'Customers', href: '/customers', icon: Building2, group: 'Money', matchPrefix: true },
  { title: 'Sales Pipeline', href: '/sales', icon: Target, group: 'Money', matchPrefix: true },
  { title: 'Scheduling', href: '/scheduling', icon: CalendarRange, group: 'More', matchPrefix: true },
  { title: 'Inventory', href: '/inventory', icon: Boxes, group: 'More', matchPrefix: true },
  { title: 'Vendors & Purchases', href: '/vendors', icon: Truck, group: 'More', matchPrefix: true },
  { title: 'Documents', href: '/documents', icon: FolderLock, group: 'More', matchPrefix: true },
  { title: 'Reports', href: '/reports', icon: BarChart3, group: 'More', matchPrefix: true },
  { title: 'Settings', href: '/settings', icon: Settings, group: 'More', matchPrefix: true },
];

export interface QuickCreateItem {
  title: string;
  href: string;
}

/** Spec's quick-create menu: new lead, customer, project, employee, assignment, attendance entry, expense, purchase, inventory item, quotation, invoice, payment, document upload. */
export const QUICK_CREATE_ITEMS: QuickCreateItem[] = [
  { title: "Worker's day", href: '/daily?new=1' },
  { title: 'Lead', href: '/sales?new=1' },
  { title: 'Customer', href: '/customers?new=1' },
  { title: 'Project', href: '/projects?new=1' },
  { title: 'Employee', href: '/employees?new=1' },
  { title: 'Assignment', href: '/scheduling?new=1' },
  { title: 'Attendance entry', href: '/attendance?new=1' },
  { title: 'Expense', href: '/finance/expenses?new=1' },
  { title: 'Purchase order', href: '/vendors/purchase-orders?new=1' },
  { title: 'Inventory item', href: '/inventory?new=1' },
  { title: 'Quotation', href: '/quotations?new=1' },
  { title: 'Invoice', href: '/invoices?new=1' },
  { title: 'Payment', href: '/invoices/payments?new=1' },
  { title: 'Document upload', href: '/documents?new=1' },
];
