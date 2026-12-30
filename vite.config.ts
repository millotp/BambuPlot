import {bobine} from '@millotp/bobine/vite';
import {defineConfig, type Plugin, type ProxyOptions} from 'vite';

const PAGE = 'http://127.0.0.1:5300', CUTOFF = 'https://cutoff.millot.app', MAX_STUDIO_BYTES = 100*2**20;

// "Open in Bambu Studio": POST /studio/<name>.gcode.3mf keeps the file in memory, and Studio downloads it with GET.
const studio = (): Plugin => ({
  name:'studio',
  configureServer(server) {
    const files = new Map<string, Buffer>();
    server.middlewares.use('/studio', async (req, res)=>{
      const answer = (status: number, body: string | Buffer = '')=>{ res.statusCode = status; res.end(body); };
      const name = req.url ?? '', kept = files.get(name);
      if(req.method==='GET') {
        if(!kept) return answer(404, 'not found');
        res.setHeader('Content-Type', 'application/vnd.ms-3mfdocument');
        return answer(200, kept);
      }
      if(req.method!=='POST' || req.headers.origin!==PAGE || !/^\/[\w.-]+\.gcode\.3mf$/.test(name)) return answer(403, 'only BambuPlot itself can send files here');
      if(!(Number(req.headers['content-length'])<=MAX_STUDIO_BYTES)) return answer(413, 'the file is larger than 100 MB');
      const parts: Buffer[] = [];
      try{ for await(const part of req) parts.push(part); }
      catch{ return; } // the page gave up: nobody is left to answer
      files.delete(name);
      files.set(name, Buffer.concat(parts));
      if(files.size>10) files.delete(files.keys().next().value!);
      answer(204);
    });
  },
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
