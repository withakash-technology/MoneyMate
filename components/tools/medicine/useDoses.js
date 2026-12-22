import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useToast } from '../../ui/Toast';
import { markTaken, undoTaken } from '../../../lib/tools/medicine';
import { logError } from '../../../lib/log';

// The current time, refreshed so "Due" and the day roll over on an open screen.
export const useNow = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') tick(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
  return now;
};

// Taken / undo. Writes run one after another, each on top of the last saved
// record, so two quick taps cannot overwrite each other or move stock twice.
export const useDoses = (items, update) => {
  const { show } = useToast();
  const latest = useRef({});
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const queue = useRef(Promise.resolve());

  const run = useCallback((change, id, key) => {
    queue.current = queue.current
      .then(async () => {
        const listed = itemsRef.current.find((i) => i.id === id);
        if (!listed) return;
        const own = latest.current[id];
        const current = own && own.updated_at >= listed.updated_at ? own : listed;
        const patch = change(current.data || {}, key, new Date());
        if (!patch) return;
        const next = await update(id, { data: patch });
        if (next) latest.current[id] = next;
      })
      .catch((e) => {
        logError('medicine.dose', e);
        show('Could not save', { variant: 'error' });
      });
    return queue.current;
  }, [update, show]);

  return {
    take: useCallback((dose) => run(markTaken, dose.item.id, dose.key), [run]),
    undo: useCallback((dose) => run(undoTaken, dose.item.id, dose.key), [run]),
  };
};
