// Controlled, stationary simulator replay, not general SLAM evaluation.
import {SimDevice} from '../src/device.mjs';
const cases=[{x:.18,z:-.12,h:.09},{x:-.22,z:.11,h:-.12},{x:.10,z:.25,h:.18},{x:-.29,z:-.19,h:.20},{x:.07,z:-.05,h:-.06}];
const rows=cases.map(d=>{const a=new SimDevice('mobile',{scanMatching:true,visionMode:'rgbd'});a.observe();const p={...a.body.pose};a.localizer.pose={x:p.x+d.x,z:p.z+d.z};a.localizer.heading=d.h;a.localizer.valid=false;a.sensors.key=null;const f=a.observe().telemetry.frame;return {injected:d,accepted:f.localization.usable,positionErrorBefore:Math.hypot(d.x,d.z),positionErrorAfter:Math.hypot(f.pose.x-p.x,f.pose.z-p.z),headingErrorAfter:Math.abs(f.heading),status:a.atlas.status};});
console.log(JSON.stringify({scenario:'Stationary repeat observation at initial registered pose, five deterministic injected errors; physical position used only for evaluation.',rows},null,2));
