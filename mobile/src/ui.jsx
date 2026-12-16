import React, { useState } from 'react';
import {
  ActivityIndicator, Image, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import { toDateInputValue, formatDate } from '@kps/shared';
import { colors, radius, spacing } from './theme';

// Small set of building blocks used by every screen. Kept in one file on purpose so a
// non-specialist can find "what does a button look like" in a single place.

export function Screen({ children, scroll = true, style, scrollRef }) {
  if (!scroll) return <View style={[styles.screen, style]}>{children}</View>;
  return (
    <ScrollView
      ref={scrollRef}
      style={styles.screen}
      contentContainerStyle={[styles.screenContent, style]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function Card({ title, children, style, right }) {
  return (
    <View style={[styles.card, style]}>
      {(title || right) && (
        <View style={styles.cardHeader}>
          {title ? <Text style={styles.cardTitle}>{title}</Text> : <View />}
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

export function ExpandToggle({ expanded, onToggle, label }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} ${label}`}
      accessibilityState={{ expanded }}
      onPress={onToggle}
      hitSlop={8}
    >
      <Text style={{ color: '#176f50', fontSize: 18, fontWeight: '700' }}>{expanded ? '\u25B2' : '\u25BC'}</Text>
    </Pressable>
  );
}

// Card whose body is only rendered while expanded (collapsed by default).
export function CollapsibleCard({ title, children, style }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Card
      title={title}
      style={style}
      right={<ExpandToggle expanded={expanded} onToggle={() => setExpanded((current) => !current)} label={title} />}
    >
      {expanded ? children : null}
    </Card>
  );
}

export function AccordionCard({ title, children, style }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={[styles.accordionCard, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((current) => !current)}
        style={styles.accordionHeader}
      >
        <Text style={styles.accordionTitle}>{title}</Text>
        <Text style={styles.accordionArrow}>{expanded ? '\u25B2' : '\u25BC'}</Text>
      </Pressable>
      <View
        style={[styles.accordionContent, !expanded && { display: 'none' }]}
        accessibilityElementsHidden={!expanded}
        importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
      >
        {children}
      </View>
    </View>
  );
}

export function Field({ label, children, hint, style }) {
  return (
    <View style={[styles.field, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {children}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Input({ style, ...props }) {
  return <TextInput placeholderTextColor="#94a3b8" style={[styles.input, style]} {...props} />;
}

export function NumberInput(props) {
  return <Input keyboardType="decimal-pad" {...props} />;
}

// value/onChange use 'YYYY-MM-DD' strings, matching the web <input type="date"> and the API.
export function DateField({
  label, value, onChange, min, max, placeholder = 'Select date', fieldStyle, inputStyle, textStyle,
}) {
  const [open, setOpen] = useState(false);
  const date = value ? new Date(`${value}T00:00:00`) : new Date();
  return (
    <Field label={label} style={fieldStyle}>
      <Pressable style={[styles.input, inputStyle]} onPress={() => setOpen(true)}>
        <Text style={[{ color: value ? colors.ink : '#94a3b8' }, textStyle]}>{value ? formatDate(value) : placeholder}</Text>
      </Pressable>
      {open && (
        <DateTimePicker
          value={date}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          minimumDate={min ? new Date(`${min}T00:00:00`) : undefined}
          maximumDate={max ? new Date(`${max}T00:00:00`) : undefined}
          onChange={(event, selected) => {
            setOpen(Platform.OS === 'ios');
            if (event.type === 'set' && selected) onChange(toDateInputValue(selected));
          }}
        />
      )}
      {open && Platform.OS === 'ios' && (
        <Button title="Done" variant="secondary" onPress={() => setOpen(false)} style={{ marginTop: spacing.sm }} />
      )}
    </Field>
  );
}

export function TimeField({ label, value, onChange, placeholder = 'Select time', fieldStyle, inputStyle, textStyle }) {
  const [open, setOpen] = useState(false);
  const [hours, minutes] = (value || '').split(':').map(Number);
  const date = new Date();
  if (Number.isInteger(hours) && Number.isInteger(minutes)) date.setHours(hours, minutes, 0, 0);
  return (
    <Field label={label} style={fieldStyle}>
      <Pressable style={[styles.input, inputStyle]} onPress={() => setOpen(true)}>
        <Text style={[{ color: value ? colors.ink : '#94a3b8' }, textStyle]}>{value || placeholder}</Text>
      </Pressable>
      {open && (
        <DateTimePicker
          value={date}
          mode="time"
          minuteInterval={15}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={(event, selected) => {
            setOpen(Platform.OS === 'ios');
            if (event.type === 'set' && selected) {
              const snappedTime = new Date(selected);
              snappedTime.setMinutes(Math.round(snappedTime.getMinutes() / 15) * 15, 0, 0);
              onChange(`${String(snappedTime.getHours()).padStart(2, '0')}:${String(snappedTime.getMinutes()).padStart(2, '0')}`);
            }
          }}
        />
      )}
      {open && Platform.OS === 'ios' && (
        <Button title="Done" variant="secondary" onPress={() => setOpen(false)} style={{ marginTop: spacing.sm }} />
      )}
    </Field>
  );
}

export function Select({ label, value, options, onChange, placeholder = 'Select...', dropdown = false }) {
  const [open, setOpen] = useState(false);
  if (dropdown) {
    const items = options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option));
    const selected = items.find((option) => option.value === value);
    return (
      <>
        <Field label={label}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label || placeholder}
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen(true)}
            style={styles.input}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: selected ? colors.ink : '#647777' }}>{selected?.label || placeholder}</Text>
              <Text style={{ color: '#647777' }}>{'\u25BC'}</Text>
            </View>
          </Pressable>
        </Field>
        <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable style={styles.selectBackdrop} onPress={() => setOpen(false)}>
            <View style={styles.selectMenu}>
              <Pressable
                onPress={() => { onChange(''); setOpen(false); }}
                style={styles.selectOption}
              >
                <Text style={{ color: '#647777' }}>{placeholder}</Text>
              </Pressable>
              {items.map((option) => (
                <Pressable
                  key={option.value}
                  onPress={() => { onChange(option.value); setOpen(false); }}
                  style={styles.selectOption}
                >
                  <Text style={{ color: colors.ink }}>{option.label}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Modal>
      </>
    );
  }
  // A simple tap-to-cycle chip list keeps this dependency-free and works well for short lists.
  return (
    <Field label={label}>
      <View style={styles.chips}>
        {options.length === 0 && <Text style={styles.hint}>{placeholder}</Text>}
        {options.map((option) => {
          const opt = typeof option === 'string' ? { value: option, label: option } : option;
          const active = opt.value === value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => onChange(active ? '' : opt.value)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </Field>
  );
}

// Typeable picker, like the web ComboBoxInput: type to filter, tap a suggestion, or use the arrow to see all.
// allowCustom keeps the typed text as the value (locations, corporations). Otherwise only a picked
// suggestion (or text that exactly matches one) sets the value, so vehicles always map to a real record.
export function ComboBox({ label, value, options = [], onChange, placeholder = 'Type to search...', allowCustom = false }) {
  const items = options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option));
  const selected = items.find((option) => option.value === value);
  const shownValue = allowCustom ? value || '' : selected?.label || '';
  const [query, setQuery] = useState(null);
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const text = query ?? shownValue;
  const needle = (query || '').trim().toLowerCase();
  const suggestions = !open ? [] : (showAll || !needle)
    ? items
    : items.filter((item) => item.label.toLowerCase().includes(needle));

  function handleChangeText(next) {
    setQuery(next);
    setShowAll(false);
    setOpen(true);
    if (allowCustom) {
      onChange(next);
      return;
    }
    const exact = items.find((item) => item.label.toLowerCase() === next.trim().toLowerCase());
    onChange(exact ? exact.value : '');
  }

  function pick(item) {
    onChange(item.value);
    setQuery(null);
    setOpen(false);
    setShowAll(false);
    Keyboard.dismiss();
  }

  function toggleAll() {
    if (open && showAll) {
      setOpen(false);
      setShowAll(false);
      Keyboard.dismiss();
    } else {
      setOpen(true);
      setShowAll(true);
    }
  }

  return (
    <Field label={label}>
      <View style={styles.comboRow}>
        <TextInput
          value={text}
          onChangeText={handleChangeText}
          onFocus={() => setOpen(true)}
          onBlur={() => { setOpen(false); setQuery(null); setShowAll(false); }}
          placeholder={placeholder}
          placeholderTextColor="#94a3b8"
          autoCapitalize={allowCustom ? 'words' : 'characters'}
          accessibilityLabel={label}
          style={[styles.input, styles.comboInput]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Show all ${label || 'options'}`}
          accessibilityState={{ expanded: open && showAll }}
          onPress={toggleAll}
          hitSlop={8}
          style={styles.comboArrow}
        >
          <Text style={{ color: '#647777' }}>{open && showAll ? '\u25B2' : '\u25BC'}</Text>
        </Pressable>
      </View>
      {suggestions.length > 0 && (
        <View style={styles.comboMenu}>
          <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {suggestions.map((item) => (
              <Pressable key={item.value} onPress={() => pick(item)} style={styles.selectOption}>
                <Text style={{ color: colors.ink }}>{item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </Field>
  );
}

export function Toggle({ label, value, onChange }) {
  return (
    <View style={styles.toggleRow}>
      <Text style={styles.label}>{label}</Text>
      <Switch value={Boolean(value)} onValueChange={onChange} trackColor={{ true: colors.green500 }} />
    </View>
  );
}

export function Button({ title, onPress, variant = 'primary', disabled, loading, style, textStyle }) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'danger' && styles.buttonDanger,
        variant === 'link' && styles.buttonLink,
        isDisabled && styles.buttonDisabled,
        pressed && !isDisabled && { opacity: 0.85 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'secondary' || variant === 'link' ? colors.green700 : '#fff'} />
      ) : (
        <Text style={[styles.buttonText, (variant === 'secondary' || variant === 'link') && styles.buttonTextSecondary, textStyle]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function ErrorText({ children }) {
  if (!children) return null;
  return <Text style={styles.error}>{children}</Text>;
}

export function Muted({ children, style }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

export function Row({ label, value, bold }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.rowValue, bold && styles.bold]}>{value}</Text>
    </View>
  );
}

export function Badge({ status }) {
  const palette = {
    open: { bg: '#e3f4f1', fg: colors.green700 },
    pending_close: { bg: '#fff4bf', fg: colors.warning },
    closed: { bg: '#e2e8f0', fg: '#334155' },
  }[status] || { bg: '#e2e8f0', fg: '#334155' };
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <Text style={[styles.badgeText, { color: palette.fg }]}>{String(status || '').replace('_', ' ')}</Text>
    </View>
  );
}

export function Loading({ text = 'Loading...' }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.green700} />
      <Muted style={{ marginTop: spacing.sm }}>{text}</Muted>
    </View>
  );
}

// Mobile stand-in for <input type="checkbox">; optional label sits to the right.
export function Checkbox({ checked, onChange, label, disabled }) {
  return (
    <Pressable
      onPress={() => !disabled && onChange && onChange(!checked)}
      disabled={disabled}
      style={[styles.checkboxRow, disabled && { opacity: 0.5 }]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: Boolean(checked), disabled: Boolean(disabled) }}
    >
      <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
        {checked ? <Text style={styles.checkboxTick}>{'\u2713'}</Text> : null}
      </View>
      {label ? <Text style={styles.checkboxLabel}>{label}</Text> : null}
    </Pressable>
  );
}

// Tappable list row with a chevron, used for navigation lists (vehicles, drivers, menu cards).
export function NavRow({ title, subtitle, onPress, right, titleStyle }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={styles.navRow}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.navTitle, titleStyle]}>{title}</Text>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
      </View>
      {right !== undefined ? right : (onPress ? <Text style={{ color: colors.muted, fontSize: 18 }}>{'\u203a'}</Text> : null)}
    </Pressable>
  );
}

// Take a photo with the camera (or pick one). onChange receives the picker asset or null.
export function PhotoPicker({ label = 'Photo', asset, onChange }) {
  const [busy, setBusy] = useState(false);

  async function capture(fromCamera) {
    setBusy(true);
    try {
      const permission = fromCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return;
      // Low quality keeps receipt photos to a few hundred KB instead of several MB.
      const options = { mediaTypes: ['images'], quality: 0.4, allowsEditing: false };
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled) onChange(result.assets[0]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Field label={label}>
      {asset ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Image source={{ uri: asset.uri }} style={styles.thumb} />
          <Button title="Remove" variant="secondary" onPress={() => onChange(null)} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button title="Take photo" variant="secondary" onPress={() => capture(true)} loading={busy} style={{ flex: 1 }} />
          <Button title="Choose" variant="secondary" onPress={() => capture(false)} disabled={busy} style={{ flex: 1 }} />
        </View>
      )}
    </Field>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  screenContent: { padding: spacing.lg, paddingBottom: 48 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  accordionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
    overflow: 'hidden',
  },
  accordionHeader: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  accordionTitle: { flex: 1, color: colors.green900, fontSize: 16, fontWeight: '700' },
  accordionArrow: { color: colors.green700, fontSize: 14, marginLeft: spacing.sm },
  accordionContent: { borderTopWidth: 1, borderTopColor: colors.border, padding: spacing.lg },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.green900 },
  field: { marginBottom: spacing.md },
  label: { fontSize: 12, fontWeight: '700', color: colors.green900, marginBottom: 5, letterSpacing: 0.3 },
  hint: { fontSize: 12, color: colors.muted, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    backgroundColor: '#fbfdfd',
    color: colors.ink,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  chipActive: { backgroundColor: colors.green700, borderColor: colors.green700 },
  chipText: { color: colors.ink, fontSize: 14 },
  chipTextActive: { color: '#fff', fontWeight: '700' },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
  button: {
    backgroundColor: colors.green700,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  buttonSecondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border },
  buttonDanger: { backgroundColor: colors.danger },
  buttonLink: { backgroundColor: 'transparent', minHeight: 32, paddingVertical: 4 },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  buttonTextSecondary: { color: colors.green700 },
  error: { color: colors.danger, marginVertical: spacing.sm, fontSize: 13 },
  muted: { color: colors.muted, fontSize: 13 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowLabel: { color: colors.ink, flex: 1, paddingRight: spacing.sm },
  rowValue: { color: colors.ink, textAlign: 'right' },
  bold: { fontWeight: '700' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  loading: { padding: spacing.xl, alignItems: 'center' },
  thumb: { width: 72, height: 72, borderRadius: 8, backgroundColor: '#e2e8f0' },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.green700,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  checkboxChecked: { backgroundColor: colors.green700 },
  checkboxTick: { color: '#fff', fontSize: 14, fontWeight: '700', lineHeight: 16 },
  checkboxLabel: { color: colors.ink, fontSize: 14 },
  selectBackdrop: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: 'rgba(0,0,0,0.45)' },
  selectMenu: { maxHeight: '80%', borderRadius: radius.md, padding: spacing.sm, backgroundColor: colors.surface },
  selectOption: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  navTitle: { fontSize: 15, fontWeight: '600', color: colors.ink, marginBottom: 2 },
  comboRow: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.xs },
  comboInput: { flex: 1 },
  comboArrow: {
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: '#f8fafc',
  },
  comboMenu: {
    marginTop: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
});
