"""
Coletor de dados diários do CIIAGRO/IAC (Portal Agrometeorológico e Hidrológico de SP).

Consulta o formulário público "Dados diários" (POST https://ciiagro.org.br/diario/cdiaria),
uma vez por data, com todas as estações marcadas, e salva um JSON por dia em
dados/observado/ciiagro/AAAA/AAAA-MM-DD.json.

Convenção conferida em 10/12/2026 (Adamantina): a "data" do formulário é o dia em que a
janela TERMINA. Data 09/12 = das 7h de 08/12 às 7h de 09/12 (2,286 mm, Tmáx 33,29,
iguais à linha "08/12 07:00 a 09/12 07:00" da página da estação).

Não acessa /ema/index.php nem /ema/minutos.php (proibidos no robots.txt do site).

Uso:
  python scripts/coletor_ciiagro.py                         # últimas 3 datas (rotina diária)
  python scripts/coletor_ciiagro.py 2025-12-01 2026-03-31   # carga de um período
"""
import json, os, re, sys, time, unicodedata, datetime as dt
from html.parser import HTMLParser
import requests

BASE = "https://ciiagro.org.br/diario/"
URL_CONSULTA = BASE + "cdiaria"
FORM_CANDIDATAS = [os.environ.get("CIIAGRO_FORM_URL", ""), BASE, BASE + "index.php",
                   BASE + "diaria", BASE + "consulta"]
PASTA = os.path.join("dados", "observado", "ciiagro")
ARQ_EST = os.path.join(PASTA, "estacoes.json")
PAUSA_S = 5
UA = {"User-Agent": "site-florada/1.0 (projeto de pesquisa ESALQ/USP; uma consulta por dia)"}
COLS = ["tmin", "tmed", "tmax", "urmin", "urmed", "urmax", "chuva"]


class Tabela(HTMLParser):
    """Junta as linhas <tr> e os textos das células, e os checkboxes estacao_id[]."""
    def __init__(self):
        super().__init__()
        self.linhas, self.linha, self.cel, self.dentro = [], None, "", False
        self.checks, self._chk = [], None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "tr":
            self.linha = []
        elif tag in ("td", "th"):
            self.dentro, self.cel = True, ""
        elif tag == "input" and a.get("name") == "estacao_id[]":
            self._chk = [a.get("value"), ""]
            self.checks.append(self._chk)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.linha is not None:
            self.linha.append(" ".join(self.cel.split()))
            self.dentro = False
        elif tag == "tr" and self.linha is not None:
            self.linhas.append(self.linha)
            self.linha = None
        elif tag in ("label", "div", "li", "br", "p"):
            self._chk = None

    def handle_data(self, d):
        if self.dentro:
            self.cel += d
        if self._chk is not None and d.strip() and not self._chk[1]:
            self._chk[1] = " ".join(d.split())


def norm(s):
    s = unicodedata.normalize("NFKD", s.replace("´", "'")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]", "", s)


def num(x):
    x = (x or "").strip().replace(",", ".")
    try:
        return float(x)
    except ValueError:
        return None


def lista_estacoes(sessao):
    """Lê os ids e nomes das estações no formulário (uma vez) e guarda em estacoes.json."""
    if os.path.exists(ARQ_EST):
        return json.load(open(ARQ_EST, encoding="utf-8"))
    for url in [u for u in FORM_CANDIDATAS if u]:
        try:
            r = sessao.get(url, headers=UA, timeout=60)
        except requests.RequestException:
            continue
        p = Tabela(); p.feed(r.text)
        if r.ok and len(p.checks) > 50:
            est = {v: {"n": n} for v, n in p.checks if v}
            # coordenada aproximada = sede do município (até termos as do IAC)
            mun = json.load(open(os.path.join("dados", "municipios.json"), encoding="utf-8"))["municipios"]
            idx = {(norm(v["n"]), v["uf"]): c for c, v in mun.items()}
            for e in est.values():
                nome = re.split(r" - |-Massag| 2$", e["n"])[0].strip()
                nome = {"Biritiba Mirim": "Biritiba-Mirim"}.get(nome, nome)
                c = idx.get((norm(nome), "MG" if e["n"] == "Extrema" else "SP"))
                if c:
                    e.update(cod=c, lat=mun[c]["lat"], lon=mun[c]["lon"], coord="sede do município")
            os.makedirs(PASTA, exist_ok=True)
            json.dump({"form": url, "estacoes": est}, open(ARQ_EST, "w", encoding="utf-8"),
                      ensure_ascii=False, indent=1)
            print(f"{len(est)} estações lidas de {url}")
            return {"form": url, "estacoes": est}
    sys.exit("Não achei a página do formulário. Defina CIIAGRO_FORM_URL com o endereço "
             "da página 'Dados diários' (a que tem os checkboxes) e rode de novo.")


