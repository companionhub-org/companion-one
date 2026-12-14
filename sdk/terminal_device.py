"""Independent V3 notification terminal. Python standard library only; no One/Virtual imports.
A local JSONL receipt is the simulated external effect, not delivery to a person.
"""
import argparse, json, sys, time, uuid
p=argparse.ArgumentParser()
p.add_argument('--id', default='terminal')
p.add_argument('--receipts', required=True)
p.add_argument('--delay-ms', type=int, default=0)
p.add_argument('--disconnect-before-execute', action='store_true')
p.add_argument('--disconnect-after-effect', action='store_true')
a=p.parse_args()
if not 0 <= a.delay_ms <= 10000: p.error('invalid delay')
cap='communication.notification'
manifest=dict(protocol=3,id=a.id,environment='terminal-inbox',session=uuid.uuid4().hex,capabilities=[cap],permissions=[cap])
seq=-1; last=0; op=None; pending=None; evidence={}; seen=set()
def handle(method, params):
    global seq, op, pending, evidence
    if method=='hello': pass
    elif method=='poll':
        if op and op['status']=='running':
            with open(a.receipts,'a',encoding='utf-8') as f:
                f.write(json.dumps(pending,ensure_ascii=False)+'\n')
                f.flush()
            if a.disconnect_after_effect: sys.exit(0)
            evidence[op['goal']]={'delivered':True}
            op['status']='succeeded'
        wanted={g['id'] for g in params['goals']}
        evidence={k:v for k,v in evidence.items() if k in wanted}
    elif method=='execute':
        if a.disconnect_before_execute: sys.exit(0)
        if op is not None or params['action']!='notify' or params['capability']!=cap or params['operation'] in seen: raise ValueError('unsupported or duplicate operation')
        g=params['goal']; oid=params['operation']; seen.add(oid)
        if len(seen)>10000: raise ValueError('session limit')
        text=g['payload'].get('text','')
        if not isinstance(text,str) or len(text)>10000: raise ValueError('invalid text')
        op=dict(id=oid,goal=g['id'],action='notify',status='running')
        pending=dict(goal=g['id'],text=text,device=a.id,session=manifest['session'])
    elif method=='cancel':
        if op and params['operation']!=op['id']: raise ValueError('wrong cancellation')
        op=None; pending=None
    else: raise ValueError('unknown method')
    seq+=1
    return dict(seq=seq,manifest=manifest,observation={'facts':{}},evidence=evidence,operation=op)
for line in sys.stdin.buffer:
    rid=None
    try:
        if len(line)>262144: raise ValueError('oversize')
        r=json.loads(line); rid=r['id']
        if r['v']!=3 or type(rid) is not int or rid<=last: raise ValueError('invalid sequence')
        last=rid
        if a.delay_ms: time.sleep(a.delay_ms/1000)
        result=handle(r['method'],r['params'])
        reply=dict(v=3,id=rid,ok=True,result=result)
    except Exception as e: reply=dict(v=3,id=rid,ok=False,error=str(e)[:200])
    print(json.dumps(reply,ensure_ascii=False,allow_nan=False),flush=True)
