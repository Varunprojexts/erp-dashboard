import { BrandMark } from '@/components/shell/brand';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center app-backdrop px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <BrandMark className="mx-auto mb-4 h-14 w-14" />
          <h1 className="text-2xl font-medium">Shrestha Company</h1>
          <p className="text-sm text-muted-foreground">Manpower supply &amp; project contracting</p>
        </div>
        <div className="glass rounded-lg border bg-card p-6">{children}</div>
      </div>
    </div>
  );
}
