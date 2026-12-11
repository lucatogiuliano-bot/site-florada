"""Índice diário da MJO (RMM, Wheeler e Hendon, 2004) para o site da florada.

Baixa o RMM do Bureau of Meteorology (Austrália); se falhar ou estiver
atrasado, usa a cópia da ferramenta de teleconexões da UNIFEI (mesmo arquivo).
Grava dados/indices/mjo.json (situação de hoje, últimos 90 dias e o mês passado)
e acrescenta o resumo de cada mês fechado em dados/indices/mjo_mensal.json.

As frases seguem a seção R54 do protocolo (v85): o sinal só vale de 21/06 a 31/10;
fases 7 e 8 -> tendência de mais chuva; fases 2 e 3 -> tendência de menos chuva
(par exploratório); a MJO muda a chance, não decide a chuva.

Uso:
  python scripts/mjo_rmm.py                 # baixa e grava
  python scripts/mjo_rmm.py --arquivo X.txt # usa um arquivo local (teste)
  python scripts/mjo_rmm.py --hoje 2026-09-15 --arquivo X.txt   # simula outra data
"""
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "dados", "indices")

FONTES = [
    ("Bureau of Meteorology (Austrália)", "https://www.bom.gov.au/clim_data/IDCKGEM000/rmm.74toRealtime.txt"),
    ("Bureau of Meteorology (Austrália), endereço antigo", "http://www.bom.gov.au/climate/mjo/graphics/rmm.74toRealtime.txt"),
    ("UNIFEI, ferramenta de teleconexões (cópia do RMM do BoM)", "https://meteorologia.unifei.edu.br/teleconexoes/cache/mjo.txt"),
]
ATRASO_MAX = 7          # dias: arquivo mais velho que isso -> tenta a próxima fonte
CREDITO = ("Índice RMM (Wheeler e Hendon, 2004). © Bureau of Meteorology, "
           "Commonwealth of Australia. Tendências calculadas pelo site com o clima de 1996–2025.")

# onde está a chuva forte da MJO em cada fase (texto do site)
ONDE = {1: "sobre a África e o oeste do Oceano Índico", 2: "sobre o Oceano Índico",
        3: "sobre o leste do Oceano Índico", 4: "sobre a Indonésia (Continente Marítimo)",
        5: "sobre a Indonésia e o norte da Austrália", 6: "sobre o oeste do Oceano Pacífico",
        7: "sobre o Pacífico central", 8: "sobre o leste do Pacífico e as Américas"}
FASES_MAIS = (7, 8)
FASES_MENOS = (2, 3)


def ler_texto(txt):
    """Devolve {data: (fase, amplitude)}; dias faltantes (999 ou 1.E36) ficam de fora."""
    serie = {}
    for linha in txt.splitlines():
        p = linha.split()
        if len(p) < 7 or not p[0].isdigit():
            continue
        try:
            d = dt.date(int(p[0]), int(p[1]), int(p[2]))
            fase, amp = int(float(p[5])), float(p[6])
        except ValueError:
            continue
        if not 1 <= fase <= 8 or amp > 100:
            continue
        serie[d] = (fase, round(amp, 2))
    return serie


CABECALHO = {"User-Agent": "site-florada/1.0 (+https://github.com/lucatogiuliano-bot/site-florada; "
                           "leitura diaria do indice RMM)"}


def abrir(url):
    """Lê a URL com verificação TLS normal. Se o servidor não enviar o certificado
    intermediário (caso da UNIFEI), busca esse intermediário no endereço AIA do próprio
    certificado (pacote aia) e verifica a cadeia completa. A verificação nunca é desligada."""
    req = urllib.request.Request(url, headers=CABECALHO)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read()
    except urllib.error.URLError as e:
        if "CERTIFICATE_VERIFY_FAILED" not in str(e):
            raise
    from aia import AIASession  # instalado no workflow: pip install aia
    ctx = AIASession().ssl_context_from_url(url)
    with urllib.request.urlopen(req, timeout=60, context=ctx) as r:
        return r.read()


def baixar():
    for nome, url in FONTES:
        try:
            serie = ler_texto(abrir(url).decode("utf-8", "replace"))
        except Exception as e:  # noqa: BLE001
            print(f"{nome}: falhou ({e})")
            continue
        if not serie:
            print(f"{nome}: arquivo sem dados")
            continue
        ultimo = max(serie)
        atraso = (dt.date.today() - ultimo).days
        print(f"{nome}: último dia {ultimo} ({atraso} dias de atraso)")
        if atraso <= ATRASO_MAX:
            return serie, nome, url
    raise SystemExit("nenhuma fonte do RMM respondeu com dado recente")


def na_janela(d):
    return (d.month, d.day) >= (6, 21) and (d.month, d.day) <= (10, 31)


