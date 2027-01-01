import { app, dialog } from 'electron';
import { openWindow, bringForward, isClearing } from './window.cjs';

app.setName('MAYA');
if(process.platform==='win32')app.setAppUserModelId?.('MAYA.Desktop.Companion');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event,args) => {
    if(!args?.includes('--maya-autostart'))bringForward();
  });
  app.on('window-all-closed', () => {if(!isClearing())app.quit()});
  app.whenReady().then(openWindow).catch((error: unknown) => {
    dialog.showErrorBox('MAYA could not start', String(error));
    app.exit(1);
  });
}
