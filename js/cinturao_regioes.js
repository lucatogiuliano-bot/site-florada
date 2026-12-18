/* cinturao_regioes.js – quadro das 12 regiões do cinturão citrícola (Fundecitrus) e gráfico de cada região.
   Precisa de municipio.js (regiões e área irrigada), mapa.js, estatistica.js e historico_municipio.js. */

const ORDEM_REGIOES = ['TMG', 'VOT', 'SJO', 'BEB', 'ALT', 'MAT', 'DUA', 'BRO', 'PFE', 'LIM', 'AVA', 'ITG'];
let regiaoEscolhida = null;

// Mediana, ano a ano, da florada dos municípios de um grupo: [{ano, dia, borda, porChuvas}]
function serieMediana(codigos, tipo) {
  const dv = diasVariedade();
  const series = codigos.map(c => {
    const m = estadoMapa.municipios[c];
    return serieDoMunicipio((estadoMapa.historico[m.uf] || {})[c], tipo, dv, PRIMEIRO_ANO);
  }).filter(s => s.length);
  const pontos = [];
  for (let k = 0; k <= ULTIMO_ANO - PRIMEIRO_ANO; k++) {
    const doAno = series.map(s => s[k]);
    const dias = doAno.filter(p => p.dia != null).map(p => p.dia);
    const fracChuvas = doAno.filter(p => p.porChuvas).length / doAno.length;
    pontos.push({ ano: PRIMEIRO_ANO + k, dia: dias.length > doAno.length / 2 ? mediana(dias) : null,
                  borda: dias.length <= doAno.length / 2, porChuvas: fracChuvas > 0.5, fracChuvas });
  }
  return pontos;
}

function dadosDasRegioes() {
  const tipoSeq = estadoMapa.tipo === 's100' ? 's100' : 's';
  const dv = diasVariedade();
  return ORDEM_REGIOES.map(cod => {
    const codigos = Object.keys(estadoMapa.municipios).filter(c => estadoMapa.municipios[c].cint === cod);
    const normais = t => codigos.map(c => estadoMapa.municipios[c][`${t}_normal`]).filter(v => v != null);
    const seq = serieMediana(codigos, tipoSeq);
    const irrig = irrigacaoDaRegiao(cod);
    return {
      cod, nome: REGIOES_CINTURAO[cod], codigos,
      irrigadoPct: irrig ? irrig.pct : null,
      normalI: normais('i').length ? mediana(normais('i')) + dv : null,
      normalS: normais(tipoSeq).length ? mediana(normais(tipoSeq)) + dv : null,
      secos: seq.reduce((a, p) => a + p.fracChuvas, 0) / seq.length,
      tendencia: resumoTendencia(seq),
    };
  }).map(r => {
    r.provavel = (r.irrigadoPct == null || r.normalI == null || r.normalS == null) ? null
      : Math.round((r.irrigadoPct * r.normalI + (100 - r.irrigadoPct) * r.normalS) / 100);
    return r;
  });
}

function textoTendencia(t) {
  if (!t) return '–';
  const d = t.porDecada;
  if (Math.abs(d) < 0.5) return 'quase igual';
  return `${Math.abs(d).toFixed(1).replace('.', ',')} ${d < 0 ? 'mais cedo' : 'mais tarde'}${t.firme ? '' : ' *'}`;
}

