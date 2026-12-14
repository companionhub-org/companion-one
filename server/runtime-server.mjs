import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {LocalHost} from '../src/local-host.mjs';
import {loadRapierPropFactory} from '../src/rapier-props.mjs';
import {localModelProvider} from './language-server.mjs';
// Local single-user service, no LAN binding, no CORS, no browser-controlled file paths.
export function createRuntimeServer(host,{htmlPath=new URL('../live.html',import.meta.url)}={}){
 const common={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
 const send=(res,status,data)=>{res.writeHead(status,{...common,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
 const server=http.createServer(async(req,res)=>{try{
  const expected=`127.0.0.1:${server.address().port}`,origin=`http://${expected}`;
  if(req.headers.host!==expected||(req.headers.origin&&req.headers.origin!==origin)||req.headers['sec-fetch-site']==='cross-site'){send(res,403,{error:'Local same-origin access only'});return;}
  if(req.method==='GET'&&req.url==='/'){const html=await readFile(htmlPath);res.writeHead(200,{...common,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});res.end(html);return;}
  if(req.method==='GET'&&req.url==='/api/state'){send(res,200,host.view());return;}
  if(req.method!=='POST'||req.url!=='/api/control'){send(res,404,{error:'Not found'});return;}
  if(req.headers.origin!==origin||req.headers['x-one-request']!=='control'||req.headers['content-type']!=='application/json'){send(res,403,{error:'Same-origin JSON request required'});return;}
  let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>4096){send(res,413,{error:'Request too large'});return;}chunks.push(chunk);}
  let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{send(res,400,{error:'Invalid JSON'});return;}
  try{send(res,200,await host.control(data,{requestId:req.headers['x-one-request-id']??null}));}catch(e){send(res,host.fault?503:400,{error:String(e.message??'Control failed')});}
 }catch{if(!res.headersSent)send(res,500,{error:'Local host request failed'});else res.end();}});
 server.requestTimeout=10000;server.headersTimeout=5000;return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const {values}=parseArgs({options:{dir:{type:'string',default:'./one-state'},port:{type:'string',default:'8790'},paused:{type:'boolean',default:false},'no-autonomy':{type:'boolean',default:false},'rapier-props':{type:'boolean',default:false},help:{type:'boolean',default:false}}});if(values.help){console.log('npm run live -- --dir ./one-state --port 8790 [--paused] [--no-autonomy] [--rapier-props]');process.exit(0);}const port=Number(values.port);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid port');const provider=process.env.ONE_MODEL_URL?localModelProvider({url:process.env.ONE_MODEL_URL,model:process.env.ONE_MODEL}):null;const propPhysicsFactory=values['rapier-props']?await loadRapierPropFactory():null;const host=new LocalHost({propPhysicsFactory,directory:values.dir,provider,paused:values.paused,autonomy:!values['no-autonomy']});const server=createRuntimeServer(host);let closing=false;function shutdown(){if(closing)return;closing=true;try{host.close();}catch(e){console.error(e.message);process.exitCode=1;}server.close();}server.on('error',e=>{console.error(e.message);process.exitCode=1;shutdown();});process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);server.listen(port,'127.0.0.1',()=>{host.start();console.log(`Companion One: http://127.0.0.1:${port} — local persistent runtime; Ctrl+C stops it.`);});}
