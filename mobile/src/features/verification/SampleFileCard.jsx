import React, { useEffect, useState } from 'react';
import { api, errorMessage } from '../../api';
import { Button, Card, ErrorText, Loading, Muted, Select } from '../../ui';
import { spacing } from '../../theme';
import { downloadStatementFile } from './statementFiles';

// Lists the sample Excel files uploaded on the web and lets the customer download one.
export default function SampleFileCard() {
  const [samples, setSamples] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.getMeta()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.data?.verificationSamples) ? res.data.verificationSamples : [];
        setSamples(list);
        setSelectedId(String(list[0]?.id || ''));
      })
      .catch((err) => { if (active) setError(errorMessage(err, 'Failed to load sample files.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const selected = samples.find((sample) => String(sample.id) === selectedId);

  async function download() {
    if (!selected) return;
    setDownloading(true);
    setError('');
    try {
      await downloadStatementFile({
        path: `/meta/verification-sample/${selected.id}`,
        fileName: selected.originalName,
        failureMessage: 'Failed to download the sample Excel file.',
      });
    } catch (err) {
      setError(errorMessage(err, 'Failed to download the sample Excel file.'));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Card title="Uploaded sample file">
      {loading ? <Loading text="Loading sample files..." /> : samples.length === 0 ? (
        <Muted>No custom sample Excel files have been uploaded.</Muted>
      ) : (
        <>
          <Select
            label="Uploaded sample file"
            value={selectedId}
            options={samples.map((sample) => ({ value: String(sample.id), label: sample.originalName }))}
            onChange={(value) => { setSelectedId(value); setError(''); }}
            placeholder="Select a sample file"
            dropdown
          />
          <Button
            title={downloading ? 'Downloading...' : 'Download ↓'}
            variant="secondary"
            onPress={download}
            loading={downloading}
            disabled={!selected || downloading}
            style={{ marginTop: spacing.sm }}
          />
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
