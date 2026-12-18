/* mapa.js – mapa da florada: cada município pintado pela data da plena florada.
   Usado em historico.html (Brasil) e cinturao.html (cinturão citrícola, contorno detalhado).
   A página define window.CONFIG_MAPA = { modo: 'brasil' | 'cinturao' } antes de carregar este arquivo.
   Precisa de modelo.js (variedades) e estatistica.js. */

const MAPA_CFG = Object.assign({ modo: 'brasil' }, window.CONFIG_MAPA || {});
const UFS_MAPA = ['SP', 'MG', 'GO', 'MS', 'MT', 'DF', 'PR', 'SC', 'RS', 'RJ', 'ES'];
const PRIMEIRO_ANO = 1961, ULTIMO_ANO = 2025;

// Faixa de cores da data da florada (dia do ano): igual para todos os anos, para dar para comparar.
// No cinturão a faixa é mais estreita, para as diferenças entre municípios vizinhos aparecerem.
const FAIXA_CORES = MAPA_CFG.modo === 'cinturao' ? {
  i:    { ini: 196, fim: 243 },   // irrigado: 15/07 a 31/08
  s:    { ini: 213, fim: 334 },   // sequeiro: 01/08 a 30/11
  s100: { ini: 213, fim: 334 },
} : {
  i:    { ini: 182, fim: 258 },   // irrigado: 01/07 a 15/09
  s:    { ini: 196, fim: 349 },   // sequeiro: 15/07 a 15/12
  s100: { ini: 196, fim: 349 },
};
// Do mais cedo (amarelo) ao mais tarde (azul escuro)
const PALETA = ['#FFFFCC', '#D9F0A3', '#ADDD8E', '#78C679', '#41AB5D', '#238443', '#1D6F84', '#253494', '#081D58'];
const PALETA_SECO = ['#FFF7EC', '#FDD49E', '#FDBB84', '#FC8D59', '#E34A33', '#B30000'];
const PALETA_VARIACAO = ['#F7FCF5', '#C7E9C0', '#74C476', '#31A354', '#006D2C', '#00441B'];
const PALETA_TENDENCIA = ['#1A7837', '#7FBF7B', '#D9F0D3', '#F7F7F7', '#FDE0C5', '#F1A340', '#B35806']; // adianta … atrasa
const COR_BORDA = '#BDBDBD';
const COR_SEM_DADO = '#EEEEEE';

const nomeTipo = { i: 'irrigado', s: 'sequeiro (solo do município)', s100: 'sequeiro (CAD de 100 mm)' };

// O que o mapa mostra. Só o cinturão tem as três últimas.
const CAMADAS = {
  data:      { titulo: 'Data da plena florada' },
  seco:      { titulo: 'Anos de inverno seco (florada pelas primeiras chuvas)', soSequeiro: true },
  tendencia: { titulo: 'Tendência da florada, 1961–2025' },
  variacao:  { titulo: 'Quanto a florada varia de um ano para outro' },
};

const estadoMapa = { tipo: 'i', ano: 'normal', variedade: 'pera', camada: 'data',
                     geo: null, municipios: null, historico: {}, selecionado: null, estatisticas: {} };
const ouvintesMapa = [];   // funções chamadas quando um município é escolhido ou o tipo/variedade muda

function diasVariedade() { return (AJUSTE_VARIEDADE[estadoMapa.variedade] || { dias: 0 }).dias || 0; }

