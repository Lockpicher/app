import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'dark' | 'light';
export type ThemePreference = ThemeMode | 'black' | 'minimal' | 'system';
interface ThemeContextType {
  theme: ThemeMode;
  preference: ThemePreference;
  toggleTheme: () => void;
  setTheme: (theme: ThemePreference) => void;
}
const ThemeContext = createContext<ThemeContextType>({
  theme: 'dark',
  preference: 'dark',
  toggleTheme: () => {},
  setTheme: () => {},
});
const key = 'segundo_cerebro_theme';
export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preference, setTheme] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'light' || saved === 'dark' || saved === 'black' || saved === 'minimal' || saved === 'system') return saved;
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
  const theme: ThemeMode = preference === 'system' ? (system ? 'light' : 'dark') : preference === 'black' ? 'dark' : preference;
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('oled', preference === 'black');
    root.classList.toggle('minimal', preference === 'minimal');
    root.style.colorScheme = theme;
    try {
      localStorage.setItem(key, preference);
    } catch {}
  }, [theme, preference]);
  const toggleTheme = () =>
    setTheme(preference === 'light' ? 'dark' : preference === 'dark' ? 'black' : preference === 'black' ? 'minimal' : 'light');
  return (
    <ThemeContext.Provider value={{ theme, preference, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
export const useTheme = () => useContext(ThemeContext);
