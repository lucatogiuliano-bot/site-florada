/* comparar_floradas.js – o produtor manda as floradas que anotou (vários anos, numa planilha ou colando as datas)
   e o site compara com a florada calculada para o município, ano a ano.
   Usa o município, a irrigação, a CAD e a variedade escolhidos no formulário de cima (app.js),
   o histórico do município (municipio.js) e a leitura de planilhas (conversor.js). */

const cmpArquivo = document.getElementById('arquivo-floradas');
const cmpTexto = document.getElementById('texto-floradas');
const cmpBotao = document.getElementById('botao-comparar');
const cmpSaida = document.getElementById('saida-comparacao');

// Acha todas as datas da tabela, em qualquer coluna. Uma data por florada anotada.
function datasDaTabela(tabela) {
  const valores = tabela.flat().filter(v => v !== '' && v != null);
  const ordem = descobrirOrdemData(valores.filter(v => typeof v === 'string'));
  const datas = [];
  valores.forEach(v => {
    const d = lerDataHora(v, ordem);
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d.dia)) {
      const mes = +d.dia.slice(5, 7);
      if (mes >= 6 && mes <= 12) datas.push(d.dia);      // floradas de junho a dezembro
    }
  });
  return [...new Set(datas)].sort();
}

function doyDe(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(a, 0, 1)) / 864e5) + 1;
}

