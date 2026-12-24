'use strict';
/* Gap analysis. All counting, sums and comparisons are here, in code.
   Groups:
     MUST HAVE  more than half of local rivals have it and we don't
     OPENING    customers want it, we don't have it, and half or fewer rivals do
     MATCH      we have it, but a rival does it clearly better
     SKIP       breaks our rules, or no sign customers want it
   Each group is ordered by value / effort. */

const WEIGHT_RANGE = [1, 2, 3];

function validateWeights(w, knownQuestions) {
  const errors = [];
  const ids = new Set();
  for (const f of w.features) {
    const at = 'weights feature "' + f.id + '"';
    if (ids.has(f.id)) errors.push(at + ' is listed twice');
    ids.add(f.id);
    if (!f.label) errors.push(at + ' needs a label');
    if (!f.skip && (!WEIGHT_RANGE.includes(f.value) || !WEIGHT_RANGE.includes(f.effort))) errors.push(at + ': value and effort must each be 1, 2 or 3');
    if (!['measure', 'metric', 'question'].includes(f.from)) errors.push(at + ': from must be measure, metric or question');
    if (f.from === 'question' && knownQuestions && !knownQuestions.has(f.question)) errors.push(at + ' uses question "' + f.question + '", which is not in questions.json');
    if (f.from === 'metric' && (typeof f.limit !== 'number' || !['lower', 'higher'].includes(f.better))) errors.push(at + ': a metric needs a numeric limit and better: lower or higher');
    if (!f.skip && !['A', 'B', 'C'].includes(f.list)) errors.push(at + ': list must be A (skeleton), B (ask the owner) or C (owner job off the website)');
  }
  return errors;
}

/* Combines page answers into one site answer for a question. */
function siteAnswer(answers, siteId, q, trustJev) {
  const mine = answers.filter((a) => a.site === siteId && a.question === q.id);
  const usable = mine.filter((a) => a.status === 'ok' && (trustJev || a.by !== 'jev'));
  const doubtful = mine.length > usable.length;
  if (q.type === 'noul') {
    if (usable.some((a) => a.value.noul >= 0.5)) return { has: true };
    if (!usable.length || doubtful) return { has: null };
    return { has: false };
  }
  if (q.type === 'score') {
    if (!usable.length) return { has: null, score: null };
    const best = Math.max(...usable.map((a) => a.value.score));
    return { score: Math.round(best * 10) / 10 };
  }
  const home = usable.find((a) => a.page === 1) || usable[0];
  return home ? { choice: home.value.choice } : { has: null, choice: null };
}

function featureFor(f, site, ctx) {
  if (!site || site.skipped || !site.features) return { has: null };
  if (f.from === 'measure') return { has: site.features[f.measure || f.id] === undefined ? null : !!site.features[f.measure || f.id] };
  if (f.from === 'metric') {
    const m = site.metrics ? site.metrics[f.metric] : undefined;
    if (typeof m !== 'number') return { has: null };
    return { has: f.better === 'lower' ? m <= f.limit : m >= f.limit, metric: m };
  }
  const q = ctx.questions.get(f.question);
  const a = siteAnswer(ctx.answers, site.id, q, ctx.trustJev);
  if (q.type === 'score') return { has: a.score === null || a.score === undefined ? null : a.score >= (f.hasAt === undefined ? 2 : f.hasAt), score: a.score };
  if (q.type === 'choice') return { has: a.choice ? (f.is || []).includes(a.choice) : null, choice: a.choice };
  return a;
}

/* A rival is clearly better than us: half our figure (or less) for "lower"
   metrics, double for "higher", or a score at least one level higher. */
function clearlyBetter(f, rival, ours) {
  if (f.from === 'metric' && typeof rival.metric === 'number' && typeof ours.metric === 'number') {
    return f.better === 'lower' ? rival.metric <= ours.metric * (f.factor || 0.5) : rival.metric >= ours.metric / (f.factor || 0.5);
  }
  if (typeof rival.score === 'number' && typeof ours.score === 'number') return rival.score >= ours.score + 1;
  return false;
}