function interpolarPaleta(paleta, t) {
  t = Math.min(1, Math.max(0, t));
  const x = t * (paleta.length - 1), k = Math.min(paleta.length - 2, Math.floor(x)), r = x - k;
  const a = hexParaRgb(paleta[k]), b = hexParaRgb(paleta[k + 1]);
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * r)).join(',')})`;
}
function hexParaRgb(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
function faixaDaVariedade() {
  const f = FAIXA_CORES[estadoMapa.tipo], d = diasVariedade();
  return { ini: f.ini + d, fim: f.fim + d };
}
function corDaData(dia) { const f = faixaDaVariedade(); return interpolarPaleta(PALETA, (dia - f.ini) / (f.fim - f.ini)); }

// dia do ano -> "dd/mm" (no ano normal usa um ano não bissexto)
function diaParaTexto(dia, ano) {
  const d = new Date(Date.UTC(ano === 'normal' ? 2001 : Number(ano), 0, 1));
  d.setUTCDate(d.getUTCDate() + Math.round(dia) - 1);
  return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

// Data da florada de um município no ano, tipo e variedade escolhidos: {dia} | {borda:true} | null
function floradaDe(codigo) {
  const m = estadoMapa.municipios[codigo];
  if (!m) return null;
  const tipo = estadoMapa.tipo;
  if (estadoMapa.ano === 'normal') {
    const v = m[`${tipo}_normal`];
    return v == null ? null : { dia: v + diasVariedade() };
  }
  const serie = (estadoMapa.historico[m.uf] || {})[codigo];
  if (!serie || !serie[tipo]) return null;
  const i = Number(estadoMapa.ano) - PRIMEIRO_ANO;
  if ((serie[tipo + 'b'] || []).includes(i)) return { borda: true };
  return { dia: serie[tipo][i] + diasVariedade(), porChuvas: tipo !== 'i' && (serie[tipo + 'h'] || []).includes(i) };
}

// Estatísticas de 1961–2025 de um município (para as camadas extras do cinturão)
function estatisticasDe(codigo) {
  const chave = `${codigo}|${estadoMapa.tipo}`;
  if (chave in estadoMapa.estatisticas) return estadoMapa.estatisticas[chave];
  const m = estadoMapa.municipios[codigo];
  const serie = m && (estadoMapa.historico[m.uf] || {})[codigo];
  let r = null;
  if (serie) {
    const pontos = serieDoMunicipio(serie, estadoMapa.tipo, 0, PRIMEIRO_ANO);
    const dias = pontos.filter(p => p.dia != null).map(p => p.dia);
    const t = resumoTendencia(pontos);
    r = {
      seco: estadoMapa.tipo === 'i' ? null : pontos.filter(p => p.porChuvas).length / pontos.length,
      tendencia: t ? t.porDecada : null, firme: t ? t.firme : false,
      variacao: dias.length >= 10 ? percentil(dias, 0.9) - percentil(dias, 0.1) : null,
    };
  }
  estadoMapa.estatisticas[chave] = r;
  return r;
}

function corDoMunicipio(codigo) {
  if (estadoMapa.camada === 'data') {
    const f = floradaDe(codigo);
    return !f ? COR_SEM_DADO : f.borda ? COR_BORDA : corDaData(f.dia);
  }
  const e = estatisticasDe(codigo);
  if (!e) return COR_SEM_DADO;
  if (estadoMapa.camada === 'seco') return e.seco == null ? COR_SEM_DADO : interpolarPaleta(PALETA_SECO, e.seco);
  if (estadoMapa.camada === 'variacao') return e.variacao == null ? COR_SEM_DADO : interpolarPaleta(PALETA_VARIACAO, e.variacao / 60);
  if (e.tendencia == null) return COR_SEM_DADO;
  return interpolarPaleta(PALETA_TENDENCIA, (e.tendencia + 10) / 20);   // −10 a +10 dias por década
}

function estiloMunicipio(feature) {
  const c = String(feature.properties.c);
  const sel = estadoMapa.selecionado === c;
  return { fillColor: corDoMunicipio(c), fillOpacity: 0.88, color: sel ? '#111' : '#FFFFFF',
           weight: sel ? 2.5 : (MAPA_CFG.modo === 'cinturao' ? 0.8 : 0.3), opacity: 1 };
}

function textoMunicipio(codigo) {
  const m = estadoMapa.municipios[codigo];
  if (!m) return 'Sem dados';
  const cab = `<b>${m.n} (${m.uf})</b><br>`;
  if (estadoMapa.camada !== 'data') {
    const e = estatisticasDe(codigo);
    if (!e) return cab + 'sem dado';
    if (estadoMapa.camada === 'seco')
      return cab + (e.seco == null ? 'não se aplica ao irrigado' : `inverno seco em ${Math.round(100 * e.seco)} % dos anos`);
    if (estadoMapa.camada === 'variacao')
      return cab + `8 em cada 10 floradas dentro de ${Math.round(e.variacao)} dias`;
    const d = e.tendencia;
    return cab + (Math.abs(d) < 0.5 ? 'quase sem mudança' : `${Math.abs(d).toFixed(1).replace('.', ',')} dias por década ${d < 0 ? 'mais cedo' : 'mais tarde'}`)
      + (e.firme ? '' : ' (pode ser acaso)');
  }
  const f = floradaDe(codigo);
  const quando = estadoMapa.ano === 'normal' ? 'ano normal' : estadoMapa.ano;
  let data;
  if (!f) data = 'sem dado';
  else if (f.borda) data = 'sem florada até 31/12';
  else data = diaParaTexto(f.dia, estadoMapa.ano) + (f.porChuvas ? ' (primeiras chuvas)' : '');
  return cab + `Florada no ${nomeTipo[estadoMapa.tipo]}, ${quando}: <b>${data}</b>`;
}

function legendaGradiente(paleta, marcas, titulo, extra) {
  const grad = paleta.map((c, k) => `${c} ${Math.round(100 * k / (paleta.length - 1))}%`).join(',');
  const n = marcas.length - 1;
  return `<div class="legenda-titulo">${titulo}</div>
    <div class="legenda-barra" style="background:linear-gradient(90deg,${grad})"></div>
    <div class="legenda-marcas">${marcas.map((t, k) => `<span style="left:${100 * k / n}%">${t}</span>`).join('')}</div>
    <div class="legenda-extra">${extra || ''}<span class="quadrado" style="background:${COR_SEM_DADO}"></span> sem dado</div>`;
}

function desenharLegenda() {
  const caixa = document.getElementById('legenda-mapa');
  const variedade = (AJUSTE_VARIEDADE[estadoMapa.variedade] || {}).nome || 'Pera';
  if (estadoMapa.camada === 'data') {
    const f = faixaDaVariedade(), marcas = [];
    for (let k = 0; k <= 5; k++) marcas.push(diaParaTexto(f.ini + (f.fim - f.ini) * k / 5, 'normal'));
    caixa.innerHTML = legendaGradiente(PALETA, marcas, `Data da plena florada (${variedade})`,
      `<span class="quadrado" style="background:${COR_BORDA}"></span> sem florada até 31/12 <span style="width:12px"></span>`);
  } else if (estadoMapa.camada === 'seco') {
    caixa.innerHTML = legendaGradiente(PALETA_SECO, ['0 %', '20 %', '40 %', '60 %', '80 %', '100 %'], 'Anos em que o sequeiro floresceu pelas primeiras chuvas');
  } else if (estadoMapa.camada === 'variacao') {
    caixa.innerHTML = legendaGradiente(PALETA_VARIACAO, ['0', '12', '24', '36', '48', '60 dias'], 'Largura da faixa em que caem 8 de cada 10 floradas');
  } else {
    caixa.innerHTML = legendaGradiente(PALETA_TENDENCIA, ['10 dias mais cedo', '', '0', '', '10 mais tarde'], 'Mudança da florada por década (tendência de Sen)');
  }
}

function atualizarMapa() {
  if (!estadoMapa.geo) return;
  estadoMapa.geo.setStyle(estiloMunicipio);
  desenharLegenda();
  const pomar = `pomar ${nomeTipo[estadoMapa.tipo]}`;
  let titulo;
  if (estadoMapa.camada === 'data')
    titulo = `${estadoMapa.ano === 'normal' ? 'Ano normal (1996–2025)' : `Florada de ${estadoMapa.ano}`}: ${pomar}`;
  else titulo = `${CAMADAS[estadoMapa.camada].titulo}: ${pomar}`;
  document.getElementById('titulo-mapa').textContent = titulo;
  const anoSel = document.getElementById('ano-mapa');
  if (anoSel) anoSel.disabled = estadoMapa.camada !== 'data';
  ouvintesMapa.forEach(f => f(estadoMapa));
}

async function carregarJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`não consegui abrir ${url}`);
  return r.json();
}

async function carregarHistoricos(ufs) {
  const aviso = document.getElementById('aviso-mapa');
  const faltam = ufs.filter(uf => !estadoMapa.historico[uf]);
  if (!faltam.length) return;
  aviso.textContent = 'Carregando o histórico...'; aviso.hidden = false;
  await Promise.all(faltam.map(async uf => {
    estadoMapa.historico[uf] = (await carregarJSON(`dados/historico/${uf}.json`)).municipios;
  }));
  aviso.hidden = true;
}

function escolherMunicipio(codigo, centralizar) {
  estadoMapa.selecionado = codigo;
  if (centralizar && estadoMapa.geo) {
    estadoMapa.geo.eachLayer(l => { if (String(l.feature.properties.c) === codigo) l._map.fitBounds(l.getBounds(), { maxZoom: 9 }); });
  }
  atualizarMapa();
}

async function iniciarMapa() {
  const aviso = document.getElementById('aviso-mapa');
  try {
    estadoMapa.municipios = (await carregarJSON('dados/municipios.json')).municipios;
    const mapa = L.map('mapa', { preferCanvas: true, zoomSnap: 0.25 });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 12, attribution: '&copy; colaboradores do <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(mapa);

    let feicoes;
    if (MAPA_CFG.modo === 'cinturao') {
      feicoes = (await carregarJSON('dados/mapas/cinturao.json')).features;
      estadoMapa.ufs = ['SP', 'MG'];
    } else {
      const partes = await Promise.all(UFS_MAPA.map(uf => carregarJSON(`dados/mapas/municipios_${uf}.json`)));
      feicoes = partes.flatMap(p => p.features);
      estadoMapa.ufs = UFS_MAPA;
    }
    estadoMapa.geo = L.geoJSON({ type: 'FeatureCollection', features: feicoes }, {
      style: estiloMunicipio,
      onEachFeature: (f, camada) => {
        const c = String(f.properties.c);
        camada.bindTooltip(() => textoMunicipio(c), { sticky: true });
        camada.on('click', () => escolherMunicipio(c, false));
      },
    }).addTo(mapa);
    mapa.fitBounds(estadoMapa.geo.getBounds(), { padding: [10, 10] });

    const sel = document.getElementById('ano-mapa');
    for (let a = ULTIMO_ANO; a >= PRIMEIRO_ANO; a--) sel.add(new Option(String(a), String(a)));
    sel.addEventListener('change', async () => {
      estadoMapa.ano = sel.value;
      if (sel.value !== 'normal') await carregarHistoricos(estadoMapa.ufs);
      atualizarMapa();
    });
    document.querySelectorAll('input[name="tipo-mapa"]').forEach(r => r.addEventListener('change', () => {
      estadoMapa.tipo = r.value; atualizarMapa();
    }));
    const selVar = document.getElementById('variedade-mapa');
    if (selVar && !selVar.options.length)
      Object.entries(AJUSTE_VARIEDADE).forEach(([k, v]) => selVar.add(new Option(v.nome, k, k === 'pera', k === 'pera')));
    if (selVar) selVar.addEventListener('change', () => { estadoMapa.variedade = selVar.value; atualizarMapa(); });
    document.querySelectorAll('input[name="camada-mapa"]').forEach(r => r.addEventListener('change', async () => {
      estadoMapa.camada = r.value;
      if (r.value !== 'data') await carregarHistoricos(estadoMapa.ufs);
      atualizarMapa();
    }));
    atualizarMapa();
    aviso.hidden = true;
    document.dispatchEvent(new CustomEvent('mapa-pronto'));
  } catch (e) {
    aviso.textContent = 'Não foi possível montar o mapa: ' + e.message;
    aviso.hidden = false;
  }
}

iniciarMapa();
