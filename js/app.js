// app.js – cuida da tela (o cálculo fica no modelo.js)

// 1. Acha os elementos da página pelo id
const campoArquivo      = document.getElementById('arquivo');
const campoVariedade    = document.getElementById('variedade');
const campoCadValor     = document.getElementById('cad-valor');
const botaoPrever       = document.getElementById('botao-prever');
const areaResultado     = document.getElementById('resultado');
const conteudoResultado = document.getElementById('conteudo-resultado');
const campoIrrigacao    = document.getElementById('campo-irrigacao');
const arquivoIrrigacao  = document.getElementById('arquivo-irrigacao');

// Mostra o campo da planilha de irrigação só na opção "com registro"
function atualizarCampoIrrigacao() {
  const modo = document.querySelector('input[name="irrigacao"]:checked').value;
  campoIrrigacao.hidden = modo !== 'irrigado-registro';
}
document.querySelectorAll('input[name="irrigacao"]').forEach(r => r.addEventListener('change', atualizarCampoIrrigacao));
atualizarCampoIrrigacao();

// 2. Diz o que fazer quando clicarem no botão
botaoPrever.addEventListener('click', aoClicarPrever);

// Lê as escolhas da tela
function lerOpcoes() {
  const modo = document.querySelector('input[name="irrigacao"]:checked').value;
  const escolhaCad = document.querySelector('input[name="cad"]:checked').value;
  let cad = PARAMETROS_CONSENSO.cad;
  if (escolhaCad === 'propria') {
    cad = Number(campoCadValor.value);
    if (!Number.isFinite(cad) || cad < 10 || cad > 300) {
      throw new Error('informe a CAD da propriedade em mm, entre 10 e 300.');
    }
  }
  return {
    modo,                                              // 'sequeiro', 'irrigado-teorico' ou 'irrigado-registro'
    tipoFaixa: modo === 'sequeiro' ? 'sequeiro' : 'irrigado',
    cad, escolhaCad,
    variedade: AJUSTE_VARIEDADE[campoVariedade.value]
  };
}

async function aoClicarPrever() {
  const arquivo = campoArquivo.files[0];
  areaResultado.hidden = false;

  if (!arquivo) {
    conteudoResultado.innerHTML = '<p class="aviso">Escolha primeiro a planilha do clima.</p>';
    return;
  }

  try {
    const opcoes = lerOpcoes();
    const texto = await arquivo.text();
    const { dados, problemas } = lerCSV(texto);
    if (dados.datas.length === 0) throw new Error('nenhuma linha da planilha pôde ser lida.');
    if (opcoes.modo === 'irrigado-registro' && arquivoIrrigacao.files[0]) {
      const irr = lerIrrigacaoCSV(await arquivoIrrigacao.files[0].text());
      const fora = juntarIrrigacao(dados, irr.mapa);
      if (fora > 0) problemas.push(`${fora} dia(s) da irrigação fora do ano do clima`);
      if (irr.problemas.length > 0) problemas.push(`linhas da irrigação ${irr.problemas.slice(0, 5).join(', ')}`);
    }

    const r = calcularPrevisao(dados, opcoes);
    let html = montarResultado(r, opcoes);
    if (opcoes.modo === 'irrigado-registro' && r.situacao === 'prevista') {
      const p = { ...PARAMETROS_CONSENSO, cad: opcoes.cad };
      const gd = dados.tmax.map((t, i) => grausDiaOmetto(t, dados.tmin[i], p.tb, p.TB));
      html += montarSimulacao(simularCenarios(dados, p, gd, opcoes.variedade.dias), r.florada);
    }

    if (problemas.length > 0) {
      html += `<p class="aviso">Atenção: ${problemas.length} linha(s) com problema foram puladas
               (linhas ${problemas.slice(0, 5).join(', ')}${problemas.length > 5 ? '...' : ''}).</p>`;
    }
    conteudoResultado.innerHTML = html;
  } catch (erro) {
    conteudoResultado.innerHTML = `<p class="aviso">Não consegui calcular: ${erro.message}</p>`;
  }
}

