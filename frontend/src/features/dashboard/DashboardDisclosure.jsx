import React from 'react';

// Set to true by a tab panel so its top-level disclosure shows open with no pull-down.
// Nested disclosures reset it to false through the provider around their content.
export const DashboardTabPanelContext = React.createContext(false);

export default function DashboardDisclosure({
  title,
  headingLevel = 3,
  className = '',
  style,
  ariaLabel,
  dashboardSection,
  testId,
  defaultOpen = false,
  summaryActions = null,
  iconSrc = '',
  children,
}) {
  const Heading = `h${headingLevel}`;
  const inTabPanel = React.useContext(DashboardTabPanelContext);
  const pinnedClass = inTabPanel ? 'dashboard-disclosure-pinned' : '';

  return (
    <details
      className={`dashboard-disclosure ${pinnedClass} ${className}`.trim()}
      style={style}
      aria-label={ariaLabel}
      data-dashboard-section={dashboardSection}
      data-testid={testId}
      open={inTabPanel || defaultOpen || undefined}
    >
      <summary onClick={inTabPanel ? (event) => event.preventDefault() : undefined}>
        {iconSrc && <img className="dashboard-disclosure-icon" src={iconSrc} alt="" />}
        <Heading className="dashboard-disclosure-title section-title">{title}</Heading>
        {summaryActions && (
          <div
            className="dashboard-disclosure-actions"
            onClick={(event) => event.stopPropagation()}
          >
            {summaryActions}
          </div>
        )}
      </summary>
      <DashboardTabPanelContext.Provider value={false}>
        <div className="dashboard-disclosure-content">{children}</div>
      </DashboardTabPanelContext.Provider>
    </details>
  );
}
