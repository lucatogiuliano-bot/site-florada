/* historico_municipio.js – florada ano a ano de um município (gráfico, tendência e tabela)
   e o desenho do gráfico, usado também pelas regiões do cinturão. Precisa de mapa.js e estatistica.js. */

const COR_IRRIGADO = '#1E4B32';
const COR_SEQUEIRO = '#E2770F';

// Média móvel de 10 anos (centrada), só onde há pelo menos 6 anos com florada
function mediaMovel(pontos, janela = 10) {
  return pontos.map((p, k) => {
    const v = pontos.slice(Math.max(0, k - 5), Math.min(pontos.length, k + 5)).filter(q => q.dia != null).map(q => q.dia);
    return { ano: p.ano, dia: v.length >= 6 ? v.reduce((a, b) => a + b, 0) / v.length : null };
  });
}

const GRAFICOS = {};
let contadorGrafico = 0;

// Gráfico da florada ano a ano. series: [{nome, cor, pontos:[{ano, dia, borda, porChuvas}], tendencia, discreta}]
function graficoFlorada(series, opcoes = {}) {
  const id = 'graf' + (++contadorGrafico);
  const L = 960, A = 420, e = { esq: 64, dir: 20, cima: 22, baixo: 40 };
  const anos = [PRIMEIRO_ANO, ULTIMO_ANO];
  const dias = series.flatMap(s => s.pontos.filter(p => p.dia != null).map(p => p.dia));
  if (!dias.length) return '<p class="nota">Sem dados para o gráfico.</p>';
  const dMin = Math.min(...dias) - 6, dMax = Math.max(...dias) + 6;
  const temBorda = series.some(s => s.pontos.some(p => p.borda));
  const topoBorda = dMax + (temBorda ? 12 : 0);
  const x = a => e.esq + (a - anos[0]) / (anos[1] - anos[0]) * (L - e.esq - e.dir);
  const y = d => e.cima + (d - dMin) / (topoBorda - dMin) * (A - e.cima - e.baixo);
  const anoSel = estadoMapa.ano !== 'normal' ? Number(estadoMapa.ano) : null;
  let svg = `<svg class="grafico-florada" id="${id}" viewBox="0 0 ${L} ${A}" role="img" aria-label="${opcoes.descricao || 'Florada ano a ano'}">`;
  // faixas alternadas por mês, para a leitura da data
  const inicioMes = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335, 366];
  const nomeMes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  for (let k = 0; k < 12; k++) {
    const a = Math.max(inicioMes[k], dMin), b = Math.min(inicioMes[k + 1], dMax);
    if (b <= a) continue;
    if (k % 2 === 0) svg += `<rect x="${e.esq}" y="${y(a)}" width="${L - e.esq - e.dir}" height="${y(b) - y(a)}" fill="#F5F7F4"/>`;
    if (y(b) - y(a) > 26) svg += `<text x="${e.esq - 10}" y="${(y(a) + y(b)) / 2 + 5}" font-size="14" text-anchor="end" fill="#5A6257">${nomeMes[k].slice(0, 3)}</text>`;
    if (inicioMes[k] > dMin) svg += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${y(inicioMes[k])}" y2="${y(inicioMes[k])}" stroke="#D3D9D2"/>`;
  }
  for (let a = 1965; a <= 2025; a += 5)
    svg += `<line x1="${x(a)}" x2="${x(a)}" y1="${e.cima}" y2="${A - e.baixo}" stroke="${a % 10 ? '#F0F2EF' : '#E3E7E2'}"/>`
         + (a % 10 ? '' : `<text x="${x(a)}" y="${A - 14}" font-size="14" text-anchor="middle" fill="#5A6257">${a}</text>`);
  if (temBorda)
    svg += `<rect x="${e.esq}" y="${y(dMax + 2)}" width="${L - e.esq - e.dir}" height="${y(topoBorda) - y(dMax + 2)}" fill="#F1F1EE"/>`
         + `<text x="${e.esq - 10}" y="${y(topoBorda - 4) + 4}" font-size="12" text-anchor="end" fill="#5A6257">sem florada</text>`;
  if (anoSel) svg += `<rect x="${x(anoSel) - 6}" y="${e.cima}" width="12" height="${A - e.cima - e.baixo}" fill="#FDF0E2"/>`
                   + `<text x="${x(anoSel)}" y="${e.cima - 6}" font-size="13" font-weight="600" text-anchor="middle" fill="#8A4206">${anoSel}</text>`;
  series.forEach((s, n) => {
    const validos = s.pontos.filter(p => p.dia != null);
    svg += `<g class="serie" data-serie="${n}">`;
    svg += `<polyline fill="none" stroke="${s.cor}" stroke-width="1" stroke-opacity=".45" points="${validos.map(p => `${x(p.ano).toFixed(1)},${y(p.dia).toFixed(1)}`).join(' ')}"/>`;
    if (!s.discreta) {
      const mm = mediaMovel(s.pontos).filter(p => p.dia != null);
      svg += `<polyline fill="none" stroke="${s.cor}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round" points="${mm.map(p => `${x(p.ano).toFixed(1)},${y(p.dia).toFixed(1)}`).join(' ')}"/>`;
    }
    if (s.tendencia) {
      const f = a => s.tendencia.sen.intercepto + s.tendencia.sen.inclinacao * a;
      svg += `<line x1="${x(anos[0])}" y1="${y(f(anos[0]))}" x2="${x(anos[1])}" y2="${y(f(anos[1]))}" stroke="${s.cor}" stroke-width="1.8" stroke-dasharray="7 5"/>`;
    }
    s.pontos.forEach(p => {
      const cx = x(p.ano);
      if (p.borda) {
        const cy = y(topoBorda - 4);
        svg += `<path d="M${cx - 4} ${cy - 4}L${cx + 4} ${cy + 4}M${cx + 4} ${cy - 4}L${cx - 4} ${cy + 4}" stroke="${s.cor}" stroke-width="2"/>`;
      } else if (p.dia == null) {
      } else if (p.porChuvas) {
        const cy = y(p.dia);
        svg += `<path d="M${cx} ${cy - 6}L${cx + 5.5} ${cy + 4}L${cx - 5.5} ${cy + 4}Z" fill="#fff" stroke="${s.cor}" stroke-width="2"/>`;
      } else {
        svg += `<circle cx="${cx}" cy="${y(p.dia)}" r="${s.discreta ? 3 : 3.8}" fill="${s.cor}"/>`;
      }
    });
    svg += '</g>';
  });
  svg += `<line class="mira" x1="0" x2="0" y1="${e.cima}" y2="${A - e.baixo}" stroke="#262A24" stroke-width="1" visibility="hidden"/>`;
  svg += `<rect class="captura" x="${e.esq}" y="${e.cima}" width="${L - e.esq - e.dir}" height="${A - e.cima - e.baixo}" fill="transparent"/>`;
  svg += '</svg>';
  GRAFICOS[id] = { series, x0: e.esq, x1: L - e.dir, L, anos };
  setTimeout(() => ativarGrafico(id), 0);
  const temChuvas = series.some(s => s.pontos.some(p => p.porChuvas));
  const legenda = series.map((s, n) => `<button type="button" class="chave" data-serie="${n}" aria-pressed="true"><span class="cor" style="background:${s.cor}"></span>${s.nome}</button>`).join('')
    + (temChuvas ? `<span><svg width="14" height="12" aria-hidden="true"><path d="M7 1L13 11L1 11Z" fill="#fff" stroke="${COR_SEQUEIRO}" stroke-width="2"/></svg> inverno seco: florada pelas primeiras chuvas</span>` : '')
    + `<span><svg width="26" height="10" aria-hidden="true"><line x1="0" y1="5" x2="26" y2="5" stroke="#5A6257" stroke-width="3.5" stroke-linecap="round"/></svg> média de 10 anos</span>`
    + `<span><svg width="26" height="10" aria-hidden="true"><line x1="0" y1="5" x2="26" y2="5" stroke="#5A6257" stroke-width="1.8" stroke-dasharray="6 4"/></svg> tendência de 1961 a 2025</span>`;
  return `<div class="grafico-caixa" data-grafico="${id}"><div class="grafico-rolagem">${svg}<div class="dica-grafico" hidden></div></div>
    <div class="legenda-grafico">${legenda}</div>
    <p class="nota dica-uso">Passe o mouse (ou toque) no gráfico para ver as datas de cada ano. Clique nos nomes acima para esconder ou mostrar uma linha.</p></div>`;
}

