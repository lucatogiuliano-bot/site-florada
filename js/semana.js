/* semana.js – página "Tempo da semana": previsão dos próximos 7 dias por município do cinturão,
   o cinturão no mapa e "como foi a semana passada" (previsto × medido).
   Lê dados/tempo/semana.json e dados/tempo/semana_passada.json (gravados pelos robôs).
   Precisa de modelo.js (graus-dia de Ometto) e de Leaflet. */

const NOMES_REGIAO = {
  TMG: 'Triângulo Mineiro', VOT: 'Votuporanga', SJO: 'São José do Rio Preto', BEB: 'Bebedouro',
  ALT: 'Altinópolis', MAT: 'Matão', DUA: 'Duartina', BRO: 'Brotas', PFE: 'Porto Ferreira',
  LIM: 'Limeira', AVA: 'Avaré', ITG: 'Itapetininga',
};
const ORDEM_REG = ['TMG', 'VOT', 'SJO', 'BEB', 'ALT', 'MAT', 'DUA', 'BRO', 'PFE', 'LIM', 'AVA', 'ITG'];
const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const COR_AGUA = '#3D7EA6', COR_AGUA_CLARA = '#DCEAF2';

const sem = { prev: null, passada: null, codigo: null, mapa: null, camadaMapa: null };

