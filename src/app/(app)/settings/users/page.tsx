import { PageHeader } from '@/components/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { CreateUserDialog } from './create-user-dialog';
import { UserStatusToggle } from './user-status-toggle';
import type { Profile } from '@/lib/types/database';

export default async function UsersPage() {
  const { profile: me } = await getCurrentProfile();
  const supabase = await createClient();
  const { data } = await supabase
    .from('profiles')
    .select('*')
    .eq('organization_id', me.organization_id)
    .order('created_at', { ascending: true });

  const users = (data ?? []) as Profile[];

  return (
    <div>
      <PageHeader
        title="Users"
        description="Everyone with access to this organization's data. All roles are full-access in v1."
        actions={<CreateUserDialog />}
      />
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Last login</TableHead>
                <TableHead className="text-right">Active</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">
                    {u.display_name}
                    {u.id === me.id && <Badge variant="outline" className="ml-2">You</Badge>}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{u.email}</TableCell>
                  <TableCell className="capitalize">{u.role.replace('_', ' ')}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {u.last_login_at ? new Date(u.last_login_at).toLocaleString('en-IN') : '—'}
                  </TableCell>
                  <TableCell className="text-right">
                    <UserStatusToggle userId={u.id} isActive={u.is_active} isSelf={u.id === me.id} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
