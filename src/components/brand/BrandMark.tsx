import { cn } from '@/lib/utils';

export type BrandMarkSize = 'xs' | 'sm' | 'md' | 'lg';

interface BrandMarkProps {
  size?: BrandMarkSize;
  className?: string;
}

const SIZE_CLASSES: Record<BrandMarkSize, string> = {
  xs: 'h-[18px] w-[18px] rounded-[4.5px]',
  sm: 'h-6 w-6 rounded-[6px]',
  md: 'h-9 w-9 rounded-[9px]',
  lg: 'h-12 w-12 rounded-[12px]',
};

/**
 * Minimal geometric "JK." application mark for JSON Kit.
 * Adapts to light and dark themes using existing design tokens.
 */
export function BrandMark({ size = 'sm', className }: BrandMarkProps) {
  return (
    <span
      role="img"
      aria-label="JSON Kit logo (JK.)"
      className={cn(
        'jk-brand-mark inline-flex shrink-0 items-center justify-center select-none',
        SIZE_CLASSES[size],
        className
      )}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full"
        aria-hidden="true"
      >
        <path
          d="M24.5 20V36.5C24.5 41.2 21.3 44 17 44C14.7 44 13 43.2 12 42"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M32.5 20V44M44.5 20L33 32M36.5 28.5L45 44"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="51.5" cy="41.6" r="3.2" fill="var(--accent)" />
      </svg>
    </span>
  );
}
