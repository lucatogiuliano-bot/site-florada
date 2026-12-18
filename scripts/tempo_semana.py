"""Previsão da semana para os municípios do cinturão citrícola.

Roda toda segunda-feira pelo GitHub Actions (.github/workflows/previsao-semana.yml).

1. Lê os municípios do cinturão em dados/municipios.json (os que têm "cint").
2. Baixa a previsão diária de três modelos pelo Open-Meteo, de segunda a domingo:
   ECMWF IFS (Europa, dados abertos, CC BY 4.0), GFS (NOAA, EUA) e ICON (DWD, Alemanha).
   A previsão principal é a média dos três; cada modelo também fica guardado,
   para a revisão contar quem acerta mais.
3. Calcula o normal de cada dia com o clima Xavier 1996-2025 de dados/clima/<código>.json.
4. Grava dados/tempo/semana.json (lido pela tela "Previsão da semana")
   e uma cópia em dados/tempo/arquivo/semana_<AAAA-MM-DD>.json, que é a
   previsão guardada para comparar depois com o que as estações mediram.

Uso:  python scripts/tempo_semana.py            (semana que começa hoje)
      python scripts/tempo_semana.py 2026-12-14 (outra segunda-feira)
"""
import json
import os
import sys
import time
from datetime import date, datetime, timedelta, timezone

import requests

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "dados")
SAIDA = os.path.join(DADOS, "tempo")
ARQUIVO = os.path.join(SAIDA, "arquivo")

URL_OPEN_METEO = "https://api.open-meteo.com/v1/forecast"
MODELOS = {"ecmwf": "ecmwf_ifs025", "gfs": "gfs_seamless", "icon": "icon_seamless"}
NOME_MODELO = {"ecmwf": "ECMWF IFS (Europa)", "gfs": "GFS (NOAA, EUA)", "icon": "ICON (DWD, Alemanha)"}
VARIAVEIS = {
    "chuva": "precipitation_sum",
    "tmax": "temperature_2m_max",
    "tmin": "temperature_2m_min",
    "eto": "et0_fao_evapotranspiration",
}
LOTE = 50              # municípios por chamada ao Open-Meteo
JANELA_NORMAL = 3      # normal de um dia = média de 7 dias (dia ± 3) em 30 anos
LIMIAR_GEADA = 3.0     # °C de mínima para o aviso de frio forte (maio a setembro)
REGIOES = ["TMG", "VOT", "SJO", "BEB", "ALT", "MAT", "PFE", "BRO", "DUA", "LIM", "AVA", "ITG"]


def arred(x, casas=1):
    return None if x is None else round(float(x), casas)


def ler_municipios():
    with open(os.path.join(DADOS, "municipios.json"), encoding="utf-8") as f:
        todos = json.load(f)["municipios"]
    return {cod: m for cod, m in todos.items() if m.get("cint")}


def ler_clima(cod):
    """Clima diário Xavier do município: {(mes, dia): {var: [valores dos anos]}} e somas por ano."""
    with open(os.path.join(DADOS, "clima", f"{cod}.json"), encoding="utf-8") as f:
        c = json.load(f)
    esc = c["escala"]
    inicio = date.fromisoformat(c["inicio"])
    dias = len(c["chuva"])
    serie = {}
    for i in range(dias):
        d = inicio + timedelta(days=i)
        serie[d] = {v: (c[v][i] / esc if c[v][i] is not None else None) for v in VARIAVEIS}
    return serie


def normal_do_dia(serie, alvo):
    """Média de 1996-2025 para o dia do ano de 'alvo', numa janela de ±3 dias."""
    acum = {v: [] for v in VARIAVEIS}
    choveu = []
    anos = sorted({d.year for d in serie})
    for ano in anos:
        try:
            centro = alvo.replace(year=ano)
        except ValueError:          # 29/02 num ano que não é bissexto
            centro = date(ano, 2, 28)
        for k in range(-JANELA_NORMAL, JANELA_NORMAL + 1):
            d = centro + timedelta(days=k)
            if d in serie:
                for v in VARIAVEIS:
                    if serie[d][v] is not None:
                        acum[v].append(serie[d][v])
                if serie[d]["chuva"] is not None:
                    choveu.append(1 if serie[d]["chuva"] >= 1 else 0)
    out = {v: arred(sum(x) / len(x)) if x else None for v, x in acum.items()}
    out["p_chuva"] = arred(sum(choveu) / len(choveu), 2) if choveu else None
    return out


