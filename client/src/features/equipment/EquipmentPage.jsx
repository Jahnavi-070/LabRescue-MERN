import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import Modal from '../../components/Modal.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/PageState.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { apiRequest, queryString } from '../../services/api.js';
import { formatDate, getErrorMessage } from '../../services/format.js';

const blankEquipment = {
  assetTag: '',
  name: '',
  category: '',
  labName: '',
  location: '',
  manufacturer: '',
  model: '',
  serialNumber: '',
  criticality: 3
};

function EquipmentForm({ initial, onCancel, onSaved }) {
  const [values, setValues] = useState(initial
    ? { ...blankEquipment, ...Object.fromEntries(Object.keys(blankEquipment).map((key) => [key, initial[key] ?? blankEquipment[key]])) }
    : blankEquipment);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const editing = Boolean(initial?._id);

  function update(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: name === 'criticality' ? Number(value) : value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = Object.fromEntries(Object.keys(blankEquipment).map((key) => [key, values[key]]));
      await apiRequest(editing ? `/equipment/${initial._id}` : '/equipment', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      onSaved();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="modal-form" onSubmit={submit}>
      <div className="form-grid modal-form__body">
        {error && <div className="form-error" role="alert">{error}</div>}
        <label>Asset tag<input autoFocus maxLength="40" name="assetTag" onChange={update} required value={values.assetTag} /></label>
        <label>Equipment name<input maxLength="120" name="name" onChange={update} required value={values.name} /></label>
        <label>Category<input maxLength="80" name="category" onChange={update} required value={values.category} /></label>
        <label>Laboratory<input maxLength="120" name="labName" onChange={update} required value={values.labName} /></label>
        <label>Location<input maxLength="120" name="location" onChange={update} required value={values.location} /></label>
        <label>Criticality
          <select name="criticality" onChange={update} value={values.criticality}>
            {[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{level} · {['Minimal', 'Low', 'Moderate', 'High', 'Critical'][level - 1]}</option>)}
          </select>
        </label>
        <label>Manufacturer<input maxLength="120" name="manufacturer" onChange={update} value={values.manufacturer || ''} /></label>
        <label>Model<input maxLength="120" name="model" onChange={update} value={values.model || ''} /></label>
        <label className="form-grid__full">Serial number<input maxLength="120" name="serialNumber" onChange={update} value={values.serialNumber || ''} /></label>
      </div>
      <div className="form-actions modal-form__footer">
        <button className="button button--secondary" onClick={onCancel} type="button">Cancel</button>
        <button className="button button--primary" disabled={saving} type="submit">{saving ? 'Saving…' : editing ? 'Save changes' : 'Register equipment'}</button>
      </div>
    </form>
  );
}

function EquipmentDetails({ equipment, onEdit, onClose }) {
  const [faults, setFaults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest(`/faults?equipmentId=${encodeURIComponent(equipment._id)}&limit=100`)
      .then((result) => { if (active) setFaults(result.items); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [equipment._id]);

  return (
    <Modal onClose={onClose} title={equipment.name} wide>
      <div className="modal-layout">
        <div className="modal-layout__body">
          <div className="detail-meta">
            <StatusBadge value={equipment.status} />
            <span>{equipment.assetTag}</span>
            <span>Criticality {equipment.criticality}/5</span>
          </div>
          <div className="detail-grid">
            <div><small>Category</small><strong>{equipment.category}</strong></div>
            <div><small>Laboratory</small><strong>{equipment.labName}</strong></div>
            <div><small>Location</small><strong>{equipment.location}</strong></div>
            <div><small>Manufacturer / model</small><strong>{[equipment.manufacturer, equipment.model].filter(Boolean).join(' · ') || 'Not specified'}</strong></div>
          </div>
          <div className="detail-section">
            <div className="detail-section__heading"><div><span className="section-kicker">SERVICE RECORD</span><h3>Repair history</h3></div><span className="mini-label">{faults.length} reports</span></div>
            {loading ? <LoadingState label="Loading repair history" />
              : error ? <ErrorState message={error} />
                : faults.length === 0 ? <EmptyState title="No repairs recorded" message="Fault reports for this equipment will appear here." />
                  : <div className="timeline">
                    {faults.map((fault) => (
                      <div className="timeline-item" key={fault._id}>
                        <span className="timeline-item__dot" />
                        <div className="timeline-item__content">
                          <div className="timeline-item__title"><strong>{fault.title}</strong><StatusBadge value={fault.status} /></div>
                          <p>{fault.description}</p>
                          <small>Reported {formatDate(fault.reportedAt)} · Severity {fault.severity}/5</small>
                          {fault.statusHistory?.map((entry, index) => (
                            <div className="timeline-event" key={`${entry.status}-${index}`}>
                              <StatusBadge value={entry.status} /><span>{formatDate(entry.changedAt)}</span>
                              {entry.note && <small>{entry.note}</small>}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>}
          </div>
        </div>
        <div className="form-actions modal-layout__footer">
          <button className="button button--secondary" onClick={onClose}>Close</button>
          <button className="button button--primary" onClick={onEdit}><Icon name="plus" size={16} /> Edit equipment</button>
        </div>
      </div>
    </Modal>
  );
}

export default function EquipmentPage() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState({ q: '', status: '' });
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest(`/equipment${queryString({ ...filters, page, limit: 10 })}`);
      setItems(result.items);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => { load(); }, [load]);

  function applySearch(event) {
    event.preventDefault();
    setPage(1);
    setFilters((current) => ({ ...current, q: searchText.trim() }));
  }

  async function retire(equipment) {
    if (!window.confirm(`Retire ${equipment.name} (${equipment.assetTag})? Its repair history will be kept.`)) return;
    setNotice('');
    try {
      await apiRequest(`/equipment/${equipment._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'retired' })
      });
      setNotice(`${equipment.name} was retired.`);
      await load();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  function saved() {
    setModal(null);
    setNotice('Equipment record saved.');
    load();
  }

  return (
    <div className="page-content">
      <div className="page-heading">
        <div><span className="section-kicker">ASSET REGISTER</span><h2>Equipment</h2><p>Keep track of laboratory assets, condition and service history.</p></div>
        <button className="button button--primary" onClick={() => setModal({ type: 'create' })}><Icon name="plus" size={17} /> Add equipment</button>
      </div>

      {notice && <div className="notice notice--success" role="status"><Icon name="check" size={17} />{notice}<button aria-label="Dismiss message" className="notice__close" onClick={() => setNotice('')}><Icon name="close" size={16} /></button></div>}
      {error && <ErrorState message={error} onRetry={load} />}

      <section className="panel equipment-panel">
        <div className="table-toolbar">
          <form className="search-form" onSubmit={applySearch}>
            <Icon name="search" size={18} />
            <input aria-label="Search equipment" onChange={(event) => setSearchText(event.target.value)} placeholder="Search name, asset tag, location…" value={searchText} />
            <button className="button button--secondary button--small" type="submit">Search</button>
          </form>
          <label className="filter-select"><span className="sr-only">Filter by equipment status</span>
            <select onChange={(event) => {
              setPage(1);
              setFilters((current) => ({ ...current, status: event.target.value }));
            }} value={filters.status}>
              <option value="">All statuses</option>
              <option value="operational">Operational</option>
              <option value="under_repair">Under repair</option>
              <option value="retired">Retired</option>
            </select>
          </label>
        </div>

        {loading ? <LoadingState label="Loading equipment" />
          : !error && items.length === 0 ? <EmptyState title="No equipment found" message={filters.q || filters.status ? 'Try another search or clear the status filter.' : 'Register the first laboratory asset to get started.'} />
            : <div aria-label="Scrollable equipment table" className="table-wrap" role="region" tabIndex="0">
              <table className="data-table">
                <thead><tr><th>Equipment</th><th>Asset tag</th><th>Location</th><th>Criticality</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {items.map((equipment) => (
                    <tr key={equipment._id}>
                      <td><button className="table-primary" onClick={() => setModal({ type: 'details', equipment })}>{equipment.name}</button><small>{equipment.category}</small></td>
                      <td className="asset-code">{equipment.assetTag}</td>
                      <td>{equipment.location}<small>{equipment.labName}</small></td>
                      <td><span className={`criticality criticality--${equipment.criticality}`}>{equipment.criticality}<small>/5</small></span></td>
                      <td><StatusBadge value={equipment.status} /></td>
                      <td><div className="row-actions">
                        <button aria-label={`View ${equipment.name} details`} className="icon-button" onClick={() => setModal({ type: 'details', equipment })}><Icon name="dots" /></button>
                        <button aria-label={`Edit ${equipment.name}`} className="icon-button" onClick={() => setModal({ type: 'edit', equipment })}>Edit</button>
                        {equipment.status !== 'retired' && <button aria-label={`Retire ${equipment.name}`} className="icon-button icon-button--danger" onClick={() => retire(equipment)}>Retire</button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
        {!loading && pagination && pagination.total > 0 && <div className="pagination">
          <span>Showing {((page - 1) * pagination.limit) + 1}–{Math.min(page * pagination.limit, pagination.total)} of {pagination.total} assets</span>
          <div>
            <button className="button button--secondary button--small" disabled={!pagination.hasPreviousPage} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span className="pagination__pages">Page {pagination.page} of {pagination.totalPages}</span>
            <button className="button button--secondary button--small" disabled={!pagination.hasNextPage} onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>
        </div>}
      </section>

      {modal?.type === 'create' && <Modal onClose={() => setModal(null)} title="Register equipment"><EquipmentForm onCancel={() => setModal(null)} onSaved={saved} /></Modal>}
      {modal?.type === 'edit' && <Modal onClose={() => setModal(null)} title="Edit equipment"><EquipmentForm initial={modal.equipment} onCancel={() => setModal(null)} onSaved={saved} /></Modal>}
      {modal?.type === 'details' && <EquipmentDetails
        equipment={modal.equipment}
        onClose={() => setModal(null)}
        onEdit={() => setModal({ type: 'edit', equipment: modal.equipment })}
      />}
    </div>
  );
}