// 3. Roda o motor e devolve um objeto com tudo o que a tela precisa
function calcularPrevisao(dados, opcoes) {
  verificarPeriodo(dados.datas);
  const p = { ...PARAMETROS_CONSENSO, cad: opcoes.cad };   // cópia dos parâmetros com a CAD escolhida
  const ano = dados.datas[0].slice(0, 4);

  const gd = dados.tmax.map((t, i) => grausDiaOmetto(t, dados.tmin[i], p.tb, p.TB));

  let excesso;
  if (opcoes.modo === 'sequeiro') {
    const etc = dados.eto.map(e => p.etcSequeiro * e);
    excesso = balancoThornthwaiteMather(dados.chuva, etc, p.cad);
  } else if (opcoes.modo === 'irrigado-registro') {
    if (!dados.irrigacao.some(v => v > 0)) {
           throw new Error('não achei lâminas de irrigação. Envie a planilha da irrigação ' +
                      'ou escolha "Irrigado, sem registro das lâminas".');
    }
    const etc = dados.eto.map(e => p.kcIrrigado * e);
    excesso = balancoGotejoDuasFracoes(dados.chuva, dados.irrigacao, etc, p.cad, p.fracaoMolhada);
  } else {
    // Irrigado sem registro: a água não falta depois da indução.
    // Marca excesso só no primeiro dia depois dos 90 dias de indução (regra do site, seção R48).
    excesso = dados.datas.map(() => 0);
    const iLib = dados.datas.indexOf(ano + '-' + p.inicio) + p.diasInducao;
    excesso[iLib] = 1;
  }

  const r = preverFlorada(dados.datas, excesso, gd, p);
  const ultimoDia = dados.datas[dados.datas.length - 1];

  // Água que caiu no dia da liberação (chuva e irrigação)
  let aguaLiberacao = null;
  if (r.liberacao !== null) {
    const i = dados.datas.indexOf(r.liberacao);
    aguaLiberacao = { chuva: dados.chuva[i], irrigacao: dados.irrigacao[i], teorica: opcoes.modo === 'irrigado-teorico' };
  }

  if (!r.borda) {
    const f = FAIXAS_PREVISAO[opcoes.tipoFaixa];
    const ajuste = opcoes.variedade.dias;
    const florada = somarDias(r.florada, ajuste);          // ajuste da variedade (0 nas laranjas)
    return {
      situacao: 'prevista', liberacao: r.liberacao, floradaModelo: r.florada, florada, ajuste, aguaLiberacao,
      referencia: ano + '-' + DATA_REFERENCIA[opcoes.tipoFaixa].dia,
      provavel: [somarDias(florada, -f.provavel[0]), somarDias(florada, f.provavel[1])],
      ampla:    [somarDias(florada, -f.ampla[0]),    somarDias(florada, f.ampla[1])]
    };
  }
    const dadosCompletos = r.liberacao === null ? ultimoDia >= ano + '-10-31' : ultimoDia >= ano + '-12-31';
  if (dadosCompletos) {
    return { situacao: 'borda', liberacao: r.liberacao, florada: r.florada, aguaLiberacao };
  }
  if (r.liberacao === null) {
    return { situacao: 'sem-liberacao', ultimoDia };
  }
  const iLib = dados.datas.indexOf(r.liberacao);
  let soma = 0;
  for (let i = iLib + p.defasagem; i < gd.length; i++) soma += gd[i];
  return { situacao: 'somando', liberacao: r.liberacao, aguaLiberacao, ultimoDia, soma: Math.round(soma), meta: p.somaGD };
}

// 4. Transforma o objeto em HTML para a tela
const NOME_MODO = {
  'sequeiro': 'sequeiro',
  'irrigado-teorico': 'irrigado, sem registro das lâminas',
  'irrigado-registro': 'irrigado, com registro das lâminas'
};

