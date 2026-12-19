import { clearAll } from '@/lib/storage/storage';
import { defaultSettings, useSettingsStore } from '@/store/settingsStore';
import { defaultStats, useStatsStore } from '@/store/statsStore';

// Each test starts from an empty device: no persisted keys, default stores.
beforeEach(() => {
  clearAll();
  useSettingsStore.setState({ ...defaultSettings });
  useStatsStore.setState(defaultStats());
  clearAll();
});
