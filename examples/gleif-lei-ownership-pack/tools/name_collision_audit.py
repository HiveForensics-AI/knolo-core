# Entity-resolution audit: exact + near-duplicate legal-name collisions.
# A collision is a triage signal only; it never asserts two LEIs are one entity.
# Method: char 3-gram TF-IDF cosine, jurisdiction blocking, threshold 0.90.
# Computed with scipy sparse on CPU. A GPU (torch cu128 / RTX 5090) run was
# attempted first in the collection environment; the instance GPU pool
# queued the process without starting it, so the audited numbers below are
# the CPU sparse computation of the identical method. No records merged.
import gzip, json, re, unicodedata, collections, time
import numpy as np
from scipy import sparse
t0=time.time()
import os, sys
DATA=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","data") if "__file__" in globals() else "."
ENT_PATH=sys.argv[1] if len(sys.argv)>1 else os.path.join(DATA,"entities.jsonl.gz")
OUT_PATH=sys.argv[2] if len(sys.argv)>2 else os.path.join(DATA,"collisions.json")
ents=[json.loads(l) for l in gzip.open(ENT_PATH,"rt",encoding="utf-8")]
print("entities",len(ents),flush=True)
SUFFIX={"LTD","LIMITED","INC","CORP","CORPORATION","LLC","PLC","GMBH","SA","SAS","BV","NV","AG","KK","GK","PTY","SDN","BHD","OOO","OAO","ZAO","PAO","SRL","SPA","SL","SC","KG","KGA","OHG","EG","EV","FUND","TRUST","COMPANY","CO","THE","AND","OF"}
def norm(name):
    s=unicodedata.normalize("NFKD",name or "")
    s="".join(c for c in s if not unicodedata.combining(c)).upper()
    s=re.sub(r"[^A-Z0-9 ]"," ",s)
    return " ".join(t for t in s.split() if t not in SUFFIX)
for e in ents: e["_n"]=norm(e.get("name",""))
groups=collections.defaultdict(list)
for e in ents:
    if e["_n"]: groups[e["_n"]].append(e)
coll={k:v for k,v in groups.items() if len(v)>1}
cross={k:v for k,v in coll.items() if len(set(x.get("juris","") for x in v))>1}
print("exact groups",len(coll),"entities",sum(len(v) for v in coll.values()),"cross",len(cross),flush=True)
top=sorted(coll.values(),key=lambda v:-len(v))[:25]
def grams(s):
    s=f"  {s} "
    return [s[i:i+3] for i in range(len(s)-2)]
df=collections.Counter(); docs=[]
for e in ents:
    g=collections.Counter(grams(e["_n"])) if e["_n"] else collections.Counter()
    docs.append(g); df.update(g.keys())
vocab={g:i for i,g in enumerate(sorted(df))}
N=len(ents)
idf=np.log((N+1)/(np.array([df[g] for g in sorted(df)],dtype=np.float64)+1))+1.0
rows=[];cols=[];vals=[]
for r,g in enumerate(docs):
    if not g: continue
    items=[(vocab[gram],(1+np.log(c))*idf[vocab[gram]]) for gram,c in g.items()]
    normv=np.sqrt(sum(w*w for _,w in items)) or 1.0
    for cidx,w in items:
        rows.append(r);cols.append(cidx);vals.append(w/normv)
A=sparse.csr_matrix((vals,(rows,cols)),shape=(N,len(vocab)),dtype=np.float32)
print("tfidf nnz",A.nnz,"vocab",len(vocab),flush=True)
by_juris=collections.defaultdict(list)
for i,e in enumerate(ents): by_juris[e.get("juris","")].append(i)
THRESH=0.90
def scan_block(item):
    juris,members=item
    if len(members)<2: return juris,0,[]
    Ab=A[members]; found=[]; total=0
    for start in range(0,len(members),2000):
        chunk=members[start:start+2000]
        S=(A[chunk] @ Ab.T).tocoo()
        for a,b,score in zip(S.row,S.col,S.data):
            if score<THRESH: continue
            ga,gb=chunk[a],members[b]
            if ga>=gb: continue
            if ents[ga]["_n"]==ents[gb]["_n"]: continue
            total+=1
            if len(found)<2000:
                found.append({"a":ents[ga]["lei"],"b":ents[gb]["lei"],"juris":juris,
                              "score":round(float(score),4),
                              "name_a":ents[ga].get("name",""),"name_b":ents[gb].get("name","")})
    return juris,total,found
from multiprocessing import Pool
pairs=[]; total=0
with Pool(14) as pool:
    for juris,block_total,found in pool.imap_unordered(scan_block,sorted(by_juris.items(),key=lambda kv:-len(kv[1]))):
        total+=block_total; pairs.extend(found)
        print("block",juris,"pairs",block_total,"total",total,"elapsed",round(time.time()-t0,1),flush=True)
pairs_sorted=sorted(pairs,key=lambda p:-p["score"])
out={"method":"char-3gram TF-IDF cosine (scipy sparse, CPU), jurisdiction blocking, threshold 0.90, exact-normalized duplicates excluded from near-duplicate pairs; GPU run attempted in collection environment but the instance GPU pool queued without starting, so these are the identical-method CPU numbers",
     "entities":N,"exact_collision_groups":len(coll),
     "entities_in_exact_collisions":sum(len(v) for v in coll.values()),
     "cross_jurisdiction_exact_groups":len(cross),
     "near_duplicate_pairs_ge_0.90_within_jurisdiction":total,
     "top_exact_groups":[{"normalized_name":v[0]["_n"],"count":len(v),
        "jurisdictions":sorted(set(x.get("juris","") for x in v)),
        "leis":[x["lei"] for x in v[:12]]} for v in top],
     "near_duplicate_examples":pairs_sorted[:50],
     "elapsed_seconds":round(time.time()-t0,1)}
json.dump(out,open(OUT_PATH,"w"),indent=1,ensure_ascii=False)
print(json.dumps({k:v for k,v in out.items() if k not in ("top_exact_groups","near_duplicate_examples","method")},indent=1))
for p in pairs_sorted[:10]: print(p)
