import React, { useEffect, useRef, useState } from 'react';

export default function ReminderCenter({ reminders = [] }) {
  const [isOpen, setIsOpen] = useState(false);
  const previousReminderKeys = useRef(new Set());
  const maintenanceReminders = reminders.filter((reminder) => reminder.type === 'maintenance');
  const documentReminders = reminders.filter((reminder) => reminder.type === 'document');

  useEffect(() => {
    const currentKeys = new Set(reminders.map((reminder) => reminder.key));
    const hasNewReminders = [...currentKeys].some((key) => !previousReminderKeys.current.has(key));
    if (!reminders.length) {
      setIsOpen(false);
    } else if (hasNewReminders) {
      setIsOpen(true);
    }
    previousReminderKeys.current = currentKeys;
  }, [reminders]);

  useEffect(() => {
    if (!isOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape') setIsOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen]);

  if (!reminders.length) return null;

  return (
    <>
      <button
        className="btn reminder-button"
        type="button"
        aria-label={`Show Vehicle maintenance and reminders (${reminders.length})`}
        aria-expanded={isOpen}
        aria-controls="reminder-center-dialog"
        onClick={() => setIsOpen(true)}
      >
        Vehicle maintenance and reminders <span className="reminder-count">{reminders.length}</span>
      </button>
      {isOpen && (
        <div className="reminder-overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setIsOpen(false);
        }}>
          <div
            id="reminder-center-dialog"
            className="card reminder-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reminder-center-title"
          >
            <h3 id="reminder-center-title" style={{ marginTop: 0 }}>
              {maintenanceReminders.length
                ? `Reminder: Vehicle Maintenance${documentReminders.length ? ' and Expiry Dates' : ''}`
                : 'Reminder: Expiry Dates'}
            </h3>
            {maintenanceReminders.length > 0 && (
              <>
                <p style={{ color: '#555' }}>These components are due soon or overdue:</p>
                <ul style={{ margin: '0 0 20px', paddingLeft: 20 }}>
                  {maintenanceReminders.map((reminder) => (
                    <li key={reminder.key} style={{ marginBottom: 8 }}>
                      <strong>{reminder.vehicleNumber}</strong> - {reminder.itemName} - {reminder.statusText}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {documentReminders.length > 0 && (
              <>
                <p style={{ color: '#555' }}>These vehicle documents are expired or expire in less than 30 days:</p>
                <ul style={{ margin: '0 0 20px', paddingLeft: 20 }}>
                  {documentReminders.map((reminder) => (
                    <li key={reminder.key} style={{ marginBottom: 8 }}>
                      <strong>{reminder.vehicleNumber}</strong> - {reminder.itemName} - {reminder.statusText}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <button className="btn" type="button" onClick={() => setIsOpen(false)}>Close</button>
          </div>
        </div>
      )}
    </>
  );
}
