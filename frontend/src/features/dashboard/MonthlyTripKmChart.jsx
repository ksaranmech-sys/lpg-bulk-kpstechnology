import React, { useEffect, useRef, useState } from 'react';

const DEFAULT_WIDTH = 720;
const HEIGHT = 260;
const MIN_WIDTH = 320;
const PADDING = { top: 28, right: 16, bottom: 36, left: 16 };

// Bar chart of monthly trip KM. `data` holds one entry per month: { monthKey, label, km, tripCount }.
// The chart is drawn at the container's pixel width so its text keeps the page's font size.
export default function MonthlyTripKmChart({ data }) {
  const containerRef = useRef(null);
  const [containerWidth, setContainerWidth] = useState(DEFAULT_WIDTH);

  const maxKm = Math.max(0, ...data.map((item) => item.km));
  const hasData = maxKm > 0;

  useEffect(() => {
    const element = containerRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      setContainerWidth(Math.max(MIN_WIDTH, Math.floor(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasData]);

  if (!hasData) return <p>No trips recorded in the last 12 months.</p>;

  const WIDTH = containerWidth;
  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const slotWidth = plotWidth / data.length;
  const barWidth = slotWidth * 0.6;
  const baselineY = PADDING.top + plotHeight;

  return (
    <div ref={containerRef} style={{ width: '100%' }}>
      <svg
        width={WIDTH}
        height={HEIGHT}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        style={{ display: 'block', fontFamily: 'inherit' }}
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
              <text x={x + barWidth / 2} y={y - 6} textAnchor="middle" fontSize="13" fontWeight="700">
                {Math.round(item.km)}
              </text>
            )}
            <text x={x + barWidth / 2} y={HEIGHT - 12} textAnchor="middle" fontSize="13">
              {item.label}
            </text>
          </g>
        );
      })}
      </svg>
    </div>
  );
}