function graficoComparacao(linhas) {
  const L = 640, passo = 26, e = { esq: 56, dir: 16, cima: 30, baixo: 10 };
  const A = e.cima + linhas.length * passo + e.baixo;
  const dias = linhas.flatMap(l => [l.obs, l.calc].filter(v => v != null));
  const d0 = Math.min(...dias) - 6, d1 = Math.max(...dias) + 6;
  const x = d => e.esq + (d - d0) / (d1 - d0) * (L - e.esq - e.dir);
  let s = `<svg viewBox="0 0 ${L} ${A}" class="grafico-comparacao" role="img" aria-label="Florada anotada e calculada, ano a ano">`;
  [182, 196, 213, 227, 244, 258, 274, 288, 305, 319].forEach(d => {
    if (d < d0 || d > d1) return;
    s += `<line x1="${x(d)}" x2="${x(d)}" y1="${e.cima - 8}" y2="${A - e.baixo}" stroke="#EEF1ED"/>`
       + `<text x="${x(d)}" y="${e.cima - 14}" font-size="12" text-anchor="middle" fill="#5A6257">${diaParaTextoCmp(d)}</text>`;
  });
  linhas.forEach((l, k) => {
    const y = e.cima + k * passo + passo / 2;
    s += `<text x="${e.esq - 10}" y="${y + 4}" font-size="13" text-anchor="end" fill="#262A24">${l.ano}</text>`;
    if (l.calc != null) s += `<line x1="${x(l.obs)}" x2="${x(l.calc)}" y1="${y}" y2="${y}" stroke="#C9D0C8" stroke-width="3"/>`
                          + `<circle cx="${x(l.calc)}" cy="${y}" r="6" fill="#fff" stroke="#1E4B32" stroke-width="2"><title>Calculada: ${diaParaTextoCmp(l.calc, l.ano)}</title></circle>`;
    s += `<circle cx="${x(l.obs)}" cy="${y}" r="6" fill="#E2770F"><title>Anotada: ${diaParaTextoCmp(l.obs, l.ano)}</title></circle>`;
  });
  return s + '</svg>';
}
function diaParaTextoCmp(doy, ano = 2001) {
  const d = new Date(Date.UTC(ano, 0, 1)); d.setUTCDate(d.getUTCDate() + Math.round(doy) - 1);
  return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

async function compararFloradas() {
  cmpSaida.hidden = false;
  try {
    if (!municipioEscolhido) throw new Error('escolha o município no formulário de cima.');
    let datas = [];
    if (cmpArquivo.files[0]) datas = datas.concat(datasDaTabela(await lerTabelaDoArquivo(cmpArquivo.files[0])));
    if (cmpTexto.value.trim()) datas = datas.concat(datasDaTabela(separarCSV(cmpTexto.value)));
    datas = [...new Set(datas)].sort();
    if (!datas.length) throw new Error('não achei nenhuma data de florada (de junho a dezembro) na planilha ou no texto.');

    const { codigo, m } = municipioEscolhido;
    const modo = valorMarcado('irrigacao');
    let versao = 'i';
    if (modo === 'sequeiro') versao = (valorMarcado('cad') === 'municipio' && m.solo && m.solo.cad40) ? 's' : 's100';
    const nomeVersao = { i: 'irrigado', s: 'sequeiro, com o solo do município', s100: 'sequeiro, com CAD de 100 mm' }[versao];
    const dv = (AJUSTE_VARIEDADE[campoVariedade.value] || { dias: 0 }).dias || 0;
    const h = await carregarHistorico(m.uf);
    const serie = h.municipios[codigo];
    if (!serie) throw new Error(`não há histórico calculado para ${m.n}.`);

    const linhas = datas.map(iso => {
      const ano = +iso.slice(0, 4), i = ano - PRIMEIRO_ANO_HISTORICO, obs = doyDe(iso);
      if (i < 0 || i >= serie[versao].length) return { ano, obs, calc: null, nota: 'ano fora do histórico (1961–2025)' };
      if ((serie[versao + 'b'] || []).includes(i)) return { ano, obs, calc: null, nota: 'o cálculo não dá florada até 31/12 neste ano' };
      const porChuvas = (serie[versao + 'h'] || []).includes(i);
      return { ano, obs, calc: serie[versao][i] + dv, nota: porChuvas ? 'inverno seco: florada pelas primeiras chuvas' : '' };
    });
    const ok = linhas.filter(l => l.calc != null);
    const dif = ok.map(l => l.calc - l.obs);
    const media = v => v.reduce((a, b) => a + b, 0) / v.length;
    let resumo = '';
    if (ok.length) {
      const erro = media(dif.map(Math.abs)), vies = media(dif);
      const n15 = dif.filter(d => Math.abs(d) <= 15).length;
      resumo = `<div class="placar">
          <div><span class="resumo-rotulo">Anos comparados</span><span class="resumo-valor">${ok.length}</span></div>
          <div><span class="resumo-rotulo">Diferença média, sem sinal</span><span class="resumo-valor">${Math.round(erro)} dias</span></div>
          <div><span class="resumo-rotulo">Até 15 dias de diferença</span><span class="resumo-valor">${n15} de ${ok.length}</span></div>
        </div>
        <p>${Math.abs(vies) < 3 ? 'O cálculo não costuma ficar nem antes nem depois das suas floradas: os erros se compensam.'
          : `O cálculo costuma ficar <b>${Math.round(Math.abs(vies))} dias ${vies > 0 ? 'depois' : 'antes'}</b> das suas floradas. ${ok.length >= 4 ? 'Se isso se repete ano após ano, é um sinal do seu pomar (porta-enxerto, idade, manejo, microclima) e você pode descontar essa diferença nas próximas previsões.' : 'Com poucos anos ainda não dá para dizer se é um padrão do seu pomar.'}`}</p>`;
    }
    cmpSaida.innerHTML = `
      <h3>${m.n} (${m.uf}), pomar ${nomeVersao}</h3>
      ${resumo}
      ${ok.length ? `<div class="grafico-rolagem">${graficoComparacao(linhas.filter(l => l.calc != null))}</div>
        <div class="legenda-grafico"><span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="6" fill="#E2770F"/></svg> florada que você anotou</span>
        <span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="#fff" stroke="#1E4B32" stroke-width="2"/></svg> florada calculada com o clima daquele ano</span></div>` : ''}
      <div class="tabela"><table>
        <thead><tr><th>Ano</th><th>Sua florada</th><th>Calculada</th><th class="n">Diferença</th><th>Observação</th></tr></thead>
        <tbody>${linhas.map(l => `<tr><td>${l.ano}</td><td>${diaParaTextoCmp(l.obs, l.ano)}</td><td>${l.calc == null ? '–' : diaParaTextoCmp(l.calc, l.ano)}</td>
          <td class="n">${l.calc == null ? '–' : (l.calc - l.obs > 0 ? '+' : '') + (l.calc - l.obs) + ' dias'}</td><td>${l.nota}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="nota">Diferença positiva: o cálculo veio depois da florada que você anotou. A conta usa o clima do município (Xavier et al., 2022), não o da sua estação; com a estação da fazenda, use o formulário de cima ano a ano.</p>`;
  } catch (e) {
    cmpSaida.innerHTML = `<p class="erro">Não deu para comparar: ${e.message}</p>`;
  }
}

if (cmpBotao) cmpBotao.addEventListener('click', compararFloradas);
