import { useCallback, useMemo } from 'react';
import { useFeature } from '../../context/data/DataProvider';

// One tool's records and writers:  const { items, add, update, remove } = useTool('bazar');
export const useTool = (kind) => {
  const { data, api } = useFeature('tools');
  const items = useMemo(() => (data?.items || []).filter((i) => i.kind === kind), [data, kind]);
  const add = useCallback((fields) => api.add(kind, fields), [api, kind]);
  const update = useCallback((id, patch) => api.update(id, patch), [api]);
  const remove = useCallback((id) => api.remove(id), [api]);
  return { items, add, update, remove, ready: !!api };
};
