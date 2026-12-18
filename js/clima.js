/* clima.js – aba "Clima do município": o ano típico (1996–2025), a água, a volta da chuva, o frio,
   e como o clima e a florada mudaram de 1961 a 2025 em cada
   município (década a década) e como o clima de cada ano mexeu na data da florada.
   Lê dados/tendencias.json (mapa), dados/clima_anual/<UF>.json e dados/historico/<UF>.json.
   Precisa de estatistica.js e Leaflet. */

const ANO0 = 1961, ANO1 = 2025;
const UFS_T = ['SP', 'MG', 'GO', 'MS', 'MT', 'DF', 'PR', 'SC', 'RS', 'RJ', 'ES'];
const DECADAS = [[1961, 1970], [1971, 1980], [1981, 1990], [1991, 2000], [2001, 2010], [2011, 2020], [2021, 2025]];

const VARS_T = {
  tmed_ano:  { nome: 'Temperatura média do ano', unid: '°C', casas: 1, cor: '#C8641A', sobe: 'mais quente', desce: 'mais fria' },
  chuva_ano: { nome: 'Chuva do ano', unid: 'mm', casas: 0, cor: '#3D7EA6', sobe: 'mais chuvosa', desce: 'mais seca' },
  chuva_inv: { nome: 'Chuva do inverno (22/06 a 30/09)', unid: 'mm', casas: 0, cor: '#3D7EA6', sobe: 'mais chuvoso', desce: 'mais seco' },
  seca_inv:  { nome: 'Maior seca do inverno', unid: 'dias sem chuva', casas: 0, cor: '#A0702A', sobe: 'mais longa', desce: 'mais curta' },
  frio:      { nome: 'Noites frias em junho e julho', unid: 'noites abaixo de 10 °C', casas: 0, cor: '#2F6F98', sobe: 'mais noites frias', desce: 'menos noites frias' },
  gd_inv:    { nome: 'Calor do inverno', unid: 'graus-dia', casas: 0, cor: '#C8641A', sobe: 'mais calor', desce: 'menos calor' },
  tmin_ind:  { nome: 'Mínima média na indução (23/03 a 21/06)', unid: '°C', casas: 1, cor: '#2F6F98', sobe: 'noites mais quentes', desce: 'noites mais frias' },
  chuva_ind: { nome: 'Chuva na indução (23/03 a 21/06)', unid: 'mm', casas: 0, cor: '#3D7EA6', sobe: 'mais chuvosa', desce: 'mais seca' },
};
const PAINEIS = ['tmed_ano', 'chuva_ano', 'tmin_ind', 'chuva_inv', 'seca_inv', 'frio'];

// O que o mapa pode mostrar: tendência por década
const CAMADAS_T = {
  tmed_ano:  { titulo: 'Temperatura média do ano', unid: '°C por década', lim: 0.5, casas: 2, quente: true },
  chuva_ano: { titulo: 'Chuva do ano', unid: 'mm por década', lim: 60, casas: 0 },
  chuva_inv: { titulo: 'Chuva do inverno', unid: 'mm por década', lim: 20, casas: 0 },
  frio:      { titulo: 'Noites frias em junho e julho', unid: 'noites por década', lim: 3, casas: 1, inverte: true },
  s:         { titulo: 'Florada do sequeiro', unid: 'dias por década', lim: 8, casas: 1, florada: true },
  i:         { titulo: 'Florada do irrigado', unid: 'dias por década', lim: 3, casas: 1, florada: true },
};

const tnd = { tend: null, municipios: null, clima: {}, hist: {}, codigo: null, camada: 'tmed_ano', mapa: null, geo: null };
const n2 = (v, c = 0) => v == null || isNaN(v) ? '–' : Number(v).toFixed(c).replace('.', ',').replace('-', '−');
const sinal = (v, c) => (v > 0 ? '+' : v < 0 ? '−' : '') + n2(Math.abs(v), c);

