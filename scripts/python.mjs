import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const python=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python';
const child=spawn(existsSync(python)?python:'python',process.argv.includes('--test')?['-m','unittest','discover','-s','backend/tests','-v']:['-m','backend'],{stdio:'inherit',windowsHide:true});
child.on('exit',code=>process.exitCode=code);child.on('error',()=>process.exitCode=1);
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill());
