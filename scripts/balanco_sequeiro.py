"""
Balanço hídrico do sequeiro e estado da liberação da florada por município (passo 2b).

Usa o mesmo motor do site (js/modelo.js, modelo de consenso, protocolo v84):
  - balanço de Thornthwaite e Mather (1955) começando com o solo cheio em 1º de janeiro;
  - ETc do sequeiro = 0,7 × ETo;
  - indução de 90 dias a partir de 23/03; liberação no primeiro excesso hídrico depois disso;
  - defasagem de 14 dias e 200 graus-dia de Ometto (Tb 13 °C, TB 36 °C);
  - regra de borda (R45): sem liberação ou sem 200 GD até 31/12 → borda (31/10).
Irrigado sem registro: liberação logo após a indução (21/06), como no site.

Entradas do ano corrente:
  chuva, Tmáx, Tmín: dados/observado/municipios (CIIAGRO, regra R53; NASA POWER onde indicado)
  ETo: dados/observado/eto/AAAA.json (ECMWF via Open-Meteo, × FATOR_ETO do mês); dia sem ETo → normal do Xavier do dia, marcado
  próxima semana: dados/tempo/semana.json (previsão ECMWF)
  dias depois da previsão: normal do Xavier 1996–2025 (só para estimar a data da florada)

Saída: dados/liberacao/estado.json (+ arquivo/estado_AAAA-MM-DD.json)

Uso:
  python scripts/balanco_sequeiro.py                 # ano corrente, até ontem
  python scripts/balanco_sequeiro.py validar 3505500 # confere o motor com o histórico (Xavier 1996–2025)
"""
import json, math, os, sys, datetime as dt

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "dados")
P = dict(inicio="03-23", dias_inducao=90, defasagem=14, soma_gd=200, tb=13.0, TB=36.0, cad=100, kc_seq=0.7)

# Correção da ETo do ECMWF para a régua do Xavier (o histórico do modelo).
# Fator = média Xavier ÷ média ECMWF no mês, 36 municípios, 2025 (dados/observado/eto/diagnostico_2025.json).
# O ECMWF fica ~11 % acima do Xavier no ano e ~19 % em junho-julho. Vale para a ETo medida e para a da previsão;
# a normal do Xavier (usada onde falta ETo) não é corrigida. O arquivo baixado fica com o valor original.
FATOR_ETO = {1: 0.94, 2: 0.94, 3: 0.91, 4: 0.89, 5: 0.84, 6: 0.81,
             7: 0.81, 8: 0.85, 9: 0.91, 10: 0.88, 11: 0.93, 12: 0.96}


