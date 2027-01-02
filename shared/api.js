import axios from 'axios';

/**
 * Builds the authenticated HTTP client used by both the web app and the mobile app.
 *
 * @param {object} options
 * @param {string} options.baseURL              e.g. '/api/v1' or 'https://api.example.com/api/v1'
 * @param {object} options.session              { getSession(), saveSession({token,refreshToken,user}), clearSession() }
 *                                              getSession may be sync (web) or async (mobile SecureStore).
 * @param {function} [options.onSessionExpired] Called when the refresh token is rejected; the app
 *                                              should navigate to its login screen.
 */
export function createApiClient({ baseURL, session, onSessionExpired }) {
  // 60s covers a Render free-tier cold start; without a timeout a dead connection hangs forever.
  const http = axios.create({ baseURL, timeout: 60000 });
  const maxTransientGetRetries = 2;

  http.interceptors.request.use(async (config) => {
    const { token } = (await session.getSession()) || {};
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  });

  // Access tokens are short-lived. On the first 401 we swap the refresh token for a new pair and
  // replay the original request; concurrent 401s share one refresh call.
  let refreshPromise = null;
  async function refreshSession() {
    if (!refreshPromise) {
      refreshPromise = (async () => {
        const { refreshToken } = (await session.getSession()) || {};
        if (!refreshToken) throw new Error('No refresh token');
        const res = await axios.post(`${baseURL}/auth/refresh`, { refreshToken });
        await session.saveSession(res.data);
        return res.data.token;
      })().finally(() => { refreshPromise = null; });
    }
    return refreshPromise;
  }

  http.interceptors.response.use(
    (res) => res,
    async (err) => {
      const original = err.config || {};
      const isAuthCall = /\/auth\/(login|refresh)$/.test(original.url || '');
      const isGetRequest = String(original.method || '').toLowerCase() === 'get';
      const retryCount = original._transientRetries || 0;
      const status = err.response?.status;
      const isTransientFailure = [502, 503, 504].includes(status)
        || (status === 500 && retryCount === 0)
        || (!err.response && ['ERR_NETWORK', 'ECONNRESET', 'ETIMEDOUT'].includes(err.code));

      if (isGetRequest && isTransientFailure && retryCount < maxTransientGetRetries) {
        original._transientRetries = retryCount + 1;
        await new Promise((resolve) => setTimeout(resolve, 750 * (retryCount + 1)));
        return http(original);
      }

      if (status !== 401 || original._retried || isAuthCall) {
        return Promise.reject(err);
      }
      try {
        const token = await refreshSession();
        original._retried = true;
        original.headers = { ...original.headers, Authorization: `Bearer ${token}` };
        return http(original);
      } catch (refreshErr) {
        await session.clearSession();
        if (onSessionExpired) onSessionExpired();
        return Promise.reject(err);
      }
    }
  );

  return { http, ...createEndpoints(http) };
}

// Multipart body for photo uploads. `file` is a browser File on web, or { uri, name, type } on
// React Native - FormData.append accepts both. `file` may also be an array to send several files
// under the same field name.
function buildFormData(fields, file, fileField = 'photo') {
  const fd = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') fd.append(key, value);
  });
  (Array.isArray(file) ? file : [file]).forEach((entry) => {
    if (entry) fd.append(fileField, entry);
  });
  return fd;
}

const multipart = { headers: { 'Content-Type': 'multipart/form-data' } };

