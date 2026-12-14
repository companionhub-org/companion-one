"""Reference V3 adapter, Python stdlib only. Simulated inbox/inspection, no hardware."""
import argparse
import json
import sys
import uuid

p = argparse.ArgumentParser()
p.add_argument('--id', default='python-inbox')
p.add_argument('--mode', choices=['inbox', 'inspection', 'both'], default='both')
p.add_argument('--deny', action='store_true')
p.add_argument('--fault', choices=['none', 'stale', 'wrong-operation', 'disconnect', 'no-cancel', 'no-evidence'], default='none')
args = p.parse_args()
caps = {'inbox': ['communication.notification'], 'inspection': ['perception.inspect'], 'both': ['communication.notification','perception.inspect']}[args.mode]
permissions = [] if args.deny else caps[:]
manifest = dict(protocol=3,id=args.id,environment='external-process',session=uuid.uuid4().hex,capabilities=caps,permissions=permissions)
seq = -1
last_id = 0
op = None
receipts = {}
requested = set()
actions = {'notify': ('communication.notification','delivered'), 'inspect': ('perception.inspect','inspected')}
seen = set()

def frame():
    global seq
    seq += 1
    return dict(seq=seq if args.fault != 'stale' else 0,manifest=manifest,observation={'facts':{}},evidence={k:v for k,v in receipts.items() if k in requested},operation=op)

def handle(method, params):
    global op, requested
    if method == 'hello':
        return frame()
    if method == 'poll':
        requested = {g['id'] for g in params['goals']}
        if op and op['status'] == 'running':
            if actions[op['action']][0] not in permissions:
                op.update(status='failed',reason='permission_changed')
            else:
                op['status'] = 'succeeded'
                if args.fault != 'no-evidence':
                    receipts.setdefault(op['goal'], {})[actions[op['action']][1]] = True
        return frame()
    if method == 'execute':
        if args.fault == 'disconnect':
            sys.exit(0)
        assert op is None, 'Operation already active'
        action, goal, oid = params['action'],params['goal'],params['operation']
        assert oid not in seen and len(seen) < 10000, 'Duplicate operation or session limit'
        assert action in actions and actions[action][0] == params['capability'] and params['capability'] in permissions, 'Permission denied'
        seen.add(oid)
        requested.add(goal['id'])
        op = dict(id=oid if args.fault != 'wrong-operation' else 'unexpected',goal=goal['id'],action=action,status='running')
        return frame()
    if method == 'cancel':
        assert op is None or params['operation'] == op['id'], 'Incorrect cancellation ID'
        if args.fault != 'no-cancel':
            op = None
        return frame()
    raise ValueError('Unknown method')

for line in sys.stdin.buffer:
    rid = None
    try:
        if len(line)>262144: raise ValueError('Oversized request')
        req = json.loads(line)
        rid = req['id']
        assert req['v']==3 and type(rid) is int and rid>last_id, 'Version or sequence mismatch'
        last_id = rid
        result = handle(req['method'],req['params'])
        reply = dict(v=3,id=rid,ok=True,result=result)
    except Exception as exc:
        reply = dict(v=3,id=rid,ok=False,error=str(exc)[:200])
    print(json.dumps(reply,ensure_ascii=False,allow_nan=False),flush=True)
