# SPDX-License-Identifier: Apache-2.0
"""Synthetic Knolo MCP to Memora ranked check, no credentials or models."""
from __future__ import annotations
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
VERSIONS = {
    'refund-v1': ('refund', 'refundpolicy annual plan window 60 days revision one'),
    'refund-v2': ('refund', 'refundpolicy annual plan window 30 days revision two'),
    'invoice-v1': ('invoice', 'invoicepolicy billing document within 10 days revision one'),
    'invoice-v2': ('invoice', 'invoicepolicy billing document within 2 days revision two'),
}
# Labels fixed independently of the observed results. Both v2 versions are approved.
QUESTIONS = {'refund': ('refundpolicy', 'refund-v2'), 'invoice': ('invoicepolicy', 'invoice-v2')}
PACKS = {'before': ('refund-v2', 'invoice-v1'), 'after': ('refund-v1', 'invoice-v2'),
         'fixed': ('refund-v2', 'invoice-v2')}

def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()

# Known source+locator+version text is fixed from the synthetic fixture, not inferred from hit rank.
def known_content(name: str, body: str) -> str:
    return f'source: skills/{name}/SKILL.md\nlocator: lines 1-2\n\n{body}'

REGISTRY = {digest(known_content(*value)): revision for revision, value in VERSIONS.items()}

def call(p, id, method, params=None):
    request = {'jsonrpc': '2.0', 'method': method}
    if id is not None:
        request['id'] = id
    if params is not None:
        request['params'] = params
    p.stdin.write(json.dumps(request)+'\n')
    p.stdin.flush()
    if id is None:
        return
    while True:
        line = p.stdout.readline()
        if not line:
            raise RuntimeError('Unexpected MCP EOF')
        msg = json.loads(line)
        if msg.get('id') == id:
            if 'error' in msg or msg['result'].get('isError'):
                raise ValueError(f'MCP request failed: {method}')
            return msg['result']

def check_identity(hit, got, root, registry=REGISTRY):
    if any(got[k] != hit[k] for k in ('imageId','objectId','stateRoot','kind')):
        raise ValueError('MCP get differs from hit')
    if hit['stateRoot'] != root or hit['imageId'] != 'skills' or hit['kind'] != 'chunk':
        raise ValueError('Unexpected image or pin')
    revision = registry.get(digest(got['content']))
    if not revision:
        raise ValueError('Unknown revision')
    return revision

