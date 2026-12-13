import { queryClient } from '@renderer/lib/queryClient';
import type { Game, GameInput } from '@shared/types';
import type { UseMutationOptions } from '@tanstack/react-query';

import { gamesApi } from './api';
import { gamesKeys } from './queries';
import type { UpdateGameInput } from './types';

/** Keeps the cached list in the same order the main process returns it: most recently updated first. */
function sortByUpdated(games: Game[]): Game[] {
  return [...games].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export const gamesMutations = {
  add: (): UseMutationOptions<Game, Error, GameInput> => ({
    mutationFn: (input) => gamesApi.add(input),
    onSuccess: (game) => {
      queryClient.setQueryData<Game[]>(gamesKeys.all, (prev) => sortByUpdated([...(prev ?? []), game]));
      queryClient.invalidateQueries({ queryKey: gamesKeys.importCandidates });
    },
  }),
  import: (): UseMutationOptions<Game, Error, GameInput> => ({
    mutationFn: (input) => gamesApi.import(input),
    onSuccess: (game) => {
      queryClient.setQueryData<Game[]>(gamesKeys.all, (prev) => sortByUpdated([...(prev ?? []), game]));
      queryClient.invalidateQueries({ queryKey: gamesKeys.importCandidates });
    },
  }),
  update: (): UseMutationOptions<Game, Error, UpdateGameInput> => ({
    mutationFn: ({ id, patch }) => gamesApi.update(id, patch),
    onSuccess: (updated) => {
      queryClient.setQueryData<Game[]>(gamesKeys.all, (prev) => sortByUpdated((prev ?? []).map((g) => (g.id === updated.id ? updated : g))));
    },
  }),
  remove: (): UseMutationOptions<void, Error, string> => ({
    mutationFn: (id) => gamesApi.remove(id),
    onSuccess: (_data, id) => {
      queryClient.setQueryData<Game[]>(gamesKeys.all, (prev) => (prev ?? []).filter((g) => g.id !== id));
    },
  }),
};
