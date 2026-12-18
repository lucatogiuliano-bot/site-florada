// app.js – cuida da tela (o cálculo fica no modelo.js)

// 1. Acha os elementos da página pelo id
const campoMunicipio    = document.getElementById('municipio');
const listaMunicipios   = document.getElementById('lista-municipios');
const infoMunicipio     = document.getElementById('info-municipio');
const campoAno          = document.getElementById('ano');
const blocoAno          = document.getElementById('campo-ano');
const blocoArquivo      = document.getElementById('campo-arquivo');
const campoArquivo      = document.getElementById('arquivo');
const campoVariedade    = document.getElementById('variedade');
const campoCadValor     = document.getElementById('cad-valor');
const textoCadMunicipio = document.getElementById('texto-cad-municipio');
const botaoPrever       = document.getElementById('botao-prever');
const areaResultado     = document.getElementById('resultado');
const conteudoResultado = document.getElementById('conteudo-resultado');
const campoIrrigacao    = document.getElementById('campo-irrigacao');
const arquivoIrrigacao  = document.getElementById('arquivo-irrigacao');

let municipioEscolhido = null;   // { codigo, m } ou null

const valorMarcado = nome => document.querySelector(`input[name="${nome}"]:checked`).value;

// 2. Preparação da tela
// Anos: do mais recente ao mais antigo
for (let a = ULTIMO_ANO_XAVIER; a >= PRIMEIRO_ANO_HISTORICO; a--) campoAno.add(new Option(a, a));

// Lista de municípios para a busca
carregarMunicipios().then(lista => {
  const rotulos = Object.values(lista).map(rotuloMunicipio).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  listaMunicipios.innerHTML = rotulos.map(r => `<option value="${r}">`).join('');
}).catch(erro => {
  infoMunicipio.hidden = false;
  infoMunicipio.innerHTML = `<p class="aviso">Não consegui carregar a lista de municípios: ${erro.message}</p>`;
});

campoMunicipio.addEventListener('input', aoEscolherMunicipio);
campoMunicipio.addEventListener('change', aoEscolherMunicipio);

function aoEscolherMunicipio() {
  const codigo = ROTULO_PARA_CODIGO.get(campoMunicipio.value.trim());
  municipioEscolhido = codigo ? { codigo, m: MUNICIPIOS[codigo] } : null;
  mostrarMunicipio();
}

function mostrarMunicipio() {
  if (!municipioEscolhido) {
    infoMunicipio.hidden = true;
    textoCadMunicipio.textContent = 'Escolha o município para ver a CAD do solo.';
    return;
  }
  const { m } = municipioEscolhido;
  const selo = m.cint
    ? `<span class="etiqueta">Cinturão citrícola · região de ${REGIOES_CINTURAO[m.cint]} (Fundecitrus)</span>`
    : `<span class="etiqueta neutra">Fora do cinturão citrícola do Fundecitrus</span>`;
  const cad = m.solo && m.solo.cad40;
  const normal = (doy, bordas) => doy ? formatarCurto(diaDoAnoParaData(2001, doy)) +
    (bordas ? ` (${bordas} ${bordas === 1 ? 'ano' : 'anos'} sem florada até 31/12)` : '') : 'sem data';
  infoMunicipio.hidden = false;
  infoMunicipio.innerHTML = `
    ${selo}
    <p><b>Solo dominante:</b> ${descreverSolo(m.solo)}</p>
    <p><b>Água no solo:</b> ${cad ? `${String(m.solo.ad).replace('.', ',')} mm por cm de solo; com raízes até 40 cm, CAD de <b>${cad} mm</b>.`
                                  : 'sem valor para este solo; o site usa a CAD do modelo (100 mm).'}</p>
    ${textoIrrigacao(m)}
    <p><b>Ano normal (1996–2025):</b> irrigado ${normal(m.i_normal, 0)}; sequeiro ${normal(m.s_normal, m.s_bordas)}${textoSequeiroChuvas(m)}.</p>
    ${textoDiferencaSequeiro(m)}
    <p class="nota">Solo: mapa de solos do IBGE (BDiA). Água disponível: Araújo Filho et al. (2022). Ano normal: mediana das floradas do modelo com o clima do Xavier.${m.cint ? ' Área irrigada: Fundecitrus, Inventário de árvores 2026, por região (o Fundecitrus não publica por município; a área sem informação conta como não irrigada).' : ''}</p>`;
  textoCadMunicipio.textContent = cad
    ? `${cad} mm: ${capitalizar(m.solo.ordem)} ${capitalizar(m.solo.subordem)}, raízes até 40 cm.`
    : 'Sem valor para o solo deste município; o site usa 100 mm.';
}

