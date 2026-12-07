import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-[6px] text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:pointer-events-none disabled:opacity-40 cursor-pointer select-none whitespace-nowrap',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--accent)] text-white shadow-[0_1px_1px_rgba(0,0,0,0.08)] hover:bg-[var(--accent-hover)] active:scale-[0.99]',
        secondary:
          'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] shadow-[0_1px_1px_rgba(0,0,0,0.03)] hover:bg-[var(--bg-hover)]',
        ghost:
          'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
        danger:
          'bg-[var(--danger)] text-white hover:opacity-90 active:scale-[0.99]',
        outline:
          'border border-[var(--border-strong)] bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-hover)]',
      },
      size: {
        xs: 'h-6 px-2 text-[11.5px]',
        sm: 'h-7 px-2.5 text-xs',
        md: 'h-8 px-3.5 text-xs',
        icon: 'h-7 w-7 p-0',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'sm',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