function diaParaTexto(dia, ano) {   // dia do ano -> dd/mm
  const d = new Date(Date.UTC(ano === 'normal' ? 2001 : Number(ano), 0, 1));
  d.setUTCDate(d.getUTCDate() + Math.round(dia) - 1);
  return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

async function lerJSONt(url) { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.json(); }

// ---------- série de um município ----------

async function climaDe(codigo) {
  const uf = tnd.municipios[codigo].uf;
  if (!tnd.clima[uf]) tnd.clima[uf] = await lerJSONt(`dados/clima_anual/${uf}.json`);
  if (!tnd.hist[uf]) { try { tnd.hist[uf] = await lerJSONt(`dados/historico/${uf}.json`); } catch (e) { tnd.hist[uf] = { municipios: {} }; } }
  const c = tnd.clima[uf].municipios[codigo];
  if (!c) return null;
  const esc = tnd.clima[uf].escala, out = {};
  Object.keys(esc).forEach(v => { if (c[v]) out[v] = c[v].map(x => x == null ? null : x / esc[v]); });
  out.volta = c.volta || null;
  if (c.normal) {
    const en = tnd.clima[uf].escala_normal; out.normal = {};
    Object.keys(c.normal).forEach(v => { out.normal[v] = c.normal[v].map(x => x / en[v]); });
  }
  const h = tnd.hist[uf].municipios[codigo];
  if (h) ['i', 's'].forEach(k => { const b = new Set(h[k + 'b'] || []); out[k] = h[k].map((x, j) => b.has(j) ? null : x); });
  return out;
}

const anosDe = n => Array.from({ length: n }, (_, k) => ANO0 + k);
function porDecada(serie) {
  return DECADAS.map(([a, b]) => {
    const v = serie.slice(a - ANO0, b - ANO0 + 1).filter(x => x != null);
    return { rot: a === 2021 ? '2021–25' : `${String(a).slice(2)}–${String(b).slice(2)}`, media: v.length ? v.reduce((p, q) => p + q, 0) / v.length : null, parcial: a === 2021 };
  });
}
function tendenciaDe(serie) {
  const pts = serie.map((y, k) => ({ ano: ANO0 + k, dia: y })).filter(p => p.dia != null);
  if (pts.length < 10) return null;
  return resumoTendencia(pts);   // estatistica.js: {porDecada, sen, p, firme}
}

// ---------- desenhos ----------

function miniDecadas(v, serie) {
  const cfg = VARS_T[v], dec = porDecada(serie), t = tendenciaDe(serie);
  const vals = dec.map(d => d.media).filter(x => x != null);
  if (!vals.length) return '';
  const L = 330, A = 170, e = { esq: 8, dir: 8, cima: 26, baixo: 30 };
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const folga = (hi - lo) * 0.6 || Math.abs(hi) * 0.05 || 1;
  lo = cfg.unid === '°C' ? lo - folga : Math.max(0, lo - folga); hi += folga * 0.4;
  const w = (L - e.esq - e.dir) / dec.length;
  const y = val => A - e.baixo - (val - lo) / (hi - lo) * (A - e.cima - e.baixo);
  let s = `<svg viewBox="0 0 ${L} ${A}" class="mini-decadas" role="img" aria-label="${cfg.nome} por década">`;
  dec.forEach((d, k) => {
    if (d.media == null) return;
    const x = e.esq + k * w + w * 0.14, bw = w * 0.72;
    s += `<rect x="${x}" y="${y(d.media)}" width="${bw}" height="${A - e.baixo - y(d.media)}" fill="${cfg.cor}" fill-opacity="${d.parcial ? 0.45 : 0.85}" rx="2"><title>${d.rot}: ${n2(d.media, cfg.casas)} ${cfg.unid}</title></rect>`
       + `<text x="${x + bw / 2}" y="${y(d.media) - 6}" font-size="12" text-anchor="middle" fill="#262A24">${n2(d.media, cfg.casas)}</text>`
       + `<text x="${x + bw / 2}" y="${A - 12}" font-size="12" text-anchor="middle" fill="#5A6257">${d.rot}</text>`;
  });
  s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${A - e.baixo}" y2="${A - e.baixo}" stroke="#C9D0C8"/></svg>`;
  let frase = '';
  if (t) {
    const d = t.porDecada, abs = Math.abs(d);
    const peq = cfg.unid === '°C' ? abs < 0.05 : abs < 0.02 * Math.max(...vals.map(Math.abs));
    frase = peq ? 'Praticamente sem mudança desde 1961.'
      : `${d > 0 ? cfg.sobe[0].toUpperCase() + cfg.sobe.slice(1) : cfg.desce[0].toUpperCase() + cfg.desce.slice(1)}: ${sinal(d, cfg.casas === 1 ? 2 : 1)} ${cfg.unid} por década${t.firme ? '' : ', mas pode ser acaso'}.`;
  }
  return `<figure class="painel-decada"><figcaption><b>${cfg.nome}</b><span>${cfg.unid}, média de cada década</span></figcaption>${s}<p class="${t && t.firme ? 'firme' : ''}">${frase}</p></figure>`;
}

// Teil-Sen de y contra x e correlação de Spearman
function ranks(v) {
  const idx = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), r = new Array(v.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const m = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = m; i = j + 1; }
  return r;
}
function spearman(x, y) {
  const rx = ranks(x), ry = ranks(y), n = x.length, mx = (n + 1) / 2;
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) { a += (rx[i] - mx) * (ry[i] - mx); b += (rx[i] - mx) ** 2; c += (ry[i] - mx) ** 2; }
  const rho = a / Math.sqrt(b * c), t = rho * Math.sqrt((n - 2) / (1 - rho * rho));
  const p = 2 * (1 - normalAcumulada(Math.abs(t)));   // aproximação normal (n > 30)
  return { rho, p };
}
function teilSen(x, y) {
  const sl = [];
  for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) if (x[j] !== x[i]) sl.push((y[j] - y[i]) / (x[j] - x[i]));
  const b = mediana(sl), a = mediana(y.map((v, i) => v - b * x[i]));
  return { a, b };
}