// Quanto da laranja da região é irrigada e qual previsão vale para a maioria dos pomares
function textoIrrigacao(m) {
  const irr = irrigacaoDaRegiao(m.cint);
  if (!irr) return '';
  const maioria = irr.pct >= 50
    ? 'Aqui, a maioria dos pomares é irrigada: para eles, vale a previsão do <b>irrigado</b>.'
    : 'Aqui, a maioria dos pomares é de sequeiro: para eles, vale a previsão do <b>sequeiro</b>.';
  return `<p><b>Pomares irrigados:</b> na região de ${irr.regiao}, <b>${irr.pct}%</b> da área de laranja é irrigada ` +
         `(${milHectares(irr.irrigada)} de ${milHectares(irr.total)} hectares). ${maioria}</p>`;
}

// Ano normal do sequeiro pelas primeiras chuvas (R57), quando existe para o município
// Faixa do ano normal do sequeiro (8 em cada 10 anos), quando existe
function textoSequeiroChuvas(m) {
  const d = doy => formatarCurto(diaDoAnoParaData(2001, doy));
  return m.s_p10 && m.s_p90 ? ` (8 em cada 10 anos entre ${d(m.s_p10)} e ${d(m.s_p90)})` : '';
}

// Por que o sequeiro fica tão depois do irrigado neste município
function textoDiferencaSequeiro(m) {
  if (!m.i_normal || !m.s_normal) return '';
  const dif = m.s_normal - m.i_normal;
  const sCons = m.s_normal_cons ?? m.s_normal;
  const seco = sCons - m.i_normal >= DIAS_INVERNO_SECO;   // inverno seco: o solo só enche na primavera
  if (dif < 15 && !seco) return '';
  const hibrido = m.s_normal_cons !== undefined;   // ano normal já pela regra das primeiras chuvas (cinturão)
  const texto = seco && hibrido
    ? `Aqui o inverno costuma ser seco. Em pomar de sequeiro, a laranjeira floresce com as primeiras chuvas depois da seca (pelo menos 20 mm em 5 dias, como mostraram Soares-Colletti, Alvares e Sentelhas, 2016, para os pomares de São Paulo), e o ano normal do sequeiro foi calculado assim`
    : seco
    ? `Aqui o inverno costuma ser seco, e no sequeiro a florada depende da volta da chuva, que costuma vir só na primavera (a planta pode florir com as primeiras chuvas, antes de o solo encher)`
    : `No sequeiro, a florada espera a chuva encher o solo depois do inverno`;
  return `<p class="detalhe">${texto}; por isso o sequeiro fica ${dif} dias depois do irrigado. ` +
         `No irrigado, a água não falta e a florada é liberada logo depois da indução, em 21/06.</p>`;
}

// Mostra o ano ou a planilha, conforme a fonte do clima
function atualizarFonte() {
  const fonte = valorMarcado('fonte');
  blocoAno.hidden = fonte !== 'municipio';
  blocoArquivo.hidden = fonte !== 'planilha';
}
document.querySelectorAll('input[name="fonte"]').forEach(r => r.addEventListener('change', atualizarFonte));
atualizarFonte();

// Mostra o campo da planilha de irrigação só na opção "com registro"
function atualizarCampoIrrigacao() {
  campoIrrigacao.hidden = valorMarcado('irrigacao') !== 'irrigado-registro';
}
document.querySelectorAll('input[name="irrigacao"]').forEach(r => r.addEventListener('change', atualizarCampoIrrigacao));
atualizarCampoIrrigacao();

botaoPrever.addEventListener('click', aoClicarPrever);

// Planilhas do produtor: lê assim que ele escolhe o arquivo e mostra a prévia
async function aoEscolherPlanilha(tipo, campo, caixa) {
  const arquivo = campo.files[0];
  PLANILHA[tipo] = null;
  if (!arquivo) { caixa.innerHTML = ''; return; }
  caixa.innerHTML = '<p class="detalhe">Lendo a planilha…</p>';
  try {
    await prepararPlanilha(arquivo, tipo);
    caixa.innerHTML = montarPrevia(tipo);
  } catch (erro) {
    PLANILHA[tipo] = null;
    caixa.innerHTML = `<p class="aviso">Não consegui ler a planilha: ${erro.message}</p>`;
  }
}
const previaClima = document.getElementById('previa-clima');
const previaIrrigacao = document.getElementById('previa-irrigacao');
campoArquivo.addEventListener('change', () => aoEscolherPlanilha('clima', campoArquivo, previaClima));
arquivoIrrigacao.addEventListener('change', () => aoEscolherPlanilha('irrigacao', arquivoIrrigacao, previaIrrigacao));

