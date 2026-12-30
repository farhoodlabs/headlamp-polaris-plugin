import { K8s } from '@kinvolk/headlamp-plugin/lib';
import { NameValueTable, SectionBox } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import React from 'react';
import { AuditFailure, fetchAudit } from '../api/auditStore';
import { usePolarisTranslation } from '../api/i18n';
import {
  DEFAULT_DASHBOARD_URL,
  INTERVAL_OPTIONS,
  isFullUrl,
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
  const t = usePolarisTranslation();
  const settings = resolveSettings(data);
  // The text as typed, which may not be a usable address yet.
  const url = data?.dashboardUrl ?? settings.dashboardUrl;
  const isUrlValid = url.trim() === '' || isValidDashboardUrl(url.trim());

  // The settings page is outside any cluster, so the test has to ask for one.
  const clusters = Object.keys(K8s.useClustersConf() ?? {});
  const [chosenCluster, setChosenCluster] = React.useState('');
  const external = isFullUrl(settings.dashboardUrl);
  const selected = external ? settings.dashboardCluster : chosenCluster;
  const cluster =
    selected && clusters.includes(selected) ? selected : external ? '' : clusters[0] ?? '';
  const [testing, setTesting] = React.useState(false);
  const [result, setResult] = React.useState<{ ok: boolean; message: string } | null>(null);

  const generation = React.useRef(0);
  React.useEffect(() => {
    generation.current++;
    setResult(null);
    setTesting(false);
  }, [url, cluster]);

  function change(values: Settings) {
    setResult(null);
    onDataChange?.({ ...data, ...values });
  }

  async function testConnection() {
    const current = ++generation.current;
    setTesting(true);
    setResult(null);
    try {
      const audit = await fetchAudit({ cluster, dashboardUrl: settings.dashboardUrl });
      if (current !== generation.current) return;
      const time = new Date(audit.AuditTime).toLocaleString();
      const target = external ? new URL(settings.dashboardUrl).origin : cluster;
      setResult({
        ok: true,
        message: t('Connected to {{target}}. Last audit: {{time}}', { target, time }),
      });
    } catch (error: unknown) {
      if (current === generation.current)
        setResult({
          ok: false,
          message: error instanceof AuditFailure ? error.describe(t) : String(error),
        });
    } finally {
      if (current === generation.current) setTesting(false);
    }
  }

  return (
    <SectionBox title={t('Polaris Settings')}>
      <NameValueTable
        rows={[
          {
            name: t('Refresh Interval'),
            value: (
              <TextField
                select
                size="small"
                value={settings.refreshInterval}
                onChange={e => change({ refreshInterval: Number(e.target.value) })}
                inputProps={{ 'aria-label': t('Refresh Interval') }}
              >
                {INTERVAL_OPTIONS.map(({ label, value }) => (
                  <MenuItem key={value} value={value}>
                    {label(t)}
                  </MenuItem>
                ))}
              </TextField>
            ),
          },
          {
            name: t('Dashboard URL'),
            value: (
              <TextField
                fullWidth
                size="small"
                value={url}
                onChange={e =>
                  change({ dashboardUrl: e.target.value, dashboardCluster: undefined })
                }
                placeholder={DEFAULT_DASHBOARD_URL}
                error={!isUrlValid}
                helperText={
                  isUrlValid
                    ? t(
                        'A service proxy path, or a full URL such as https://polaris.example.com. Leave empty for the default.'
                      )
                    : t(
                        'Enter a path starting with / or an HTTP(S) URL without credentials, a query or a fragment. Invalid values use the default proxy.'
                      )
                }
                inputProps={{ 'aria-label': t('Dashboard URL') }}
              />
            ),
          },
          {
            name: external ? t('Dashboard cluster') : t('Connection Test'),
            value: (
              <>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  {(external || clusters.length > 1) && (
                    <TextField
                      select
                      size="small"
                      value={cluster}
                      onChange={e =>
                        external
                          ? change({ dashboardUrl: url, dashboardCluster: e.target.value })
                          : setChosenCluster(e.target.value)
                      }
                      helperText={
                        external
                          ? t(
                              'Choose the cluster this dashboard reports on. All other clusters use the default service proxy.'
                            )
                          : undefined
                      }
                      inputProps={{
                        'aria-label': external ? t('Dashboard cluster') : t('Cluster to test'),
                      }}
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
                    {testing ? t('Testing…') : t('Test Connection')}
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
