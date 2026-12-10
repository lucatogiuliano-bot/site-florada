"""
ETo diária (Penman-Monteith FAO-56) por município do cinturão, do ECMWF IFS via Open-Meteo.

Para o balanço hídrico do sequeiro do ano corrente (passo 2b). O CIIAGRO não mede
radiação nem vento; a ETo vem do mesmo modelo da previsão da semana (ECMWF IFS 0,25°),
pela API de previsões históricas do Open-Meteo (dados abertos, CC BY 4.0).
Dia civil no fuso de Brasília.

Modos:
  python scripts/eto_openmeteo.py                          # últimos 10 dias, 340 municípios (rotina diária)
  python scripts/eto_openmeteo.py baixar 2026-01-01 2026-12-09
  python scripts/eto_openmeteo.py diagnostico 2025         # compara com a ETo do Xavier em 36 municípios

Saídas:
  dados/observado/eto/AAAA.json               {"municipios": {código: {"AAAA-MM-DD": mm}}}
  dados/observado/eto/diagnostico_AAAA.json   comparação com o Xavier (só no modo diagnóstico)

O Open-Meteo gratuito limita as consultas por minuto, hora e dia; períodos longos contam como
várias consultas. Por isso as cargas longas vão em lotes pequenos e com pausa (cerca de 2 h para
o ano todo dos 340 municípios). Rodar a carga longa num dia e o diagnóstico em outro.
"""
import json, math, os, sys, time, datetime as dt
import requests

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "dados")
PASTA = os.path.join(DADOS, "observado", "eto")
URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"
MODELO = os.environ.get("MODELO_ETO", "ecmwf_ifs025")
UA = {"User-Agent": "site-florada/1.0 (projeto de pesquisa ESALQ/USP)"}
REGIOES = ["TMG", "VOT", "SJO", "BEB", "ALT", "MAT", "PFE", "BRO", "DUA", "LIM", "AVA", "ITG"]


def ler(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def gravar(p, doc):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))


def consultar(pontos, d0, d1, modelo):
    """pontos: lista de (código, lat, lon). Devolve {código: {data: eto}}."""
    par = {"latitude": ",".join(f"{p[1]:.4f}" for p in pontos),
           "longitude": ",".join(f"{p[2]:.4f}" for p in pontos),
           "daily": "et0_fao_evapotranspiration", "models": modelo,
           "start_date": d0.isoformat(), "end_date": d1.isoformat(), "timezone": "America/Sao_Paulo"}
    for t in range(6):
        try:
            r = requests.get(URL, params=par, headers=UA, timeout=180)
            if r.status_code == 429:
                print("  limite do Open-Meteo; esperando 2 min"); time.sleep(120); continue
            r.raise_for_status()
            js = r.json()
            js = js if isinstance(js, list) else [js]
            out = {}
            for (cod, _, _), j in zip(pontos, js):
                dd = j["daily"]
                out[cod] = {d: (None if v is None else round(v, 2)) for d, v in zip(dd["time"], dd["et0_fao_evapotranspiration"])}
            return out
        except (requests.RequestException, KeyError, ValueError) as e:
            print(f"  tentativa {t + 1}: {e}"); time.sleep(30)
    return {}


def lotes(lista, n):
    for i in range(0, len(lista), n):
        yield lista[i:i + n]


def municipios():
    m = ler(os.path.join(DADOS, "municipios.json"))["municipios"]
    return {c: v for c, v in m.items() if v.get("cint")}


