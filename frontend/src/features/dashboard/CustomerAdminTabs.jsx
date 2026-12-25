import React from 'react';
import { DashboardTabPanelContext } from './DashboardDisclosure';

// All panels stay mounted (inactive ones use `hidden`) so every section remains in the DOM.
export default function CustomerAdminTabs({ tabs }) {
  const [activeId, setActiveId] = React.useState(tabs[0]?.id);

  return (
    <div className="customer-admin-tabs">
      <div className="customer-admin-tab-list" role="tablist" aria-label="Dashboard sections">
        {tabs.map((tab) => {
          const selected = tab.id === activeId;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`customer-admin-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`customer-admin-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`customer-admin-tab${selected ? ' is-active' : ''}`}
              onClick={() => setActiveId(tab.id)}
            >
              <img className="customer-admin-tab-icon" src={tab.icon} alt="" title={tab.label} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`customer-admin-panel-${tab.id}`}
          aria-labelledby={`customer-admin-tab-${tab.id}`}
          className="customer-admin-tab-panel"
          hidden={tab.id !== activeId}
        >
          <DashboardTabPanelContext.Provider value={true}>
            {tab.children}
          </DashboardTabPanelContext.Provider>
        </div>
      ))}
    </div>
  );
}