function themeCounts(reviews, f) {
  const themes = (f.themes || []).map((t) => t.toLowerCase());
  const rows = reviews.filter((r) => themes.includes(r.theme));
  return { praise: rows.filter((r) => r.kind === 'praise').reduce((a, r) => a + r.count, 0), complaint: rows.filter((r) => r.kind === 'complaint').reduce((a, r) => a + r.count, 0) };
}

/* inputs: { competitors, measurements, answers, questions (list), weights, reviews (rows), trustJev } */
function analyse(inputs) {
  const sites = new Map(inputs.measurements.sites.map((s) => [s.id, s]));
  const ctx = { answers: inputs.answers || [], questions: new Map(inputs.questions.map((q) => [q.id, q])), trustJev: !!inputs.trustJev };
  const comps = inputs.competitors.competitors;
  const local = comps.filter((c) => c.kind === 'local');
  const exemplars = comps.filter((c) => c.kind === 'exemplar');
  const measuredLocal = local.filter((c) => c.website && sites.get(c.id) && !sites.get(c.id).skipped && sites.get(c.id).features);
  const ours = sites.get('ours');
  const reviews = inputs.reviews || [];
  const n = measuredLocal.length;
  const rows = [];
  for (const f of inputs.weights.features) {
    const per = {};
    for (const c of comps) per[c.id] = c.website ? featureFor(f, sites.get(c.id), ctx) : { has: false, noSite: true };
    const o = featureFor(f, ours, ctx);
    const count = measuredLocal.filter((c) => per[c.id].has === true).length;
    const unknown = measuredLocal.filter((c) => per[c.id].has === null).length;
    const anyRival = comps.some((c) => per[c.id].has === true);
    const tally = themeCounts(reviews, f);
    const wanted = f.value === 3 || tally.praise + tally.complaint > 0;
    const better = comps.filter((c) => !per[c.id].noSite && clearlyBetter(f, per[c.id], o)).map((c) => c.id);
    let group = null;
    let reason = '';
    if (f.skip) {
      if (anyRival) { group = 'SKIP'; reason = f.skip; }
    } else if (o.has === true) {
      if (better.length) { group = 'MATCH'; reason = 'clearly better at: ' + better.map((id) => comps.find((c) => c.id === id).name).join(', '); } else group = 'HAVE';
    } else if (n > 0 && count > n / 2) {
      group = 'MUST HAVE'; reason = count + ' of ' + n + ' local rivals have it';
    } else if (wanted) {
      group = 'OPENING'; reason = count + ' of ' + n + ' local rivals have it' + (tally.praise + tally.complaint ? '; reviews mention it ' + (tally.praise + tally.complaint) + ' times' : '; customer value 3');
    } else {
      group = 'SKIP'; reason = 'no sign customers want it (value ' + f.value + ', not in the review tally), and only ' + count + ' of ' + n + ' local rivals have it';
    }
    if (o.has === null && group && group !== 'SKIP') reason += (reason ? '. ' : '') + 'Our own answer is unknown: check it by hand';
    rows.push({
      id: f.id, label: f.label, list: f.list || null, ask: f.ask || null, needs: f.needs || null, scope: f.scope,
      value: f.value || 0, effort: f.effort || 0, priority: f.value && f.effort ? Math.round((f.value / f.effort) * 100) / 100 : 0,
      ours: o, rivals: per, count, of: n, unknown, wanted, tally, better, group, reason
    });
  }
  const order = (a, b) => b.priority - a.priority || b.value - a.value || a.label.localeCompare(b.label);
  const groups = {};
  for (const g of ['MUST HAVE', 'OPENING', 'MATCH', 'SKIP', 'HAVE']) groups[g] = rows.filter((r) => r.group === g).sort(order);
  const stops = groups.SKIP.filter((r) => r.needs);
  return {
    rows, groups, stops,
    rivals: { local: local.map((c) => c.id), exemplars: exemplars.map((c) => c.id), measuredLocal: measuredLocal.map((c) => c.id), noWebsite: local.filter((c) => !c.website).map((c) => c.id), skipped: comps.filter((c) => sites.get(c.id) && sites.get(c.id).skipped).map((c) => c.id) },
    trustJev: ctx.trustJev
  };
}

module.exports = { analyse, validateWeights, siteAnswer, featureFor, clearlyBetter };
