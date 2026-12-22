import { useMemo } from 'react';
import { useFeature } from '../../../context/data/DataProvider';
import { getNextPrayer, pickSettingsItem } from '../../../lib/tools/namaz';

// The widget's prayer line. Shown only once the user has saved namaz settings
// (so it is never a guess for the wrong district). `refresh` changes each time
// the app comes to the foreground.
export default function useNextPrayer(refresh) {
  const { data } = useFeature('tools');
  const settings = useMemo(() => pickSettingsItem(data?.items || []), [data]);
  return useMemo(
    () => (settings ? getNextPrayer(new Date(), settings.data) : null),
    [settings, refresh],
  );
}
