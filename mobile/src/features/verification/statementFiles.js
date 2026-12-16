import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { api } from '../../api';
import * as session from '../../session';

export const STATEMENT_FILE_TYPES = [
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
];

export function statementMimeType(name, mimeType) {
  if (mimeType) return mimeType;
  const extension = String(name || '').split('.').pop().toLowerCase();
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'xls') return 'application/vnd.ms-excel';
  if (extension === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (extension === 'csv') return 'text/csv';
  return 'application/octet-stream';
}

// Downloads a file from the API with the session token, then opens the share sheet (native) or saves it (web).
export async function downloadStatementFile({ path, fileName, failureMessage }) {
  if (Platform.OS === 'web') {
    const response = await api.http.get(path, { responseType: 'blob' });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  if (!FileSystem.cacheDirectory) throw new Error('File downloads are unavailable on this device.');
  const { token } = await session.getSession();
  if (!token) throw new Error('Your session has expired. Sign in again to download this file.');
  const safeName = String(fileName || 'statement').replace(/[\\/:*?"<>|]/g, '_');
  const localUri = `${FileSystem.cacheDirectory}${Date.now()}-${safeName}`;
  const response = await FileSystem.downloadAsync(
    api.http.getUri({ url: path }),
    localUri,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (response.status < 200 || response.status >= 300) throw new Error(failureMessage);
  if (!await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
  await Sharing.shareAsync(response.uri, {
    mimeType: statementMimeType(fileName),
    dialogTitle: fileName,
  });
}
