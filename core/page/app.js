/* OuterSkeleton page script. Adds to a page that already works without it:
   tab highlighting, filters, the detail sheet, the stepped enquiry form,
   the toast and the "open now" line. Sends nothing anywhere. */
(function () {
  'use strict';
  var doc = document;
  var $ = function (sel, el) { return (el || doc).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(sel)); };
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Toast ---------- */
  var toastEl = $('.toast');
  var toastTimer = null;
  function toast(text) {
    if (!toastEl) return;
    $('.toast-text', toastEl).textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 4000);
  }

  /* ---------- Copy ---------- */
  function copy(text, ok, failed) {
    function fallback() {
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.className = 'vh';
      doc.body.appendChild(ta);
      ta.select();
      var done = false;
      try { done = doc.execCommand('copy'); } catch (e) { done = false; }
      doc.body.removeChild(ta);
      toast(done ? ok : failed);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(ok); }, fallback);
    } else fallback();
  }

  /* ---------- Tabs: mark the section in view ---------- */
  var tabLinks = $$('.tabs a[data-tab]');
  if (tabLinks.length && 'IntersectionObserver' in window) {
    var current = null;
    var setCurrent = function (id) {
      if (id === current) return;
      current = id;
      tabLinks.forEach(function (a) {
        if (a.getAttribute('data-tab') === id) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
    };
    var seen = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { seen[e.target.id] = e.isIntersecting ? e.intersectionRatio : 0; });
      var best = null, bestRatio = 0;
      tabLinks.forEach(function (a) {
        var id = a.getAttribute('data-tab');
        if ((seen[id] || 0) > bestRatio) { best = id; bestRatio = seen[id]; }
      });
      if (best) setCurrent(best);
    }, { rootMargin: '-35% 0px -45% 0px', threshold: [0, 0.01, 0.5, 1] });
    tabLinks.forEach(function (a) {
      var sec = doc.getElementById(a.getAttribute('data-tab'));
      if (sec) io.observe(sec);
      a.addEventListener('click', function () {
        setCurrent(a.getAttribute('data-tab'));
        var h = sec && $('h2', sec);
        if (h) setTimeout(function () { h.focus({ preventScroll: true }); }, reduceMotion ? 0 : 400);
      });
    });
  }

  /* ---------- Filters ---------- */
  var chips = $$('.chip[data-filter]');
  var filterStatus = $('[data-filter-status]');
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      var f = chip.getAttribute('data-filter');
      chips.forEach(function (c) { c.setAttribute('aria-pressed', c === chip ? 'true' : 'false'); });
      var shown = 0;
      $$('.item[data-category]').forEach(function (it) {
        var show = f === 'all' || it.getAttribute('data-category') === f;
        it.hidden = !show;
        if (show) shown++;
      });
      $$('.item-group').forEach(function (g) { g.hidden = !$$('.item:not([hidden])', g).length; });
      var empty = $('.filter-empty');
      if (empty) empty.hidden = shown > 0;
      if (filterStatus) filterStatus.textContent = shown + (shown === 1 ? ' item' : ' items') + ' shown';
    });
  });

  /* ---------- Detail sheet ---------- */
  var sheet = $('dialog.sheet');
  var lastTrigger = null;
  function openItem(item, trigger) {
    if (!sheet || typeof sheet.showModal !== 'function') return false;
    lastTrigger = trigger;
    $('#sheet-title', sheet).textContent = $('.item-name', item).textContent;
    $('.sheet-price', sheet).innerHTML = $('.item-price', item).innerHTML; // built and escaped by the build
    var more = $('.sheet-more', sheet);
    more.innerHTML = '';
    var photo = $('.item-photo', item);
    if (photo) {
      var p = photo.cloneNode(true);
      p.className = 'sheet-photo';
      more.appendChild(p);
    }
    more.appendChild($('.item-more', item).cloneNode(true));
    sheet.showModal();
    sheet.scrollTop = 0;
    $('#sheet-title', sheet).focus();
    if (history.replaceState) history.replaceState(null, '', '#' + item.id);
    return true;
  }
  function closeSheet() {
    if (!sheet || !sheet.open) return;
    sheet.close();
  }
  if (sheet) {
    $$('.item-link').forEach(function (a) {
      a.addEventListener('click', function (e) {
        var item = a.closest('.item');
        if (openItem(item, a)) e.preventDefault();
      });
    });
    $('.sheet-close', sheet).addEventListener('click', closeSheet);
    sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
    sheet.addEventListener('close', function () {
      if (history.replaceState) history.replaceState(null, '', location.pathname + location.search);
      if (lastTrigger) lastTrigger.focus();
    });
    // Swipe down on the top bar to close.
    var grab = $('.sheet-grab', sheet);
    var startY = null;
    grab.addEventListener('pointerdown', function (e) { if (e.target.closest('button')) return; startY = e.clientY; grab.setPointerCapture(e.pointerId); });
    grab.addEventListener('pointerup', function (e) {
      if (startY !== null && e.clientY - startY > 60) closeSheet();
      startY = null;
    });
    grab.addEventListener('pointercancel', function () { startY = null; });
    // Open an item named in the address (#item-...) on load or when the address changes.
    var fromHash = function () {
      var hash = location.hash.slice(1);
      if (!/^item-[a-z0-9-]+$/.test(hash) || sheet.open) return;
      var target = doc.getElementById(hash);
      if (target) openItem(target, $('.item-link', target));
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
  }

  /* ---------- Stepped enquiry form ---------- */
  var form = $('form.enquiry');
  if (form) {
    var steps = $$('.step[data-step]', form);
    var review = $('[data-review]', form);
    var backBtn = $('[data-back]', form);
    var nextBtn = $('[data-next]', form);
    var countEl = $('[data-step-count]', form);
    var msgEl = $('[data-message]', form);
    var waLink = $('[data-open-wa]', form);
    var waBase = waLink.getAttribute('href');
    var requiredText = form.getAttribute('data-required-text') || 'Please answer this.';
    var total = steps.length + 1;
    var at = 0;

    var valueOf = function (step) {
      var checked = $('input[type="radio"]:checked', step);
      if (checked) return checked.value;
      var field = $('input[type="text"], textarea', step);
      return field ? field.value.trim() : '';
    };
    var setError = function (step, text) {
      var err = $('.field-error', step);
      var fields = $$('input, textarea', step);
      if (text) {
        err.textContent = text;
        err.hidden = false;
        fields.forEach(function (f) { f.setAttribute('aria-invalid', 'true'); });
      } else {
        err.hidden = true;
        fields.forEach(function (f) { f.removeAttribute('aria-invalid'); });
      }
    };
    var message = function () {
      var lines = [form.getAttribute('data-greeting') + '.'];
      steps.forEach(function (s) {
        var v = valueOf(s);
        if (v) lines.push(s.getAttribute('data-line').replace('{value}', v));
      });
      return lines.join('\n');
    };
    var show = function (i, focus) {
      at = i;
      steps.forEach(function (s, n) { s.hidden = n !== i; });
      review.hidden = i !== steps.length;
      backBtn.hidden = i === 0;
      nextBtn.hidden = i === steps.length;
      countEl.textContent = countEl.getAttribute('data-template').replace('{n}', i + 1).replace('{total}', total);
      if (i === steps.length) {
        var text = message();
        msgEl.textContent = text;
        waLink.setAttribute('href', waBase + '?text=' + encodeURIComponent(text));
      }
      if (focus) {
        var target = i === steps.length ? $('h3', review) : $('legend', steps[i]);
        target.focus();
      }
    };
    var next = function () {
      var step = steps[at];
      if (step.getAttribute('data-required') === 'true' && !valueOf(step)) {
        setError(step, requiredText);
        var first = $('input, textarea', step);
        if (first) first.focus();
        return;
      }
      setError(step, '');
      show(at + 1, true);
    };
    nextBtn.addEventListener('click', next);
    backBtn.addEventListener('click', function () { if (at > 0) show(at - 1, true); });
    form.addEventListener('submit', function (e) { e.preventDefault(); if (at < steps.length) next(); });
    // Enter in a one-line box moves on (the form has no submit button, so browsers would not).
    form.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.matches('input[type="text"], input[type="radio"]') && at < steps.length) { e.preventDefault(); next(); }
    });
    steps.forEach(function (s) {
      $$('input[type="radio"]', s).forEach(function (r) { r.addEventListener('change', function () { setError(s, ''); }); });
    });
    $('[data-copy]', form).addEventListener('click', function () {
      copy(msgEl.textContent, form.getAttribute('data-copied') || 'Message copied.', form.getAttribute('data-copy-failed') || 'Copying did not work. Press and hold the message to copy it.');
    });
    show(0, false);
  }

  /* ---------- Open now ---------- */
  var dataEl = doc.getElementById('shop-data');
  var data = dataEl ? JSON.parse(dataEl.textContent) : {};
  var statusEls = $$('[data-open-status]');
  function updateStatus() {
    if (!data.hours || !window.HOURS) return;
    var now = HOURS.ukNow(new Date());
    var s = HOURS.status(data.hours, data.exceptions, now);
    statusEls.forEach(function (el) {
      el.textContent = s.text;
      el.classList.toggle('is-open', s.open);
    });
    var day = HOURS.DAYS[(new Date(now.date + 'T12:00:00Z').getUTCDay() + 6) % 7];
    $$('.hours tr[data-day]').forEach(function (tr) {
      var isToday = tr.getAttribute('data-day') === day;
      tr.classList.toggle('is-today', isToday);
      var tag = $('.today-tag', tr);
      if (tag) tag.hidden = !isToday;
    });
    $$('.exceptions li[data-date]').forEach(function (li) { li.hidden = li.getAttribute('data-date') < now.date; });
  }
  updateStatus();
  setInterval(updateStatus, 60000);
})();
