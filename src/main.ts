// Entry point: picks the language and theme, then starts the app.
import './theme/tokens.css';
import './style.css';
import { App } from './app/app';
import { settings } from './app/settings';
import { detectLang } from './i18n';

const lang = detectLang({
  query: new URLSearchParams(location.search).get('lang'),
  saved: settings.lang(),
  browser: navigator.languages?.length ? navigator.languages : [navigator.language],
});

const app = new App({ lang, theme: settings.theme() });
void app.start();

// For debugging in the console and for the end-to-end tests.
declare global {
  interface Window {
    shaderApp?: App;
  }
}
window.shaderApp = app;
