"""Distance de marche (obstacles, sans les entités) au poireau ennemi le plus proche : champ multi-source par tour de bulbe."""
import collections
def field(cells, byxy, sources):
    dist = {s: 0 for s in sources}; q = collections.deque(sources)
    while q:
        c = q.popleft(); x, y = cells[c]['x'], cells[c]['y']
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            n = byxy.get((nx, ny))
            if n is None or n in dist or cells[n]['obs']: continue
            dist[n] = dist[c] + 1; q.append(n)
    return dist
