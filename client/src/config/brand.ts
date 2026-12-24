/**
 * Product name shown in the UI (sidebar, login, browser tab).
 * Default is "IntegrationX"; to use another name, set
 * VITE_APP_NAME / VITE_APP_TAGLINE at build time.
 */
export const APP_NAME: string = import.meta.env.VITE_APP_NAME || 'IntegrationX';
export const APP_TAGLINE: string =
  import.meta.env.VITE_APP_TAGLINE ?? (import.meta.env.VITE_APP_NAME ? '' : 'Integration Platform');

export interface Branding { name: string; tagline: string; theme: string }

/** Show a theme on the page. The person's own choice is stored separately by the header. */
export function applyTheme(theme: string) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle('cds--g100', theme === 'dark');
  root.classList.toggle('cds--g10', theme !== 'dark');
}

/** Apply saved settings: browser tab name, and the default theme unless the person picked one. */
export function applyBranding(b?: Partial<Branding> | null) {
  document.title = b?.name || APP_NAME;
  if (!b?.theme) return;
  try {
    localStorage.setItem('theme-default', b.theme); // read by index.html before the first paint
    if (localStorage.getItem('theme')) return;
  } catch { /* storage unavailable: still show the theme */ }
  applyTheme(b.theme);
}
