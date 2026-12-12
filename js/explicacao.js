// explicacao.js – "O que explica esta florada": leitura do balanço e do calor com os dados do produtor,
// e comparação com a data da florada que ele observou.
// Linguagem: sempre pelo que o modelo enxerga ("pode ter", "segundo o modelo"), nunca como causa certa.

// Água no solo (mm) dia a dia, pelo mesmo balanço de Thornthwaite e Mather do modelo
function armazenamentoDiario(agua, etc, cad) {
  let arm = cad, neg = 0;
  const saida = [];
  for (let i = 0; i < agua.length; i++) {
    const saldo = agua[i] - etc[i];
    if (saldo < 0) { neg += saldo; arm = cad * Math.exp(neg / cad); }
    else { arm = Math.min(cad, arm + saldo); neg = cad * Math.log(arm / cad); }
    saida.push(arm);
  }
  return saida;
}

// Dias para somar a meta de graus-dia a partir do índice i0 (null se não chega no ano)
function diasParaSomar(gd, i0, meta) {
  let soma = 0;
  for (let i = i0; i < gd.length; i++) {
    if (Number.isFinite(gd[i])) soma += gd[i];
    if (soma >= meta) return i - i0 + 1;
  }
  return null;
}

// Mediana de uma lista de números
function mediana(v) {
  const s = v.filter(Number.isFinite).sort((a, b) => a - b);
  if (s.length === 0) return null;
  const k = Math.floor(s.length / 2);
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}

// Num ano normal do município (Xavier 1996–2025), quantos dias leva para somar 200 GD começando no mesmo dia do ano
async function diasNormaisParaSomar(municipio, mmdd, p) {
  if (!municipio || !municipio.m.cint) return null;
  const dias = [];
  for (let ano = PRIMEIRO_ANO_CLIMA_CINTURAO; ano <= ULTIMO_ANO_XAVIER; ano++) {
    const c = await carregarClimaCinturao(municipio.codigo, ano);
    const i0 = c.datas.indexOf(ano + '-' + mmdd);
    if (i0 < 0) continue;
    const gd = c.tmax.map((t, i) => grausDiaOmetto(t, c.tmin[i], p.tb, p.TB));
    const n = diasParaSomar(gd, i0, p.somaGD);
    if (n) dias.push(n);
  }
  return dias.length >= 10 ? Math.round(mediana(dias)) : null;
}

