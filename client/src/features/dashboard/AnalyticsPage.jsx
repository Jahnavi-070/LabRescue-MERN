import { useCallback, useEffect, useState } from 'react';
import MetricCard from '../../components/MetricCard.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/PageState.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import RecordScopeNote from '../../components/RecordScopeNote.jsx';
import { apiRequest, queryString } from '../../services/api.js';
import { formatHours, formatNumber, getErrorMessage } from '../../services/format.js';
import { defaultDashboardRange } from '../../services/dateRange.js';

function DistributionBar({ label, count, max, tone }) {
  const width = max > 0 ? Math.max(count > 0 ? 2 : 0, count / max * 100) : 0;
  return (
    <div className="distribution-row">
      <div className="distribution-row__head"><span>{label}</span><strong>{count}</strong></div>
      <div className={`distribution-track distribution-track--${tone}`}><span style={{ width: `${width}%` }} /></div>
    </div>
  );
}

export default function AnalyticsPage() {
  const [range, setRange] = useState(defaultDashboardRange());
  const [appliedRange, setAppliedRange] = useState(range);
  const [summary, setSummary] = useState(null);
  const [faults, setFaults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const from = new Date(`${appliedRange.from}T00:00:00`).toISOString();
      const to = new Date(`${appliedRange.to}T23:59:59.999`).toISOString();
      const [summaryResult, faultsResult] = await Promise.all([
        apiRequest(`/analytics/summary${queryString({ from, to })}`),
        apiRequest('/faults?limit=100')
      ]);
      setSummary(summaryResult.item);
      setFaults(faultsResult.items);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [appliedRange]);

  useEffect(() => { load(); }, [load]);

  function apply(event) {
    event.preventDefault();
    if (new Date(range.to) < new Date(range.from)) {
      setFilterError('The end date must be on or after the start date.');
      return;
    }
    setFilterError('');
    setAppliedRange(range);
  }

  if (loading) return <LoadingState label="Loading maintenance analytics" />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!summary) return <EmptyState title="No analytics available" message="There are no maintenance metrics to show." />;

  const priorityCounts = summary.priorityDistribution || { high: 0, medium: 0, low: 0 };
  const statusCounts = summary.statusDistribution || {};
  const priorityMax = Math.max(1, ...Object.values(priorityCounts));
  const statusMax = Math.max(1, ...Object.values(statusCounts));
  const outageRows = faults.filter((fault) => fault.active).sort((a, b) => b.downtimeHours - a.downtimeHours).slice(0, 6);
  const maxOutage = Math.max(1, ...outageRows.map((fault) => fault.downtimeHours));

  return (
    <div className="page-content">
      <div className="page-heading">
        <div><span className="section-kicker">MAINTENANCE INSIGHTS</span><h2>Analytics</h2><p>Understand equipment availability, repair demand and downtime.</p></div>
        <form className="date-filter" onSubmit={apply}>
          <label>From<input aria-label="Analytics start date" onChange={(event) => { setRange((value) => ({ ...value, from: event.target.value })); setFilterError(''); }} required type="date" value={range.from} /></label>
          <span>to</span>
          <label>To<input aria-label="Analytics end date" onChange={(event) => { setRange((value) => ({ ...value, to: event.target.value })); setFilterError(''); }} required type="date" value={range.to} /></label>
          <button className="button button--primary button--small" type="submit">Apply</button>
        </form>
      </div>

      {filterError && <div className="form-error range-error" role="alert">{filterError}</div>}
      <div className="range-note">Summary period: {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(summary.range.from))} – {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(summary.range.to))}</div>
      <section className="metric-grid metric-grid--analytics">
        <MetricCard icon="flask" label="Total equipment" value={formatNumber(summary.equipment.total)} note="All registered assets" tone="blue" />
        <MetricCard icon="wrench" label="Active faults" value={formatNumber(summary.activeFaults)} note="Reports in selected period" tone="amber" />
        <MetricCard icon="check" label="Resolved faults" value={formatNumber(summary.resolvedFaults)} note="Resolved in selected period" tone="green" />
        <MetricCard icon="clock" label="Unique downtime" value={formatHours(summary.totalDowntimeHours)} note="Overlaps merged per asset" tone="red" />
        <MetricCard icon="chart" label="Average repair" value={formatHours(summary.averageRepairHours)} note="Resolved reports" tone="teal" />
      </section>

      <section className="analytics-grid">
        <article className="panel analytics-panel">
          <header className="panel__header"><div><span className="section-kicker">FAULT MIX</span><h3>Priority distribution</h3></div><span className="mini-label">Selected period</span></header>
          {Object.values(priorityCounts).every((count) => count === 0) ? <EmptyState title="No fault reports" message="Priority distribution is empty for the selected period." />
            : <div className="distribution-list">{['high', 'medium', 'low'].map((priority) => <DistributionBar count={priorityCounts[priority] || 0} key={priority} label={<StatusBadge value={priority} />} max={priorityMax} tone={priority} />)}</div>}
        </article>
        <article className="panel analytics-panel">
          <header className="panel__header"><div><span className="section-kicker">LIFECYCLE</span><h3>Repair status</h3></div></header>
          {Object.values(statusCounts).every((count) => count === 0) ? <EmptyState title="No status data" message="Repair status distribution is empty for the selected period." />
            : <div className="distribution-list">{Object.entries(statusCounts).map(([status, count]) => <DistributionBar count={count} key={status} label={<StatusBadge value={status} />} max={statusMax} tone={status === 'resolved' || status === 'closed' ? 'teal' : 'blue'} />)}</div>}
        </article>
        <article className="panel analytics-panel">
          <header className="panel__header"><div><span className="section-kicker">ASSET AVAILABILITY</span><h3>Equipment status</h3></div></header>
          <div className="distribution-list">
            {[
              ['operational', 'Operational', 'teal'],
              ['underRepair', 'Under repair', 'amber'],
              ['retired', 'Retired', 'slate']
            ].map(([key, label, tone]) => <DistributionBar count={summary.equipment[key] || 0} key={key} label={label} max={Math.max(1, summary.equipment.total)} tone={tone} />)}
          </div>
        </article>
        <article className="panel analytics-panel">
          <header className="panel__header"><div><span className="section-kicker">OPEN OUTAGES</span><h3>Downtime by report</h3></div></header>
          {outageRows.length === 0 ? <EmptyState title="No active outages" message="Active fault downtime will be visualized here." />
            : <div className="outage-chart">{outageRows.map((fault) => (
              <div className="outage-chart__row" key={fault._id}>
                <div className="outage-chart__label"><span>{fault.equipment?.name || fault.title}</span><strong>{formatHours(fault.downtimeHours)}</strong></div>
                <div className="distribution-track distribution-track--amber"><span style={{ width: `${Math.min(100, Math.max(2, fault.downtimeHours / maxOutage * 100))}%` }} /></div>
              </div>
            ))}</div>}
          <p className="chart-footnote">Bars show each active report. The unique downtime metric above merges overlapping reports on the same asset.</p>
        </article>
      </section>
      <RecordScopeNote recordOrigins={summary.recordOrigins} />
    </div>
  );
}
