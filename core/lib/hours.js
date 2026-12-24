/* Opening hours. Used by the build (Node) and by the page (browser), so it is
   written without modules or newer syntax that would need a build step.

   shop.json format:
     "hours": { "mon": [["11:00", "23:00"]], "tue": [], ... }   [] means closed
     A range whose close is at or before its open runs past midnight:
       ["17:00", "02:00"] is 5pm to 2am the next morning.
     "hoursExceptions": [ { "date": "2026-12-25", "closed": true, "note": "Christmas Day" },
                          { "date": "2026-12-24", "open": [["11:00", "16:00"]], "note": "Christmas Eve" } ]
   Times are UK local time (Europe/London). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HOURS = api;
})(this, function () {
  'use strict';
  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  var TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

  function mins(t) {
    var m = TIME.exec(t);
    return m ? (+m[1]) * 60 + (+m[2]) : NaN;
  }

  function label(t) {
    var m = mins(t);
    if (m === 0) return 'midnight';
    if (m === 720) return 'noon';
    var h = Math.floor(m / 60), mm = m % 60;
    var suffix = h >= 12 ? 'pm' : 'am';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + (mm ? ':' + (mm < 10 ? '0' : '') + mm : '') + suffix;
  }

  function rangeText(r) {
    return label(r[0]) + ' to ' + label(r[1]);
  }

  function validRanges(list, where, errors) {
    if (!Array.isArray(list)) { errors.push(where + ' must be a list of ["HH:MM", "HH:MM"] pairs'); return; }
    list.forEach(function (r, i) {
      if (!Array.isArray(r) || r.length !== 2 || isNaN(mins(r[0])) || isNaN(mins(r[1]))) {
        errors.push(where + '[' + i + '] must be ["HH:MM", "HH:MM"] in 24-hour time');
      } else if (r[0] === r[1]) {
        errors.push(where + '[' + i + '] opens and closes at the same time');
      }
    });
  }

  function validate(hours, exceptions) {
    var errors = [];
    if (!hours || typeof hours !== 'object') return ['hours is missing'];
    DAYS.forEach(function (d) {
      if (!(d in hours)) errors.push('hours.' + d + ' is missing (use [] for closed)');
      else validRanges(hours[d], 'hours.' + d, errors);
    });
    Object.keys(hours).forEach(function (k) {
      if (DAYS.indexOf(k) < 0) errors.push('hours.' + k + ' is not a day (use mon, tue, wed, thu, fri, sat, sun)');
    });
    (exceptions || []).forEach(function (e, i) {
      var w = 'hoursExceptions[' + i + ']';
      if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) errors.push(w + '.date must be YYYY-MM-DD');
      if (!e.closed) validRanges(e.open, w + '.open', errors);
    });
    return errors;
  }

  /* Day index (0 = Monday) of a YYYY-MM-DD date. */
  function dayIndex(iso) {
    var p = iso.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return (d.getUTCDay() + 6) % 7;
  }

  function addDays(iso, n) {
    var p = iso.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
    var mm = d.getUTCMonth() + 1, dd = d.getUTCDate();
    return d.getUTCFullYear() + '-' + (mm < 10 ? '0' : '') + mm + '-' + (dd < 10 ? '0' : '') + dd;
  }

  function rangesOn(hours, exceptions, iso) {
    for (var i = 0; i < (exceptions || []).length; i++) {
      var e = exceptions[i];
      if (e.date === iso) return { ranges: e.closed ? [] : e.open, note: e.note || '' };
    }
    return { ranges: hours[DAYS[dayIndex(iso)]] || [], note: '' };
  }

  /* now = { date: 'YYYY-MM-DD', minutes: 0..1439 } in UK time. */
  function status(hours, exceptions, now) {
    var today = rangesOn(hours, exceptions, now.date);
    var yesterday = rangesOn(hours, exceptions, addDays(now.date, -1));
    var i, r, o, c;
    // A range from yesterday that runs past midnight.
    for (i = 0; i < yesterday.ranges.length; i++) {
      r = yesterday.ranges[i]; o = mins(r[0]); c = mins(r[1]);
      if (c <= o && now.minutes < c) return { open: true, text: 'Open now. Closes ' + label(r[1]) + '.' };
    }
    for (i = 0; i < today.ranges.length; i++) {
      r = today.ranges[i]; o = mins(r[0]); c = mins(r[1]);
      var end = c <= o ? c + 1440 : c;
      if (now.minutes >= o && now.minutes < end) return { open: true, text: 'Open now. Closes ' + label(r[1]) + '.' };
    }
    // Closed: find the next opening in the next 7 days.
    for (var n = 0; n < 8; n++) {
      var iso = addDays(now.date, n);
      var day = rangesOn(hours, exceptions, iso);
      var starts = day.ranges.map(function (x) { return mins(x[0]); }).sort(function (a, b) { return a - b; });
      for (i = 0; i < starts.length; i++) {
        if (n === 0 && starts[i] <= now.minutes) continue;
        var t = label(day.ranges.filter(function (x) { return mins(x[0]) === starts[i]; })[0][0]);
        var when = n === 0 ? 'today at ' + t : n === 1 ? 'tomorrow at ' + t : DAY_NAMES[dayIndex(iso)] + ' at ' + t;
        return { open: false, text: 'Closed now. Opens ' + when + '.' };
      }
    }
    return { open: false, text: 'Closed now.' };
  }

  /* Rows for the hours table. */
  function rows(hours) {
    return DAYS.map(function (d, i) {
      var list = hours[d] || [];
      return { key: d, day: DAY_NAMES[i], text: list.length ? list.map(rangeText).join(', ') : 'Closed' };
    });
  }

  function exceptionRows(exceptions, fromIso) {
    return (exceptions || []).filter(function (e) { return !fromIso || e.date >= fromIso; }).map(function (e) {
      var p = e.date.split('-');
      var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
      var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      var day = DAY_NAMES[(d.getUTCDay() + 6) % 7] + ' ' + d.getUTCDate() + ' ' + months[d.getUTCMonth()];
      return { date: e.date, day: day, note: e.note || '', text: e.closed ? 'Closed' : e.open.map(rangeText).join(', ') };
    });
  }

  /* schema.org openingHoursSpecification. */
  function schema(hours, exceptions) {
    var spec = [];
    DAYS.forEach(function (d, i) {
      (hours[d] || []).forEach(function (r) {
        spec.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/' + DAY_NAMES[i], opens: r[0], closes: r[1] });
      });
    });
    var special = (exceptions || []).map(function (e) {
      var r = e.closed ? ['00:00', '00:00'] : e.open[0];
      return { '@type': 'OpeningHoursSpecification', validFrom: e.date, validThrough: e.date, opens: r[0], closes: r[1] };
    });
    return { openingHoursSpecification: spec, specialOpeningHoursSpecification: special };
  }

  /* The current date and minute in UK time, from a Date. */
  function ukNow(date) {
    var parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(date);
    var get = function (t) { for (var i = 0; i < parts.length; i++) if (parts[i].type === t) return parts[i].value; return ''; };
    return { date: get('year') + '-' + get('month') + '-' + get('day'), minutes: (+get('hour')) * 60 + (+get('minute')) };
  }

  return { DAYS: DAYS, DAY_NAMES: DAY_NAMES, validate: validate, status: status, rows: rows, exceptionRows: exceptionRows, schema: schema, ukNow: ukNow, label: label, addDays: addDays };
});
