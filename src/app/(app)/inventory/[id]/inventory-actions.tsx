'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/components/ui/use-toast';
import {
  receiveInventory, issueInventory, returnInventory, consumeInventory,
  transferInventory, adjustInventory, markInventoryCondition,
} from '../actions';
import { getProjectOptions } from '@/app/(app)/attendance/actions';
import { getEmployeeOptions } from '@/app/(app)/projects/actions';
import { ChevronDown, AlertTriangle } from 'lucide-react';

type DialogKind = 'receive' | 'issue' | 'return' | 'consume' | 'transfer' | 'adjust' | 'condition' | null;

const OVERRIDE_MARKER = 'Confirm the override explicitly';

export function InventoryActions({ itemId, itemType }: { itemId: string; itemType: string }) {
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [projects, setProjects] = useState<{ id: string; project_name: string; project_code: string }[]>([]);
  const [employees, setEmployees] = useState<{ id: string; full_name: string; employee_code: string }[]>([]);

  useEffect(() => {
    if (dialog) {
      getProjectOptions().then(setProjects);
      getEmployeeOptions().then(setEmployees);
    }
  }, [dialog]);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" className="gap-1.5">Record movement <ChevronDown className="h-3.5 w-3.5" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setDialog('receive')}>Receive stock</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog('issue')}>Issue to project / employee</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog('return')}>Return to stock</DropdownMenuItem>
          {itemType === 'consumable' && <DropdownMenuItem onClick={() => setDialog('consume')}>Consume on a project</DropdownMenuItem>}
          {itemType !== 'consumable' && <DropdownMenuItem onClick={() => setDialog('transfer')}>Transfer between projects</DropdownMenuItem>}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setDialog('adjust')}>Manual stock adjustment</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog('condition')}>Mark damaged / lost / retired…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {dialog === 'receive' && <ReceiveDialog itemId={itemId} onClose={() => setDialog(null)} />}
      {dialog === 'issue' && <IssueDialog itemId={itemId} projects={projects} employees={employees} onClose={() => setDialog(null)} />}
      {dialog === 'return' && <ReturnDialog itemId={itemId} projects={projects} employees={employees} onClose={() => setDialog(null)} />}
      {dialog === 'consume' && <ConsumeDialog itemId={itemId} projects={projects} onClose={() => setDialog(null)} />}
      {dialog === 'transfer' && <TransferDialog itemId={itemId} projects={projects} onClose={() => setDialog(null)} />}
      {dialog === 'adjust' && <AdjustDialog itemId={itemId} onClose={() => setDialog(null)} />}
      {dialog === 'condition' && <ConditionDialog itemId={itemId} projects={projects} employees={employees} onClose={() => setDialog(null)} />}
    </>
  );
}

function useRunner(itemId: string, onClose: () => void) {
  const [pending, startTransition] = useTransition();
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const { toast } = useToast();
  const router = useRouter();

  function run(fn: () => Promise<{ success: boolean; error?: string }>, successMsg: string, allowOverride = false) {
    setOverrideError(null);
    startTransition(async () => {
      const result = await fn();
      if (result.success) {
        toast({ title: successMsg });
        router.refresh();
        onClose();
      } else if (allowOverride && result.error?.includes(OVERRIDE_MARKER)) {
        setOverrideError(result.error);
      } else {
        toast({ title: 'Action failed', description: result.error, variant: 'destructive' });
      }
    });
  }

  return { pending, run, overrideError, setOverrideError };
}

function OverrideNotice({ error }: { error: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-sm text-destructive">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p>{error}</p>
        <p className="mt-1 text-foreground">Submit again to confirm this exception and proceed anyway.</p>
      </div>
    </div>
  );
}

