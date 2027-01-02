import { useTheme } from '../hooks/useTheme.js';
import './ThemeSwitch.css';

const THEME_OPTIONS = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'auto', label: 'Auto' },
];

export function ThemeSwitch() {
  const { mode, resolvedTheme, setMode } = useTheme();

  return (
    <div
      className="theme-switch"
      role="radiogroup"
      aria-label={`Color theme preference (currently ${resolvedTheme})`}
      title={mode === 'auto' ? `Auto (${resolvedTheme})` : `${mode} theme`}
    >
      <div className="theme-switch__options">
        {THEME_OPTIONS.map((option) => {
          const isActive = mode === option.value;

          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={isActive}
              className={`theme-switch__btn${isActive ? ' is-active' : ''}`}
              onClick={() => setMode(option.value)}
            >
              <span
                className={`theme-switch__dot theme-switch__dot--${option.value}`}
                aria-hidden="true"
              />
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
