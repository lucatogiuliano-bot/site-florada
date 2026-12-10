"""
Clima medido por município do cinturão citrícola (passo 2a da automação).

Para cada dia civil D e cada um dos 340 municípios do cinturão, monta chuva,
Tmáx e Tmín a partir das estações do CIIAGRO/IAC (dados/observado/ciiagro),
seguindo a regra de distância do protocolo (seção R53.7), e usa a NASA POWER
onde a regra manda (municípios de MG a mais de 50 km de uma estação, ou falta
de estação com dado no dia).

Convenção: o CIIAGRO data a chuva pelo dia em que a janela de 24 h termina
(7h às 7h). O dia civil D usa o arquivo do CIIAGRO de D+1 (7h de D às 7h de D+1).

Saída: dados/observado/municipios/AAAA/AAAA-MM-DD.json, um arquivo por dia civil.
Cada variável fica como [valor, fonte, km, situação]:
  situação "m" = medida, "a" = estação a X km (com aviso), "e" = estimativa (NASA POWER).

Uso:
  python scripts/observado_municipios.py                        # últimos 10 dias
  python scripts/observado_municipios.py 2025-12-01 2026-12-09  # período
"""
import json, math, os, sys, time, datetime as dt
import requests

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "dados")
PASTA_CII = os.path.join(DADOS, "observado", "ciiagro")
PASTA_SAI = os.path.join(DADOS, "observado", "municipios")
URL_POWER = "https://power.larc.nasa.gov/api/temporal/daily/point"
UA = {"User-Agent": "site-florada/1.0 (projeto de pesquisa ESALQ/USP)"}

# Regra do raio (protocolo v84, seção R53.7)
def limites(var, mes):
    """(até onde é 'medida', até onde vale 'com aviso') em km."""
    if var == "chuva":
        return (50, 100) if mes in (7, 8, 9, 10) else (25, 50)
    if var == "tmax":
        return (50, 50)
    if var == "tmin":
        return (20, 50) if mes in (5, 6, 7, 8, 9) else (50, 50)
SEMPRE_NASA_KM = 50   # município cuja estação mais próxima passa disso usa a NASA POWER o ano todo

# Conferência espacial da chuva (o controle de qualidade do coletor só vê a própria estação)
VIZ_KM = 30           # vizinhas consideradas
MIN_VIZ = 3           # mínimo de vizinhas com dado para conferir


