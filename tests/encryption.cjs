const {app}=require('electron');
const {writeFileSync}=require('node:fs');
const {join}=require('node:path');
const dir=process.env.MAYA_TEST_DIR;
if(!dir) throw Error('Use npm run test:encryption');
app.setPath('userData',dir);
app.whenReady().then(()=>{
  require('./check-storage.cjs')();
  writeFileSync(join(dir,'result.txt'),'passed');
  app.quit();
}).catch(error=>{ console.error(error.message);app.exit(1); });
