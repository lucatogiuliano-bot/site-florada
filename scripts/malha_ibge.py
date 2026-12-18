"""Baixa a malha municipal do IBGE (API de malhas, versão 3) e grava os contornos usados nos mapas do site.

Roda uma vez só, pelo robô "Malha municipal do IBGE" (botão Run workflow no GitHub).
Saídas:
  dados/mapas/municipios_<UF>.json  contornos simplificados de todos os municípios do estado
                                     (qualidade "minima" do IBGE, coordenadas com 3 casas, ~100 m)
  dados/mapas/cinturao.json          contornos mais detalhados dos municípios do cinturão citrícola
                                     (qualidade "intermediaria", coordenadas com 4 casas, ~10 m)
Fonte: IBGE, Malha Municipal (https://servicodados.ibge.gov.br/api/docs/malhas?versao=3).
Só usa a biblioteca padrão do Python.
"""
import json, os, sys, time, urllib.request

PASTA = 'dados/mapas'
API = ('https://servicodados.ibge.gov.br/api/v3/malhas/estados/{uf}'
       '?formato=application/vnd.geo%2Bjson&intrarregiao=municipio&qualidade={q}')
FONTE = 'IBGE, Malha Municipal (API de malhas v3)'


def baixar(uf, qualidade):
    url = API.format(uf=uf, q=qualidade)
    for tentativa in range(5):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                return json.load(r)
        except Exception as e:  # rede instável: espera e tenta de novo
            print(f'  {uf} {qualidade}: falhou ({e}), tentativa {tentativa + 1}')
            time.sleep(15)
    sys.exit(f'Não consegui baixar a malha de {uf} ({qualidade}).')


def arredondar_anel(anel, casas):
    saida = []
    for x, y in anel:
        p = [round(x, casas), round(y, casas)]
        if not saida or p != saida[-1]:  # tira pontos repetidos depois do arredondamento
            saida.append(p)
    if saida[0] != saida[-1]:
        saida.append(saida[0])
    return saida if len(saida) >= 4 else None


def arredondar_geometria(g, casas):
    if g['type'] == 'Polygon':
        aneis = [a for a in (arredondar_anel(a, casas) for a in g['coordinates']) if a]
        return {'type': 'Polygon', 'coordinates': aneis} if aneis else None
    if g['type'] == 'MultiPolygon':
        polis = []
        for poli in g['coordinates']:
            aneis = [a for a in (arredondar_anel(a, casas) for a in poli) if a]
            if aneis:
                polis.append(aneis)
        return {'type': 'MultiPolygon', 'coordinates': polis} if polis else None
    return None


def feicoes(dados, casas, so_codigos=None):
    lista = []
    for f in dados['features']:
        cod = int(f['properties']['codarea'])
        if so_codigos is not None and cod not in so_codigos:
            continue
        g = arredondar_geometria(f['geometry'], casas)
        if g:
            lista.append({'type': 'Feature', 'properties': {'c': cod}, 'geometry': g})
    return lista


def gravar(nome, lista):
    caminho = f'{PASTA}/{nome}'
    with open(caminho, 'w', encoding='utf-8') as f:
        json.dump({'type': 'FeatureCollection', 'fonte': FONTE, 'features': lista},
                  f, ensure_ascii=False, separators=(',', ':'))
    print(f'{caminho}: {len(lista)} municípios, {os.path.getsize(caminho) / 1024:.0f} KB')


def main():
    os.makedirs(PASTA, exist_ok=True)
    mun = json.load(open('dados/municipios.json', encoding='utf-8'))['municipios']
    ufs = sorted({m['uf'] for m in mun.values()})
    cinturao = {int(c) for c, m in mun.items() if m.get('cint')}
    achados = set()
    for uf in ufs:
        lista = feicoes(baixar(uf, 'minima'), 3)
        achados |= {f['properties']['c'] for f in lista}
        gravar(f'municipios_{uf}.json', lista)
    det = []
    for uf in sorted({mun[str(c)]['uf'] for c in cinturao}):
        det += feicoes(baixar(uf, 'intermediaria'), 4, cinturao)
    gravar('cinturao.json', det)
    faltam = sorted(int(c) for c in mun if int(c) not in achados)
    print('Municípios do site sem contorno:', len(faltam), faltam[:20])
    print('Municípios do cinturão com contorno detalhado:', len(det), 'de', len(cinturao))


if __name__ == '__main__':
    main()