function ativarGrafico(id) {
  const svg = document.getElementById(id), g = GRAFICOS[id];
  if (!svg || !g) return;
  const caixa = svg.closest('.grafico-caixa'), dica = caixa.querySelector('.dica-grafico'), mira = svg.querySelector('.mira');
  const mover = ev => {
    const r = svg.getBoundingClientRect();
    const px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
    const xv = px * g.L / r.width;
    const ano = Math.round(g.anos[0] + (xv - g.x0) / (g.x1 - g.x0) * (g.anos[1] - g.anos[0]));
    if (ano < g.anos[0] || ano > g.anos[1]) return;
    const xa = g.x0 + (ano - g.anos[0]) / (g.anos[1] - g.anos[0]) * (g.x1 - g.x0);
    mira.setAttribute('x1', xa); mira.setAttribute('x2', xa); mira.setAttribute('visibility', 'visible');
    const linhas = g.series.map((s, n) => {
      if (svg.querySelector(`.serie[data-serie="${n}"]`).style.display === 'none') return '';
      const p = s.pontos.find(q => q.ano === ano);
      if (!p) return '';
      const v = p.borda ? 'sem florada até 31/12' : p.dia == null ? 'sem dado' : diaParaTexto(p.dia, ano);
      return `<div><span class="cor" style="background:${s.cor}"></span>${s.nome}: <b>${v}</b>${p.porChuvas ? ' <span class="dica-obs">(primeiras chuvas)</span>' : ''}</div>`;
    }).join('');
    dica.innerHTML = `<div class="dica-ano">${ano}</div>${linhas}`;
    dica.hidden = false;
    const largura = dica.offsetWidth, pxa = xa * r.width / g.L;
    dica.style.left = Math.max(0, pxa + 14 + largura > r.width ? pxa - largura - 14 : pxa + 14) + 'px';
  };
  svg.addEventListener('mousemove', mover);
  svg.addEventListener('touchstart', mover, { passive: true });
  svg.addEventListener('touchmove', mover, { passive: true });
  svg.addEventListener('mouseleave', () => { dica.hidden = true; mira.setAttribute('visibility', 'hidden'); });
  caixa.querySelectorAll('.chave').forEach(b => b.addEventListener('click', () => {
    const grupo = svg.querySelector(`.serie[data-serie="${b.dataset.serie}"]`);
    const ligado = b.getAttribute('aria-pressed') === 'true';
    b.setAttribute('aria-pressed', String(!ligado));
    grupo.style.display = ligado ? 'none' : '';
  }));
}

