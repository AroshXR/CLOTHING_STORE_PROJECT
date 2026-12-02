import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../AuthGuard/authGuard';
import { apiUrl } from './api';

const ThemeContext = createContext({ theme: 'light', savingTheme: false, themeError: '', changeTheme: async () => {} });
export const useTheme = () => useContext(ThemeContext);
const validTheme = value => value === 'dark' ? 'dark' : 'light';
function cachedTheme() {
  try { return validTheme(JSON.parse(localStorage.getItem('authUser') || 'null')?.theme); }
  catch (_) { return 'light'; }
}

export function ThemeProvider({ children }) {
  const { currentUser, token, loading, updateStoredUser } = useAuth();
  const [restoredTheme] = useState(cachedTheme);
  const theme = currentUser ? validTheme(currentUser.theme) : loading ? restoredTheme : 'light';
  const userId = currentUser?.id || currentUser?._id;
  const [savingTheme, setSavingTheme] = useState(false), [themeError, setThemeError] = useState('');
  const request = useRef(null);
  useEffect(() => {
    setSavingTheme(false); setThemeError('');
    return () => request.current?.abort();
  }, [userId]);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  async function changeTheme(nextTheme) {
    if (!['light', 'dark'].includes(nextTheme) || nextTheme === theme || savingTheme || !userId || !token) return;
    const controller = new AbortController(); request.current = controller;
    setSavingTheme(true); setThemeError('');
    try {
      const { data } = await axios.patch(apiUrl('/users/me/preferences'), { theme: nextTheme }, { signal: controller.signal, headers: { Authorization: 'Bearer ' + token } });
      if (data.status !== 'ok' || data.preferences?.theme !== nextTheme) throw new Error('Preference not saved');
      if (!controller.signal.aborted) updateStoredUser({ theme: nextTheme });
    } catch (error) {
      if (!controller.signal.aborted) setThemeError('Your theme could not be saved. Please try again.');
    } finally { if (!controller.signal.aborted) setSavingTheme(false); }
  }
  return <ThemeContext.Provider value={{ theme, savingTheme, themeError, changeTheme }}>{children}</ThemeContext.Provider>;
}