function dispersao(xs, ys, anos, cfg) {
  const pts = xs.map((x, i) => ({ x, y: ys[i], ano: anos[i] })).filter(p => p.x != null && p.y != null);
  if (pts.length < 20) return { html: '<p class="nota">Poucos anos com dado para comparar.</p>', r: null };
  const X = pts.map(p => p.x), Y = pts.map(p => p.y), r = spearman(X, Y), ts = teilSen(X, Y);
  const L = 520, A = 330, e = { esq: 60, dir: 14, cima: 14, baixo: 46 };
  const x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y) - 4, y1 = Math.max(...Y) + 4;
  const fx = v => e.esq + (v - x0) / (x1 - x0 || 1) * (L - e.esq - e.dir), fy = v => e.cima + (v - y0) / (y1 - y0) * (A - e.cima - e.baixo);
  let s = `<svg viewBox="0 0 ${L} ${A}" class="dispersao" role="img" aria-label="${cfg.titulo}">`;
  [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335].forEach((d, k) => {
    if (d < y0 || d > y1) return;
    s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${fy(d)}" y2="${fy(d)}" stroke="#EEF1ED"/><text x="${e.esq - 8}" y="${fy(d) + 4}" font-size="12" text-anchor="end" fill="#5A6257">1º ${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][k]}</text>`;
  });
  const passo = cfg.passo;
  for (let v = Math.ceil(x0 / passo) * passo; v <= x1; v += passo)
    s += `<text x="${fx(v)}" y="${A - 26}" font-size="12" text-anchor="middle" fill="#5A6257">${n2(v, cfg.casas)}</text>`;
  s += `<text x="${(e.esq + L - e.dir) / 2}" y="${A - 6}" font-size="13" text-anchor="middle" fill="#262A24">${cfg.eixoX}</text>`;
  pts.forEach(p => { s += `<circle cx="${fx(p.x)}" cy="${fy(p.y)}" r="3.6" fill="${cfg.cor}" fill-opacity=".55"><title>${p.ano}: ${n2(p.x, cfg.casas)} ${cfg.unidX}, florada ${diaParaTexto(p.y, p.ano)}</title></circle>`; });
  s += `<line x1="${fx(x0)}" y1="${fy(ts.a + ts.b * x0)}" x2="${fx(x1)}" y2="${fy(ts.a + ts.b * x1)}" stroke="${cfg.cor}" stroke-width="2.5"/>`;
  s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${A - e.baixo}" y2="${A - e.baixo}" stroke="#C9D0C8"/></svg>`;
  return { html: s, r, ts };
}

function blocoClimaFlorada(c) {
  if (!c.s || !c.i) return '<p class="nota">Este município não tem histórico de florada calculado.</p>';
  const anos = anosDe(c.s.length);
  const cfgA = { titulo: 'Florada do sequeiro e chuva do inverno', eixoX: 'chuva de 22/06 a 30/09 (mm)', unidX: 'mm', casas: 0, passo: 50, cor: '#E2770F' };
  const cfgB = { titulo: 'Florada do irrigado e temperatura do inverno', eixoX: 'temperatura média de 22/06 a 30/09 (°C)', unidX: '°C', casas: 1, passo: 1, cor: '#1E4B32' };
  const A = dispersao(c.chuva_inv, c.s, anos, cfgA), B = dispersao(c.tmed_inv, c.i, anos, cfgB);
  const forca = r => Math.abs(r.rho) >= 0.5 ? 'forte' : Math.abs(r.rho) >= 0.3 ? 'moderada' : 'fraca';
  const fraseA = A.r ? (A.r.p < 0.05
    ? `Nos anos com 50 mm a mais de chuva no inverno, a florada do sequeiro veio, em média, ${n2(Math.abs(A.ts.b * 50), 0)} dias ${A.ts.b < 0 ? 'mais cedo' : 'mais tarde'}. A ligação é ${forca(A.r)} (Spearman ${n2(A.r.rho, 2)}).`
    : `A chuva do inverno quase não explica a data da florada do sequeiro aqui (Spearman ${n2(A.r.rho, 2)}, pode ser acaso).`) : '';
  const fraseB = B.r ? (B.r.p < 0.05
    ? `Cada 1 °C a mais no inverno ${B.ts.b < 0 ? 'adiantou' : 'atrasou'} a florada do irrigado em ${n2(Math.abs(B.ts.b), 0)} dias. A ligação é ${forca(B.r)} (Spearman ${n2(B.r.rho, 2)}).`
    : `A temperatura do inverno quase não explica a data da florada do irrigado aqui (Spearman ${n2(B.r.rho, 2)}, pode ser acaso).`) : '';
  return `<div class="clima-florada">
      <figure><figcaption><b>Sequeiro: a chuva do inverno</b><span>cada ponto é um ano, de 1961 a 2025</span></figcaption>${A.html}<p>${fraseA}</p></figure>
      <figure><figcaption><b>Irrigado: o calor do inverno</b><span>cada ponto é um ano, de 1961 a 2025</span></figcaption>${B.html}<p>${fraseB}</p></figure>
    </div>
    <p class="nota">A linha é a reta de Theil-Sen; a força da ligação é a correlação de Spearman. Ligação não é causa: num ano chuvoso também faz menos calor, e as duas coisas mexem na florada juntas.</p>`;
}


