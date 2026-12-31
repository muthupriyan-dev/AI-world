// A* walking: go round houses, trees and the lake, and prefer roads.
(function () {
  const CELL = 1, HALF = 100, N = HALF * 2 / CELL + 1;
  const cost = new Float32Array(N * N);
  const index = v => Math.max(0, Math.min(N - 1, Math.round((v + HALF) / CELL)));
  const circles = [];
  let version = 0, built = -1;

  function block(x, z, r) { circles.push([x, z, r]); version++; }

  function build() {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * CELL - HALF, z = j * CELL - HALF;
      const road = Math.abs(x) < 2 || Math.abs(z) < 2 ||
        (Math.abs(Math.abs(z) - 24) < 2 && Math.abs(x) < 34) || (Math.abs(Math.abs(x) - 32) < 2 && Math.abs(z) < 26);
      cost[j * N + i] = road ? 1 : 1.6;
    }
    // Blocked cells are very expensive, not impossible, so someone indoors can still walk out
    for (const [x, z, r] of circles) {
      for (let j = index(z - r); j <= index(z + r); j++) for (let i = index(x - r); i <= index(x + r); i++) {
        if (Math.hypot(i * CELL - HALF - x, j * CELL - HALF - z) <= r) cost[j * N + i] = 60;
      }
    }
    built = version;
  }

  function find(sx, sz, tx, tz) {
    if (built !== version) build();
    const start = index(sz) * N + index(sx), goal = index(tz) * N + index(tx);
    const best = new Float32Array(N * N).fill(Infinity), from = new Int32Array(N * N).fill(-1);
    const heap = [[0, start]];
    best[start] = 0;
    const push = item => {
      let i = heap.push(item) - 1;
      while (i && heap[(i - 1) >> 1][0] > item[0]) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; }
      heap[i] = item;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = i * 2 + 1;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (c >= heap.length || heap[c][0] >= last[0]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = last;
      }
      return top;
    };
    while (heap.length) {
      const [, at] = pop();
      if (at === goal) break;
      const x = at % N, z = (at / N) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz;
        if ((!dx && !dz) || nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const next = nz * N + nx, total = best[at] + cost[next] * (dx && dz ? 1.414 : 1);
        if (total < best[next]) {
          best[next] = total; from[next] = at;
          push([total + Math.hypot(nx - goal % N, nz - ((goal / N) | 0)), next]);
        }
      }
    }
    const points = [];
    for (let at = from[goal]; at >= 0 && at !== start; at = from[at]) {
      points.push([(at % N) * CELL - HALF, ((at / N) | 0) * CELL - HALF]);
    }
    points.reverse().push([tx, tz]);
    return points;
  }

  // The point a citizen should walk towards now
  function next(p) {
    const key = p.target.x + "," + p.target.z + "," + version;
    if (p.pathKey !== key) {
      p.pathKey = key;
      p.path = find(p.g.position.x, p.g.position.z, p.target.x, p.target.z);
    }
    while (p.path.length > 1 && Math.hypot(p.path[0][0] - p.g.position.x, p.path[0][1] - p.g.position.z) < 0.3) p.path.shift();
    return p.path[0];
  }

  block(-28, 48, 21); // lake
  window.GenesisPath = { block, find, next };
})();
