"""
"Como foi a semana passada" (Tela 10): previsão guardada × clima medido.

Lê a previsão mais recente em dados/tempo/arquivo/semana_<início>.json cujos
7 dias já têm clima medido em dados/observado/municipios, e grava
dados/tempo/semana_passada.json (+ cópia em dados/tempo/arquivo/passada_<início>.json).

Por município: previsto, medido e normal dia a dia; totais da semana; terço da
chuva previsto e medido (abaixo / dentro / acima do normal, pelos terços de 1996–2025);
erro médio da Tmáx e da Tmín; fonte e situação do dado medido.

Uso: python scripts/semana_passada.py            (semana mais recente completa)
     python scripts/semana_passada.py 2026-12-14 (semana que começou nessa data)
"""
import glob, json, os, sys, datetime as dt

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEMPO = os.path.join(RAIZ, "dados", "tempo")
OBS = os.path.join(RAIZ, "dados", "observado", "municipios")


def ler(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def obs_do_dia(d):
    p = os.path.join(OBS, d[:4], f"{d}.json")
    return ler(p) if os.path.exists(p) else None


def terco(v, tercos):
    if v is None or not tercos or None in tercos:
        return None
    return "abaixo" if v < tercos[0] else ("acima" if v > tercos[1] else "dentro")


def media(x):
    x = [v for v in x if v is not None]
    return round(sum(x) / len(x), 1) if x else None


def main():
    arqs = sorted(glob.glob(os.path.join(TEMPO, "arquivo", "semana_*.json")), reverse=True)
    if len(sys.argv) > 1:
        arqs = [os.path.join(TEMPO, "arquivo", f"semana_{sys.argv[1]}.json")]
    for a in arqs:
        prev = ler(a)
        datas = next(iter(prev["municipios"].values()))["datas"]
        obs = [obs_do_dia(d) for d in datas]
        if all(obs):
            break
        print(f"{os.path.basename(a)}: falta clima medido de {[d for d, o in zip(datas, obs) if not o]}")
    else:
        sys.exit("Nenhuma semana prevista com os 7 dias medidos ainda.")
    print(f"Comparando a previsão de {prev['inicio']} a {prev['fim']}")

    mun, acerto, n_terco, erros_chuva, erros_tx, erros_tn = {}, 0, 0, [], [], []
    placar = {}   # por modelo (e "media"): acertos do terço da chuva e erro da chuva da semana
    regioes = {}
    for c, p in prev["municipios"].items():
        med = {v: [o["municipios"].get(c, {}).get(v, [None] * 4) for o in obs] for v in ("chuva", "tmax", "tmin")}
        val = {v: [x[0] for x in med[v]] for v in med}
        sem_p, sem_o = p["semana"]["chuva"], (round(sum(val["chuva"]), 1) if None not in val["chuva"] else None)
        tp, to = terco(sem_p, p["semana"]["chuva_tercos"]), terco(sem_o, p["semana"]["chuva_tercos"])
        ex = [round(a - b, 1) if None not in (a, b) else None for a, b in zip(p["prev"]["tmax"], val["tmax"])]
        en = [round(a - b, 1) if None not in (a, b) else None for a, b in zip(p["prev"]["tmin"], val["tmin"])]
        situ = sorted({x[3] for v in med for x in med[v] if x[3]})
        fonte = sorted({x[1] for x in med["chuva"] if x[1]})
        mun[c] = {"n": p["n"], "uf": p["uf"], "cint": p["cint"], "datas": datas,
                  "prev": {v: p["prev"][v] for v in ("chuva", "tmax", "tmin")},
                  "medido": val, "normal": {v: p["normal"][v] for v in ("chuva", "tmax", "tmin")},
                  "fonte_chuva": fonte, "situacao": situ,
                  "km_chuva": max((x[2] for x in med["chuva"] if x[2] is not None), default=None),
                  "semana": {"chuva_prev": sem_p, "chuva_medida": sem_o, "chuva_normal": p["semana"]["chuva_normal"],
                             "chuva_tercos": p["semana"]["chuva_tercos"], "terco_prev": tp, "terco_medido": to,
                             "tmax_prev": p["semana"]["tmax"], "tmax_medida": media(val["tmax"]),
                             "tmin_prev": p["semana"]["tmin"], "tmin_medida": media(val["tmin"]),
                             "erro_medio_tmax": media(ex), "erro_medio_tmin": media(en)}}
        if tp and to:
            n_terco += 1; acerto += tp == to
        # cada modelo, quando a previsão guardada tem os três
        candidatos = {"media": {"chuva": sem_p, "tmax": p["semana"]["tmax"], "tmin": p["semana"]["tmin"]}}
        candidatos.update({k: m for k, m in p.get("modelos", {}).items()})
        mun[c]["modelos"] = {}
        for k, m in candidatos.items():
            tk = terco(m["chuva"], p["semana"]["chuva_tercos"])
            pl = placar.setdefault(k, {"certo": 0, "n": 0, "erro_chuva": [], "erro_tmed": []})
            if tk and to:
                pl["n"] += 1; pl["certo"] += tk == to
            if None not in (m["chuva"], sem_o):
                pl["erro_chuva"].append(abs(m["chuva"] - sem_o))
            tmed_p = (m["tmax"] + m["tmin"]) / 2 if None not in (m["tmax"], m["tmin"]) else None
            tmed_o = (media(val["tmax"]) + media(val["tmin"])) / 2 if None not in (media(val["tmax"]), media(val["tmin"])) else None
            if None not in (tmed_p, tmed_o):
                pl["erro_tmed"].append(abs(tmed_p - tmed_o))
            if k != "media":
                mun[c]["modelos"][k] = {"chuva": m["chuva"], "terco": tk, "tmax": m["tmax"], "tmin": m["tmin"]}
        if None not in (sem_p, sem_o):
            erros_chuva.append(abs(sem_p - sem_o))
        erros_tx += [abs(e) for e in ex if e is not None]; erros_tn += [abs(e) for e in en if e is not None]
        r = regioes.setdefault(p["cint"], {"prev": [], "med": [], "norm": []})
        r["prev"].append(sem_p); r["med"].append(sem_o); r["norm"].append(p["semana"]["chuva_normal"])
    doc = {"inicio": prev["inicio"], "fim": prev["fim"], "fonte_previsao": prev.get("fonte_previsao"),
           "fonte_medido": "CIIAGRO/IAC (estação mais próxima, regra da seção R53.7); NASA POWER onde indicado",
           "convencao": "dia civil D = janela do CIIAGRO de 7h de D às 7h de D+1",
           "resumo": {"municipios": len(mun), "terco_da_chuva_certo": f"{acerto} de {n_terco}",
                      "erro_medio_chuva_semana_mm": media(erros_chuva),
                      "erro_medio_tmax_c": media(erros_tx), "erro_medio_tmin_c": media(erros_tn)},
           "placar_modelos": {k: {"terco_certo": v["certo"], "municipios": v["n"],
                                  "erro_medio_chuva_semana_mm": media(v["erro_chuva"]), "erro_medio_tmed_c": media(v["erro_tmed"])}
                              for k, v in placar.items()},
           "modelos": prev.get("modelos"),
           "regioes": {k: {"chuva_prev": media(v["prev"]), "chuva_medida": media(v["med"]), "chuva_normal": media(v["norm"])}
                       for k, v in regioes.items()},
           "municipios": mun}
    for p in (os.path.join(TEMPO, "semana_passada.json"), os.path.join(TEMPO, "arquivo", f"passada_{prev['inicio']}.json")):
        with open(p, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    print("Resumo:", doc["resumo"])


if __name__ == "__main__":
    main()
