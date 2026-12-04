export function ProgressRing({ value, max, size = 70, stroke = 6, color = 'var(--accent)' }: { value: number; max: number; size?: number; stroke?: number; color?: string }) {
  const radius = (size - stroke) / 2;
  const circumference = radius * 2 * Math.PI;
  const percentage = max > 0 ? Math.min(value / max, 1) : 0;
  return <svg className="progress-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`${Math.round(percentage * 100)} por ciento de progreso`}>
    <circle className="ring-track" strokeWidth={stroke} fill="transparent" r={radius} cx={size / 2} cy={size / 2} />
    <circle stroke={color} strokeWidth={stroke} strokeDasharray={`${circumference} ${circumference}`} style={{ strokeDashoffset: circumference - percentage * circumference }} strokeLinecap="round" fill="transparent" r={radius} cx={size / 2} cy={size / 2} />
  </svg>;
}
