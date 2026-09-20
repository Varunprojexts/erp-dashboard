'use client';

import { useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Currency } from '@/components/currency';
import { statusLabel } from '@/components/status-badge';
import { useToast } from '@/components/ui/use-toast';
import { moveLeadStage } from './actions';
import { KANBAN_STAGES } from '@/lib/validation/lead';
import type { LeadWithAssignee } from './queries';
import { Phone, CalendarClock } from 'lucide-react';

/**
 * Stage-selector "move" instead of true drag-and-drop: the sandbox this
 * app is built in can't install a DnD library (npm registry blocked), and
 * a per-card stage picker gives the same outcome — a lead can be moved to
 * any stage in one action — without a new dependency. Swap in @dnd-kit
 * here later if/when the deployed project wants drag interactions.
 */
export function KanbanBoard({ leads }: { leads: LeadWithAssignee[] }) {
  const byStage = new Map<string, LeadWithAssignee[]>();
  for (const stage of KANBAN_STAGES) byStage.set(stage, []);
  for (const lead of leads) {
    if (!byStage.has(lead.stage)) byStage.set(lead.stage, []);
    byStage.get(lead.stage)!.push(lead);
  }

  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {KANBAN_STAGES.map((stage) => {
        const stageLeads = byStage.get(stage) ?? [];
        const stageValue = stageLeads.reduce((sum, l) => sum + (l.estimated_value ?? 0), 0);
        return (
          <div key={stage} className="w-72 shrink-0">
            <div className="mb-2 flex items-center justify-between px-1">
              <h3 className="text-sm font-semibold">{statusLabel(stage)}</h3>
              <span className="text-xs text-muted-foreground">{stageLeads.length}</span>
            </div>
            {stageValue > 0 && (
              <p className="mb-2 px-1 text-xs text-muted-foreground">
                <Currency amount={stageValue} /> pipeline
              </p>
            )}
            <div className="space-y-2">
              {stageLeads.map((lead) => (
                <LeadCard key={lead.id} lead={lead} />
              ))}
              {stageLeads.length === 0 && (
                <p className="rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">No leads</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LeadCard({ lead }: { lead: LeadWithAssignee }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function onMove(stage: string) {
    startTransition(async () => {
      const result = await moveLeadStage(lead.id, stage as (typeof KANBAN_STAGES)[number]);
      if (result.success) {
        router.refresh();
      } else {
        toast({ title: 'Could not move lead', description: result.error, variant: 'destructive' });
      }
    });
  }

  const overdueFollowUp = lead.next_follow_up_date && new Date(lead.next_follow_up_date) < new Date();

  return (
    <Card className="transition-opacity" style={{ opacity: pending ? 0.6 : 1 }}>
      <CardContent className="space-y-2 p-3">
        <Link href={`/sales/${lead.id}`} className="block font-medium text-sm hover:underline">
          {lead.company_name}
        </Link>
        {lead.contact_person && <p className="text-xs text-muted-foreground">{lead.contact_person}</p>}
        {lead.estimated_value ? (
          <p className="text-xs font-medium"><Currency amount={lead.estimated_value} /></p>
        ) : null}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          {lead.phone ? (
            <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{lead.phone}</span>
          ) : <span />}
          {lead.next_follow_up_date && (
            <span className={overdueFollowUp ? 'flex items-center gap-1 text-destructive' : 'flex items-center gap-1'}>
              <CalendarClock className="h-3 w-3" />
              {new Date(lead.next_follow_up_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
            </span>
          )}
        </div>
        {lead.assignee_name && <p className="text-xs text-muted-foreground">Owner: {lead.assignee_name}</p>}
        {/* Won/Lost are deliberately not options here — those transitions
            go through fn_mark_lead_won (needs a linked customer/project)
            and fn_mark_lead_lost (needs a reason), both on the lead's own
            page, not a bare status flip. */}
        <Select value={lead.stage} onValueChange={onMove} disabled={pending}>
          <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {KANBAN_STAGES.map((s) => <SelectItem key={s} value={s} className="text-xs">{statusLabel(s)}</SelectItem>)}
          </SelectContent>
        </Select>
      </CardContent>
    </Card>
  );
}
