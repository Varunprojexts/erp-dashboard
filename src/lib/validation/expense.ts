import { z } from 'zod';

export const expenseSchema = z
  .object({
    expense_date: z.string().min(1, 'Required'),
    amount: z.coerce.number().positive('Must be greater than 0'),
    category_id: z.string().uuid('Select a category'),
    project_id: z.string().uuid().optional().nullable(),
    vendor_id: z.string().uuid().optional().nullable(),
    payee_name: z.string().optional().nullable(),
    description: z.string().optional().nullable(),
    quantity: z.coerce.number().optional().nullable(),
    tax_amount: z.coerce.number().min(0).default(0),
    payment_method: z.enum(['cash', 'bank_transfer', 'upi', 'cheque', 'card', 'other']).optional().nullable(),
    paid_from_account_id: z.string().uuid().optional().nullable(),
    no_project_ack: z.coerce.boolean().default(false),
    notes: z.string().optional().nullable(),
  })
  .refine((v) => v.project_id || v.no_project_ack, {
    message: 'Select a project, or confirm this is a company-wide expense with no project.',
    path: ['no_project_ack'],
  });

export type ExpenseFormValues = z.infer<typeof expenseSchema>;

export const expenseCategorySchema = z.object({
  name: z.string().min(1, 'Required'),
  parent_category_id: z.string().uuid().optional().nullable(),
});

export const recurringExpenseTemplateSchema = z.object({
  name: z.string().min(1, 'Required'),
  category_id: z.string().uuid('Select a category'),
  project_id: z.string().uuid().optional().nullable(),
  amount: z.coerce.number().positive('Must be greater than 0'),
  frequency: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']),
  start_date: z.string().min(1, 'Required'),
  end_date: z.string().optional().nullable(),
  next_due_date: z.string().min(1, 'Required'),
  reminder_days_before: z.coerce.number().int().min(0).default(3),
});

export type RecurringExpenseTemplateFormValues = z.infer<typeof recurringExpenseTemplateSchema>;

export const financialAccountSchema = z.object({
  name: z.string().min(1, 'Required'),
  account_type: z.enum(['cash', 'bank', 'upi']),
  account_number: z.string().optional().nullable(),
  ifsc: z.string().optional().nullable(),
  opening_balance: z.coerce.number().default(0),
});

export type FinancialAccountFormValues = z.infer<typeof financialAccountSchema>;
