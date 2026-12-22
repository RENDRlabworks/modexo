import { send } from './shared'

/** Opens under the toolbar button on pages the extension can't work on. */
document.getElementById('open')!.addEventListener('click', () => {
  void send({ type: 'open-app' }).finally(() => window.close())
})
