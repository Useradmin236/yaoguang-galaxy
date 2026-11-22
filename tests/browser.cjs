// Reuse an installed Chromium when the cache revision differs from Playwright's.
// No download, environment mutation or user browser profile is needed.
const {chromium}=require('@playwright/test');
const fs=require('node:fs');
const path=require('node:path');
function executable(){
 if(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE)return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 const expected=chromium.executablePath();
 if(fs.existsSync(expected))return undefined;
 const cache=process.env.PLAYWRIGHT_BROWSERS_PATH||path.join(process.env.LOCALAPPDATA||'', 'ms-playwright');
 if(!fs.existsSync(cache))return undefined;
 for(const dir of fs.readdirSync(cache).filter(n=>/^chromium(?:_headless_shell)?-\d+$/.test(n)).sort((a,b)=>Number(b.split('-').pop())-Number(a.split('-').pop()))){
  for(const relative of ['chrome-win/headless_shell.exe','chrome-win64/headless_shell.exe','chrome-win/chrome.exe','chrome-win64/chrome.exe']){
   const file=path.join(cache,dir,relative);if(fs.existsSync(file))return file;
  }
 }
}
module.exports={launch:options=>chromium.launch({...options,executablePath:executable()})};
