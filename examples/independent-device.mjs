// A standalone non-robot adapter; no Virtual, DOM or SimDevice imports.
import {CompanionCore} from '../src/core.mjs';
const receipts=new Set();const inbox=[];let pending=null;
const adapter={
 describe:()=>({protocol:2,id:'independent-inbox',environment:'local-process',capabilities:['communication.notification']}),
 observe:()=>({facts:{}}),goalFacts:id=>({delivered:receipts.has(id)}),authorize:()=>true,
 execute(action,goal){if(receipts.has(goal.id))return {ok:true};if(pending!==goal.id){pending=goal.id;return {status:'running'};}inbox.push(goal.payload.text);receipts.add(goal.id);pending=null;return {ok:true};},cancel(){pending=null;}
};
const core=new CompanionCore();core.attach(adapter);core.addGoal({label:'Independent adapter demo',desired:{delivered:true},payload:{text:'Same core, independent device.'}});core.tick();core.tick();console.log(JSON.stringify({inbox,goals:core.goals,trace:core.trace},null,2));