const num = (v, casas = 0) => v == null ? '–' : Number(v).toFixed(casas).replace('.', ',');
const dataDe = iso => { const [a, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const ddmm = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const porExtenso = iso => { const d = dataDe(iso); return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`; };
const diaSemana = iso => DIAS_SEMANA[dataDe(iso).getUTCDay()];
function periodo(ini, fim) {
  const a = dataDe(ini), b = dataDe(fim);
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()} a ${porExtenso(fim)}` : `${porExtenso(ini)} a ${porExtenso(fim)}`;
}

async function lerJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(url);
  return r.json();
}

function terco(v, t) {
  if (v == null || !t || t[0] == null) return null;
  return v < t[0] ? 'abaixo' : v > t[1] ? 'acima' : 'dentro';
}
const TEXTO_TERCO = { abaixo: 'abaixo do normal', dentro: 'perto do normal', acima: 'acima do normal' };

// ---------- desenhos ----------

// Pluviômetro: água até a chuva prevista, faixa do normal (terço do meio) e o traço do normal
function pluviometro(chuva, normal, tercos, rotulo) {
  const topo = Math.max(chuva || 0, normal || 0, (tercos && tercos[1]) || 0) * 1.15 || 10;
  const A = 220, y0 = 28, y1 = 200, x0 = 46, x1 = 104;
  const y = v => y1 - (v / topo) * (y1 - y0);
  let s = `<svg class="pluviometro" viewBox="0 0 190 ${A}" role="img" aria-label="${rotulo}: ${num(chuva)} mm previstos, normal ${num(normal)} mm">`;
  s += `<path d="M${x0 - 8} ${y0 - 10}h${x1 - x0 + 16}l-8 10h${-(x1 - x0)}z" fill="#E8ECE7" stroke="#8D978C"/>`;
  s += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="4" fill="#F7F9F6" stroke="#8D978C" stroke-width="1.5"/>`;
  if (tercos && tercos[0] != null)
    s += `<rect x="${x0}" y="${y(tercos[1])}" width="${x1 - x0}" height="${y(tercos[0]) - y(tercos[1])}" fill="#EEF2EC"/>`;
  if (chuva != null) {
    const ya = y(chuva);
    s += `<rect x="${x0 + 1}" y="${ya}" width="${x1 - x0 - 2}" height="${y1 - ya - 1}" rx="3" fill="${COR_AGUA}" fill-opacity=".85"/>`
       + `<path d="M${x0 + 1} ${ya + 2}q7 -4 14 0t14 0t14 0t14 0" fill="none" stroke="#fff" stroke-opacity=".6"/>`;
  }
  for (let k = 1; k <= 4; k++) { const yy = y1 - k * (y1 - y0) / 5; s += `<line x1="${x0}" x2="${x0 + 8}" y1="${yy}" y2="${yy}" stroke="#8D978C"/>`; }
  if (normal != null) {
    const yn = y(normal);
    s += `<line x1="${x0 - 6}" x2="${x1 + 6}" y1="${yn}" y2="${yn}" stroke="#262A24" stroke-width="1.6" stroke-dasharray="4 3"/>`
       + `<text x="${x1 + 10}" y="${yn + 4}" font-size="13" fill="#262A24">normal ${num(normal)}</text>`;
  }
  if (chuva != null) s += `<text x="${x1 + 10}" y="${y(chuva) + (Math.abs(y(chuva) - y(normal || 0)) < 16 ? -10 : 4)}" font-size="14" font-weight="700" fill="${COR_AGUA}">${num(chuva)} mm</text>`;
  s += `<text x="${(x0 + x1) / 2}" y="${A - 4}" font-size="13" text-anchor="middle" fill="#5A6257">${rotulo}</text></svg>`;
  return s;
}

// Ícone do dia pela chuva e pela máxima
function iconeDia(chuva, tmax) {
  const sol = '<circle cx="22" cy="20" r="8" fill="#F2B23A"/>' + [0, 45, 90, 135, 180, 225, 270, 315].map(a =>
    `<line x1="${22 + 11 * Math.cos(a * Math.PI / 180)}" y1="${20 + 11 * Math.sin(a * Math.PI / 180)}" x2="${22 + 15 * Math.cos(a * Math.PI / 180)}" y2="${20 + 15 * Math.sin(a * Math.PI / 180)}" stroke="#F2B23A" stroke-width="2" stroke-linecap="round"/>`).join('');
  const nuvem = (cor) => `<path d="M12 34a8 8 0 0 1 2-15.6A10 10 0 0 1 33 16a7.5 7.5 0 0 1 3 18z" fill="${cor}" stroke="#8D978C" stroke-width="1.2"/>`;
  const gotas = n => Array.from({ length: n }, (_, k) => `<path d="M${15 + k * 7} 38q-2.4 4 0 6q2.4-2 0-6z" fill="${COR_AGUA}"/>`).join('');
  let corpo;
  if (chuva == null) corpo = '';
  else if (chuva < 1) corpo = sol;
  else if (chuva < 5) corpo = `<g transform="translate(6 -4) scale(.75)">${sol}</g>` + nuvem('#fff') + gotas(1);
  else if (chuva < 20) corpo = nuvem('#F1F4F0') + gotas(3);
  else corpo = nuvem('#DDE3DC') + gotas(4) + `<path d="M28 36l-4 7h4l-3 6" fill="none" stroke="#E2770F" stroke-width="1.6" stroke-linejoin="round"/>`;
  return `<svg class="icone-dia" viewBox="0 0 44 50" aria-hidden="true">${corpo}</svg>`;
}

// ---------- o que significa para o pomar ----------

function janela5(chuvas) {      // maior soma de chuva em 5 dias seguidos
  let m = 0;
  for (let i = 0; i + 5 <= chuvas.length; i++) m = Math.max(m, chuvas.slice(i, i + 5).reduce((a, b) => a + (b || 0), 0));
  return m;
}

function significado(m, datas) {
  const d0 = dataDe(datas[0]), mes = d0.getUTCMonth() + 1, dia = d0.getUTCDate();
  const doy = Math.round((d0 - Date.UTC(d0.getUTCFullYear(), 0, 1)) / 864e5) + 1;
  const p = m.prev, s = m.semana;
  const itens = [];
  const gd = p.tmax.map((t, i) => (t == null || p.tmin[i] == null) ? 0 : grausDiaOmetto(t, p.tmin[i], 13, 36)).reduce((a, b) => a + b, 0);
  const j5 = janela5(p.chuva);
  if (doy >= 82 && doy <= 172) {
    itens.push(['Época da indução', 'Do fim de março ao fim de junho, noites frias e solo secando preparam as gemas para florir. ' +
      (s.chuva > s.chuva_normal * 1.5 ? 'A semana deve ser bem mais chuvosa que o normal, o que pode fazer a planta brotar folhas novas fora de hora.' :
       s.tmin < s.tmin_normal - 1 ? 'A semana deve ter noites mais frias que o normal, o que ajuda a preparar a florada.' :
       'A semana não foge muito do normal para a época.')]);
  } else if (doy > 172 && doy <= 304) {
    let t = 'Depois de 21 de junho, o pomar de sequeiro espera a chuva para florir. ';
    t += j5 >= 20 ? `A previsão traz ${num(j5)} mm em 5 dias seguidos, o bastante para acordar os pomares de sequeiro que ainda não floresceram (Soares-Colletti, Alvares e Sentelhas, 2016).`
                  : `A previsão não chega a 20 mm em 5 dias (no máximo ${num(j5)} mm), então os pomares de sequeiro que ainda não floresceram devem continuar esperando.`;
    itens.push(['Época da florada', t]);
    itens.push(['Calor da semana', `Cerca de ${num(gd)} graus-dia (Ometto, 1981). Num pomar que já recebeu água, o botão precisa de uns 200 para chegar à plena florada, então ${gd >= 60 ? 'é uma semana quente, que adianta bastante o botão' : gd >= 35 ? 'a semana anda no ritmo normal' : 'é uma semana fria, que segura o botão'}.`]);
  } else {
    itens.push(['Fora da época da florada', 'De novembro a março o pomar está pegando e enchendo os frutos. O que mais pesa nessa época é a água no solo.']);
  }
  if (s.chuva != null && s.eto != null) {
    const perda = 0.7 * s.eto, saldo = s.chuva - perda;   // o pomar usa uns 70 % da evaporação de referência
    itens.push(['Água no solo', saldo >= 0
      ? `Deve chover ${num(s.chuva)} mm, e o pomar deve gastar uns ${num(perda)} mm de água na semana: sobra água, e o solo do sequeiro tende a encher.`
      : `Deve chover ${num(s.chuva)} mm, e o pomar deve gastar uns ${num(perda)} mm de água na semana: faltam ${num(-saldo)} mm, e o solo do sequeiro tende a secar.`]);
  }
  const geada = p.tmin.map((t, i) => [t, datas[i]]).filter(([t]) => t != null && t <= 3);
  if (geada.length && mes >= 5 && mes <= 9)
    itens.unshift(['Atenção ao frio', `Mínima de ${num(Math.min(...geada.map(g => g[0])), 1)} °C prevista para ${geada.map(g => ddmm(g[1])).join(', ')}. Em baixada, pode gear.`]);
  return itens;
}

// ---------- município ----------

function mostrarMunicipio(codigo) {
  const m = sem.prev.municipios[codigo];
  const caixa = document.getElementById('semana-municipio');
  if (!m) { caixa.innerHTML = ''; return; }
  sem.codigo = codigo;
  try { localStorage.setItem('semana-municipio', codigo); } catch (e) { /* sem armazenamento */ }
  const s = m.semana, t = terco(s.chuva, s.chuva_tercos);
  const datas = m.datas;
  const cards = datas.map((d, i) => {
    const c = m.prev.chuva[i], tx = m.prev.tmax[i], tn = m.prev.tmin[i];
    const dx = tx != null && m.normal.tmax[i] != null ? tx - m.normal.tmax[i] : null;
    const hojeIso = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    const hoje = d === hojeIso, passou = d < hojeIso;
    return `<li class="dia${hoje ? ' hoje' : ''}${passou ? ' passou' : ''}">${hoje ? '<span class="selo-hoje">hoje</span>' : ''}
        <span class="dia-nome">${diaSemana(d)}</span><span class="dia-data">${ddmm(d)}</span>
        ${iconeDia(c, tx)}
        <span class="dia-chuva">${c == null ? '–' : c < 0.5 ? 'sem chuva' : num(c, c < 10 ? 1 : 0) + ' mm'}</span>
        <span class="dia-temp"><b>${num(tx)}°</b> <span>${num(tn)}°</span></span>
        ${dx != null && Math.abs(dx) >= 2 ? `<span class="dia-desvio ${dx > 0 ? 'quente' : 'frio'}">${dx > 0 ? 'mais quente' : 'mais fresco'} que o normal</span>` : '<span class="dia-desvio"></span>'}
      </li>`;
  }).join('');
  const reg = NOMES_REGIAO[m.cint];
  caixa.innerHTML = `
    <div class="semana-topo">
      <div class="semana-resumo">
        <h3>${m.n} (${m.uf})</h3>
        <p class="semana-frase">${t ? `Semana <b>${TEXTO_TERCO[t]}</b> de chuva` : 'Semana'}: ${num(s.chuva)} mm previstos, quando o normal desses dias é ${num(s.chuva_normal)} mm.
          Máximas em torno de ${num(s.tmax)} °C (normal ${num(s.tmax_normal)} °C) e mínimas de ${num(s.tmin)} °C (normal ${num(s.tmin_normal)} °C).</p>
        <p class="nota">Região de ${reg}. Em ${Math.round(100 * (s.anos_com_dia_10mm || 0))} % dos anos de 1996 a 2025 caiu pelo menos um dia com 10 mm nesta mesma semana.</p>
      </div>
      ${pluviometro(s.chuva, s.chuva_normal, s.chuva_tercos, 'chuva da semana')}
    </div>
    <ol class="dias">${cards}</ol>
    <div class="significado">
      <h3>O que isso quer dizer para o pomar</h3>
      <dl>${significado(m, datas).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
    </div>`;
  mostrarPassadaMunicipio(codigo);
  if (sem.mapa && sem.camadaMapa) sem.camadaMapa.eachLayer(l => {
    if (l.feature && String(l.feature.properties.c) === codigo) { l.setStyle({ weight: 2.5, color: '#262A24' }); l.bringToFront(); }
    else l.setStyle({ weight: 0.6, color: '#fff' });
  });
}

// ---------- cinturão ----------

function corTerco(t) { return t === 'acima' ? '#2F6F98' : t === 'dentro' ? '#A9CBDD' : t === 'abaixo' ? '#E9B36A' : '#EEEEEE'; }

async function desenharMapa() {
  const geo = await lerJSON('dados/mapas/cinturao.json');
  sem.mapa = L.map('mapa-semana', { scrollWheelZoom: false, attributionControl: true, zoomSnap: 0.25 });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 12, opacity: 0.5,
    attribution: '&copy; colaboradores do <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(sem.mapa);
  sem.camadaMapa = L.geoJSON(geo, {
    style: f => {
      const m = sem.prev.municipios[String(f.properties.c)];
      return { fillColor: corTerco(m && terco(m.semana.chuva, m.semana.chuva_tercos)), fillOpacity: 0.9, color: '#fff', weight: 0.6 };
    },
    onEachFeature: (f, camada) => {
      const m = sem.prev.municipios[String(f.properties.c)];
      if (!m) return;
      camada.bindTooltip(`<b>${m.n}</b><br>${num(m.semana.chuva)} mm previstos (normal ${num(m.semana.chuva_normal)})`, { sticky: true });
      camada.on('click', () => escolher(String(f.properties.c)));
    },
  }).addTo(sem.mapa);
  sem.mapa.fitBounds(sem.camadaMapa.getBounds(), { padding: [8, 8] });
}

function desenharRegioes() {
  const r = sem.prev.regioes;
  const topo = Math.max(...ORDEM_REG.map(k => Math.max(r[k].chuva || 0, r[k].chuva_normal || 0))) * 1.08;
  document.getElementById('regioes-semana').innerHTML = ORDEM_REG.map(k => {
    const v = r[k], w = x => `${(100 * (x || 0) / topo).toFixed(1)}%`;
    return `<li><span class="reg-nome">${NOMES_REGIAO[k]}</span>
      <span class="reg-barra"><span class="reg-prev" style="width:${w(v.chuva)}"></span><span class="reg-normal" style="left:${w(v.chuva_normal)}" title="normal"></span></span>
      <span class="reg-valor">${num(v.chuva)} mm <span>normal ${num(v.chuva_normal)}</span></span></li>`;
  }).join('');
}

function fraseCinturao() {
  const ms = Object.values(sem.prev.municipios);
  const n = { abaixo: 0, dentro: 0, acima: 0 };
  ms.forEach(m => { const t = terco(m.semana.chuva, m.semana.chuva_tercos); if (t) n[t]++; });
  const media = k => ms.reduce((a, m) => a + (m.semana[k] || 0), 0) / ms.length;
  const dom = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
  return `Previsão de ${periodo(sem.prev.inicio, sem.prev.fim)} para os ${ms.length} municípios do cinturão citrícola. ` +
    `Em média, ${num(media('chuva'))} mm de chuva, contra ${num(media('chuva_normal'))} mm num ano normal: ` +
    `${n[dom]} municípios ficam ${TEXTO_TERCO[dom]}.`;
}

// ---------- semana passada ----------

function barrasPassada(p) {
  const L = 640, A = 230, e = { esq: 40, dir: 10, cima: 14, baixo: 40 };
  const vals = [...p.prev.chuva, ...p.medido.chuva, ...p.normal.chuva].filter(v => v != null);
  const topo = Math.max(10, ...vals) * 1.12;
  const larg = (L - e.esq - e.dir) / 7;
  const y = v => A - e.baixo - (v / topo) * (A - e.cima - e.baixo);
  let s = `<svg class="barras-passada" viewBox="0 0 ${L} ${A}" role="img" aria-label="Chuva prevista e medida, dia a dia">`;
  const passo = topo > 60 ? 20 : topo > 25 ? 10 : 5;
  for (let v = passo; v < topo; v += passo)
    s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${y(v)}" y2="${y(v)}" stroke="#EEF1ED"/><text x="${e.esq - 6}" y="${y(v) + 4}" font-size="12" text-anchor="end" fill="#5A6257">${v}</text>`;
  p.datas.forEach((d, i) => {
    const x = e.esq + i * larg, pv = p.prev.chuva[i], md = p.medido.chuva[i];
    if (pv != null) s += `<rect x="${x + larg * 0.16}" y="${y(pv)}" width="${larg * 0.32}" height="${y(0) - y(pv)}" fill="#fff" stroke="${COR_AGUA}" stroke-width="1.6" stroke-dasharray="3 2"><title>Previsto: ${num(pv, 1)} mm</title></rect>`;
    if (md != null) s += `<rect x="${x + larg * 0.52}" y="${y(md)}" width="${larg * 0.32}" height="${y(0) - y(md)}" fill="${COR_AGUA}"><title>Medido: ${num(md, 1)} mm</title></rect>`;
    s += `<text x="${x + larg / 2}" y="${A - 22}" font-size="13" text-anchor="middle" fill="#262A24">${diaSemana(d)}</text>`
       + `<text x="${x + larg / 2}" y="${A - 7}" font-size="12" text-anchor="middle" fill="#5A6257">${ddmm(d)}</text>`;
  });
  s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${y(0)}" y2="${y(0)}" stroke="#8D978C"/></svg>`;
  return `<div class="grafico-rolagem">${s}</div>
    <div class="legenda-grafico"><span><svg width="14" height="14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" fill="#fff" stroke="${COR_AGUA}" stroke-width="1.6" stroke-dasharray="3 2"/></svg> previsto no começo da semana</span>
    <span><svg width="14" height="14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" fill="${COR_AGUA}"/></svg> medido</span></div>`;
}

function mostrarPassadaMunicipio(codigo) {
  const caixa = document.getElementById('passada-municipio');
  if (!caixa) return;
  if (!sem.passada) { caixa.innerHTML = ''; return; }
  const p = sem.passada.municipios[codigo];
  if (!p) { caixa.innerHTML = '<p class="nota">Sem comparação para este município.</p>'; return; }
  const s = p.semana;
  const acertou = s.terco_prev && s.terco_medido ? s.terco_prev === s.terco_medido : null;
  const estimado = (p.situacao || []).includes('e');
  const fonte = estimado ? 'estimativa da NASA POWER (não há estação perto)' : `estações do CIIAGRO/IAC (${p.fonte_chuva.map(f => f.replace('CIIAGRO ', '')).join(', ')})`;
  const dif = s.chuva_prev != null && s.chuva_medida != null ? s.chuva_medida - s.chuva_prev : null;
  caixa.innerHTML = `
    <h3>${p.n}: previsto e medido</h3>
    <div class="placar">
      <div><span class="resumo-rotulo">Chuva prevista</span><span class="resumo-valor">${num(s.chuva_prev)} mm</span></div>
      <div><span class="resumo-rotulo">Chuva medida</span><span class="resumo-valor agua">${num(s.chuva_medida)} mm</span></div>
      <div><span class="resumo-rotulo">Normal</span><span class="resumo-valor">${num(s.chuva_normal)} mm</span></div>
      <div><span class="resumo-rotulo">Máxima, prevista e medida</span><span class="resumo-valor">${num(s.tmax_prev, 1)} e ${num(s.tmax_medida, 1)} °C</span></div>
    </div>
    <p>${acertou == null ? '' : acertou
      ? `A previsão acertou o tipo de semana: chuva <b>${TEXTO_TERCO[s.terco_medido]}</b>.`
      : `A previsão errou o tipo de semana: esperava chuva ${TEXTO_TERCO[s.terco_prev]}, e veio <b>${TEXTO_TERCO[s.terco_medido]}</b>.`}
      ${dif == null ? '' : Math.abs(dif) < 5 ? 'O total ficou praticamente igual ao previsto.' : `Choveu ${num(Math.abs(dif))} mm ${dif > 0 ? 'a mais' : 'a menos'} do que o previsto.`}</p>
    ${barrasPassada(p)}
    <p class="nota">Medido: ${fonte}. O dia vai das 7h às 7h do dia seguinte, como nas estações.</p>`;
}

function mostrarPassadaCinturao() {
  const caixa = document.getElementById('passada-cinturao');
  const P = sem.passada;
  if (!P) {
    document.getElementById('secao-passada').querySelector('.passada-titulo').textContent = 'Como foi a semana passada';
    caixa.innerHTML = '<p>A primeira comparação entre o previsto e o medido sai na segunda-feira, quando a semana guardada estiver completa nas estações.</p>';
    return;
  }
  document.getElementById('secao-passada').querySelector('.passada-titulo').textContent = `Como foi a semana de ${periodo(P.inicio, P.fim)}`;
  const [certo, total] = P.resumo.terco_da_chuva_certo.split(' de ').map(Number);
  caixa.innerHTML = `
    <div class="placar">
      <div><span class="resumo-rotulo">Acertou o tipo de semana (seca, normal ou chuvosa)</span><span class="resumo-valor">${certo} de ${total} municípios</span></div>
      <div><span class="resumo-rotulo">Erro médio da chuva da semana</span><span class="resumo-valor">${num(P.resumo.erro_medio_chuva_semana_mm)} mm</span></div>
      <div><span class="resumo-rotulo">Erro médio da máxima</span><span class="resumo-valor">${num(P.resumo.erro_medio_tmax_c, 1)} °C</span></div>
      <div><span class="resumo-rotulo">Erro médio da mínima</span><span class="resumo-valor">${num(P.resumo.erro_medio_tmin_c, 1)} °C</span></div>
    </div>
    <p class="nota">Por acaso, acertar o tipo de semana aconteceria em 1 de cada 3 municípios. Chuva de verão cai em pancadas, e a previsão acerta melhor a região do que o sítio.</p>`;
}

// ---------- montagem ----------

function escolher(codigo) {
  const m = sem.prev.municipios[codigo];
  if (!m) return;
  document.getElementById('busca-semana').value = `${m.n} (${m.uf})`;
  mostrarMunicipio(codigo);
}

async function iniciarSemana() {
  try {
    sem.prev = await lerJSON('dados/tempo/semana.json');
  } catch (e) {
    document.getElementById('semana-municipio').innerHTML = '<p>A previsão da semana não pôde ser lida agora. Tente de novo mais tarde.</p>';
    return;
  }
  try { sem.passada = await lerJSON('dados/tempo/semana_passada.json'); } catch (e) { sem.passada = null; }

  const atualizado = new Date(sem.prev.gerado_em);
  document.getElementById('semana-abertura').textContent = fraseCinturao();
  document.getElementById('semana-atualizado').textContent =
    `Previsão do ECMWF, atualizada em ${atualizado.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })} às ` +
    `${atualizado.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}.`;

  const lista = document.getElementById('lista-semana'), porNome = {};
  Object.entries(sem.prev.municipios).sort((a, b) => a[1].n.localeCompare(b[1].n, 'pt-BR')).forEach(([c, m]) => {
    const r = `${m.n} (${m.uf})`; porNome[r] = c; lista.append(new Option(r));
  });
  const entrada = document.getElementById('busca-semana');
  entrada.addEventListener('change', () => { const c = porNome[entrada.value.trim()]; if (c) escolher(c); });

  desenharRegioes();
  mostrarPassadaCinturao();
  let inicial = null;
  try { inicial = localStorage.getItem('semana-municipio'); } catch (e) { /* sem armazenamento */ }
  if (typeof L !== 'undefined') await desenharMapa();
  escolher(inicial && sem.prev.municipios[inicial] ? inicial : '3526902');
}

iniciarSemana();
