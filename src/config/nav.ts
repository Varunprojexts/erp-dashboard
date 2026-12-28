import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard,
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
  /** matches this href and any sub-route under it */
  matchPrefix?: boolean;
}

/**
 * Daily Entry, then the 16 navigation modules from the spec's "Application
 * navigation" section, in the order the spec lists them (module-boundary routes are
 * documented in ARCHITECTURE.md §3).
 */
export const NAV_ITEMS: NavItem[] = [
  { title: 'Overview', href: '/overview', icon: LayoutDashboard },
  { title: 'Daily Entry', href: '/daily', icon: NotebookPen, matchPrefix: true },
  { title: 'Sales Pipeline', href: '/sales', icon: Target, matchPrefix: true },
  { title: 'Customers', href: '/customers', icon: Building2, matchPrefix: true },
  { title: 'Projects', href: '/projects', icon: FolderKanban, matchPrefix: true },
  { title: 'Employees', href: '/employees', icon: Users, matchPrefix: true },
  { title: 'Scheduling', href: '/scheduling', icon: CalendarRange, matchPrefix: true },
  { title: 'Attendance', href: '/attendance', icon: ClipboardCheck, matchPrefix: true },
  { title: 'Payroll', href: '/payroll', icon: Wallet, matchPrefix: true },
  { title: 'Expenses & Finance', href: '/finance', icon: Receipt, matchPrefix: true },
  { title: 'Inventory', href: '/inventory', icon: Boxes, matchPrefix: true },
  { title: 'Vendors & Purchases', href: '/vendors', icon: Truck, matchPrefix: true },
  { title: 'Quotations', href: '/quotations', icon: FileText, matchPrefix: true },
  { title: 'Invoices & Payments', href: '/invoices', icon: FileStack, matchPrefix: true },
  { title: 'Documents', href: '/documents', icon: FolderLock, matchPrefix: true },
  { title: 'Reports', href: '/reports', icon: BarChart3, matchPrefix: true },
  { title: 'Settings', href: '/settings', icon: Settings, matchPrefix: true },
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
