import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import UpdateModal from './UpdateModal';
import { checkForUpdate, startUpdateDownload } from '../lib/updates';
import { getJSON, setJSON } from '../lib/storage';
import { logWarn } from '../lib/log';

// Checks app_versions automatically: once shortly after launch and again when
// the app comes back to the foreground, at most every 12 hours. A non-mandatory
// version the user dismissed is not shown again; a mandatory one always is.
const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;
const CHECKED_AT = '@moneymate:update_checked_at';
const DISMISSED = '@moneymate:update_dismissed';

const UpdateChecker = () => {
  const [info, setInfo] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const running = useRef(false);

  useEffect(() => {
    const run = async (force = false) => {
      if (running.current) return;
      const last = (await getJSON(CHECKED_AT, 0)) || 0;
      if (!force && Date.now() - last < CHECK_EVERY_MS) return;
      running.current = true;
      try {
        const r = await checkForUpdate();
        await setJSON(CHECKED_AT, Date.now());
        if (!r.hasUpdate) return setInfo(null);
        const dismissed = await getJSON(DISMISSED, null);
        if (!r.mandatory && dismissed === r.latest) return setInfo(null);
        setInfo(r);
      } catch (e) {
        logWarn('updateChecker', e?.message);
      } finally {
        running.current = false;
      }
    };

    const t = setTimeout(() => run(), 4000);
    const sub = AppState.addEventListener('change', (next) => { if (next === 'active') run(); });
    return () => { clearTimeout(t); sub.remove(); };
  }, []);

  if (!info) return null;

  const close = async () => {
    if (!info.mandatory) await setJSON(DISMISSED, info.latest);
    setInfo(null);
  };

  const onUpdate = async () => {
    setDownloading(true);
    try {
      await startUpdateDownload(info.apkUrl);
    } catch (e) {
      logWarn('updateChecker.download', e?.message);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <UpdateModal
      visible
      current={info.current}
      latest={info.latest}
      releaseNotes={info.releaseNotes}
      mandatory={info.mandatory}
      sha256={info.sha256}
      downloading={downloading}
      onUpdate={onUpdate}
      onClose={close}
    />
  );
};

export default UpdateChecker;