// Trocas feitas pelo produtor na prévia (coluna, unidade, área) e o botão de baixar
document.addEventListener('change', evento => {
  const alvo = evento.target;
  if (alvo.classList.contains('troca-coluna')) {
    const tipo = alvo.dataset.tipo;
    const caixa = tipo === 'clima' ? previaClima : previaIrrigacao;
    try { trocarColuna(tipo, alvo.dataset.var, alvo.value); caixa.innerHTML = montarPrevia(tipo); }
    catch (erro) { caixa.insertAdjacentHTML('beforeend', `<p class="aviso">${erro.message}</p>`); }
  } else if (alvo.id === 'unidade-irrigacao') {
    PLANILHA.irrigacao.unidadeIrrigacao = alvo.value;
    document.getElementById('campo-area').hidden = alvo.value !== 'm3';
  } else if (alvo.id === 'area-irrigada') {
    PLANILHA.irrigacao.areaHa = Number(alvo.value);
  }
});
document.addEventListener('click', evento => {
  if (evento.target.id !== 'baixar-convertida') return;
  evento.preventDefault();
  try {
    const seletorAno = document.getElementById('ano-planilha');
    const ano = seletorAno ? seletorAno.value : anosDaPlanilha()[0];
    const lat = municipioEscolhido ? municipioEscolhido.m.lat : null;
    const { dados } = dadosDoAno(PLANILHA.clima.juntado, ano, lat, true);
    const blob = new Blob(['\uFEFF' + csvConvertido(dados)], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob); link.download = `clima_${ano}_formato_site.csv`; link.click();
  } catch (erro) { previaClima.insertAdjacentHTML('beforeend', `<p class="aviso">${erro.message}</p>`); }
});

// 3. Lê as escolhas da tela
function lerOpcoes() {
  const modo = valorMarcado('irrigacao');
  const escolhaCad = valorMarcado('cad');
  const fonte = valorMarcado('fonte');
  let cad = PARAMETROS_CONSENSO.cad;
  let avisoCad = '';
  if (escolhaCad === 'propria') {
    cad = Number(campoCadValor.value);
    if (!Number.isFinite(cad) || cad < 10 || cad > 300) {
      throw new Error('informe a CAD da propriedade em mm, entre 10 e 300.');
    }
  } else if (escolhaCad === 'municipio') {
    if (!municipioEscolhido) throw new Error('escolha o município para usar a CAD do solo dele, ou escolha outra CAD.');
    const cadSolo = municipioEscolhido.m.solo && municipioEscolhido.m.solo.cad40;
    if (cadSolo) cad = cadSolo;
    else avisoCad = 'Este município não tem CAD do solo; usei a CAD do modelo (100 mm).';
  }
  if (fonte === 'municipio' && !municipioEscolhido) throw new Error('escolha o município na lista.');
  return {
    modo,                                              // 'sequeiro', 'irrigado-teorico' ou 'irrigado-registro'
    tipoFaixa: modo === 'sequeiro' ? 'sequeiro' : 'irrigado',
    cad, escolhaCad, avisoCad, fonte,
    ano: Number(campoAno.value),
    municipio: municipioEscolhido,
    variedade: AJUSTE_VARIEDADE[campoVariedade.value],
    observada: document.getElementById('florada-observada').value || null   // 'AAAA-MM-DD' ou null
  };
}

