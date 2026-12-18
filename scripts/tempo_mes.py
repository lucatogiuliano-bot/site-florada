"""Previsão das próximas 4 semanas para os municípios do cinturão citrícola.

Roda toda segunda-feira pelo GitHub Actions (.github/workflows/previsao-mes.yml).

1. Baixa a previsão diária do ECMWF EC46 (sub-sazonal, média dos membros, dados abertos
   desde 1º/10/2025) pelo Open-Meteo, para 28 dias a partir de hoje.
2. Soma a chuva e tira a média da temperatura de cada uma das 4 semanas e das 4 juntas.
3. Compara com o normal das mesmas datas (clima Xavier 1996-2025 de dados/clima/<código>.json)
   e com os terços dos 30 anos (abaixo, perto ou acima do normal).
4. Grava dados/tempo/mes.json e a cópia dados/tempo/arquivo/mes_<AAAA-MM-DD>.json,
   guardada para comparar depois com o que as estações mediram (scripts/mes_passado.py).

Uso:  python scripts/tempo_mes.py            (4 semanas a partir de hoje)
      python scripts/tempo_mes.py 2026-12-21 (a partir de outra data)
"""
import json
import os
import sys
import time
from datetime import date, datetime, timedelta, timezone

import requests

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tempo_semana import (ler_municipios, ler_clima, normal_do_dia, semana_nos_anos,  # noqa: E402
                          quantil, arred, soma, media, RAIZ, SAIDA, ARQUIVO, REGIOES)

URL_SAZONAL = "https://seasonal-api.open-meteo.com/v1/seasonal"
# Tenta o EC46 (média dos membros); se o nome não for aceito, o "seamless" (EC46 + SEAS5)
MODELOS_TENTAR = ["ecmwf_ec46_ensemble_mean", "ecmwf_seasonal_ensemble_mean_seamless"]
VARS = {"chuva": "precipitation_sum", "tmax": "temperature_2m_max", "tmin": "temperature_2m_min"}
DIAS = 28
LOTE = 25


def pegar(daily, nome, modelo):
    """O Open-Meteo pode devolver a variável com ou sem o nome do modelo no fim."""
    for chave in (nome, f"{nome}_{modelo}"):
        if chave in daily:
            return daily[chave]
    return None


def baixar(municipios, inicio):
    fim = inicio + timedelta(days=DIAS - 1)
    codigos = list(municipios)
    prev, modelo_usado = {}, None
    for k in range(0, len(codigos), LOTE):
        lote = codigos[k:k + LOTE]
        base = {
            "latitude": ",".join(str(municipios[c]["lat"]) for c in lote),
            "longitude": ",".join(str(municipios[c]["lon"]) for c in lote),
            "daily": ",".join(VARS.values()),
            "timezone": "America/Sao_Paulo",
            "forecast_days": 35,
        }
        resp = None
        for modelo in ([modelo_usado] if modelo_usado else MODELOS_TENTAR):
            for tentativa in range(4):
                r = requests.get(URL_SAZONAL, params={**base, "models": modelo}, timeout=120)
                if r.status_code == 200 or r.status_code == 400:
                    break
                print(f"  Open-Meteo respondeu {r.status_code}; nova tentativa em {15 * (tentativa + 1)} s")
                time.sleep(15 * (tentativa + 1))
            if r.status_code == 200:
                resp, modelo_usado = r.json(), modelo
                break
            print(f"  modelo {modelo} recusado ({r.status_code}): {r.text[:200]}")
        if resp is None:
            r.raise_for_status()
            sys.exit("Nenhum modelo sazonal aceito pelo Open-Meteo.")
        if isinstance(resp, dict):
            resp = [resp]
        for cod, item in zip(lote, resp):
            d = item["daily"]
            if k == 0 and cod == lote[0]:
                print("  modelo:", modelo_usado, "| variáveis recebidas:", sorted(d)[:8])
            datas = d["time"]
            serie = {v: pegar(d, nome, modelo_usado) for v, nome in VARS.items()}
            prev[cod] = {}
            for i, dia in enumerate(datas):
                if inicio.isoformat() <= dia <= fim.isoformat():
                    prev[cod][dia] = {v: (serie[v][i] if serie[v] else None) for v in VARS}
        print(f"  {min(k + LOTE, len(codigos))} de {len(codigos)} municípios")
        time.sleep(2)
    return prev, modelo_usado