function montarResultado(r, opcoes) {
    const textoCad = opcoes.modo === 'irrigado-teorico'
    ? 'CAD: não entra nesta opção (a água não falta)'
    : `CAD: ${opcoes.cad} mm (${opcoes.escolhaCad === 'propria' ? 'da propriedade' : 'do modelo'})`;
  const dadosUsados = `<p class="nota">Variedade: ${opcoes.variedade.nome} · Pomar: ${NOME_MODO[opcoes.modo]} · ${textoCad}</p>`;

  if (r.situacao === 'sem-liberacao') {
    return `<p>Até <b>${formatarData(r.ultimoDia)}</b> ainda não houve a chuva (ou irrigação) que libera a florada.</p>
            <p class="detalhe">A indução termina em 21/06. Depois disso, a liberação vem no primeiro dia com excesso de água no solo.</p>
            ${dadosUsados}`;
  }

  const textoAgua = `<p class="detalhe">Liberação da florada em <b>${formatarData(r.liberacao)}</b>
                     (${descreverAgua(r.aguaLiberacao)}).</p>`;

  if (r.situacao === 'somando') {
    const pct = Math.min(100, Math.round(100 * r.soma / r.meta));
    return `${textoAgua}
            <p>Até <b>${formatarData(r.ultimoDia)}</b>, a soma térmica está em <b>${r.soma} de ${r.meta} graus-dia</b>.</p>
            <div class="progresso"><div class="progresso-feito" style="width:${pct}%"></div></div>
            <p class="detalhe">Carregue a planilha de novo com mais dias para ver a data prevista.</p>
            ${dadosUsados}`;
  }

  if (r.situacao === 'borda') {
    return `${r.liberacao ? textoAgua : ''}
                        <p>${r.liberacao ? 'O modelo não chegou à florada dentro do ano.' : 'Até 31/10 não houve chuva (ou irrigação) que liberasse a florada.'}</p>s
            <p class="detalhe">Pela regra do protocolo, a data prevista fica em <b>${formatarData(r.florada)}</b> (data de borda). Use com cuidado.</p>
            ${dadosUsados}`;
  }

  // situacao === 'prevista'
  let html = `<p class="rotulo">Florada prevista (plena florada)</p>
              <p class="data-grande">${formatarData(r.florada)}</p>
              ${montarLinhaDoTempo(r)}
              <ul class="legenda">
                <li><span class="cor cor-provavel"></span>Provável (5 em cada 10 floradas): ${formatarCurto(r.provavel[0])} a ${formatarCurto(r.provavel[1])}</li>
                <li><span class="cor cor-ampla"></span>Ampla (8 em cada 10 floradas): ${formatarCurto(r.ampla[0])} a ${formatarCurto(r.ampla[1])}</li>
                <li><span class="cor cor-referencia"></span>Data de referência, sem modelo: ${formatarCurto(r.referencia)}</li>
              </ul>
              ${textoAgua}`;
  if (r.ajuste !== 0) {
    html += `<p class="detalhe">Ajuste da ${opcoes.variedade.nome}: +${r.ajuste} dias sobre a data do modelo
             (${formatarCurto(r.floradaModelo)}).${opcoes.variedade.aviso ? ' ' + opcoes.variedade.aviso : ''}</p>`;
  }
  html += montarComparacao(r, opcoes.tipoFaixa);
  if (opcoes.modo === 'sequeiro') {
    html += `<p class="detalhe">No sequeiro, o modelo costuma prever um pouco tarde: a florada tende a vir antes da data prevista.</p>`;
  }
  return html + dadosUsados;
}

