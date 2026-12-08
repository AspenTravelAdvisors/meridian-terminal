import { X } from 'lucide-react';
import { Dialog as D, DropdownMenu as M, Switch as S, Tabs as T, Tooltip as Tip } from 'radix-ui';
import type { CSSProperties, ReactNode } from 'react';

export function Modal({ open, onOpenChange, title, children, width = 560, footer, description }: { open: boolean; onOpenChange(o: boolean): void; title: ReactNode; children: ReactNode; width?: number; footer?: ReactNode; description?: string }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <D.Content
          className="fixed left-1/2 top-[8vh] z-50 flex max-h-[84vh] w-[calc(100vw-24px)] max-w-(--modal-w) -translate-x-1/2 flex-col rounded-2xl border border-border bg-panel text-text shadow-[var(--shadow)] focus:outline-none mobile:inset-0 mobile:top-0 mobile:h-dvh mobile:max-h-none mobile:w-full mobile:max-w-none mobile:translate-x-0 mobile:rounded-none mobile:border-0 mobile:pt-[env(safe-area-inset-top)] mobile:pb-[env(safe-area-inset-bottom)]"
          style={{ '--modal-w': `${width}px` } as CSSProperties}
          aria-describedby={description ? undefined : undefined}
        >
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <D.Title className="text-[17px] font-bold tracking-tight">{title}</D.Title>
            <D.Close className="icon-btn" aria-label="Close">
              <X className="size-4" />
            </D.Close>
          </div>
          <D.Description className="sr-only">{description ?? (typeof title === 'string' ? title : 'dialog')}</D.Description>
          <div className="min-h-0 flex-1 overflow-auto">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Tooltip({ content, children, side = 'bottom' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Tip.Root delayDuration={350}>
      <Tip.Trigger asChild>{children}</Tip.Trigger>
      <Tip.Portal>
        <Tip.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded-lg bg-raised px-2.5 py-1.5 text-[11px] font-medium text-text shadow-[var(--shadow)]">
          {content}
        </Tip.Content>
      </Tip.Portal>
    </Tip.Root>
  );
}
export const TooltipProvider = Tip.Provider;

export function Menu({ trigger, children, align = 'start' }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end' }) {
  return (
    <M.Root>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content align={align} sideOffset={4} className="z-[55] max-h-(--radix-dropdown-menu-content-available-height) min-w-44 overflow-y-auto rounded-xl border border-border bg-panel-2 p-1.5 text-[12px] text-text shadow-[var(--shadow)] mobile:min-w-56 mobile:text-[14px]">
          {children}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}
export function MenuItem({ children, onSelect, active, disabled, hint }: { children: ReactNode; onSelect(): void; active?: boolean; disabled?: boolean; hint?: string }) {
  return (
    <M.Item disabled={disabled} onSelect={onSelect} className="flex cursor-default select-none items-center justify-between gap-4 rounded-lg px-2.5 py-1.5 font-medium outline-none mobile:py-2.5 data-[disabled]:opacity-40 data-[highlighted]:bg-raised" data-active={active}>
      <span className={active ? 'text-accent' : ''}>{children}</span>
      {hint && <span className="kbd">{hint}</span>}
    </M.Item>
  );
}
export const MenuSep = () => <M.Separator className="my-1 h-px bg-border" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold text-faint">{children}</M.Label>;

export function Switch({ checked, onChange, label, id, ariaLabel }: { checked: boolean; onChange(v: boolean): void; label?: string; id?: string; ariaLabel?: string }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2" htmlFor={id}>
      <S.Root id={id} checked={checked} onCheckedChange={onChange} className="relative h-[18px] w-8 shrink-0 rounded-full bg-border-strong transition-colors data-[state=checked]:bg-accent" aria-label={ariaLabel ?? label}>
        <S.Thumb className="block size-3.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-4" />
      </S.Root>
      {label && <span className="text-[12px]">{label}</span>}
    </label>
  );
}

export function Tabs({ tabs, value, onChange, children }: { tabs: { id: string; label: ReactNode }[]; value: string; onChange(v: string): void; children: ReactNode }) {
  return (
    <T.Root value={value} onValueChange={onChange} className="flex h-full min-h-0 flex-col">
      <T.List className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-2 py-1.5">
        {tabs.map((t) => (
          <T.Trigger key={t.id} value={t.id} className="shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-semibold mobile:py-2 mobile:text-[13px] text-dim hover:bg-raised hover:text-text data-[state=active]:bg-raised data-[state=active]:text-text">
            {t.label}
          </T.Trigger>
        ))}
      </T.List>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </T.Root>
  );
}
export const TabPanel = ({ value, children, className }: { value: string; children: ReactNode; className?: string }) => (
  <T.Content value={value} className={className ?? 'h-full'}>
    {children}
  </T.Content>
);

export function Field({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="text-[10px] text-faint">{hint}</span>}
    </label>
  );
}

export function Select<V extends string>({ value, onChange, options, className, label }: { value: V; onChange(v: V): void; options: { value: V; label: string }[]; className?: string; label?: string }) {
  return (
    <select className={`input ${className ?? ''}`} value={value} onChange={(e) => onChange(e.target.value as V)} aria-label={label}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-dim">
      {icon}
      <div className="text-[13px] font-medium text-text">{title}</div>
      {children && <div className="max-w-sm text-[12px]">{children}</div>}
    </div>
  );
}

export function Chip({ text, dir, strength = 0.5, onClick, title }: { text: string; dir: string; strength?: number; onClick?: () => void; title?: string }) {
  const color = dir === 'bull' ? 'var(--ok)' : dir === 'bear' ? 'var(--danger)' : 'var(--text-dim)';
  const bg = `color-mix(in srgb, ${color} ${Math.round(12 + strength * 22)}%, transparent)`;
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag className="chip" style={{ color, background: bg }} onClick={onClick} title={title}>
      {text}
    </Tag>
  );
}