def resumo(serie, normais, totais, valores):
    chuva = [valores[d]["chuva"] for d in valores]
    return {
        "chuva": arred(soma(chuva)) if None not in chuva else None,
        "chuva_normal": arred(soma([n["chuva"] for n in normais])),
        "chuva_tercos": [arred(quantil(totais, 1 / 3)), arred(quantil(totais, 2 / 3))],
        "tmax": arred(media([valores[d]["tmax"] for d in valores])),
        "tmax_normal": arred(media([n["tmax"] for n in normais])),
        "tmin": arred(media([valores[d]["tmin"] for d in valores])),
        "tmin_normal": arred(media([n["tmin"] for n in normais])),
    }


def main():
    inicio = date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else datetime.now(timezone(timedelta(hours=-3))).date()
    semanas = [(inicio + timedelta(days=7 * s), inicio + timedelta(days=7 * s + 6)) for s in range(4)]
    print(f"Previsão de {inicio:%d/%m/%Y} a {semanas[-1][1]:%d/%m/%Y}")
    municipios = ler_municipios()
    prev, modelo = baixar(municipios, inicio)

    saida = {}
    for cod, m in municipios.items():
        serie = ler_clima(cod)
        p = prev.get(cod, {})
        sem_out = []
        for a, b in semanas:
            datas = [a + timedelta(days=i) for i in range(7)]
            valores = {d.isoformat(): p.get(d.isoformat(), {v: None for v in VARS}) for d in datas}
            normais = [normal_do_dia(serie, d) for d in datas]
            sem_out.append(resumo(serie, normais, semana_nos_anos(serie, datas), valores))
        todas = [inicio + timedelta(days=i) for i in range(DIAS)]
        valores = {d.isoformat(): p.get(d.isoformat(), {v: None for v in VARS}) for d in todas}
        total = resumo(serie, [normal_do_dia(serie, d) for d in todas], semana_nos_anos(serie, todas), valores)
        saida[cod] = {"n": m["n"], "uf": m["uf"], "cint": m["cint"], "semanas": sem_out, "total": total,
                      "prev_diaria": {v: [arred(valores[d][v]) for d in valores] for v in VARS}}

    regioes = {}
    for reg in REGIOES:
        ms = [s for s in saida.values() if s["cint"] == reg]
        regioes[reg] = {"semanas": [{"chuva": arred(media([s["semanas"][i]["chuva"] for s in ms])),
                                     "chuva_normal": arred(media([s["semanas"][i]["chuva_normal"] for s in ms])),
                                     "tmed": arred(media([(s["semanas"][i]["tmax"] + s["semanas"][i]["tmin"]) / 2 for s in ms if s["semanas"][i]["tmax"] is not None])),
                                     "tmed_normal": arred(media([(s["semanas"][i]["tmax_normal"] + s["semanas"][i]["tmin_normal"]) / 2 for s in ms]))}
                                    for i in range(4)]}
    doc = {
        "gerado_em": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "inicio": inicio.isoformat(), "fim": semanas[-1][1].isoformat(),
        "semanas": [[a.isoformat(), b.isoformat()] for a, b in semanas],
        "fonte_previsao": f"ECMWF EC46/SEAS5 (dados abertos) via Open-Meteo, modelo {modelo}",
        "fonte_normal": "Clima diário Xavier et al. (2022), 1996-2025",
        "regioes": regioes, "municipios": saida,
    }
    os.makedirs(ARQUIVO, exist_ok=True)
    for caminho in (os.path.join(SAIDA, "mes.json"), os.path.join(ARQUIVO, f"mes_{inicio.isoformat()}.json")):
        with open(caminho, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
        print("gravado:", os.path.relpath(caminho, RAIZ))


if __name__ == "__main__":
    main()
