"""Standalone V3 educational simulations. No imports from One Core, hardware or OS actions."""
import argparse, json, sys, uuid, pathlib, time
CAT=json.loads(pathlib.Path(__file__).with_name('embodiments.json').read_text())
CAP={'find':'perception.locate','approach':'mobility.approach','speak':'communication.speech','notify':'communication.notification','signal':'communication.confirmedSignal','dock':'energy.dock','inspect':'perception.inspect','explore':'mobility.explore','scan_target':'perception.scanTarget','search_target':'mobility.searchTarget','pick_object':'manipulation.pick','place_object':'manipulation.place'}
class Body:
 def __init__(self, profile):
  self.profile=profile; self.cfg=CAT[profile]; self.seq=-1; self.op=None; self.pending=None; self.evidence={}; self.last_op=0
  self.state={'position':[0,0], 'altitude':0, 'energy':100, 'located':False, 'near':False, 'target':False, 'held':False,'placed':False,'visited':[], 'inbox':[], 'inspections':0}
  caps=[CAP[x] for x in self.cfg['actions']];self.manifest=dict(protocol=3,id='sim-'+profile,environment=self.cfg['environment'],session=uuid.uuid4().hex,capabilities=caps,permissions=caps)
 def effect(self,action,payload):
  s=self.state; effect={}
  if action!='dock' and s['energy']<3: raise ValueError('battery depleted')
  if action=='find': s['located']=True; effect={'userLocated':True}
  elif action=='approach':
   if not s['located']: raise ValueError('visitor not located')
   s['position']=[2,1];s['near']=True;effect={'userNear':True}
  elif action in ('speak','signal','notify'):
   if action!='notify' and not s['near']: raise ValueError('visitor too far')
   msg=payload.get('text','Synthetic demonstration');
   if not isinstance(msg,str) or len(msg)>1000: raise ValueError('invalid message')
   s['inbox'].append(msg);s['inbox']=s['inbox'][-20:];effect={'delivered':True}
  elif action=='dock': s['position']=[0,0];s['altitude']=0;s['energy']=100;effect={'charged':True}
  elif action=='inspect': s['inspections']+=1;effect={'inspected':True}
  elif action=='explore':
   s['visited']=[[1,0],[1,1],[2,1]] if self.profile=='drone' else [[0,1],[1,1],[2,2]];s['position']=s['visited'][-1];s['altitude']=3 if self.profile=='drone' else 0;effect={'explored':True}
  elif action in ('scan_target','search_target'):
   if action=='search_target': s['visited']=[[0,1],[1,1],[2,2]];s['position']=[2,2]
   s['target']=True;effect={'targetObserved':True}
  elif action=='pick_object':
   if not s['target'] or s['held']: raise ValueError('grasp precondition failed')
   s['held']=True;s['placed']=False;effect={'objectHeld':True,'objectPlaced':False}
  elif action=='place_object':
   if not s['held']: raise ValueError('no object held')
   s['held']=False;s['placed']=True;effect={'objectHeld':False,'objectPlaced':True}
  else: raise ValueError('unsupported action')
  if action!='dock': s['energy']-=3
  return effect
 def handle(self,method,p):
  if method=='hello':
   if self.seq!=-1: raise ValueError('already connected')
  elif self.seq<0: raise ValueError('hello required')
  elif method=='poll':
   wanted={g['id'] for g in p['goals']};self.evidence={k:v for k,v in self.evidence.items() if k in wanted}
   if self.op and self.op['status']=='running':
    try:
     effect=self.effect(self.op['action'],self.pending);self.evidence.setdefault(self.op['goal'],{}).update(effect);self.op['status']='succeeded'
    except ValueError as e: self.op.update(status='failed',reason=str(e))
  elif method=='execute':
   action=p['action'];oid=p['operation'];g=p['goal'];num=int(oid[3:])
   if self.op or action not in self.cfg['actions'] or p['capability']!=CAP[action] or oid!='op-'+str(num) or num<=self.last_op or not isinstance(g['payload'],dict): raise ValueError('invalid or duplicate operation')
   self.last_op=num;self.op=dict(id=oid,goal=g['id'],action=action,status='running');self.pending=g['payload']
  elif method=='cancel':
   if self.op and p['operation']!=self.op['id']: raise ValueError('wrong operation')
   self.op=None;self.pending=None
  else: raise ValueError('unknown method')
  self.seq+=1;s=self.state
  facts={}
  if 'find' in self.cfg['actions']: facts.update(userLocated=s['located'],userNear=s['near'])
  if any(x in self.cfg['actions'] for x in ('scan_target','search_target')): facts['targetObserved']=s['target']
  if 'pick_object' in self.cfg['actions']: facts.update(objectHeld=s['held'],objectPlaced=s['placed'])
  # Diagnostic state contains synthetic information only. Core ignores it.
  return dict(seq=self.seq,manifest=self.manifest,observation={'facts':facts,'telemetry':{'energy':s['energy']},'simulation':s},evidence=self.evidence,operation=self.op)
def main():
 p=argparse.ArgumentParser();p.add_argument('profile',choices=CAT);p.add_argument('--delay-ms',type=int,default=0);a=p.parse_args();b=Body(a.profile);last=0
 if not 0<=a.delay_ms<=10000: p.error('invalid delay')
 while True:
  line=sys.stdin.buffer.readline(262146)
  if not line: break
  if len(line)>262144 or not line.endswith(b'\n'): break
  rid=None
  try:
   r=json.loads(line);rid=r['id']
   if r['v']!=3 or type(rid) is not int or rid<=last or not isinstance(r['params'],dict): raise ValueError('invalid envelope')
   last=rid
   if a.delay_ms: time.sleep(a.delay_ms/1000)
   reply=dict(v=3,id=rid,ok=True,result=b.handle(r['method'],r['params']))
  except (ValueError,KeyError,TypeError) as e: reply=dict(v=3,id=rid,ok=False,error=str(e)[:200])
  print(json.dumps(reply,allow_nan=False),flush=True)
if __name__=='__main__': main()