export function createEndpoints(api) {
  return {
    // ---- Auth ----
    login: (username, password) => api.post('/auth/login', { username, password }),
    logout: () => api.post('/auth/logout'),
    getMe: () => api.get('/auth/me'),
    changePassword: (currentPassword, newPassword) => api.post('/auth/change-password', { currentPassword, newPassword }),
    setRecoveryContact: (data) => api.post('/auth/recovery-contact', data),
    forgotPassword: (username, recoveryEmail) => api.post('/auth/forgot-password', { username, recoveryEmail }),
    resetPasswordWithToken: (token, newPassword) => api.post('/auth/reset-password-with-token', { token, newPassword }),

    // ---- Meta ----
    getMeta: (customerId) => api.get('/meta', { params: customerId ? { customerId } : undefined }),
    updateMobileAppUrl: (mobileAppUrl) => api.put('/meta/mobile-app-url', { mobileAppUrl }),
    updateShortageRates: (shortageRates) => api.put('/meta/shortage-rates', { shortageRates }),
    downloadVerificationSample: (sampleId) =>
      api.get(sampleId ? `/meta/verification-sample/${sampleId}` : '/meta/verification-sample', { responseType: 'blob' }),
    uploadVerificationSample: (file, sampleType = '') =>
      api.post('/meta/verification-sample', buildFormData({ sampleType }, file, 'file'), multipart),
    deleteVerificationSample: (sampleId) =>
      api.delete(`/meta/verification-sample/${sampleId}`),
    detectTripStatement: (file) =>
      api.post('/meta/detect-trip-statement', buildFormData({}, file, 'file'), multipart),
    uploadTripStatement: (data, file) =>
      api.post('/meta/trip-statement', buildFormData(data, file, 'file'), multipart),
    listTripStatements: (params) => api.get('/meta/trip-statements', { params }),
    downloadTripStatement: (statementId) =>
      api.get(`/meta/trip-statements/${statementId}/file`, { responseType: 'blob' }),
    deleteTripStatement: (statementId) =>
      api.delete(`/meta/trip-statements/${statementId}`),
    createTripsFromTripStatement: (statementId) =>
      api.post(`/meta/trip-statements/${statementId}/create-trips`, {}),

    // ---- Average diesel price table (super admin) ----
    getDieselPriceTable: () => api.get('/diesel-prices'),
    updateDieselPriceTable: (cells) => api.put('/diesel-prices', { cells }),
    syncDieselPriceTable: () => api.post('/diesel-prices/sync'),

    // ---- Rate/KM/Ton tables per state (super admin) ----
    listRateTables: () => api.get('/rate-tables'),
    getRateTable: (tableId) => api.get(`/rate-tables/${tableId}`),
    updateRateTableBases: (tableId, bases) => api.put(`/rate-tables/${tableId}/bases`, { bases }),
    // cells: { [rowKey]: { [month]: number | null } } - null clears a manual month value.
    updateRateTableCells: (tableId, cells) => api.put(`/rate-tables/${tableId}/cells`, { cells }),
    // Clears every manual month value in every table (Base edits kept); returns the recalculated list.
    recalculateRateTables: () => api.post('/rate-tables/recalculate'),

    // ---- Rate Management: per customer. Excel upload, then Update Rate or Delete ----
    // customerId: the customer whose file this is (customer admins are always their own customer).
    getRateRevisions: (customerId) => api.get('/rate-management', { params: { customerId } }),
    uploadRateSheet: (file, customerId) => api.post('/rate-management/upload', buildFormData({ customerId }, file, 'file'), multipart),
    applyRateRevision: (revisionId, effectiveMonth, customerId) => api.post(`/rate-management/${revisionId}/apply`, { effectiveMonth, customerId }),
    deleteAppliedRateRevision: (revisionId, customerId) => api.delete(`/rate-management/applied/${revisionId}`, { params: { customerId } }),
    deleteRateRevision: (revisionId, customerId) => api.delete(`/rate-management/${revisionId}`, { params: { customerId } }),
    downloadRateRevision: (revisionId, customerId) => api.get(`/rate-management/${revisionId}/download`, { params: { customerId }, responseType: 'blob' }),

    // ---- Rate KM table: per customer. One stored Excel file - download or delete once uploaded ----
    getRateKmTable: (customerId) => api.get('/rate-management/km-table', { params: { customerId } }),
    uploadRateKmTable: (file, customerId) => api.post('/rate-management/km-table/upload', buildFormData({ customerId }, file, 'file'), multipart),
    applyRateKmTable: (sheetId, effectiveDate, customerId) => api.post(`/rate-management/km-table/${sheetId}/apply`, { effectiveDate, customerId }),
    downloadRateKmTable: (sheetId, customerId) => api.get(`/rate-management/km-table/${sheetId}/download`, { params: { customerId }, responseType: 'blob' }),
    deleteRateKmTable: (sheetId, customerId) => api.delete(`/rate-management/km-table/${sheetId}`, { params: { customerId } }),

    // ---- Vehicles ----
    listVehicles: (customerId) => api.get('/vehicles', { params: customerId ? { customerId } : {} }),
    getVehicle: (vehicleId) => api.get(`/vehicles/${vehicleId}`),
    updateVehicle: (vehicleId, data) => api.patch(`/vehicles/${vehicleId}`, data),
    updateVehicleTyres: (vehicleId, tyres) => api.patch(`/vehicles/${vehicleId}/tyres`, { tyres }),
    updateVehicleMaintenance: (vehicleId, maintenanceComponents) =>
      api.patch(`/vehicles/${vehicleId}/maintenance`, { maintenanceComponents }),
    updateVehicleWarranties: (vehicleId, warrantyDetails) =>
      api.patch(`/vehicles/${vehicleId}/warranties`, { warrantyDetails }),
    deleteVehicle: (vehicleId) => api.delete(`/vehicles/${vehicleId}`),
    updateVehicleReminderDates: (vehicleId, data) => api.patch(`/vehicles/${vehicleId}/document-reminders`, data),
    listVehicleHistory: (vehicleId) => api.get(`/vehicles/${vehicleId}/history`),
    sendVehicleReminder: (vehicleId, type) => api.post(`/vehicles/${vehicleId}/reminders/send`, { type }),

    // ---- Trips ----
    listTripsForVehicle: (vehicleId, status) =>
      api.get(`/vehicles/${vehicleId}/trips`, { params: status ? { status } : {} }),
    getVehicleIncomeKm: (vehicleId) => api.get(`/vehicles/${vehicleId}/income-km`),
    createTrip: (vehicleId, data) => api.post(`/vehicles/${vehicleId}/trips`, data),
    getTrip: (tripId) => api.get(`/trips/${tripId}`),
    deleteTrip: (tripId) => api.delete(`/trips/${tripId}`),
    addAdvance: (tripId, data) => api.post(`/trips/${tripId}/advances`, data),
    updateAdvance: (tripId, index, data) => api.patch(`/trips/${tripId}/advances/${index}`, data),
    deleteAdvance: (tripId, index) => api.delete(`/trips/${tripId}/advances/${index}`),
    setLoadingDetails: (tripId, data) => api.patch(`/trips/${tripId}/loading`, data),
    setStartOdometer: (tripId, startOdometerKm) => api.patch(`/trips/${tripId}/start-odometer`, { startOdometerKm }),
    setLoadingDetailsWithPhoto: (tripId, fields, file) =>
      api.patch(`/trips/${tripId}/loading`, buildFormData(fields, file, 'parkingPhoto'), multipart),
    deleteLoadingExpense: (tripId) => api.delete(`/trips/${tripId}/loading-expense`),
    setUnloading: (tripId, data) => api.patch(`/trips/${tripId}/unloading`, data),
    setTurnDetails: (tripId, data) => api.patch(`/trips/${tripId}/turn`, data),
    setUnloadingTurnDetails: (tripId, data) => api.patch(`/trips/${tripId}/unloading-turn`, data),
    deleteUnloadingTurnDetails: (tripId) => api.delete(`/trips/${tripId}/unloading-turn`),
    closeTrip: (tripId) => api.post(`/trips/${tripId}/close`),
    sendReport: (tripId) => api.post(`/trips/${tripId}/send-report`),
    reportDownloadUrl: (tripId) => `${api.defaults.baseURL}/trips/${tripId}/report`,

    addDieselEntry: (tripId, fields, file) => api.post(`/trips/${tripId}/diesel`, buildFormData(fields, file), multipart),
    updateDieselEntry: (tripId, index, data) => api.patch(`/trips/${tripId}/diesel/${index}`, data),
    deleteDieselEntry: (tripId, index) => api.delete(`/trips/${tripId}/diesel/${index}`),
    addDefEntry: (tripId, fields, file) => api.post(`/trips/${tripId}/def`, buildFormData(fields, file), multipart),
    updateDefEntry: (tripId, index, data) => api.patch(`/trips/${tripId}/def/${index}`, data),
    deleteDefEntry: (tripId, index) => api.delete(`/trips/${tripId}/def/${index}`),

    addRtoEntry: (tripId, fields, file) => api.post(`/trips/${tripId}/rto`, buildFormData(fields, file), multipart),
    updateRtoEntry: (tripId, index, data) => api.patch(`/trips/${tripId}/rto/${index}`, data),

    addOtherExpense: (tripId, fields, file) => api.post(`/trips/${tripId}/other-expenses`, buildFormData(fields, file), multipart),
    updateOtherExpense: (tripId, index, data) => api.patch(`/trips/${tripId}/other-expenses/${index}`, data),
    deleteOtherExpense: (tripId, index) => api.delete(`/trips/${tripId}/other-expenses/${index}`),

    // ---- Customer / admin management ----
    createCustomer: (data) => api.post('/customers', data),
    listCustomers: () => api.get('/customers'),
    getCustomer: (customerId) => api.get(`/customers/${customerId}`),
    // Monthly Income (admins): trips loaded in `month` (YYYY-MM) grouped by corporation.
    getCustomerMonthlyIncome: (customerId, month) =>
      api.get(`/customers/${customerId}/income`, { params: month ? { month } : {} }),
    // A4 landscape PDF of the same report, generated by the server.
    downloadCustomerMonthlyIncomePdf: (customerId, month) =>
      api.get(`/customers/${customerId}/income/pdf`, { params: { month }, responseType: 'blob' }),
    downloadCustomerMonthlyIncomeXlsx: (customerId, month) =>
      api.get(`/customers/${customerId}/income/xlsx`, { params: { month }, responseType: 'blob' }),
    updateCustomerMonthlyIncomeRow: (customerId, tripId, data) =>
      api.patch(`/customers/${customerId}/income/${tripId}`, data),
    getDriverMonthlySalary: (customerId, driverId, month, preview = false) =>
      api.get(`/customers/${customerId}/users/${driverId}/salary`, { params: { month, ...(preview ? { preview: true } : {}) } }),
    downloadDriverMonthlySummary: (customerId, driverId, month, which = 'regular') =>
      api.get(`/customers/${customerId}/users/${driverId}/monthly-summary`, { params: { month, driver: which }, responseType: 'blob' }),
    // Direct URL for the salary PDF, carrying a 2-minute scoped token so it can open in a new tab.
    // `which` is 'regular' (the driver's own PDF) or 'temporary' (the temporary driver's PDF).
    // `firstPageOnly` limits the PDF to the salary calculation page (no per-trip pages).
    getDriverMonthlySummaryUrl: async (customerId, driverId, month, which = 'regular', firstPageOnly = false, preview = false) => {
      const scope = {
        ...(firstPageOnly ? { firstPageOnly: 'true' } : {}),
        ...(preview ? { preview: 'true' } : {}),
      };
      const res = await api.post(`/customers/${customerId}/users/${driverId}/monthly-summary/token`, null, { params: { month, driver: which, ...scope } });
      const query = new URLSearchParams({ month, driver: which, ...scope, token: res.data.token });
      return `${api.defaults.baseURL}/customers/${customerId}/users/${driverId}/monthly-summary?${query}`;
    },
    updateCustomer: (customerId, data) => api.patch(`/customers/${customerId}`, data),
    // One combined PDF with every listed driver's salary sheet (in the order given).
    downloadMonthlySummariesPdf: (customerId, { userIds, month, firstPageOnly = false }) =>
      api.post(`/customers/${customerId}/monthly-summaries/pdf`, { userIds, firstPageOnly }, { params: { month }, responseType: 'blob' }),
    updateCustomerReminderDays: (customerId, reminderDays) => api.patch(`/customers/${customerId}/reminder-days`, { reminderDays }),
    setCustomerStatus: (customerId, isActive) => api.patch(`/customers/${customerId}/status`, { isActive }),
    deleteCustomer: (customerId) => api.delete(`/customers/${customerId}`),
    addVehicleToCustomer: (customerId, data) => api.post(`/customers/${customerId}/vehicles`, data),
    createVehicleUser: (customerId, data) => api.post(`/customers/${customerId}/users`, data),
    updateVehicleUser: (customerId, userId, data) => api.patch(`/customers/${customerId}/users/${userId}`, data),
    deleteVehicleUser: (customerId, userId) => api.delete(`/customers/${customerId}/users/${userId}`),
    createMaintenanceManager: (customerId, data) => api.post(`/customers/${customerId}/maintenance-managers`, data),
    deleteMaintenanceManager: (customerId, userId) => api.delete(`/customers/${customerId}/maintenance-managers/${userId}`),
    updateMaintenanceManager: (customerId, userId, data) => 
api.put(`/customers/${customerId}/maintenance-managers/${userId}`, data),
    bulkUpdateVehicleUsers: (customerId, updates) => api.patch(`/customers/${customerId}/users/bulk`, { updates }),
    bulkDeleteVehicleUsers: (customerId, userIds) => api.delete(`/customers/${customerId}/users/bulk`, { data: { userIds } }),

    // ---- Leave entries ----
    listLeaves: (customerId) => api.get('/leaves', { params: customerId ? { customerId } : {} }),
    createLeave: (data) => api.post('/leaves', data),
    updateLeave: (leaveId, data) => api.patch(`/leaves/${leaveId}`, data),
    deleteLeave: (leaveId) => api.delete(`/leaves/${leaveId}`),

    // ---- Vehicle expenses ----
    listVehicleExpenses: (params = {}) => api.get('/vehicle-expenses', { params }),
    // `files` (optional receipt photos) switches the request to multipart; JSON otherwise.
    createVehicleExpense: (data, files) => (files?.length
      ? api.post('/vehicle-expenses', buildFormData(data, files), multipart)
      : api.post('/vehicle-expenses', data)),
    updateVehicleExpense: (expenseId, data, files) => (files?.length
      ? api.patch(`/vehicle-expenses/${expenseId}`, buildFormData(data, files), multipart)
      : api.patch(`/vehicle-expenses/${expenseId}`, data)),
    deleteVehicleExpense: (expenseId) => api.delete(`/vehicle-expenses/${expenseId}`),

    // ---- Monthly diesel verification ----
    listDieselVerifications: (params) => api.get('/diesel-verifications', { params }),
    createDieselVerification: (data, file) =>
      api.post('/diesel-verifications', buildFormData(data, file, 'file'), multipart),
    downloadDieselVerificationFile: (verificationId) =>
      api.get(`/diesel-verifications/${verificationId}/file`, { responseType: 'blob' }),
    deleteDieselVerification: (verificationId) => api.delete(`/diesel-verifications/${verificationId}`),

    // ---- Monthly driver advance verification ----
    listAdvanceVerifications: (params) => api.get('/advance-verifications', { params }),
    createAdvanceVerification: (data, file) =>
      api.post('/advance-verifications', buildFormData(data, file, 'file'), multipart),
    downloadAdvanceVerificationFile: (verificationId) =>
      api.get(`/advance-verifications/${verificationId}/file`, { responseType: 'blob' }),
    deleteAdvanceVerification: (verificationId) => api.delete(`/advance-verifications/${verificationId}`),

    // ---- Vehicle documents (RC, permits, insurance, etc.) ----
    listVehicleDocuments: (params) => api.get('/vehicle-documents', { params }),
    createVehicleDocument: (data, file) =>
      api.post('/vehicle-documents', buildFormData(data, file, 'file'), multipart),
    downloadVehicleDocumentFile: (documentId) =>
      api.get(`/vehicle-documents/${documentId}/file`, { responseType: 'blob' }),
    deleteVehicleDocument: (documentId) => api.delete(`/vehicle-documents/${documentId}`),

    // ---- Toll charge statement calculation ----
    listTollChargeUploads: (params) => api.get('/toll-charge-calculations', { params }),
    createTollChargeUpload: (data, file) =>
      api.post('/toll-charge-calculations', buildFormData(data, file, 'file'), multipart),
    downloadTollChargeUploadFile: (verificationId) =>
      api.get(`/toll-charge-calculations/${verificationId}/file`, { responseType: 'blob' }),
    deleteTollChargeUpload: (verificationId) => api.delete(`/toll-charge-calculations/${verificationId}`),

    // ---- Customer-level toll route files (stored only) ----
    listTollRouteFiles: (params) => api.get('/toll-routes', { params }),
    listParsedTollRoutes: (params) => api.get('/toll-routes/parsed', { params }),
    createTollRouteFile: (data, file) =>
      api.post('/toll-routes', buildFormData(data, file, 'file'), multipart),
    downloadTollRouteFile: (fileId) =>
      api.get(`/toll-routes/${fileId}/file`, { responseType: 'blob' }),
    deleteTollRouteFile: (fileId) => api.delete(`/toll-routes/${fileId}`),

    // Monthly PDFs are stored as private, customer-scoped verification archives.
    listVerificationArchives: (params) => api.get('/verification-archives', { params }),
    generateVerificationArchive: (data) =>
      api.post('/verification-archives', data, { responseType: 'blob' }),
    downloadVerificationArchiveFile: (archiveId) =>
      api.get(`/verification-archives/${archiveId}/file`, { responseType: 'blob' }),
  };
}
