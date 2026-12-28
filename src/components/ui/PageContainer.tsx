import type { ReactNode } from 'react';

const WIDTHS = { narrow: 'max-w-3xl', reading: 'max-w-4xl', default: 'max-w-5xl', full: 'max-w-none' } as const;

/** Page layout convention inside the app shell. The shell owns <main> and the outer padding. */
export function PageContainer({ width = 'full', children }: { width?: keyof typeof WIDTHS; children: ReactNode }) {
  return <div className={`mx-auto w-full space-y-6 text-ink ${WIDTHS[width]}`}>{children}</div>;
}
