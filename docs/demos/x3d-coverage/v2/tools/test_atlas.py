"""python3 test_atlas.py : the parts of atlas.py that could go wrong without anybody seeing it."""
import copy, json, os, re
import atlas as a
D = json.load(open(a.DATA, encoding='utf8')); N = D['nodes']; see = [r for r in N if r['see']]; C = a.counts(N); P = a.page(D)
assert len(N) == 260 and len({r['n'] for r in N}) == 260
for e, _ in a.ENGINES: assert sum(C[e].values()) == len(see), (e, C[e])                        # no node is lost between the run and the page
assert not re.search('%%', P) and len(re.findall(r'<tr id="n-', P)) == 260
assert os.path.getsize(a.V + '/img/sheet.jpg') > 100000
B = copy.deepcopy(D); r = next(r for r in B['nodes'] if r['n'] == 'Box'); r['g']['three'] = ['differs', 99.0]   # a planted fault must be seen
assert a.moved(D, B) == ['Box'] and a.page(B) != P and 'Box' in [x[0]['n'] for x in a.work(B['nodes'])[0]]
ours, open_ = a.work(N); bad = {r['n'] for r in see if 'empty' not in {g[0] for g in r['g'].values()} and any(r['g'][e][0] in ('differs', 'none') for e in ('three', 'babylon', 'wgpu'))}
assert {r['n'] for r, _ in ours + open_} == bad                                                 # both lists together are all nodes that one of our engines misses
print('ok:', len(N), 'nodes,', {e: dict(c) for e, c in C.items()})
