'use strict';
/* Writes GAPS.md in plain English from the gap analysis. */

const mark = (x) => {
  if (x.noSite) return 'no site';
  if (typeof x.metric === 'number') return (x.has ? 'Yes' : 'No') + ' (' + x.metric + ')';
  if (typeof x.score === 'number') return String(x.score);
  if (x.choice) return x.choice;
  return x.has === true ? 'Yes' : x.has === false ? 'No' : '?';
};
const cell = (s) => String(s).replace(/\|/g, '/').replace(/\n/g, ' ');

function scorecard(a, comps) {
  const cols = comps.map((c) => c.name + (c.kind === 'exemplar' ? ' (elsewhere)' : ''));
  const lines = ['| Feature | ' + cols.map(cell).join(' | ') + ' | Our preview |', '|---|' + cols.map(() => '---|').join('') + '---|'];
  for (const r of a.rows) lines.push('| ' + cell(r.label) + ' | ' + comps.map((c) => mark(r.rivals[c.id])).join(' | ') + ' | ' + mark(r.ours) + ' |');
  return lines.join('\n');
}

function profile(a, c, site) {
  if (!c.website) return '- **' + c.name + '**: no website. Customers can only find it through Google Maps or by walking past.';
  if (!site) return '- **' + c.name + '**: not measured yet.';
  if (site.skipped) return '- **' + c.name + '**: not measured (' + site.skipped + ').';
  const has = a.rows.filter((r) => !r.needs && r.value >= 2 && r.rivals[c.id].has === true).map((r) => r.label);
  const lacks = a.rows.filter((r) => !r.needs && r.value >= 2 && r.rivals[c.id].has === false).map((r) => r.label);
  const m = site.metrics || {};
  const facts = 'home page ' + m.homeKB + ' KB in ' + m.homeRequests + ' requests, ' + m.thirdPartyRequests + ' requests to other companies' + (m.thirdPartyHosts && m.thirdPartyHosts.length ? ' (' + m.thirdPartyHosts.length + ' hosts)' : '') + ', ' + m.pagesMeasured + ' pages measured';
  return '- **' + c.name + '**' + (c.kind === 'exemplar' ? ' (strong site elsewhere, to learn from)' : '') + ': ' + facts + '.\n' +
    '  - Does well: ' + (has.length ? has.slice(0, 8).join('; ') : 'nothing on our list') + '.\n' +
    '  - Misses: ' + (lacks.length ? lacks.slice(0, 8).join('; ') : 'nothing on our list') + '.';
}

function list(rows, fmt) { return rows.length ? rows.map(fmt).join('\n') : '- Nothing.'; }

