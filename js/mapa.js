/* Mapa da florada: cada município pintado pela data da plena florada.
   Usado nas páginas historico.html (Brasil) e cinturao.html (cinturão citrícola, contorno detalhado).
   A página define window.CONFIG_MAPA = { modo: 'brasil' | 'cinturao' } antes de carregar este arquivo. */

const MAPA_CFG = Object.assign({ modo: 'brasil' }, window.CONFIG_MAPA || {});
const UFS_MAPA = ['SP', 'MG', 'GO', 'MS', 'MT', 'DF', 'PR', 'SC', 'RS', 'RJ', 'ES'];
const PRIMEIRO_ANO = 1961, ULTIMO_ANO = 2025;

// Faixa de cores de cada tipo de pomar (dia do ano): igual para todos os anos, para dar para comparar
// No cinturão a faixa é mais estreita, para as diferenças entre municípios vizinhos aparecerem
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
const COR_BORDA = '#BDBDBD';   // sem florada até 31/12
const COR_SEM_DADO = '#EEEEEE';

const nomeTipo = { i: 'irrigado', s: 'sequeiro (solo do município)', s100: 'sequeiro (CAD de 100 mm)' };
const estadoMapa = { tipo: 'i', ano: 'normal', camada: null, municipios: null, historico: {}, selecionado: null };

