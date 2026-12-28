import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getCompanySettings, getCurrentProfile } from '@/lib/auth/get-profile';
import { SettingsForm } from './settings-form';

export default async function SettingsPage() {
  const { profile } = await getCurrentProfile();
  const settings = await getCompanySettings(profile.organization_id);

  return (
    <div>
      <PageHeader
        title="Company Settings"
        description="Every GST, numbering, and payroll rule the rest of the app relies on — nothing here is hardcoded."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/settings/bot">Telegram bot</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/settings/users">Manage users</Link>
            </Button>
          </>
        }
      />
      <Card>
        <CardContent className="pt-4">
          <SettingsForm settings={settings} />
        </CardContent>
      </Card>
    </div>
  );
}
