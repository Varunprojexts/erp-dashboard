'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { createUser } from '../actions';
import { UserPlus } from 'lucide-react';

function randomPassword() {
  return Math.random().toString(36).slice(2, 8) + Math.random().toString(36).toUpperCase().slice(2, 6) + '!9';
}

export function CreateUserDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const [password, setPassword] = useState(randomPassword());
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'admin' | 'owner' | 'accountant' | 'hr' | 'site_supervisor'>('admin');

  function submit() {
    startTransition(async () => {
      const result = await createUser({ email, displayName: name, role, temporaryPassword: password });
      if (result.success) {
        toast({
          title: 'User created',
          description: `Share this one-time temporary password with ${name}: ${password}`,
        });
        setOpen(false);
        setEmail('');
        setName('');
        setPassword(randomPassword());
      } else {
        toast({ title: 'Could not create user', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5">
          <UserPlus className="h-4 w-4" /> New user
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a teammate</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Full name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Sharma" />
          </div>
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="priya@company.com" />
          </div>
          <div className="space-y-1.5">
            <Label>Role</Label>
            <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="admin">Admin (full access)</SelectItem>
                <SelectItem value="owner">Owner</SelectItem>
                <SelectItem value="accountant">Accountant</SelectItem>
                <SelectItem value="hr">HR</SelectItem>
                <SelectItem value="site_supervisor">Site Supervisor</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              All roles have full access in v1 (spec: role-based restrictions are a future phase).
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>Temporary password</Label>
            <Input value={password} onChange={(e) => setPassword(e.target.value)} />
            <p className="text-xs text-muted-foreground">Share this with them directly — no email is sent.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={pending || !email || !name}>
            {pending ? 'Creating…' : 'Create user'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
