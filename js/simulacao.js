// simulacao.js – "e se eu tivesse irrigado diferente?" (só para quem tem o registro das lâminas)

const FATORES_LAMINA = [0.5, 0.75, 1, 1.25, 1.5];   // 50% a 150% da água que você aplicou
const DESLOCAMENTOS  = [-14, -7, 0, 7, 14, 21];     // dias antes (−) ou depois (+) da volta da irrigação

// Dia em que a irrigação volta depois da indução: o primeiro dia com lâmina a partir de 21/06
function acharRetomada(dados, p) {
  const ano = dados.datas[0].slice(0, 4);
  const fimInducao = dados.datas.indexOf(ano + '-' + p.inicio) + p.diasInducao;
  for (let i = fimInducao; i < dados.datas.length; i++) {
    if (dados.irrigacao[i] > 0) return i;
  }
  return -1;
}

// Lâmina típica: mediana dos dias irrigados nos 30 dias depois da volta
function laminaTipica(irrigacao, r) {
  const v = irrigacao.slice(r, r + 30).filter(x => x > 0).sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

// Monta a irrigação de um cenário
function irrigacaoDoCenario(irrigacao, r, fator, desloc) {
  const nova = irrigacao.map(x => x * fator);
  if (desloc > 0) {                       // voltar depois: corta os primeiros dias de irrigação
    for (let i = r; i < r + desloc && i < nova.length; i++) nova[i] = 0;
  } else if (desloc < 0) {                // voltar antes: irriga também os dias anteriores
    const lam = laminaTipica(irrigacao, r) * fator;
    for (let i = Math.max(0, r + desloc); i < r; i++) nova[i] = lam;
  }
  return nova;
}

// Roda todos os cenários e devolve uma tabela de datas
function simularCenarios(dados, p, gd, ajusteDias) {
  const r = acharRetomada(dados, p);
  if (r === -1) return null;
  const etc = dados.eto.map(e => p.kcIrrigado * e);
  const linhas = DESLOCAMENTOS.map(desloc => ({
    desloc,
    celulas: FATORES_LAMINA.map(fator => {
      const irr = irrigacaoDoCenario(dados.irrigacao, r, fator, desloc);
      const excesso = balancoGotejoDuasFracoes(dados.chuva, irr, etc, p.cad, p.fracaoMolhada);
      const res = preverFlorada(dados.datas, excesso, gd, p);
      return { fator, borda: res.borda, florada: res.borda ? null : somarDias(res.florada, ajusteDias) };
    })
  }));
  return { retomada: dados.datas[r], lamina: laminaTipica(dados.irrigacao, r), linhas };
}

// Tabela em HTML: diferença em dias em relação ao que você fez (100%, mesma data de volta)
function montarSimulacao(sim, floradaReal) {
  if (sim === null) {
    return `<p class="aviso">Não achei irrigação depois de 21/06 na planilha, então não dá para simular a volta da irrigação.</p>`;
  }
  const cab = FATORES_LAMINA.map(f => `<th>${Math.round(f * 100)}%</th>`).join('');
  const linhas = sim.linhas.map(l => {
    const rotulo = l.desloc === 0 ? 'Na data que você voltou'
                 : l.desloc < 0 ? `${-l.desloc} dias antes` : `${l.desloc} dias depois`;
    const tds = l.celulas.map(c => {
      const minha = l.desloc === 0 && c.fator === 1;
      if (c.borda) return `<td class="${minha ? 'minha' : ''}">sem florada até 31/10</td>`;
      const d = diasEntre(floradaReal, c.florada);
      const dif = d === 0 ? 'igual' : (d > 0 ? `+${d}` : `${d}`) + (Math.abs(d) === 1 ? ' dia' : ' dias');
      return `<td class="${minha ? 'minha' : ''}"><b>${formatarCurto(c.florada)}</b><br><span class="nota">${minha ? 'o que você fez' : dif}</span></td>`;
    }).join('');
    return `<tr><th>${rotulo}</th>${tds}</tr>`;
  }).join('');

  return `<div class="simulacao">
    <h3>E se a irrigação tivesse sido diferente?</h3>
    <p class="detalhe">Pela sua planilha, a irrigação voltou em <b>${formatarData(sim.retomada)}</b>,
       com lâmina típica de ${sim.lamina.toFixed(1).replace('.', ',')} mm por dia.
       Cada célula é a florada prevista se você tivesse mudado a quantidade de água (colunas) ou a data de voltar (linhas).</p>
    <div class="tabela-rolagem"><table class="tabela-sim">
      <thead><tr><th>Volta da irrigação</th>${cab}</tr></thead>
      <tbody>${linhas}</tbody>
    </table></div>
    <p class="nota">Colunas: porcentagem da água que você aplicou, no ano todo. Voltar antes repete a sua lâmina típica nos dias a mais.
       O modelo só libera a florada depois de 21/06; antes disso, irrigar mais não adianta a data.</p>
  </div>`;
}