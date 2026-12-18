# Gera os dois mapinhas do cinturão (ano normal, irrigado e sequeiro) da página Prever.
# Uso: python scripts/mini_mapa.py .   (rodar na pasta do site depois de mudar dados/municipios.json)
import json, math, sys
base = sys.argv[1]
geo = json.load(open(f'{base}/dados/mapas/cinturao.json'))
mun = json.load(open(f'{base}/dados/municipios.json'))['municipios']
PAL = ['#FFFFCC','#D9F0A3','#ADDD8E','#78C679','#41AB5D','#238443','#1D6F84','#253494','#081D58']
INI, FIM = 196, 334
def cor(d):
    t = min(1, max(0, (d-INI)/(FIM-INI))); x = t*(len(PAL)-1); k = min(len(PAL)-2, int(x)); r = x-k
    a = [int(PAL[k][i:i+2],16) for i in (1,3,5)]; b = [int(PAL[k+1][i:i+2],16) for i in (1,3,5)]
    return '#%02x%02x%02x' % tuple(round(a[j]+(b[j]-a[j])*r) for j in range(3))
pts = [p for f in geo['features'] for poly in ([f['geometry']['coordinates']] if f['geometry']['type']=='Polygon' else f['geometry']['coordinates']) for ring in poly for p in ring]
lon0,lon1 = min(p[0] for p in pts), max(p[0] for p in pts); lat0,lat1 = min(p[1] for p in pts), max(p[1] for p in pts)
k = math.cos(math.radians((lat0+lat1)/2)); W = 320; esc = W/((lon1-lon0)*k); H = round((lat1-lat0)*esc)
def proj(p): return (round((p[0]-lon0)*k*esc,1), round((lat1-p[1])*esc,1))
def caminho(geom):
    polys = [geom['coordinates']] if geom['type']=='Polygon' else geom['coordinates']
    out=[]
    for poly in polys:
        for ring in poly:
            q=[]; 
            for p in ring:
                xy=proj(p)
                if not q or abs(xy[0]-q[-1][0])+abs(xy[1]-q[-1][1])>=2.2: q.append(xy)
            if len(q)>=3: out.append('M'+'L'.join(f'{x:g} {y:g}' for x,y in q)+'Z')
    return ''.join(out)
def mapa(tipo, titulo):
    s=[f'<svg class="mini-mapa" viewBox="0 0 {W} {H}" role="img" aria-label="{titulo}"><g stroke="#fff" stroke-width=".4">']
    for f in geo['features']:
        m = mun.get(str(f['properties']['c'])); v = m and m.get(f'{tipo}_normal')
        s.append(f'<path fill="{cor(v) if v else "#eee"}" d="{caminho(f["geometry"])}"><title>{m["n"] if m else ""}</title></path>')
    s.append('</g></svg>'); return ''.join(s)
open(f'{base}/img/cinturao_irrigado.svg','w').write(mapa('i','Pomar irrigado, ano normal'))
open(f'{base}/img/cinturao_sequeiro.svg','w').write(mapa('s','Pomar de sequeiro, ano normal'))
print(W,H)
