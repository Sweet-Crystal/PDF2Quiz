interface ProgressBarProps {
  value: number; // 0..100
  className?: string;
  barClassName?: string;
  heightClass?: string;
}

export function ProgressBar({
  value,
  className = '',
  barClassName = 'bg-brand-500',
  heightClass = 'h-2',
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={`w-full overflow-hidden rounded-full bg-paper-200 ${heightClass} ${className}`}>
      <div
        className={`h-full rounded-full transition-all duration-300 ease-out ${barClassName}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