function ReceiveDialog({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [date, setDate] = useState('');
  const { pending, run } = useRunner(itemId, onClose);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Receive stock</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Quantity</Label><Input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
          <div><Label>Unit cost (₹, optional)</Label><Input type="number" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} /></div>
          <div className="col-span-2"><Label>Date (optional)</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={pending || !quantity}
            onClick={() => run(() => receiveInventory(itemId, {
              quantity: Number(quantity), unit_cost: unitCost ? Number(unitCost) : null, movement_date: date || null,
            }), 'Stock received')}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IssueDialog({
  itemId, projects, employees, onClose,
}: { itemId: string; projects: { id: string; project_name: string; project_code: string }[]; employees: { id: string; full_name: string; employee_code: string }[]; onClose: () => void }) {
  const [target, setTarget] = useState<'project' | 'employee'>('project');
  const [quantity, setQuantity] = useState('');
  const [projectId, setProjectId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [reason, setReason] = useState('');
  const { pending, run, overrideError } = useRunner(itemId, onClose);

  function submit(override: boolean) {
    run(() => issueInventory(itemId, {
      quantity: Number(quantity), target, project_id: target === 'project' ? projectId : null,
      employee_custodian_id: target === 'employee' ? employeeId : null, reason: reason || null, override_negative_stock: override,
    }), 'Stock issued', true);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Issue stock</DialogTitle></DialogHeader>
        {overrideError && <OverrideNotice error={overrideError} />}
        <div className="space-y-3">
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" checked={target === 'project'} onChange={() => setTarget('project')} /> To project</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={target === 'employee'} onChange={() => setTarget('employee')} /> To employee</label>
          </div>
          <div><Label>Quantity</Label><Input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
          {target === 'project' ? (
            <div>
              <Label>Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
                <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
              </Select>
            </div>
          ) : (
            <div>
              <Label>Employee</Label>
              <Select value={employeeId} onValueChange={setEmployeeId}>
                <SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger>
                <SelectContent>{employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name} · {e.employee_code}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div><Label>Reason / note (optional)</Label><Input value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={pending || !quantity || (target === 'project' ? !projectId : !employeeId)}
            onClick={() => submit(!!overrideError)}
          >
            {overrideError ? 'Confirm and issue anyway' : 'Issue'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReturnDialog({
  itemId, projects, employees, onClose,
}: { itemId: string; projects: { id: string; project_name: string; project_code: string }[]; employees: { id: string; full_name: string; employee_code: string }[]; onClose: () => void }) {
  const [target, setTarget] = useState<'project' | 'employee'>('project');
  const [quantity, setQuantity] = useState('');
  const [projectId, setProjectId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [reason, setReason] = useState('');
  const { pending, run } = useRunner(itemId, onClose);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Return stock</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" checked={target === 'project'} onChange={() => setTarget('project')} /> From project</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={target === 'employee'} onChange={() => setTarget('employee')} /> From employee</label>
          </div>
          <div><Label>Quantity</Label><Input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
          {target === 'project' ? (
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
              <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
            </Select>
          ) : (
            <Select value={employeeId} onValueChange={setEmployeeId}>
              <SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger>
              <SelectContent>{employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name} · {e.employee_code}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <Input placeholder="Reason / note (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={pending || !quantity}
            onClick={() => run(() => returnInventory(itemId, {
              quantity: Number(quantity), project_id: target === 'project' ? projectId : null,
              employee_custodian_id: target === 'employee' ? employeeId : null, reason: reason || null,
            }), 'Return recorded')}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConsumeDialog({
  itemId, projects, onClose,
}: { itemId: string; projects: { id: string; project_name: string; project_code: string }[]; onClose: () => void }) {
  const [quantity, setQuantity] = useState('');
  const [projectId, setProjectId] = useState('');
  const [reason, setReason] = useState('');
  const { pending, run, overrideError } = useRunner(itemId, onClose);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Consume stock on a project</DialogTitle></DialogHeader>
        {overrideError && <OverrideNotice error={overrideError} />}
        <div className="space-y-3">
          <div><Label>Quantity</Label><Input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
          <div>
            <Label>Project</Label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
              <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Input placeholder="Reason / note (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className="text-xs text-muted-foreground">This permanently reduces stock on hand and counts toward the project's material cost.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={pending || !quantity || !projectId}
            onClick={() => run(() => consumeInventory(itemId, {
              quantity: Number(quantity), project_id: projectId, reason: reason || null, override_negative_stock: !!overrideError,
            }), 'Consumption recorded', true)}
          >
            {overrideError ? 'Confirm and consume anyway' : 'Consume'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TransferDialog({
  itemId, projects, onClose,
}: { itemId: string; projects: { id: string; project_name: string; project_code: string }[]; onClose: () => void }) {
  const [quantity, setQuantity] = useState('');
  const [fromProjectId, setFromProjectId] = useState('');
  const [toProjectId, setToProjectId] = useState('');
  const [reason, setReason] = useState('');
  const { pending, run } = useRunner(itemId, onClose);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Transfer between projects</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Quantity</Label><Input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
          <div>
            <Label>From project (optional — leave blank if currently unissued)</Label>
            <Select value={fromProjectId} onValueChange={setFromProjectId}>
              <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
              <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>To project</Label>
            <Select value={toProjectId} onValueChange={setToProjectId}>
              <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
              <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Input placeholder="Reason / note (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={pending || !quantity || !toProjectId}
            onClick={() => run(() => transferInventory(itemId, {
              quantity: Number(quantity), from_project_id: fromProjectId || null, to_project_id: toProjectId, reason: reason || null,
            }), 'Transfer recorded')}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AdjustDialog({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const [quantity, setQuantity] = useState('');
  const [direction, setDirection] = useState<'increase' | 'decrease'>('decrease');
  const [reason, setReason] = useState('');
  const { pending, run } = useRunner(itemId, onClose);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Manual stock adjustment</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Quantity</Label><Input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
            <div>
              <Label>Direction</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as any)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="increase">Increase</SelectItem>
                  <SelectItem value="decrease">Decrease</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <Input placeholder="Reason (required — e.g. physical stock count correction)" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={pending || !quantity || !reason}
            onClick={() => run(() => adjustInventory(itemId, { quantity: Number(quantity), direction, reason }), 'Adjustment applied')}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConditionDialog({
  itemId, projects, employees, onClose,
}: { itemId: string; projects: { id: string; project_name: string; project_code: string }[]; employees: { id: string; full_name: string; employee_code: string }[]; onClose: () => void }) {
  const [quantity, setQuantity] = useState('');
  const [movementType, setMovementType] = useState<'damaged' | 'lost' | 'retired' | 'disposed' | 'under_repair'>('damaged');
  const [target, setTarget] = useState<'none' | 'project' | 'employee'>('none');
  const [projectId, setProjectId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [reason, setReason] = useState('');
  const { pending, run } = useRunner(itemId, onClose);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Mark condition</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Quantity</Label><Input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
            <div>
              <Label>Condition</Label>
              <Select value={movementType} onValueChange={(v) => setMovementType(v as any)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="damaged">Damaged</SelectItem>
                  <SelectItem value="lost">Lost</SelectItem>
                  <SelectItem value="retired">Retired</SelectItem>
                  <SelectItem value="disposed">Disposed</SelectItem>
                  <SelectItem value="under_repair">Sent for repair</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" checked={target === 'none'} onChange={() => setTarget('none')} /> In store</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={target === 'project'} onChange={() => setTarget('project')} /> At project</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={target === 'employee'} onChange={() => setTarget('employee')} /> With employee</label>
          </div>
          {target === 'project' && (
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
              <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
            </Select>
          )}
          {target === 'employee' && (
            <Select value={employeeId} onValueChange={setEmployeeId}>
              <SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger>
              <SelectContent>{employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name} · {e.employee_code}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <Input placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={pending || !quantity || !reason}
            onClick={() => run(() => markInventoryCondition(itemId, {
              quantity: Number(quantity), movement_type: movementType,
              project_id: target === 'project' ? projectId : null, employee_custodian_id: target === 'employee' ? employeeId : null,
              reason,
            }), 'Condition updated')}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
