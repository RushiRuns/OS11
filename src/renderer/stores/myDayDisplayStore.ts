import { create } from 'zustand';

const STORAGE_KEY = 'os11.myDay.showEstimates';

function readShowEstimates(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage?.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

interface MyDayDisplayState {
  /** Whether My Day adds up the estimates of its tasks under the title. Off until the owner turns it on. */
  showEstimates: boolean;
  setShowEstimates: (on: boolean) => void;
}

export const useMyDayDisplayStore = create<MyDayDisplayState>((set) => ({
  showEstimates: readShowEstimates(),
  setShowEstimates: (on) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
      }
    } catch {
      // The choice still holds while the app is open
    }
    set({ showEstimates: on });
  },
}));
