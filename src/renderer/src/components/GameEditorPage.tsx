import { GameForm } from '@renderer/components/GameForm';
import { Button } from '@renderer/components/ui/button';
import { toast } from '@renderer/components/ui/toast';
import { useAuthStatus } from '@renderer/features/auth/hooks/useAuthStatus';
import { useGames } from '@renderer/features/games/hooks/useGames';
import type { GameFormValues } from '@renderer/features/games/types';
import { useDialogStore } from '@renderer/store/useDialogStore';
import type { Game } from '@shared/types';
import { ArrowLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function GameEditorPage({ game }: { game: Game | null }): React.JSX.Element {
  const { t } = useTranslation(['common', 'games']);
  const closeGameEditor = useDialogStore((state) => state.closeGameEditor);
  const { status } = useAuthStatus();
  const { addGame, updateGame, isAdding, isUpdating } = useGames();

  const handleSubmit = (values: GameFormValues): void => {
    const onSuccess = (): void => {
      toast.add({ title: t(game ? 'games:form.updatedToast' : 'games:form.addedToast', { name: values.name }), type: 'success' });
      closeGameEditor();
    };
    const onError = (error: Error): void => {
      toast.add({ title: t(game ? 'games:form.updateFailedToast' : 'games:form.addFailedToast'), description: String(error), type: 'error' });
    };

    if (game) {
      updateGame({ id: game.id, patch: values }, { onSuccess, onError });
    } else {
      addGame(values, { onSuccess, onError });
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="icon" onClick={closeGameEditor}>
          <ArrowLeftIcon />
          <span className="sr-only">{t('actions.back')}</span>
        </Button>
        <h2 className="text-lg font-semibold">{game ? t('actions.editGame') : t('actions.addGame')}</h2>
      </div>

      <GameForm
        key={game?.id ?? 'new'}
        defaultValues={game ? { name: game.name, sources: game.sources, driveFolderId: game.driveFolderId, driveFolderPath: game.driveFolderPath } : undefined}
        isConnected={status.state === 'connected'}
        isPending={isAdding || isUpdating}
        rootFolderId={status.rootFolderId}
        rootFolderPath={status.rootFolderPath}
        onSubmit={handleSubmit}
        onCancel={closeGameEditor}
      />
    </div>
  );
}
