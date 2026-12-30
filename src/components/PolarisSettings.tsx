import { K8s } from '@kinvolk/headlamp-plugin/lib';
import { NameValueTable, SectionBox } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import React from 'react';
import { fetchAudit } from '../api/auditStore';
import {
  DEFAULT_DASHBOARD_URL,
  INTERVAL_OPTIONS,
  isValidDashboardUrl,
  PolarisSettings as Settings,
  resolveSettings,
} from '../api/settings';

interface PolarisSettingsProps {
  /** Values on the form. Headlamp stores them when the user presses Save. */
  data?: Settings;
  onDataChange?: (data: Settings) => void;
}

export default function PolarisSettings({ data, onDataChange }: PolarisSettingsProps) {
  const settings = resolveSettings(data);
  // The text as typed, which may not be a usable address yet.
  const url = data?.dashboardUrl ?? settings.dashboardUrl;
  const isUrlValid = url.trim() === '' || isValidDashboardUrl(url.trim());

  // The settings page is outside any cluster, so the test has to ask for one.
  const clusters = Object.keys(K8s.useClustersConf() ?? {});
  const [chosenCluster, setChosenCluster] = React.useState('');
  const cluster = clusters.includes(chosenCluster) ? chosenCluster : clusters[0] ?? '';
  const [testing, setTesting] = React.useState(false);
  const [result, setResult] = React.useState<{ ok: boolean; message: string } | null>(null);

  function change(values: Settings) {
    setResult(null);
    onDataChange?.({ ...data, ...values });
  }

  async function testConnection() {
    setTesting(true);
    setResult(null);
    try {
      const audit = await fetchAudit({ cluster, dashboardUrl: settings.dashboardUrl });
      const time = new Date(audit.AuditTime).toLocaleString();
      setResult({ ok: true, message: `Connected to ${cluster}. Last audit: ${time}` });
    } catch (error: unknown) {
      setResult({ ok: false, message: error instanceof Error ? error.message : String(error) });
    } finally {
      setTesting(false);
    }
  }

  return (
    <SectionBox title="Polaris Settings">
      <NameValueTable
        rows={[
          {
            name: 'Refresh Interval',
            value: (
              <TextField
                select
                size="small"
                value={settings.refreshInterval}
                onChange={e => change({ refreshInterval: Number(e.target.value) })}
                inputProps={{ 'aria-label': 'Refresh Interval' }}
              >
                {INTERVAL_OPTIONS.map(({ label, value }) => (
                  <MenuItem key={value} value={value}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
            ),
          },
          {
            name: 'Dashboard URL',
            value: (
              <TextField
                fullWidth
                size="small"
                value={url}
                onChange={e => change({ dashboardUrl: e.target.value })}
                placeholder={DEFAULT_DASHBOARD_URL}
                error={!isUrlValid}
                helperText={
                  isUrlValid
                    ? 'A service proxy path, or a full URL such as https://polaris.example.com. Leave empty for the default.'
                    : 'Enter a path that starts with / or a full http(s) URL. Until then, the default is used.'
                }
                inputProps={{ 'aria-label': 'Dashboard URL' }}
              />
            ),
          },
          {
            name: 'Connection Test',
            value: (
              <>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  {clusters.length > 1 && (
                    <TextField
                      select
                      size="small"
                      value={cluster}
                      onChange={e => setChosenCluster(e.target.value)}
                      inputProps={{ 'aria-label': 'Cluster to test' }}
                    >
                      {clusters.map(name => (
                        <MenuItem key={name} value={name}>
                          {name}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                  <Button
                    variant="contained"
                    onClick={testConnection}
                    disabled={testing || !cluster || !isUrlValid}
                  >
                    {testing ? 'Testing…' : 'Test Connection'}
                  </Button>
                </Box>
                {result && (
                  <Alert severity={result.ok ? 'success' : 'error'} sx={{ mt: 1 }}>
                    {result.message}
                  </Alert>
                )}
              </>
            ),
          },
        ]}
      />
    </SectionBox>
  );
}
