import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Currency } from '@/components/currency';
import { Badge } from '@/components/ui/badge';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { listFinancialAccounts } from '../expenses/queries';
import { AccountFormDialog } from './account-form-dialog';
import { TransferFundsDialog } from './transfer-funds-dialog';

export default async function AccountsPage() {
  const { profile } = await getCurrentProfile();
  const accounts = await listFinancialAccounts(profile.organization_id);
  const total = accounts.reduce((s, a) => s + a.current_balance, 0);

  return (
    <div>
      <PageHeader
        title="Cash &amp; Bank Accounts"
        description={`Total across all accounts: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(total)}`}
        actions={
          <>
            <TransferFundsDialog accounts={accounts} />
            <AccountFormDialog />
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">No accounts yet — add your first cash or bank account.</p>}
        {accounts.map((a) => (
          <Card key={a.id}>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{a.name}</CardTitle>
              <Badge variant="outline" className="capitalize">{a.account_type}</Badge>
            </CardHeader>
            <CardContent>
              <Currency amount={a.current_balance} className="text-2xl font-semibold" />
              {a.account_number && <p className="mt-1 text-xs text-muted-foreground">A/C {a.account_number} {a.ifsc && `· ${a.ifsc}`}</p>}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