def semana_nos_anos(serie, datas):
    """Chuva total das mesmas 7 datas em cada ano de 1996-2025 (para os terços)."""
    totais = []
    for ano in sorted({d.year for d in serie}):
        s = 0.0
        ok = True
        for d in datas:
            try:
                dd = d.replace(year=ano)
            except ValueError:
                dd = date(ano, 2, 28)
            if dd not in serie or serie[dd]["chuva"] is None:
                ok = False
                break
            s += serie[dd]["chuva"]
        if ok:
            totais.append(s)
    return totais


def quantil(valores, q):
    v = sorted(valores)
    if not v:
        return None
    pos = (len(v) - 1) * q
    i = int(pos)
    f = pos - i
    return v[i] if i + 1 >= len(v) else v[i] * (1 - f) + v[i + 1] * f


def baixar_previsao(municipios, inicio, fim):
    """Previsão diária dos três modelos para todos os municípios, em lotes.
    Volta {cod: {"datas": [...], "modelos": {modelo: {var: [7 valores]}}}}."""
    codigos = list(municipios)
    prev = {}
    for k in range(0, len(codigos), LOTE):
        lote = codigos[k:k + LOTE]
        params = {
            "latitude": ",".join(str(municipios[c]["lat"]) for c in lote),
            "longitude": ",".join(str(municipios[c]["lon"]) for c in lote),
            "daily": ",".join(VARIAVEIS.values()),
            "models": ",".join(MODELOS.values()),
            "timezone": "America/Sao_Paulo",
            "start_date": inicio.isoformat(),
            "end_date": fim.isoformat(),
        }
        for tentativa in range(4):
            r = requests.get(URL_OPEN_METEO, params=params, timeout=90)
            if r.status_code == 200:
                break
            print(f"  Open-Meteo respondeu {r.status_code}; nova tentativa em {10 * (tentativa + 1)} s")
            time.sleep(10 * (tentativa + 1))
        r.raise_for_status()
        resp = r.json()
        if isinstance(resp, dict):      # um só local volta como objeto
            resp = [resp]
        for cod, item in zip(lote, resp):
            d = item["daily"]
            mods = {}
            for chave, nome_api in MODELOS.items():
                # com vários modelos, cada variável vem com o nome do modelo no fim
                serie = {v: d.get(f"{nome}_{nome_api}") for v, nome in VARIAVEIS.items()}
                if all(x is None for x in serie.values()) and len(MODELOS) == 1:
                    serie = {v: d.get(nome) for v, nome in VARIAVEIS.items()}
                if serie["chuva"] is not None and any(x is not None for x in serie["chuva"]):
                    mods[chave] = serie
            prev[cod] = {"datas": d["time"], "modelos": mods}
        if k == 0:
            print("  modelos recebidos no primeiro lote:", sorted(prev[lote[0]]["modelos"]))
        print(f"  {min(k + LOTE, len(codigos))} de {len(codigos)} municípios")
        time.sleep(1)
    return prev


def media_dos_modelos(mods, var, n=7):
    """Média, dia a dia, dos modelos que têm o valor."""
    out = []
    for i in range(n):
        v = [m[var][i] for m in mods.values() if m.get(var) and i < len(m[var]) and m[var][i] is not None]
        out.append(sum(v) / len(v) if v else None)
    return out


def soma(lista):
    v = [x for x in lista if x is not None]
    return sum(v) if v else None


def media(lista):
    v = [x for x in lista if x is not None]
    return sum(v) / len(v) if v else None