const mm = v => `${Math.round(v)} mm`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Monta o bloco completo. dados: clima do produtor (ou do município); r: resultado do modelo
async function montarExplicacao(dados, opcoes, r, observada) {
  if (r.situacao !== 'prevista' || !dados) return montarComparacaoObservada(null, opcoes, r, observada);

  const p = { ...PARAMETROS_CONSENSO, cad: opcoes.cad };
  const ano = dados.datas[0].slice(0, 4);
  const iFimInducao = dados.datas.indexOf(ano + '-' + p.inicio) + p.diasInducao;  // 21/06
  const iLib = dados.datas.indexOf(r.liberacao);
  const iFlor = dados.datas.indexOf(r.floradaModelo);
  const gd = dados.tmax.map((t, i) => grausDiaOmetto(t, dados.tmin[i], p.tb, p.TB));
  const frases = [];

  // 1. Água: o que liberou a florada
  const espera = iLib - iFimInducao;
  if (opcoes.modo === 'sequeiro') {
    const etc = dados.eto.map(e => p.etcSequeiro * e);
    const arm = armazenamentoDiario(dados.chuva, etc, p.cad);
    const pctFim = Math.round(100 * arm[iFimInducao] / p.cad);
    const chuvaEspera = dados.chuva.slice(iFimInducao, iLib + 1).reduce((a, b) => a + b, 0);
    if (r.porChuvas) {
      frases.push(`No fim da indução (21/06), o solo estava com <b>${pctFim}%</b> da água disponível e o inverno seguiu seco. ` +
                  `A florada foi liberada pelas primeiras chuvas depois da seca: <b>${mm(r.chuva5)} em 5 dias</b>, até ${formatarCurto(r.liberacao)}, ` +
                  `${plural(espera, 'dia', 'dias')} depois de 21/06.` +
                  (r.limite ? ` O solo só voltou a encher em ${formatarCurto(r.limite.liberacao)}; se a planta esperasse por isso, a florada iria para ${formatarCurto(r.limite.florada)}.` : ''));
    } else if (espera <= 0) {
      frases.push(`O solo estava cheio no fim da indução (21/06), e a florada foi liberada logo em seguida, em ${formatarCurto(r.liberacao)}.`);
    } else {
      frases.push(`No fim da indução (21/06), o solo estava com <b>${pctFim}%</b> da água disponível. A florada esperou <b>${plural(espera, 'dia', 'dias')}</b> ` +
                  `pela chuva que enchesse o solo: a de <b>${mm(dados.chuva[iLib])}</b> em ${formatarCurto(r.liberacao)}. ` +
                  `Entre 21/06 e a liberação choveram ${mm(chuvaEspera)} no total.`);
      // chuvas que não liberaram (o solo estava baixo)
      const naoLiberaram = [];
      for (let i = iFimInducao; i < iLib; i++) {
        if (dados.chuva[i] >= 10) naoLiberaram.push(i);
      }
      if (naoLiberaram.length > 0) {
        const i = naoLiberaram.reduce((a, b) => (dados.chuva[b] > dados.chuva[a] ? b : a));
        const pctAntes = Math.round(100 * (i > 0 ? arm[i - 1] : p.cad) / p.cad);
        frases.push(`A maior chuva antes disso, ${mm(dados.chuva[i])} em ${formatarCurto(dados.datas[i])}, caiu com o solo a ${pctAntes}% e não chegou a encher a CAD de ${p.cad} mm; ` +
                    `por isso, para o modelo, ela ainda não liberou a florada.`);
      }
    }
  } else if (opcoes.modo === 'irrigado-registro') {
    let iPrimeira = null;
    for (let i = iFimInducao; i < dados.datas.length; i++) {
      if (dados.irrigacao[i] > 0) { iPrimeira = i; break; }
    }
    let ultimaAntes = null;
    for (let i = iFimInducao - 1; i >= 0; i--) {
      if (dados.irrigacao[i] > 0) { ultimaAntes = i; break; }
    }
    if (ultimaAntes !== null && iFimInducao - ultimaAntes > 15) {
      frases.push(`A última irrigação antes do fim da indução foi em ${formatarCurto(dados.datas[ultimaAntes])}: ` +
                  `o pomar ficou ${plural(iFimInducao - ultimaAntes, 'dia', 'dias')} sem irrigar até 21/06. Durante a indução isso não atrasa a florada pelo modelo; o que conta é a água depois de 21/06.`);
    }
    if (iPrimeira !== null) {
      const atraso = iPrimeira - iFimInducao;
      frases.push(atraso <= 3
        ? `A irrigação voltou logo depois da indução, em ${formatarCurto(dados.datas[iPrimeira])}.`
        : `A irrigação voltou em <b>${formatarCurto(dados.datas[iPrimeira])}</b>, ${plural(atraso, 'dia', 'dias')} depois do fim da indução (21/06).`);
    }
    if (espera > 0) {
      const irrEspera = dados.irrigacao.slice(iFimInducao, iLib + 1).reduce((a, b) => a + b, 0);
      const chuvaEspera = dados.chuva.slice(iFimInducao, iLib + 1).reduce((a, b) => a + b, 0);
      frases.push(`A florada foi liberada em <b>${formatarCurto(r.liberacao)}</b>, ${plural(espera, 'dia', 'dias')} depois de 21/06 ` +
                  `(${mm(irrEspera)} de irrigação e ${mm(chuvaEspera)} de chuva nesse intervalo). ` +
                  `Um pomar irrigado sem falta d'água seria liberado em 21/06: a liberação ficou ${plural(espera, 'dia', 'dias')} depois, e a florada atrasou junto.`);
    } else {
      frases.push(`A florada foi liberada em ${formatarCurto(r.liberacao)}, logo no fim da indução: a irrigação não deixou faltar água.`);
    }
  }

  // 2. Calor: quanto tempo levou para somar 200 GD
  const iIniSoma = iLib + p.defasagem;
  const diasSoma = iFlor - iIniSoma + 1;
  const janela = dados.datas.slice(iIniSoma, iFlor + 1).map((_, k) => iIniSoma + k);
  const tminMed = janela.reduce((s, i) => s + dados.tmin[i], 0) / janela.length;
  const tmaxMed = janela.reduce((s, i) => s + dados.tmax[i], 0) / janela.length;
  const diasQuentes = janela.filter(i => dados.tmax[i] > p.TB).length;
  const normal = await diasNormaisParaSomar(opcoes.municipio, dados.datas[iIniSoma].slice(5), p);
  let textoCalor = `Depois da liberação vêm 14 dias de espera; a soma dos ${p.somaGD} graus-dia começou em ${formatarCurto(dados.datas[iIniSoma])} ` +
                   `e levou <b>${plural(diasSoma, 'dia', 'dias')}</b> (média de ${tminMed.toFixed(1).replace('.', ',')} °C de mínima e ` +
                   `${tmaxMed.toFixed(1).replace('.', ',')} °C de máxima).`;
  if (normal) {
    const d = diasSoma - normal;
    textoCalor += d <= -3 ? ` Num ano normal em ${opcoes.municipio.m.n}, a mesma soma leva ${normal} dias: o calor acima do normal <b>adiantou a florada em cerca de ${plural(-d, 'dia', 'dias')}</b>.`
                : d >= 3  ? ` Num ano normal em ${opcoes.municipio.m.n}, a mesma soma leva ${normal} dias: o tempo mais frio que o normal <b>atrasou a florada em cerca de ${plural(d, 'dia', 'dias')}</b>.`
                : ` Num ano normal em ${opcoes.municipio.m.n}, a mesma soma leva ${normal} dias: o calor foi o normal da época.`;
  }
  frases.push(textoCalor);
  if (diasQuentes > 0) {
    frases.push(`Em ${plural(diasQuentes, 'dia', 'dias')} a máxima passou de ${p.TB} °C; acima disso o modelo para de somar calor, porque a planta não se desenvolve mais rápido.`);
  }

  // 3. Frio forte no inverno (só informação: o modelo não usa geada)
  const iJun = dados.datas.indexOf(ano + '-06-01'), iAgo = dados.datas.indexOf(ano + '-08-31');
  if (iJun >= 0 && iAgo > iJun) {
    const frios = dados.tmin.slice(iJun, iAgo + 1).filter(t => t <= 3).length;
    if (frios > 0) frases.push(`Houve ${plural(frios, 'dia', 'dias')} com mínima de 3 °C ou menos entre junho e agosto. O modelo não leva geada em conta; se houve dano, a florada pode ter mudado.`);
  }

  const linha = montarLinhaDoTempoTexto(dados, p, iFimInducao, iLib, iIniSoma, iFlor, diasSoma);
  const blocoObs = montarComparacaoObservada({ dados, p, gd, iFimInducao, iLib }, opcoes, r, observada);
  return `<div class="explicacao">
            <h3>O que explica esta florada</h3>
            <p class="linha-tempo-texto">${linha}</p>
            ${frases.map(f => `<p>${f}</p>`).join('')}
            <p class="nota">Leitura feita pelo modelo com os dados informados. O modelo enxerga água e calor; não enxerga poda, adubação, carga de frutos, doenças ou diferença entre talhões.</p>
          </div>${blocoObs}`;
}

