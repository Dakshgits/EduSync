/** Green completion tick; the check is drawn with a short stroke animation. */
export default function CheckCircle({ className = 'h-6 w-6', animate = true, label = 'Completed' }) {
  return (
    <span role="img" aria-label={label} className={`inline-grid shrink-0 place-items-center rounded-full bg-emerald-500 text-white ${className} ${animate ? 'ring-pop' : ''}`}>
      <svg viewBox="0 0 24 24" className={`h-3/5 w-3/5 ${animate ? 'check-draw' : ''}`} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    </span>
  );
}
