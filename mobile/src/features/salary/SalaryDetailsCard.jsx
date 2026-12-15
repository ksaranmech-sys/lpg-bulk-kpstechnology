import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { currentMonth, formatDate, formatMonthLabel, latestCalculableMonth } from '@kps/shared';
import { api } from '../../api';
import { Button, Card, ComboBox, Loading, Muted, Row, Select } from '../../ui';
import { spacing } from '../../theme';
import { calculableMonthOptions, leavesTakenInMonth } from './months';

// Port of the web SalarySection: one salary summary per active driver for the selected month.
export default function SalaryDetailsCard({ customerId, customerData, driverUsers, leaves }) {
  const router = useRouter();
  const [salaryMonth, setSalaryMonth] = useState(currentMonth);
  const [driverSalaries, setDriverSalaries] = useState({});
  const [salariesLoading, setSalariesLoading] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const visibleDrivers = selectedVehicleId
    ? driverUsers.filter((driver) => String(driver.vehicle || '') === selectedVehicleId)
    : driverUsers;

  useEffect(() => {
    let active = true;
    if (!customerId || driverUsers.length === 0) { setDriverSalaries({}); return undefined; }
    setSalariesLoading(true);
    Promise.all(driverUsers.map((driver) => (
      api.getDriverMonthlySalary(customerId, driver.id || driver._id, salaryMonth)
        .then((res) => [driver.id || driver._id, res.data])
        .catch(() => [driver.id || driver._id, null])
    )))
      .then((entries) => { if (active) setDriverSalaries(Object.fromEntries(entries)); })
      .finally(() => { if (active) setSalariesLoading(false); });
    return () => { active = false; };
  }, [customerId, driverUsers.length, salaryMonth]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Card
      title={`Salary Details (${formatMonthLabel(salaryMonth)})`}
      right={(
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Collapse salary details' : 'Expand salary details'}
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((current) => !current)}
          hitSlop={8}
        >
          <Text style={{ color: '#176f50', fontSize: 18, fontWeight: '700' }}>{expanded ? '\u25B2' : '\u25BC'}</Text>
        </Pressable>
      )}
    >
      {expanded ? (
        <>
          <Muted style={{ marginBottom: spacing.md }}>
            {salaryMonth === currentMonth()
              ? 'Current month is live and calculated through today. Previous months are finalized from the 5th of the following month.'
              : `Salary for a month is calculated from the 5th of the following month (latest finalized: ${formatMonthLabel(latestCalculableMonth())}).`}
          </Muted>
          {driverUsers.length === 0 ? <Muted>No drivers found.</Muted> : null}
          {customerData?.vehicles?.length > 0 ? (
            <ComboBox
              label="Select Vehicle"
              value={selectedVehicleId}
              options={customerData.vehicles.map((vehicle) => ({ value: String(vehicle._id), label: vehicle.vehicleNumber }))}
              onChange={setSelectedVehicleId}
              placeholder="Type or select vehicle (blank = all)"
            />
          ) : null}
          {!salariesLoading && driverUsers.length > 0 && visibleDrivers.length === 0 ? (
            <Muted>No drivers for the selected vehicle.</Muted>
          ) : null}
          {salariesLoading ? <Loading text="Loading salary details..." /> : visibleDrivers.map((driver) => {
        const driverId = driver.id || driver._id;
        const salary = driverSalaries[driverId];
        const vehicleNumber = customerData?.vehicles?.find((vehicle) => String(vehicle._id) === String(driver.vehicle))?.vehicleNumber || 'Unassigned';
        return (
          <Card key={driverId} title={driver.displayName || driver.name || 'Unnamed driver'} style={{ marginBottom: spacing.md }}>
            <Row label="Customer Name" value={customerData?.customer?.companyName || '-'} />
            <Row label="Vehicle Number" value={vehicleNumber} />
            <Row label="Driver Mobile Number" value={driver.mobileNumber || 'No phone'} />
            {!salary ? <Muted style={{ marginTop: spacing.sm }}>Not available</Muted> : (
              <>
                <Row label="Basic Salary Payable" value={`Rs ${Math.round(salary.basicSalary || 0)}`} />
                <Row label="Corporation KM" value={`${Math.round(salary.corporationKm || 0)} km`} />
                <Row label="KM Beta" value={`Rs ${Math.round(salary.kmBeta || 0)}`} />
                <Row label="Special Trip Charges" value={`Rs ${Math.round(salary.specialTripCharges || 0)}`} />
                <Row label="Balance" value={`Rs ${Math.round(salary.totalBalance || 0)}`} />
                <Row label="Salary Balance" value={`Rs ${Math.round(salary.salaryBalance || 0)}`} bold />
                <Row label="Payable Days" value={String(salary.payableDays ?? '-')} />
                <Row label="Leaves Taken" value={String(salary.unpaidLeaveDays ?? leavesTakenInMonth(leaves, driverId, salaryMonth))} />
              </>
            )}
            {salary?.temporaryDriver && (
              <Card
                title={`Temporary Driver: ${salary.temporaryDriver.name || 'Temporary driver'}`}
                style={{ marginTop: spacing.md }}
              >
                <Row label="Covering" value={`${formatDate(salary.temporaryDriver.joiningDate)} - ${salary.temporaryDriver.returningDate ? formatDate(salary.temporaryDriver.returningDate) : 'Ongoing'}`} />
                <Row label="Basic Salary Payable" value={`Rs ${Math.round(salary.temporaryDriver.basicSalary || 0)}`} />
                <Row label="Corporation KM" value={`${Math.round(salary.temporaryDriver.corporationKm || 0)} km`} />
                <Row label="KM Beta" value={`Rs ${Math.round(salary.temporaryDriver.kmBeta || 0)}`} />
                <Row label="Special Trip Charges" value={`Rs ${Math.round(salary.temporaryDriver.specialTripCharges || 0)}`} />
                <Row label="Balance" value={`Rs ${Math.round(salary.temporaryDriver.totalBalance || 0)}`} />
                <Row label="Salary Balance" value={`Rs ${Math.round(salary.temporaryDriver.salaryBalance || 0)}`} bold />
                <Row label="Days Covered" value={String(salary.temporaryDriver.days ?? 0)} />
              </Card>
            )}
            <Button title="Open driver" variant="secondary" onPress={() => router.push(`/drivers/${customerId}/${driverId}`)} style={{ marginTop: spacing.md }} />
          </Card>
        );
          })}
          <Button
            title={showArchived ? 'Hide archived salary' : 'View archived salary'}
            variant="link"
            onPress={() => setShowArchived((current) => !current)}
            style={{ alignSelf: 'flex-end' }}
          />
          {showArchived && (
            <Select label="Salary Month" value={salaryMonth} options={calculableMonthOptions()} onChange={(month) => { if (month) setSalaryMonth(month); }} />
          )}
        </>
      ) : null}
    </Card>
  );
}