def baixar(d0, d1):
    mun = municipios()
    pontos = [(c, v["lat"], v["lon"]) for c, v in sorted(mun.items())]
    dias = (d1 - d0).days + 1
    lote, pausa = (50, 2) if dias <= 14 else (5, 110)
    print(f"{len(pontos)} municípios, {d0} a {d1} ({dias} dias), modelo {MODELO}; lotes de {lote}, pausa {pausa} s")
    novo = {}
    for k, grupo in enumerate(lotes(pontos, lote)):
        novo.update(consultar(grupo, d0, d1, MODELO))
        print(f"  lote {k + 1}: {len(novo)} municípios prontos")
        time.sleep(pausa)
    # grava por ano, juntando com o que já existe
    por_ano = {}
    for c, serie in novo.items():
        for d, v in serie.items():
            por_ano.setdefault(d[:4], {}).setdefault(c, {})[d] = v
    for ano, dados in por_ano.items():
        p = os.path.join(PASTA, f"{ano}.json")
        doc = ler(p) if os.path.exists(p) else {"fonte": f"ECMWF IFS ({MODELO}) via Open-Meteo, ETo FAO-56, CC BY 4.0",
                                                "unidade": "mm/dia", "municipios": {}}
        for c, serie in dados.items():
            doc["municipios"].setdefault(c, {}).update({d: v for d, v in serie.items() if v is not None})
        doc["atualizado_em"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
        gravar(p, doc)
        nulos = sum(1 for s in dados.values() for v in s.values() if v is None)
        print(f"{ano}: {len(dados)} municípios gravados; {nulos} valores vazios")


def diagnostico(ano):
    mun = municipios()
    amostra = []
    for reg in REGIOES:
        cods = sorted(c for c, v in mun.items() if v["cint"] == reg)
        amostra += cods[:: max(1, len(cods) // 3)][:3]
    d0, d1 = dt.date(ano, 1, 1), dt.date(ano, 12, 31)
    res = {"ano": ano, "modelos": {}, "nota": "ETo do Open-Meteo comparada com a ETo diária do Xavier (dados/clima) no mesmo município e dia"}
    for modelo in (MODELO, "best_match"):
        om = {}
        for grupo in lotes([(c, mun[c]["lat"], mun[c]["lon"]) for c in amostra], 3):
            om.update(consultar(grupo, d0, d1, modelo)); time.sleep(110)
        porm, pares = {}, []
        for c in amostra:
            cl = ler(os.path.join(DADOS, "clima", f"{c}.json"))
            ini = dt.date.fromisoformat(cl["inicio"]); esc = cl["escala"]
            for d, v in om.get(c, {}).items():
                i = (dt.date.fromisoformat(d) - ini).days
                if v is None or not (0 <= i < len(cl["eto"])) or cl["eto"][i] is None:
                    continue
                x = cl["eto"][i] / esc
                pares.append((v, x)); porm.setdefault(d[5:7], []).append((v, x))
        if not pares:
            res["modelos"][modelo] = {"erro": "sem dados"}; continue
        a = [p[0] for p in pares]; b = [p[1] for p in pares]
        ma, mb = sum(a) / len(a), sum(b) / len(b)
        cov = sum((x - ma) * (y - mb) for x, y in pares)
        r = cov / math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))
        res["modelos"][modelo] = {
            "pares": len(pares), "municipios": len(amostra), "r_diario": round(r, 3),
            "media_openmeteo": round(ma, 2), "media_xavier": round(mb, 2), "razao_xavier_sobre_openmeteo": round(mb / ma, 3),
            "erro_medio_absoluto": round(sum(abs(x - y) for x, y in pares) / len(pares), 2),
            "por_mes": {m: {"openmeteo": round(sum(p[0] for p in v) / len(v), 2), "xavier": round(sum(p[1] for p in v) / len(v), 2)}
                        for m, v in sorted(porm.items())}}
        print(modelo, {k: v for k, v in res["modelos"][modelo].items() if k != "por_mes"})
    gravar(os.path.join(PASTA, f"diagnostico_{ano}.json"), res)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "diagnostico":
        diagnostico(int(a[1]))
    elif a and a[0] == "baixar":
        baixar(dt.date.fromisoformat(a[1]), dt.date.fromisoformat(a[2]))
    else:
        hoje = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=3)).date()
        baixar(hoje - dt.timedelta(days=10), hoje - dt.timedelta(days=1))