def montar_semana(municipios, prev, inicio):
    datas = [inicio + timedelta(days=i) for i in range(7)]
    aviso_frio = inicio.month in (5, 6, 7, 8, 9) or (inicio + timedelta(days=6)).month in (5, 6, 7, 8, 9)
    saida = {}
    geada = []
    for cod, m in municipios.items():
        serie = ler_clima(cod)
        normais = [normal_do_dia(serie, d) for d in datas]
        mods = prev[cod]["modelos"]
        p = {v: media_dos_modelos(mods, v) for v in VARIAVEIS}
        p["datas"] = prev[cod]["datas"]
        totais = semana_nos_anos(serie, datas)
        sem = {
            "chuva": arred(soma(p["chuva"])),
            "chuva_normal": arred(soma([n["chuva"] for n in normais])),
            "chuva_tercos": [arred(quantil(totais, 1 / 3)), arred(quantil(totais, 2 / 3))],
            "anos_com_dia_10mm": arred(_frac_dia10(serie, datas), 2),
            "tmax": arred(media(p["tmax"])), "tmax_normal": arred(media([n["tmax"] for n in normais])),
            "tmin": arred(media(p["tmin"])), "tmin_normal": arred(media([n["tmin"] for n in normais])),
            "eto": arred(soma(p["eto"])), "eto_normal": arred(soma([n["eto"] for n in normais])),
        }
        if sem["chuva"] is not None and sem["eto"] is not None:
            sem["saldo"] = arred(sem["chuva"] - sem["eto"])
        sem["saldo_normal"] = arred(sem["chuva_normal"] - sem["eto_normal"])
        saida[cod] = {
            "n": m["n"], "uf": m["uf"], "cint": m["cint"],
            "datas": p["datas"],
            "prev": {v: [arred(x) for x in p[v]] for v in VARIAVEIS},
            "normal": {v: [n[v] for n in normais] for v in list(VARIAVEIS) + ["p_chuva"]},
            "semana": sem,
            "modelos": {k: {"chuva": arred(soma(m["chuva"])), "tmax": arred(media(m["tmax"])), "tmin": arred(media(m["tmin"])),
                            "prev": {v: [arred(x) for x in m[v]] for v in ("chuva", "tmax", "tmin")}}
                        for k, m in mods.items()},
        }
        if aviso_frio:
            for d, t in zip(p["datas"], p["tmin"]):
                if t is not None and t <= LIMIAR_GEADA:
                    geada.append({"codigo": cod, "n": m["n"], "uf": m["uf"], "data": d, "tmin": arred(t)})
    regioes = {}
    for reg in REGIOES:
        ms = [s for s in saida.values() if s["cint"] == reg]
        regioes[reg] = {
            "municipios": len(ms),
            "chuva": arred(media([s["semana"]["chuva"] for s in ms])),
            "chuva_normal": arred(media([s["semana"]["chuva_normal"] for s in ms])),
            "tmax": arred(media([s["semana"]["tmax"] for s in ms])),
            "tmax_normal": arred(media([s["semana"]["tmax_normal"] for s in ms])),
        }
    return saida, regioes, geada, aviso_frio


def _frac_dia10(serie, datas):
    """Fração dos anos em que choveu 10 mm ou mais em algum dia da semana."""
    anos = sorted({d.year for d in serie})
    sim = 0
    n = 0
    for ano in anos:
        vals = []
        for d in datas:
            try:
                dd = d.replace(year=ano)
            except ValueError:
                dd = date(ano, 2, 28)
            if dd in serie and serie[dd]["chuva"] is not None:
                vals.append(serie[dd]["chuva"])
        if len(vals) == 7:
            n += 1
            sim += 1 if max(vals) >= 10 else 0
    return sim / n if n else None


def main():
    if len(sys.argv) > 1:
        inicio = date.fromisoformat(sys.argv[1])
    else:
        # hoje, no horário de Brasília: na rodada de segunda é a própria segunda;
        # numa rodada feita à mão em outro dia, a semana começa no dia da rodada
        inicio = datetime.now(timezone(timedelta(hours=-3))).date()
    fim = inicio + timedelta(days=6)
    print(f"Previsão de {inicio:%d/%m/%Y} a {fim:%d/%m/%Y}")

    municipios = ler_municipios()
    print(f"{len(municipios)} municípios do cinturão")
    prev = baixar_previsao(municipios, inicio, fim)
    saida, regioes, geada, aviso_frio = montar_semana(municipios, prev, inicio)

    doc = {
        "gerado_em": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "inicio": inicio.isoformat(),
        "fim": fim.isoformat(),
        "fonte_previsao": "Média de ECMWF IFS 0,25° (CC BY 4.0), GFS (NOAA) e ICON (DWD) via Open-Meteo",
        "modelos": NOME_MODELO,
        "fonte_normal": "Clima diário Xavier et al. (2022), 1996-2025, média de 7 dias centrada em cada data",
        "aviso_geada_ativo": aviso_frio,
        "limiar_geada_c": LIMIAR_GEADA,
        "geada": geada,
        "regioes": regioes,
        "municipios": saida,
    }
    os.makedirs(ARQUIVO, exist_ok=True)
    for caminho in (os.path.join(SAIDA, "semana.json"),
                    os.path.join(ARQUIVO, f"semana_{inicio.isoformat()}.json")):
        with open(caminho, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
        print("gravado:", os.path.relpath(caminho, RAIZ))


if __name__ == "__main__":
    main()
