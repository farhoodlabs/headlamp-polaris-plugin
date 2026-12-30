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
import { Translate, usePolarisTranslation } from '../api/i18n';
import { CheckFailure } from '../api/polaris';
import { KubeObject } from './common';

interface ExemptionManagerProps {
  resource: KubeObject;
  /** Failed checks that can be exempted */
  failures: CheckFailure[];
}

function getLabel({ checkId }: Exemption, t: Translate): string {
  return checkId === null ? t('All checks') : getCheckName(checkId, t);
}

function AddExemptionsDialog(props: {
  failures: CheckFailure[];
  onClose: () => void;
  onApply: (annotations: string[]) => void;
}) {
  const t = usePolarisTranslation();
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
    <Dialog open onClose={onClose} title={t('Add Exemptions')}>
      <DialogContent>
        <Alert severity="info" sx={{ mb: 2 }}>
          {t(
            'Adds an annotation to this resource. If Flux, Argo CD or similar manages it, add the annotation in Git instead, or it may be removed again.'
          )}
        </Alert>
        <FormGroup>
          <FormControlLabel
            control={
              <Checkbox checked={exemptAll} onChange={e => setExemptAll(e.target.checked)} />
            }
            label={t('Exempt from all checks')}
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
              label={getCheckName(checkId, t)}
            />
          ))}
        </FormGroup>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('Cancel')}</Button>
        <Button
          variant="contained"
          disabled={!exemptAll && active.length === 0}
          onClick={() => onApply(exemptAll ? [EXEMPT_ALL] : active.map(getExemptionAnnotation))}
        >
          {t('Apply')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Lists, adds and removes the Polaris exemption annotations of a workload. */
export default function ExemptionManager({ resource, failures }: ExemptionManagerProps) {
  const t = usePolarisTranslation();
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
      setFeedback({ ok: true, message: done });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      setFeedback({
        ok: false,
        message: t('Could not change the exemptions: {{reason}}', { reason }),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionBox title={t('Exemptions')} headerProps={{ headerStyle: 'subsection' }}>
      {feedback && (
        <Alert severity={feedback.ok ? 'success' : 'error'} sx={{ mb: 2 }}>
          {feedback.message}
        </Alert>
      )}

      <SimpleTable
        columns={[
          { label: t('Exempt from'), getter: (e: Exemption) => getLabel(e, t) },
          { label: t('Annotation'), getter: (e: Exemption) => <code>{e.annotation}</code> },
          {
            label: t('Actions'),
            getter: (e: Exemption) => (
              <AuthVisible item={resource} authVerb="patch">
                <ConfirmButton
                  size="small"
                  disabled={saving}
                  ariaLabel={t('Remove exemption: {{check}}', { check: getLabel(e, t) })}
                  confirmTitle={t('Remove exemption')}
                  confirmDescription={t(
                    'Remove the annotation {{annotation}} from this {{kind}}? Other exemptions may still apply.',
                    { annotation: e.annotation, kind: resource.kind }
                  )}
                  onConfirm={() =>
                    patchAnnotations(
                      { [e.annotation]: null },
                      t('Exemption removed. Results change after the next Polaris audit.')
                    )
                  }
                >
                  {t('Remove')}
                </ConfirmButton>
              </AuthVisible>
            ),
          },
        ]}
        data={exemptions}
        emptyMessage={t('No exemptions configured')}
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
            {saving ? t('Saving…') : t('Add Exemption')}
          </Button>
          {dialogOpen && (
            <AddExemptionsDialog
              failures={available}
              onClose={() => setDialogOpen(false)}
              onApply={annotations => {
                setDialogOpen(false);
                patchAnnotations(
                  Object.fromEntries(annotations.map(a => [a, 'true'])),
                  t('Exemption added. Results change after the next Polaris audit.')
                );
              }}
            />
          )}
        </AuthVisible>
      )}
    </SectionBox>
  );
}