// Compara a previsão com a data de referência
function montarComparacao(r, tipo) {
  const dif = diasEntre(r.referencia, r.florada);    // positivo: previsão depois da referência
  const n = Math.abs(dif);
  const txt = n === 1 ? '1 dia' : n + ' dias';
  let posicao;
  if (dif === 0) posicao = 'cai no mesmo dia da';
  else if (dif > 0) posicao = `fica ${txt} depois da`;
  else posicao = `fica ${txt} antes da`;

  let explicacao;
  if (tipo === 'irrigado') {
    explicacao = 'Em pomar irrigado, o modelo acerta a época média, mas acompanha pouco a diferença entre safras. ' +
                 'Na maioria dos anos, a previsão fica perto da data de referência, e as duas erram parecido.';
  } else {
    explicacao = 'No sequeiro, a chuva muda de ano para ano e o modelo acompanha essa mudança. ' +
                 'É aqui que ele mais se afasta da data de referência e onde mais ajuda.';
  }
  return `<div class="comparacao">
            <p>A previsão ${posicao} data de referência (<b>${formatarCurto(r.referencia)}</b>, ${DATA_REFERENCIA[tipo].texto}).</p>
            <p class="detalhe">${explicacao}</p>
          </div>`;
}

// Barra com as duas faixas, um traço na data prevista e outro na data de referência
function montarLinhaDoTempo(r) {
  const primeiro = r.referencia < r.ampla[0] ? r.referencia : r.ampla[0];
  const ultimo   = r.referencia > r.ampla[1] ? r.referencia : r.ampla[1];
  const inicio = somarDias(primeiro, -5);
  const total  = diasEntre(inicio, somarDias(ultimo, 5));
  const pos = iso => (100 * diasEntre(inicio, iso) / total).toFixed(1) + '%';
  const larg = (a, b) => (100 * diasEntre(a, b) / total).toFixed(1) + '%';

  return `<div class="linha-tempo">
            <div class="faixa faixa-ampla"    style="left:${pos(r.ampla[0])};    width:${larg(r.ampla[0], r.ampla[1])}"></div>
            <div class="faixa faixa-provavel" style="left:${pos(r.provavel[0])}; width:${larg(r.provavel[0], r.provavel[1])}"></div>
            <div class="marcador marcador-referencia" style="left:${pos(r.referencia)}"></div>
            <div class="marcador" style="left:${pos(r.florada)}"></div>
          </div>`;
}

function descreverAgua(a) {
  if (a.teorica) return 'irrigação sem registro: considera-se que a água não falta depois da indução';
  const partes = [];
  if (a.chuva > 0) partes.push(a.chuva.toFixed(1).replace('.', ',') + ' mm de chuva');
  if (a.irrigacao > 0) partes.push(a.irrigacao.toFixed(1).replace('.', ',') + ' mm de irrigação');
  return partes.length > 0 ? partes.join(' e ') : 'água acumulada no solo';
}

// 5. Confere se a planilha serve para o modelo
function verificarPeriodo(datas) {
  const ano = datas[0].slice(0, 4);
  if (datas[0] !== ano + '-01-01') {
    throw new Error('a planilha tem que começar em 01/01, porque o balanço hídrico começa com o solo cheio nesse dia. ' +
                    'A sua começa em ' + formatarData(datas[0]) + '.');
  }
  for (let i = 1; i < datas.length; i++) {
    if (somarDias(datas[i - 1], 1) !== datas[i]) {
      throw new Error('falta dia na planilha: depois de ' + formatarData(datas[i - 1]) +
                      ' vem ' + formatarData(datas[i]) + '.');
    }
  }
  if (datas[datas.length - 1] < ano + '-06-21') {
    throw new Error('a planilha precisa ir pelo menos até 21/06, o fim da indução.');
  }
}

// 6. Funções de data (sempre no formato 'AAAA-MM-DD', em UTC)
function somarDias(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function diasEntre(a, b) {
  return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
}

function formatarData(iso) {           // '2012-06-21' → '21/06/2012'
  const [ano, mes, dia] = iso.split('-');
  return dia + '/' + mes + '/' + ano;
}

function formatarCurto(iso) {          // '2012-06-21' → '21/06'
  const [, mes, dia] = iso.split('-');
  return dia + '/' + mes;
}