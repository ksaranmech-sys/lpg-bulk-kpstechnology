import React, { useEffect, useMemo, useRef, useState } from 'react';

export default function SearchableVehicleSelect({
  id,
  vehicles = [],
  value,
  onChange,
  getOptionLabel = (vehicle) => vehicle.vehicleNumber || '',
  placeholder = 'Select vehicle',
  allOptionLabel,
  listMaxHeight = 220,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const options = useMemo(() => [
    ...(allOptionLabel ? [{ value: '', label: allOptionLabel }] : []),
    ...vehicles.map((vehicle) => ({
      vehicle,
      value: String(vehicle._id),
      label: getOptionLabel(vehicle),
    })),
  ], [vehicles, getOptionLabel, allOptionLabel]);
  const selectedOption = options.find((option) => option.value === String(value));
  const filteredOptions = options.filter((option) => (
    option.label.toLowerCase().includes(query.trim().toLowerCase())
  ));

  useEffect(() => {
    function handleOutsideMouseDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
        setQuery('');
      }
    }

    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, []);

  function chooseOption(option) {
    onChange(option.value);
    setOpen(false);
    setQuery('');
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => Math.min(current + 1, filteredOptions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === 'Enter' && open && filteredOptions[activeIndex]) {
      event.preventDefault();
      chooseOption(filteredOptions[activeIndex]);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={`${id}-listbox`}
        aria-activedescendant={open && filteredOptions[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={open ? query : selectedOption?.label || ''}
        onFocus={() => {
          setQuery('');
          setActiveIndex(0);
          setOpen(true);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        style={{ paddingRight: 38 }}
      />
      <button
        type="button"
        aria-label={`Show ${placeholder.toLowerCase()} options`}
        onClick={() => {
          if (open) {
            setOpen(false);
            setQuery('');
          } else {
            setQuery('');
            setActiveIndex(0);
            setOpen(true);
            inputRef.current?.focus();
          }
        }}
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          height: '100%',
          padding: '0 12px',
          border: 0,
          background: 'transparent',
          color: 'var(--ink)',
          cursor: 'pointer',
        }}
      >
        <svg width="12" height="8" viewBox="0 0 12 8" fill="none" aria-hidden="true">
          <path d="M1 1.5L6 6.5L11 1.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            zIndex: 20,
            maxHeight: listMaxHeight,
            overflowY: 'auto',
            margin: '4px 0 0',
            padding: 4,
            listStyle: 'none',
            background: '#fff',
            border: '1px solid var(--border)',
            borderRadius: 8,
            boxShadow: '0 8px 20px rgba(15,35,47,0.12)',
          }}
        >
          {filteredOptions.length ? filteredOptions.map((option, index) => (
            <li
              id={`${id}-option-${index}`}
              key={option.value}
              role="option"
              aria-selected={option.value === String(value)}
              onMouseEnter={() => setActiveIndex(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => chooseOption(option)}
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                cursor: 'pointer',
                background: index === activeIndex ? '#f1f5f9' : 'transparent',
              }}
            >
              {option.label}
            </li>
          )) : (
            <li role="presentation" style={{ padding: '8px 10px', color: '#64748b' }}>
              No vehicles found
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
