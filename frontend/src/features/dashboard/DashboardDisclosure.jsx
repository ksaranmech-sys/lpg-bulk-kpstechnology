import React from 'react';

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
  children,
}) {
  const Heading = `h${headingLevel}`;

  return (
    <details
      className={`dashboard-disclosure ${className}`.trim()}
      style={style}
      aria-label={ariaLabel}
      data-dashboard-section={dashboardSection}
      data-testid={testId}
      open={defaultOpen || undefined}
    >
      <summary>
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
      <div className="dashboard-disclosure-content">{children}</div>
    </details>
  );
}
