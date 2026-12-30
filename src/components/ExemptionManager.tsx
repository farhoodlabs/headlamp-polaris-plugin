import {
  AuthVisible,
  ConfirmButton,
  Dialog,
  SectionBox,
  SimpleTable,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import React from 'react';
import { getCheckName } from '../api/checkNames';
import { EXEMPT_ALL, Exemption, getExemptionAnnotation, getExemptions } from '../api/exemptions';
import { CheckFailure } from '../api/polaris';
import { KubeObject } from './common';

interface ExemptionManagerProps {
  resource: KubeObject;
  /** Failed checks that can be exempted */
  failures: CheckFailure[];
}

function getLabel({ checkId }: Exemption): string {
  return checkId === null ? 'All checks' : getCheckName(checkId);
}

function AddExemptionsDialog(props: {
  failures: CheckFailure[];
  onClose: () => void;
  onApply: (annotations: string[]) => void;
}) {
  const { failures, onClose, onApply } = props;
  const [exemptAll, setExemptAll] = React.useState(false);
  const [selected, setSelected] = React.useState<string[]>([]);

  const active = selected.filter(id => failures.some(f => f.checkId === id));

  function toggle(checkId: string) {
    setSelected(ids =>
      ids.includes(checkId) ? ids.filter(id => id !== checkId) : [...ids, checkId]
    );
  }

  return (
    <Dialog open onClose={onClose} title="Add Exemptions">
      <DialogContent>
        <Alert severity="info" sx={{ mb: 2 }}>
          Adds an annotation to this resource. If Flux, Argo CD or similar manages it, add the
          annotation in Git instead, or it may be removed again.
        </Alert>
        <FormGroup>
          <FormControlLabel
            control={
              <Checkbox checked={exemptAll} onChange={e => setExemptAll(e.target.checked)} />
            }
            label="Exempt from all checks"
          />
          {failures.map(({ checkId }) => (
            <FormControlLabel
              key={checkId}
              disabled={exemptAll}
              control={
                <Checkbox
                  checked={exemptAll || selected.includes(checkId)}
                  onChange={() => toggle(checkId)}
                />
              }
              label={getCheckName(checkId)}
            />
          ))}
        </FormGroup>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!exemptAll && active.length === 0}
          onClick={() => onApply(exemptAll ? [EXEMPT_ALL] : active.map(getExemptionAnnotation))}
        >
          Apply
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Lists, adds and removes the Polaris exemption annotations of a workload. */
export default function ExemptionManager({ resource, failures }: ExemptionManagerProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok: boolean; message: string } | null>(null);
  // Headlamp watches the resource, so this follows every change to the annotations.
  const exemptions = getExemptions(resource.metadata.annotations);

  const covered = new Set(exemptions.map(e => e.checkId));
  const available = covered.has(null) ? [] : failures.filter(f => !covered.has(f.checkId));
  React.useEffect(() => {
    if (!available.length) setDialogOpen(false);
  }, [available.length]);

  if (exemptions.length === 0 && failures.length === 0 && !feedback) return null;

  async function patchAnnotations(annotations: Record<string, string | null>, done: string) {
    setSaving(true);
    setFeedback(null);
    try {
      // null deletes an annotation in a merge patch. The type only allows strings.
      await resource.patch({
        metadata: { annotations: annotations as Record<string, string> },
      });
      setFeedback({ ok: true, message: `${done} Results change after the next Polaris audit.` });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      setFeedback({ ok: false, message: `Could not change the exemptions: ${reason}` });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionBox title="Exemptions" headerProps={{ headerStyle: 'subsection' }}>
      {feedback && (
        <Alert severity={feedback.ok ? 'success' : 'error'} sx={{ mb: 2 }}>
          {feedback.message}
        </Alert>
      )}

      <SimpleTable
        columns={[
          { label: 'Exempt from', getter: getLabel },
          { label: 'Annotation', getter: (e: Exemption) => <code>{e.annotation}</code> },
          {
            label: 'Actions',
            getter: (e: Exemption) => (
              <AuthVisible item={resource} authVerb="patch">
                <ConfirmButton
                  size="small"
                  disabled={saving}
                  ariaLabel={`Remove exemption: ${getLabel(e)}`}
                  confirmTitle="Remove exemption"
                  confirmDescription={`Remove the annotation ${e.annotation} from this ${resource.kind}? Other exemptions may still apply.`}
                  onConfirm={() => patchAnnotations({ [e.annotation]: null }, 'Exemption removed.')}
                >
                  Remove
                </ConfirmButton>
              </AuthVisible>
            ),
          },
        ]}
        data={exemptions}
        emptyMessage="No exemptions configured"
      />

      {available.length > 0 && (
        <AuthVisible item={resource} authVerb="patch">
          <Button
            variant="outlined"
            size="small"
            sx={{ mt: 1 }}
            disabled={saving}
            onClick={() => setDialogOpen(true)}
          >
            {saving ? 'Saving…' : 'Add Exemption'}
          </Button>
          {dialogOpen && (
            <AddExemptionsDialog
              failures={available}
              onClose={() => setDialogOpen(false)}
              onApply={annotations => {
                setDialogOpen(false);
                patchAnnotations(
                  Object.fromEntries(annotations.map(a => [a, 'true'])),
                  'Exemption added.'
                );
              }}
            />
          )}
        </AuthVisible>
      )}
    </SectionBox>
  );
}
