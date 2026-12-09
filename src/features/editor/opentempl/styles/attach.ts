import appCss from './app.css?inline';
import nightCss from './night.css?inline';
import homeCss from '../home/home.css?inline';
import startCss from '../start/start.css?inline';

const styles = [appCss, nightCss, homeCss, startCss].join('\n');

/** Attach the editor's route-scoped styles only while /editor is active.
 * Selectors are rooted at .editor-app-frame so they cannot style the rest of Rekaluna. */
export function attachOpenTemplStyles() {
  const style = document.createElement('style');
  style.dataset.opentempl = 'editor';
  style.textContent = styles;
  document.head.append(style);
  return () => style.remove();
}