def km(a, b, c, d):
    a, b, c, d = map(math.radians, (a, b, c, d))
    h = math.sin((c - a) / 2) ** 2 + math.cos(a) * math.cos(c) * math.sin((d - b) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def ler_json(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def arquivo_ciiagro(d):
    p = os.path.join(PASTA_CII, str(d.year), f"{d.isoformat()}.json")
    return ler_json(p) if os.path.exists(p) else None


def conferencia_espacial(est, valores):
    """Marca chuva suspeita: zero com todas as vizinhas ≥ 20 mm, ou pico ≥ 80 mm com todas < 10 mm."""
    ruins = set()
    for i, v in valores.items():
        if v is None:
            continue
        viz = [valores[j] for j in est[i]["viz"] if valores.get(j) is not None]
        if len(viz) < MIN_VIZ:
            continue
        if v == 0 and min(viz) >= 20:
            ruins.add(i)
        elif v >= 80 and max(viz) < 10:
            ruins.add(i)
    return ruins


def baixar_power(lat, lon, d0, d1):
    par = {"parameters": "PRECTOTCORR,T2M_MAX,T2M_MIN", "community": "AG", "latitude": lat,
           "longitude": lon, "start": d0.strftime("%Y%m%d"), "end": d1.strftime("%Y%m%d"), "format": "JSON"}
    for t in range(3):
        try:
            r = requests.get(URL_POWER, params=par, headers=UA, timeout=120)
            r.raise_for_status()
            p = r.json()["properties"]["parameter"]
            out = {}
            for chave, var in (("PRECTOTCORR", "chuva"), ("T2M_MAX", "tmax"), ("T2M_MIN", "tmin")):
                for k, v in p[chave].items():
                    out.setdefault(k, {})[var] = None if v is None or v <= -990 else round(v, 1)
            return out
        except (requests.RequestException, KeyError, ValueError) as e:
            print(f"  NASA POWER ({lat},{lon}) tentativa {t + 1}: {e}")
            time.sleep(20)
    return {}


def main():
    hoje = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=3)).date()
    if len(sys.argv) >= 3:
        d0, d1 = dt.date.fromisoformat(sys.argv[1]), dt.date.fromisoformat(sys.argv[2])
    else:
        d0, d1 = hoje - dt.timedelta(days=10), hoje - dt.timedelta(days=1)

    mun = {c: v for c, v in ler_json(os.path.join(DADOS, "municipios.json"))["municipios"].items() if v.get("cint")}
    est = {i: e for i, e in ler_json(os.path.join(PASTA_CII, "estacoes.json"))["estacoes"].items() if "lat" in e}
    for i, e in est.items():
        e["viz"] = [j for j, f in est.items() if j != i and 1 <= km(e["lat"], e["lon"], f["lat"], f["lon"]) <= VIZ_KM]
    perto = {}
    for c, m in mun.items():
        lst = sorted((km(m["lat"], m["lon"], e["lat"], e["lon"]), i) for i, e in est.items())
        perto[c] = [(round(d, 1), i) for d, i in lst if d <= 100]
        m["km_min"] = round(lst[0][0], 1)
    sempre_nasa = {c for c, m in mun.items() if m["km_min"] > SEMPRE_NASA_KM}
    print(f"{len(mun)} municípios; {len(est)} estações; NASA POWER o ano todo em {len(sempre_nasa)}")

    # dias civis com arquivo do CIIAGRO do dia seguinte
    dias, d = [], d0
    while d <= d1:
        dias.append(d); d += dt.timedelta(days=1)

    power = {}   # cod -> {AAAAMMDD: {...}}
    def nasa(c, dia):
        if c not in power:
            power[c] = baixar_power(mun[c]["lat"], mun[c]["lon"], d0, d1)
            time.sleep(1)
        return power[c].get(dia.strftime("%Y%m%d"), {})

    feitos = 0
    for dia in dias:
        cii = arquivo_ciiagro(dia + dt.timedelta(days=1))
        vals = {v: {} for v in ("chuva", "tmax", "tmin")}
        if cii:
            for i, x in cii["estacoes"].items():
                if i in est and not x.get("qc"):
                    for v in vals:
                        vals[v][i] = x.get(v)
        ruins = conferencia_espacial(est, vals["chuva"]) if cii else set()
        for i in ruins:
            vals["chuva"][i] = None
        saida = {}
        for c in mun:
            reg = {}
            for v in ("chuva", "tmax", "tmin"):
                lim_m, lim_a = limites(v, dia.month)
                escolha = None
                if c not in sempre_nasa:
                    for dkm, i in perto[c]:
                        if dkm > lim_a:
                            break
                        if vals[v].get(i) is not None:
                            escolha = [round(vals[v][i], 1), "CIIAGRO " + est[i]["n"], dkm, "m" if dkm <= lim_m else "a"]
                            break
                if escolha is None:
                    p = nasa(c, dia).get(v)
                    escolha = [p, "NASA POWER", 0, "e"] if p is not None else [None, None, None, None]
                reg[v] = escolha
            saida[c] = reg
        n_cii = sum(1 for r in saida.values() if r["chuva"][3] in ("m", "a"))
        doc = {"data": dia.isoformat(),
               "convencao": "dia civil D = janela do CIIAGRO de 7h de D às 7h de D+1",
               "regra": "protocolo v84, seção R53.7",
               "gerado_em": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
               "ciiagro_disponivel": bool(cii),
               "chuva_suspeita": sorted(est[i]["n"] for i in ruins),
               "municipios": saida}
        pasta = os.path.join(PASTA_SAI, str(dia.year)); os.makedirs(pasta, exist_ok=True)
        with open(os.path.join(pasta, f"{dia.isoformat()}.json"), "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
        feitos += 1
        print(f"{dia}: chuva do CIIAGRO em {n_cii} municípios; suspeitas: {len(ruins)}" + ("" if cii else " (sem arquivo do CIIAGRO)"))
    print(f"Pronto: {feitos} dias.")


if __name__ == "__main__":
    main()