/* data: { analysis, competitors, measurements, copy, positions, reviewsGiven, judgeNote, area, trade, date, history } */
function render(d) {
  const a = d.analysis;
  const comps = d.competitors.competitors;
  const sites = new Map(d.measurements.sites.map((s) => [s.id, s]));
  const inGroups = ['MUST HAVE', 'OPENING', 'MATCH'].flatMap((g) => a.groups[g].map((r) => Object.assign({ g }, r)));
  const line = (r) => '- ' + r.label + ' (' + r.g + ', value ' + r.value + ', effort ' + r.effort + '): ' + r.reason + '.';
  const A = inGroups.filter((r) => r.list === 'A');
  const B = inGroups.filter((r) => r.list === 'B');
  const C = inGroups.filter((r) => r.list === 'C');
  const out = [];
  out.push('# Competitor gaps: ' + d.area + (d.trade ? ' (' + d.trade + ')' : ''));
  out.push('');
  out.push('Made ' + d.date + ' by `research/gaps.js`. Searches: ' + (d.competitors.searches || []).map((s) => '"' + s + '"').join(', ') + '.');
  out.push('Local rivals measured: ' + a.rivals.measuredLocal.length + ' of ' + a.rivals.local.length + (a.rivals.noWebsite.length ? ' (' + a.rivals.noWebsite.length + (a.rivals.noWebsite.length === 1 ? ' has' : ' have') + ' no website)' : '') + '. Strong sites from elsewhere: ' + a.rivals.exemplars.length + '.');
  out.push(d.judgeNote);
  out.push('');
  out.push('A website is only one input to Google ranking (relevance, distance and prominence). Nothing here promises a search position.');
  out.push('');
  if (a.stops.length) {
    out.push('## Stop: needs a decision first');
    out.push('');
    out.push(list(a.stops, (r) => '- ' + r.label + ' needs ' + r.needs + '. Core does not do this; decide that before going further.'));
    out.push('');
  }
  out.push('## Scorecard');
  out.push('');
  out.push('Yes / No from code and the judges. "?" means unknown. Numbers are scores (0 = none) or measured figures. Load times are not compared: our preview runs on this computer.');
  out.push('');
  out.push(scorecard(a, comps));
  out.push('');
  out.push('## Each rival');
  out.push('');
  out.push(comps.map((c) => profile(a, c, sites.get(c.id))).join('\n'));
  out.push('');
  out.push('## A. Changes to the skeleton we can make now');
  out.push('');
  out.push(list(A, line));
  out.push('');
  out.push('## B. Questions for the shop owner');
  out.push('');
  out.push('Nothing here goes on a site until the owner confirms it.');
  out.push('');
  out.push(list(B, (r) => line(r) + (r.ask ? ' Ask: ' + r.ask : '')));
  out.push('');
  out.push('## C. Owner jobs off the website');
  out.push('');
  out.push(list(C.map((r) => line(r)).concat((d.ownerJobs || []).map((j) => '- ' + j)), (x) => x));
  out.push('');
  out.push('## D. Ideas rejected, and why');
  out.push('');
  out.push(list(a.groups.SKIP, (r) => '- ' + r.label + ': ' + r.reason + '.'));
  out.push('');
  out.push('## Copy check on our built pages');
  out.push('');
  const cp = d.copy;
  if (!cp) out.push('- Not run (no built preview found).');
  else if (cp.clean) out.push('- No rival names, no runs of ' + 8 + '+ words shared with a rival page, and no best, cheapest or fastest claims.');
  else {
    cp.nameHits.forEach((h) => out.push('- Rival name "' + h.name + '" appears in ' + h.file + '.'));
    cp.runs.forEach((h) => out.push('- ' + h.words + ' words shared with ' + h.rival + ' in ' + h.file + ': "' + h.run + '".'));
    cp.superlatives.forEach((h) => out.push('- The claim word "' + h.word + '" appears in ' + h.file + '.'));
  }
  out.push('');
  if (d.positions && d.positions.length) {
    out.push('## Search positions (run by hand)');
    out.push('');
    const bySearch = {};
    d.positions.forEach((p) => { (bySearch[p.date + ' "' + p.search + '"'] = bySearch[p.date + ' "' + p.search + '"'] || []).push(p); });
    for (const [k, ps] of Object.entries(bySearch)) out.push('- ' + k + ': ' + ps.sort((x, y) => x.position - y.position).map((p) => p.position + '. ' + p.shop + (d.competitors.ourName && p.shop === d.competitors.ourName ? ' (ours)' : '')).join(', '));
    out.push('');
  }
  if (!d.reviewsGiven) { out.push('No review tally was given, so "customers want it" comes from the value in weights.json only.'); out.push(''); }
  if (d.history && d.history.length) {
    out.push('## Our preview, before and after');
    out.push('');
    const first = d.history[0];
    const last = d.history[d.history.length - 1];
    out.push('| Feature | Before (' + first.measuredAt.slice(0, 10) + ') | Now (' + last.measuredAt.slice(0, 10) + ') |');
    out.push('|---|---|---|');
    for (const k of Object.keys(last.features)) out.push('| ' + k + ' | ' + (first.features[k] ? 'Yes' : 'No') + ' | ' + (last.features[k] ? 'Yes' : 'No') + ' |');
    out.push('');
  }
  out.push('Groups: MUST HAVE = more than half of local rivals have it and we don\'t. OPENING = customers want it and half or fewer rivals have it. MATCH = a rival does it clearly better. SKIP = breaks our rules, or no sign customers want it. Each group is ordered by value divided by effort; change the numbers in weights.json and run gaps.js again.');
  return out.join('\n') + '\n';
}

module.exports = { render };