def frase_dia(d, fase, amp):
    if amp < 1:
        return ("A MJO está fraca (amplitude abaixo de 1). Quando ela está fraca, "
                "não se espera influência dela na chuva do cinturão.")
    base = f"A MJO está na fase {fase}, com a chuva forte dela {ONDE[fase]}."
    if not na_janela(d):
        return (base + " Fora do período de 21/06 a 31/10, ela não mostrou relação clara "
                "com a chuva do cinturão nos testes com o clima de 1996 a 2025.")
    if fase in FASES_MAIS:
        return (base + " De 1996 a 2025, nesta época, dias assim foram seguidos, cerca de 5 dias "
                "depois, de chuva acima do normal no cinturão, e a chance de o pomar de sequeiro "
                "liberar a florada nos 15 dias seguintes quase dobrou. É uma tendência: muda a "
                "chance, não garante a chuva.")
    if fase in FASES_MENOS:
        return (base + " De 1996 a 2025, nesta época, dias assim foram seguidos de chuva abaixo "
                "do normal no cinturão, e a chance de liberar a florada nos 15 dias seguintes caiu "
                "pela metade. É uma tendência, ainda em confirmação: não impede a chuva.")
    return base + " Esta fase não mostrou efeito claro na chuva do cinturão nesta época."


def resumo_mes(serie, ano, mes):
    d = dt.date(ano, mes, 1)
    dias = []
    while d.month == mes:
        if d in serie:
            dias.append(serie[d])
        d += dt.timedelta(days=1)
    if not dias:
        return None
    n = len(dias)
    ativos = [f for f, a in dias if a >= 1]
    c = {k: sum(1 for f in ativos if f in g) for k, g in
         (("fases_7_8", FASES_MAIS), ("fases_2_3", FASES_MENOS), ("fases_4_5", (4, 5)))}
    saldo = round((c["fases_7_8"] - c["fases_2_3"]) / n, 2)
    tem_sinal = mes in (7, 8, 9, 10)
    if saldo >= 0.15:
        tend = "mais chuva"
    elif saldo <= -0.15:
        tend = "menos chuva"
    else:
        tend = "equilibrado"
    nome = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto",
            "setembro", "outubro", "novembro", "dezembro"][mes - 1]
    txt = (f"Em {nome}, a MJO esteve ativa em {len(ativos)} de {n} dias: "
           f"{c['fases_7_8']} nas fases 7 e 8 e {c['fases_2_3']} nas fases 2 e 3.")
    if not tem_sinal:
        txt += (" Nesta época do ano a MJO não mostrou relação clara com a chuva do cinturão, "
                "então ela fica só como informação.")
    elif tend == "equilibrado":
        txt += " Os dias se equilibraram, então a MJO não puxou o mês para nenhum lado."
    else:
        txt += (f" O saldo apontava para {tend} que o normal. De julho a outubro, de 1996 a 2025, "
                "meses com saldo positivo tenderam a ser mais chuvosos e meses com saldo negativo, "
                "mais secos (relação moderada: correlação de 0,34).")
    return {"ano": ano, "mes": mes, "dias_no_arquivo": n, "dias_ativos": len(ativos), **c,
            "saldo_7_8_menos_2_3": saldo, "tendencia": tend, "epoca_com_sinal": tem_sinal,
            "frase": txt,
            "combinou": None,  # preenchido pelo script do "mês passado" com a chuva medida
            }


def main():
    args = sys.argv[1:]
    hoje = dt.date.today()
    if "--hoje" in args:
        hoje = dt.date.fromisoformat(args[args.index("--hoje") + 1])
    if "--arquivo" in args:
        caminho = args[args.index("--arquivo") + 1]
        with open(caminho, encoding="utf-8", errors="replace") as f:
            serie = ler_texto(f.read())
        nome, url = "arquivo local (teste)", caminho
    else:
        serie, nome, url = baixar()
    serie = {d: v for d, v in serie.items() if d <= hoje}
    ultimo = max(serie)
    fase, amp = serie[ultimo]
    ini = ultimo - dt.timedelta(days=89)
    mes_ant = (hoje.replace(day=1) - dt.timedelta(days=1))
    out = {
        "fonte": nome, "url": url, "credito": CREDITO,
        "gerado_em": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "regra": "protocolo v85, seção R54",
        "hoje": {"data": ultimo.isoformat(), "fase": fase, "amplitude": amp, "ativa": amp >= 1,
                 "janela_21jun_31out": na_janela(hoje), "frase": frase_dia(hoje, fase, amp)},
        "ultimos_90_dias": [[d.isoformat(), *serie[d]] for d in sorted(serie) if d >= ini],
        "mes_passado": resumo_mes(serie, mes_ant.year, mes_ant.month),
    }
    os.makedirs(SAIDA, exist_ok=True)
    with open(os.path.join(SAIDA, "mjo.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    # histórico mensal: acrescenta o mês fechado se ainda não estiver lá
    pm = os.path.join(SAIDA, "mjo_mensal.json")
    hist = json.load(open(pm, encoding="utf-8")) if os.path.exists(pm) else {"meses": []}
    if out["mes_passado"] and not any(m["ano"] == mes_ant.year and m["mes"] == mes_ant.month
                                      for m in hist["meses"]):
        hist["meses"].append(out["mes_passado"])
        with open(pm, "w", encoding="utf-8") as f:
            json.dump(hist, f, ensure_ascii=False, indent=1)
    print(f"fonte: {nome}; último dia {ultimo}: fase {fase}, amplitude {amp}")
    print(out["hoje"]["frase"])
    if out["mes_passado"]:
        print(out["mes_passado"]["frase"])


if __name__ == "__main__":
    main()