function fraseTendencia(nome, t) {
  if (!t) return '';
  const d = t.porDecada, abs = Math.abs(d).toFixed(1).replace('.', ',');
  const sentido = Math.abs(d) < 0.5 ? 'ficou praticamente no mesmo lugar'
    : `veio, em média, ${abs} dias ${d < 0 ? 'mais cedo' : 'mais tarde'} a cada década`;
  const firmeza = t.firme ? 'A mudança é firme: dificilmente seria só acaso.'
    : 'A mudança é pequena perto da variação de um ano para outro e pode ser acaso.';
  return `<p><b>${nome}:</b> de 1961 a 2025 a florada ${sentido}. ${firmeza}</p>`;
}

// Pomar que predomina na região do Fundecitrus: irrigado se mais da metade da área é irrigada
function pomarQuePredomina(m) {
  if (!m || !m.cint || typeof irrigacaoDaRegiao !== 'function') return null;
  const r = irrigacaoDaRegiao(m.cint);
  if (!r) return null;
  return { ...r, tipo: r.pct >= 50 ? 'i' : (estadoMapa.tipo === 's100' ? 's100' : 's') };
}

// Para municípios do cinturão: a data do pomar que predomina na região, e a do outro para comparar
function blocoPredomina(codigo, m) {
  const r = pomarQuePredomina(m);
  if (!r) return '';
  const tipoSeq = estadoMapa.tipo === 's100' ? 's100' : 's';
  const outro = r.tipo === 'i' ? tipoSeq : 'i';
  const ano = estadoMapa.ano;
  const quando = ano === 'normal' ? 'num ano normal' : `em ${ano}`;
  const texto = f => !f ? 'sem dado' : f.borda ? 'sem florada até 31/12' : diaParaTexto(f.dia, ano);
  const fP = floradaDe(codigo, r.tipo), fO = floradaDe(codigo, outro);
  const nome = t => t === 'i' ? 'irrigado' : 'sequeiro';
  let dif = '';
  if (fP && fO && fP.dia != null && fO.dia != null) {
    const d = Math.round(fO.dia - fP.dia);
    dif = d === 0 ? ', no mesmo dia' : `, ${Math.abs(d)} dias ${d > 0 ? 'depois' : 'antes'}`;
  }
  return `<div class="provavel">
      <span class="resumo-rotulo">Florada esperada em ${m.n} ${quando}</span>
      <span class="provavel-data">${texto(fP)}</span>
      <p>Na região de ${r.regiao}, ${r.pct} % da área de laranja é irrigada (Fundecitrus, 2026), então a data acima é a do pomar ${nome(r.tipo)}, que é a maioria por lá.${fP && fP.porChuvas ? ' Foi um inverno seco: a florada veio com as primeiras chuvas.' : ''}</p>
      <p class="comparar">Num pomar ${nome(outro)}: <b>${texto(fO)}</b>${dif}.</p>
    </div>`;
}