// 4. Clique no botão
async function aoClicarPrever() {
  areaResultado.hidden = false;
  conteudoResultado.innerHTML = '<p class="detalhe">Calculando…</p>';
  try {
    const opcoes = lerOpcoes();
    let dados = null, r, problemas = [], avisosLeitura = [];

    if (opcoes.fonte === 'planilha') {
      if (!PLANILHA.clima) throw new Error('escolha a planilha do clima e confira a prévia.');
      const seletorAno = document.getElementById('ano-planilha');
      const ano = seletorAno ? seletorAno.value : anosDaPlanilha()[0];
      const lat = opcoes.municipio ? opcoes.municipio.m.lat : null;
      const lido = dadosDoAno(PLANILHA.clima.juntado, ano, lat, true);
      dados = lido.dados; avisosLeitura = lido.avisos;
      if (dados.datas.length === 0) throw new Error('nenhuma linha da planilha pôde ser lida.');
      opcoes.origemClima = 'sua planilha';
    } else {
      const { codigo, m } = opcoes.municipio;
      if (m.cint && opcoes.ano >= PRIMEIRO_ANO_CLIMA_CINTURAO) {
        dados = await carregarClimaCinturao(codigo, opcoes.ano);
        opcoes.origemClima = 'Xavier et al. (2022), diário';
      } else if (opcoes.modo === 'irrigado-registro' || opcoes.escolhaCad === 'propria') {
        throw new Error(m.cint
          ? `o clima diário do cinturão começa em ${PRIMEIRO_ANO_CLIMA_CINTURAO}. Para ${opcoes.ano}, use a CAD do município ou a do modelo, ou envie a sua planilha do clima.`
          : 'fora do cinturão, o recálculo com a sua CAD ou com as suas lâminas vai usar o clima da NASA POWER, que entra na próxima versão do site. Por enquanto, use a CAD do município ou a do modelo, ou envie a sua planilha do clima.');
      } else {
        r = await previsaoDoHistorico(opcoes);
        opcoes.origemClima = 'histórico do município (modelo com o clima do Xavier)';
      }
    }

    if (dados) {
      if (opcoes.modo === 'irrigado-registro' && PLANILHA.irrigacao) {
        const fora = juntarIrrigacao(dados, irrigacaoConvertida());
        if (fora > 0) avisosLeitura.push(`${fora} dia(s) da irrigação fora do ano do clima`);
      }
      r = calcularPrevisao(dados, opcoes);
    }

    let html = montarResultado(r, opcoes);
    // Explicação com os dados do produtor (planilha do clima ou registro da irrigação) e comparação com a florada observada
    const dadosProprios = dados && (opcoes.fonte === 'planilha' || opcoes.modo === 'irrigado-registro');
    html += dadosProprios
      ? await montarExplicacao(dados, opcoes, r, opcoes.observada)
      : montarComparacaoObservada(null, opcoes, r, opcoes.observada);
    if (dados && opcoes.modo === 'irrigado-registro' && r.situacao === 'prevista') {
      const p = { ...PARAMETROS_CONSENSO, cad: opcoes.cad };
      const gd = dados.tmax.map((t, i) => grausDiaOmetto(t, dados.tmin[i], p.tb, p.TB));
      html += montarSimulacao(simularCenarios(dados, p, gd, opcoes.variedade.dias), r.florada);
    }
    if (avisosLeitura.length > 0) {
      html += `<p class="nota"><b>Observações da leitura da planilha:</b> ${avisosLeitura.join('; ')}.</p>`;
    }
    if (problemas.length > 0) {
      html += `<p class="aviso">Atenção: ${problemas.length} problema(s) na leitura: ${problemas.slice(0, 5).join('; ')}.</p>`;
    }
    conteudoResultado.innerHTML = html;
  } catch (erro) {
    conteudoResultado.innerHTML = `<p class="aviso">Não consegui calcular: ${erro.message}</p>`;
  }
}

// 5. Data de referência: ano normal do município ou, sem município, a mediana da calibração
function referenciaPara(opcoes, ano) {
  const mun = opcoes.municipio;
  if (mun) {
    const m = mun.m;
    let doy;
    if (opcoes.tipoFaixa === 'irrigado') doy = m.i_normal;
    else doy = opcoes.escolhaCad === 'modelo' ? m.s100_normal : m.s_normal;
    if (doy) {
      return { data: ano + diaDoAnoParaData(2001, doy).slice(4),   // dia e mês de um ano sem 29/02
               rotulo: `Ano normal em ${m.n}`,
               texto: `ano normal em ${m.n}: mediana das floradas de 1996 a 2025 calculadas pelo modelo${
                 opcoes.tipoFaixa === 'sequeiro' && m.s_normal_cons !== undefined ? ', com a regra das primeiras chuvas nos invernos secos' : ''}` };
    }
  }
  const ref = DATA_REFERENCIA[opcoes.tipoFaixa];
  return { data: ano + '-' + ref.dia, rotulo: 'Data de referência, sem modelo', texto: ref.texto };
}

// Junta faixas, ajuste da variedade e referência numa previsão pronta
function resultadoPrevisto(floradaModelo, liberacao, aguaLiberacao, opcoes, ano, faixa) {
  const f = faixa || FAIXAS_PREVISAO[opcoes.tipoFaixa];
  const ajuste = opcoes.variedade.dias;
  const florada = somarDias(floradaModelo, ajuste);          // ajuste da variedade (0 nas laranjas)
  return {
    situacao: 'prevista', liberacao, floradaModelo, florada, ajuste, aguaLiberacao,
    referencia: referenciaPara(opcoes, ano),
    provavel: [somarDias(florada, -f.provavel[0]), somarDias(florada, f.provavel[1])],
    ampla:    [somarDias(florada, -f.ampla[0]),    somarDias(florada, f.ampla[1])]
  };
}

