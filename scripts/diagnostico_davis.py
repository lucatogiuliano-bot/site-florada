"""Diagnóstico das estações Davis que a sua conta WeatherLink enxerga.

Roda NO SEU COMPUTADOR (não no GitHub), para que nomes e locais das estações
compartilhadas não fiquem públicos. A chave entra só pelo terminal, não fica
gravada em arquivo.

No terminal do VS Code (PowerShell), dentro da pasta do site:
    $env:WEATHERLINK_KEY = "sua chave"
    $env:WEATHERLINK_SECRET = "seu segredo"
    python scripts/diagnostico_davis.py

Mostra na tela, SEM nomes nem cidades das estações (pode mandar o print):
    - cada estação como "Estação 1, 2, 3...", o município do cinturão mais perto e a distância;
    - se as condições atuais respondem e os campos de temperatura e chuva que vêm nelas;
    - quantos dos 340 municípios do cinturão têm uma estação Davis a até 10, 20, 30 e 50 km.
Grava tudo em davis_diagnostico.json NA PASTA DO SITE: não suba esse arquivo
para o GitHub (o tutorial manda colocá-lo no .gitignore).
"""
import json
import math
import os
import sys
import time

try:
    import requests
except ImportError:
    sys.exit("Falta o pacote requests. Rode:  python -m pip install requests  e tente de novo.")

BASE = "https://api.weatherlink.com/v2"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAIXAS_KM = (10, 20, 30, 50)


def distancia_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def ler_cinturao():
    with open(os.path.join(RAIZ, "dados", "municipios.json"), encoding="utf-8") as f:
        todos = json.load(f)["municipios"]
    return {c: m for c, m in todos.items() if m.get("cint")}


def chamar(caminho, chave, segredo):
    r = requests.get(f"{BASE}/{caminho}", params={"api-key": chave},
                     headers={"X-Api-Secret": segredo}, timeout=30)
    return r.status_code, (r.json() if r.headers.get("content-type", "").startswith("application/json") else r.text)


def campos_interessantes(dados):
    chaves = ("temp", "rain", "hum", "dew", "ts")
    return {k: v for k, v in dados.items() if any(c in k.lower() for c in chaves)}


def main():
    chave = os.environ.get("WEATHERLINK_KEY")
    segredo = os.environ.get("WEATHERLINK_SECRET")
    if not chave or not segredo:
        sys.exit("Defina WEATHERLINK_KEY e WEATHERLINK_SECRET no terminal antes de rodar (veja o topo deste arquivo).")

    st, resp = chamar("stations", chave, segredo)
    if st != 200:
        sys.exit(f"A WeatherLink respondeu {st}: {resp}")
    estacoes = resp.get("stations", [])
    print(f"Sua chave enxerga {len(estacoes)} estações.\n")

    cint = ler_cinturao()
    relatorio = []
    for num, e in enumerate(estacoes, 1):
        sid = e.get("station_id")
        linha = {
            "station_id": sid,
            "nome": e.get("station_name"),
            "cidade": e.get("city"),
            "lat": e.get("latitude"),
            "lon": e.get("longitude"),
            "aparelho": e.get("product_number") or e.get("gateway_type"),
            "intervalo_min": e.get("recording_interval"),
        }
        linha["apelido"] = f"Estação {num}"
        if linha["lat"] is not None and linha["lon"] is not None:
            km, cod = min((distancia_km(linha["lat"], linha["lon"], m["lat"], m["lon"]), c) for c, m in cint.items())
            linha["municipio_mais_perto"] = f"{cint[cod]['n']} ({cint[cod]['uf']})"
            linha["km_ate_municipio"] = round(km, 1)
        else:
            linha["municipio_mais_perto"], linha["km_ate_municipio"] = None, None
        st, cur = chamar(f"current/{sid}", chave, segredo)
        linha["current_http"] = st
        sensores = []
        if st == 200:
            for s in cur.get("sensors", []):
                dados = (s.get("data") or [{}])[0]
                sensores.append({
                    "sensor_type": s.get("sensor_type"),
                    "data_structure_type": s.get("data_structure_type"),
                    "campos": campos_interessantes(dados),
                })
        else:
            linha["erro"] = cur
        linha["sensores"] = sensores
        relatorio.append(linha)

        print(f"{linha['apelido']} | mais perto de {linha['municipio_mais_perto']} a {linha['km_ate_municipio']} km | "
              f"aparelho {linha['aparelho']} | condições atuais: HTTP {st}")
        for s in sensores:
            if s["campos"]:
                print(f"    sensor {s['sensor_type']} (estrutura {s['data_structure_type']}): {s['campos']}")
        time.sleep(0.3)

    with open("davis_diagnostico.json", "w", encoding="utf-8") as f:
        json.dump(relatorio, f, ensure_ascii=False, indent=1)
    ok = sum(1 for r in relatorio if r["current_http"] == 200)
    print(f"\n{ok} de {len(relatorio)} estações responderam às condições atuais.")

    # cobertura: distância de cada município do cinturão até a estação Davis (que responde) mais perto
    boas = [r for r in relatorio if r["current_http"] == 200 and r["lat"] is not None and r["lon"] is not None]
    if boas:
        dist = {}
        for c, m in cint.items():
            dist[c] = min(distancia_km(m["lat"], m["lon"], r["lat"], r["lon"]) for r in boas)
        print(f"\nCobertura dos {len(cint)} municípios do cinturão pelas estações que responderam:")
        for f in FAIXAS_KM:
            n = sum(1 for d in dist.values() if d <= f)
            print(f"   até {f:>2} km: {n:>3} municípios ({100 * n / len(cint):.0f}%)")
        print("\nPor região do cinturão (municípios a até 20 km de uma estação / total):")
        for reg in ["TMG", "VOT", "SJO", "BEB", "ALT", "MAT", "PFE", "BRO", "DUA", "LIM", "AVA", "ITG"]:
            cods = [c for c, m in cint.items() if m["cint"] == reg]
            n = sum(1 for c in cods if dist[c] <= 20)
            print(f"   {reg}: {n} / {len(cods)}")
    print("\nNomes e locais das estações ficaram só em davis_diagnostico.json, no seu computador (não suba esse arquivo).")


if __name__ == "__main__":
    main()
