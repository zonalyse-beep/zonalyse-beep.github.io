// Contrôles de cohérence après construction. Usage : node smoke.mjs <dossier data>
// Sort avec un code d'erreur si un contrôle échoue (bloque la publication automatique).
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const Z = await import(url.pathToFileURL(path.join(here, '..', '..', 'site', 'assets', 'zonalyse-core.js')).href);
const dir = process.argv[2];
const rd = (p) => JSON.parse(fs.readFileSync(path.join(dir, p), 'utf8'));
const meta = rd('meta.json'), bench = rd('bench.json'), benchCom = rd('bench_com.json');
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); };
check(meta.trades.length >= 60, 'catalogue des métiers incomplet');
check(Object.keys(meta.deps).length >= 100, 'départements manquants');
check(meta.france.pop > 6.5e7 && meta.france.pop < 7.2e7, 'population France incohérente');
const tB = meta.trades.findIndex((t) => t.id === 'boulangerie');
check(meta.france.n[tB] > 40000 && meta.france.n[tB] < 60000, 'nombre national de boulangeries incohérent');
const cases = [['35238', 'boulangerie', 80, 200], ['29039', 'boulangerie', 10, 40], ['75111', 'restauration-rapide', 300, 1500], ['23096', 'pharmacie', 3, 20]];
for (const [code, tid, lo, hi] of cases) {
  const dc = code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2);
  const s = Z.computeStudy({ meta, bench, benchCom, dep: rd(`d/${dc}.json`), points: null, code, tradeId: tid });
  check(s.m.nCom >= lo && s.m.nCom <= hi, `${tid} ${code} : ${s.m.nCom} hors de [${lo}, ${hi}]`);
  check(s.m.popR > 0 && s.mc.expected > 0, `${tid} ${code} : population ou repère manquant`);
  const html = Z.renderSnapshot(s) + Z.renderFull(s);
  check(!/NaN|undefined/.test(html), `${tid} ${code} : valeur manquante dans le rapport`);
}
if (fails.length) { console.error('ÉCHEC\n- ' + fails.join('\n- ')); process.exit(1); }
console.log('Contrôles OK (' + cases.length + ' études)');
