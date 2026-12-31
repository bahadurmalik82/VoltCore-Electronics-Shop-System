import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export function applySavedTheme() {
  try {
    if (localStorage.getItem('shop-theme') === 'dark') {
      document.documentElement.classList.add('dark');
    }
  } catch (_) {}
}

export default function ThemeToggle() {
  const [dark, setDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));

  useEffect(() => { applySavedTheme(); setDark(document.documentElement.classList.contains('dark')); }, []);

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem('shop-theme', next ? 'dark' : 'light'); } catch (_) {}
  };

  return (
    <button
      type="button"
      onClick={toggle}
      className="theme-toggle-anim w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold text-amber-100 bg-gradient-to-r from-amber-500/25 via-white/5 to-blue-500/25 border border-amber-300/40 shadow-lg shadow-black/30"
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {dark ? <Sun className="w-5 h-5 text-amber-300" /> : <Moon className="w-5 h-5 text-amber-300" />}
      {dark ? 'Light Mode' : 'Dark Mode'}
    </button>
  );
}
