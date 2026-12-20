import Icon from './Icon.jsx';

const links = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'equipment', label: 'Equipment', icon: 'flask' },
  { id: 'faults', label: 'Repair queue', icon: 'wrench' },
  { id: 'analytics', label: 'Analytics', icon: 'chart' }
];

export default function Sidebar({ active, onNavigate, open, onClose }) {
  return (
    <>
      {open && <button aria-label="Close navigation" className="sidebar-scrim" onClick={onClose} />}
      <aside aria-label="Primary" className={`sidebar${open ? ' sidebar--open' : ''}`} id="primary-navigation">
        <div className="brand">
          <div className="brand__mark">L<span>R</span></div>
          <div>
            <strong>LabRescue</strong>
            <small>Laboratory operations</small>
          </div>
        </div>

        <p className="sidebar__label">WORKSPACE</p>
        <nav aria-label="Main navigation" className="nav-list">
          {links.map((link) => (
            <button
              aria-current={active === link.id ? 'page' : undefined}
              className={`nav-link${active === link.id ? ' nav-link--active' : ''}`}
              key={link.id}
              onClick={() => {
                onNavigate(link.id);
                onClose();
              }}
            >
              <Icon name={link.icon} size={19} />
              <span>{link.label}</span>
              {link.id === 'faults' && <span className="nav-link__arrow"><Icon name="arrow" size={15} /></span>}
            </button>
          ))}
        </nav>

        <div className="sidebar__footer">
          <div className="sidebar__help-mark">?</div>
          <div>
            <strong>Need a hand?</strong>
            <small>Check the setup guide</small>
          </div>
        </div>
        <div className="sidebar__version">LABRESCUE <span>•</span> DEMO</div>
      </aside>
    </>
  );
}
