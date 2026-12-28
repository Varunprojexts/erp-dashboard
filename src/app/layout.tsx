import type { Metadata } from 'next';
import { Outfit } from 'next/font/google';
import './globals.css';

// latin-ext holds the rupee sign.
const sans = Outfit({ subsets: ['latin', 'latin-ext'], variable: '--font-sans', display: 'swap' });

export const metadata: Metadata = {
  title: {
    default: 'Shrestha Company',
    template: '%s · Shrestha Company',
  },
  description: 'Manpower supply and project contracting operations dashboard.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable} suppressHydrationWarning>
      <head>
        {/* Runs before the first paint, so a light-mode user never sees a dark flash. */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('theme')==='light')document.documentElement.classList.add('light')}catch(e){}" }} />
      </head>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
