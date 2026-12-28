import { PageHeader } from '@/components/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import type { BotSender } from '@/lib/types/database';
import { SenderToggle } from './sender-toggle';

export default async function BotSettingsPage() {
  const { profile } = await getCurrentProfile();
  const supabase = await createClient();
  const { data, error } = await supabase.from('bot_senders').select('*').eq('organization_id', profile.organization_id).order('created_at');
  if (error) throw error;
  const senders = (data ?? []) as BotSender[];

  return (
    <div>
      <PageHeader
        title="Telegram bot"
        description="People who may add daily entries by message. They can also ask the bot about any worker's spending, so only switch on people you know."
      />
      <Card>
        <CardContent className="p-0">
          {senders.length === 0 ? (
            <p className="p-8 text-center text-muted-foreground">Nobody yet. Send any message to the bot from Telegram and the person will appear here.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Name in Telegram</TableHead><TableHead>Code</TableHead><TableHead className="text-right">Allowed</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {senders.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.display_name}</TableCell>
                    <TableCell className="text-muted-foreground">{s.chat_id}</TableCell>
                    <TableCell className="text-right"><SenderToggle id={s.id} name={s.display_name} isActive={s.is_active} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
