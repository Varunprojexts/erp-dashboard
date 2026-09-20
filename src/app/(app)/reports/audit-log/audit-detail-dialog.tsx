'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Eye } from 'lucide-react';
import type { AuditLogWithActor } from './queries';

/** Old vs new field values for one audit_logs row, side by side — the append-only record the spec requires ("every edit traceable to user, time, and prior value"). */
export function AuditDetailDialog({ log }: { log: AuditLogWithActor }) {
  const [open, setOpen] = useState(false);
  const hasValues = log.old_values || log.new_values;
  if (!hasValues && !log.reason) return <span className="text-xs text-muted-foreground">—</span>;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs">
          <Eye className="h-3.5 w-3.5" /> Details
        </Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            {log.action} · {log.table_name} {log.record_id && <span className="font-normal text-muted-foreground">({log.record_id.slice(0, 8)}…)</span>}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            {log.actor_name} · {new Date(log.created_at).toLocaleString('en-IN')}
          </p>
          {log.reason && (
            <div>
              <p className="mb-1 font-medium">Reason</p>
              <p className="rounded-md border bg-muted/40 p-2 text-muted-foreground">{log.reason}</p>
            </div>
          )}
          {hasValues && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1 font-medium">Before</p>
                <pre className="max-h-80 overflow-auto rounded-md border bg-muted/40 p-2 text-xs">
                  {log.old_values ? JSON.stringify(log.old_values, null, 2) : '—'}
                </pre>
              </div>
              <div>
                <p className="mb-1 font-medium">After</p>
                <pre className="max-h-80 overflow-auto rounded-md border bg-muted/40 p-2 text-xs">
                  {log.new_values ? JSON.stringify(log.new_values, null, 2) : '—'}
                </pre>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
