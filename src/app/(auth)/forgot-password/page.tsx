'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { requestPasswordReset, type LoginState } from '../login/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useState } from 'react';

const initialState: LoginState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? 'Sending…' : 'Send reset link'}
    </Button>
  );
}

export default function ForgotPasswordPage() {
  const [state, formAction] = useActionState(requestPasswordReset, initialState);
  const [submitted, setSubmitted] = useState(false);

  if (submitted) {
    return (
      <div className="space-y-3 text-sm">
        <p>If that email has an account, a reset link is on its way. Check your inbox.</p>
        <Link href="/login" className="text-primary hover:underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form
      action={(fd) => {
        formAction(fd);
        setSubmitted(true);
      }}
      className="space-y-4"
    >
      <p className="text-sm text-muted-foreground">Enter your email and we&apos;ll send you a reset link.</p>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@company.com" />
      </div>
      {state.error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}
      <SubmitButton />
      <div className="text-center text-sm">
        <Link href="/login" className="text-muted-foreground hover:text-primary hover:underline">
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
