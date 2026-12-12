// conversor.js – lê a planilha do produtor do jeito que ela vier e transforma no formato do site.
// Aceita: CSV ou TXT (separador ; , ou tabulação; decimal com vírgula ou ponto; acentos em UTF-8 ou Windows),
// Excel (.xlsx, .xls), dados diários ou de hora em hora / de minuto em minuto (como a Davis WeatherLink).
// Descobre sozinho a linha do cabeçalho, as colunas, o formato da data e junta tudo em dias.
// O produtor confere numa prévia e pode corrigir qualquer coluna.

// ---------- 1. Ler o arquivo em uma tabela (lista de linhas, cada linha uma lista de textos) ----------

async function lerTabelaDoArquivo(arquivo) {
  const nome = arquivo.name.toLowerCase();
  if (nome.endsWith('.xlsx') || nome.endsWith('.xls') || nome.endsWith('.ods')) {
    await carregarLeitorExcel();
    const livro = XLSX.read(await arquivo.arrayBuffer(), { type: 'array', cellDates: true });
    const folha = livro.Sheets[livro.SheetNames[0]];
    const linhas = XLSX.utils.sheet_to_json(folha, { header: 1, raw: true, defval: '' });
    return linhas.map(l => l.map(v => (v instanceof Date ? v : String(v).trim())));
  }
  const bytes = await arquivo.arrayBuffer();
  let texto;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch (e) { texto = new TextDecoder('windows-1252').decode(bytes); }   // planilhas antigas e a Davis
  return separarCSV(texto.replace(/^﻿/, ''));
}

// Biblioteca do Excel (SheetJS), baixada só quando o produtor manda um .xlsx
function carregarLeitorExcel() {
  if (window.XLSX) return Promise.resolve();
  return new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = ok;
    s.onerror = () => erro(new Error('não consegui abrir o leitor de Excel. Salve a planilha como CSV e tente de novo.'));
    document.head.appendChild(s);
  });
}

// Quebra o texto em linhas e campos, respeitando aspas ("1014,6" é um campo só)
function separarCSV(texto) {
  const linhasBrutas = texto.split(/\r?\n/);
  const amostra = linhasBrutas.slice(0, 40).join('\n');
  const conta = sep => (amostra.match(new RegExp(sep === '\t' ? '\t' : '\\' + sep, 'g')) || []).length;
  // separador: o que aparece mais fora das aspas na amostra
  const semAspas = amostra.replace(/"[^"]*"/g, '');
  const candidatos = [';', ',', '\t'].map(s => [s, (semAspas.match(new RegExp(s === '\t' ? '\t' : '\\' + s, 'g')) || []).length]);
  candidatos.sort((a, b) => b[1] - a[1]);
  const sep = candidatos[0][1] > 0 ? candidatos[0][0] : (conta(';') ? ';' : ',');

  const linhas = [];
  for (const linha of linhasBrutas) {
    if (linha.trim() === '') continue;
    const campos = [];
    let atual = '', aspas = false;
    for (let i = 0; i < linha.length; i++) {
      const c = linha[i];
      if (c === '"') {
        if (aspas && linha[i + 1] === '"') { atual += '"'; i++; }
        else aspas = !aspas;
      } else if (c === sep && !aspas) { campos.push(atual.trim()); atual = ''; }
      else atual += c;
    }
    campos.push(atual.trim());
    linhas.push(campos);
  }
  return linhas;
}

// ---------- 2. Reconhecer as colunas ----------

