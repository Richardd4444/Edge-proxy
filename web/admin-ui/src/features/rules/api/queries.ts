import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminApi } from '../../../app/ApiProvider';
import type { Draft } from '../../../shared/api/contract';
import type { GlobalRule, PathRule } from '../model/types';

export const queryKeys = {
  draft: ['draft'] as const,
  versions: ['versions'] as const,
  version: (v: number) => ['versions', v] as const,
  status: ['status'] as const,
};

export function useDraft() {
  const api = useAdminApi();
  return useQuery({ queryKey: queryKeys.draft, queryFn: () => api.getDraft() });
}

type DraftMutation =
  | { kind: 'updateGlobal'; global: GlobalRule }
  | { kind: 'create'; rule: PathRule }
  | { kind: 'update'; id: string; rule: PathRule }
  | { kind: 'delete'; id: string }
  | { kind: 'discard' };

/** Todas las escrituras del borrador envían la revisión conocida (If-Match) para detectar ediciones concurrentes. */
export function useDraftMutation() {
  const api = useAdminApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: DraftMutation & { revision: number }): Promise<Draft> => {
      switch (input.kind) {
        case 'updateGlobal':
          return api.updateGlobal(input.global, input.revision);
        case 'create':
          return api.createPathRule(input.rule, input.revision);
        case 'update':
          return api.updatePathRule(input.id, input.rule, input.revision);
        case 'delete':
          return api.deletePathRule(input.id, input.revision);
        case 'discard':
          return api.discardDraft();
      }
    },
    onSuccess: (draft) => queryClient.setQueryData(queryKeys.draft, draft),
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.draft }),
  });
}
