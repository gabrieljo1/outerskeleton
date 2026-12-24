'use strict';
/* robots.txt rules, following RFC 9309 (https://www.rfc-editor.org/rfc/rfc9309.html):
   - groups are picked by matching our product token, case-insensitively;
     several matching groups merge; with none, the "*" group applies
   - the longest matching rule wins; allow wins a tie; no match means allowed
   - 4xx: no rules (allowed); 5xx or unreachable: everything disallowed */

const TOKEN = 'OuterSkeletonResearch';

function parse(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      lastWasAgent = false;
      if (current) current.rules.push({ allow: key === 'allow', path: value });
    } else {
      lastWasAgent = false;
    }
  }
  return groups;
}

function rulesFor(groups, token) {
  const t = String(token || TOKEN).toLowerCase();
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && a === t));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  return chosen.flatMap((g) => g.rules).filter((r) => r.path !== '' || r.allow);
}

function patternMatches(pattern, target) {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = '^' + body.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (anchored ? '$' : '');
  return new RegExp(re).test(target);
}

/* Is this URL path (with query) allowed? */
function allowed(rules, pathAndQuery) {
  let best = null;
  for (const r of rules) {
    if (r.path === '') continue;
    if (!patternMatches(r.path, pathAndQuery)) continue;
    const len = r.path.length;
    if (!best || len > best.len || (len === best.len && r.allow && !best.allow)) best = { len, allow: r.allow };
  }
  return best ? best.allow : true;
}

/* Fetches /robots.txt with Node's fetch and returns { status, rules, canFetch(url), note }. */
async function load(origin, opts) {
  const o = opts || {};
  const fetchFn = o.fetch || fetch;
  const url = new URL('/robots.txt', origin).href;
  let res;
  try {
    res = await fetchFn(url, { headers: { 'User-Agent': o.userAgent || TOKEN + '/0.1' }, redirect: 'follow', signal: AbortSignal.timeout(o.timeoutMs || 15000) });
  } catch (e) {
    return { status: 'unreachable', note: 'robots.txt could not be fetched (' + e.message + '), so the site is skipped (RFC 9309: assume complete disallow)', canFetch: () => false };
  }
  if (res.status >= 500) return { status: 'error ' + res.status, note: 'robots.txt returned ' + res.status + ', so the site is skipped (RFC 9309: assume complete disallow)', canFetch: () => false };
  if (res.status >= 400) return { status: 'none ' + res.status, note: 'no robots.txt (' + res.status + '): no rules apply', canFetch: () => true };
  const rules = rulesFor(parse(await res.text()), o.token || TOKEN);
  return {
    status: 'ok',
    note: rules.length + ' rules apply to us',
    canFetch: (u) => { const x = new URL(u); return allowed(rules, x.pathname + x.search); }
  };
}

module.exports = { TOKEN, parse, rulesFor, allowed, load };