// 'Temperatura Alta - °C' → 'temperatura alta c'
function normalizarNome(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Para cada variável do site: nomes que indicam a coluna e nomes que excluem
const NOMES_COLUNAS = {
  data:      { sim: [/\bdate\b/, /\bdata\b/, /\bdia\b/, /timestamp/, /date time/, /data hora/] },
  tmax:      { sim: [/\btmax\b/, /\bt max\b/, /temp\w* (alta|max\w*|high|hi)\b/, /\bmax\w* temp/, /\bmaxima\b/, /\bhigh temp/],
               nao: [/orvalho|dew|bulbo|indice|index|sensacao|chill|frio|solo|soil|radiac|solar|vento|wind|uv/] },
  tmin:      { sim: [/\btmin\b/, /\bt min\b/, /temp\w* (baixa|min\w*|low|lo)\b/, /\bmin\w* temp/, /\bminima\b/, /\blow temp/],
               nao: [/orvalho|dew|bulbo|indice|index|sensacao|chill|frio|solo|soil|radiac|solar|vento|wind|uv/] },
  temp:      { sim: [/^temp(eratura)?( do ar| ar| out| externa| media| med| instantanea)?( c| oc| graus c)?$/, /^t ?ar( c)?$/, /^tmed( c)?$/, /^temp out( c)?$/],
               nao: [/alta|baixa|max|min|high|low|orvalho|dew|bulbo|indice|index|sensacao|chill|frio|solo|soil/] },
  chuva:     { sim: [/chuva/, /precip/, /\brain\b/, /pluvi/, /\bprec\b/],
               nao: [/indice|taxa|rate|intens|mm h|hora|acumulad\w* (mes|ano)|total do (mes|ano)/] },
  eto:       { sim: [/evapotransp/, /\beto\b/, /\bet0\b/, /\bet o\b/, /^et( mm)?$/, /\bet ref/, /\betp\b/],
               nao: [/\betc\b/, /cultura/] },
  irrigacao: { sim: [/irrig/, /lamina/, /\birr\b/, /volume/, /\bm3\b/, /agua aplicada/, /aplicad/] }
};

function acharColunas(cabecalho) {
  const nomes = cabecalho.map(normalizarNome);
  const mapa = {};
  for (const [variavel, regra] of Object.entries(NOMES_COLUNAS)) {
    const i = nomes.findIndex((n, k) => n && !Object.values(mapa).includes(k) &&
      regra.sim.some(r => r.test(n)) && !(regra.nao || []).some(r => r.test(n)));
    if (i >= 0) mapa[variavel] = i;
  }
  return mapa;
}

// A linha do cabeçalho é a que tem mais nomes conhecidos entre as 30 primeiras
function acharCabecalho(tabela) {
  let melhor = { linha: 0, pontos: -1 };
  for (let i = 0; i < Math.min(30, tabela.length - 1); i++) {
    const mapa = acharColunas(tabela[i]);
    const pontos = Object.keys(mapa).length + (mapa.data !== undefined ? 2 : 0);
    if (pontos > melhor.pontos) melhor = { linha: i, pontos };
  }
  return melhor.linha;
}

// ---------- 3. Datas e números ----------

// Lê '31/01/2026 14:05', '1/31/26', '2026-01-31T14:05', número de série do Excel ou Date.
// ordem: 'dmy' ou 'mdy' (para datas com barra). Devolve { dia: 'AAAA-MM-DD', minutos } ou null.
function lerDataHora(v, ordem) {
  if (v instanceof Date && !isNaN(v)) {
    return { dia: `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`,
             minutos: v.getHours() * 60 + v.getMinutes() };
  }
  const t = String(v).trim();
  if (/^\d{5}(\.\d+)?$/.test(t)) {                      // série do Excel (dias desde 30/12/1899)
    const serie = Number(t);
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(serie * 86400000));
    return { dia: d.toISOString().slice(0, 10), minutos: d.getUTCHours() * 60 + d.getUTCMinutes() };
  }
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  let a, mes, dia;
  if (m) { a = +m[1]; mes = +m[2]; dia = +m[3]; }
  else {
    m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2}))?(?:\s*([ap])\.?m\.?)?/i);
    if (!m) return null;
    a = +m[3]; if (a < 100) a += a > 50 ? 1900 : 2000;
    [dia, mes] = ordem === 'mdy' ? [+m[2], +m[1]] : [+m[1], +m[2]];
    if (m[6] && m[4]) {                                   // 2:05 PM
      let h = +m[4] % 12; if (m[6].toLowerCase() === 'p') h += 12; m[4] = String(h);
    }
  }
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const minutos = m[4] !== undefined ? (+m[4]) * 60 + (+m[5]) : null;
  return { dia: `${a}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`, minutos };
}

// Dia/mês ou mês/dia? Olha todas as datas: se algum primeiro número passa de 12, é dia/mês.
// Se nada decide, escolhe a ordem em que as datas andam para a frente.
function descobrirOrdemData(valores) {
  let primeiroMaior = false, segundoMaior = false;
  for (const v of valores) {
    const m = String(v).match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) primeiroMaior = true;
    if (+m[2] > 12) segundoMaior = true;
  }
  if (primeiroMaior && !segundoMaior) return 'dmy';
  if (segundoMaior && !primeiroMaior) return 'mdy';
  const voltas = ordem => {
    let n = 0, ant = null;
    for (const v of valores) {
      const d = lerDataHora(v, ordem);
      if (!d) continue;
      if (ant && d.dia < ant) n++;
      ant = d.dia;
    }
    return n;
  };
  return voltas('mdy') < voltas('dmy') ? 'mdy' : 'dmy';
}

