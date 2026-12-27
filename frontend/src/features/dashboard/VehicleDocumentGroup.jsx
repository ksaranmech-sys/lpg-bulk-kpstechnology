import React, { useState } from 'react';

function formatExpiry(value) {
  return new Date(value).toLocaleDateString('en-IN', { timeZone: 'UTC' });
}

export default function VehicleDocumentGroup({ title, documents, busyId, onDownload, onDelete }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section
      className="vehicle-document-group"
      style={{ border: '1px solid #d0d7de', borderRadius: 8, background: '#fff', padding: '12px 16px', marginBottom: 16 }}
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          margin: 0,
          padding: '0 0 8px',
          border: 'none',
          borderBottom: '2px solid #1f2937',
          background: 'none',
          color: 'inherit',
          font: 'inherit',
          fontSize: 16,
          fontWeight: 700,
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span>{title}</span>
        <span aria-hidden="true" style={{ transition: 'transform 0.2s', transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)' }}>
          ▼
        </span>
      </button>
      {expanded && (
      <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
        {documents.map((document) => (
          <li
            key={document._id}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid #eee' }}
          >
            <span>
              <strong style={{ display: 'block' }}>{document.documentLabel}</strong>
              {document.expiryDate && (
                <span style={{ color: '#666', fontSize: 13 }}>expires {formatExpiry(document.expiryDate)}</span>
              )}
            </span>
            <span style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => onDownload(document)} disabled={busyId === document._id}>
                Download
              </button>
              <button type="button" onClick={() => onDelete(document)} disabled={busyId === document._id}>
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
      )}
    </section>
  );
}