// Faixa do ano do município: indução, e onde cai a florada do irrigado e do sequeiro em 8 de cada 10 anos
function calendarioMunicipio(m, tipoSeq, dv) {
  const L = 640, x0 = 20, x1 = 620, x = d => x0 + (d - 1) / 365 * (x1 - x0);
  const inicio = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335, 366];
  const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  let s = `<svg viewBox="0 0 ${L} 206" role="img" aria-label="Calendário da florada em ${m.n}">`;
  inicio.forEach(d => { s += `<line x1="${x(d)}" x2="${x(d)}" y1="8" y2="178" stroke="#E3E7E2"/>`; });
  nomes.forEach((n, k) => { s += `<text x="${(x(inicio[k]) + x(inicio[k + 1])) / 2}" y="198" font-size="14" fill="#5A6257" text-anchor="middle">${n}</text>`; });
  const barra = (y, a, b, cor, rotulo, normal) => {
    if (a == null || b == null) return '';
    let r = `<text x="${Math.min(x(a), 420)}" y="${y - 6}" font-size="14" font-weight="600" fill="#262A24">${rotulo}</text>`
          + `<rect x="${x(a)}" y="${y}" width="${Math.max(4, x(b) - x(a))}" height="14" rx="2" fill="${cor}"/>`;
    if (normal != null) r += `<rect x="${x(normal) - 1.5}" y="${y - 4}" width="3" height="22" fill="#143522"/>`
                          + `<text x="${x(normal)}" y="${y + 30}" font-size="13" text-anchor="middle" fill="#143522">${diaParaTexto(normal, 'normal')}</text>`;
    return r;
  };
  s += barra(26, 82, 172, '#4F7A5A', 'Indução pelo frio e pela seca', null);
  s += barra(84, m.i_p10 != null ? m.i_p10 + dv : null, m.i_p90 != null ? m.i_p90 + dv : null, '#E2770F', 'Florada no irrigado', m.i_normal != null ? m.i_normal + dv : null);
  s += barra(142, m[`${tipoSeq}_p10`] != null ? m[`${tipoSeq}_p10`] + dv : null, m[`${tipoSeq}_p90`] != null ? m[`${tipoSeq}_p90`] + dv : null, '#F2B23A', 'Florada no sequeiro', m[`${tipoSeq}_normal`] != null ? m[`${tipoSeq}_normal`] + dv : null);
  s += '</svg>';
  return `<div class="calendario-municipio"><div class="calendario-rolagem">${s}</div>
    <p class="calendario-nota">As barras mostram onde a florada caiu em 8 de cada 10 anos (1996–2025); o traço escuro é o ano normal.</p></div>`;
}