// 6. Florada tirada do histórico pronto do município (sem recalcular)
async function previsaoDoHistorico(opcoes) {
  const { codigo, m } = opcoes.municipio;
  const h = await carregarHistorico(m.uf);
  const serie = h.municipios[codigo];
  let versao = 'i';
  if (opcoes.modo === 'sequeiro') {
    versao = (opcoes.escolhaCad === 'municipio' && m.solo && m.solo.cad40) ? 's' : 's100';
  }
  const i = opcoes.ano - PRIMEIRO_ANO_HISTORICO;
  const ano = String(opcoes.ano);
  if (serie[versao + 'b'].includes(i)) {
    return { situacao: 'borda', liberacao: null, florada: ano + '-10-31', doHistorico: true };
  }
  // Sequeiro em inverno seco: o histórico de SP e MG já traz a florada pelas primeiras chuvas (listas sh e s100h)
  const hibrido = versao !== 'i' && Array.isArray(serie[versao + 'h']);
  const porChuvas = hibrido && serie[versao + 'h'].includes(i);
  const r = resultadoPrevisto(diaDoAnoParaData(ano, serie[versao][i]), null, null, opcoes, ano,
                              porChuvas ? FAIXA_PRIMEIRAS_CHUVAS : undefined);
  r.doHistorico = true;
  r.historicoHibrido = hibrido;
  if (porChuvas) {
    r.porChuvas = true;
    // data mais tarde esperada: quando a chuva voltou a encher o solo (lista sc ou s100c)
    const semSoloCheio = serie[versao + 'cb'].includes(i);
    r.limite = semSoloCheio ? null
      : { liberacao: null, florada: somarDias(diaDoAnoParaData(ano, serie[versao + 'c'][i]), opcoes.variedade.dias) };
  }
  return r;
}

