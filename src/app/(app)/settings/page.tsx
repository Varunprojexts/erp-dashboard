import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getCompanySettings, getCurrentProfile } from '@/lib/auth/get-profile';
import { DownloadAllButton } from './download-all-button';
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
      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-4">
          <div className="max-w-xl">
            <h2 className="font-medium">Keep a copy of your data</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Saves every record in one Excel file. Do this once a week. The file has wages and bank details, so keep it
              private. Uploaded photos and papers are not inside it.
            </p>
          </div>
          <DownloadAllButton />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4">
          <SettingsForm settings={settings} />
        </CardContent>
      </Card>
    </div>
  );
}