async function mostrarHistoricoMunicipio(codigo) {
  const caixa = document.getElementById('painel-municipio');
  if (!caixa) return;
  const m = estadoMapa.municipios[codigo];
  if (!m) { caixa.innerHTML = ''; return; }
  await carregarHistoricos([m.uf]);
  const serie = estadoMapa.historico[m.uf][codigo];
  if (!serie) { caixa.innerHTML = `<p class="nota">Não há histórico calculado para ${m.n}.</p>`; return; }
  const tipoSeq = estadoMapa.tipo === 's100' ? 's100' : 's';
  const dv = diasVariedade();
  const variedade = AJUSTE_VARIEDADE[estadoMapa.variedade] || { nome: 'Pera' };
  const irr = serieDoMunicipio(serie, 'i', dv, PRIMEIRO_ANO);
  const seq = serieDoMunicipio(serie, tipoSeq, dv, PRIMEIRO_ANO);
  const tIrr = resumoTendencia(irr), tSeq = resumoTendencia(seq);
  const nomeSeq = tipoSeq === 's100' ? 'Sequeiro (CAD de 100 mm)' : 'Sequeiro (solo do município)';

  const extremos = pontos => {
    const v = pontos.filter(p => p.dia != null);
    if (!v.length) return null;
    const cedo = v.reduce((a, b) => (b.dia < a.dia ? b : a)), tarde = v.reduce((a, b) => (b.dia > a.dia ? b : a));
    return { cedo, tarde };
  };
  const eI = extremos(irr), eS = extremos(seq);
  const secos = seq.filter(p => p.porChuvas).length, semFlorada = seq.filter(p => p.borda).length;
  const normal = t => m[`${t}_normal`] == null ? 'sem dado' : diaParaTexto(m[`${t}_normal`] + dv, 'normal');

  const linhas = irr.map((p, k) => {
    const q = seq[k];
    const como = q.borda ? 'sem florada até 31/12' : q.porChuvas ? 'primeiras chuvas (inverno seco)' : 'chuva encheu o solo';
    return { ano: p.ano, irr: p.borda ? '' : diaParaTexto(p.dia, p.ano), seq: q.borda ? '' : diaParaTexto(q.dia, q.ano), como };
  });
  const csv = 'ano;irrigado;' + nomeSeq.toLowerCase() + ';como floresceu o sequeiro\n'
    + linhas.map(l => `${l.ano};${l.irr};${l.seq};${l.como}`).join('\n');
  const urlCsv = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));

  caixa.innerHTML = `
    <h3>${m.n} (${m.uf})${m.cint ? `, região de ${REGIOES_CINTURAO[m.cint]}` : ''}</h3>
    <p class="nota">Plena florada da ${variedade.nome}, calculada com o clima de cada ano.${variedade.aviso ? ' ' + variedade.aviso : ''}</p>
    <div class="resumo-municipio">
      <div><span class="resumo-rotulo">Ano normal, irrigado</span><span class="resumo-valor">${normal('i')}</span></div>
      <div><span class="resumo-rotulo">Ano normal, sequeiro</span><span class="resumo-valor">${normal(tipoSeq)}</span></div>
      <div><span class="resumo-rotulo">Sequeiro mais cedo</span><span class="resumo-valor">${eS ? `${diaParaTexto(eS.cedo.dia, eS.cedo.ano)}/${eS.cedo.ano}` : '–'}</span></div>
      <div><span class="resumo-rotulo">Sequeiro mais tarde</span><span class="resumo-valor">${eS ? `${diaParaTexto(eS.tarde.dia, eS.tarde.ano)}/${eS.tarde.ano}` : '–'}</span></div>
      <div><span class="resumo-rotulo">Invernos secos</span><span class="resumo-valor">${secos} de 65 anos</span></div>
    </div>
    ${blocoPredomina(codigo, m)}
    ${calendarioMunicipio(m, tipoSeq, dv)}
    ${graficoFlorada([
      { nome: 'Irrigado', cor: COR_IRRIGADO, pontos: irr, tendencia: tIrr },
      { nome: nomeSeq, cor: COR_SEQUEIRO, pontos: seq, tendencia: tSeq },
    ], { descricao: `Florada ano a ano em ${m.n}, 1961 a 2025` })}
    <div class="tendencias">
      ${fraseTendencia('Irrigado', tIrr)}
      ${fraseTendencia(nomeSeq, tSeq)}
      <p class="nota">Tendência calculada pelo método de Sen e conferida pelo teste de Mann-Kendall, nos 65 anos de 1961 a 2025${semFlorada ? `, sem os ${semFlorada} anos em que o sequeiro não floresceu até 31/12` : ''}. No irrigado, a florada mais cedo foi ${eI ? `${diaParaTexto(eI.cedo.dia, eI.cedo.ano)}/${eI.cedo.ano}` : '–'} e a mais tarde, ${eI ? `${diaParaTexto(eI.tarde.dia, eI.tarde.ano)}/${eI.tarde.ano}` : '–'}.</p>
    </div>
    <details class="tabela-anos">
      <summary>Ver a tabela ano a ano</summary>
      <div class="tabela"><table>
        <thead><tr><th>Ano</th><th>Irrigado</th><th>${nomeSeq}</th><th>Como floresceu o sequeiro</th></tr></thead>
        <tbody>${linhas.slice().reverse().map(l => `<tr><td>${l.ano}</td><td>${l.irr || '–'}</td><td>${l.seq || '–'}</td><td>${l.como}</td></tr>`).join('')}</tbody>
      </table></div>
      <p><a href="${urlCsv}" download="florada_${m.n.replace(/\s+/g, '_')}_${m.uf}.csv">Baixar a tabela em planilha (CSV)</a></p>
    </details>`;
}

