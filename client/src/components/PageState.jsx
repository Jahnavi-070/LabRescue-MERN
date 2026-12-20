export function LoadingState({ label = 'Loading data' }) {
  return (
    <div className="page-state" role="status">
      <span className="spinner" />
      <span>{label}…</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="notice notice--error" role="alert">
      <div>
        <strong>We couldn’t load this information.</strong>
        <p>{message}</p>
      </div>
      {onRetry && <button className="button button--secondary" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function EmptyState({ title, message }) {
  return (
    <div className="empty-state">
      <div className="empty-state__symbol">—</div>
      <strong>{title}</strong>
      <p>{message}</p>
    </div>
  );
}
