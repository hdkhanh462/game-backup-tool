import { Button } from '@renderer/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog';
import { Field, FieldContent, FieldLabel } from '@renderer/components/ui/field';
import { Spinner } from '@renderer/components/ui/spinner';
import { Switch } from '@renderer/components/ui/switch';
import { toast } from '@renderer/components/ui/toast';
import { useBackup } from '@renderer/features/backup/hooks/useBackup';
import { useSettings } from '@renderer/features/settings/hooks/useSettings';
import { formatBytes } from '@renderer/lib/format';
import { useDialogStore } from '@renderer/store/useDialogStore';
import { defaultRestoreSourceIds } from '@shared/gameSources';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export function RestoreConfirmDialog(): React.JSX.Element {
  const { t } = useTranslation(['common', 'backup']);
  const { open, game, version } = useDialogStore((state) => state.restoreConfirmDialog);
  const closeRestoreConfirmDialog = useDialogStore((state) => state.closeRestoreConfirmDialog);
  const { settings } = useSettings();
  const { restoreVersion, isRestorePending } = useBackup(game?.id ?? '');
  const [safetyBackup, setSafetyBackup] = useState(settings.safetyBackupBeforeRestore);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setSafetyBackup(settings.safetyBackupBeforeRestore);
    if (!game || !version) return;
    const defaults = defaultRestoreSourceIds(game, version.sources);
    // Nothing enabled in this version (e.g. it only holds a disabled mods folder): offer everything that can be restored.
    setSelected(new Set(defaults.length > 0 ? defaults : version.sources.filter((s) => game.sources.some((g) => g.id === s.id)).map((s) => s.id)));
  }, [open, game, version, settings.safetyBackupBeforeRestore]);

  const toggleSource = (id: string, on: boolean): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleConfirm = (): void => {
    if (!game || !version) return;
    restoreVersion(
      version.id,
      { safetyBackup, deleteExtraneous: true, sourceIds: [...selected] },
      {
        onSuccess: () => toast.add({ title: t('backup:restoreConfirm.restoredToast', { name: game.name, version: version.name }), type: 'success' }),
        onError: (error) => toast.add({ title: t('backup:restoreConfirm.restoreFailedToast'), description: String(error), type: 'error' }),
      },
    );
    closeRestoreConfirmDialog();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeRestoreConfirmDialog()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('backup:restoreConfirm.title', { name: game?.name })}</DialogTitle>
          <DialogDescription>{t('backup:restoreConfirm.description', { date: version && new Date(version.createdAt).toLocaleString() })}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{t('backup:restoreConfirm.foldersLabel')}</p>
          {version?.sources.map((source) => {
            const configured = game?.sources.find((s) => s.id === source.id);
            return (
              <Field key={source.id} orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor={`restore-source-${source.id}`}>{configured?.label ?? source.label}</FieldLabel>
                  <p className="text-xs wrap-anywhere text-muted-foreground">
                    {configured ? t('backup:restoreConfirm.sourceSummary', { fileCount: source.fileCount, size: formatBytes(source.totalBytes), path: configured.localPath }) : t('backup:restoreConfirm.sourceNotConfigured')}
                  </p>
                </FieldContent>
                <Switch id={`restore-source-${source.id}`} disabled={!configured} checked={selected.has(source.id)} onCheckedChange={(on) => toggleSource(source.id, on)} />
              </Field>
            );
          })}
        </div>

        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="safety-backup">{t('backup:restoreConfirm.safetyBackupLabel')}</FieldLabel>
          </FieldContent>
          <Switch id="safety-backup" checked={safetyBackup} onCheckedChange={setSafetyBackup} />
        </Field>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => closeRestoreConfirmDialog()}>
            {t('actions.cancel')}
          </Button>
          <Button type="button" variant="destructive" disabled={isRestorePending || selected.size === 0} onClick={handleConfirm}>
            {isRestorePending && <Spinner data-icon="inline-start" />}
            {t('actions.restore')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