def qc(v):
    f = []
    if v["tmin"] is not None and v["tmax"] is not None and v["tmin"] > v["tmax"]:
        f.append("tmin>tmax")
    if v["tmax"] is not None and not (-5 <= v["tmax"] <= 45):
        f.append("tmax_fora")
    if v["tmin"] is not None and not (-8 <= v["tmin"] <= 35):
        f.append("tmin_fora")
    if v["chuva"] is not None and not (0 <= v["chuva"] <= 250):
        f.append("chuva_fora")
    if all(v[c] is None for c in COLS):
        f.append("sem_dado")
    return f


def consulta(sessao, data, est):
    nome_id = {e["n"]: i for i, e in est.items()}
    form = [("data", data.strftime("%d/%m/%Y"))] + [("estacao_id[]", i) for i in est]
    for tent in range(3):
        try:
            r = sessao.post(URL_CONSULTA, data=form, headers=UA, timeout=120)
            r.raise_for_status()
            break
        except requests.RequestException as e:
            print(f"  tentativa {tent + 1} falhou: {e}")
            time.sleep(30)
    else:
        return None
    p = Tabela(); p.feed(r.text)
    out = {}
    for ln in p.linhas:
        if len(ln) == 8 and ln[0] in nome_id:
            v = dict(zip(COLS, map(num, ln[1:])))
            v["n"] = ln[0]
            v["qc"] = qc(v)
            out[nome_id[ln[0]]] = v
    ini = data - dt.timedelta(days=1)
    return {"data": data.isoformat(), "fonte": "CIIAGRO/IAC - Dados diários",
            "janela": f"{ini:%d/%m/%Y} 07h a {data:%d/%m/%Y} 07h",
            "coletado_em": dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ"),
            "n_estacoes": len(out), "estacoes": out}


def main():
    hoje = (dt.datetime.utcnow() - dt.timedelta(hours=3)).date()
    if len(sys.argv) >= 3:
        d0, d1 = dt.date.fromisoformat(sys.argv[1]), dt.date.fromisoformat(sys.argv[2])
        refazer = False
    else:
        d0, d1, refazer = hoje - dt.timedelta(days=2), hoje, True   # 3 datas; refaz p/ pegar atrasos
    s = requests.Session()
    est = lista_estacoes(s)["estacoes"]
    d, feitos = d0, 0
    while d <= d1:
        arq = os.path.join(PASTA, f"{d.year}", f"{d.isoformat()}.json")
        if os.path.exists(arq) and not refazer:
            d += dt.timedelta(days=1); continue
        res = consulta(s, d, est)
        if res is None or res["n_estacoes"] == 0:
            print(f"{d}: sem resposta / tabela vazia")
        else:
            os.makedirs(os.path.dirname(arq), exist_ok=True)
            json.dump(res, open(arq, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
            ruins = sum(1 for v in res["estacoes"].values() if v["qc"])
            print(f"{d}: {res['n_estacoes']} estações, {ruins} com alerta de qualidade")
            feitos += 1
        d += dt.timedelta(days=1)
        time.sleep(PAUSA_S)
    print(f"Pronto: {feitos} datas salvas.")


if __name__ == "__main__":
    main()
