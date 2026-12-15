import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { IconButton } from './ui';
import { local } from '../lib/storage';

export function ThemeToggle() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  const other = theme === 'dark' ? 'light' : 'dark';
  const toggle = () => {
    document.documentElement.dataset.theme = other;
    local.set('theme', other);
    setTheme(other);
  };
  return (
    <IconButton label={`Switch to ${other} mode`} onClick={toggle}>
      {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </IconButton>
  );
}
