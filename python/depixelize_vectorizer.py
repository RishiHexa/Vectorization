"""
Vectorize a raster image following Kopf & Lischinski, "Depixelizing Pixel Art" (SIGGRAPH 2011).

Because the paper targets pixel art, a natural photo is first turned into a pixel-art-like
image (edge-preserving smoothing, downsampling, palette quantization, speckle removal).
Then the paper's pipeline runs:
  3.2  similarity graph, crossing-diagonal resolution (curves / sparse pixels / islands)
       and reshaped pixel cells (quarter-pixel quantized generalized Voronoi)
  3.3  visible edges -> chains between junctions -> quadratic B-splines
  3.4  control-point optimization: sum |curvature| + ||p - p0||^4, random-walk relaxation,
       with sharp corners excluded
Boundaries are traced once on a planar map and shared by both neighboring regions,
so shapes never overlap or leave gaps (the Potrace-style issue the paper criticises).
"""
import sys, collections
import numpy as np, cv2

SRC, OUT = sys.argv[1], sys.argv[2]
DOWN = float(sys.argv[3]) if len(sys.argv) > 3 else 4.0     # downsample factor
K = int(sys.argv[4]) if len(sys.argv) > 4 else 16            # palette size
MINPIX = int(sys.argv[5]) if len(sys.argv) > 5 else 4        # speckle size (low-res px)
SUB = 4                                                      # quarter-pixel lattice
rng = np.random.default_rng(1)

