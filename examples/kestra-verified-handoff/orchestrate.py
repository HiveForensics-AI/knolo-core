"""Local synthetic Kestra–Knolo integration, no model calls or network."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path
from receiver import run, search
from review_gate import gate, load, verify_and_cite, INTENDED_QUERY, OTHER_QUERY, EXPECTED

HERE = Path(__file__).resolve().parent
EVID = HERE / 'evidence'
SCENARIOS = {
    'valid': (INTENDED_QUERY, EXPECTED),
    'unrelated': (OTHER_QUERY, EXPECTED),
    'partial': (INTENDED_QUERY, {'format':'label-format-v2', 'renderer':'renderer-v1'}),
    'corrupt': (INTENDED_QUERY, EXPECTED),
}

def dump(path, data):
    Path(path).write_text(json.dumps(data, indent=2, ensure_ascii=False)+'\n', encoding='utf-8')

def output(data):
    print('::'+json.dumps({'outputs':data}, separators=(',', ':'))+'::')

def checked_image(home):
    summary=load(EVID/'summary.json')
    image=home/'skills.v5'; shutil.copyfile(EVID/'skills.v5', image)
    if hashlib.sha256(image.read_bytes()).hexdigest()!=summary['sha256']:
        raise RuntimeError('pack pin mismatch')
    return image,summary

def prove(scenario):
    query,plan=SCENARIOS[scenario]
    with tempfile.TemporaryDirectory(prefix='kestra-knolo-') as d:
        home=Path(d); image,summary=checked_image(home)
        policy=home/'policy.json'; shutil.copyfile(EVID/'policy.json',policy)
        config=home/'knolo-mcp.json'; audit=home/'audit'; audit.mkdir()
        run('knolo',['verify',image],home)
        run('knolo',['mount','add','sha256:'+summary['sha256'],'--path',image,'--policy',policy,'--config',config,'--id','skills','--agent','receiver','--audit-dir',audit],home)
        receipt_id,actual=search(config,home,query,require_current=query==INTENDED_QUERY)
        out=Path('receipt.json').resolve()
        run('knolo',['receipt','export',receipt_id,'--config',config,'--out',out,'--redact'],home)
        if scenario=='corrupt':
            # Corrupt an expendable synthetic receipt copy, not the source pack.
            bundle=load(out); bundle['receipt']['query']=OTHER_QUERY; dump(out,bundle)
        dump('observations.json', {'scenario':scenario,'query':query,'plan':plan,'hits':actual['hits'],'receiptId':receipt_id})
        output({'scenario':scenario,'hits':len(actual['hits']),'receiptId':receipt_id})

def decide(scenario):
    query,plan=SCENARIOS[scenario]
    obs=load('observations.json'); bundle=load('receipt.json')
    if obs['scenario']!=scenario or obs['query']!=query or obs['plan']!=plan:
        raise RuntimeError('observation does not bind to declared scenario')
    with tempfile.TemporaryDirectory(prefix='kestra-knolo-verify-') as d:
        home=Path(d); image,summary=checked_image(home)
        receipt=Path('receipt.json').resolve()
        verified=run('knolo',['receipt','verify',receipt,'--pack',image],home,check=False)
        if verified.returncode!=0:
            result={'id':scenario,'verdict':'HOLD','receiptId':obs['receiptId'],'reason':'Knolo CLI rejected receipt','verifyExitCode':verified.returncode}
        else:
            proof=verify_and_cite(receipt,image,home)
            candidate={'id':scenario,'title':scenario,'plan':plan,'receipt':'fresh'}
            result=gate(candidate,{'bundle':bundle,**proof,'hits':obs['hits']},load(EVID/'review.json'),summary)
            result.update({'receiptId':obs['receiptId'],'verify':proof['verify'],'cite':proof['cite']})
            if (obs['receiptId']!=bundle['receipt']['receiptId'] or proof['verify'].get('receiptId')!=obs['receiptId']):
                result['verdict']='HOLD'; result['reason']='receipt identity mismatch'
    dump('decision.json',result)
    output({'scenario':scenario,'verdict':result['verdict'],'receiptId':obs['receiptId']})

def release(scenario):
    result=load('decision.json')
    if scenario!='valid' or result.get('verdict')!='ALLOW' or result.get('id')!=scenario or result.get('plan')!=EXPECTED:
        raise RuntimeError('unexpected release decision')
    # A harmless artifact, not any real-world approval or action.
    dump('handoff.json',{'scenario':scenario,'receiptId':result['receiptId'],'handoff':EXPECTED,'status':'synthetic-reviewed'})
    output({'released':True})

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('stage',choices=['prove','decide','release']); p.add_argument('--scenario',choices=SCENARIOS,default=os.getenv('DEMO_SCENARIO')); a=p.parse_args()
    if a.scenario is None: p.error('scenario required')
    {'prove':prove,'decide':decide,'release':release}[a.stage](a.scenario)
