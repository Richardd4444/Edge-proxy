import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminApi } from '../../app/ApiProvider';
import { queryKeys } from '../rules/api/queries';

export function useVersions() {
  const api = useAdminApi();
  return useQuery({ queryKey: queryKeys.versions, queryFn: () => api.listVersions() });
}

export function useVersion(version: number | null) {
  const api = useAdminApi();
  return useQuery({
    queryKey: queryKeys.version(version ?? -1),
    queryFn: () => api.getVersion(version ?? -1),
    enabled: version !== null,
    staleTime: Infinity,
  });
}

type ReleaseInput = { kind: 'publish'; comment: string; revision: number } | { kind: 'rollback'; version: number; comment: string };

export function useRelease() {
  const api = useAdminApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ReleaseInput) =>
      input.kind === 'publish' ? api.publish(input.comment, input.revision) : api.rollback(input.version, input.comment),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.versions, exact: true }),
        queryClient.invalidateQueries({ queryKey: queryKeys.draft }),
        queryClient.invalidateQueries({ queryKey: queryKeys.status }),
      ]),
  });
}