// '1014,6' → 1014.6; '1.014,6' → 1014.6; '1,014.6' → 1014.6; '--' ou '' → null
function lerNumero(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let t = String(v).trim().replace(/\s/g, '');
  if (t === '' || /^-+$/.test(t) || /^(na|nan|null|n\/d)$/i.test(t)) return null;
  if (t.includes(',') && t.includes('.')) {
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// ---------- 4. Juntar em dias ----------

// tabela + linha do cabeçalho + mapa de colunas → dados por dia
function juntarEmDias(tabela, linhaCab, mapa) {
  const linhas = tabela.slice(linhaCab + 1);
  if (mapa.data === undefined) throw new Error('não achei a coluna da data. Escolha qual é na lista.');
  const valoresData = linhas.map(l => l[mapa.data]);
  const ordem = descobrirOrdemData(valoresData.slice(0, 50000));
  const dias = new Map();
  let ignoradas = 0, porDia = new Map();
  for (const l of linhas) {
    const dh = lerDataHora(l[mapa.data], ordem);
    if (!dh) { ignoradas++; continue; }
    if (!dias.has(dh.dia)) dias.set(dh.dia, { tmax: -Infinity, tmin: Infinity, chuva: 0, eto: 0, irrigacao: 0, temChuva: false, temEto: false, n: 0 });
    const d = dias.get(dh.dia);
    d.n++;
    const v = k => (mapa[k] === undefined ? null : lerNumero(l[mapa[k]]));
    const tx = v('tmax') ?? v('temp'), tn = v('tmin') ?? v('temp');
    if (tx !== null) d.tmax = Math.max(d.tmax, tx);
    if (tn !== null) d.tmin = Math.min(d.tmin, tn);
    const ch = v('chuva'); if (ch !== null) { d.chuva += ch; d.temChuva = true; }
    const et = v('eto');   if (et !== null) { d.eto += et; d.temEto = true; }
    const ir = v('irrigacao'); if (ir !== null) d.irrigacao += ir;
  }
  // registros por dia (para achar dias incompletos)
  const contagens = [...dias.values()].map(d => d.n).sort((a, b) => a - b);
  const tipico = contagens[Math.floor(contagens.length / 2)] || 1;
  return { dias, ordem, ignoradas, registrosPorDia: tipico };
}

// Radiação no topo da atmosfera (MJ/m²/dia), FAO-56 eq. 21
function radiacaoExtraterrestre(latGraus, doy) {
  const phi = latGraus * Math.PI / 180;
  const dr = 1 + 0.033 * Math.cos(2 * Math.PI * doy / 365);
  const dec = 0.409 * Math.sin(2 * Math.PI * doy / 365 - 1.39);
  const ws = Math.acos(-Math.tan(phi) * Math.tan(dec));
  return 24 * 60 / Math.PI * 0.082 * dr * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws));
}

// ETo de Hargreaves e Samani (1985), em mm/dia, quando a planilha não tem ETo
function etoHargreaves(tmax, tmin, latGraus, dataIso) {
  const doy = diasEntre(dataIso.slice(0, 4) + '-01-01', dataIso) + 1;
  const ra = radiacaoExtraterrestre(latGraus, doy) * 0.408;           // em mm/dia equivalentes
  return Math.max(0, 0.0023 * ra * ((tmax + tmin) / 2 + 17.8) * Math.sqrt(Math.max(tmax - tmin, 0)));
}

// ---------- 5. Montar os dados do site para um ano ----------

