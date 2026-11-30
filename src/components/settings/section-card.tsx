import type { ReactNode } from "react";

export function SectionCard({
  title,
  description,
  icon,
  children,
  footer,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="flex flex-col overflow-hidden rounded-lg border border-line bg-white">
      <header className="flex items-start gap-3 border-b border-line px-5 py-3.5">
        {icon && <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand">{icon}</span>}
        <div>
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {description && <p className="text-xs text-muted">{description}</p>}
        </div>
      </header>
      <div className="flex-1 px-5 py-4">{children}</div>
      {footer && <footer className="flex items-center justify-end gap-2 border-t border-line bg-gray-50/60 px-5 py-3">{footer}</footer>}
    </section>
  );
}
