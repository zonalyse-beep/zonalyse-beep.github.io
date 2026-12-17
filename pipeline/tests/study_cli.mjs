// Usage : node study_cli.mjs <dossier data> <code commune> <métier> [--html sortie.html]
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const core = await import(path.join(here, '..', '..', 'site', 'assets', 'zonalyse-core.js'));
const [dataDir, code, tradeId, ...rest] = process.argv.slice(2);
const rd = (p) => JSON.parse(fs.readFileSync(path.join(dataDir, p), 'utf8'));
const meta = rd('meta.json');
const bench = rd('bench.json');
const benchCom = rd('bench_com.json');
const depCode = code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2);
const dep = rd(`d/${depCode}.json`);
const T = meta.trades.find((t) => t.id === tradeId);
const points = {};
for (const g of [tradeId, ...(T.ind || []), ...(T.cpl || [])]) {
  const f = path.join(dataDir, 'p', depCode, g + '.json');
  if (fs.existsSync(f)) points[g] = JSON.parse(fs.readFileSync(f, 'utf8'));
}
const s = core.computeStudy({ meta, bench, benchCom, dep, points, code, tradeId });
console.log('==', s.name, '/', T.nom, '| niveau:', s.levelText, '| R=', s.m.R, 'km | rang', s.m.rank, '| nR', s.m.nR, '| attendu', s.m.expected?.toFixed(2));
for (const k of core.keyFindings(s)) console.log(' -', k);
console.log(' voisins:', s.neighbours.slice(0, 5).map((n) => `${n.n} ${n.d.toFixed(1)}km gap=${n.gap.toFixed(1)}`).join(' | '));
const i = rest.indexOf('--html');
if (i >= 0) {
  const css = fs.readFileSync(path.join(here, '..', '..', 'site', 'assets', 'style.css'), 'utf8');
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>test</title><style>${css}</style></head><body><main class="z-report">${core.renderSnapshot(s)}${core.renderFull(s)}</main></body></html>`;
  fs.writeFileSync(rest[i + 1], html);
  console.log(' html ->', rest[i + 1]);
}
