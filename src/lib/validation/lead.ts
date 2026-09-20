import { z } from 'zod';

export const LEAD_STAGES = [
  'new_lead',
  'contacted',
  'requirement_received',
  'site_visit',
  'quotation_preparing',
  'quotation_sent',
  'negotiation',
  'won',
  'lost',
  'on_hold',
] as const;

/** Stages shown as Kanban columns — won/lost are terminal and surfaced separately. */
export const KANBAN_STAGES = LEAD_STAGES.filter((s) => s !== 'won' && s !== 'lost');

export const leadSchema = z.object({
  company_name: z.string().min(2, 'Required'),
  contact_person: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  pincode: z.string().optional().nullable(),
  source: z.string().optional().nullable(),
  referral: z.string().optional().nullable(),
  service_required: z.enum(['manpower', 'fixed_project', 'hybrid', 'maintenance', 'other']).optional().nullable(),
  estimated_value: z.coerce.number().optional().nullable(),
  expected_start_date: z.string().optional().nullable(),
  assigned_to: z.string().uuid().optional().nullable(),
  stage: z.enum(LEAD_STAGES).default('new_lead'),
  next_follow_up_date: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export type LeadFormValues = z.infer<typeof leadSchema>;

export const salesActivitySchema = z.object({
  lead_id: z.string().uuid().optional().nullable(),
  customer_id: z.string().uuid().optional().nullable(),
  activity_type: z.enum(['call', 'meeting', 'note', 'email', 'site_visit', 'follow_up_task']),
  subject: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  activity_date: z.string().optional().nullable(),
  due_date: z.string().optional().nullable(),
});

export type SalesActivityFormValues = z.infer<typeof salesActivitySchema>;

export const markLeadLostSchema = z.object({
  reason: z.string().min(3, 'A reason is required to mark a lead lost.'),
});
