/* historico_municipio.js – florada ano a ano de um município (gráfico, tendência e tabela)
   e o desenho do gráfico, usado também pelas regiões do cinturão. Precisa de mapa.js e estatistica.js. */

const COR_IRRIGADO = '#1E4B32';
const COR_SEQUEIRO = '#E2770F';

// Gráfico da florada ano a ano. series: [{nome, cor, pontos:[{ano, dia, borda, porChuvas}], tendencia}]
function graficoFlorada(series, opcoes = {}) {
  const L = 900, A = 330, e = { esq: 56, dir: 16, cima: 16, baixo: 34 };
  const anos = [PRIMEIRO_ANO, ULTIMO_ANO];
  const dias = series.flatMap(s => s.pontos.filter(p => p.dia != null).map(p => p.dia));
  if (!dias.length) return '<p class="nota">Sem dados para o gráfico.</p>';
  let dMin = Math.min(...dias) - 6, dMax = Math.max(...dias) + 6;
  const temBorda = series.some(s => s.pontos.some(p => p.borda));
  const topoBorda = dMax + (temBorda ? 10 : 0);
  const x = a => e.esq + (a - anos[0]) / (anos[1] - anos[0]) * (L - e.esq - e.dir);
  const y = d => e.cima + (d - dMin) / (topoBorda - dMin) * (A - e.cima - e.baixo);
  let svg = `<svg class="grafico-florada" viewBox="0 0 ${L} ${A}" role="img" aria-label="${opcoes.descricao || 'Florada ano a ano'}">`;
  // linhas dos meses (dia 1 de cada mês)
  const inicioMes = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335, 366, 397];
  const nomeMes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez', 'jan', 'fev'];
  inicioMes.forEach((d, k) => {
    if (d < dMin || d > dMax) return;
    svg += `<line x1="${e.esq}" x2="${L - e.dir}" y1="${y(d)}" y2="${y(d)}" stroke="#D3D9D2"/>`
         + `<text x="${e.esq - 8}" y="${y(d) + 4}" font-size="13" text-anchor="end" fill="#5A6257">1º ${nomeMes[k]}</text>`;
  });
  for (let a = 1965; a <= 2025; a += 10)
    svg += `<line x1="${x(a)}" x2="${x(a)}" y1="${e.cima}" y2="${A - e.baixo}" stroke="#EEF1ED"/>`
         + `<text x="${x(a)}" y="${A - 10}" font-size="13" text-anchor="middle" fill="#5A6257">${a}</text>`;
  if (temBorda)
    svg += `<text x="${e.esq - 8}" y="${y(topoBorda - 2) + 4}" font-size="12" text-anchor="end" fill="#5A6257">sem florada</text>`;
  series.forEach(s => {
    const validos = s.pontos.filter(p => p.dia != null);
    svg += `<polyline fill="none" stroke="${s.cor}" stroke-width="1.4" stroke-opacity=".55" points="${validos.map(p => `${x(p.ano).toFixed(1)},${y(p.dia).toFixed(1)}`).join(' ')}"/>`;
    if (s.tendencia) {
      const f = a => s.tendencia.sen.intercepto + s.tendencia.sen.inclinacao * a;
      svg += `<line x1="${x(anos[0])}" y1="${y(f(anos[0]))}" x2="${x(anos[1])}" y2="${y(f(anos[1]))}" stroke="${s.cor}" stroke-width="2.5" stroke-dasharray="7 5"/>`;
    }
    s.pontos.forEach(p => {
      const titulo = `${p.ano}: ${p.borda ? 'sem florada até 31/12' : diaParaTexto(p.dia, p.ano)}${p.porChuvas ? ' (primeiras chuvas)' : ''}`;
      if (p.borda) {
        const cx = x(p.ano), cy = y(topoBorda - 2);
        svg += `<g><title>${s.nome}, ${titulo}</title><path d="M${cx - 4} ${cy - 4}L${cx + 4} ${cy + 4}M${cx + 4} ${cy - 4}L${cx - 4} ${cy + 4}" stroke="${s.cor}" stroke-width="2"/></g>`;
      } else if (p.porChuvas) {
        const cx = x(p.ano), cy = y(p.dia);
        svg += `<g><title>${s.nome}, ${titulo}</title><path d="M${cx} ${cy - 6}L${cx + 5.5} ${cy + 4}L${cx - 5.5} ${cy + 4}Z" fill="#fff" stroke="${s.cor}" stroke-width="2"/></g>`;
      } else {
        svg += `<g><title>${s.nome}, ${titulo}</title><circle cx="${x(p.ano)}" cy="${y(p.dia)}" r="3.6" fill="${s.cor}"/></g>`;
      }
    });
  });
  svg += '</svg>';
  const temChuvas = series.some(s => s.pontos.some(p => p.porChuvas));
  const legenda = series.map(s => `<span><span class="cor" style="background:${s.cor}"></span>${s.nome}</span>`).join('')
    + (temChuvas ? `<span><svg width="14" height="12" aria-hidden="true"><path d="M7 1L13 11L1 11Z" fill="#fff" stroke="${COR_SEQUEIRO}" stroke-width="2"/></svg> inverno seco: florada pelas primeiras chuvas</span>` : '')
    + `<span><svg width="22" height="10" aria-hidden="true"><line x1="0" y1="5" x2="22" y2="5" stroke="#5A6257" stroke-width="2.5" stroke-dasharray="6 4"/></svg> tendência</span>`;
  return `<div class="grafico-rolagem">${svg}</div><div class="legenda-grafico">${legenda}</div>`;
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

// Para municípios do cinturão: data mais provável pesando a área irrigada da região do Fundecitrus
function blocoProvavel(m, tipoSeq, dv) {
  if (!m.cint || typeof irrigacaoDaRegiao !== 'function') return '';
  const r = irrigacaoDaRegiao(m.cint);
  const I = m.i_normal, S = m[`${tipoSeq}_normal`];
  if (!r || I == null || S == null) return '';
  const prov = Math.round((r.pct * (I + dv) + (100 - r.pct) * (S + dv)) / 100);
  const maioria = r.pct >= 50 ? `a maior parte dos pomares é irrigada e floresce perto de ${diaParaTexto(I + dv, 'normal')}`
    : `a maior parte dos pomares é de sequeiro e floresce perto de ${diaParaTexto(S + dv, 'normal')}`;
  return `<div class="provavel">
      <span class="resumo-rotulo">Data mais provável da florada, pesando a irrigação da região</span>
      <span class="provavel-data">${diaParaTexto(prov, 'normal')}</span>
      <p>Na região de ${r.regiao}, ${r.pct} % da área de laranja é irrigada (Fundecitrus, 2026): ${maioria}. A data acima mistura as duas, na proporção da área, e mostra quando se espera o grosso da florada.</p>
    </div>`;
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
    ${blocoProvavel(m, tipoSeq, dv)}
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
    if (c) escolherMunicipio(c, true);
  });
  let ultimo = null;
  ouvintesMapa.push(est => {
    if (!est.selecionado) return;
    const m = est.municipios[est.selecionado];
    if (m) entrada.value = `${m.n} (${m.uf})`;
    const chave = `${est.selecionado}|${est.tipo}|${est.variedade}`;
    if (chave === ultimo) return;
    ultimo = chave;
    mostrarHistoricoMunicipio(est.selecionado);
  });
});
