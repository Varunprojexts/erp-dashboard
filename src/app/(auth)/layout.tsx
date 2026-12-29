export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center app-backdrop px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1>
            {/* eslint-disable-next-line @next/next/no-img-element -- already the right size; Workers has no image optimizer */}
            <img src="/logo.webp" alt="Shrestha Company" width={860} height={320} className="mb-4 h-auto w-full rounded-lg border" />
          </h1>
          <p className="text-sm text-muted-foreground">Manpower supply &amp; project contracting</p>
        </div>
        <div className="glass rounded-lg border bg-card p-6">{children}</div>
      </div>
    </div>
  );
}
