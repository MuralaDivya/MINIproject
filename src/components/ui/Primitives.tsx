import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, Loader2 } from 'lucide-react';

interface PageMastheadProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
}

export const PageMasthead: React.FC<PageMastheadProps> = ({
  eyebrow,
  title,
  description,
  actions,
  footer
}) => (
  <section className="bg-gradient-to-br from-[#432A20] via-[#4D3023] to-[#593522] border border-[#684632] rounded-xl p-6 space-y-4">
    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
      <div className="space-y-1.5 min-w-0 max-w-3xl">
        {eyebrow && (
          <div className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#FFAB70]">
            {eyebrow}
          </div>
        )}
        <h2 className="text-2xl font-semibold text-[#FFF0E5] tracking-tight leading-snug">
          {title}
        </h2>
        {description && (
          <p className="text-sm text-[#D8C2B2] leading-relaxed">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </div>
    {footer && <div className="pt-4 border-t border-[#684632]">{footer}</div>}
  </section>
);

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  action
}) => (
  <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
    <div>
      <h3 className="text-base font-semibold text-[#FFF0E5] tracking-tight">{title}</h3>
      {subtitle && <p className="text-xs text-[#B99D89] mt-0.5">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

interface InlineNoticeProps {
  tone: 'info' | 'success' | 'warning' | 'error';
  children: React.ReactNode;
  action?: React.ReactNode;
}

const TONE_MAP = {
  info: {
    box: 'bg-[#593522] border-[#F47732]/45 text-[#FFF0E5]',
    iconColor: 'text-[#F47732]',
    Icon: Info
  },
  success: {
    box: 'bg-[#283B2E] border-[#4FD19B]/35 text-[#E8FFF5]',
    iconColor: 'text-[#4FD19B]',
    Icon: CheckCircle2
  },
  warning: {
    box: 'bg-[#52341C] border-[#FFAB70]/45 text-[#FFF0E5]',
    iconColor: 'text-[#FFAB70]',
    Icon: AlertTriangle
  },
  error: {
    box: 'bg-[#522521] border-[#FF847C]/45 text-[#FFEAE8]',
    iconColor: 'text-[#FF847C]',
    Icon: AlertCircle
  }
} as const;

export const InlineNotice: React.FC<InlineNoticeProps> = ({ tone, children, action }) => {
  const cfg = TONE_MAP[tone];
  const Icon = cfg.Icon;
  return (
    <div
      className={`px-4 py-3 rounded-lg border text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${cfg.box}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${cfg.iconColor}`} />
        <div className="min-w-0 leading-relaxed">{children}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  options: ReadonlyArray<SegmentedControlOption<T>>;
  onChange: (next: T) => void;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange
}: SegmentedControlProps<T>) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#261912] border border-[#684632] p-1">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              active
                ? 'bg-[#F47732] text-[#20120B] border border-[#F47732] font-semibold'
                : 'text-[#D8C2B2] hover:text-[#FFF0E5] hover:bg-[#432A20] border border-transparent'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface LoadingPanelProps {
  message: string;
}

export const LoadingPanel: React.FC<LoadingPanelProps> = ({ message }) => (
  <div className="bg-[#432A20] border border-[#684632] rounded-xl p-12 text-center space-y-2.5 text-[#D8C2B2]">
    <Loader2 className="w-6 h-6 animate-spin text-[#F47732] mx-auto" />
    <p className="text-sm font-medium">{message}</p>
  </div>
);

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actions?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actions
}) => (
  <div className="bg-[#432A20] border border-[#684632] rounded-xl p-8 sm:p-10 text-center space-y-4">
    {icon && (
      <div className="w-11 h-11 rounded-lg bg-[#754126] border border-[#F47732]/40 text-[#FFAB70] flex items-center justify-center mx-auto">
        {icon}
      </div>
    )}
    <div className="max-w-md mx-auto space-y-1.5">
      <h3 className="text-base font-semibold text-[#FFF0E5]">{title}</h3>
      <p className="text-sm text-[#D8C2B2] leading-relaxed">{description}</p>
    </div>
    {actions && <div className="flex flex-wrap items-center justify-center gap-3 pt-1">{actions}</div>}
  </div>
);
