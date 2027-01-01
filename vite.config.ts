import {bobine} from '@millotp/bobine/vite';
import {defineConfig, type Plugin, type ProxyOptions} from 'vite';
import {studioFiles} from './server/server.ts';

const PAGE = 'http://127.0.0.1:5300', CUTOFF = 'https://cutoff.millot.app';

const studio = (): Plugin => ({
  name:'studio',
  configureServer(server) { server.middlewares.use('/studio', studioFiles({page:PAGE, login:false})); },
});

// Relays to the background removal of the millot.app sites, which refuses other addresses, and to its login page.
// A request from another page keeps its Origin, so it is still refused.
const relay: ProxyOptions = {
  target:CUTOFF,
  changeOrigin:true,
  cookieDomainRewrite:'', // the login is for every millot.app name; this address keeps it for itself
  configure:proxy=>{ proxy.on('proxyReq', (request, {headers})=>{ if(headers.origin===PAGE) request.setHeader('origin', CUTOFF); }); },
};

export default defineConfig({
  plugins:[bobine(), studio()],
  build:{chunkSizeWarningLimit:1500},
  server:{
    host:'127.0.0.1', port:5300, strictPort:true,
    proxy:{'/_gate/':relay, '/cutoff/':{...relay, rewrite:path=>path.replace('/cutoff', '')}},
  },
});
