import type { ReactNode } from 'react';

const WIDTHS = { narrow: 'max-w-3xl', reading: 'max-w-4xl', default: 'max-w-5xl', full: 'max-w-none' } as const;

/** Page layout convention inside the app shell. The shell owns <main> and the outer padding. */
const SPACING = { default: 'space-y-6', loose: 'space-y-8' } as const;

export function PageContainer({ width = 'full', spacing = 'default', children }: {
  width?: keyof typeof WIDTHS;
  spacing?: keyof typeof SPACING;
  children: ReactNode;
}) {
  return <div className={`mx-auto w-full text-ink ${SPACING[spacing]} ${WIDTHS[width]}`}>{children}</div>;
}
