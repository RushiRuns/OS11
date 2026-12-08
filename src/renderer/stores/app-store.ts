import { create } from 'zustand';
import { settingsServiceAdapter } from '../services/settings-service-adapter.js';
import type { SystemInfo } from '@shared/types/settings.js';

import { useListStore } from './listStore.js';

interface AppState {
  activeListId: string;
  systemInfo: SystemInfo | null;
  isSidebarVisible: boolean;
  isSettingsOpen: boolean;
  setActiveListId: (id: string) => void;
  closeSettings: () => void;
  setSidebarVisible: (visible: boolean) => void;
  toggleSidebar: () => void;
  fetchSystemInfo: () => Promise<void>;
}

export const useAppStore = create<AppState>((set) => ({
  activeListId: 'smart_my_day',
  systemInfo: null,
  isSidebarVisible: true,
  isSettingsOpen: false,

  setActiveListId: (id: string) => {
    // Settings is a window over the screen you are on, so that screen stays
    if (id === 'view_settings') {
      set({ isSettingsOpen: true });
      return;
    }
    const resolvedId = id === 'view_agenda' ? 'view_goals' : id;
    set({ activeListId: resolvedId, isSettingsOpen: false });
    useListStore.getState().setActiveList(resolvedId);
  },

  closeSettings: () => {
    set({ isSettingsOpen: false });
  },

  setSidebarVisible: (visible: boolean) => {
    set({ isSidebarVisible: visible });
  },

  toggleSidebar: () => {
    set((state) => ({ isSidebarVisible: !state.isSidebarVisible }));
  },

  fetchSystemInfo: async () => {
    try {
      const systemInfo = await settingsServiceAdapter.getSystemInfo();
      set({ systemInfo });
    } catch {
      // Graceful fallback
    }
  },
}));
