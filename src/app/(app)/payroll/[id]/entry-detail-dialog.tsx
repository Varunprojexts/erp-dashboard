'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Currency } from '@/components/currency';
import { useToast } from '@/components/ui/use-toast';
import { setStatutoryAmounts, addPayrollAdjustment, recordPayrollPayment, recordAdvanceRepayment } from '../actions';
import type { PayrollEntry, PayrollAdjustment, EmployeeAdvance } from '@/lib/types/database';

type Entry = PayrollEntry & { employee_name: string; employee_code: string };

export function EntryDetailDialog({
  entry,
  adjustments,
  advances,
  accounts,
  locked,
  open,
  onOpenChange,
}: {
  entry: Entry;
  adjustments: PayrollAdjustment[];
  advances: EmployeeAdvance[];
  accounts: { id: string; name: string }[];
  locked: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pf, setPf] = useState(String(entry.statutory_pf));
  const [esi, setEsi] = useState(String(entry.statutory_esi));
  const [pt, setPt] = useState(String(entry.statutory_pt));
  const [tds, setTds] = useState(String(entry.statutory_tds));
  const [adjType, setAdjType] = useState<'bonus' | 'allowance' | 'reimbursement' | 'deduction' | 'penalty' | 'manual'>('bonus');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payAccount, setPayAccount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [repayAmounts, setRepayAmounts] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function saveStatutory() {
    startTransition(async () => {
      const result = await setStatutoryAmounts(entry.id, Number(pf), Number(esi), Number(pt), Number(tds));
      if (result.success) { toast({ title: 'Statutory amounts saved' }); router.refresh(); }
      else toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
    });
  }

  function submitAdjustment() {
    if (!adjAmount || !adjReason) return;
    startTransition(async () => {
      const result = await addPayrollAdjustment(entry.id, adjType, Number(adjAmount), adjReason);
      if (result.success) { toast({ title: 'Adjustment added' }); setAdjAmount(''); setAdjReason(''); router.refresh(); }
      else toast({ title: 'Could not add adjustment', description: result.error, variant: 'destructive' });
    });
  }

  function submitPayment() {
    if (!payAmount) return;
    startTransition(async () => {
      const result = await recordPayrollPayment(entry.id, Number(payAmount), payRef || null, payAccount || null);
      if (result.success) { toast({ title: 'Payment recorded' }); setPayAmount(''); setPayRef(''); router.refresh(); }
      else toast({ title: 'Could not record payment', description: result.error, variant: 'destructive' });
    });
  }

  function submitRepayment(advanceId: string) {
    const amount = Number(repayAmounts[advanceId]);
    if (!amount || amount <= 0) return;
    startTransition(async () => {
      const result = await recordAdvanceRepayment(advanceId, entry.id, amount);
      if (result.success) {
        toast({ title: 'Repayment recorded against this payroll entry' });
        setRepayAmounts((prev) => ({ ...prev, [advanceId]: '' }));
        router.refresh();
      } else {
        toast({ title: 'Could not record repayment', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between pr-6">
            <span>{entry.employee_name} <span className="font-normal text-muted-foreground">({entry.employee_code})</span></span>
            <a
              href={`/api/pdf/payroll-entries/${entry.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-normal text-primary hover:underline"
            >
              Salary slip PDF
            </a>
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 rounded-md border p-3 text-sm">
            <Row label="Wage method"><span className="capitalize">{entry.wage_method}</span></Row>
            <Row label="Rate used"><Currency amount={entry.rate_used} /></Row>
            <Row label="Base pay"><Currency amount={entry.base_pay} /></Row>
            <Row label="Overtime pay"><Currency amount={entry.overtime_pay} /></Row>
            <Row label="Bonuses"><Currency amount={entry.bonuses} /></Row>
            <Row label="Allowances"><Currency amount={entry.allowances} /></Row>
            <Row label="Reimbursements"><Currency amount={entry.reimbursements} /></Row>
            <Row label="Gross earnings"><Currency amount={entry.gross_earnings} className="font-semibold" /></Row>
          </div>
          <div className="space-y-1.5 rounded-md border p-3 text-sm">
            <Row label="Advances recovered"><Currency amount={entry.advances_recovered} /></Row>
            <Row label="Other deductions"><Currency amount={entry.deductions} /></Row>
            <Row label="Other recoveries"><Currency amount={entry.other_recoveries} /></Row>
            <Row label="Net pay"><Currency amount={entry.net_pay} className="font-semibold" /></Row>
            <Row label="Paid so far"><Currency amount={entry.paid_amount} /></Row>
            <Row label="Balance"><Currency amount={entry.net_pay - entry.paid_amount} colorize /></Row>
          </div>
        </div>

        {!locked && (
          <div>
            <p className="mb-2 text-sm font-semibold">Statutory deductions (confirm before approving)</p>
            <div className="grid grid-cols-4 gap-2">
              <div><Label className="text-xs">PF</Label><Input type="number" value={pf} onChange={(e) => setPf(e.target.value)} /></div>
              <div><Label className="text-xs">ESI</Label><Input type="number" value={esi} onChange={(e) => setEsi(e.target.value)} /></div>
              <div><Label className="text-xs">PT</Label><Input type="number" value={pt} onChange={(e) => setPt(e.target.value)} /></div>
              <div><Label className="text-xs">TDS</Label><Input type="number" value={tds} onChange={(e) => setTds(e.target.value)} /></div>
            </div>
            <Button size="sm" variant="outline" className="mt-2" disabled={pending} onClick={saveStatutory}>Save statutory amounts</Button>
          </div>
        )}

        {/* Adjustments and advance recoveries stay available even on a locked period — the
            spec requires locked payroll to remain editable only via traceable correction
            entries (a mandatory reason for adjustments; a dated, audited repayment row for
            advances), never by silently rewriting the original figures. */}
        {locked && (
          <p className="text-xs text-muted-foreground">
            This period is locked. Base pay and statutory amounts are frozen — use an adjustment or advance recovery below to make a traceable correction.
          </p>
        )}

        <div>
          <p className="mb-2 text-sm font-semibold">Add adjustment</p>
          <div className="grid grid-cols-4 gap-2">
            <Select value={adjType} onValueChange={(v) => setAdjType(v as any)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="bonus">Bonus</SelectItem>
                <SelectItem value="allowance">Allowance</SelectItem>
                <SelectItem value="reimbursement">Reimbursement</SelectItem>
                <SelectItem value="deduction">Deduction</SelectItem>
                <SelectItem value="penalty">Penalty</SelectItem>
                <SelectItem value="manual">Manual</SelectItem>
              </SelectContent>
            </Select>
            <Input type="number" placeholder="Amount" value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} />
            <Input className="col-span-2" placeholder="Reason (required)" value={adjReason} onChange={(e) => setAdjReason(e.target.value)} />
          </div>
          <Button size="sm" variant="outline" className="mt-2" disabled={pending || !adjAmount || !adjReason} onClick={submitAdjustment}>Add adjustment</Button>
          {adjustments.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {adjustments.map((a) => (
                <li key={a.id}>{a.adjustment_type}: <Currency amount={a.amount} /> — {a.reason}</li>
              ))}
            </ul>
          )}
        </div>

        {advances.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-semibold">Outstanding advances</p>
            <div className="space-y-2">
              {advances.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-2 rounded-md border p-2 text-sm">
                  <div>
                    <div>Advanced <Currency amount={a.amount} /> on {new Date(a.advance_date).toLocaleDateString('en-IN')}</div>
                    <div className="text-xs text-muted-foreground">Balance: <Currency amount={a.balance} /></div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      className="w-28"
                      placeholder="Amount"
                      value={repayAmounts[a.id] ?? ''}
                      onChange={(e) => setRepayAmounts((prev) => ({ ...prev, [a.id]: e.target.value }))}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending || !repayAmounts[a.id] || Number(repayAmounts[a.id]) <= 0}
                      onClick={() => submitRepayment(a.id)}
                    >
                      Recover here
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Recovering against this entry adds it to advances recovered and reduces net pay.</p>
          </div>
        )}

        <div>
          <p className="mb-2 text-sm font-semibold">Record payment</p>
          <div className="grid grid-cols-3 gap-2">
            <Input type="number" placeholder="Amount" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
            <Select value={payAccount} onValueChange={setPayAccount}>
              <SelectTrigger><SelectValue placeholder="Account" /></SelectTrigger>
              <SelectContent>{accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
            </Select>
            <Input placeholder="Reference" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          </div>
          <Button size="sm" className="mt-2" disabled={pending || !payAmount} onClick={submitPayment}>Record payment</Button>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span>{children}</span>
    </div>
  );
}
