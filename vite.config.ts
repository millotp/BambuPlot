import {bobine, relay} from '@millotp/bobine/vite';
import {defineConfig, type Plugin} from 'vite';
import {studioFiles} from './server/server.ts';

const PAGE = 'http://127.0.0.1:5300', CUTOFF = 'https://cutoff.millot.app';

const studio = (): Plugin => ({
  name:'studio',
  configureServer(server) { server.middlewares.use('/studio', studioFiles({page:PAGE, login:false})); },
});

export default defineConfig({
  plugins:[bobine(), studio()],
  build:{chunkSizeWarningLimit:1500},
  // Relays to the background removal of the millot.app sites, which refuses other addresses, and to its login page.
  server:{
    host:'127.0.0.1', port:5300, strictPort:true,
    proxy:{'/_gate/':relay(CUTOFF, {page:PAGE}), '/cutoff/':relay(CUTOFF, {page:PAGE, under:'/cutoff'})},
  },
});
