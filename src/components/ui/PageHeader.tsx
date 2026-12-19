import React from 'react';

interface PageHeaderProps {
  kicker?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function PageHeader({ kicker, title, description, action }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-line pb-6 md:flex-row md:items-end md:justify-between">
      <div className="max-w-3xl">
        {kicker && (
          <p className="mb-2 text-xs font-medium text-ink-muted">{kicker}</p>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {title}
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-secondary">
          {description}
        </p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
