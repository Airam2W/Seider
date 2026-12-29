export default function LoadingSkeleton({ label, rows = 3 }) {
  return <div className="loading-skeleton" role="status" aria-label={label}>
    <span className="sr-only">{label}</span>
    <div className="skeleton-line skeleton-heading" aria-hidden="true" />
    {Array.from({ length: rows }, (_, index) => <div className="skeleton-row" key={index} aria-hidden="true">
      <span className="skeleton-block" /><span className="skeleton-lines"><i /><i /></span><span className="skeleton-amount" />
    </div>)}
  </div>;
}