function desenharQuadroRegioes() {
  const caixa = document.getElementById('quadro-regioes');
  if (!caixa) return;
  const tipoSeq = estadoMapa.tipo === 's100' ? 'CAD de 100 mm' : 'solo do município';
  const regs = dadosDasRegioes();
  caixa.innerHTML = `
    <div class="tabela"><table class="tabela-regioes">
      <thead><tr><th>Região</th><th class="n">Municípios</th><th class="n">Área irrigada</th>
        <th class="n">Ano normal, irrigado</th><th class="n">Ano normal, sequeiro</th><th class="n">Data mais provável da região</th>
        <th class="n">Invernos secos</th><th class="n">Tendência do sequeiro (dias por década)</th></tr></thead>
      <tbody>${regs.map(r => `
        <tr data-regiao="${r.cod}" tabindex="0" class="${r.cod === regiaoEscolhida ? 'escolhida' : ''}">
          <td>${r.nome}</td><td class="n">${r.codigos.length}</td>
          <td class="n">${r.irrigadoPct == null ? '–' : r.irrigadoPct + ' %'}</td>
          <td class="n">${r.normalI == null ? '–' : diaParaTexto(r.normalI, 'normal')}</td>
          <td class="n">${r.normalS == null ? '–' : diaParaTexto(r.normalS, 'normal')}</td>
          <td class="n"><b>${r.provavel == null ? '–' : diaParaTexto(r.provavel, 'normal')}</b></td>
          <td class="n">${Math.round(100 * r.secos)} %</td>
          <td class="n">${textoTendencia(r.tendencia)}</td></tr>`).join('')}
      </tbody></table></div>
    <p class="nota">Sequeiro com ${tipoSeq}. Datas: mediana dos municípios da região, 1996–2025. Invernos secos: parte dos anos de 1961 a 2025 em que o sequeiro floresceu pelas primeiras chuvas. Tendência de 1961 a 2025 na mediana da região; * pode ser acaso. Data mais provável: a data do irrigado e a do sequeiro pesadas pela área irrigada da região, para mostrar quando floresce a maior parte dos pomares. Área irrigada: Fundecitrus, inventário de 2026. Clique numa região para ver o gráfico.</p>`;
  caixa.querySelectorAll('tr[data-regiao]').forEach(tr => {
    const abrir = () => { regiaoEscolhida = tr.dataset.regiao; desenharQuadroRegioes(); desenharGraficoRegiao(); };
    tr.addEventListener('click', abrir);
    tr.addEventListener('keydown', ev => { if (ev.key === 'Enter') abrir(); });
  });
}

function desenharGraficoRegiao() {
  const caixa = document.getElementById('grafico-regiao');
  if (!caixa || !regiaoEscolhida) return;
  const tipoSeq = estadoMapa.tipo === 's100' ? 's100' : 's';
  const daRegiao = Object.keys(estadoMapa.municipios).filter(c => estadoMapa.municipios[c].cint === regiaoEscolhida);
  const todos = Object.keys(estadoMapa.municipios).filter(c => estadoMapa.municipios[c].cint);
  const seqReg = serieMediana(daRegiao, tipoSeq), seqTodos = serieMediana(todos, tipoSeq);
  const irrReg = serieMediana(daRegiao, 'i');
  const nome = REGIOES_CINTURAO[regiaoEscolhida];
  caixa.innerHTML = `<h3>Região de ${nome}: florada ano a ano</h3>
    ${graficoFlorada([
      { nome: `Irrigado, ${nome}`, cor: COR_IRRIGADO, pontos: irrReg, tendencia: resumoTendencia(irrReg) },
      { nome: `Sequeiro, ${nome}`, cor: COR_SEQUEIRO, pontos: seqReg, tendencia: resumoTendencia(seqReg) },
      { nome: 'Sequeiro, cinturão inteiro', cor: '#8A938A', pontos: seqTodos.map(p => ({ ...p, porChuvas: false })) },
    ], { descricao: `Florada ano a ano na região de ${nome}, 1961 a 2025` })}
    ${fraseTendencia('Sequeiro na região', resumoTendencia(seqReg))}
    <p class="nota">Cada ponto é a mediana dos ${daRegiao.length} municípios da região naquele ano. O triângulo marca os anos em que a maioria dos pomares de sequeiro da região floresceu pelas primeiras chuvas.</p>`;
}

document.addEventListener('mapa-pronto', async () => {
  if (!document.getElementById('quadro-regioes')) return;
  await carregarHistoricos(['SP', 'MG']);
  regiaoEscolhida = 'LIM';
  desenharQuadroRegioes();
  desenharGraficoRegiao();
  let ultimo = `${estadoMapa.tipo}|${estadoMapa.variedade}`;
  ouvintesMapa.push(est => {
    const chave = `${est.tipo}|${est.variedade}`;
    if (chave === ultimo) return;
    ultimo = chave;
    desenharQuadroRegioes();
    desenharGraficoRegiao();
  });
});
