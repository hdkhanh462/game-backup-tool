import { Badge } from '@renderer/components/ui/badge';
import { Button } from '@renderer/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu';
import { Progress } from '@renderer/components/ui/progress';
import { Spinner } from '@renderer/components/ui/spinner';
import { toast } from '@renderer/components/ui/toast';
import { useAuthStatus } from '@renderer/features/auth/hooks/useAuthStatus';
import { useBackup } from '@renderer/features/backup/hooks/useBackup';
import { backupVersionsQueries } from '@renderer/features/backup/queries';
import { useGames } from '@renderer/features/games/hooks/useGames';
import type { GameCardProps } from '@renderer/features/games/types';
import { useSettings } from '@renderer/features/settings/hooks/useSettings';
import { api } from '@renderer/lib/api';
import { formatBytes } from '@renderer/lib/format';
import { queryClient } from '@renderer/lib/queryClient';
import { useDialogStore } from '@renderer/store/useDialogStore';
import { defaultRestoreSourceIds } from '@shared/gameSources';
import type { Game, GameSource } from '@shared/types';
import type { TFunction } from 'i18next';
import { CloudIcon, DownloadIcon, FolderOpenIcon, HardDriveIcon, HistoryIcon, MoreVerticalIcon, PencilIcon, TrashIcon, UploadIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Folder lines a card may show, including the "+N more" line, so a game with many folders doesn't stretch its row. */
const MAX_SOURCE_LINES = 3;

function statusBadge(game: Game, t: TFunction): React.JSX.Element {
  if (game.lastBackupStatus === 'success') {
    return <Badge variant="secondary">{t('games:card.statusBackedUp')}</Badge>;
  }
  if (game.lastBackupStatus === 'failed') {
    return <Badge variant="destructive">{t('games:card.statusFailed')}</Badge>;
  }
  return <Badge variant="outline">{t('games:card.statusNever')}</Badge>;
}

function phaseLabel(operationType: 'backup' | 'restore', phase: string, t: TFunction): string {
  if (phase === 'safetyBackup') return t('games:card.phaseBackingUpCurrent');
  if (operationType === 'restore') return t('games:card.phaseRestoring');
  return t('games:card.phaseBackingUp');
}

export function GameCard({ game }: GameCardProps): React.JSX.Element {
  const { t } = useTranslation(['common', 'games']);
  const { removeGame, isRemoving } = useGames();
  const { settings } = useSettings();
  const { status } = useAuthStatus();
  const isDriveConnected = status.state === 'connected';
  const openEditGame = useDialogStore((state) => state.openEditGame);
  const openBackupHistoryDialog = useDialogStore((state) => state.openBackupHistoryDialog);
  const openRestoreConfirmDialog = useDialogStore((state) => state.openRestoreConfirmDialog);
  const { operation, isBusy, runBackup, restoreVersion } = useBackup(game.id);
  const [isCheckingRestore, setIsCheckingRestore] = useState(false);

  const handleBackup = (sourceIds?: string[]): void => {
    runBackup(
      {
        onSuccess: () => toast.add({ title: t('games:card.backedUpToast', { name: game.name }), type: 'success' }),
        onError: (error) => toast.add({ title: t('games:card.backupFailedToast'), description: String(error), type: 'error' }),
      },
      sourceIds ? { sourceIds } : undefined,
    );
  };

  const disabledSources = game.sources.filter((s) => !s.enabled);
  const visibleSources = game.sources.length > MAX_SOURCE_LINES ? game.sources.slice(0, MAX_SOURCE_LINES - 1) : game.sources;
  const hiddenSources = game.sources.slice(visibleSources.length);

  const sourceText = (source: GameSource): string =>
    game.sources.length > 1 ? t('games:card.localWithLabel', { label: source.label, path: source.localPath }) : t('games:card.local', { path: source.localPath });

  const handleRestoreClick = async (): Promise<void> => {
    setIsCheckingRestore(true);
    try {
      const versions = await queryClient.ensureQueryData(backupVersionsQueries.byGame(game.id, true));
      if (versions.length === 0) {
        toast.add({ title: t('games:card.noBackupsYet'), type: 'info' });
        return;
      }
      // The newest version that actually contains an enabled source (a mods-only backup shouldn't be what a plain restore picks).
      const withDefaults = versions.find((v) => defaultRestoreSourceIds(game, v.sources).length > 0);
      const latest = withDefaults ?? versions[0];
      if (!settings.confirmBeforeOverwrite && withDefaults) {
        restoreVersion(
          latest.id,
          { safetyBackup: settings.safetyBackupBeforeRestore, deleteExtraneous: true, sourceIds: defaultRestoreSourceIds(game, latest.sources) },
          {
            onSuccess: () => toast.add({ title: t('games:card.restoredToast', { name: game.name }), type: 'success' }),
            onError: (error) => toast.add({ title: t('games:card.restoreFailedToast'), description: String(error), type: 'error' }),
          },
        );
        return;
      }
      openRestoreConfirmDialog(game, latest);
    } finally {
      setIsCheckingRestore(false);
    }
  };

  const handleRemove = (): void => {
    removeGame(game.id, {
      onSuccess: () => toast.add({ title: t('games:card.removedToast', { name: game.name }), type: 'info' }),
      onError: (error) => toast.add({ title: t('games:card.removeFailedToast'), description: String(error), type: 'error' }),
    });
  };

  const progress = operation?.progress;
  const isPreTransfer = progress?.phase === 'scanning' || progress?.phase === 'diffing';
  const progressPercent = progress && !isPreTransfer && progress.bytesTotal > 0 ? Math.min(100, Math.round((progress.bytesDone / progress.bytesTotal) * 100)) : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{game.name}</CardTitle>
        <CardDescription>{statusBadge(game, t)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 text-sm text-muted-foreground">
        {visibleSources.map((source) => {
          const text = sourceText(source);
          return (
            <p key={source.id} className={`flex items-center gap-1.5 truncate ${source.enabled ? '' : 'opacity-60'}`} title={text}>
              <HardDriveIcon className="size-3.5 shrink-0" />
              <span className="truncate">{text}</span>
            </p>
          );
        })}
        {hiddenSources.length > 0 && (
          <p className="flex items-center gap-1.5 truncate" title={hiddenSources.map(sourceText).join('\n')}>
            <FolderOpenIcon className="size-3.5 shrink-0" />
            <span className="truncate">{t('games:card.moreFolders', { hidden: hiddenSources.length })}</span>
          </p>
        )}
        <p className="flex items-center gap-1.5 truncate" title={t('games:card.drive', { path: game.driveFolderPath ?? t('games:card.driveNotSet') })}>
          <CloudIcon className="size-3.5 shrink-0" />
          <span className="truncate">{t('games:card.drive', { path: game.driveFolderPath ?? t('games:card.driveNotSet') })}</span>
        </p>
      </CardContent>
      {isBusy && operation && (
        <CardContent className="flex flex-col gap-1 pt-0">
          <Progress value={progressPercent} />
          <p className="text-xs text-muted-foreground">
            {phaseLabel(operation.type, progress?.phase ?? '', t)}
            {progress
              ? `… ${t('games:card.progressSummary', { filesDone: progress.filesDone, filesTotal: progress.filesTotal, bytesDone: formatBytes(progress.bytesDone), bytesTotal: formatBytes(progress.bytesTotal) })}`
              : '…'}
          </p>
        </CardContent>
      )}
      <CardFooter className="mt-auto flex flex-wrap gap-2">
        <Button size="sm" disabled={isBusy || !isDriveConnected} onClick={() => handleBackup()}>
          <UploadIcon data-icon="inline-start" />
          {t('actions.backup')}
        </Button>
        <Button size="sm" variant="outline" disabled={isBusy || isCheckingRestore || !isDriveConnected} onClick={handleRestoreClick}>
          {isCheckingRestore ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
          {t('actions.restore')}
        </Button>
        <Button size="sm" variant="outline" disabled={isBusy || !isDriveConnected} onClick={() => openBackupHistoryDialog(game)}>
          <HistoryIcon data-icon="inline-start" />
          {t('actions.history')}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="icon" variant="ghost" className="ml-auto" />}>
            <MoreVerticalIcon />
            <span className="sr-only">{t('actions.moreActions')}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-48">
            {game.sources.map((source: GameSource) => (
              <DropdownMenuItem key={source.id} onClick={() => api.system.openPath(source.localPath)}>
                <FolderOpenIcon data-icon="inline-start" />
                {game.sources.length > 1 ? t('actions.openFolderNamed', { label: source.label }) : t('actions.openSaveFolder')}
              </DropdownMenuItem>
            ))}
            {disabledSources.map((source) => (
              <DropdownMenuItem key={`backup-${source.id}`} disabled={isBusy || !isDriveConnected} onClick={() => handleBackup([source.id])}>
                <UploadIcon data-icon="inline-start" />
                {t('actions.backupSource', { label: source.label })}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem disabled={isBusy || isRemoving} onClick={() => openEditGame(game)}>
              <PencilIcon data-icon="inline-start" />
              {t('actions.edit')}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" disabled={isBusy || isRemoving} onClick={handleRemove}>
              {isRemoving ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
              {t('actions.remove')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </CardFooter>
    </Card>
  );
}