// Linha do tempo em texto: 23/03 → 21/06 → liberação → início da soma → florada
function montarLinhaDoTempoTexto(dados, p, iFimInducao, iLib, iIniSoma, iFlor, diasSoma) {
  const d = i => formatarCurto(dados.datas[i]);
  const espera = iLib - iFimInducao;
  const partes = [`23/03 indução (90 dias)`, `${d(iFimInducao)} fim da indução`];
  if (espera > 0) partes.push(`${plural(espera, 'dia', 'dias')} à espera de água`);
  partes.push(`${d(iLib)} liberação`, `14 dias`, `${d(iIniSoma)} começa a soma de calor`, `200 graus-dia em ${plural(diasSoma, 'dia', 'dias')}`, `<b>${d(iFlor)} florada</b>`);
  return partes.join(' → ');
}

// Data em que a florada sairia se a liberação tivesse acontecido no dia i
function floradaSeLiberasse(datas, gd, i, p) {
  const n = diasParaSomar(gd, i + p.defasagem, p.somaGD);
  return n ? datas[i + p.defasagem + n - 1] : null;
}

// Compara a previsão com a florada observada pelo produtor
function montarComparacaoObservada(ctx, opcoes, r, observada) {
  if (!observada || r.situacao !== 'prevista') return '';
  const dif = diasEntre(r.florada, observada);    // positivo: observada depois da prevista
  const n = Math.abs(dif);
  if (observada.slice(0, 4) !== r.florada.slice(0, 4)) {
    return `<p class="aviso">A data observada (${formatarData(observada)}) é de outro ano que a previsão (${r.florada.slice(0, 4)}). Confira o ano.</p>`;
  }
  const html = `<p>Você observou a plena florada em <b>${formatarData(observada)}</b>, ` +
    (dif === 0 ? 'no mesmo dia da previsão.</p>'
               : `${plural(n, 'dia', 'dias')} ${dif > 0 ? 'depois' : 'antes'} da previsão (${formatarCurto(r.florada)}).</p>`);

  const dentro = observada >= r.provavel[0] && observada <= r.provavel[1];
  const naAmpla = observada >= r.ampla[0] && observada <= r.ampla[1];
  const motivos = [];
  if (dentro) {
    motivos.push('A data ficou dentro da faixa provável: é o erro normal do modelo, que vem da diferença entre talhões e de como cada um marca a plena florada (metade das flores abertas).');
  } else {
    motivos.push(naAmpla
      ? 'A data ficou fora da faixa provável, mas dentro da faixa ampla, que cobre 8 de cada 10 floradas.'
      : 'A data ficou fora da faixa ampla, o que acontece em cerca de 2 de cada 10 floradas. Vale conferir os pontos abaixo.');
    // Florada antes da prevista: alguma chuva ou irrigação menor pode ter despertado a planta antes
    if (ctx && dif < -7 && ctx.iLib > ctx.iFimInducao) {
      const fonte = opcoes.modo === 'irrigado-registro'
        ? i => ctx.dados.chuva[i] + ctx.dados.irrigacao[i]
        : i => ctx.dados.chuva[i];
      let melhor = null;
      for (let i = ctx.iFimInducao; i < ctx.iLib; i++) {
        if (fonte(i) < 5) continue;
        const f = floradaSeLiberasse(ctx.dados.datas, ctx.gd, i, ctx.p);
        if (!f) continue;
        const erro = Math.abs(diasEntre(f, observada));
        if (!melhor || erro < melhor.erro) melhor = { i, f, erro };
      }
      if (melhor && melhor.erro <= 10) {
        const agua = opcoes.modo === 'irrigado-registro' && ctx.dados.irrigacao[melhor.i] > 0 ? 'água (chuva e irrigação)' : 'chuva';
        motivos.push(`Se a florada tivesse sido liberada pela ${agua} de ${mm(fonte(melhor.i))} em <b>${formatarCurto(ctx.dados.datas[melhor.i])}</b>, ` +
                     `a data seria ${formatarCurto(melhor.f)}, perto do que você viu. É uma limitação conhecida do modelo: ` +
                     `uma chuva menor pode despertar a planta sem encher o solo no balanço, e o modelo libera mais tarde.`);
      } else {
        motivos.push('A florada veio antes, mas nenhuma chuva ou irrigação do período explica bem a diferença pelo modelo. Talvez a CAD do pomar seja menor que a usada, ou o talhão tenha recebido água que não está na planilha.');
      }
    } else if (dif < -7 && opcoes.modo === 'irrigado-teorico') {
      motivos.push('No irrigado sem registro, o modelo supõe a liberação em 21/06. Uma florada bem antes disso pode indicar que o pomar já tinha água e calor suficientes no fim da indução, ou um inverno mais quente que o do clima usado.');
    }
    if (dif > 7) {
      if (opcoes.modo === 'irrigado-teorico') {
        motivos.push('No irrigado sem registro, o modelo supõe que a água não faltou depois de 21/06. Uma florada bem mais tarde pode indicar que a irrigação parou ou foi pouca no inverno; com o registro das lâminas, o site mostra o efeito.');
      } else {
        motivos.push('A florada veio depois. Pelo modelo, isso costuma vir de um período mais frio que o do clima usado (o clima da estação pode não representar o talhão) ou de um solo com mais água armazenada que a CAD usada. Também pesam carga alta de frutos da safra anterior e estresse do pomar, que o modelo não enxerga.');
      }
    }
  }
  return `<div class="explicacao">
            <h3>Previsão × o que você observou</h3>
            ${html}${motivos.map(t => `<p class="detalhe">${t}</p>`).join('')}
          </div>`;
}
