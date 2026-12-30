import React, { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { currentMonth, latestCalculableMonth, formatMonthLabel } from '@kps/shared';
import * as api from '../../api/api';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
import DashboardDisclosure from './DashboardDisclosure';

const vehicleWithCorporationLabel = (vehicle) => `${vehicle.vehicleNumber || ''} (${vehicle.corporation || 'Unassigned'})`;

export default function SalarySection({ user, customerData, allDriverUsers = [], leaves, leavesLoading }) {
  const [driverSalaries, setDriverSalaries] = useState({});
  const [driverSalariesLoading, setDriverSalariesLoading] = useState(false);
  const [salaryMonth, setSalaryMonth] = useState(currentMonth);
  const [showArchivedSalary, setShowArchivedSalary] = useState(false);
  const [selectedCorporation, setSelectedCorporation] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [allPdfsDownloading, setAllPdfsDownloading] = useState(false);
  const salaryVehicles = customerData?.vehicles || [];

  const monthStart = new Date(`${salaryMonth}-01T00:00:00`);
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0, 23, 59, 59, 999);
  const salaryDrivers = allDriverUsers.filter((driver) => {
    if (driver.isActive === false && !driver.resigningDate) return false;

    const joiningDate = driver.joiningDate ? new Date(driver.joiningDate) : null;
    const resigningDate = driver.resigningDate ? new Date(driver.resigningDate) : null;
    if (
      (joiningDate && Number.isNaN(joiningDate.getTime())) ||
      (resigningDate && Number.isNaN(resigningDate.getTime()))
    ) return false;

    return (!joiningDate || joiningDate <= monthEnd) && (!resigningDate || resigningDate >= monthStart);
  });
  const corporationOfVehicle = (vehicleId) => salaryVehicles
    .find((vehicle) => String(vehicle._id) === String(vehicleId || ''))?.corporation || 'Unassigned';
  const vehicleNumberOf = (driver) => salaryVehicles
    .find((vehicle) => String(vehicle._id) === String(driver.vehicle || ''))?.vehicleNumber || '';
  const corporations = [...new Set(salaryVehicles.map((vehicle) => vehicle.corporation || 'Unassigned'))].sort();
  const vehiclesInCorporation = selectedCorporation
    ? salaryVehicles.filter((vehicle) => (vehicle.corporation || 'Unassigned') === selectedCorporation)
    : salaryVehicles;
  const visibleSalaryDrivers = salaryDrivers
    .filter((driver) => !selectedCorporation || corporationOfVehicle(driver.vehicle) === selectedCorporation)
    .filter((driver) => !selectedVehicleId || String(driver.vehicle || '') === selectedVehicleId)
    .sort((a, b) => corporationOfVehicle(a.vehicle).localeCompare(corporationOfVehicle(b.vehicle))
      || vehicleNumberOf(a).localeCompare(vehicleNumberOf(b), undefined, { numeric: true })
      || String(a.displayName || a.name || '').localeCompare(String(b.displayName || b.name || '')));
      || String(a.displayName || a.name || '').localeCompare(String(b.displayName || b.name || '')));
  const salaryDriverIds = salaryDrivers.map((driver) => driver.id || driver._id).join(',');

  useEffect(() => {
    if (user?.role !== 'customer_admin' || !user.customer || salaryDrivers.length === 0) {
      setDriverSalaries({});
      return;
    }
    setDriverSalariesLoading(true);
    Promise.all(salaryDrivers.map((driver) => (
      api.getDriverMonthlySalary(user.customer, driver.id || driver._id, salaryMonth, true)
        .then((res) => [driver.id || driver._id, res.data])
        .catch(() => [driver.id || driver._id, null])
    )))
      .then((entries) => setDriverSalaries(Object.fromEntries(entries)))
      .finally(() => setDriverSalariesLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, salaryDriverIds, salaryMonth]);

  const isProvisional = Object.values(driverSalaries).some((salary) => salary?.isProvisional);

  // Same server-generated salary PDF as the driver page; opened in a new tab so the viewer's
  // Save uses the Content-Disposition filename.
  async function downloadSalaryPdf(driverId) {
    const printWindow = window.open('', '_blank');
    try {
      const url = await api.getDriverMonthlySummaryUrl(user.customer, driverId, salaryMonth, 'regular', true);
      if (printWindow) printWindow.location.href = url;
      else window.location.href = url;
    } catch (err) {
      printWindow?.close();
      window.alert(err.response?.data?.error || 'Failed to generate salary PDF');
    }
  }

  // Downloads every listed driver's salary sheet as one combined PDF.
  async function downloadAllSalaryPdfs() {
    const userIds = visibleSalaryDrivers
      .map((driver) => driver.id || driver._id)
      .filter((driverId) => driverSalaries[driverId]);
    if (userIds.length === 0) return;
    setAllPdfsDownloading(true);
    try {
      const response = await api.downloadMonthlySummariesPdf(user.customer, { userIds, month: salaryMonth, firstPageOnly: true });
      const url = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `Salary-${salaryMonth}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      window.alert(err.response?.data?.error || 'Failed to download salary PDFs');
    } finally {
      setAllPdfsDownloading(false);
    }
  }

  return (
    <DashboardDisclosure
      title={`Salary Details (${formatMonthLabel(salaryMonth)}) - Trip Calculation as per trip closed of that month${isProvisional ? ' - Rough estimate' : ''}`}
      className="card customer-admin-salary-section"
      iconSrc="/dashboard-icons/driver_salary.png"
      style={{ marginTop: 24 }}
    >
      <p style={{ margin: '0 0 12px', color: '#666', fontSize: 13 }}>
        {isProvisional
          ? 'Rough estimate only; trip details and adjustments may change. Final salary is available from the 5th of the following month.'
          : salaryMonth === currentMonth()
          ? 'Current month is live and calculated through today. Previous months are finalized from the 5th of the following month.'
          : `Salary for a month is calculated from the 5th of the following month (latest finalized: ${formatMonthLabel(latestCalculableMonth())}).`}
      </p>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        {salaryVehicles.length > 0 && (
          <div className="field" style={{ maxWidth: 260, flex: '1 1 200px' }}>
            <label htmlFor="salary-corporation-filter">Select Corporation</label>
            <select
              id="salary-corporation-filter"
              value={selectedCorporation}
              onChange={(event) => {
                setSelectedCorporation(event.target.value);
                setSelectedVehicleId('');
              }}
            >
              <option value="">All corporations</option>
              {corporations.map((corporation) => (
                <option key={corporation} value={corporation}>{corporation}</option>
              ))}
            </select>
          </div>
        )}
        {salaryVehicles.length > 0 && (
          <div className="field" style={{ maxWidth: 420, flex: '1 1 260px' }}>
            <label htmlFor="salary-vehicle-filter">Select Vehicle</label>
            <SearchableVehicleSelect
              id="salary-vehicle-filter"
              vehicles={vehiclesInCorporation}
              getOptionLabel={vehicleWithCorporationLabel}
              value={selectedVehicleId}
              onChange={setSelectedVehicleId}
              allOptionLabel="All vehicles"
            />
          </div>
        )}
        <button
          type="button"
          className="salary-pdf-download-all"
          onClick={downloadAllSalaryPdfs}
          disabled={allPdfsDownloading || !visibleSalaryDrivers.some((driver) => driverSalaries[driver.id || driver._id])}
          title="Download the salary PDF of every driver listed below"
          style={{ marginBottom: 8 }}
        >
          {allPdfsDownloading ? 'Downloading...' : '📄⬇ Download all PDFs'}
        </button>
      </div>
      {salaryDrivers.length === 0 ? (
        <p>No drivers active during this month.</p>
      ) : driverSalariesLoading ? (
        <p>Loading salary details...</p>
      ) : visibleSalaryDrivers.length === 0 ? (
        <p>No drivers active during this month for the selected vehicle.</p>
      ) : (
        <div style={{ display: 'grid', gap: 20 }}>
          {visibleSalaryDrivers.map((driver, index) => {
            const driverId = driver.id || driver._id;
            const corporation = corporationOfVehicle(driver.vehicle);
            const showCorporationHeading = index === 0
              || corporationOfVehicle(visibleSalaryDrivers[index - 1].vehicle) !== corporation;
            const salary = driverSalaries[driverId];
            const leavesTaken = leaves.reduce((totalDays, leave) => {
              if (String(leave.driver?._id || leave.driver?.id || leave.driver) !== String(driverId)) return totalDays;
              const startDate = new Date(leave.startDate);
              const monthStart = new Date(`${salaryMonth}-01T00:00:00`);
              const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0, 23, 59, 59, 999);
              // No endDate yet means the leave is still ongoing - treat it as open through month end.
              const endDate = leave.endDate ? new Date(leave.endDate) : monthEnd;
              if (startDate > monthEnd || endDate < monthStart) return totalDays;
              const leaveStart = startDate > monthStart ? startDate : monthStart;
              const leaveEnd = endDate < monthEnd ? endDate : monthEnd;
              const days = Math.floor((leaveEnd - leaveStart) / (1000 * 60 * 60 * 24)) + 1;
              return totalDays + Math.max(days, 0);
            }, 0);
            const vehicleNumber = customerData?.vehicles?.find((vehicle) => String(vehicle._id) === String(driver.vehicle))?.vehicleNumber || 'Unassigned';
            return (
              <Fragment key={driverId}>
                {showCorporationHeading && (
                  <h4 style={{ margin: '4px 0 -8px', color: '#0f5d6b', fontSize: 15 }}>
                    Corporation: {corporation} ({visibleSalaryDrivers.filter((item) => corporationOfVehicle(item.vehicle) === corporation).length} driver(s))
                  </h4>
                )}
              <div style={{ overflowX: 'auto' }}>
                <div className="salary-summary-block">
                  <div className="salary-summary-identity">
                    <div><strong>Customer Name:</strong> {customerData?.customer?.companyName || '-'}</div>
                    <div>
                      <strong>Driver Name:</strong>{' '}
                      <Link to={`/drivers/${user.customer}/${driverId}`}>{driver.displayName || driver.name || 'Unnamed driver'}</Link>
                    </div>
                    <div>
                      <strong>Vehicle Number:</strong> {vehicleNumber}
                      <br />
                      <strong>Corporation:</strong> {corporation}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span><strong>Driver Mobile Number:</strong> {driver.mobileNumber || 'No phone'}</span>
                      <button
                        type="button"
                        className="toll-pdf-button salary-pdf-download"
                        onClick={() => downloadSalaryPdf(driverId)}
                        disabled={!salary}
                        aria-label={`Download salary PDF for ${driver.displayName || driver.name || 'driver'}`}
                        title="Download salary PDF"
                      >
                        PDF ↓
                      </button>
                    </div>
                  </div>
                  <table className="salary-summary" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>Basic Salary Payable</th>
                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>Corporation KM</th>
                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>KM Beta</th>
                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>Special Trip Charges</th>
                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>Balance</th>
                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>Salary Balance</th>
                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>Payable Days</th>
                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>Leaves Taken</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {!salary ? (
                        <td colSpan={8} style={{ padding: '8px 12px', color: '#666' }}>
                          Not available
                        </td>
                      ) : (
                        <>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>Rs {Math.round(salary.basicSalary || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>{Math.round(salary.corporationKm || 0)} km</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>Rs {Math.round(salary.kmBeta || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>Rs {Math.round(salary.specialTripCharges || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>Rs {Math.round(salary.totalBalance || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700 }}>Rs {Math.round(salary.salaryBalance || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>{salary.payableDays}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>{leavesLoading ? '...' : (salary.unpaidLeaveDays ?? leavesTaken)}</td>
                        </>
                      )}
                    </tr>
                  </tbody>
                  </table>
                </div>
                {salary?.temporaryDriver && (
                  <div className="salary-summary-block" style={{ marginTop: 12 }}>
                    <div className="salary-summary-identity">
                      <div><strong>Customer Name:</strong> {customerData?.customer?.companyName || '-'}</div>
                      <div>
                        <strong>Temporary Driver:</strong>{' '}
                        <Link to={`/drivers/${user.customer}/${driverId}`}>{salary.temporaryDriver.name || 'Temporary driver'}</Link>
                      </div>
                      <div>
                        <strong>Vehicle Number:</strong> {vehicleNumber}
                        <br />
                        <strong>Corporation:</strong> {corporation}
                      </div>
                      <div>
                        <strong>Covering:</strong>{' '}
                        {new Date(salary.temporaryDriver.joiningDate).toLocaleDateString('en-IN')} - {salary.temporaryDriver.returningDate ? new Date(salary.temporaryDriver.returningDate).toLocaleDateString('en-IN') : 'Ongoing'}
                      </div>
                    </div>
                    <table className="salary-summary" style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr>
                          <th style={{ textAlign: 'right', padding: '8px 12px' }}>Basic Salary Payable</th>
                          <th style={{ textAlign: 'right', padding: '8px 12px' }}>Corporation KM</th>
                          <th style={{ textAlign: 'right', padding: '8px 12px' }}>KM Beta</th>
                          <th style={{ textAlign: 'right', padding: '8px 12px' }}>Special Trip Charges</th>
                          <th style={{ textAlign: 'right', padding: '8px 12px' }}>Balance</th>
                          <th style={{ textAlign: 'right', padding: '8px 12px' }}>Salary Balance</th>
                          <th style={{ textAlign: 'right', padding: '8px 12px' }}>Days Covered</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>Rs {Math.round(salary.temporaryDriver.basicSalary || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>{Math.round(salary.temporaryDriver.corporationKm || 0)} km</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>Rs {Math.round(salary.temporaryDriver.kmBeta || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>Rs {Math.round(salary.temporaryDriver.specialTripCharges || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>Rs {Math.round(salary.temporaryDriver.totalBalance || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700 }}>Rs {Math.round(salary.temporaryDriver.salaryBalance || 0)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>{salary.temporaryDriver.days ?? 0}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              </Fragment>
            );
          })}
        </div>
      )}
      <div className="salary-archive-footer">
        <button
          type="button"
          className="salary-archive-link"
          onClick={() => setShowArchivedSalary((current) => !current)}
        >
          {showArchivedSalary ? 'Hide archived salary' : 'View archived salary'}
        </button>
        {showArchivedSalary && (
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="salary-month">Salary Month</label>
            <input
              id="salary-month"
              type="month"
              value={salaryMonth}
              max={currentMonth()}
              onChange={(event) => setSalaryMonth(event.target.value)}
            />
          </div>
        )}
      </div>
    </DashboardDisclosure>
  );
}
