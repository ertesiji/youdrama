import { readFile, writeFile, mkdir } from 'node:fs/promises';
const [html,integration,manifest,sw,icon,template]=await Promise.all([readFile('index.html','utf8'),readFile('src/integration.js','utf8'),readFile('public/manifest.webmanifest','utf8'),readFile('public/sw.js','utf8'),readFile('public/icon.svg','utf8'),readFile('src/worker.template.js','utf8')]);
const output=template.replace('__INDEX_HTML__',JSON.stringify(html)).replace('__INTEGRATION__',JSON.stringify(integration)).replace('__MANIFEST__',JSON.stringify(manifest)).replace('__SERVICE_WORKER__',JSON.stringify(sw)).replace('__ICON__',JSON.stringify(icon));
await mkdir('dist',{recursive:true});await writeFile('dist/worker.js',output);console.log('Built dist/worker.js');
