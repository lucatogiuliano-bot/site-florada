/* semana.js – página "Tempo da semana": a semana prevista em cada município do cinturão (chuva e temperatura
   em relação ao normal),
   o cinturão no mapa e "como foi a semana passada" (previsto × medido).
   Lê dados/tempo/semana.json e dados/tempo/semana_passada.json (gravados pelos robôs).
   Precisa de modelo.js (graus-dia de Ometto) e de Leaflet. */

const NOMES_REGIAO = {
  TMG: 'Triângulo Mineiro', VOT: 'Votuporanga', SJO: 'São José do Rio Preto', BEB: 'Bebedouro',
  ALT: 'Altinópolis', MAT: 'Matão', DUA: 'Duartina', BRO: 'Brotas', PFE: 'Porto Ferreira',
  LIM: 'Limeira', AVA: 'Avaré', ITG: 'Itapetininga',
};
const ORDEM_REG = ['TMG', 'VOT', 'SJO', 'BEB', 'ALT', 'MAT', 'DUA', 'BRO', 'PFE', 'LIM', 'AVA', 'ITG'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const COR_AGUA = '#3D7EA6', COR_AGUA_CLARA = '#DCEAF2';

const sem = { mes: null, mesPassado: null, prev: null, passada: null, codigo: null, mapa: null, camadaMapa: null, variavel: 'chuva' };

const num = (v, casas = 0) => v == null ? '–' : Number(v).toFixed(casas).replace('.', ',');
const dataDe = iso => { const [a, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const ddmm = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const porExtenso = iso => { const d = dataDe(iso); return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`; };
function periodo(ini, fim) {
  const a = dataDe(ini), b = dataDe(fim);
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()} a ${porExtenso(fim)}` : `${porExtenso(ini)} a ${porExtenso(fim)}`;
}

async function lerJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(url);
  return r.json();
}

function terco(v, t) {
  if (v == null || !t || t[0] == null) return null;
  return v < t[0] ? 'abaixo' : v > t[1] ? 'acima' : 'dentro';
}
const TEXTO_TERCO = { abaixo: 'abaixo do normal', dentro: 'perto do normal', acima: 'acima do normal' };

// ---------- desenhos ----------

// Pluviômetro: água até a chuva prevista, faixa do normal (terço do meio) e o traço do normal
function pluviometro(chuva, normal, tercos, rotulo) {
  const topo = Math.max(chuva || 0, normal || 0, (tercos && tercos[1]) || 0) * 1.15 || 10;
  const A = 220, y0 = 28, y1 = 200, x0 = 46, x1 = 104;
  const y = v => y1 - (v / topo) * (y1 - y0);
  let s = `<svg class="pluviometro" viewBox="0 0 190 ${A}" role="img" aria-label="${rotulo}: ${num(chuva)} mm previstos, normal ${num(normal)} mm">`;
  s += `<path d="M${x0 - 8} ${y0 - 10}h${x1 - x0 + 16}l-8 10h${-(x1 - x0)}z" fill="#E8ECE7" stroke="#8D978C"/>`;
  s += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="4" fill="#F7F9F6" stroke="#8D978C" stroke-width="1.5"/>`;
  if (tercos && tercos[0] != null)
    s += `<rect x="${x0}" y="${y(tercos[1])}" width="${x1 - x0}" height="${y(tercos[0]) - y(tercos[1])}" fill="#EEF2EC"/>`;
  if (chuva != null) {
    const ya = y(chuva);
    s += `<rect x="${x0 + 1}" y="${ya}" width="${x1 - x0 - 2}" height="${y1 - ya - 1}" rx="3" fill="${COR_AGUA}" fill-opacity=".85"/>`
       + `<path d="M${x0 + 1} ${ya + 2}q7 -4 14 0t14 0t14 0t14 0" fill="none" stroke="#fff" stroke-opacity=".6"/>`;
  }
  for (let k = 1; k <= 4; k++) { const yy = y1 - k * (y1 - y0) / 5; s += `<line x1="${x0}" x2="${x0 + 8}" y1="${yy}" y2="${yy}" stroke="#8D978C"/>`; }
  if (normal != null) {
    const yn = y(normal);
    s += `<line x1="${x0 - 6}" x2="${x1 + 6}" y1="${yn}" y2="${yn}" stroke="#262A24" stroke-width="1.6" stroke-dasharray="4 3"/>`
       + `<text x="${x1 + 10}" y="${yn + 4}" font-size="13" fill="#262A24">normal ${num(normal)}</text>`;
  }
  if (chuva != null) s += `<text x="${x1 + 10}" y="${y(chuva) + (Math.abs(y(chuva) - y(normal || 0)) < 16 ? -10 : 4)}" font-size="14" font-weight="700" fill="${COR_AGUA}">${num(chuva)} mm</text>`;
  s += `<text x="${(x0 + x1) / 2}" y="${A - 4}" font-size="13" text-anchor="middle" fill="#5A6257">${rotulo}</text></svg>`;
  return s;
}

// Termômetro da anomalia: o meio é o normal; para cima, mais quente; para baixo, mais frio
function termometro(anom, rotulo) {
  const A = 220, yc = 112, esc = 20;            // 20 px por grau, até ±4 °C
  const lim = v => Math.max(-4.4, Math.min(4.4, v));
  const cor = corTemp(anom);
  let s = `<svg class="pluviometro" viewBox="0 0 190 ${A}" role="img" aria-label="${rotulo}: ${anom == null ? 'sem dado' : (anom >= 0 ? '+' : '') + num(anom, 1) + ' °C em relação ao normal'}">`;
  s += `<rect x="62" y="18" width="26" height="182" rx="13" fill="#F7F9F6" stroke="#8D978C" stroke-width="1.5"/>`;
  for (let g = -4; g <= 4; g++) {
    const y = yc - g * esc;
    s += `<line x1="${g ? 88 : 54}" x2="${g ? 96 : 104}" y1="${y}" y2="${y}" stroke="${g ? '#8D978C' : '#262A24'}" stroke-width="${g ? 1 : 1.6}"${g ? '' : ' stroke-dasharray="4 3"'}/>`;
    if (g && g % 2 === 0) s += `<text x="100" y="${y + 4}" font-size="11" fill="#5A6257">${g > 0 ? '+' : '−'}${Math.abs(g)}</text>`;
  }
  s += `<text x="108" y="${yc + 4}" font-size="13" fill="#262A24">normal</text>`;
  if (anom != null) {
    const ya = yc - lim(anom) * esc;
    s += `<rect x="67" y="${Math.min(ya, yc)}" width="16" height="${Math.max(2, Math.abs(ya - yc))}" rx="5" fill="${cor}"/>`
       + `<circle cx="75" cy="${ya}" r="9" fill="${cor}" stroke="#fff" stroke-width="2"/>`
       + `<text x="${anom >= 0 ? 20 : 20}" y="${ya + 5}" font-size="14" font-weight="700" fill="${corTexto(anom)}" text-anchor="start">${anom >= 0 ? '+' : '−'}${num(Math.abs(anom), 1)}°</text>`;
  }
  s += `<text x="75" y="${A - 4}" font-size="13" text-anchor="middle" fill="#5A6257">${rotulo}</text></svg>`;
  return s;
}

// Temperatura média da semana (média de máximas e mínimas) menos a do normal
const tmedia = (tx, tn) => tx == null || tn == null ? null : (tx + tn) / 2;
function anomaliaTemp(sem7) { const a = tmedia(sem7.tmax, sem7.tmin), b = tmedia(sem7.tmax_normal, sem7.tmin_normal); return a == null || b == null ? null : a - b; }
function classeTemp(an) { return an == null ? null : an > 1 ? 'quente' : an < -1 ? 'frio' : 'normal'; }
const TEXTO_TEMP = { quente: 'mais quente que o normal', normal: 'perto do normal', frio: 'mais fria que o normal' };
function corTemp(an) {
  if (an == null) return '#BDBDBD';
  const t = Math.max(-1, Math.min(1, an / 3));
  const fim = t >= 0 ? [200, 100, 26] : [47, 111, 152], meio = [205, 210, 204];
  const k = Math.abs(t);
  return `rgb(${meio.map((v, j) => Math.round(v + (fim[j] - v) * k)).join(',')})`;
}

function corTexto(an) { return an == null ? '#5A6257' : an > 1 ? '#B4581A' : an < -1 ? '#2F6F98' : '#262A24'; }


// ---------- os três modelos ----------

const NOMES_MOD = { ecmwf: 'ECMWF', gfs: 'GFS', icon: 'ICON' };
const ORIGEM_MOD = { ecmwf: 'Europa', gfs: 'Estados Unidos', icon: 'Alemanha' };

function blocoModelos(m) {
  const mods = m.modelos || {};
  const ks = Object.keys(mods);
  if (ks.length < 2) return '';
  const s = m.semana;
  const nt = tmedia(s.tmax_normal, s.tmin_normal);
  const linhas = ks.map(k => {
    const x = mods[k], t = terco(x.chuva, s.chuva_tercos), an = tmedia(x.tmax, x.tmin) == null || nt == null ? null : tmedia(x.tmax, x.tmin) - nt;
    return { k, chuva: x.chuva, t, an, ct: classeTemp(an) };
  });
  const topo = Math.max(...linhas.map(l => l.chuva || 0), s.chuva || 0, s.chuva_normal || 0) * 1.08 || 1;
  const tercos = linhas.map(l => l.t).filter(Boolean), temps = linhas.map(l => l.ct).filter(Boolean);
  const iguais = v => v.length === ks.length && v.every(x => x === v[0]);
  const fraseChuva = iguais(tercos) ? `Os ${ks.length} modelos concordam: chuva ${TEXTO_TERCO[tercos[0]]}.`
    : `Os modelos não concordam na chuva (${linhas.map(l => `${NOMES_MOD[l.k]}: ${l.t ? TEXTO_TERCO[l.t] : '–'}`).join('; ')}), então a previsão é mais incerta.`;
  const fraseTemp = iguais(temps) ? `Na temperatura, todos indicam semana ${TEXTO_TEMP[temps[0]]}.`
    : 'Na temperatura, eles divergem.';
  return `<div class="modelos-semana">
      <h3>O que dizem os três modelos</h3>
      <ul class="barras-semana modelos">${linhas.map(l => `<li><span><b>${NOMES_MOD[l.k]}</b> <small>${ORIGEM_MOD[l.k]}</small></span>
        <span class="bs-barra"><span class="bs-valor med" style="width:${(100 * (l.chuva || 0) / topo).toFixed(1)}%"></span><span class="reg-normal" style="left:${(100 * (s.chuva_normal || 0) / topo).toFixed(1)}%"></span></span>
        <b>${num(l.chuva)} mm</b><b class="mod-temp" style="color:${corTexto(l.an)}">${l.an == null ? '–' : (l.an >= 0 ? '+' : '−') + num(Math.abs(l.an), 1) + ' °C'}</b></li>`).join('')}
        <li class="media-mod"><span><b>Média</b> <small>a previsão do site</small></span>
        <span class="bs-barra"><span class="bs-valor prev-media" style="width:${(100 * (s.chuva || 0) / topo).toFixed(1)}%"></span><span class="reg-normal" style="left:${(100 * (s.chuva_normal || 0) / topo).toFixed(1)}%"></span></span>
        <b>${num(s.chuva)} mm</b><b class="mod-temp" style="color:${corTexto(anomaliaTemp(s))}">${anomaliaTemp(s) == null ? '–' : (anomaliaTemp(s) >= 0 ? '+' : '−') + num(Math.abs(anomaliaTemp(s)), 1) + ' °C'}</b></li>
      </ul>
      <p>${fraseChuva} ${fraseTemp}</p>
      <p class="nota">Barra: chuva da semana; traço: o normal (${num(s.chuva_normal)} mm). À direita, a temperatura média em relação ao normal. A média dos modelos costuma errar menos que cada um sozinho; a revisão das semanas mostra qual acerta mais no cinturão.</p>
    </div>`;
}

// ---------- o que significa para o pomar ----------

function significado(m) {
  const d0 = dataDe(m.datas[0]);
  const doy = Math.round((d0 - Date.UTC(d0.getUTCFullYear(), 0, 1)) / 864e5) + 1;
  const s = m.semana, an = anomaliaTemp(s), tc = terco(s.chuva, s.chuva_tercos);
  const itens = [];
  if (doy >= 82 && doy <= 172) {
    itens.push(['Época da indução', 'Do fim de março ao fim de junho, noites frias e solo secando preparam as gemas para florir. ' +
      (tc === 'acima' ? 'Uma semana mais chuvosa que o normal nesta época pode fazer a planta brotar folhas novas fora de hora.' :
       an != null && an < -1 ? 'Uma semana mais fria que o normal ajuda a preparar a florada.' :
       an != null && an > 1 ? 'Uma semana mais quente que o normal atrasa um pouco esse preparo.' :
       'A semana não foge muito do normal para a época.')]);
  } else if (doy > 172 && doy <= 304) {
    itens.push(['Época da florada', s.chuva != null && s.chuva >= 20
      ? `Depois de 21 de junho, o pomar de sequeiro espera a chuva para florir. Com ${num(s.chuva)} mm previstos na semana, se uns 20 mm vierem juntos em poucos dias, os pomares de sequeiro que ainda não floresceram devem acordar (Soares-Colletti, Alvares e Sentelhas, 2016).`
      : `Depois de 21 de junho, o pomar de sequeiro espera a chuva para florir. Com só ${num(s.chuva)} mm previstos na semana, os pomares de sequeiro que ainda não floresceram devem continuar esperando.`]);
    const gd = s.tmax != null && s.tmin != null ? 7 * grausDiaOmetto(s.tmax, s.tmin, 13, 36) : null;
    if (gd != null) itens.push(['Calor da semana', `Cerca de ${num(gd)} graus-dia (Ometto, 1981). Num pomar que já recebeu água, o botão precisa de uns 200 para chegar à plena florada, então ${an > 1 ? 'uma semana mais quente que o normal adianta o botão' : an < -1 ? 'uma semana mais fria que o normal segura o botão' : 'o botão anda no ritmo normal'}.`]);
  } else {
    itens.push(['Fora da época da florada', 'De novembro a março o pomar está pegando e enchendo os frutos. O que mais pesa nessa época é a água no solo e o calor.']);
  }
  if (s.chuva != null && s.eto != null) {
    const perda = 0.7 * s.eto, saldo = s.chuva - perda;   // o pomar usa uns 70 % da evaporação de referência
    itens.push(['Água no solo', saldo >= 0
      ? `Com ${num(s.chuva)} mm de chuva e um gasto de uns ${num(perda)} mm de água pelo pomar na semana, sobra água: o solo do sequeiro tende a encher.`
      : `Com ${num(s.chuva)} mm de chuva e um gasto de uns ${num(perda)} mm de água pelo pomar na semana, faltam ${num(-saldo)} mm: o solo do sequeiro tende a secar.`]);
  }
  const mes = d0.getUTCMonth() + 1;
  if (mes >= 5 && mes <= 9 && s.tmin != null && s.tmin <= 8)
    itens.unshift(['Atenção ao frio', `Mínimas de ${num(s.tmin, 1)} °C em média na semana. Em baixada, pode gear.`]);
  return itens;
}

// ---------- município ----------

function mostrarMunicipio(codigo) {
  const m = sem.prev.municipios[codigo];
  const caixa = document.getElementById('semana-municipio');
  if (!m) { caixa.innerHTML = ''; return; }
  sem.codigo = codigo;
  try { localStorage.setItem('semana-municipio', codigo); } catch (e) { /* sem armazenamento */ }
  const s = m.semana, tc = terco(s.chuva, s.chuva_tercos), an = anomaliaTemp(s), ct = classeTemp(an);
  const difChuva = s.chuva != null && s.chuva_normal ? s.chuva - s.chuva_normal : null;
  caixa.innerHTML = `
    <h3 class="semana-nome">${m.n} (${m.uf}) <span>${periodo(m.datas[0], m.datas[6])}</span></h3>
    <div class="semana-medidores">
      <div class="medidor">
        ${pluviometro(s.chuva, s.chuva_normal, s.chuva_tercos, 'chuva da semana')}
        <div>
          <span class="medidor-rotulo">Chuva</span>
          <span class="medidor-veredito ${tc || ''}">${tc ? TEXTO_TERCO[tc] : 'sem dado'}</span>
          <p>${num(s.chuva)} mm previstos para a semana. O normal destes dias é ${num(s.chuva_normal)} mm${difChuva == null ? '' : `, então são ${num(Math.abs(difChuva))} mm ${difChuva >= 0 ? 'a mais' : 'a menos'}`}.</p>
          <p class="nota">Entre ${num(s.chuva_tercos[0])} e ${num(s.chuva_tercos[1])} mm é uma semana normal (o terço do meio de 1996–2025).</p>
        </div>
      </div>
      <div class="medidor">
        ${termometro(an, 'temperatura da semana')}
        <div>
          <span class="medidor-rotulo">Temperatura</span>
          <span class="medidor-veredito t-${ct || ''}">${ct ? TEXTO_TEMP[ct] : 'sem dado'}</span>
          <p>Média de ${num(tmedia(s.tmax, s.tmin), 1)} °C, ${an == null ? '' : Math.abs(an) < 0.1 ? 'igual ao normal' : `${num(Math.abs(an), 1)} °C ${an > 0 ? 'acima' : 'abaixo'} do normal`}. Máximas perto de ${num(s.tmax)} °C (normal ${num(s.tmax_normal)} °C) e mínimas de ${num(s.tmin)} °C (normal ${num(s.tmin_normal)} °C).</p>
          <p class="nota">Até 1 °C para cima ou para baixo conta como perto do normal.</p>
        </div>
      </div>
    </div>
    ${blocoModelos(m)}
    <div class="significado">
      <h3>O que isso quer dizer para o pomar</h3>
      <dl>${significado(m).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
    </div>`;
  mostrarPassadaMunicipio(codigo);
  mostrarMes(codigo);
  realcarNoMapa();
}


// ---------- as próximas 4 semanas (ECMWF EC46) ----------

function cartaoSemanaMes(s, k, ini, fim) {
  const tc = terco(s.chuva, s.chuva_tercos), an = anomaliaTemp(s), ct = classeTemp(an);
  const topo = Math.max(s.chuva || 0, s.chuva_normal || 0, (s.chuva_tercos || [0, 0])[1] || 0) * 1.1 || 1;
  return `<li class="cartao-mes">
      <span class="mes-semana">${k === 4 ? 'As 4 semanas' : `${k + 1}ª semana`}</span>
      <span class="mes-datas">${ddmm(ini)} a ${ddmm(fim)}</span>
      <span class="mes-rotulo">Chuva</span>
      <span class="mes-veredito ${tc || ''}">${tc ? TEXTO_TERCO[tc] : 'sem dado'}</span>
      <span class="bs-barra"><span class="bs-valor med" style="width:${(100 * (s.chuva || 0) / topo).toFixed(1)}%"></span><span class="reg-normal" style="left:${(100 * (s.chuva_normal || 0) / topo).toFixed(1)}%"></span></span>
      <span class="mes-num">${num(s.chuva)} mm <small>normal ${num(s.chuva_normal)}</small></span>
      <span class="mes-rotulo">Temperatura</span>
      <span class="mes-veredito t-${ct || ''}">${ct ? (an >= 0 ? '+' : '−') + num(Math.abs(an), 1) + ' °C' : '–'}</span>
      <span class="mes-num"><small>${ct ? TEXTO_TEMP[ct] : ''}</small></span>
    </li>`;
}

function mostrarMes(codigo) {
  const caixa = document.getElementById('mes-municipio');
  if (!caixa) return;
  if (!sem.mes || !sem.mes.municipios[codigo]) {
    caixa.innerHTML = '<p>A previsão das próximas 4 semanas sai na segunda-feira, junto com a da semana.</p>';
    return;
  }
  const m = sem.mes.municipios[codigo], S = sem.mes.semanas;
  const tot = m.total, tc = terco(tot.chuva, tot.chuva_tercos), an = anomaliaTemp(tot);
  caixa.innerHTML = `
    <p class="semana-frase">${m.n}, de ${periodo(sem.mes.inicio, sem.mes.fim)}: ${tc ? `chuva <b>${TEXTO_TERCO[tc]}</b> nas 4 semanas` : 'chuva sem previsão'} (${num(tot.chuva)} mm, normal ${num(tot.chuva_normal)} mm) e temperatura ${an == null ? '–' : `<b>${TEXTO_TEMP[classeTemp(an)]}</b> (${an >= 0 ? '+' : '−'}${num(Math.abs(an), 1)} °C)`}.</p>
    <ol class="mes-semanas">${m.semanas.map((s, k) => cartaoSemanaMes(s, k, S[k][0], S[k][1])).join('')}${cartaoSemanaMes(tot, 4, sem.mes.inicio, sem.mes.fim)}</ol>
    <p class="nota">Quanto mais longe a semana, menos a previsão acerta: a 1ª semana é bem mais confiável que a 4ª. Use as semanas 3 e 4 como tendência, não como data marcada.</p>
    ${passadoMes(codigo)}`;
}

function passadoMes(codigo) {
  const P = sem.mesPassado;
  if (!P || !P.municipios[codigo]) return '';
  const p = P.municipios[codigo], pl = P.placar;
  const linha = (x, rot) => {
    const ok = x.terco_prev && x.terco_medido ? x.terco_prev === x.terco_medido : null;
    return `<tr><td>${rot}</td><td class="n">${num(x.chuva_prev)}</td><td class="n agua">${num(x.chuva_medida)}</td><td class="n">${num(x.chuva_normal)}</td>
      <td>${ok == null ? '–' : ok ? '<span class="certo">acertou</span>' : `<span class="errado">errou</span> (veio ${TEXTO_TERCO[x.terco_medido]})`}</td></tr>`;
  };
  return `<h3>Como foram as 4 semanas de ${periodo(P.inicio, P.fim)}</h3>
    <div class="tabela"><table>
      <thead><tr><th>Semana</th><th class="n">Prevista (mm)</th><th class="n">Medida (mm)</th><th class="n">Normal (mm)</th><th>Tipo de semana</th></tr></thead>
      <tbody>${p.semanas.map((x, k) => linha(x, `${k + 1}ª semana`)).join('')}${linha(p.total, 'As 4 juntas')}</tbody>
    </table></div>
    <p class="nota">No cinturão, a previsão acertou o tipo de semana na chuva em ${pl.semanas.map((x, k) => `${x.chuva_certo} de ${x.chuva_n} municípios na ${k + 1}ª semana`).join(', ')}. Por acaso, daria 1 em 3.</p>`;
}

// ---------- cinturão ----------

function corTerco(t) { return t === 'acima' ? '#2F6F98' : t === 'dentro' ? '#A9CBDD' : t === 'abaixo' ? '#E9B36A' : '#EEEEEE'; }
function corDoMunicipio(m) {
  if (!m) return '#EEEEEE';
  return sem.variavel === 'temp' ? corTemp(anomaliaTemp(m.semana)) : corTerco(terco(m.semana.chuva, m.semana.chuva_tercos));
}
function realcarNoMapa() {
  if (!sem.camadaMapa) return;
  sem.camadaMapa.eachLayer(l => {
    const sel = l.feature && String(l.feature.properties.c) === sem.codigo;
    l.setStyle({ fillColor: corDoMunicipio(sem.prev.municipios[String(l.feature.properties.c)]), weight: sel ? 2.5 : 0.6, color: sel ? '#262A24' : '#fff' });
    if (sel) l.bringToFront();
  });
}
function desenharLegendaMapa() {
  document.getElementById('legenda-semana').innerHTML = sem.variavel === 'temp'
    ? `<div class="legenda-titulo">Temperatura média da semana em relação ao normal</div>
       <div class="legenda-barra" style="background:linear-gradient(90deg,${[-3, -1.5, 0, 1.5, 3].map(corTemp).join(',')})"></div>
       <div class="legenda-marcas"><span style="left:0">3 °C mais fria</span><span style="left:50%">normal</span><span style="left:100%">3 °C mais quente</span></div>`
    : `<div class="legenda-terco">
        <span><span class="quadrado" style="background:#E9B36A"></span> chuva abaixo do normal</span>
        <span><span class="quadrado" style="background:#A9CBDD"></span> perto do normal</span>
        <span><span class="quadrado" style="background:#2F6F98"></span> acima do normal</span></div>`;
}

async function desenharMapa() {
  const geo = await lerJSON('dados/mapas/cinturao.json');
  sem.mapa = L.map('mapa-semana', { scrollWheelZoom: false, zoomSnap: 0.25 });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 12, opacity: 0.5,
    attribution: '&copy; colaboradores do <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(sem.mapa);
  sem.camadaMapa = L.geoJSON(geo, {
    style: f => ({ fillColor: corDoMunicipio(sem.prev.municipios[String(f.properties.c)]), fillOpacity: 0.9, color: '#fff', weight: 0.6 }),
    onEachFeature: (f, camada) => {
      const m = sem.prev.municipios[String(f.properties.c)];
      if (!m) return;
      const an = anomaliaTemp(m.semana);
      camada.bindTooltip(`<b>${m.n}</b><br>Chuva: ${num(m.semana.chuva)} mm (normal ${num(m.semana.chuva_normal)})<br>Temperatura: ${an == null ? '–' : (an >= 0 ? '+' : '−') + num(Math.abs(an), 1) + ' °C do normal'}`, { sticky: true });
      camada.on('click', () => escolher(String(f.properties.c)));
    },
  }).addTo(sem.mapa);
  sem.mapa.fitBounds(sem.camadaMapa.getBounds(), { padding: [8, 8] });
  document.querySelectorAll('input[name="variavel-semana"]').forEach(r => r.addEventListener('change', () => {
    sem.variavel = r.value; desenharLegendaMapa(); realcarNoMapa();
  }));
  desenharLegendaMapa();
}

function desenharRegioes() {
  const r = sem.prev.regioes, ms = Object.values(sem.prev.municipios);
  const topo = Math.max(...ORDEM_REG.map(k => Math.max(r[k].chuva || 0, r[k].chuva_normal || 0))) * 1.08;
  document.getElementById('regioes-semana').innerHTML = ORDEM_REG.map(k => {
    const v = r[k], w = x => `${(100 * (x || 0) / topo).toFixed(1)}%`;
    const ans = ms.filter(m => m.cint === k).map(m => anomaliaTemp(m.semana)).filter(a => a != null);
    const an = ans.length ? ans.reduce((a, b) => a + b, 0) / ans.length : null;
    return `<li><span class="reg-nome">${NOMES_REGIAO[k]}</span>
      <span class="reg-barra"><span class="reg-prev" style="width:${w(v.chuva)}"></span><span class="reg-normal" style="left:${w(v.chuva_normal)}" title="normal"></span></span>
      <span class="reg-valor">${num(v.chuva)} mm <span>normal ${num(v.chuva_normal)}</span></span>
      <span class="reg-temp" style="color:${corTexto(an)}">${an == null ? '–' : (an >= 0 ? '+' : '−') + num(Math.abs(an), 1) + '°'}</span></li>`;
  }).join('');
}

function fraseCinturao() {
  const ms = Object.values(sem.prev.municipios);
  const n = { abaixo: 0, dentro: 0, acima: 0 };
  ms.forEach(m => { const t = terco(m.semana.chuva, m.semana.chuva_tercos); if (t) n[t]++; });
  const media = f => { const v = ms.map(f).filter(x => x != null); return v.reduce((a, b) => a + b, 0) / v.length; };
  const dom = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
  const an = media(m => anomaliaTemp(m.semana));
  return `Semana de ${periodo(sem.prev.inicio, sem.prev.fim)}, nos ${ms.length} municípios do cinturão citrícola. ` +
    `Chuva ${TEXTO_TERCO[dom]} em ${n[dom]} municípios: em média ${num(media(m => m.semana.chuva))} mm, contra ${num(media(m => m.semana.chuva_normal))} mm num ano normal. ` +
    `Temperatura ${Math.abs(an) <= 1 ? 'perto do normal' : an > 0 ? 'acima do normal' : 'abaixo do normal'} (${an >= 0 ? '+' : '−'}${num(Math.abs(an), 1)} °C na média).`;
}

// ---------- semana passada ----------

function semanaMedida(p) {   // totais medidos e normais da semana, a partir dos dias
  const soma = v => v.some(x => x == null) ? null : v.reduce((a, b) => a + b, 0);
  const med = v => { const x = v.filter(y => y != null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
  const anPrev = tmedia(med(p.prev.tmax), med(p.prev.tmin)) - tmedia(med(p.normal.tmax), med(p.normal.tmin));
  const tMed = tmedia(med(p.medido.tmax), med(p.medido.tmin));
  const anMed = tMed == null ? null : tMed - tmedia(med(p.normal.tmax), med(p.normal.tmin));
  return { anPrev, anMed, chuvaNormal: soma(p.normal.chuva) };
}

function barrasSemana(linhas, topo) {
  return `<ul class="barras-semana">${linhas.map(([rot, v, cls]) => `<li><span>${rot}</span>
    <span class="bs-barra"><span class="bs-valor ${cls}" style="width:${(100 * (v || 0) / topo).toFixed(1)}%"></span></span>
    <b>${num(v)} mm</b></li>`).join('')}</ul>`;
}

function mostrarPassadaMunicipio(codigo) {
  const caixa = document.getElementById('passada-municipio');
  if (!caixa) return;
  if (!sem.passada) { caixa.innerHTML = ''; return; }
  const p = sem.passada.municipios[codigo];
  if (!p) { caixa.innerHTML = '<p class="nota">Sem comparação para este município.</p>'; return; }
  const s = p.semana, w = semanaMedida(p);
  const acertouChuva = s.terco_prev && s.terco_medido ? s.terco_prev === s.terco_medido : null;
  const cp = classeTemp(w.anPrev), cm = classeTemp(w.anMed);
  const estimado = (p.situacao || []).includes('e');
  const fonte = estimado ? 'estimativa da NASA POWER (não há estação perto)' : `estações do CIIAGRO/IAC (${p.fonte_chuva.map(f => f.replace('CIIAGRO ', '')).join(', ')})`;
  const topo = Math.max(s.chuva_prev || 0, s.chuva_medida || 0, s.chuva_normal || 0) * 1.05 || 1;
  caixa.innerHTML = `
    <h3>${p.n}: o que se previu e o que aconteceu</h3>
    <div class="passada-duas">
      <div>
        <span class="medidor-rotulo">Chuva</span>
        ${barrasSemana([['Prevista', s.chuva_prev, 'prev'], ['Medida', s.chuva_medida, 'med'], ['Normal', s.chuva_normal, 'norm']], topo)}
        <p>${acertouChuva == null ? '' : acertouChuva
          ? `<span class="certo">Acertou:</span> a semana foi de chuva ${TEXTO_TERCO[s.terco_medido]}, como previsto.`
          : `<span class="errado">Errou:</span> a previsão era de chuva ${TEXTO_TERCO[s.terco_prev]} e veio ${TEXTO_TERCO[s.terco_medido]}.`}</p>
      </div>
      <div>
        <span class="medidor-rotulo">Temperatura em relação ao normal</span>
        <ul class="barras-semana temp">
          <li><span>Prevista</span><b style="color:${corTexto(w.anPrev)}">${w.anPrev == null ? '–' : (w.anPrev >= 0 ? '+' : '−') + num(Math.abs(w.anPrev), 1) + ' °C'}</b></li>
          <li><span>Medida</span><b style="color:${corTexto(w.anMed)}">${w.anMed == null ? '–' : (w.anMed >= 0 ? '+' : '−') + num(Math.abs(w.anMed), 1) + ' °C'}</b></li>
        </ul>
        <p>${cp && cm ? (cp === cm ? `<span class="certo">Acertou:</span> semana ${TEXTO_TEMP[cm]}, como previsto.`
          : `<span class="errado">Errou:</span> esperava semana ${TEXTO_TEMP[cp]} e ela foi ${TEXTO_TEMP[cm]}.`) : ''}</p>
      </div>
    </div>
    <p class="nota">Medido: ${fonte}.</p>`;
}

function placarModelos(P) {
  const pm = P.placar_modelos || {};
  const ks = ['media', 'ecmwf', 'gfs', 'icon'].filter(k => pm[k]);
  if (ks.length < 2) return '';
  const melhor = ks.reduce((a, b) => (pm[b].terco_certo / pm[b].municipios > pm[a].terco_certo / pm[a].municipios ? b : a));
  const nome = k => k === 'media' ? 'Média dos modelos' : `${NOMES_MOD[k]} (${ORIGEM_MOD[k]})`;
  return `<h3>Quem acertou mais nesta semana</h3>
    <div class="tabela"><table class="placar-modelos">
      <thead><tr><th>Previsão</th><th class="n">Acertou o tipo de semana (chuva)</th><th class="n">Erro médio da chuva</th><th class="n">Erro médio da temperatura</th></tr></thead>
      <tbody>${ks.map(k => `<tr class="${k === melhor ? 'melhor' : ''}"><td>${nome(k)}</td>
        <td class="n">${pm[k].terco_certo} de ${pm[k].municipios}</td><td class="n">${num(pm[k].erro_medio_chuva_semana_mm)} mm</td><td class="n">${num(pm[k].erro_medio_tmed_c, 1)} °C</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="nota">Uma semana só não diz qual modelo é melhor: o placar vale com muitas semanas somadas.</p>`;
}

function mostrarPassadaCinturao() {
  const caixa = document.getElementById('passada-cinturao');
  const P = sem.passada;
  const titulo = document.getElementById('secao-passada').querySelector('.passada-titulo');
  if (!P) {
    titulo.textContent = 'Como foi a semana passada';
    caixa.innerHTML = '<p>A primeira comparação entre o previsto e o medido sai quando a semana guardada estiver completa nas estações.</p>';
    return;
  }
  titulo.textContent = `Como foi a semana de ${periodo(P.inicio, P.fim)}`;
  const [certo, total] = P.resumo.terco_da_chuva_certo.split(' de ').map(Number);
  let tCerto = 0, tTotal = 0;
  Object.values(P.municipios).forEach(p => {
    const w = semanaMedida(p), a = classeTemp(w.anPrev), b = classeTemp(w.anMed);
    if (a && b) { tTotal++; tCerto += a === b; }
  });
  const R = P.regioes || {};
  const reg = ORDEM_REG.filter(k => R[k]).map(k => `<li><span class="reg-nome">${NOMES_REGIAO[k]}</span>
      <span class="reg-par"><span>prevista <b>${num(R[k].chuva_prev)}</b></span><span>medida <b class="agua">${num(R[k].chuva_medida)}</b></span><span>normal ${num(R[k].chuva_normal)}</span></span></li>`).join('');
  caixa.innerHTML = `
    <div class="placar">
      <div><span class="resumo-rotulo">Acertou se a semana seria seca, normal ou chuvosa</span><span class="resumo-valor">${certo} de ${total} municípios</span></div>
      <div><span class="resumo-rotulo">Acertou se seria quente, normal ou fria</span><span class="resumo-valor">${tCerto} de ${tTotal} municípios</span></div>
    </div>
    ${placarModelos(P)}
    <p class="nota">Por acaso, cada um desses acertos aconteceria em mais ou menos 1 de cada 3 municípios. Chuva de verão cai em pancadas, e a previsão acerta melhor a região do que o sítio.</p>
    <h3>Chuva da semana por região (mm)</h3>
    <ul class="regioes-passada">${reg}</ul>`;
}

// ---------- montagem ----------

function escolher(codigo) {
  const m = sem.prev.municipios[codigo];
  if (!m) return;
  document.getElementById('busca-semana').value = `${m.n} (${m.uf})`;
  mostrarMunicipio(codigo);
}

async function iniciarSemana() {
  try {
    sem.prev = await lerJSON('dados/tempo/semana.json');
  } catch (e) {
    document.getElementById('semana-municipio').innerHTML = '<p>A previsão da semana não pôde ser lida agora. Tente de novo mais tarde.</p>';
    return;
  }
  try { sem.passada = await lerJSON('dados/tempo/semana_passada.json'); } catch (e) { sem.passada = null; }
  try { sem.mes = await lerJSON('dados/tempo/mes.json'); } catch (e) { sem.mes = null; }
  try { sem.mesPassado = await lerJSON('dados/tempo/mes_passado.json'); } catch (e) { sem.mesPassado = null; }

  const atualizado = new Date(sem.prev.gerado_em);
  document.getElementById('semana-abertura').textContent = fraseCinturao();
  document.getElementById('semana-atualizado').textContent =
    `Previsão da semana (média de ECMWF, GFS e ICON), feita em ${atualizado.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })} às ` +
    `${atualizado.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}.`;

  const lista = document.getElementById('lista-semana'), porNome = {};
  Object.entries(sem.prev.municipios).sort((a, b) => a[1].n.localeCompare(b[1].n, 'pt-BR')).forEach(([c, m]) => {
    const r = `${m.n} (${m.uf})`; porNome[r] = c; lista.append(new Option(r));
  });
  const entrada = document.getElementById('busca-semana');
  entrada.addEventListener('change', () => { const c = porNome[entrada.value.trim()]; if (c) escolher(c); });

  desenharRegioes();
  mostrarPassadaCinturao();
  let inicial = null;
  try { inicial = localStorage.getItem('semana-municipio'); } catch (e) { /* sem armazenamento */ }
  if (typeof L !== 'undefined') await desenharMapa();
  escolher(inicial && sem.prev.municipios[inicial] ? inicial : '3526902');
}

iniciarSemana();