// Busca do município e ligação com o mapa
document.addEventListener('mapa-pronto', () => {
  const entrada = document.getElementById('busca-municipio');
  const lista = document.getElementById('lista-busca-municipio');
  if (!entrada) return;
  const porNome = {};
  Object.entries(estadoMapa.municipios)
    .filter(([, m]) => estadoMapa.ufs.includes(m.uf) && (MAPA_CFG.modo !== 'cinturao' || m.cint))
    .sort((a, b) => a[1].n.localeCompare(b[1].n, 'pt-BR'))
    .forEach(([c, m]) => { const r = `${m.n} (${m.uf})`; porNome[r] = c; lista.append(new Option(r)); });
  entrada.addEventListener('change', () => {
    const c = porNome[entrada.value.trim()];
    if (!c) return;
    const r = pomarQuePredomina(estadoMapa.municipios[c]);
    if (r && MAPA_CFG.modo === 'cinturao' && r.tipo !== estadoMapa.tipo && !(r.tipo !== 'i' && estadoMapa.tipo !== 'i')) {
      estadoMapa.tipo = r.tipo;
      const radio = document.querySelector(`input[name="tipo-mapa"][value="${r.tipo}"]`);
      if (radio) radio.checked = true;
    }
    escolherMunicipio(c, true);
  });
  let ultimo = null;
  ouvintesMapa.push(est => {
    if (!est.selecionado) return;
    const m = est.municipios[est.selecionado];
    if (m) entrada.value = `${m.n} (${m.uf})`;
    const chave = `${est.selecionado}|${est.tipo}|${est.variedade}|${est.ano}`;
    if (chave === ultimo) return;
    ultimo = chave;
    mostrarHistoricoMunicipio(est.selecionado);
  });
});
