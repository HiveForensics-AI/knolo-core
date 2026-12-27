"""Produce and independently consume the reviewed pack using real Knolo CLIs and MCP."""
from __future__ import annotations
import hashlib
import json
import os
import selectors
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
BIN = HERE / 'node_modules' / '.bin'

def run(tool, args, home, *, check=True):
    env = {'PATH': os.environ['PATH'], 'HOME': str(home)}
    p = subprocess.run([str(BIN/tool), *map(str,args)], env=env, cwd=HERE,
                       text=True, capture_output=True, timeout=60)
    if check and p.returncode:
        raise RuntimeError(f'{tool} {args[0]}: {p.stderr[-1500:]} {p.stdout[-1500:]}')
    return p

def search(config, home, query="library label handoff format renderer", *, require_current=True):
    with subprocess.Popen([str(BIN/'knolo-mcp'), '--config',str(config)],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          env={'PATH':os.environ['PATH'],'HOME':str(home)}, text=False) as server:
        selector=selectors.DefaultSelector(); selector.register(server.stdout,selectors.EVENT_READ)
        buffer=b''
        def request(method, params=None, ident=None):
            nonlocal buffer
            msg={'jsonrpc':'2.0','method':method}
            if params is not None: msg['params']=params
            if ident is not None: msg['id']=ident
            server.stdin.write((json.dumps(msg)+'\n').encode()); server.stdin.flush()
            if ident is None: return
            while True:
                while b'\n' in buffer:
                    line,buffer=buffer.split(b'\n',1)
                    if not line.strip(): continue
                    response=json.loads(line)
                    if response.get('id')==ident:
                        assert 'error' not in response,response
                        return response['result']
                if not selector.select(timeout=90): raise TimeoutError(method)
                chunk=os.read(server.stdout.fileno(),65536)
                if not chunk: raise RuntimeError('MCP server exited')
                buffer+=chunk
        try:
            request('initialize',{'protocolVersion':'2025-11-25','capabilities':{},'clientInfo':{'name':'handoff-receiver','version':'1.0'}},1)
            request('notifications/initialized')
            tools=request('tools/list',{},2)
            assert 'knolo_search' in [t['name'] for t in tools['tools']]
            result=request('tools/call',{'name':'knolo_search','arguments':{'query':query,'imageIds':['skills']}},3)
            assert not result.get('isError'),result
            actual=result['structuredContent']
            serialized=json.dumps(actual['hits'])
            if require_current:
                assert 'label-format-v2' in serialized and 'renderer-v2' in serialized,actual
                assert 'label-format-v1' not in serialized and 'label-format-v3' not in serialized
            return actual['receipts'][0]['receiptId'], actual
        finally:
            selector.close(); server.terminate()
            try: server.wait(timeout=5)
            except subprocess.TimeoutExpired: server.kill(); server.wait()

def main(out):
    with tempfile.TemporaryDirectory(prefix='handoff-knolo-') as temp:
        base=Path(temp); pub=base/'publisher'; rec=base/'receiver'; pub.mkdir();rec.mkdir()
        managed=pub/'managed';managed.mkdir(); config=pub/'box.config.json'
        run('knolo-box',['init','--config',config,'--skills',out/'skills','--managed-skills',managed,'--agent','publisher'],pub)
        run('knolo-box',['build','--config',config],pub)
        package=pub/'.knolo'/'box'; pin=json.loads((package/'pins.json').read_text())['scopes']['skills']
        # Pack only reviewed original skill text. No memory or transcripts exported.
        export=pub/'export';run('knolo-box',['export','--config',config,'--out',export,'--license','Apache-2.0'],pub)
        image=out/'skills.v5'; shutil.copyfile(export/'skills.v5',image)
        policy=out/'policy.json';shutil.copyfile(package/'policy.json',policy)
        assert hashlib.sha256(image.read_bytes()).hexdigest()==pin['sha256']
        rec_image=rec/'skills.v5';shutil.copyfile(image,rec_image)
        rec_policy=rec/'policy.json';shutil.copyfile(policy,rec_policy)
        rec_config=rec/'knolo-mcp.json';audit=rec/'audit';audit.mkdir()
        run('knolo',['verify',rec_image],rec)
        run('knolo',['mount','add','sha256:'+pin['sha256'],'--path',rec_image,'--policy',rec_policy,'--config',rec_config,'--id','skills','--agent','receiver','--audit-dir',audit],rec)
        rid,actual=search(rec_config,rec)
        receipt=out/'handoff.receipt.json'
        run('knolo',['receipt','export',rid,'--config',rec_config,'--out',receipt,'--redact'],rec)
        for name in ('verify','cite'):
            cmd=run('knolo',['receipt',name,receipt,'--pack',rec_image],rec)
            value=json.loads(cmd.stdout)
            if name=='verify':
                assert value['ok'] is True and value['decision']=='allow'
                assert value['byteSha256']==pin['sha256'] and value['stateRoot']==pin['stateRoot']
            else:
                assert value['pack']['byteSha256']==pin['sha256'] and value['pack']['stateRoot']==pin['stateRoot']
            (out/(name+'.json')).write_text(cmd.stdout,encoding='utf-8')
        corrupt=rec/'changed.v5';corrupt.write_bytes(rec_image.read_bytes()+b'\n')
        rejected=run('knolo',['receipt','verify',receipt,'--pack',corrupt],rec,check=False)
        assert rejected.returncode!=0, 'Changed image unexpectedly verified'
        summary={'sha256':pin['sha256'],'stateRoot':pin['stateRoot'],'query_receipt_id':rid,
                 'verified':True,'cited':True,'changed_image_rejected':True,
                 'approved_content_retrieved':True,'rejected_content_retrieved':False}
        (out/'summary.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf-8')
        print(json.dumps(summary,indent=2))
if __name__ == '__main__': main(Path(sys.argv[1]).resolve())
