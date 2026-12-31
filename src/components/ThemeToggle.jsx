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
  const [dark, setDark] = useState(false);

  useEffect(() => {
    applySavedTheme();
    setDark(document.documentElement.classList.contains('dark'));
  }, []);

  const setTheme = (next) => {
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem('shop-theme', next ? 'dark' : 'light'); } catch (_) {}
  };

  return (
    <div className="flex items-center rounded-2xl border border-amber-300/40 bg-white/5 p-1 shadow-lg shadow-black/30">
      <button
        type="button"
        onClick={() => setTheme(false)}
        className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-bold transition-all duration-300 ${
          !dark ? 'bg-[#e8dcc3] text-[#3a2f1a] shadow' : 'text-slate-300 hover:text-white'
        }`}
      >
        <Sun className="w-4 h-4" /> Light
      </button>
      <button
        type="button"
        onClick={() => setTheme(true)}
        className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-bold transition-all duration-300 ${
          dark ? 'bg-[#16203a] text-amber-200 shadow border border-amber-300/40' : 'text-slate-300 hover:text-white'
        }`}
      >
        <Moon className="w-4 h-4" /> Dark
      </button>
    </div>
  );
}
