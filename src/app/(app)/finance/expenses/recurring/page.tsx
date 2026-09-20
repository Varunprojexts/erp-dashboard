import { PageHeader } from '@/components/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Currency } from '@/components/currency';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { listRecurringExpenseTemplates } from './queries';
import { RecurringTemplateFormDialog } from './template-form-dialog';
import { ConfirmRecurringExpenseButton, RecurringTemplateActiveToggle } from './confirm-button';

export default async function RecurringExpensesPage() {
  const { profile } = await getCurrentProfile();
  const templates = await listRecurringExpenseTemplates(profile.organization_id);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader
        title="Recurring Expenses"
        description="A scheduled item is not a paid expense until confirmed — confirming creates the actual expense and moves the due date forward."
        actions={<RecurringTemplateFormDialog />}
      />
      <Card>
        <CardContent className="p-0">
          {templates.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">No recurring expenses set up yet — rent, subscriptions, retainers and similar repeat costs go here.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Frequency</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Next due</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.map((t) => {
                  const isDue = t.is_active && t.next_due_date <= today;
                  return (
                    <TableRow key={t.id}>
                      <TableCell className="font-medium">{t.name}</TableCell>
                      <TableCell>{t.category_name}</TableCell>
                      <TableCell>{t.project_name ?? '—'}</TableCell>
                      <TableCell className="capitalize">{t.frequency}</TableCell>
                      <TableCell className="text-right"><Currency amount={t.amount} /></TableCell>
                      <TableCell>
                        {new Date(t.next_due_date).toLocaleDateString('en-IN')}
                        {isDue && <Badge variant="outline" className="ml-2 border-warning/40 text-warning">Due</Badge>}
                      </TableCell>
                      <TableCell><RecurringTemplateActiveToggle templateId={t.id} isActive={t.is_active} /></TableCell>
                      <TableCell className="text-right">
                        {t.is_active ? <ConfirmRecurringExpenseButton templateId={t.id} /> : <span className="text-xs text-muted-foreground">Inactive</span>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
