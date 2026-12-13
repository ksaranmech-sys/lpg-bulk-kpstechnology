export default function CumulativeTripKmBox({ latestCumulativeTripKm }) {
  return (
    <div
      aria-label="Latest cumulative trip KM"
      style={{
        border: '1px solid #d0d7de',
        borderRadius: 6,
        background: '#f8fafc',
        padding: '6px 16px',
        textAlign: 'center',
        minWidth: 160,
      }}
    >
      <div style={{ fontSize: 12, color: '#64748b' }}>Cumulative Trip KM</div>
      <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
        {latestCumulativeTripKm == null ? '—' : `${Math.round(latestCumulativeTripKm)} km`}
      </div>
    </div>
  );
}
