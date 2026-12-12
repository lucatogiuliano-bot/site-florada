// municipio.js – dados do município: lista, solo, CAD, ano normal, histórico e clima do cinturão

// Regiões do cinturão citrícola (Fundecitrus)
const REGIOES_CINTURAO = {
  TMG: 'Triângulo Mineiro', BEB: 'Bebedouro', ALT: 'Altinópolis', VOT: 'Votuporanga',
  SJO: 'São José do Rio Preto', MAT: 'Matão', DUA: 'Duartina', BRO: 'Brotas',
  PFE: 'Porto Ferreira', LIM: 'Limeira', AVA: 'Avaré', ITG: 'Itapetininga'
};
// Área de laranja irrigada por região, em hectares (Fundecitrus, Inventário de árvores 2026, Tabela 79).
// O Fundecitrus publica só por região, não por município. "nao" inclui a área sem informação sobre irrigação.
const IRRIGACAO_REGIAO = {
  TMG: { irr: 33463, nao: 2349 },  BEB: { irr: 45862, nao: 6309 },  ALT: { irr: 3270, nao: 9545 },
  VOT: { irr: 19620, nao: 2893 },  SJO: { irr: 17459, nao: 3661 },  MAT: { irr: 26614, nao: 11193 },
  DUA: { irr: 12958, nao: 45642 }, BRO: { irr: 3744, nao: 6680 },   PFE: { irr: 16399, nao: 20941 },
  LIM: { irr: 8765, nao: 18034 },  AVA: { irr: 12654, nao: 46305 }, ITG: { irr: 233, nao: 25667 }
};

// Irrigação da região do município: porcentagem e hectares (null fora do cinturão)
function irrigacaoDaRegiao(cint) {
  const r = IRRIGACAO_REGIAO[cint];
  if (!r) return null;
  const total = r.irr + r.nao;
  return { pct: Math.round(100 * r.irr / total), irrigada: r.irr, total, regiao: REGIOES_CINTURAO[cint] };
}

// 45862 → '45,9 mil'
function milHectares(ha) { return (ha / 1000).toFixed(1).replace('.', ',') + ' mil'; }

// Ano normal do sequeiro pelas primeiras chuvas (protocolo R57), municípios do cinturão: código → [mediana, p10, p90] em dia do ano
let SEQUEIRO_CHUVAS = {};
fetch('dados/sequeiro_chuvas.json').then(r => r.ok ? r.json() : null).then(j => { if (j) SEQUEIRO_CHUVAS = j.municipios; }).catch(() => {});

// Regra das primeiras chuvas (Soares-Colletti et al., 2016): primeiro dia, a partir de 21/06, em que a chuva
// dos últimos 5 dias soma 20 mm ou mais. Devolve o índice do dia ou null.
function liberacaoPrimeirasChuvas(datas, chuva) {
  const ano = datas[0].slice(0, 4);
  const i0 = datas.indexOf(ano + '-06-21');
  if (i0 < 0) return null;
  for (let i = Math.max(i0, 4); i < datas.length; i++) {
    let soma = 0;
    for (let k = i - 4; k <= i; k++) soma += chuva[k];
    if (i - 4 >= i0 && soma >= 20) return i;
  }
  return null;
}

const PRIMEIRO_ANO_HISTORICO = 1961;
const ULTIMO_ANO_XAVIER = 2025;
const PRIMEIRO_ANO_CLIMA_CINTURAO = 1996;

let MUNICIPIOS = null;               // código IBGE → dados do município
const ROTULO_PARA_CODIGO = new Map(); // 'Barretos (SP)' → '3505500'

async function carregarMunicipios() {
  if (MUNICIPIOS) return MUNICIPIOS;
  const resposta = await fetch('dados/municipios.json');
  if (!resposta.ok) throw new Error('não consegui abrir dados/municipios.json.');
  MUNICIPIOS = (await resposta.json()).municipios;
  for (const [codigo, m] of Object.entries(MUNICIPIOS)) ROTULO_PARA_CODIGO.set(rotuloMunicipio(m), codigo);
  return MUNICIPIOS;
}

function rotuloMunicipio(m) { return `${m.n} (${m.uf})`; }

// Histórico da florada (1961–2025), um arquivo por estado
const historicoPorUF = {};
async function carregarHistorico(uf) {
  if (!historicoPorUF[uf]) {
    const resposta = await fetch(`dados/historico/${uf}.json`);
    if (!resposta.ok) throw new Error(`não consegui abrir o histórico de ${uf}.`);
    historicoPorUF[uf] = await resposta.json();
  }
  return historicoPorUF[uf];
}

// Clima diário do Xavier (1996–2025) de um município do cinturão, cortado no ano pedido
const climaPorCodigo = {};
async function carregarClimaCinturao(codigo, ano) {
  if (!climaPorCodigo[codigo]) {
    const resposta = await fetch(`dados/clima/${codigo}.json`);
    if (!resposta.ok) throw new Error('não consegui abrir o clima diário deste município.');
    climaPorCodigo[codigo] = await resposta.json();
  }
  const c = climaPorCodigo[codigo];
  const i0 = diasEntre(c.inicio, ano + '-01-01');
  const n = diasEntre(ano + '-01-01', ano + '-12-31') + 1;
  const pedaco = k => c[k].slice(i0, i0 + n).map(v => v / c.escala);
  const datas = [];
  for (let i = 0; i < n; i++) datas.push(somarDias(ano + '-01-01', i));
  return { datas, tmax: pedaco('tmax'), tmin: pedaco('tmin'), chuva: pedaco('chuva'), eto: pedaco('eto'),
           irrigacao: datas.map(() => 0) };
}

// Dia do ano → data ('AAAA-MM-DD')
function diaDoAnoParaData(ano, doy) { return somarDias(ano + '-01-01', doy - 1); }

// Texto do solo: 'LATOSSOLO VERMELHO' → 'Latossolo Vermelho'
function capitalizar(texto) {
  return String(texto || '').toLowerCase().replace(/(^|\s)\S/g, l => l.toUpperCase());
}

function descreverSolo(solo) {
  if (!solo || !solo.ordem) return 'Sem solo mapeado (área urbana ou afloramento de rocha).';
  let t = `${capitalizar(solo.ordem)} ${capitalizar(solo.subordem)}, textura ${solo.textura.replace(/media/g, 'média')} ` +
          `(${Math.round(solo.frac * 100)}% da área do município)`;
  if (solo.segundo) t += `; depois, ${capitalizar(solo.segundo.ordem)} ${capitalizar(solo.segundo.subordem)} (${Math.round(solo.segundo.frac * 100)}%)`;
  return t + '.';
}
