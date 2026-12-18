/* estatistica.js – contas usadas nos gráficos e mapas do histórico */

// Tendência de Sen: mediana das inclinações entre todos os pares de anos (dias por ano).
// Resiste a anos fora da curva melhor que a reta comum.
function tendenciaSen(anos, valores) {
  const inc = [];
  for (let i = 0; i < anos.length; i++)
    for (let j = i + 1; j < anos.length; j++)
      if (anos[j] !== anos[i]) inc.push((valores[j] - valores[i]) / (anos[j] - anos[i]));
  if (!inc.length) return null;
  inc.sort((a, b) => a - b);
  const m = inc.length >> 1;
  const incl = inc.length % 2 ? inc[m] : (inc[m - 1] + inc[m]) / 2;
  // passa pela mediana dos pontos
  const meio = mediana(valores) - incl * mediana(anos);
  return { inclinacao: incl, intercepto: meio };
}

// Teste de Mann-Kendall: a série sobe ou desce mais do que o acaso explicaria? Devolve o p (duas caudas).
function mannKendall(valores) {
  const n = valores.length;
  if (n < 8) return null;
  let s = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) s += Math.sign(valores[j] - valores[i]);
  // correção para valores repetidos
  const cont = {};
  valores.forEach(v => { cont[v] = (cont[v] || 0) + 1; });
  let empates = 0;
  Object.values(cont).forEach(t => { if (t > 1) empates += t * (t - 1) * (2 * t + 5); });
  const variancia = (n * (n - 1) * (2 * n + 5) - empates) / 18;
  const z = s > 0 ? (s - 1) / Math.sqrt(variancia) : s < 0 ? (s + 1) / Math.sqrt(variancia) : 0;
  return 2 * (1 - normalAcumulada(Math.abs(z)));
}

function normalAcumulada(z) {   // aproximação de Abramowitz e Stegun (26.2.17)
  const t = 1 / (1 + 0.2316419 * z);
  const d = 0.3989422804014327 * Math.exp(-z * z / 2);
  return 1 - d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
}

function mediana(v) {
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function percentil(v, p) {
  const s = [...v].sort((a, b) => a - b);
  const x = (s.length - 1) * p, i = Math.floor(x), r = x - i;
  return i + 1 < s.length ? s[i] + (s[i + 1] - s[i]) * r : s[i];
}

// Série de um município para um tipo de pomar: [{ano, dia, borda, porChuvas}], com o ajuste da variedade
function serieDoMunicipio(serie, tipo, diasVariedade, primeiroAno) {
  if (!serie || !serie[tipo]) return [];
  const bordas = new Set(serie[tipo + 'b'] || []);
  const chuvas = new Set(serie[tipo + 'h'] || []);
  return serie[tipo].map((dia, i) => ({
    ano: primeiroAno + i,
    dia: bordas.has(i) ? null : dia + (diasVariedade || 0),
    borda: bordas.has(i),
    porChuvas: tipo !== 'i' && chuvas.has(i),
  }));
}

// Resumo da tendência de uma série: dias por década e se é firme (p < 0,05)
function resumoTendencia(pontos) {
  const validos = pontos.filter(p => p.dia != null);
  if (validos.length < 10) return null;
  const sen = tendenciaSen(validos.map(p => p.ano), validos.map(p => p.dia));
  const p = mannKendall(validos.map(p => p.dia));
  return { porDecada: sen.inclinacao * 10, sen, p, firme: p != null && p < 0.05 };
}
