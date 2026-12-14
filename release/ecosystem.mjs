import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DEFAULT_ACTIONS,plan} from '../src/core.mjs';
import {RemotePort} from '../src/remote-port.mjs';
import {StdioTransport} from '../src/stdio-transport.mjs';
export const catalog=JSON.parse(readFileSync(new URL('../sdk/embodiments.json',import.meta.url),'utf8'));
export const capabilities=id=>catalog[id].actions.map(a=>DEFAULT_ACTIONS.find(x=>x.id===a).capability);
export function bodyPort(id,{delay=0}={}){if(!Object.hasOwn(catalog,id))throw Error('Unknown profile');return new RemotePort(new StdioTransport(process.env.ONE_PYTHON||(process.platform==='win32'?'python':'python3'),[fileURLToPath(new URL('../sdk/simulated_body.py',import.meta.url)),id,'--delay-ms',String(delay)]),{allow:capabilities(id)});}
// Advisory only: no automatic transfer or claim of current physical feasibility.
export function recommend(desired){return Object.keys(catalog).map(id=>({id,...plan({},desired,DEFAULT_ACTIONS,capabilities(id))})).filter(x=>x.steps!==null).sort((a,b)=>a.cost-b.cost||a.id.localeCompare(b.id));}
export async function finish(host,id,limit=24){let steps=0;while(steps<limit){await host.step();steps++;if(host.core.goals.find(g=>g.id===id)?.status==='complete'&&host.idle())return steps;}throw Error('Goal not complete at idle boundary: '+id);}
