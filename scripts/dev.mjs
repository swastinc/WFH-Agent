import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const children=[];let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;for(const child of children)child.kill();process.exitCode=code;}
function start(args,cwd=root){const child=spawn(process.execPath,args,{cwd,stdio:'inherit',windowsHide:true});children.push(child);child.on('error',()=>stop(1));child.on('exit',code=>{if(!stopping)stop(code||0);});}
start(['scripts/python.mjs']);
start([root+'frontend/node_modules/vite/bin/vite.js','--host','localhost','--port','5173','--strictPort'],root+'frontend');
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
