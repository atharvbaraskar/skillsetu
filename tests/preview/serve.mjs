import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build, preview} from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const config = {
  root,
  configFile: false,
  build: {
    rollupOptions: {input: [resolve(root, 'index.html'), resolve(root, 'staff.html')]},
  },
};
await build(config);
await preview({...config, preview: {host: '127.0.0.1', port: 55175, strictPort: true}});
