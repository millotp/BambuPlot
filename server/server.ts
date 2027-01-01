// "Open in Bambu Studio": the page sends its file here, and Studio downloads it from the address in the answer.
// At https://bambuplot-api.millot.app Caddy passes requests on, and asks for the login for everything but the downloads:
// Studio has no session, so the random part of the address is the proof. On this computer vite.config.ts uses it directly.
import {randomBytes} from 'node:crypto';
import {createServer, type IncomingMessage, type ServerResponse} from 'node:http';

const PORT = 5310, PAGE = 'https://bambuplot.millot.app';
const MAX_BYTES = 50*2**20, MAX_FILES = 4, KEEP_MS = 10*60_000; // in memory, on a Pi with 4 GB

/** Takes the files of `page` only; `login` also asks that Caddy says the visitor is signed in. */
export function studioFiles({page, login}: {page: string; login: boolean}) {
  const files = new Map<string, Buffer>();
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const answer = (status: number, body: string | Buffer = '', type = 'text/plain; charset=utf-8')=>{
      res.writeHead(status, {'Content-Type':type, 'Content-Length':Buffer.byteLength(body), 'Cache-Control':'no-store'}).end(body);
    };
    const path = req.url ?? '';
    if(req.method==='GET' || req.method==='HEAD') {
      if(path==='/api/health') return answer(200, 'ok');
      const file = files.get(path);
      return file ? answer(200, file, 'application/vnd.ms-3mfdocument') : answer(404, 'This file is not here any more: open it again from BambuPlot.');
    }
    if(login && req.headers['x-gate']!=='in') return answer(401, 'Sign in first.');
    if(req.method!=='POST' || req.headers.origin!==page || !/^\/[\w.-]{1,120}\.gcode\.3mf$/.test(path)) return answer(403, 'Only BambuPlot itself can send files here.');
    if(!(Number(req.headers['content-length'])<=MAX_BYTES)) return answer(413, 'The file is larger than 50 MB.');
    const parts: Buffer[] = [];
    try{ for await(const part of req) parts.push(part); }
    catch{ return; } // the page gave up: nobody is left to answer
    const address = `/s/${randomBytes(16).toString('hex')}${path}`; // Caddy leaves what follows /s/ out of its log
    files.set(address, Buffer.concat(parts));
    setTimeout(()=>files.delete(address), KEEP_MS).unref();
    if(files.size>MAX_FILES) files.delete(files.keys().next().value!);
    answer(201, address);
  };
}

if(import.meta.main) createServer(studioFiles({page:PAGE, login:true})).listen(PORT, '127.0.0.1', ()=>console.log(`bambuplot-api on http://127.0.0.1:${PORT}`));
