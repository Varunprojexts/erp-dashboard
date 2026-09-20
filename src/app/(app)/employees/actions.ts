'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { employeeSchema } from '@/lib/validation/employee';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { getNextEmployeeCode } from './queries';
import { toCsv } from '@/lib/csv/to-csv';
import { recordExport } from '@/lib/actions/record-export';
import type { Employee, WageMethod } from '@/lib/types/database';

/** Exports every non-archived employee for this org — the whole directory, not just the current page/search. */
export async function exportEmployeesCsv(): Promise<ActionResult<{ csv: string; filename: string }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .eq('organization_id', profile.organization_id)
      .is('archived_at', null)
      .order('full_name');
    if (error) throw error;
    const csv = toCsv((data ?? []) as Employee[], [
      { header: 'Employee code', value: (r) => r.employee_code },
      { header: 'Full name', value: (r) => r.full_name },
      { header: 'Phone', value: (r) => r.phone },
      { header: 'Trade', value: (r) => r.trade },
      { header: 'Skill level', value: (r) => r.skill_level },
      { header: 'Employment type', value: (r) => r.employment_type },
      { header: 'Joining date', value: (r) => r.joining_date },
      { header: 'Status', value: (r) => r.status },
      { header: 'Wage method', value: (r) => r.wage_method },
      { header: 'Base rate', value: (r) => r.base_rate },
      { header: 'Payment preference', value: (r) => r.payment_preference },
      { header: 'Bank account no.', value: (r) => r.bank_account_no },
      { header: 'Bank IFSC', value: (r) => r.bank_ifsc },
    ]);
    await recordExport(profile.organization_id, profile.id, 'employees');
    return actionOk({ csv, filename: 'employees.csv' });
  } catch (error) {
    return actionError(error, 'Could not export employees.');
  }
}

export async function createEmployee(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = employeeSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('employees')
      .insert({ ...parsed.data, organization_id: profile.organization_id })
      .select('id')
      .single();
    if (error) throw error;
    revalidatePath('/employees');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not create employee — check the employee code is unique.');
  }
}

export async function updateEmployee(id: string, raw: unknown): Promise<ActionResult> {
  const parsed = employeeSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('employees').update(parsed.data).eq('id', id);
    if (error) throw error;
    revalidatePath('/employees');
    revalidatePath(`/employees/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update employee.');
  }
}

export async function archiveEmployee(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('employees').update({ archived_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    revalidatePath('/employees');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not archive employee. They may have active assignments.');
  }
}

export async function suggestNextEmployeeCode(): Promise<string> {
  const { profile } = await getCurrentProfile();
  return getNextEmployeeCode(profile.organization_id);
}

export interface BulkImportRow {
  employee_code?: string;
  full_name: string;
  phone?: string;
  trade: string;
  employment_type?: string;
  joining_date: string;
  wage_method: string;
  base_rate: number;
  city?: string;
  state?: string;
}

const EMPLOYMENT_TYPES = ['permanent', 'temporary', 'contract', 'casual', 'subcontracted'] as const;
type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
function isEmploymentType(v: string): v is EmploymentType {
  return (EMPLOYMENT_TYPES as readonly string[]).includes(v);
}

const WAGE_METHODS = ['hourly', 'daily', 'monthly'] as const;
function isWageMethod(v: string): v is WageMethod {
  return (WAGE_METHODS as readonly string[]).includes(v);
}

/**
 * Bulk CSV import (spec: "employee directory with bulk CSV import"). Parsing
 * happens client-side (PapaParse, for instant preview); this action does
 * the actual insert in one batch so a partial failure doesn't leave the
 * directory half-imported — Postgres rejects the whole batch atomically if
 * any row is invalid, and we surface exactly which row via the error text.
 */
export async function bulkImportEmployees(rows: BulkImportRow[]): Promise<ActionResult<{ inserted: number }>> {
  if (rows.length === 0) return { success: false, error: 'No rows to import.' };
  if (rows.length > 500) return { success: false, error: 'Import at most 500 rows at a time.' };

  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();

    let autoCodeSeq: number | null = null;
    const { data: settings } = await supabase
      .from('company_settings')
      .select('employee_code_prefix')
      .eq('organization_id', profile.organization_id)
      .single();

    const payload: (Partial<Employee> & {
      organization_id: string; employee_code: string; full_name: string; trade: string;
      wage_method: WageMethod; base_rate: number;
    })[] = [];
    for (const [i, row] of rows.entries()) {
      if (!row.full_name || !row.trade || !row.joining_date || !row.wage_method || row.base_rate == null) {
        return { success: false, error: `Row ${i + 1}: full_name, trade, joining_date, wage_method and base_rate are required.` };
      }
      if (!isWageMethod(row.wage_method)) {
        return { success: false, error: `Row ${i + 1}: wage_method must be one of ${WAGE_METHODS.join(', ')}.` };
      }
      const employmentType = row.employment_type || 'temporary';
      if (!isEmploymentType(employmentType)) {
        return { success: false, error: `Row ${i + 1}: employment_type must be one of ${EMPLOYMENT_TYPES.join(', ')}.` };
      }
      let code = row.employee_code?.trim();
      if (!code) {
        if (autoCodeSeq === null) {
          const { count } = await supabase
            .from('employees')
            .select('id', { count: 'exact', head: true })
            .eq('organization_id', profile.organization_id);
          autoCodeSeq = (count ?? 0) + 1;
        }
        code = `${settings?.employee_code_prefix ?? 'EMP'}-${String(autoCodeSeq).padStart(4, '0')}`;
        autoCodeSeq += 1;
      }
      payload.push({
        organization_id: profile.organization_id,
        employee_code: code,
        full_name: row.full_name,
        phone: row.phone || null,
        trade: row.trade,
        employment_type: employmentType,
        joining_date: row.joining_date,
        wage_method: row.wage_method,
        base_rate: row.base_rate,
        city: row.city || null,
        state: row.state || null,
        status: 'available',
        payment_preference: 'cash',
      });
    }

    const { data, error } = await supabase.from('employees').insert(payload).select('id');
    if (error) throw error;
    revalidatePath('/employees');
    return actionOk({ inserted: data?.length ?? 0 });
  } catch (error) {
    return actionError(error, 'Import failed — check for duplicate employee codes.');
  }
}
