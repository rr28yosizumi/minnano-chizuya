// A dedicated headless Chromium profile serves the exact dist bytes through CDP.
// No user browser profile, network connection or npm dependencies are required.
import { spawn } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export async function openBrowser() {
  const executable = [
    process.env.CHROME_BIN,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].find(candidate => candidate && existsSync(candidate));
  if (!executable) throw new Error('Set CHROME_BIN to an installed Chrome or Chromium executable');
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'map-shop-test-'));
  const child = spawn(executable, ['--headless=new', '--disable-extensions',
    '--disable-background-networking', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank'],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
  let seq = 0;
  let buffer = '';
  let sessionId;
  const replies = new Map();
  const errors = [], external = [], headers = [];
  const root = path.resolve('dist');
  const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
    '.mjs':'text/javascript; charset=utf-8', '.js':'text/javascript; charset=utf-8',
    '.json':'application/json; charset=utf-8', '.webp':'image/webp', '.svg':'image/svg+xml', '.png':'image/png' };
  function call(method, params = {}, session = sessionId) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { replies.delete(id); reject(new Error('Timed out: ' + method)); }, 15000);
      replies.set(id, response => {
        clearTimeout(timeout);
        if (response.error) reject(new Error(method + ': ' + response.error.message));
        else resolve(response.result);
      });
      child.stdio[3].write(JSON.stringify({ id, sessionId:session, method, params }) + '\0');
    });
  }
  async function respond({ request, requestId }) {
    const url = new URL(request.url);
    const filename = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (url.origin !== 'https://mapshop.test' || !filename.startsWith(root + path.sep)) {
      external.push(url.href);
      headers.push(request.headers);
      if (url.href === 'https://maps.gsi.go.jp/approved.png') {
        const bytes = await fs.readFile(path.join(root, 'assets/plate-0.webp'));
        return call('Fetch.fulfillRequest', {requestId, responseCode:200,
          responseHeaders:[{name:'Content-Type',value:'image/webp'},
            {name:'Access-Control-Allow-Origin',value:'*'},{name:'Cache-Control',value:'no-store'}],
          body:bytes.toString('base64')});
      }
      return call('Fetch.failRequest', {requestId,errorReason:'BlockedByClient'});
    }
    let bytes;
    try { bytes = await fs.readFile(filename); } catch { /* Deliver a real 404 response below. */ }
    return call('Fetch.fulfillRequest', {requestId,responseCode:bytes ? 200 : 404,
      responseHeaders:[{name:'Content-Type',value:mime[path.extname(filename)] || 'application/octet-stream'}],
      body:bytes?.toString('base64') || ''});
  }
  child.stdio[4].setEncoding('utf8');
  child.stdio[4].on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id) { replies.get(message.id)?.(message); replies.delete(message.id); }
      if (message.method === 'Fetch.requestPaused') respond(message.params).catch(e => {
        // Full-page navigation can cancel an in-flight lazy image request.
        if (!e.message.includes('Invalid InterceptionId')) errors.push(e.message);
      });
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error')
        errors.push(message.params.args.map(a=>a.value || a.description).join(' '));
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
  });
  async function close() {
    child.kill();
    await fs.rm(profile, { recursive:true, force:true, maxRetries:5, retryDelay:200 }).catch(()=>{});
  }
  try {
    const {targetInfos} = await call('Target.getTargets');
    ({sessionId} = await call('Target.attachToTarget',{targetId:targetInfos.find(t=>t.type==='page').targetId,flatten:true}));
    await call('Page.enable'); await call('Runtime.enable');
    await call('Fetch.enable', {patterns:[{urlPattern:'https://*'},{urlPattern:'http://*'}]});
  } catch (error) { await close(); throw error; }
  async function evaluate(expression) {
    const response = await call('Runtime.evaluate', {expression,awaitPromise:true,returnByValue:true,userGesture:true});
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result.value;
  }
  return {call, close, evaluate, errors, external, headers};
}
