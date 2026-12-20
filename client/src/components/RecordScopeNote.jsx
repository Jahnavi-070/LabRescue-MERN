function sourceCounts(origins = {}) {
  return ['operational', 'demo', 'verification', 'unclassified']
    .map((origin) => `${origin}: ${origins[origin] || 0}`)
    .join(' · ');
}

export default function RecordScopeNote({ recordOrigins }) {
  return (
    <p className="data-note">
      All record origins are included. Equipment: {sourceCounts(recordOrigins?.equipment)}.
      {' '}Faults in this date range: {sourceCounts(recordOrigins?.faults)}.
      {' '}Existing records without an origin are shown as unclassified.
    </p>
  );
}
