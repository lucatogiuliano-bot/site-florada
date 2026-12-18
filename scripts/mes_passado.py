"""
"Como foram as 4 semanas passadas": previsão do mês guardada × clima medido.

Lê a previsão mais recente em dados/tempo/arquivo/mes_<início>.json cujos 28 dias já têm
clima medido em dados/observado/municipios e grava dados/tempo/mes_passado.json
(+ cópia em dados/tempo/arquivo/mes_passado_<início>.json).

Por município e por semana: chuva prevista, medida e normal; terço previsto e medido;
temperatura média prevista e medida em relação ao normal.

Uso: python scripts/mes_passado.py            (mês mais recente completo)
     python scripts/mes_passado.py 2026-12-21 (previsão feita nessa data)
"""
import glob, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from semana_passada import ler, obs_do_dia, terco, media, TEMPO  # noqa: E402


def classe_temp(an):
    if an is None:
        return None
    return "quente" if an > 1 else ("frio" if an < -1 else "normal")


def main():
    arqs = sorted(glob.glob(os.path.join(TEMPO, "arquivo", "mes_2*.json")), reverse=True)
    if len(sys.argv) > 1:
        arqs = [os.path.join(TEMPO, "arquivo", f"mes_{sys.argv[1]}.json")]
    for a in arqs:
        prev = ler(a)
        dias = []
        for ini, fim in prev["semanas"]:
            d0 = ini
            import datetime as dt
            x = dt.date.fromisoformat(ini)
            dias.append([(x + dt.timedelta(days=i)).isoformat() for i in range(7)])
        todos = [d for s in dias for d in s]
        obs = {d: obs_do_dia(d) for d in todos}
        if all(obs.values()):
            break
        print(f"{os.path.basename(a)}: ainda falta clima medido de {sum(1 for o in obs.values() if not o)} dias")
    else:
        sys.exit("Nenhuma previsão de mês com os 28 dias medidos ainda.")
    print(f"Comparando a previsão de {prev['inicio']} a {prev['fim']}")

    mun, placar = {}, [{"chuva_certo": 0, "chuva_n": 0, "temp_certo": 0, "temp_n": 0} for _ in range(5)]
    for c, p in prev["municipios"].items():
        out = []
        for i, (s, datas) in enumerate(zip(p["semanas"] + [p["total"]], dias + [todos])):
            val = {v: [obs[d]["municipios"].get(c, {}).get(v, [None])[0] for d in datas] for v in ("chuva", "tmax", "tmin")}
            chuva_m = round(sum(val["chuva"]), 1) if None not in val["chuva"] else None
            tn = (s["tmax_normal"] + s["tmin_normal"]) / 2 if None not in (s["tmax_normal"], s["tmin_normal"]) else None
            an_p = (s["tmax"] + s["tmin"]) / 2 - tn if None not in (s["tmax"], s["tmin"], tn) else None
            tx, tm = media(val["tmax"]), media(val["tmin"])
            an_m = (tx + tm) / 2 - tn if None not in (tx, tm, tn) else None
            tp, to = terco(s["chuva"], s["chuva_tercos"]), terco(chuva_m, s["chuva_tercos"])
            cp, cm = classe_temp(an_p), classe_temp(an_m)
            if tp and to:
                placar[i]["chuva_n"] += 1; placar[i]["chuva_certo"] += tp == to
            if cp and cm:
                placar[i]["temp_n"] += 1; placar[i]["temp_certo"] += cp == cm
            out.append({"chuva_prev": s["chuva"], "chuva_medida": chuva_m, "chuva_normal": s["chuva_normal"],
                        "terco_prev": tp, "terco_medido": to,
                        "tanom_prev": None if an_p is None else round(an_p, 1), "tanom_medida": None if an_m is None else round(an_m, 1)})
        mun[c] = {"n": p["n"], "uf": p["uf"], "cint": p["cint"], "semanas": out[:4], "total": out[4]}
    doc = {"inicio": prev["inicio"], "fim": prev["fim"], "semanas": prev["semanas"],
           "fonte_previsao": prev.get("fonte_previsao"),
           "placar": {"semanas": placar[:4], "total": placar[4]}, "municipios": mun}
    for p in (os.path.join(TEMPO, "mes_passado.json"), os.path.join(TEMPO, "arquivo", f"mes_passado_{prev['inicio']}.json")):
        with open(p, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    print("Placar:", doc["placar"])


if __name__ == "__main__":
    main()
