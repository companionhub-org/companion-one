import {DROP_MAT} from '../src/simulation.mjs';
// Offline WebGL scene. This presentation layer consumes simulated adapter state only.
// Meshes are procedural; no device/core imports and no external assets.
const V3=(x=0,y=0,z=0)=>[x,y,z];
const sub3=(a,b)=>a.map((x,i)=>x-b[i]);
const dot3=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm3=a=>{const n=Math.hypot(...a)||1;return a.map(x=>x/n)};
const identity4=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function mul4(a,b){let c=Array(16).fill(0);for(let j=0;j<4;j++)for(let i=0;i<4;i++)for(let k=0;k<4;k++)c[j*4+i]+=a[k*4+i]*b[j*4+k];return c;}
function translate4(x,y,z){const m=identity4();m[12]=x;m[13]=y;m[14]=z;return m;}
function scale4(x,y,z){const m=identity4();m[0]=x;m[5]=y;m[10]=z;return m;}
function rx4(a){let c=Math.cos(a),s=Math.sin(a);return [1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]}
function ry4(a){let c=Math.cos(a),s=Math.sin(a);return [c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]}
function rz4(a){let c=Math.cos(a),s=Math.sin(a);return [c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]}
function view4(eye,target){let z=norm3(sub3(eye,target)),x=norm3(cross3([0,1,0],z)),y=cross3(z,x);return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot3(x,eye),-dot3(y,eye),-dot3(z,eye),1]}
function proj4(aspect){let f=1/Math.tan(.72/2),n=.1,k=80;return [f/aspect,0,0,0,0,f,0,0,0,0,(k+n)/(n-k),-1,0,0,2*k*n/(n-k),0]}
function rgb(s){return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255)}
function cubeMesh(){let p=[],n=[];const faces=[[[1,0,0],[1,0,0],[0,1,0],[0,0,1]],[[-1,0,0],[-1,0,0],[0,0,1],[0,1,0]],[[0,1,0],[0,1,0],[0,0,1],[1,0,0]],[[0,-1,0],[0,-1,0],[1,0,0],[0,0,1]],[[0,0,1],[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[0,0,-1],[0,1,0],[1,0,0]]];for(const [normal,c,u,v] of faces){const pts=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>c.map((x,i)=>(x+a*u[i]+b*v[i])*.5));for(const i of [0,1,2,0,2,3]){p.push(...pts[i]);n.push(...normal)}}return {p,n}}
function sphereMesh(rows=16,cols=24){let p=[],n=[];const pt=(i,j)=>{let t=i*Math.PI/rows,a=j*2*Math.PI/cols;return [Math.sin(t)*Math.cos(a),Math.cos(t),Math.sin(t)*Math.sin(a)]};for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){for(const a of [pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j),pt(i+1,j+1),pt(i,j+1)]){p.push(...a.map(x=>x*.5));n.push(...a)}}return {p,n}}
function cylinderMesh(segments=32){let p=[],n=[];for(let i=0;i<segments;i++){let a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments;let u=[Math.cos(a),0,Math.sin(a)],v=[Math.cos(b),0,Math.sin(b)];let q=(w,y)=>[w[0]*.5,y,w[2]*.5];for(const [w,y] of [[u,-.5],[v,-.5],[v,.5],[u,-.5],[v,.5],[u,.5]]){p.push(...q(w,y));n.push(...w)}for(let y of [-.5,.5]){for(const pt of [[0,y,0],q(u,y),q(v,y)]){p.push(...pt);n.push(0,Math.sign(y),0)}}}return {p,n}}
const ROOM={width:10,depth:7.4};
function worldPos(p){return [(p.x/100-.5)*ROOM.width,(p.y/100-.5)*ROOM.depth]}
export class World3D{
 constructor(canvas){this.canvas=canvas;const gl=canvas.getContext('webgl',{antialias:true,alpha:false});this.gl=gl;this.software=!gl;if(this.software){this.ctx=canvas.getContext('2d',{alpha:false});if(!this.ctx)throw Error('No supported rendering context');this.mesh={box:cubeMesh(),ball:sphereMesh(7,12),cyl:cylinderMesh(14)};}else{
 const shader=(type,source)=>{let s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
 const vs=shader(gl.VERTEX_SHADER,`attribute vec3 aPosition,aNormal; uniform mat4 uModel,uVP; uniform vec3 uScale; varying vec3 vN,vP; void main(){vec4 p=uModel*vec4(aPosition,1.);vP=p.xyz;vN=normalize(mat3(uModel)*(aNormal/(uScale*uScale)));gl_Position=uVP*p;}`);
 const fs=shader(gl.FRAGMENT_SHADER,`precision mediump float; uniform vec3 uColor; uniform float uGlow; varying vec3 vN,vP; void main(){vec3 n=normalize(vN);float sun=max(dot(n,normalize(vec3(-.55,1.,.7))),0.);float fill=max(dot(n,normalize(vec3(.8,.45,-.8))),0.);vec3 lit=uColor*(.54+.43*sun+.15*fill);gl_FragColor=vec4(mix(lit,uColor,uGlow),1.);}`);
 let program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);this.program=program;this.loc={};for(const k of ['uModel','uVP','uScale','uColor','uGlow'])this.loc[k]=gl.getUniformLocation(program,k);for(const k of ['aPosition','aNormal'])this.loc[k]=gl.getAttribLocation(program,k);
 this.mesh={};for(const [k,m] of Object.entries({box:cubeMesh(),ball:sphereMesh(),cyl:cylinderMesh()})){const buf=a=>{let b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.STATIC_DRAW);return b};this.mesh[k]={p:buf(m.p),n:buf(m.n),count:m.p.length/3}}
 gl.enable(gl.DEPTH_TEST);gl.clearColor(.055,.078,.112,1);}this.resetCamera();this.kind=null;this.pos=[0,0];this.yaw=.25;this.path=[];this.phase=0;this.last=0;this.adapter=null;
 let drag=null;canvas.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);canvas.classList.add('dragging')});canvas.addEventListener('pointermove',e=>{if(!drag)return;this.az-= (e.clientX-drag[0])*.007;this.elev=Math.max(.15,Math.min(1.42,this.elev+(e.clientY-drag[1])*.006));drag=[e.clientX,e.clientY]});const end=()=>{drag=null;canvas.classList.remove('dragging')};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);canvas.addEventListener('lostpointercapture',end);canvas.addEventListener('wheel',e=>{e.preventDefault();this.distance=Math.max(5,Math.min(25,this.distance*Math.exp(e.deltaY*.001)));},{passive:false});
 const frame=t=>{let dt=Math.min(.15,(t-(this.last||t))/1000);this.last=t;this.update(dt);this.draw(t/1000);requestAnimationFrame(frame)};requestAnimationFrame(frame);
 }
 resetCamera(){this.az=.48;this.elev=.57;this.distance=16;this.follow=false;}
 setFollow(on){this.follow=on;if(on){this.distance=6;this.elev=.32}else this.resetCamera();}
 sync(a){this.adapter=a;this.kind=a.kind;this.pos=worldPos(a.position);this.yaw=a.body.heading;}
 get moving(){return (this.adapter?.body.velocity??0)>.001;}
 update(dt){if(!this.adapter)return;this.pos=worldPos(this.adapter.position);this.yaw=this.adapter.body.heading;this.phase=this.adapter.body.gaitPhase??0;}
 drawShape(kind,parent,pos,size,color,rot=null,glow=0){const gl=this.gl;let model=mul4(parent,translate4(...pos));if(rot)model=mul4(model,rot);model=mul4(model,scale4(...size));const m=this.mesh[kind];if(this.software){this.projectMesh(m,model,size,color,glow);return;}gl.uniformMatrix4fv(this.loc.uModel,false,model);gl.uniform3fv(this.loc.uScale,size);gl.uniform3fv(this.loc.uColor,rgb(color));gl.uniform1f(this.loc.uGlow,glow);gl.bindBuffer(gl.ARRAY_BUFFER,m.p);gl.enableVertexAttribArray(this.loc.aPosition);gl.vertexAttribPointer(this.loc.aPosition,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,m.n);gl.enableVertexAttribArray(this.loc.aNormal);gl.vertexAttribPointer(this.loc.aNormal,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,m.count)}
 draw(t){const a=this.adapter;if(!a)return;const gl=this.gl,c=this.canvas,dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.round(c.clientWidth*dpr)),h=Math.max(1,Math.round(c.clientHeight*dpr));if(c.width!==w||c.height!==h){c.width=w;c.height=h}if(!this.software){gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);}else{this.polys=[];this.layer=0;this.ctx.fillStyle="#0e1420";this.ctx.fillRect(0,0,w,h);}
 const target=this.follow?[this.pos[0],1.05,this.pos[1]]:[0,.55,0];const eye=[target[0]+Math.sin(this.az)*Math.cos(this.elev)*this.distance,target[1]+Math.sin(this.elev)*this.distance,target[2]+Math.cos(this.az)*Math.cos(this.elev)*this.distance];this.vp=mul4(proj4(w/h),view4(eye,target));this.eye=eye;if(!this.software)gl.uniformMatrix4fv(this.loc.uVP,false,this.vp);
 const I=identity4(),S=(...v)=>this.drawShape(...v),B=(p,s,col)=>S('box',I,p,s,col),E=(p,s,col)=>S('ball',I,p,s,col),C=(p,s,col)=>S('cyl',I,p,s,col);
 // Room: open front and right for the default camera, solid back wall and furniture.
 this.layer=0;B([0,-.16,0],[10.4,.3,7.8],'#263d50');B([0,.01,0],[10,.04,7.4],'#68818c');this.layer=1;for(let x=-4.5;x<5;x++)for(let z=-3;z<3.5;z++)B([x,.035,z],[.98,.015,.98],(Math.round(x+z)%2===0)?'#879ba2':'#91a4ab');
 this.layer=2;if(eye[2]>-3.8){B([0,1.48,-3.8],[10.4,3,.18],'#c5d5db');B([0,.16,-3.68],[10,.25,.12],'#536d78');}if(eye[0]>-5.12)B([-5.12,.7,0],[.18,1.4,7.8],'#a0b7bf');
 // Back wall window and decorative panels.
 this.layer=3;if(eye[2]>-3.8){B([2.5,1.95,-3.67],[3.4,1.52,.09],'#3b536d');B([2.5,1.95,-3.61],[3.14,1.27,.06],'#85baca');B([2.5,1.95,-3.55],[.06,1.27,.035],'#dbe7e9');B([2.5,1.95,-3.55],[3.14,.06,.035],'#dbe7e9');}
 // Desk with monitor, legs, books and a lamp.
 this.layer=5;B([-1.6,.98,-2.45],[2.45,.16,1.1],'#af8765');for(let x of [-2.65,-.55])for(let z of [-2.85,-2.05])B([x,.48,z],[.13,.94,.13],'#415462');B([-1.55,1.23,-2.74],[.55,.08,.34],'#344651');B([-1.55,1.47,-2.74],[.13,.46,.12],'#344651');B([-1.55,1.72,-2.71],[1.05,.66,.12],'#243544');B([-1.55,1.72,-2.635],[.92,.54,.02],'#66a9bb');B([-1.5,1.09,-2.22],[.75,.05,.26],'#dbe4e5');for(let i=0;i<3;i++)B([-.72,1.1+i*.07,-2.6],[.34,.065,.29],['#6a9795','#b16d52','#d1c2a0'][i]);
 // Low shelving against left wall, and a planter.
 B([-4.48,.67,-.8],[.83,1.25,1.15],'#776e61');for(let y of [.28,.68,1.08])B([-4.03,y,-.8],[.07,.05,1.12],'#d4b18a');for(let i=0;i<5;i++)B([-4.38,.92,-1.21+i*.18],[.38,.34,.12],['#577d88','#d4ad75','#7e9290','#ac755f','#d5d9cb'][i]);
 C([4.35,.24,-2.8],[.57,.48,.57],'#c09370');for(let j=0;j<6;j++){let q=j*Math.PI/3;S('ball',I,[4.35+Math.cos(q)*.22,.76+(.05*(j%2)), -2.8+Math.sin(q)*.22],[.22,.65,.22],'#55896e',rz4(Math.cos(q)*.55))}E([4.35,1.02,-2.8],[.24,.65,.24],'#6da98a');
 // Ground shadows (stylized contact discs, not shadow mapping).
 const shadow=(x,z,sx,sz)=>{const l=this.layer;this.layer=4;C([x,.052,z],[sx,.018,sz],'#526b75');this.layer=l;};
 if(a.profile.capabilities.includes('energy.dock')){const [x,z]=worldPos({x:15,y:18});B([x,.12,z],[.93,.17,.87],'#2c4253');B([x,.34,z-.3],[.9,.52,.23],'#bac8cc');B([x,.57,z-.16],[.48,.05,.055],'#70f0c7');B([x,.22,z+.12],[.61,.04,.35],'#537c83')}
 B([DROP_MAT.x,.012,DROP_MAT.z],[.62,.024,.62],'#589b86');const cube=a.world.cube;if(cube)B([cube.x,cube.held?.85:.14,cube.z],[.25,.25,.25],'#e1b759');
 if(a.obstacle){const c=a.world.crate;B([c.x,.34,c.z],[.72,.62,.92],'#b88655');B([c.x,.66,c.z],[.78,.06,.98],'#d3a16d');B([c.x,.36,c.z+.48],[.28,.09,.02],'#e7c18b')}
 // Avatar marks the simulated user's location; no real sensor data.
 if(a.present){let [x,z]=[a.world.user.x,a.world.user.z];shadow(x,z,.75,.55);const H=translate4(x,0,z);for(let q of [-.16,.16]){S('box',H,[q,.37,0],[.22,.62,.25],'#3f536d');S('ball',H,[q,.08,.09],[.25,.16,.38],'#263642');S('ball',H,[q*2.2,1.08,0],[.18,.65,.19],'#6f8ab5',rz4(-q*1.3));}S('ball',H,[0,1.08,0],[.58,.82,.38],'#6f8ab5');S('ball',H,[0,1.65,0],[.38,.45,.38],'#e2b99b');S('ball',H,[0,1.8,-.035],[.4,.22,.38],'#4b4141');}
 const [x,z]=this.pos;shadow(x,z,this.kind==='pet'?1.05:.84,this.kind==='pet'?.8:.66);const walk=this.moving,osc=walk?Math.sin(this.phase):0,bob=walk?Math.abs(Math.sin(this.phase))*.035:0;if(this.kind==='desktop'){C([x,.34,z],[.72,.65,.72],'#405b68');C([x,.68,z],[1.05,.08,1.05],'#a8876c');}const art=a.body.articulation.snapshot(),profile=a.body.articulation.p;let root=mul4(translate4(x,this.kind==='desktop'?.72:art.height-(this.kind==='pet'?.50:.61),z),ry4(this.yaw));root=mul4(root,rx4(a.body.pitch??0));root=mul4(root,rz4(a.body.roll??0));const P=(k,p,s,col,rot=null,g=0)=>S(k,root,p,s,col,rot,g);
 const white='#ecf4f3',dark='#203340',joint='#576c78',light='#80f5e5',trim='#79a7ad';
 const drawLeg=(l,hipY,skin)=>{let hip=mul4(root,translate4(l.x,hipY,l.z));hip=mul4(hip,rx4(-l.q[0]));S('ball',hip,[0,0,0],[.18,.18,.18],joint);S('box',hip,[0,-profile.upper/2,0],[.16,profile.upper,.17],skin);let knee=mul4(hip,translate4(0,-profile.upper,0));knee=mul4(knee,rx4(-l.q[1]));S('ball',knee,[0,0,0],[.16,.16,.16],joint);S('box',knee,[0,-profile.lower/2,0],[.14,profile.lower,.15],skin);S('ball',knee,[0,-profile.lower,.035],[.22,.11,.28],dark);};
 if(this.kind==='desktop'){P('cyl',[0,.12,0],[.78,.22,.66],dark);P('cyl',[0,.27,0],[.53,.21,.53],white);P('ball',[0,.68,0],[.85,.83,.73],white);P('ball',[0,.69,.28],[.65,.59,.22],dark);for(let q of [-.14,.14])P('ball',[q,.72,.39],[.13,.19,.045],light,null,1);P('box',[0,.42,.35],[.19,.035,.035],trim);}
 else if(this.kind==='pet'){P('ball',[0,.57,-.08],[.73,.5,1.04],'#e6b68d');P('ball',[0,.75,.42],[.65,.62,.62],'#f2d7b8');P('ball',[0,.75,.68],[.48,.41,.2],dark);for(let q of [-.11,.11])P('ball',[q,.8,.78],[.09,.13,.035],light,null,1);for(let q of [-1,1]){P('ball',[q*.31,.92,.4],[.16,.43,.19],'#b78766',rz4(-q*.45));}for(const l of art.legs)drawLeg(l,.50,'#f1d0ad');P('ball',[0,.75,-.56],[.12,.14,.43],'#c49878',rx4(-.6));}
 else { // Small biped: animated hip/knee linkages and arms, facing +Z.
 for(const l of art.legs)drawLeg(l,.61,white);
 for(let q of [-1,1]){let swing=osc*q*.66; let arm=mul4(root,translate4(q*.37,1.02,0));arm=mul4(arm,rx4(-swing*.75));S('ball',arm,[0,0,0],[.24,.25,.24],joint);S('ball',arm,[0,-.2,0],[.2,.43,.24],white);S('ball',arm,[0,-.38,.015],[.18,.18,.22],dark);}
 P('ball',[0,.86,0],[.65,.65,.45],white);P('ball',[0,.92,.2],[.39,.36,.13],trim);P('box',[0,.93,.27],[.15,.04,.025],light,null,1);P('cyl',[0,1.15,0],[.22,.19,.22],joint);let head=mul4(root,translate4(0,1.42,.02));head=mul4(head,ry4(walk?0:Math.sin(t*.85)*.16));S('ball',head,[0,0,0],[.82,.65,.65],white);S('ball',head,[0,-.01,.24],[.69,.5,.25],dark);let blink=(t%4.7>4.55)?.17:1;for(let q of [-1,1]){S('ball',head,[q*.145,.015,.365],[.115,.17*blink,.04],light,null,1);S('cyl',head,[q*.39,0,0],[.21,.13,.21],trim,rz4(Math.PI/2));}S('box',head,[0,-.14,.35],[.14,.025,.025],light,null,.7);}
 if(this.software)this.paintPolys();
 }
 projectMesh(m,model,size,color,glow){
 const mv=mul4(this.vp,model),w=this.canvas.width,h=this.canvas.height,base=rgb(color),sun=norm3([-.55,1,.7]),fill=norm3([.8,.45,-.8]);
 const transform=(a,x,y,z)=>[a[0]*x+a[4]*y+a[8]*z+a[12],a[1]*x+a[5]*y+a[9]*z+a[13],a[2]*x+a[6]*y+a[10]*z+a[14],a[3]*x+a[7]*y+a[11]*z+a[15]];
 for(let i=0;i<m.p.length;i+=9){let x=(m.p[i]+m.p[i+3]+m.p[i+6])/3,y=(m.p[i+1]+m.p[i+4]+m.p[i+7])/3,z=(m.p[i+2]+m.p[i+5]+m.p[i+8])/3;let center=transform(model,x,y,z),n=[0,1,2].map(j=>(m.n[i+j]+m.n[i+j+3]+m.n[i+j+6])/(3*size[j]*size[j]));n=norm3([0,1,2].map(j=>model[j]*n[0]+model[j+4]*n[1]+model[j+8]*n[2]));if(dot3(n,sub3(this.eye,center.slice(0,3)))<0)continue;let ps=[];for(let j=0;j<9;j+=3){let q=transform(mv,m.p[i+j],m.p[i+j+1],m.p[i+j+2]);if(q[3]<.1)break;ps.push([(q[0]/q[3]+1)*w/2,(1-q[1]/q[3])*h/2,q[3]]);}if(ps.length!==3)continue;let lit=.54+.43*Math.max(0,dot3(n,sun))+.15*Math.max(0,dot3(n,fill));let f=lit*(1-glow)+glow;let c=base.map(v=>Math.round(Math.min(1,v*f)*255));this.polys.push({ps,layer:this.layer,d:ps.reduce((a,v)=>a+v[2],0)/3,col:`rgb(${c.join(",")})`});}
 }
 paintPolys(){let c=this.ctx;this.polys.sort((a,b)=>a.layer-b.layer||b.d-a.d);for(const {ps,col} of this.polys){c.beginPath();c.moveTo(ps[0][0],ps[0][1]);c.lineTo(ps[1][0],ps[1][1]);c.lineTo(ps[2][0],ps[2][1]);c.closePath();c.fillStyle=col;c.fill();c.strokeStyle=col;c.lineWidth=.65;c.stroke();}}
}