function corDaData(dia, tipo) {
  const f = FAIXA_CORES[tipo];
  const t = Math.min(1, Math.max(0, (dia - f.ini) / (f.fim - f.ini)));
  const x = t * (PALETA.length - 1), k = Math.min(PALETA.length - 2, Math.floor(x)), r = x - k;
  const a = hexParaRgb(PALETA[k]), b = hexParaRgb(PALETA[k + 1]);
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * r)).join(',')})`;
}
function hexParaRgb(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }

// dia do ano -> "dd/mm" (no ano normal usa um ano não bissexto)
function diaParaTexto(dia, ano) {
  const d = new Date(Date.UTC(ano === 'normal' ? 2001 : Number(ano), 0, 1));
  d.setUTCDate(d.getUTCDate() + dia - 1);
  return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

// Data da florada de um município no ano e tipo escolhidos: {dia} | {borda:true} | null
function floradaDe(codigo) {
  const m = estadoMapa.municipios[codigo];
  if (!m) return null;
  const tipo = estadoMapa.tipo;
  if (estadoMapa.ano === 'normal') {
    const v = m[`${tipo}_normal`];
    return v == null ? null : { dia: v };
  }
  const serie = (estadoMapa.historico[m.uf] || {})[codigo];
  if (!serie || !serie[tipo]) return null;
  const i = Number(estadoMapa.ano) - PRIMEIRO_ANO;
  if ((serie[tipo + 'b'] || []).includes(i)) return { borda: true };
  return { dia: serie[tipo][i], porChuvas: tipo !== 'i' && (serie[tipo + 'h'] || []).includes(i) };
}

function estiloMunicipio(feature) {
  const f = floradaDe(String(feature.properties.c));
  const cor = !f ? COR_SEM_DADO : f.borda ? COR_BORDA : corDaData(f.dia, estadoMapa.tipo);
  const sel = estadoMapa.selecionado === String(feature.properties.c);
  return { fillColor: cor, fillOpacity: 0.85, color: sel ? '#111' : '#FFFFFF',
           weight: sel ? 2.5 : (MAPA_CFG.modo === 'cinturao' ? 0.8 : 0.3), opacity: 1 };
}

function textoMunicipio(codigo) {
  const m = estadoMapa.municipios[codigo];
  if (!m) return 'Sem dados';
  const f = floradaDe(codigo);
  const quando = estadoMapa.ano === 'normal' ? 'ano normal' : estadoMapa.ano;
  let data;
  if (!f) data = 'sem dado';
  else if (f.borda) data = 'sem florada até 31/12';
  else data = diaParaTexto(f.dia, estadoMapa.ano) + (f.porChuvas ? ' (primeiras chuvas)' : '');
  return `<b>${m.n} (${m.uf})</b><br>Florada no ${nomeTipo[estadoMapa.tipo]}, ${quando}: <b>${data}</b>`;
}

function mostrarDetalhe(codigo) {
  const caixa = document.getElementById('detalhe-mapa');
  const m = estadoMapa.municipios[codigo];
  if (!m) { caixa.hidden = true; return; }
  const linhas = ['i', 's', 's100'].map(t => {
    const v = m[`${t}_normal`];
    return `<li>${nomeTipo[t][0].toUpperCase() + nomeTipo[t].slice(1)}: ${v == null ? 'sem dado' : diaParaTexto(v, 'normal')}</li>`;
  }).join('');
  caixa.innerHTML = `<p>${textoMunicipio(codigo)}</p>
    <p class="nota">Ano normal (1996–2025):</p><ul class="nota">${linhas}</ul>
    ${m.cint ? '<p class="nota">Município do cinturão citrícola.</p>' : ''}`;
  caixa.hidden = false;
}

function desenharLegenda() {
  const f = FAIXA_CORES[estadoMapa.tipo];
  const passos = 5, marcas = [];
  for (let k = 0; k <= passos; k++) {
    const dia = Math.round(f.ini + (f.fim - f.ini) * k / passos);
    marcas.push(`<span style="left:${100 * k / passos}%">${diaParaTexto(dia, 'normal')}</span>`);
  }
  const grad = PALETA.map((c, k) => `${c} ${Math.round(100 * k / (PALETA.length - 1))}%`).join(',');
  document.getElementById('legenda-mapa').innerHTML = `
    <div class="legenda-titulo">Data da plena florada (laranja Pera)</div>
    <div class="legenda-barra" style="background:linear-gradient(90deg,${grad})"></div>
    <div class="legenda-marcas">${marcas.join('')}</div>
    <div class="legenda-extra"><span class="quadrado" style="background:${COR_BORDA}"></span> sem florada até 31/12
      <span class="quadrado" style="background:${COR_SEM_DADO};margin-left:16px"></span> sem dado</div>`;
}

function atualizarMapa() {
  if (!estadoMapa.camada) return;
  estadoMapa.camada.setStyle(estiloMunicipio);
  desenharLegenda();
  const titulo = estadoMapa.ano === 'normal' ? 'Ano normal (1996–2025)' : `Florada de ${estadoMapa.ano}`;
  document.getElementById('titulo-mapa').textContent = `${titulo}: pomar ${nomeTipo[estadoMapa.tipo]}`;
  if (estadoMapa.selecionado) mostrarDetalhe(estadoMapa.selecionado);
}

async function carregarJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`não consegui abrir ${url}`);
  return r.json();
}

async function carregarHistoricos(ufs) {
  const faltam = ufs.filter(uf => !estadoMapa.historico[uf]);
  await Promise.all(faltam.map(async uf => {
    estadoMapa.historico[uf] = (await carregarJSON(`dados/historico/${uf}.json`)).municipios;
  }));
}

async function iniciarMapa() {
  const aviso = document.getElementById('aviso-mapa');
  try {
    estadoMapa.municipios = (await carregarJSON('dados/municipios.json')).municipios;
    const mapa = L.map('mapa', { preferCanvas: true, zoomSnap: 0.25 });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 12, attribution: '&copy; colaboradores do <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(mapa);

    let feicoes, ufsHist;
    if (MAPA_CFG.modo === 'cinturao') {
      feicoes = (await carregarJSON('dados/mapas/cinturao.json')).features;
      ufsHist = ['SP', 'MG'];
    } else {
      const partes = await Promise.all(UFS_MAPA.map(uf => carregarJSON(`dados/mapas/municipios_${uf}.json`)));
      feicoes = partes.flatMap(p => p.features);
      ufsHist = UFS_MAPA;
    }
    estadoMapa.camada = L.geoJSON({ type: 'FeatureCollection', features: feicoes }, {
      style: estiloMunicipio,
      onEachFeature: (f, camada) => {
        const c = String(f.properties.c);
        camada.bindTooltip(() => textoMunicipio(c), { sticky: true });
        camada.on('click', () => { estadoMapa.selecionado = c; atualizarMapa(); });
      },
    }).addTo(mapa);
    mapa.fitBounds(estadoMapa.camada.getBounds(), { padding: [10, 10] });

    // anos no seletor
    const sel = document.getElementById('ano-mapa');
    for (let a = ULTIMO_ANO; a >= PRIMEIRO_ANO; a--) sel.add(new Option(String(a), String(a)));
    sel.addEventListener('change', async () => {
      estadoMapa.ano = sel.value;
      if (sel.value !== 'normal') {
        aviso.textContent = 'Carregando o histórico...'; aviso.hidden = false;
        await carregarHistoricos(ufsHist);
        aviso.hidden = true;
      }
      atualizarMapa();
    });
    document.querySelectorAll('input[name="tipo-mapa"]').forEach(r => r.addEventListener('change', () => {
      estadoMapa.tipo = r.value; atualizarMapa();
    }));
    atualizarMapa();
    aviso.hidden = true;
  } catch (e) {
    aviso.textContent = 'Não foi possível montar o mapa: ' + e.message;
    aviso.hidden = false;
  }
}

iniciarMapa();
