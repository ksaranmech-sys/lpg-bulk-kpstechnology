import React from 'react';

const WIDTH = 720;
const HEIGHT = 280;
const PADDING = { top: 28, right: 16, bottom: 36, left: 16 };

// Bar chart of monthly trip KM. `data` holds one entry per month: { monthKey, label, km, tripCount }.
export default function MonthlyTripKmChart({ data }) {
  const maxKm = Math.max(0, ...data.map((item) => item.km));
  if (maxKm === 0) return <p>No trips recorded for this year.</p>;

  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const slotWidth = plotWidth / data.length;
  const barWidth = slotWidth * 0.6;
  const baselineY = PADDING.top + plotHeight;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width="100%"
      role="img"
      aria-label="Monthly trip KM chart"
    >
      <line x1={PADDING.left} x2={WIDTH - PADDING.right} y1={baselineY} y2={baselineY} stroke="#d0d7de" />
      {data.map((item, index) => {
        const barHeight = (item.km / maxKm) * plotHeight;
        const x = PADDING.left + index * slotWidth + (slotWidth - barWidth) / 2;
        const y = baselineY - barHeight;
        return (
          <g key={item.monthKey}>
            <rect x={x} y={y} width={barWidth} height={barHeight} rx="2" fill="#1a7a7a">
              <title>{`${item.label}: ${Math.round(item.km)} km (${item.tripCount} trips)`}</title>
            </rect>
            {item.km > 0 && (
              <text x={x + barWidth / 2} y={y - 6} textAnchor="middle" fontSize="12" fontWeight="700">
                {Math.round(item.km)}
              </text>
            )}
            <text x={x + barWidth / 2} y={HEIGHT - 12} textAnchor="middle" fontSize="12">
              {item.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