def capture(name, root, out, bins):
    root.mkdir()
    (root/'managed').mkdir()
    for revision in PACKS[name]:
        skill, body = VERSIONS[revision]
        destination = root/'skills'/skill/'SKILL.md'
        destination.parent.mkdir(parents=True)
        destination.write_text(body+'\n')
    env = {'PATH':os.environ['PATH'], 'HOME':str(root)}
    box, cli, mcp = (str(bins/x) for x in ('knolo-box','knolo','knolo-mcp'))
    config = root/'box.config.json'
    def run(*args):
        r = subprocess.run(args,env=env,text=True,capture_output=True,check=True,timeout=60)
        return json.loads(r.stdout) if r.stdout.strip().startswith('{') else r.stdout
    run(box,'init','--config',str(config),'--skills',str(root/'skills'),
        '--managed-skills',str(root/'managed'),'--agent',name)
    run(box,'build','--config',str(config))
    img = root/'.knolo/box/skills.v5'
    cfg = root/'.knolo/box/knolo-mcp.json'
    pin = run(cli,'verify',str(img))
    assert pin['verified'] is True
    conf = json.loads(cfg.read_text())
    assert len(conf['mounts']) == 1 and conf['mounts'][0]['id'] == 'skills'
    expected_root = pin['stateRoot']
    assert conf['mounts'][0]['stateRoot'] == expected_root
    sha = hashlib.sha256(img.read_bytes()).hexdigest()
    assert conf['mounts'][0]['sha256'] == sha
    p = subprocess.Popen([mcp,'--config',str(cfg)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env=env)
    rows, receipts = [], []
    try:
        init = call(p,1,'initialize',{'protocolVersion':'2025-11-25','capabilities':{},
                                      'clientInfo':{'name':'memora-demo','version':'0.1.0'}})
        assert init['serverInfo']['name'] == 'knolo'
        call(p,None,'notifications/initialized')
        for i,(case,(query,expected)) in enumerate(QUESTIONS.items()):
            searched = call(p,3+i,'tools/call',{'name':'knolo_search','arguments':{
                'query':query,'imageIds':['skills'],'limit':1}})['structuredContent']
            assert len(searched['hits']) == len(searched['receipts']) == 1
            hit = searched['hits'][0]
            receipt = searched['receipts'][0]
            assert receipt['receiptId'] == hit['receiptId']
            for key in ('stateRoot','planRoot','resultRoot'):
                assert receipt[key] == hit[key]
            got = call(p,20+i,'tools/call',{'name':'knolo_get','arguments':{
                k:hit[k] for k in ('imageId','objectId','stateRoot')}})['structuredContent']
            revision = check_identity(hit,got,expected_root)
            rid = receipt['receiptId']
            audit = json.loads((Path(conf['auditDir'])/(rid+'.json')).read_text())
            assert audit['query'] == query
            assert audit['stateRoot'] == expected_root and audit['byteSha256'] == sha
            assert audit['queryResult']['hits'] == [{'objectId':hit['objectId'],'kind':'chunk'}]
            assert audit['authorization']['decision'] == 'allow'
            bundle = out/(name+'-'+case+'.receipt.json')
            run(cli,'receipt','export',rid,'--config',str(cfg),'--out',str(bundle))
            checked = run(cli,'receipt','verify',str(bundle),'--pack',str(img))
            cited = run(cli,'receipt','cite',str(bundle),'--pack',str(img))
            assert checked['ok'] is True and checked['integrity'] == 'record-and-replay'
            assert checked['stateRoot'] == expected_root and checked['byteSha256'] == sha
            assert cited['version'] == 'knolo-verified-answer-v1'
            assert cited['pack']['stateRoot'] == expected_root
            assert cited['pack']['byteSha256'] == sha
            receipts.append({'case':case,'receipt':rid,'objectId':hit['objectId'],
                             'stateRoot':expected_root,'byteSha256':sha,'verify':checked,'cite':cited})
            rows.append({'id':case,'relevant':[expected],'retrieved':[revision]})
    finally:
        p.terminate()
        p.wait(timeout=10)
    (out/(name+'.jsonl')).write_text(''.join(json.dumps(row)+'\n' for row in rows))
    (out/(name+'-proof.json')).write_text(json.dumps(receipts,indent=2)+'\n')
    (out/(name+'.v5')).write_bytes(img.read_bytes())
    return rows

def main():
    out = Path(sys.argv[1]).resolve()
    out.mkdir()
    bins = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else HERE/'node_modules/.bin'
    with TemporaryDirectory(prefix='memora-knolo-') as scratch:
        for name in PACKS:
            capture(name,Path(scratch)/name,out,bins)
    for name,expected in [('after',1),('fixed',0)]:
        p = subprocess.run([sys.executable,str(HERE/'ranked_diff.py'),str(out/'before.jsonl'),
                            str(out/(name+'.jsonl')),'--k','1','--json'],capture_output=True,text=True)
        assert p.returncode == expected, p.stderr
        result = json.loads(p.stdout)
        assert result['recall_before']==0.5
        assert result['recall_after'] == (0.5 if name=='after' else 1.0)
        assert len(result['worse'])==expected
        (out/(name+'-memora.json')).write_text(p.stdout)
        print(name, 'exit',p.returncode,'recall',result['recall_before'],'→',result['recall_after'],
              'worse',len(result['worse']),'better',len(result['better']))
    # Validate wrong pack gives non-zero (without trying to bypass the proof).
    r = subprocess.run([str(bins/'knolo'),'receipt','verify',str(out/'before-refund.receipt.json'),
                        '--pack',str(out/'after.v5')],capture_output=True,text=True)
    assert r.returncode != 0
    print('wrong image rejected, 6 valid receipts verified and cited')
if __name__=='__main__':
    main()
