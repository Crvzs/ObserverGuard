export interface ToggleOptions {
  checked: boolean;
  /** Accessible name for the switch. */
  label: string;
  disabled?: boolean;
  /** Optional id for the inner input, for tests or labels. */
  id?: string;
  onChange: (next: boolean) => void;
  /** Optional data-focus key used to restore focus after re-renders. */
  focusKey?: string;
}

/**
 * Native checkbox styled as a switch. The input stays focusable and keeps
 * native checked semantics, so keyboard and assistive tech behave normally.
 */
export function createToggle(options: ToggleOptions): HTMLLabelElement {
  const wrapper = document.createElement('label');
  wrapper.className = 'og-toggle';

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('role', 'switch');
  input.checked = options.checked;
  input.setAttribute('aria-label', options.label);
  if (options.id) input.id = options.id;
  if (options.focusKey) input.dataset.focus = options.focusKey;
  if (options.disabled) input.disabled = true;

  input.addEventListener('change', () => {
    options.onChange(input.checked);
  });

  const track = document.createElement('span');
  track.className = 'og-toggle-track';
  track.setAttribute('aria-hidden', 'true');

  wrapper.append(input, track);
  return wrapper;
}
