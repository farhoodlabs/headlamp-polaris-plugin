import { Icon } from '@iconify/react';
import { Router, Utils } from '@kinvolk/headlamp-plugin/lib';
import Chip from '@mui/material/Chip';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { getClusterScore, getScoreStatus, hasCoverage } from '../api/polaris';
import { usePolarisDataContext } from '../api/PolarisDataContext';

/** Score of the current cluster in the app bar. Hidden without a cluster or an audit. */
export default function AppBarScoreBadge() {
  const { cluster, data, error } = usePolarisDataContext();
  const history = useHistory();
  const score = React.useMemo(
    () => (data && hasCoverage(data) ? getClusterScore(data) : null),
    [data]
  );

  if (!cluster || !data || error || score === null) return null;

  return (
    <Chip
      clickable
      title={`Audited ${Utils.localeDate(data.AuditTime)}`}
      size="small"
      color={getScoreStatus(score)}
      icon={<Icon icon="mdi:shield-check" />}
      label={`Polaris: ${score}%`}
      onClick={() => history.push(Router.createRouteURL('polaris', { cluster }))}
      sx={{ mr: 1 }}
    />
  );
}
