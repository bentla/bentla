import { cn } from '../lib/utils.ts'
export function Logo({ compact, className }: { compact?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold tracking-tight', className)}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden><rect width="32" height="32" rx="8" className="fill-primary" /><path d="M10 17l4 4 8-10" fill="none" className="stroke-success" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
      {!compact && <span className="text-[17px]">Clairo</span>}
    </span>
  )
}
