import React from 'react';

export default function DashboardDisclosure({
  title,
  headingLevel = 3,
  className = '',
  style,
  ariaLabel,
  dashboardSection,
  testId,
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
    >
      <summary>
        <Heading className="dashboard-disclosure-title section-title">{title}</Heading>
      </summary>
      <div className="dashboard-disclosure-content">{children}</div>
    </details>
  );
}