def ler(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


# ---------- motor (igual ao js/modelo.js) ----------
def gd_ometto(tmax, tmin, tb=13.0, TB=36.0):
    if tmax is None or tmin is None:
        return float("nan")
    if tmin > tmax:
        tmax, tmin = tmin, tmax
    if tmax - tmin < 1e-9:
        return min(max(tmax - tb, 0), TB - tb)
    a = tmax - tmin
    if tmax <= tb:
        return 0.0
    if tmin >= tb and tmax <= TB:
        return a / 2 + tmin - tb
    if tmin < tb and tmax <= TB:
        return (tmax - tb) ** 2 / (2 * a)
    if tmin >= tb and tmax > TB:
        return a / 2 + tmin - tb - (tmax - TB) ** 2 / (2 * a)
    return ((tmax - tb) ** 2 - (tmax - TB) ** 2) / (2 * a)


def balanco_tm(chuva, etc, cad, arm0=None, neg0=None):
    """Devolve (excesso diário, armazenamento diário). Solo cheio no início, salvo arm0."""
    arm = cad if arm0 is None else arm0
    neg = 0.0 if neg0 is None else neg0
    exc, armz = [], []
    for c, e in zip(chuva, etc):
        s = c - e
        if s < 0:
            neg += s
            arm = cad * math.exp(neg / cad)
            exc.append(0.0)
        else:
            exc.append(max(arm + s - cad, 0.0))
            arm = min(cad, arm + s)
            neg = cad * math.log(arm / cad) if arm > 0 else neg
        armz.append(arm)
    return exc, armz, neg


def prever(datas, excesso, gd, liberacao_fixa=None):
    """Igual ao preverFlorada do site. liberacao_fixa: índice (irrigado sem registro)."""
    ano = datas[0][:4]
    i0 = datas.index(f"{ano}-{P['inicio']}")
    lib = liberacao_fixa
    if lib is None:
        for i in range(i0 + P["dias_inducao"], len(datas)):
            if excesso[i] > 0:
                lib = i
                break
    if lib is None:
        return None, None
    soma = 0.0
    for i in range(lib + P["defasagem"], len(datas)):
        soma += gd[i]
        if soma >= P["soma_gd"]:
            return lib, i
    return lib, None


# ---------- clima ----------
def xavier(cod):
    cl = ler(os.path.join(DADOS, "clima", f"{cod}.json"))
    ini, e = dt.date.fromisoformat(cl["inicio"]), cl["escala"]
    dias = [ini + dt.timedelta(days=i) for i in range(len(cl["chuva"]))]
    f = lambda v: None if v is None else v / e
    return {d: (f(c), f(x), f(n), f(o)) for d, c, x, n, o in zip(dias, cl["chuva"], cl["tmax"], cl["tmin"], cl["eto"])}


def normais(serie):
    """Normal por dia do ano (média de 7 dias, 1996–2025) de chuva, Tmáx, Tmín, ETo e GD."""
    acum = {}
    for d, (c, x, n, o) in serie.items():
        for k in range(-3, 4):
            dd = d + dt.timedelta(days=k)
            acum.setdefault((dd.month, dd.day), []).append((c, x, n, o, gd_ometto(x, n)))
    out = {}
    for md, vals in acum.items():
        col = list(zip(*vals))
        out[md] = [sum(v for v in c if v is not None and not math.isnan(v)) / max(1, sum(1 for v in c if v is not None and not math.isnan(v))) for c in col]
    return out


def validar(cod):
    """Recalcula 1996–2025 com o Xavier e compara com dados/historico (mesmo motor do site)."""
    m = ler(os.path.join(DADOS, "municipios.json"))["municipios"][cod]
    h = ler(os.path.join(DADOS, "historico", f"{m['uf']}.json"))
    anos, hist = h["anos"], h["municipios"][cod]
    s = xavier(cod)
    iguais = {"i": 0, "s": 0, "s100": 0}; n = 0
    for ano in range(1996, 2026):
        dias = [d for d in sorted(s) if d.year == ano]
        datas = [d.isoformat() for d in dias]
        ch = [s[d][0] for d in dias]; eto = [s[d][3] for d in dias]
        gd = [gd_ometto(s[d][1], s[d][2]) for d in dias]
        i0 = datas.index(f"{ano}-{P['inicio']}")
        res = {}
        for k, cad in (("s", m["solo"]["cad40"]), ("s100", 100)):
            exc, _, _ = balanco_tm(ch, [P["kc_seq"] * e for e in eto], cad)
            _, f = prever(datas, exc, gd)
            res[k] = dias[f].timetuple().tm_yday if f is not None else None
        _, f = prever(datas, [0] * len(dias), gd, liberacao_fixa=i0 + P["dias_inducao"])
        res["i"] = dias[f].timetuple().tm_yday if f is not None else None
        j = ano - anos[0]
        n += 1
        for k in iguais:
            borda = j in hist.get(k + "b", [])
            esperado = None if borda else hist[k][j]
            iguais[k] += (res[k] == esperado) or (res[k] is None and borda)
    print(f"{m['n']}: iguais ao histórico em {n} anos -> irrigado {iguais['i']}, sequeiro solo {iguais['s']}, sequeiro CAD 100 {iguais['s100']}")


# ---------- ano corrente ----------
def estado_ano(hoje):
    ano = hoje.year
    mun = {c: v for c, v in ler(os.path.join(DADOS, "municipios.json"))["municipios"].items() if v.get("cint")}
    pasta_obs = os.path.join(DADOS, "observado", "municipios", str(ano))
    obs = {}
    d = dt.date(ano, 1, 1)
    while d < hoje:
        p = os.path.join(pasta_obs, f"{d.isoformat()}.json")
        if not os.path.exists(p):
            break
        obs[d] = ler(p)["municipios"]
        d += dt.timedelta(days=1)
    pe = os.path.join(DADOS, "observado", "eto", f"{ano}.json")
    eto_om = ler(pe)["municipios"] if os.path.exists(pe) else {}
    ps = os.path.join(DADOS, "tempo", "semana.json")
    prev = ler(ps) if os.path.exists(ps) else None
    print(f"{len(obs)} dias medidos em {ano}; ETo do Open-Meteo em {len(eto_om)} municípios; previsão: {prev['inicio'] if prev else 'não'}")

    saida, resumo = {}, {}
    for cod, m in mun.items():
        nor = normais(xavier(cod))
        dias, ch, tx, tn, eto, flags = [], [], [], [], [], {"eto_normal": 0, "chuva_nasa": 0, "sem_dado": 0}
        for d, mm in sorted(obs.items()):
            r = mm.get(cod)
            if not r or r["chuva"][0] is None or r["tmax"][0] is None or r["tmin"][0] is None:
                break          # para no último dia completo
            e = eto_om.get(cod, {}).get(d.isoformat())
            if e is None:
                e = nor[(d.month, d.day)][3]; flags["eto_normal"] += 1
            else:
                e = e * FATOR_ETO[d.month]
            flags["chuva_nasa"] += r["chuva"][3] == "e"
            dias.append(d); ch.append(r["chuva"][0]); tx.append(r["tmax"][0]); tn.append(r["tmin"][0]); eto.append(e)
        if not dias:
            continue
        ultimo = dias[-1]
        # previsão da semana e, depois dela, normais até 31/12 (só para estimar datas)
        fut_d, fut_ch, fut_tx, fut_tn, fut_eto, sem_prev = [], [], [], [], [], []
        pm = prev["municipios"].get(cod) if prev else None
        d = ultimo + dt.timedelta(days=1)
        while d.year == ano:
            k = pm["datas"].index(d.isoformat()) if pm and d.isoformat() in pm["datas"] else None
            if k is not None and pm["prev"]["chuva"][k] is not None:
                fut_ch.append(pm["prev"]["chuva"][k]); fut_tx.append(pm["prev"]["tmax"][k]); fut_tn.append(pm["prev"]["tmin"][k]); ep = pm["prev"]["eto"][k]
                fut_eto.append(ep * FATOR_ETO[d.month] if ep is not None else nor[(d.month, d.day)][3])
            else:
                n = nor[(d.month, d.day)]
                fut_ch.append(n[0]); fut_tx.append(n[1]); fut_tn.append(n[2]); fut_eto.append(n[3]); sem_prev.append(len(fut_d))
            fut_d.append(d); d += dt.timedelta(days=1)
        com_prev = [k for k in range(len(fut_d)) if k not in set(sem_prev)]
        n_prev = (max(com_prev) + 1) if com_prev else 0   # dias até o fim da previsão (lacuna antes dela = normal)
        datas = [x.isoformat() for x in dias + fut_d]
        gd = [gd_ometto(a, b) for a, b in zip(tx + fut_tx, tn + fut_tn)]
        i0 = datas.index(f"{ano}-{P['inicio']}") if f"{ano}-{P['inicio']}" in datas else None
        fim_ind = None if i0 is None else i0 + P["dias_inducao"]
        n_obs = len(dias)
        reg = {"n": m["n"], "uf": m["uf"], "cint": m["cint"], "ate": ultimo.isoformat(), "fontes": flags}

        for chave, cad in (("sequeiro_solo", m.get("solo", {}).get("cad40") or 100), ("sequeiro_100", 100)):
            etc = [P["kc_seq"] * e for e in eto]
            exc, arm, neg = balanco_tm(ch, etc, cad)
            r = {"cad": cad, "agua_no_solo_pct": round(100 * arm[-1] / cad), "chuva_ultimos_30d": round(sum(ch[-30:]), 1)}
            # semana prevista: o balanço continua com a chuva prevista
            exc_p, _, _ = balanco_tm([c for c in fut_ch[:n_prev]], [P["kc_seq"] * e for e in fut_eto[:n_prev]], cad, arm0=arm[-1], neg0=neg)
            if i0 is None or n_obs <= i0:
                r["fase"] = "antes_da_inducao"
            elif n_obs < fim_ind:
                r["fase"] = "inducao"; r["fim_inducao"] = datas[fim_ind]
            else:
                lib, flo = prever(datas[:n_obs], exc, gd[:n_obs])
                if lib is None:
                    r["fase"] = "aguardando_chuva"
                    r["falta_mm_para_liberar"] = round(cad - arm[-1], 1)
                    k = next((j for j, x in enumerate(exc_p) if x > 0), None)
                    if k is not None:
                        r["pode_liberar_na_semana"] = fut_d[k].isoformat()
                elif flo is not None:
                    r["fase"] = "florada"; r["liberacao"] = datas[lib]; r["florada"] = datas[flo]
                else:
                    r["fase"] = "liberado"; r["liberacao"] = datas[lib]
                    r["gd_acumulado"] = round(sum(g for g in gd[lib + P["defasagem"]:n_obs] if not math.isnan(g)), 1)
                    _, flo_e = prever(datas, exc + [0] * len(fut_d), gd, liberacao_fixa=lib)
                    if flo_e is not None:
                        r["florada_estimada"] = datas[flo_e]
            if hoje >= dt.date(ano, 12, 31) and r["fase"] in ("aguardando_chuva", "liberado"):
                r["fase"] = "borda"; r["florada"] = f"{ano}-10-31"
            reg[chave] = r
        # irrigado sem registro: liberação logo após a indução
        if fim_ind is not None and n_obs >= fim_ind:
            _, flo = prever(datas, [0] * len(datas), gd, liberacao_fixa=fim_ind)
            reg["irrigado_sem_registro"] = {"liberacao": datas[fim_ind], ("florada" if flo is not None and flo < n_obs else "florada_estimada"): datas[flo] if flo is not None else None}
        saida[cod] = reg
        for chave in ("sequeiro_solo", "sequeiro_100"):
            resumo.setdefault(chave, {}).setdefault(reg[chave]["fase"], 0)
            resumo[chave][reg[chave]["fase"]] += 1

    doc = {"ano": ano, "gerado_em": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
           "modelo": "consenso (protocolo v84): indução 90 dias desde 23/03; liberação no 1º excesso; 14 dias; 200 GD Ometto (Tb 13, TB 36); ETc sequeiro 0,7 ETo; borda R45",
           "fontes": "chuva/Tmáx/Tmín: CIIAGRO (R53) e NASA POWER; ETo: ECMWF via Open-Meteo corrigida mês a mês para a régua do Xavier (normal do Xavier onde faltou); semana: previsão ECMWF; depois: normais Xavier 1996–2025",
           "resumo": resumo, "municipios": saida}
    os.makedirs(os.path.join(DADOS, "liberacao", "arquivo"), exist_ok=True)
    for p in (os.path.join(DADOS, "liberacao", "estado.json"), os.path.join(DADOS, "liberacao", "arquivo", f"estado_{hoje.isoformat()}.json")):
        with open(p, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    print("Resumo por fase:", resumo)


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "validar":
        for c in sys.argv[2:]:
            validar(c)
    else:
        estado_ano((dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=3)).date() if len(sys.argv) < 2 else dt.date.fromisoformat(sys.argv[1]))