// ---------- o ano típico (1996–2025) ----------

const MESES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_L = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function climograma(n) {
  const L = 640, A = 300, e = { esq: 44, dir: 44, cima: 18, baixo: 30 };
  const w = (L - e.esq - e.dir) / 12;
  const cmax = Math.max(...n.chuva) * 1.12, t0 = Math.floor(Math.min(...n.tmin) / 5) * 5 - 5, t1 = Math.ceil(Math.max(...n.tmax) / 5) * 5 + 2;
  const yc = v => A - e.baixo - v / cmax * (A - e.cima - e.baixo), yt = v => A - e.baixo - (v - t0) / (t1 - t0) * (A - e.cima - e.baixo);
  const xm = k => e.esq + k * w + w / 2;
  let s = `<svg viewBox="0 0 ${L} ${A}" class="climograma" role="img" aria-label="Chuva e temperatura de cada mês, 1996 a 2025">`;
  for (let t = t0 + 5; t <= t1; t += 5) s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${yt(t)}" y2="${yt(t)}" stroke="#EEF1ED"/><text x="${L - e.dir + 6}" y="${yt(t) + 4}" font-size="12" fill="#B4581A">${t}°</text>`;
  const passo = cmax > 250 ? 100 : 50;
  for (let c = passo; c < cmax; c += passo) s += `<text x="${e.esq - 6}" y="${yc(c) + 4}" font-size="12" text-anchor="end" fill="#2F6F98">${c}</text>`;
  n.chuva.forEach((c, k) => {
    s += `<rect x="${e.esq + k * w + w * 0.18}" y="${yc(c)}" width="${w * 0.64}" height="${A - e.baixo - yc(c)}" fill="#3D7EA6" fill-opacity=".75" rx="2"><title>${MESES_L[k]}: ${n2(c)} mm de chuva em ${n2(n.dias_chuva[k], 0)} dias</title></rect>`
       + `<text x="${xm(k)}" y="${A - 10}" font-size="13" text-anchor="middle" fill="#262A24">${MESES_C[k]}</text>`;
  });
  const linha = (v, cor) => `<polyline fill="none" stroke="${cor}" stroke-width="2.6" stroke-linejoin="round" points="${v.map((t, k) => `${xm(k)},${yt(t)}`).join(' ')}"/>`
    + v.map((t, k) => `<circle cx="${xm(k)}" cy="${yt(t)}" r="3.5" fill="${cor}"><title>${MESES_L[k]}: ${n2(t, 1)} °C</title></circle>`).join('');
  s += linha(n.tmax, '#C8641A') + linha(n.tmin, '#1E4B32');
  s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${A - e.baixo}" y2="${A - e.baixo}" stroke="#C9D0C8"/></svg>`;
  return `<div class="grafico-rolagem">${s}</div>
    <div class="legenda-grafico"><span><span class="quadrado" style="background:#3D7EA6"></span> chuva do mês (mm, à esquerda)</span>
    <span><svg width="22" height="10" aria-hidden="true"><line x1="0" y1="5" x2="22" y2="5" stroke="#C8641A" stroke-width="2.6"/></svg> máxima média</span>
    <span><svg width="22" height="10" aria-hidden="true"><line x1="0" y1="5" x2="22" y2="5" stroke="#1E4B32" stroke-width="2.6"/></svg> mínima média (°C, à direita)</span></div>`;
}

function graficoAgua(n) {
  const L = 640, A = 250, e = { esq: 44, dir: 12, cima: 18, baixo: 30 };
  const gasto = n.eto.map(v => 0.7 * v), saldo = n.chuva.map((c, k) => c - gasto[k]);
  const lo = Math.min(0, ...saldo) * 1.15, hi = Math.max(...saldo) * 1.15;
  const w = (L - e.esq - e.dir) / 12, y = v => e.cima + (hi - v) / (hi - lo) * (A - e.cima - e.baixo);
  let s = `<svg viewBox="0 0 ${L} ${A}" class="climograma" role="img" aria-label="Sobra ou falta de água em cada mês">`;
  saldo.forEach((v, k) => {
    const x = e.esq + k * w + w * 0.18, cor = v >= 0 ? '#3D7EA6' : '#E2770F';
    s += `<rect x="${x}" y="${Math.min(y(v), y(0))}" width="${w * 0.64}" height="${Math.abs(y(v) - y(0))}" fill="${cor}" fill-opacity=".8" rx="2"><title>${MESES_L[k]}: chove ${n2(n.chuva[k])} mm, o pomar gasta uns ${n2(gasto[k])} mm</title></rect>`
       + `<text x="${x + w * 0.32}" y="${v >= 0 ? y(v) - 5 : y(v) + 14}" font-size="12" text-anchor="middle" fill="#262A24">${sinal(v, 0)}</text>`
       + `<text x="${x + w * 0.32}" y="${A - 10}" font-size="13" text-anchor="middle" fill="#262A24">${MESES_C[k]}</text>`;
  });
  s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${y(0)}" y2="${y(0)}" stroke="#8D978C"/></svg>`;
  const falta = saldo.map((v, k) => [v, k]).filter(([v]) => v < 0);
  const total = falta.reduce((a, [v]) => a + v, 0);
  const frase = falta.length
    ? `De ${MESES_L[falta[0][1]]} a ${MESES_L[falta[falta.length - 1][1]]}, num ano típico, o pomar gasta mais água do que chove: faltam uns ${n2(-total)} mm somando esses meses. É nessa época que o pomar de sequeiro passa sede e que a irrigação faz diferença.`
    : 'Num ano típico, chove mais do que o pomar gasta em todos os meses.';
  return `<div class="grafico-rolagem">${s}</div><p>${frase}</p>
    <p class="nota">Saldo do mês = chuva menos o gasto de água do pomar, estimado em 70 % da evapotranspiração de referência. Médias de 1996 a 2025; o solo guarda parte da água de um mês para o outro, o que este saldo simples não conta.</p>`;
}