// 7. Roda o motor e devolve um objeto com tudo o que a tela precisa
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

  // Sequeiro: estimativa pelas primeiras chuvas (protocolo R57), usada só quando o inverno é seco
  let estimativaChuvas = null;
  if (opcoes.modo === 'sequeiro') {
    const iChuva = liberacaoPrimeirasChuvas(dados.datas, dados.chuva);
    if (iChuva !== null) {
      let soma = 0, iFlor = null;
      for (let i = iChuva + p.defasagem; i < gd.length; i++) { soma += gd[i]; if (soma >= p.somaGD) { iFlor = i; break; } }
      const chuva5 = dados.chuva.slice(iChuva - 4, iChuva + 1).reduce((s, v) => s + v, 0);
      estimativaChuvas = { liberacao: dados.datas[iChuva], floradaModelo: iFlor !== null ? dados.datas[iFlor] : null, chuva5,
                           agua: { chuva: dados.chuva[iChuva], irrigacao: 0, chuva5 } };
    }
  }

  // Água que caiu no dia da liberação (chuva e irrigação)
  let aguaLiberacao = null;
  if (r.liberacao !== null) {
    const i = dados.datas.indexOf(r.liberacao);
    aguaLiberacao = { chuva: dados.chuva[i], irrigacao: dados.irrigacao[i], teorica: opcoes.modo === 'irrigado-teorico' };
  }

  // Inverno seco no sequeiro: o solo só encheu 45 dias ou mais depois de 21/06 (ou não encheu). A previsão passa a ser
  // a das primeiras chuvas, e a data do solo cheio fica como o limite mais tarde.
  const est = estimativaChuvas;
  const seco = opcoes.modo === 'sequeiro' && (r.liberacao === null || diasEntre(ano + '-06-21', r.liberacao) >= DIAS_INVERNO_SECO);
  if (seco && est && est.floradaModelo && (r.borda || est.floradaModelo < r.florada)) {
    const res = resultadoPrevisto(est.floradaModelo, est.liberacao, est.agua, opcoes, ano, FAIXA_PRIMEIRAS_CHUVAS);
    res.porChuvas = true; res.chuva5 = est.chuva5;
    res.limite = r.borda ? null : { liberacao: r.liberacao, florada: somarDias(r.florada, opcoes.variedade.dias) };
    return res;
  }
  if (!r.borda) return resultadoPrevisto(r.florada, r.liberacao, aguaLiberacao, opcoes, ano);
  if (ultimoDia >= ano + '-12-31') {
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

// 8. Transforma o objeto em HTML para a tela
const NOME_MODO = {
  'sequeiro': 'sequeiro',
  'irrigado-teorico': 'irrigado, sem registro das lâminas',
  'irrigado-registro': 'irrigado, com registro das lâminas'
};
const NOME_CAD = { municipio: 'do solo do município', modelo: 'do modelo', propria: 'da propriedade' };

function montarResultado(r, opcoes) {
  const textoCad = opcoes.modo === 'irrigado-teorico'
    ? 'CAD: não entra nesta opção (a água não falta)'
    : `CAD: ${opcoes.cad} mm (${NOME_CAD[opcoes.escolhaCad]})`;
  const lugar = opcoes.municipio ? `${rotuloMunicipio(opcoes.municipio.m)} · ` : '';
  const anoTexto = opcoes.fonte === 'municipio' ? `Ano: ${opcoes.ano} · ` : '';
  const dadosUsados = `<p class="nota">${lugar}${anoTexto}Variedade: ${opcoes.variedade.nome} · Pomar: ${NOME_MODO[opcoes.modo]} · ${textoCad} · Clima: ${opcoes.origemClima}</p>` +
                      (opcoes.avisoCad ? `<p class="aviso">${opcoes.avisoCad}</p>` : '');

  if (r.situacao === 'sem-liberacao') {
    return `<p>Até <b>${formatarData(r.ultimoDia)}</b> ainda não houve a chuva (ou irrigação) que libera a florada.</p>
            <p class="detalhe">A indução termina em 21/06. Depois disso, a liberação vem no primeiro dia com excesso de água no solo.</p>
            ${dadosUsados}`;
  }

  const textoAgua = r.liberacao
    ? `<p class="detalhe">Liberação da florada em <b>${formatarData(r.liberacao)}</b> (${descreverAgua(r.aguaLiberacao)}).</p>`
    : (r.doHistorico ? `<p class="detalhe">Data tirada do histórico do município, calculado com o mesmo modelo. O histórico guarda só a data da florada, sem o dia da liberação.</p>` : '');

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
            <p>${r.liberacao ? 'O modelo não chegou à florada dentro do ano.' : 'Até 31/12 não houve chuva (ou irrigação) que liberasse a florada.'}</p>
            <p class="detalhe">Nesses casos o site marca a data de 31/10 (<b>${formatarData(r.florada)}</b>) só como referência. É um ano em que o modelo não consegue prever a florada; use com cuidado.</p>
            ${dadosUsados}`;
  }

  // situacao === 'prevista'
  const seco = sequeiroInvernoSeco(r, opcoes);
  const destaque = seco
    ? destaqueInvernoSeco(r, opcoes)
    : `<p class="rotulo">Florada prevista (plena florada)</p>
       <p class="data-grande">${formatarData(r.florada)}</p>`;
  let html = `${destaque}
              ${montarLinhaDoTempo(r)}
              <ul class="legenda">
                <li><span class="cor cor-provavel"></span>Provável (5 em cada 10 floradas): ${formatarCurto(r.provavel[0])} a ${formatarCurto(r.provavel[1])}</li>
                <li><span class="cor cor-ampla"></span>Ampla (8 em cada 10 floradas): ${formatarCurto(r.ampla[0])} a ${formatarCurto(r.ampla[1])}</li>
                <li><span class="cor cor-referencia"></span>${r.referencia.rotulo}: ${formatarCurto(r.referencia.data)}</li>
              </ul>
              ${textoAgua}`;
  if (r.ajuste !== 0) {
    html += `<p class="detalhe">Ajuste da ${opcoes.variedade.nome}: +${r.ajuste} dias sobre a data do modelo
             (${formatarCurto(r.floradaModelo)}).${opcoes.variedade.aviso ? ' ' + opcoes.variedade.aviso : ''}</p>`;
  }
  if (!seco || r.porChuvas) html += montarComparacao(r, opcoes);
  if (opcoes.modo === 'sequeiro' && !seco) {
    html += `<p class="detalhe">No sequeiro, o modelo costuma prever um pouco tarde: a florada tende a vir antes da data prevista.</p>`;
  }
  html += avisoIrrigacaoRegiao(opcoes);
  html += AVISO_VARIAS_FLORADAS;
  return html + dadosUsados;
}

// Um pomar tem várias floradas numa safra; o site prevê a principal (o pico)
const AVISO_VARIAS_FLORADAS = `<div class="aviso-floradas">
  <p><b>Uma safra, várias floradas.</b> O pomar de citros não floresce uma vez só: ao longo da safra vêm várias floradas, puxadas por chuva, irrigação ou calor. A data acima é a da <b>florada principal</b>, quando o maior número de flores está aberto, mais ou menos no meio de todas as floradas do ano. Floradas menores podem vir antes ou depois dela.</p>
</div>`;

// Sequeiro em inverno seco (protocolo R45.4): o modelo libera só quando a chuva volta a encher o solo,
// mas a planta costuma florir antes, com as primeiras chuvas de agosto e setembro. Fora do domínio validado.
// Critério: liberação 45 dias ou mais depois de 21/06 neste ano, ou, sem a data da liberação,
// ano normal do sequeiro 45 dias ou mais depois do irrigado no município.
const DIAS_INVERNO_SECO = 45;
// Faixa da previsão pelas primeiras chuvas: erros nas 41 floradas de sequeiro acompanhadas (dias antes, dias depois)
const FAIXA_PRIMEIRAS_CHUVAS = { provavel: [14, 6], ampla: [25, 12] };
function sequeiroInvernoSeco(r, opcoes) {
  if (opcoes.tipoFaixa !== 'sequeiro') return false;
  if (r.porChuvas) return true;
  if (r.historicoHibrido) return false;   // histórico com a regra das primeiras chuvas: este ano não precisou dela
  if (r.liberacao) return diasEntre(r.liberacao.slice(0, 4) + '-06-21', r.liberacao) >= DIAS_INVERNO_SECO;
  const m = opcoes.municipio && opcoes.municipio.m;
  const sCons = m && (m.s_normal_cons ?? m.s_normal);
  return !!(m && m.i_normal && sCons && sCons - m.i_normal >= DIAS_INVERNO_SECO);
}

// Sequeiro com inverno seco: estimativa pelas primeiras chuvas (R57) como destaque e a data do consenso como limite mais tarde
function destaqueInvernoSeco(r, opcoes) {
  if (r.porChuvas) {
    const limite = r.limite
      ? ` Se a florada esperar o solo encher${r.limite.liberacao ? `, o que aqui aconteceu em ${formatarData(r.limite.liberacao)}` : ''}, ela fica para <b>${formatarData(r.limite.florada)}</b>; essa é a data mais tarde esperada.`
      : ` Neste ano o solo nem chegou a encher até o fim do ano.`;
    return `<p class="rotulo">Florada de sequeiro prevista (inverno seco)</p>
       <p class="data-grande">${formatarData(r.florada)}</p>
       <p class="aviso">Neste ano o inverno foi seco. Em pomar de sequeiro, a laranjeira costuma florir com as primeiras chuvas depois da seca,
       sem esperar o solo encher. Por isso a previsão parte da primeira chuva de 20 mm em 5 dias, como mostraram Soares-Colletti, Alvares e Sentelhas (2016)
       para os pomares de São Paulo, e soma o calor que a planta precisa até a florada. Em anos assim a incerteza é maior.${limite}</p>`;
  }
  const m = opcoes.municipio && opcoes.municipio.m;
  const normal = m && m.s_normal_cons !== undefined ? m.s_normal : null;
  return `<p class="rotulo">Florada de sequeiro com inverno seco</p>
       <p class="faixa-grande">até ${formatarData(r.florada)}</p>
       <p class="aviso">O inverno foi seco e, para este ano, o site não tem o clima dia a dia para calcular a florada pelas primeiras chuvas depois da seca.
       A data acima é a mais tarde esperada: é quando a chuva voltou a encher o solo. Em pomar de sequeiro, a laranjeira costuma florir antes,
       com as primeiras chuvas (Soares-Colletti, Alvares e Sentelhas, 2016)${normal ? `; num ano normal em ${m.n}, isso acontece por volta de <b>${formatarCurto(diaDoAnoParaData(2001, normal))}</b>` : ''}.</p>`;
}

// Lembra qual previsão vale para a maioria dos pomares da região
function avisoIrrigacaoRegiao(opcoes) {
  // só quando o produtor não informou os próprios dados (com a planilha dele, ele já sabe como é o pomar)
  if (!opcoes.municipio || opcoes.fonte === 'planilha' || opcoes.modo === 'irrigado-registro') return '';
  const m = opcoes.municipio.m;
  const irr = irrigacaoDaRegiao(m.cint);
  if (!irr) return '';
  const normal = doy => doy ? formatarCurto(diaDoAnoParaData(2001, doy)) : 'sem data';
  if (opcoes.tipoFaixa === 'sequeiro' && irr.pct >= 50) {
    return `<p class="aviso">Na região de ${irr.regiao}, ${irr.pct}% da área de laranja é irrigada. Esta data vale só para pomares sem irrigação; ` +
           `nos irrigados, a florada costuma vir bem antes (ano normal do irrigado: ${normal(m.i_normal)}).</p>`;
  }
  if (opcoes.tipoFaixa === 'irrigado' && irr.pct < 50) {
    return `<p class="aviso">Na região de ${irr.regiao}, só ${irr.pct}% da área de laranja é irrigada. Nos pomares de sequeiro da região, ` +
           `a florada depende da chuva (ano normal do sequeiro: ${normal(m.s_normal)}).</p>`;
  }
  return '';
}

// Compara a previsão com a data de referência
function montarComparacao(r, opcoes) {
  const dif = diasEntre(r.referencia.data, r.florada);    // positivo: previsão depois da referência
  const n = Math.abs(dif);
  const txt = n === 1 ? '1 dia' : n + ' dias';
  let posicao;
  if (dif === 0) posicao = 'cai no mesmo dia do';
  else if (dif > 0) posicao = `fica ${txt} depois do`;
  else posicao = `fica ${txt} antes do`;
  const comMunicipio = !!opcoes.municipio && r.referencia.rotulo.startsWith('Ano normal');

  let explicacao;
  if (comMunicipio) {
    explicacao = opcoes.tipoFaixa === 'irrigado'
      ? 'No irrigado, a data muda pouco de um ano para outro: depende só do calor depois de 21/06. Diferenças grandes aqui vêm de um inverno bem mais quente ou mais frio que o normal.'
      : 'No sequeiro, a diferença para o ano normal vem quase toda da chuva do fim do inverno: chuva cedo adianta a florada; inverno seco atrasa.';
    return `<div class="comparacao">
              <p>A previsão ${posicao} ano normal (<b>${formatarCurto(r.referencia.data)}</b>, ${r.referencia.texto}).</p>
              <p class="detalhe">${explicacao}</p>
            </div>`;
  }
  if (opcoes.tipoFaixa === 'irrigado') {
    explicacao = 'Em pomar irrigado, o modelo acerta a época média, mas acompanha pouco a diferença entre safras. ' +
                 'Na maioria dos anos, a previsão fica perto da data de referência, e as duas erram parecido.';
  } else {
    explicacao = 'No sequeiro, a chuva muda de ano para ano e o modelo acompanha essa mudança. ' +
                 'É aqui que ele mais se afasta da data de referência e onde mais ajuda.';
  }
  return `<div class="comparacao">
            <p>A previsão ${posicao.replace(/do$/, 'da')} data de referência (<b>${formatarCurto(r.referencia.data)}</b>, ${r.referencia.texto}).</p>
            <p class="detalhe">${explicacao}</p>
          </div>`;
}

// Barra com as duas faixas, um traço na data prevista e outro na data de referência
function montarLinhaDoTempo(r) {
  const ref = r.referencia.data;
  const primeiro = ref < r.ampla[0] ? ref : r.ampla[0];
  const ultimo   = ref > r.ampla[1] ? ref : r.ampla[1];
  const inicio = somarDias(primeiro, -5);
  const total  = diasEntre(inicio, somarDias(ultimo, 5));
  const pos = iso => (100 * diasEntre(inicio, iso) / total).toFixed(1) + '%';
  const larg = (a, b) => (100 * diasEntre(a, b) / total).toFixed(1) + '%';

  return `<div class="linha-tempo">
            <div class="faixa faixa-ampla"    style="left:${pos(r.ampla[0])};    width:${larg(r.ampla[0], r.ampla[1])}"></div>
            <div class="faixa faixa-provavel" style="left:${pos(r.provavel[0])}; width:${larg(r.provavel[0], r.provavel[1])}"></div>
            <div class="marcador marcador-referencia" style="left:${pos(ref)}"></div>
            <div class="marcador" style="left:${pos(r.florada)}"></div>
          </div>`;
}

function descreverAgua(a) {
  if (a.teorica) return 'irrigação sem registro: considera-se que a água não falta depois da indução';
  if (a.chuva5) return `primeiras chuvas depois da seca: ${Math.round(a.chuva5)} mm em 5 dias`;
  const partes = [];
  if (a.chuva > 0) partes.push(a.chuva.toFixed(1).replace('.', ',') + ' mm de chuva');
  if (a.irrigacao > 0) partes.push(a.irrigacao.toFixed(1).replace('.', ',') + ' mm de irrigação');
  return partes.length > 0 ? partes.join(' e ') : 'água acumulada no solo';
}

// 9. Confere se a planilha serve para o modelo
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

// 10. Funções de data (sempre no formato 'AAAA-MM-DD', em UTC)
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
