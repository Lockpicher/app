import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'dark' | 'light';
type Preference = ThemeMode | 'system';
interface ThemeContextType {
  theme: ThemeMode;
  preference: Preference;
  toggleTheme: () => void;
  setTheme: (theme: Preference) => void;
}
const ThemeContext = createContext<ThemeContextType>({
  theme: 'dark',
  preference: 'dark',
  toggleTheme: () => {},
  setTheme: () => {},
});
const key = 'segundo_cerebro_theme';
export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preference, setTheme] = useState<Preference>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'light' || saved === 'system') return saved;
    } catch {}
    return 'dark';
  });
  const [system, setSystem] = useState(() => window.matchMedia('(prefers-color-scheme: light)').matches);
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const changed = () => setSystem(query.matches);
    query.addEventListener('change', changed);
    return () => query.removeEventListener('change', changed);
  }, []);
  const theme = preference === 'system' ? (system ? 'light' : 'dark') : preference;
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    try {
      localStorage.setItem(key, preference);
    } catch {}
  }, [theme, preference]);
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');
  return (
    <ThemeContext.Provider value={{ theme, preference, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
export const useTheme = () => useContext(ThemeContext);