function graficoVolta(volta) {
  const anos = anosDe(volta.length), rec = volta.map((v, k) => ({ ano: anos[k], v })).filter(p => p.ano >= 1996);
  const vals = rec.map(p => p.v).filter(v => v != null).sort((a, b) => a - b);
  if (vals.length < 10) return '<p class="nota">Poucos anos com dado.</p>';
  const nTot = rec.length, L = 640, A = 230, e = { esq: 44, dir: 14, cima: 16, baixo: 30 };
  const d0 = 172, d1 = 345, x = d => e.esq + (d - d0) / (d1 - d0) * (L - e.esq - e.dir), y = p => A - e.baixo - p * (A - e.cima - e.baixo);
  let s = `<svg viewBox="0 0 ${L} ${A}" class="climograma" role="img" aria-label="Chance de a chuva já ter voltado até cada data">`;
  [0.25, 0.5, 0.75, 1].forEach(p => { s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${y(p)}" y2="${y(p)}" stroke="#EEF1ED"/><text x="${e.esq - 6}" y="${y(p) + 4}" font-size="12" text-anchor="end" fill="#5A6257">${p * 100}%</text>`; });
  [[182, '1º jul'], [213, '1º ago'], [244, '1º set'], [274, '1º out'], [305, '1º nov'], [335, '1º dez']].forEach(([d, t]) => { s += `<text x="${x(d)}" y="${A - 10}" font-size="13" text-anchor="middle" fill="#262A24">${t}</text>`; });
  let pts = `${x(d0)},${y(0)}`;
  for (let d = d0; d <= 335; d++) pts += ` ${x(d)},${y(vals.filter(v => v <= d).length / nTot)}`;
  s += `<polyline fill="none" stroke="#3D7EA6" stroke-width="3" points="${pts}"/>`;
  const q = p => vals[Math.min(vals.length - 1, Math.floor(p * nTot))];
  const med = vals.length / nTot >= 0.5 ? q(0.5) : null;
  if (med) s += `<line x1="${x(med)}" x2="${x(med)}" y1="${y(0)}" y2="${y(0.5)}" stroke="#262A24" stroke-dasharray="4 3"/>`;
  s += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${y(0)}" y2="${y(0)}" stroke="#C9D0C8"/></svg>`;
  const ddmm = d => diaParaTexto(d, 2001);
  const semVolta = rec.filter(p => p.v == null || p.v > 304).length;
  const frase = med ? `Em metade dos anos, os primeiros 20 mm em 5 dias depois de 21 de junho caíram até <b>${ddmm(med)}</b>. Num inverno úmido (1 ano em 10), a chuva voltou até ${ddmm(q(0.1))}; num inverno seco, só depois de ${ddmm(q(0.9) || 335)}.${semVolta ? ` Em ${semVolta} dos ${nTot} anos ela não voltou até 31 de outubro.` : ''}` : 'Na maioria dos anos, a chuva não volta antes do fim do ano.';
  return `<div class="grafico-rolagem">${s}</div><p>${frase}</p>
    <p class="nota">Curva: em quantos dos anos de 1996 a 2025 a chuva já tinha voltado até cada data. É essa chuva que acorda o pomar de sequeiro nos invernos secos (Soares-Colletti, Alvares e Sentelhas, 2016).</p>`;
}

function graficoGeada(n) {
  const meses = [4, 5, 6, 7, 8];   // maio a setembro
  const L = 420, A = 200, e = { esq: 40, dir: 10, cima: 18, baixo: 30 }, w = (L - e.esq - e.dir) / meses.length;
  const top = Math.max(20, ...meses.map(k => n.geada[k])) * 1.15, y = v => A - e.baixo - v / top * (A - e.cima - e.baixo);
  let s = `<svg viewBox="0 0 ${L} ${A}" class="climograma" role="img" aria-label="Chance de geada por mês">`;
  meses.forEach((k, j) => {
    const x = e.esq + j * w + w * 0.2;
    s += `<rect x="${x}" y="${y(n.geada[k])}" width="${w * 0.6}" height="${A - e.baixo - y(n.geada[k])}" fill="#2F6F98" fill-opacity=".8" rx="2"/>`
       + `<text x="${x + w * 0.3}" y="${y(n.geada[k]) - 5}" font-size="12" text-anchor="middle">${n2(n.geada[k])}%</text>`
       + `<text x="${x + w * 0.3}" y="${A - 10}" font-size="13" text-anchor="middle">${MESES_C[k]}</text>`;
  });
  return s + `<line x1="${e.esq}" x2="${L - e.dir}" y1="${A - e.baixo}" y2="${A - e.baixo}" stroke="#C9D0C8"/></svg>`;
}

function pontosDoClima(n, c) {
  const kMax = n.chuva.indexOf(Math.max(...n.chuva)), kMin = n.chuva.indexOf(Math.min(...n.chuva));
  const kQ = n.tmax.indexOf(Math.max(...n.tmax)), kF = n.tmin.indexOf(Math.min(...n.tmin));
  const total = n.chuva.reduce((a, b) => a + b, 0), secos = n.chuva.filter(v => v < 50).length;
  const geadaAno = Math.max(...n.geada);
  const itens = [
    ['Chuva do ano', `${n2(total)} mm, ${n2(n.dias_chuva.reduce((a, b) => a + b, 0))} dias de chuva`],
    ['Mês mais chuvoso', `${MESES_L[kMax]}, ${n2(n.chuva[kMax])} mm`],
    ['Mês mais seco', `${MESES_L[kMin]}, ${n2(n.chuva[kMin])} mm${secos ? ` (${secos} meses com menos de 50 mm)` : ''}`],
    ['Mais quente', `${MESES_L[kQ]}, máxima média de ${n2(n.tmax[kQ], 1)} °C`],
    ['Mais frio', `${MESES_L[kF]}, mínima média de ${n2(n.tmin[kF], 1)} °C`],
    ['Recordes de 1996 a 2025', `${n2(Math.max(...n.tmax_rec), 1)} °C e ${n2(Math.min(...n.tmin_rec), 1)} °C`],
    ['Geada', geadaAno >= 1 ? `mínima de 3 °C ou menos em ${n2(geadaAno)} % dos anos, no mês mais frio` : 'mínima de 3 °C ou menos quase nunca acontece'],
  ];
  return `<dl class="pontos-clima">${itens.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
}

function blocoNormais(c) {
  if (!c.normal) return '';
  const n = c.normal;
  return `
    <h3>O ano típico (1996–2025)</h3>
    <div class="ano-tipico"><div>${climograma(n)}</div>${pontosDoClima(n, c)}</div>
    <h3>A água no pomar ao longo do ano</h3>
    ${graficoAgua(n)}
    ${c.volta ? `<h3>Quando a chuva volta no inverno</h3>${graficoVolta(c.volta)}` : ''}
    <h3>Frio e geada</h3>
    <div class="frio-geada">${graficoGeada(n)}<p>Chance de pelo menos uma noite com mínima de 3 °C ou menos, em cada mês do inverno (1996–2025). Na baixada e na face sul do morro o frio é maior do que o do município.</p></div>`;
}

function renderClima(titulo, c, subtitulo = '') {
  const temp = tendenciaDe(c.tmed_ano), dec = porDecada(c.tmed_ano);
  const ini = dec[0].media, fim = dec[5].media;
  return `
    <h2>${titulo}</h2>${subtitulo ? `<p class="nota">${subtitulo}</p>` : ''}
    <p class="tend-frase">${c.normal ? `Um ano típico tem ${n2(c.normal.chuva.reduce((a, b) => a + b, 0))} mm de chuva. ` : ''}Nos anos 1960, a temperatura média do ano era de ${n2(ini, 1)} °C; de 2011 a 2020, de ${n2(fim, 1)} °C.
      ${temp ? `A tendência é de ${sinal(temp.porDecada, 2)} °C por década${temp.firme ? '' : ', mas pode ser acaso'}.` : ''}</p>
    ${blocoNormais(c)}
    <h3>Década a década, de 1961 a 2025</h3>
    <div class="paineis-decada">${PAINEIS.map(v => miniDecadas(v, c[v])).join('')}</div>
    <p class="nota">Barras claras: 2021 a 2025, só cinco anos. Tendência pelo método de Sen e teste de Mann-Kendall, de 1961 a 2025.</p>
    <h3>O clima e a florada</h3>
    ${blocoClimaFlorada(c)}`;
}

async function mostrarTendMunicipio(codigo) {
  const caixa = document.getElementById('tend-municipio');
  const m = tnd.municipios[codigo];
  if (!m) return;
  tnd.codigo = codigo;
  caixa.innerHTML = '<p class="nota">Carregando o clima do município...</p>';
  let c;
  try { c = await climaDe(codigo); } catch (e) { c = null; }
  if (!c) { caixa.innerHTML = `<h2>${m.n} (${m.uf})</h2><p>O clima deste município ainda está sendo calculado e entra no site em breve.</p>`; return; }
  caixa.innerHTML = renderClima(`${m.n} (${m.uf})`, c, m.cint ? `Região de ${NOMES_REG_T[m.cint]}, no cinturão citrícola.` : '');
  realcarT();
}

// ---------- cinturão: regiões do Fundecitrus ----------

const NOMES_REG_T = { TMG: 'Triângulo Mineiro', VOT: 'Votuporanga', SJO: 'São José do Rio Preto', BEB: 'Bebedouro', ALT: 'Altinópolis',
  MAT: 'Matão', DUA: 'Duartina', BRO: 'Brotas', PFE: 'Porto Ferreira', LIM: 'Limeira', AVA: 'Avaré', ITG: 'Itapetininga' };
const ORDEM_REG_T = ['TMG', 'VOT', 'SJO', 'BEB', 'ALT', 'MAT', 'DUA', 'BRO', 'PFE', 'LIM', 'AVA', 'ITG'];

const medVals = v => { const x = v.filter(y => y != null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
const medianaVals = v => { const x = v.filter(y => y != null); return x.length * 2 > v.length ? mediana(x) : null; };

// Média dos municípios da região, ano a ano e mês a mês
async function climaDaRegiao(reg) {
  const cods = Object.keys(tnd.municipios).filter(c => tnd.municipios[c].cint && (reg === 'todas' || tnd.municipios[c].cint === reg));
  const series = (await Promise.all(cods.map(c => climaDe(c).catch(() => null)))).filter(Boolean);
  if (!series.length) return { c: null, n: 0, total: cods.length };
  const out = {}, n = series[0].tmed_ano.length;
  Object.keys(series[0]).filter(k => Array.isArray(series[0][k])).forEach(k => {
    out[k] = Array.from({ length: n }, (_, i) => (k === 'volta' ? medianaVals : medVals)(series.map(s => (s[k] || [])[i] ?? null)));
  });
  const comNormal = series.filter(s => s.normal);
  if (comNormal.length) {
    out.normal = {};
    Object.keys(comNormal[0].normal).forEach(v => {
      out.normal[v] = Array.from({ length: 12 }, (_, k) => {
        const vals = comNormal.map(s => s.normal[v][k]);
        return v === 'tmax_rec' ? Math.max(...vals) : v === 'tmin_rec' ? Math.min(...vals) : medVals(vals);
      });
    });
  }
  return { c: out, n: series.length, total: cods.length };
}

async function mostrarRegiao(reg) {
  const caixa = document.getElementById('tend-municipio');
  tnd.regiao = reg;
  document.querySelectorAll('.botao-regiao').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.reg === reg)));
  caixa.innerHTML = '<p class="nota">Juntando o clima dos municípios da região...</p>';
  const { c, n, total } = await climaDaRegiao(reg);
  const titulo = reg === 'todas' ? 'Cinturão citrícola inteiro' : `Região de ${NOMES_REG_T[reg]}`;
  if (!c) { caixa.innerHTML = `<h2>${titulo}</h2><p>O clima desta região ainda está sendo calculado e entra no site em breve.</p>`; return; }
  caixa.innerHTML = renderClima(titulo, c, `Média dos ${n} municípios ${reg === 'todas' ? 'do cinturão' : 'da região'} (regiões do Fundecitrus)${n < total ? `; ${total - n} ainda sem dado` : ''}.`);
}

function trocarModo(modo) {
  tnd.modo = modo;
  document.querySelectorAll('.aba-clima').forEach(b => b.setAttribute('aria-selected', String(b.dataset.modo === modo)));
  document.getElementById('escolha-municipio').hidden = modo !== 'municipios';
  document.getElementById('escolha-regiao').hidden = modo !== 'cinturao';
  if (modo === 'cinturao') mostrarRegiao(tnd.regiao || 'todas');
  else if (tnd.codigo) mostrarTendMunicipio(tnd.codigo);
  if (tnd.geo) {
    const lim = modo === 'cinturao' ? tnd.limCinturao : tnd.limTodos;
    if (lim) tnd.mapa.fitBounds(lim, { padding: [8, 8] });
  }
}

// ---------- mapa ----------

function corTend(v, cam) {
  if (v == null) return '#EEEEEE';
  const cfg = CAMADAS_T[cam];
  let t = Math.max(-1, Math.min(1, v / cfg.lim));
  if (cfg.inverte) t = -t;
  // positivo = mais quente / mais tarde (laranja); negativo = mais frio / mais cedo / mais chuva (azul-verde)
  const quente = [200, 100, 26], frio = cfg.florada ? [30, 75, 50] : [47, 111, 152], meio = [242, 242, 238];
  const fim = (cam === 'chuva_ano' || cam === 'chuva_inv') ? (t > 0 ? [47, 111, 152] : [200, 140, 60]) : (t > 0 ? quente : frio);
  const k = Math.abs(t);
  return `rgb(${meio.map((x, j) => Math.round(x + (fim[j] - x) * k)).join(',')})`;
}
function valorTend(codigo, cam) {
  const t = tnd.tend.municipios[codigo];
  return t && t[cam] ? t[cam][0] : null;
}
function legendaT() {
  const cfg = CAMADAS_T[tnd.camada], L = cfg.lim;
  const pal = [-L, -L / 2, 0, L / 2, L].map(v => corTend(v, tnd.camada)).join(',');
  const txt = { tmed_ano: ['esfriou', 'esquentou'], chuva_ano: ['menos chuva', 'mais chuva'], chuva_inv: ['menos chuva', 'mais chuva'],
                frio: ['menos noites frias', 'mais noites frias'], s: ['mais cedo', 'mais tarde'], i: ['mais cedo', 'mais tarde'] }[tnd.camada];
  document.getElementById('legenda-tend').innerHTML = `<div class="legenda-titulo">${cfg.titulo}: tendência de 1961 a 2025, em ${cfg.unid}</div>
    <div class="legenda-barra" style="background:linear-gradient(90deg,${pal})"></div>
    <div class="legenda-marcas"><span style="left:0">${sinal(-L, cfg.casas)} (${txt[0]})</span><span style="left:50%">sem mudança</span><span style="left:100%">${sinal(L, cfg.casas)} (${txt[1]})</span></div>`;
}
function realcarT() {
  if (!tnd.geo) return;
  tnd.geo.eachLayer(l => {
    const c = String(l.feature.properties.c), sel = c === tnd.codigo;
    l.setStyle({ fillColor: corTend(valorTend(c, tnd.camada), tnd.camada), weight: sel ? 2.5 : 0.3, color: sel ? '#262A24' : '#fff' });
    if (sel) l.bringToFront();
  });
}
async function desenharMapaT() {
  tnd.mapa = L.map('mapa-tend', { scrollWheelZoom: false, zoomSnap: 0.25 });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 11, opacity: 0.45,
    attribution: '&copy; colaboradores do <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(tnd.mapa);
  tnd.mapa.setView([-21.5, -49], 5);
  const geos = await Promise.all(UFS_T.map(uf => lerJSONt(`dados/mapas/municipios_${uf}.json`).catch(() => null)));
  const todos = { type: 'FeatureCollection', features: geos.filter(Boolean).flatMap(g => g.features) };
  tnd.geo = L.geoJSON(todos, {
    style: f => ({ fillColor: corTend(valorTend(String(f.properties.c), tnd.camada), tnd.camada), fillOpacity: 0.92, color: '#fff', weight: 0.3 }),
    onEachFeature: (f, camada) => {
      const c = String(f.properties.c), m = tnd.municipios[c];
      if (!m) return;
      camada.bindTooltip(() => {
        const t = tnd.tend.municipios[c], cfg = CAMADAS_T[tnd.camada], v = t && t[tnd.camada];
        return `<b>${m.n} (${m.uf})</b><br>${cfg.titulo}: ${v ? `${sinal(v[0], cfg.casas)} ${cfg.unid}${v[1] < 0.05 ? '' : ' (pode ser acaso)'}` : 'sem dado'}`;
      }, { sticky: true });
      camada.on('click', () => { if (tnd.modo === 'cinturao' && m.cint) mostrarRegiao(m.cint); else escolherT(c); });
    },
  }).addTo(tnd.mapa);
  tnd.limTodos = tnd.geo.getBounds();
  const cint = L.featureGroup(); tnd.geo.eachLayer(l => { const m = tnd.municipios[String(l.feature.properties.c)]; if (m && m.cint) cint.addLayer(L.geoJSON(l.feature)); });
  tnd.limCinturao = cint.getLayers().length ? cint.getBounds() : null;
  legendaT();
}

// ---------- montagem ----------

function escolherT(codigo) {
  const m = tnd.municipios[codigo];
  if (!m) return;
  document.getElementById('busca-tend').value = `${m.n} (${m.uf})`;
  mostrarTendMunicipio(codigo);
}

async function iniciarTend() {
  tnd.municipios = (await lerJSONt('dados/municipios.json')).municipios;
  try { tnd.tend = await lerJSONt('dados/tendencias.json'); } catch (e) { tnd.tend = { municipios: {} }; }
  const lista = document.getElementById('lista-tend'), porNome = {};
  Object.entries(tnd.municipios).sort((a, b) => a[1].n.localeCompare(b[1].n, 'pt-BR')).forEach(([c, m]) => {
    const r = `${m.n} (${m.uf})`; porNome[r] = c; lista.append(new Option(r));
  });
  const ent = document.getElementById('busca-tend');
  ent.addEventListener('change', () => { const c = porNome[ent.value.trim()]; if (c) escolherT(c); });
  document.querySelectorAll('input[name="camada-tend"]').forEach(r => r.addEventListener('change', () => { tnd.camada = r.value; legendaT(); realcarT(); }));
  document.querySelectorAll('.aba-clima').forEach(b => b.addEventListener('click', () => trocarModo(b.dataset.modo)));
  const caixaReg = document.getElementById('lista-regioes-clima');
  caixaReg.innerHTML = [['todas', 'Cinturão inteiro'], ...ORDEM_REG_T.map(k => [k, NOMES_REG_T[k]])]
    .map(([k, n]) => `<button type="button" class="botao-regiao" data-reg="${k}" aria-pressed="false">${n}</button>`).join('');
  caixaReg.querySelectorAll('.botao-regiao').forEach(b => b.addEventListener('click', () => mostrarRegiao(b.dataset.reg)));
  escolherT('3170206');
  if (typeof L !== 'undefined') await desenharMapaT();
}

iniciarTend();
