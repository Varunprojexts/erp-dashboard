'use server';

import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';

export interface SearchResultGroup {
  label: string;
  items: { id: string; title: string; subtitle?: string; href: string }[];
}

/**
 * Global search across the record types people actually look someone/something
 * up by (spec: "global search across customers, projects, employees, invoices,
 * quotations"). RLS still scopes every query to the caller's organization;
 * the explicit organization_id filter here just avoids five separate
 * full-table scans when Postgres can use the org_id index directly.
 */
export async function globalSearch(query: string): Promise<SearchResultGroup[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const supabase = await createClient();
  const { profile } = await getCurrentProfile();
  const like = `%${q}%`;

  const [leads, customers, projects, employees, invoices, quotations] = await Promise.all([
    supabase
      .from('leads')
      .select('id, company_name, contact_person')
      .eq('organization_id', profile.organization_id)
      .or(`company_name.ilike.${like},contact_person.ilike.${like}`)
      .is('archived_at', null)
      .limit(5),
    supabase
      .from('customers')
      .select('id, display_name, legal_name')
      .eq('organization_id', profile.organization_id)
      .or(`display_name.ilike.${like},legal_name.ilike.${like}`)
      .is('archived_at', null)
      .limit(5),
    supabase
      .from('projects')
      .select('id, project_name, project_code')
      .eq('organization_id', profile.organization_id)
      .or(`project_name.ilike.${like},project_code.ilike.${like}`)
      .is('archived_at', null)
      .limit(5),
    supabase
      .from('employees')
      .select('id, full_name, employee_code, phone')
      .eq('organization_id', profile.organization_id)
      .or(`full_name.ilike.${like},employee_code.ilike.${like},phone.ilike.${like}`)
      .is('archived_at', null)
      .limit(5),
    supabase
      .from('invoices')
      .select('id, invoice_number')
      .eq('organization_id', profile.organization_id)
      .ilike('invoice_number', like)
      .limit(5),
    supabase
      .from('quotations')
      .select('id, quotation_number')
      .eq('organization_id', profile.organization_id)
      .ilike('quotation_number', like)
      .limit(5),
  ]);

  const groups: SearchResultGroup[] = [];

  // Workers first: they are what people look up most.
  if (employees.data?.length) {
    groups.push({
      label: 'Employees',
      items: employees.data.map((e) => ({ id: e.id, title: e.full_name, subtitle: [e.employee_code, e.phone].filter(Boolean).join(' · '), href: `/employees/${e.id}` })),
    });
  }
  if (leads.data?.length) {
    groups.push({
      label: 'Leads',
      items: leads.data.map((l) => ({ id: l.id, title: l.company_name, subtitle: l.contact_person ?? undefined, href: `/sales/${l.id}` })),
    });
  }
  if (customers.data?.length) {
    groups.push({
      label: 'Customers',
      items: customers.data.map((c) => ({ id: c.id, title: c.display_name, subtitle: c.legal_name, href: `/customers/${c.id}` })),
    });
  }
  if (projects.data?.length) {
    groups.push({
      label: 'Projects',
      items: projects.data.map((p) => ({ id: p.id, title: p.project_name, subtitle: p.project_code, href: `/projects/${p.id}` })),
    });
  }
  if (invoices.data?.length) {
    groups.push({
      label: 'Invoices',
      items: invoices.data.map((i) => ({ id: i.id, title: i.invoice_number, href: `/invoices/${i.id}` })),
    });
  }
  if (quotations.data?.length) {
    groups.push({
      label: 'Quotations',
      items: quotations.data.map((q2) => ({ id: q2.id, title: q2.quotation_number, href: `/quotations/${q2.id}` })),
    });
  }

  return groups;
}