# ---------------------------------------------------------------- 0. preprocess
img = cv2.imread(SRC)
H0, W0 = img.shape[:2]
sm = cv2.pyrMeanShiftFiltering(img, 8, 16)
sm = cv2.bilateralFilter(sm, 7, 30, 7)
w, h = int(round(W0 / DOWN)), int(round(H0 / DOWN))
small = cv2.resize(sm, (w, h), interpolation=cv2.INTER_AREA)
lab = cv2.cvtColor(small, cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(np.float32)
from sklearn.cluster import KMeans
q = np.round(lab / 3).astype(np.int32)
uq, inv, cntq = np.unique(q, axis=0, return_inverse=True, return_counts=True)
binc = np.zeros((len(uq), 3)); np.add.at(binc, inv.ravel(), lab); binc /= cntq[:, None]
km = KMeans(K, n_init=8, random_state=0).fit(binc, sample_weight=cntq ** 0.35)
cent = km.cluster_centers_.astype(np.float32)
# chroma-weighted distance so hue accents (reds, greens) are not absorbed by browns
wv = np.array([0.7, 1.3, 1.3], np.float32)
dist = (((lab[:, None, :] - cent[None]) * wv) ** 2).sum(-1)
L = dist.argmin(1).reshape(h, w)

def merge_small(L, minpix):
    for _ in range(6):
        changed = False
        for k in range(K):
            n, cc, st, _ = cv2.connectedComponentsWithStats((L == k).astype(np.uint8), connectivity=8)
            for c in range(1, n):
                if st[c, 4] >= minpix: continue
                m = (cc == c).astype(np.uint8)
                ring = cv2.dilate(m, np.ones((3, 3), np.uint8)) - m
                nb = L[ring > 0]
                nb = nb[nb != k]
                if nb.size:
                    L[m > 0] = np.bincount(nb, minlength=K).argmax(); changed = True
        if not changed: break
    return L

L = L.astype(np.int32)
L = merge_small(L, MINPIX)
np.save('/home/claude/labels.npy', L)
print('lowres', w, h, 'palette', K)

# ---------------------------------------------------------------- 3.2 similarity graph
# similar == same palette entry (fills are flat per region)
def lab_at(y, x): return L[y, x]
d1 = np.zeros((h - 1, w - 1), bool)   # (y,x)-(y+1,x+1)
d2 = np.zeros((h - 1, w - 1), bool)   # (y,x+1)-(y+1,x)
A, B, C, D = L[:-1, :-1], L[:-1, 1:], L[1:, :-1], L[1:, 1:]
d1[:] = A == D
d2[:] = B == C
full = (A == B) & (A == C) & (A == D)
d1[full] = False; d2[full] = False       # case 1: inside flat region, drop both

def neighbors(y, x):
    """neighbors in the current similarity graph"""
    out = []
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        yy, xx = y + dy, x + dx
        if 0 <= yy < h and 0 <= xx < w and L[yy, xx] == L[y, x]: out.append((yy, xx))
    for dy, dx in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        yy, xx = y + dy, x + dx
        if not (0 <= yy < h and 0 <= xx < w): continue
        by, bx = min(y, yy), min(x, xx)
        ok = d1[by, bx] if (dy == dx) else d2[by, bx]
        if ok: out.append((yy, xx))
    return out

def curve_len(p, q, cap=60):
    n = 1
    for start, prev in ((q, p), (p, q)):
        cur, pv = start, prev
        while n < cap:
            nb = neighbors(*cur)
            if len(nb) != 2: break
            nxt = nb[0] if nb[0] != pv else nb[1]
            if nxt in (p, q): break
            pv, cur = cur, nxt; n += 1
    return n

def comp_size(p, y0, x0):
    lbl = L[p]; seen = {p}; st = [p]
    while st:
        c = st.pop()
        for nb in neighbors(*c):
            if nb not in seen and y0 - 3 <= nb[0] <= y0 + 4 and x0 - 3 <= nb[1] <= x0 + 4:
                seen.add(nb); st.append(nb)
    return len(seen)

conf = np.argwhere(d1 & d2)
for y, x in conf:
    a1, b1 = (y, x), (y + 1, x + 1)
    a2, b2 = (y, x + 1), (y + 1, x)
    w1 = w2 = 0
    c1, c2 = curve_len(a1, b1), curve_len(a2, b2)       # curves
    if c1 > c2: w1 += c1 - c2
    else: w2 += c2 - c1
    s1, s2 = comp_size(a1, y, x), comp_size(a2, y, x)   # sparse pixels
    if s1 < s2: w1 += s2 - s1
    else: w2 += s1 - s2
    if len(neighbors(*a1)) == 1 or len(neighbors(*b1)) == 1: w1 += 5   # islands
    if len(neighbors(*a2)) == 1 or len(neighbors(*b2)) == 1: w2 += 5
    if w1 > w2: d2[y, x] = False
    elif w2 > w1: d1[y, x] = False
    else: d1[y, x] = d2[y, x] = False
print('crossings resolved', len(conf))

# ---------------------------------------------------------------- reshaped cells on 1/4 px lattice
S = np.kron(L, np.ones((SUB, SUB), np.int32))
for y, x in np.argwhere(d1):        # connect (y,x)-(y+1,x+1): paint corner sub-cells of B and C
    cy, cx = (y + 1) * SUB, (x + 1) * SUB
    v = L[y, x]
    S[cy - 1, cx] = v; S[cy, cx - 1] = v           # B's and C's corner sub-cells
for y, x in np.argwhere(d2):
    cy, cx = (y + 1) * SUB, (x + 1) * SUB
    v = L[y, x + 1]
    S[cy - 1, cx - 1] = v; S[cy, cx] = v
HS, WS = S.shape

# regions = 4-connected components of S
comp = np.full(S.shape, -1, np.int32); ncomp = 0
for k in range(K):
    n, cc = cv2.connectedComponents((S == k).astype(np.uint8), connectivity=4)
    m = cc > 0
    comp[m] = cc[m] - 1 + ncomp; ncomp += n - 1
print('regions', ncomp)

# ---------------------------------------------------------------- 3.3 boundary planar map
# vertices (vy,vx) in 0..HS x 0..WS. directed edges keep region on the left.
compP = np.full((HS + 2, WS + 2), -1, np.int32); compP[1:-1, 1:-1] = comp
# vertical boundary between (r,c-1) and (r,c): vertex (r,c)-(r+1,c)
vdiff = compP[1:-1, :-1] != compP[1:-1, 1:]          # HS x (WS+1)
hdiff = compP[:-1, 1:-1] != compP[1:, 1:-1]          # (HS+1) x WS
deg = np.zeros((HS + 1, WS + 1), np.int32)
vy, vx = np.nonzero(vdiff); np.add.at(deg, (vy, vx), 1); np.add.at(deg, (vy + 1, vx), 1)
hy, hx = np.nonzero(hdiff); np.add.at(deg, (hy, hx), 1); np.add.at(deg, (hy, hx + 1), 1)
border = np.zeros_like(deg, bool); border[0, :] = border[-1, :] = border[:, 0] = border[:, -1] = True

# junctions: deg>=3, or image border vertices where an interior boundary arrives, or image corners
junction = deg >= 3
junction[0, 0] = junction[0, -1] = junction[-1, 0] = junction[-1, -1] = True

# trace loops per region: directed edges with region on the left (y down: use "right-hand" consistent)
# For region cell (r,c): its boundary edges oriented counter-clockwise in image coords.
out_edges = collections.defaultdict(list)    # (region) -> list of (start,end)
def add(rg, a, b): out_edges[rg].append((a, b))
# vertical edges
for (r, c) in zip(vy, vx):
    left, right = compP[r + 1, c], compP[r + 1, c + 1]
    if left >= 0: add(left, (r, c), (r + 1, c))       # region on left side when going down? orientation consistent per region
    if right >= 0: add(right, (r + 1, c), (r, c))
for (r, c) in zip(hy, hx):
    up, dn = compP[r, c + 1], compP[r + 1, c + 1]
    if up >= 0: add(up, (r, c + 1), (r, c))
    if dn >= 0: add(dn, (r, c), (r, c + 1))

def loops_of(edges):
    nxt = collections.defaultdict(list)
    for a, b in edges: nxt[a].append(b)
    used = set(); loops = []
    for a, b in edges:
        if (a, b) in used: continue
        loop = [a]; cur, prev = b, a; used.add((a, b))
        while cur != a or len(loop) == 0:
            cands = [n for n in nxt[cur] if (cur, n) not in used]
            if not cands: break
            if len(cands) > 1:   # pinch vertex: take the sharpest consistent turn
                din = (cur[0] - prev[0], cur[1] - prev[1])
                def turn(n):
                    dout = (n[0] - cur[0], n[1] - cur[1])
                    return din[0] * dout[1] - din[1] * dout[0]
                cands.sort(key=turn)
            n = cands[0]; used.add((cur, n)); loop.append(cur); prev, cur = cur, n
        loops.append(loop)
    return loops

# ---------------------------------------------------------------- control points
# A boundary vertex is a control point if the boundary turns there (staircase corner)
# or it is a junction. Determined from the undirected boundary graph -> shared by both sides.
def is_turn(v):
    r, c = v
    up = r > 0 and vdiff[r - 1, c]; dn = r < HS and vdiff[r, c]
    lf = c > 0 and hdiff[r, c - 1]; rt = c < WS and hdiff[r, c]
    return (up or dn) and (lf or rt)

region_loops = {}
ctrl = {}   # vertex -> index
for rg, edges in out_edges.items():
    lps = []
    for lp in loops_of(edges):
        cps = [v for v in lp if junction[v] or is_turn(v) or (border[v] and deg[v] >= 3)]
        if len(cps) < 3: cps = lp[::max(1, len(lp) // 4)]
        for v in cps:
            if v not in ctrl: ctrl[v] = len(ctrl)
        lps.append(cps)
    region_loops[rg] = lps
P0 = np.array(list(ctrl.keys()), np.float64)[:, ::-1] / SUB       # (x,y) in low-res pixel units
P = P0.copy()
fixed = np.array([junction[v] or border[v] for v in ctrl], bool)

# neighbour lists along curves (from loops; same for both sides)
nbrs = [set() for _ in ctrl]
for lps in region_loops.values():
    for cps in lps:
        ids = [ctrl[v] for v in cps]
        for i in range(len(ids)):
            a, b = ids[i], ids[(i + 1) % len(ids)]
            if a != b: nbrs[a].add(b); nbrs[b].add(a)

# sharp corners (Fig. 7 analogue): long straight legs meeting at >=~90deg -> keep sharp & fixed
sharp = np.zeros(len(P), bool)
for i, nb in enumerate(nbrs):
    if fixed[i] or len(nb) != 2: continue
    a, b = list(nb)
    u, v = P[a] - P[i], P[b] - P[i]
    lu, lv = np.linalg.norm(u), np.linalg.norm(v)
    if min(lu, lv) >= 1.75 and np.dot(u, v) / (lu * lv) > -0.2: sharp[i] = True
fixed |= sharp

# ---------------------------------------------------------------- 3.4 optimization
deg2 = np.array([len(n) == 2 for n in nbrs])
NB = np.full((len(P), 2), -1)
for i, nb in enumerate(nbrs):
    if len(nb) == 2: NB[i] = list(nb)

def turning(Pc, idx):
    """|curvature| integral of the quadratic B-spline segment at control point idx = turning angle"""
    a, b = NB[idx, 0], NB[idx, 1]
    u = Pc[idx] - Pc[a]; v = Pc[b] - Pc[idx]
    cr = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]; dt = (u * v).sum(1)
    t = np.abs(np.arctan2(cr, dt))
    t[sharp[idx] | ~deg2[idx]] = 0.0
    return t

free = np.where(~fixed & deg2)[0]
def node_energy(Pc, idx):
    e = turning(Pc, idx)
    for j in (0, 1):
        nb = NB[idx, j]; ok = deg2[nb]
        e = e + np.where(ok, turning(Pc, nb), 0)
    return e + (np.linalg.norm(Pc[idx] - P0[idx], axis=1)) ** 4

# graph colouring so simultaneously-updated nodes do not interact (distance >= 3)
color = np.full(len(P), -1)
for i in free:
    used = set()
    ring = {i}
    for _ in range(2):
        ring |= {n for r in ring for n in nbrs[r]}
    for r in ring:
        if color[r] >= 0: used.add(color[r])
    c = 0
    while c in used: c += 1
    color[i] = c
ncol = color.max() + 1
for it in range(40):
    rad = 0.5 * (1 - it / 40) + 0.05
    for c in rng.permutation(ncol):
        idx = free[color[free] == c]
        if not len(idx): continue
        best = node_energy(P, idx); bestp = P[idx].copy()
        for _ in range(6):
            trial = P[idx] + rng.uniform(-rad, rad, (len(idx), 2))
            old = P[idx].copy(); P[idx] = trial
            e = node_energy(P, idx); P[idx] = old
            better = e < best
            best[better] = e[better]; bestp[better] = trial[better]
        P[idx] = bestp
print('control points', len(P), 'free', len(free))
# decimation: drop free control points that barely turn (shared globally -> stays watertight)
removed = np.zeros(len(P), bool)
for _ in range(4):
    cand = free[~removed[free]]
    t = turning(P, cand)
    seglen = np.minimum(np.linalg.norm(P[cand]-P[NB[cand,0]],axis=1), np.linalg.norm(P[cand]-P[NB[cand,1]],axis=1))
    cand = cand[(t < 0.22) & (seglen < 3.0)]
    blocked = np.zeros(len(P), bool)
    for i in rng.permutation(cand):
        a, b = NB[i]
        if blocked[i] or blocked[a] or blocked[b] or a == b: continue
        if not (deg2[a] or fixed[a]) or not (deg2[b] or fixed[b]): continue
        removed[i] = True; blocked[a] = blocked[b] = True
        NB[a][NB[a] == i] = b; NB[b][NB[b] == i] = a
print('removed', removed.sum())

# ---------------------------------------------------------------- export SVG (quadratic B-splines as Béziers)
sx, sy = W0 / w, H0 / h
def fmt(p): return f"{p[0]*sx:.1f} {p[1]*sy:.1f}"
def loop_path(cps):
    ids = [ctrl[v] for v in cps if not removed[ctrl[v]]]
    n = len(ids)
    knots = [k for k in range(n) if fixed[ids[k]] or not deg2[ids[k]]]
    pts = P[ids]
    if not knots:   # closed periodic spline
        mids = (pts + np.roll(pts, -1, 0)) / 2
        d = f"M{fmt(mids[-1])}"
        for k in range(n): d += f"Q{fmt(pts[k])} {fmt(mids[k])}"
        return d + "Z"
    s = knots[0]
    order = [(s + k) % n for k in range(n)] + [s]
    d = f"M{fmt(pts[s])}"
    seg = [s]
    for k in order[1:]:
        seg.append(k)
        if k in knots or k == s:
            q = pts[seg]
            if len(q) == 2: d += f"L{fmt(q[1])}"
            else:   # clamped quadratic B-spline through interior control points
                for j in range(1, len(q) - 1):
                    end = q[j + 1] if j == len(q) - 2 else (q[j] + q[j + 1]) / 2
                    d += f"Q{fmt(q[j])} {fmt(end)}"
            seg = [k]
    return d + "Z"

# fill colour: mean of the original (smoothed) image under each region
big = cv2.resize(comp.astype(np.float32), (W0, H0), interpolation=cv2.INTER_NEAREST).astype(np.int32)
rgb = cv2.cvtColor(sm, cv2.COLOR_BGR2RGB).reshape(-1, 3).astype(np.float64)
cnt = np.bincount(big.ravel(), minlength=ncomp)
cols = np.stack([np.bincount(big.ravel(), rgb[:, i], minlength=ncomp) for i in range(3)], 1) / np.maximum(cnt, 1)[:, None]
# regions too small to be sampled get their palette colour
pal = cv2.cvtColor(cent.reshape(1, -1, 3).astype(np.uint8), cv2.COLOR_LAB2RGB)[0]
for rg in range(ncomp):
    if cnt[rg] == 0:
        ys, xs = np.nonzero(comp == rg); cols[rg] = pal[S[ys[0], xs[0]]]
USE_PAL = True
if USE_PAL:
    first = np.zeros(ncomp, np.int64); first[comp.ravel()[::-1]] = np.arange(comp.size)[::-1]
    cols = pal[S.ravel()[first]].astype(float)
# per-region median of original pixels (regions big enough), palette otherwise
orig = cv2.cvtColor(img, cv2.COLOR_BGR2RGB).reshape(-1, 3)
order = np.argsort(big.ravel(), kind='stable'); bs = big.ravel()[order]
starts = np.searchsorted(bs, np.arange(ncomp)); ends = np.searchsorted(bs, np.arange(ncomp), 'right')
for rg in range(ncomp):
    if ends[rg] - starts[rg] >= 40:
        med = np.median(orig[order[starts[rg]:ends[rg]]], 0)
        cols[rg] = 0.6 * med + 0.4 * cols[rg]
hexc = ['#%02x%02x%02x' % tuple(int(round(v)) for v in c) for c in cols]
area = np.bincount(comp.ravel(), minlength=ncomp)
bg = hexc[int(area.argmax())]

parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W0} {H0}" width="{W0}" height="{H0}">',
         f'<rect width="{W0}" height="{H0}" fill="{bg}"/>',
         '<g stroke-width="0.9" stroke-linejoin="round" fill-rule="evenodd">']
for rg in np.argsort(-area):       # large first; small on top (strokes hide AA seams)
    d = ''.join(loop_path(c) for c in region_loops[rg])
    parts.append(f'<path fill="{hexc[rg]}" stroke="{hexc[rg]}" d="{d}"/>')
parts += ['</g>', '</svg>']
open(OUT, 'w').write('\n'.join(parts))
print('wrote', OUT)