// resultado de juntarEmDias → { dados, avisos } no formato do motor (um ano, de 01/01 em diante)
function dadosDoAno(juntado, ano, latitude, precisaEto) {
  const avisos = [];
  const todos = [...juntado.dias.keys()].sort();
  const doAno = todos.filter(d => d.startsWith(ano + '-'));
  if (doAno.length === 0) throw new Error(`a planilha não tem dias de ${ano}.`);
  const dados = { datas: [], tmax: [], tmin: [], chuva: [], eto: [], irrigacao: [] };
  let estimadaEto = 0, incompletos = [];
  for (const dia of doAno) {
    const d = juntado.dias.get(dia);
    if (!Number.isFinite(d.tmax) || !Number.isFinite(d.tmin)) { avisos.push(`${formatarData(dia)} sem temperatura (dia retirado)`); continue; }
    let eto = d.temEto ? d.eto : null;
    if (eto === null && precisaEto) {
      if (latitude === null) throw new Error('a planilha não tem ETo. Escolha o município do pomar para o site calcular a ETo pela temperatura (Hargreaves).');
      eto = etoHargreaves(d.tmax, d.tmin, latitude, dia); estimadaEto++;
    }
    if (juntado.registrosPorDia > 1 && d.n < 0.8 * juntado.registrosPorDia) incompletos.push(formatarCurto(dia));
    dados.datas.push(dia); dados.tmax.push(d.tmax); dados.tmin.push(d.tmin);
    dados.chuva.push(d.temChuva ? d.chuva : 0); dados.eto.push(eto ?? 0); dados.irrigacao.push(d.irrigacao);
  }
  if (estimadaEto > 0) avisos.push(`ETo calculada pela temperatura (Hargreaves e Samani, 1985) em ${estimadaEto} dias, porque a planilha não traz ETo`);
  if (incompletos.length > 0) avisos.push(`${incompletos.length} dia(s) com menos de 80% dos registros: ${incompletos.slice(0, 8).join(', ')}${incompletos.length > 8 ? '…' : ''}`);
  return { dados, avisos };
}

// ---------- 6. A leitura completa, com a prévia ----------

// Guarda a planilha lida para o botão "Prever" e para a prévia
const PLANILHA = { clima: null, irrigacao: null };

async function prepararPlanilha(arquivo, tipo) {
  const tabela = await lerTabelaDoArquivo(arquivo);
  if (tabela.length < 2) throw new Error('a planilha está vazia.');
  const linhaCab = acharCabecalho(tabela);
  const cabecalho = tabela[linhaCab];
  const mapa = acharColunas(cabecalho);
  if (tipo === 'irrigacao') { delete mapa.tmax; delete mapa.tmin; delete mapa.temp; delete mapa.chuva; delete mapa.eto; }
  const p = { arquivo: arquivo.name, tabela, linhaCab, cabecalho, mapa, unidadeIrrigacao: 'mm', areaHa: null };
  if (tipo === 'irrigacao' && mapa.irrigacao !== undefined && /m³|m3|metros? c[uú]bicos/i.test(String(cabecalho[mapa.irrigacao]))) p.unidadeIrrigacao = 'm3';
  p.juntado = juntarEmDias(tabela, linhaCab, mapa);
  PLANILHA[tipo] = p;
  return p;
}

// Refaz a junção quando o produtor troca uma coluna na prévia
function trocarColuna(tipo, variavel, indice) {
  const p = PLANILHA[tipo];
  if (indice === '') delete p.mapa[variavel]; else p.mapa[variavel] = Number(indice);
  p.juntado = juntarEmDias(p.tabela, p.linhaCab, p.mapa);
}

const ROTULOS = { data: 'Data (e hora)', tmax: 'Temperatura máxima', tmin: 'Temperatura mínima', temp: 'Temperatura (dados de hora em hora)',
                  chuva: 'Chuva', eto: 'ETo (evapotranspiração)', irrigacao: 'Irrigação' };

