import {fileURLToPath} from 'node:url';
import {PortableHost} from '../src/portable-host.mjs';
import {StdioTransport} from '../src/stdio-transport.mjs';
import {RemotePort} from '../src/remote-port.mjs';
const script=fileURLToPath(new URL('../sdk/inbox_device.py',import.meta.url));
const port=(id,mode)=>new RemotePort(new StdioTransport(process.env.ONE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),[script,'--id',id,'--mode',mode]),{allow:['communication.notification','perception.inspect']});
const host=new PortableHost();
try{
 await host.attach(port('external-a','inspection'));
 host.core.rememberFact('preferred channel','text');
 const first=host.core.addGoal({label:'Inspect',desired:{inspected:true}});
 const second=host.core.addGoal({label:'Report',desired:{delivered:true},payload:{text:'Hello from ONE'},requires:[first]});
 // Complete inspection in A, then migrate the unfinished report to B.
 for(let i=0;i<8&&host.core.goals[0].status!=='complete';i++)await host.step();
 const before=host.core.snapshot();await host.migrate(port('external-b','inbox'));
 for(let i=0;i<8&&host.core.goals[1].status!=='complete';i++)await host.step();
 console.log(JSON.stringify({source:before.goals,identity:host.core.identity,preference:host.core.fact('preferred channel'),destination:host.core.session.manifest.id,goals:host.core.goals,trace:host.core.trace},null,2));
 if(!host.core.goals.every(g=>g.status==='complete'))process.exitCode=1;
}finally{await host.close();}
