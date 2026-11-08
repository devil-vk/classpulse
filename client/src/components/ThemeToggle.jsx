import { useTheme } from '../theme.jsx';
import { SunIcon, MoonIcon } from './icons.jsx';

/**
 * Sun/moon slider that flips between light and dark mode.
 * Rendered in the app header and on the login page, so it is reachable everywhere.
 */
export default function ThemeToggle({ className = '' }) {
  const { isDark, toggle } = useTheme();
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={label}
      title={label}
      className={`theme-toggle${className ? ` ${className}` : ''}`}
      onClick={toggle}
    >
      {/* faint hints at each end of the track */}
      <SunIcon size={15} className="tt-hint tt-sun" />
      <MoonIcon size={14} className="tt-hint tt-moon" />
      {/* the sliding knob shows the mode you are currently in */}
      <span className="theme-toggle-knob">
        {isDark ? <MoonIcon size={14} /> : <SunIcon size={15} />}
      </span>
    </button>
  );
}