// HTML da prévia: colunas reconhecidas (com lista para corrigir) e os primeiros dias já convertidos
function montarPrevia(tipo) {
  const p = PLANILHA[tipo];
  const vars = tipo === 'irrigacao' ? ['data', 'irrigacao'] : ['data', 'tmax', 'tmin', 'temp', 'chuva', 'eto', 'irrigacao'];
  const opcoes = sel => `<option value="">(não tem)</option>` + p.cabecalho.map((c, i) =>
    `<option value="${i}" ${sel === i ? 'selected' : ''}>${c ? escaparHtml(String(c)) : '(coluna ' + (i + 1) + ')'}</option>`).join('');
  const linhasMapa = vars.map(v => `<tr><td>${ROTULOS[v]}</td><td><select data-tipo="${tipo}" data-var="${v}" class="troca-coluna">${opcoes(p.mapa[v])}</select></td></tr>`).join('');
  const dias = [...p.juntado.dias.keys()].sort();
  const anos = [...new Set(dias.map(d => d.slice(0, 4)))];
  const intervalo = p.juntado.registrosPorDia >= 1300 ? 'de minuto em minuto' : p.juntado.registrosPorDia >= 90 ? 'de 15 em 15 minutos ou menos'
                  : p.juntado.registrosPorDia >= 20 ? 'de hora em hora' : p.juntado.registrosPorDia > 1 ? `${p.juntado.registrosPorDia} registros por dia` : 'um registro por dia';
  const amostra = dias.slice(0, 4).map(d => {
    const x = p.juntado.dias.get(d), f = n => Number.isFinite(n) ? n.toFixed(1).replace('.', ',') : '–';
    return tipo === 'irrigacao'
      ? `<tr><td>${formatarData(d)}</td><td>${f(x.irrigacao)}</td></tr>`
      : `<tr><td>${formatarData(d)}</td><td>${f(x.tmax)}</td><td>${f(x.tmin)}</td><td>${x.temChuva ? f(x.chuva) : '–'}</td><td>${x.temEto ? f(x.eto) : 'calcular'}</td></tr>`;
  }).join('');
  const cabAmostra = tipo === 'irrigacao' ? '<tr><th>Dia</th><th>Irrigação</th></tr>' : '<tr><th>Dia</th><th>Tmáx</th><th>Tmín</th><th>Chuva</th><th>ETo</th></tr>';
  const unidade = tipo === 'irrigacao' ? `
    <p><label>Unidade da irrigação:
      <select id="unidade-irrigacao"><option value="mm" ${p.unidadeIrrigacao === 'mm' ? 'selected' : ''}>mm</option>
      <option value="m3" ${p.unidadeIrrigacao === 'm3' ? 'selected' : ''}>m³ no talhão</option></select></label>
      <span id="campo-area" ${p.unidadeIrrigacao === 'm3' ? '' : 'hidden'}> · área do talhão (ha): <input type="number" id="area-irrigada" min="0.1" step="0.1" style="max-width:110px" value="${p.areaHa ?? ''}"></span></p>` : '';
  return `<div class="previa">
    <p><b>Entendi a planilha assim</b> (${escaparHtml(p.arquivo)}): ${dias.length} dias, de ${formatarData(dias[0])} a ${formatarData(dias[dias.length - 1])},
      dados ${intervalo}, datas no formato ${p.juntado.ordem === 'mdy' ? 'mês/dia' : 'dia/mês'}${p.juntado.ignoradas ? `; ${p.juntado.ignoradas} linha(s) sem data válida foram ignoradas` : ''}.
      ${anos.length > 1 ? `A planilha tem ${anos.length} anos (${anos.join(', ')}); o site usa o ano escolhido abaixo.` : ''}</p>
    <table class="tabela-previa"><tr><th>No site</th><th>Coluna da sua planilha</th></tr>${linhasMapa}</table>
    ${unidade}
    ${tipo === 'clima' && anos.length > 1 ? `<p><label>Ano da florada: <select id="ano-planilha">${anos.map(a => `<option ${a === anos[anos.length - 1] ? 'selected' : ''}>${a}</option>`).join('')}</select></label></p>` : ''}
    <p class="nota">Primeiros dias, já convertidos (${tipo === 'irrigacao' ? 'mm' : '°C e mm'}). Se alguma coluna estiver errada, troque na lista acima.</p>
    <table class="tabela-previa">${cabAmostra}${amostra}</table>
    ${tipo === 'clima' ? `<p><a href="#" id="baixar-convertida">Baixar a planilha no formato do site (CSV)</a></p>` : ''}
  </div>`;
}

function escaparHtml(t) { return t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// Anos com dados na planilha do clima
function anosDaPlanilha() {
  const p = PLANILHA.clima;
  return p ? [...new Set([...p.juntado.dias.keys()].map(d => d.slice(0, 4)))].sort() : [];
}

// Mapa data → mm da planilha da irrigação
function irrigacaoConvertida() {
  const p = PLANILHA.irrigacao;
  if (!p) return null;
  if (p.mapa.irrigacao === undefined) throw new Error('não achei a coluna da irrigação na planilha da irrigação. Escolha qual é na prévia.');
  let fator = 1;
  if (p.unidadeIrrigacao === 'm3') {
    if (!(p.areaHa > 0)) throw new Error('informe a área do talhão (ha) para converter a irrigação de m³ para mm.');
    fator = 1 / (10 * p.areaHa);                     // 1 mm em 1 ha = 10 m³
  }
  const mapa = new Map();
  for (const [dia, d] of p.juntado.dias) if (d.irrigacao > 0) mapa.set(dia, d.irrigacao * fator);
  return mapa;
}

// CSV no formato do site, para o produtor guardar
function csvConvertido(dados) {
  const f = n => n.toFixed(1).replace('.', ',');
  const linhas = ['data;tmax;tmin;chuva;eto;irrigacao'];
  dados.datas.forEach((d, i) => linhas.push([formatarData(d), f(dados.tmax[i]), f(dados.tmin[i]), f(dados.chuva[i]), f(dados.eto[i]), f(dados.irrigacao[i])].join(';')));
  return linhas.join('\r\n');
}
