"""Diagnóstico: quais estações do Meteostat servem para o cinturão citrícola.

Roda só quando alguém clica em "Run workflow" (.github/workflows/diagnostico-estacoes.yml).
Não precisa de senha nem de cadastro.

1. Baixa a lista de estações do Meteostat (bulk.meteostat.net, sem chave).
2. Separa as estações do Brasil a até 60 km de algum município do cinturão.
3. Para cada uma, baixa os dados diários de 2026 (data.meteostat.net, sem chave)
   e conta quantos dos últimos 30 dias têm chuva e temperatura medidas.
4. Grava dados/estacoes/diagnostico_meteostat.json e mostra um resumo no log.
"""
import csv
from collections import Counter
import gzip
import io
import json
import math
import os
import time
from datetime import date, timedelta

import requests

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "dados")
URL_ESTACOES = "https://bulk.meteostat.net/v2/stations/full.json.gz"
URL_DIARIO = "https://data.meteostat.net/daily/{ano}/{estacao}.csv.gz"
URL_HORARIO = "https://data.meteostat.net/hourly/{ano}/{estacao}.csv.gz"
RAIO_KM = 60
CABECALHO = {"User-Agent": "site-florada (diagnostico de estacoes; GitHub Actions)"}


def distancia_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def baixar(url):
    for tentativa in range(3):
        r = requests.get(url, headers=CABECALHO, timeout=60)
        if r.status_code in (200, 404):
            return r
        time.sleep(5 * (tentativa + 1))
    return r


def main():
    with open(os.path.join(DADOS, "municipios.json"), encoding="utf-8") as f:
        muni = {c: m for c, m in json.load(f)["municipios"].items() if m.get("cint")}
    print(f"{len(muni)} municípios do cinturão")

    r = baixar(URL_ESTACOES)
    r.raise_for_status()
    estacoes = json.loads(gzip.decompress(r.content))
    print(f"{len(estacoes)} estações no Meteostat")

    perto = []
    for e in estacoes:
        if e.get("country") != "BR":
            continue
        loc = e.get("location") or {}
        lat, lon = loc.get("latitude"), loc.get("longitude")
        if lat is None or lon is None:
            continue
        melhor = min(((distancia_km(lat, lon, m["lat"], m["lon"]), c) for c, m in muni.items()))
        if melhor[0] <= RAIO_KM:
            nome = e.get("name")
            nome = nome.get("en") if isinstance(nome, dict) else nome
            perto.append({
                "id": e.get("id"), "nome": nome, "lat": lat, "lon": lon,
                "identificadores": e.get("identifiers"),
                "municipio_mais_perto": muni[melhor[1]]["n"], "km": round(melhor[0], 1),
                "inventario_diario": (e.get("inventory") or {}).get("daily"),
            })
    print(f"{len(perto)} estações a até {RAIO_KM} km de algum município do cinturão")

    hoje = date.today()
    inicio = hoje - timedelta(days=30)
    colunas = {}
    for est in perto:
        for tipo, url in (("diario", URL_DIARIO), ("horario", URL_HORARIO)):
            r = baixar(url.format(ano=hoje.year, estacao=est["id"]))
            est[f"http_{tipo}"] = r.status_code
            if r.status_code != 200:
                continue
            linhas = list(csv.reader(io.StringIO(gzip.decompress(r.content).decode("utf-8"))))
            if not linhas:
                continue
            cab = linhas[0]
            colunas.setdefault(tipo, cab)
            idx = {nome: k for k, nome in enumerate(cab)}
            ult = None
            dias_chuva, dias_tmax = set(), set()
            fontes_chuva, fontes_temp = Counter(), Counter()
            for lin in linhas[1:]:
                try:
                    if "date" in idx:
                        d = date.fromisoformat(lin[idx["date"]][:10])
                    else:
                        d = date(int(lin[idx["year"]]), int(lin[idx["month"]]), int(lin[idx["day"]]))
                except (ValueError, KeyError, IndexError):
                    continue
                if d < inicio:
                    continue
                ult = d if ult is None or d > ult else ult
                if "prcp" in idx and lin[idx["prcp"]] != "":
                    dias_chuva.add(d)
                    if "prcp_source" in idx:
                        fontes_chuva[lin[idx["prcp_source"]] or "?"] += 1
                col_t = "tmax" if "tmax" in idx else "temp"
                if col_t in idx and lin[idx[col_t]] != "":
                    dias_tmax.add(d)
                    if col_t + "_source" in idx:
                        fontes_temp[lin[idx[col_t + "_source"]] or "?"] += 1
            est[f"{tipo}_ultimo_dia"] = ult.isoformat() if ult else None
            est[f"{tipo}_tem_coluna_chuva"] = "prcp" in idx
            est[f"{tipo}_dias_com_chuva_30"] = len(dias_chuva)
            est[f"{tipo}_dias_com_temp_30"] = len(dias_tmax)
            est[f"{tipo}_fontes_chuva"] = dict(fontes_chuva)
            est[f"{tipo}_fontes_temp"] = dict(fontes_temp)
            time.sleep(0.5)

    perto.sort(key=lambda e: (-(e.get("horario_dias_com_chuva_30") or 0), -(e.get("diario_dias_com_temp_30") or 0), e["km"]))
    os.makedirs(os.path.join(DADOS, "estacoes"), exist_ok=True)
    saida = os.path.join(DADOS, "estacoes", "diagnostico_meteostat.json")
    with open(saida, "w", encoding="utf-8") as f:
        json.dump({"gerado_em": hoje.isoformat(), "raio_km": RAIO_KM, "colunas": colunas,
                   "estacoes": perto}, f, ensure_ascii=False, indent=1)

    print("Colunas do arquivo diário:", colunas.get("diario"))
    print("Colunas do arquivo horário:", colunas.get("horario"))
    print("\nEstação | município mais perto | km | DIÁRIO: último dia, dias com temp/30 | "
          "HORÁRIO: último dia, dias com chuva/30, fontes da chuva")
    for e in perto:
        print(f"{e['nome']} ({e['id']}) | {e['municipio_mais_perto']} | {e['km']} | "
              f"D: {e.get('diario_ultimo_dia')}, {e.get('diario_dias_com_temp_30')} | "
              f"H: {e.get('horario_ultimo_dia')}, {e.get('horario_dias_com_chuva_30')}, {e.get('horario_fontes_chuva')}")
    uteis = [e for e in perto if (e.get("horario_dias_com_chuva_30") or 0) >= 20]
    print(f"\nEstações com chuva em 20 ou mais dos últimos 30 dias: {len(uteis)} de {len(perto)}")
    print("\ngravado:", os.path.relpath(saida, RAIZ))


if __name__ == "__main__":
    main()
