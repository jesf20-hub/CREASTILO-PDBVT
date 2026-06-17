import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface ThemeState {
  dark: boolean;
  toggle: () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      dark: false,
      toggle: () => set((s) => {
        const newDark = !s.dark;
        document.documentElement.classList.toggle('dark', newDark);
        return { dark: newDark };
      }),
    }),
    { name: 'theme-preference' }
  )
);
