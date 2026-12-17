/* Siding material math. Pure functions, no DOM. Works in the browser (window.SidingCalc) and in Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SidingCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Common figures for vinyl siding. Every one is editable in the page.
  var DEFAULTS = {
    profile: 'd4',
    complexity: 'moderate',
    sqftPerBox: 200,           // most horizontal vinyl cartons are 2 squares
    outsidePostFt: 10,         // outside corner posts, usually 10 ft (20 ft made too)
    insidePostFt: 10,          // inside corner posts, usually 10 ft
    starterPieceFt: 12,        // starter strip, 12 ft or 12 ft 6 in by brand
    jPieceFt: 12.5,            // J-channel, usually 12 ft 6 in
    finishPieceFt: 12,         // utility or finish trim, usually 12 ft
    fChannelPieceFt: 12,       // F-channel for soffit, usually 12 ft
    linealPieceFt: 16,         // wide window and door lineal trim, often 16 ft or 20 ft
    lapPct: 10,                // extra for laps and cuts on trim and wrap
    wrapSqftPerRoll: 1350,     // 9 ft x 150 ft house wrap roll; 9 x 100 is 900
    nailsPerSquare: 140,       // about 10 nails per 12 ft 6 in panel, plus some for trim
    nailsPerLb: 180,           // 1-1/2 in galvanized roofing nails, about 180 per pound
    openingTrim: 'j',          // 'j' = J-channel around windows and doors, 'lineal' = wide lineal trim
    jAtSoffit: true,           // J-channel along the top of eave walls under the soffit
    soffit: true,              // count F-channel for soffit along eave walls
    soffitOnRakes: false       // count F-channel along gable rakes too
  };

  var PROFILES = {
    d4: { label: 'Double 4 in', exposure: 8, vertical: false, sqftPerBox: 200, note: 'Two 4 in courses per panel, 8 in exposure' },
    d45: { label: 'Double 4.5 in', exposure: 9, vertical: false, sqftPerBox: 200, note: 'Two 4.5 in courses per panel, 9 in exposure' },
    dl4: { label: 'Dutch lap 4 in', exposure: 8, vertical: false, sqftPerBox: 200, note: 'Dutch lap, 8 in exposure' },
    dl45: { label: 'Dutch lap 4.5 in', exposure: 9, vertical: false, sqftPerBox: 200, note: 'Dutch lap, 9 in exposure' },
    bb: { label: 'Board and batten', exposure: 10, vertical: true, sqftPerBox: 100, note: 'Vertical, about 10 in per panel' }
  };

  var WASTE_BY_COMPLEXITY = { simple: 10, moderate: 12, complex: 15 };
  var COMPLEXITY_LABELS = {
    simple: 'Simple box, few openings',
    moderate: 'Gables and a normal number of openings',
    complex: 'Cut up: many gables, dormers, bays'
  };

  var EPS = 1e-9;
  function ceil(x) { var c = Math.ceil(x - EPS); return c > 0 ? c : 0; } // never -0 or negative
  function round(x, d) { var m = Math.pow(10, d || 0); return Math.round((x + (x >= 0 ? EPS : -EPS)) * m) / m; }
  function fmt(x, d) {
    var r = round(x, d === undefined ? 2 : d);
    return r.toLocaleString('en-US', { maximumFractionDigits: d === undefined ? 2 : d });
  }

  // Accepts 12, 12.5, 12' 6", 12'6, 12 ft 6 in, 6". Returns feet, or NaN.
  function parseLength(v) {
    if (typeof v === 'number') return v;
    if (v === null || v === undefined) return NaN;
    var s = String(v).trim().toLowerCase().replace(/,/g, '');
    if (!s) return NaN;
    if (/^-?\d*\.?\d+$/.test(s)) return parseFloat(s);
    var m = s.match(/^(\d*\.?\d+)\s*(?:'|ft|feet|foot)\s*(?:(\d*\.?\d+)\s*(?:"|''|in|inch|inches)?)?$/);
    if (m) return parseFloat(m[1]) + (m[2] ? parseFloat(m[2]) / 12 : 0);
    m = s.match(/^(\d*\.?\d+)\s*(?:"|''|in|inch|inches)$/);
    if (m) return parseFloat(m[1]) / 12;
    return NaN;
  }
  // Opening sizes: a plain number is inches (36 means 36 in). 3' or 3'6 or 16 ft also work. Returns inches, or NaN.
  function parseInches(v) {
    if (typeof v === 'number') return v;
    if (v === null || v === undefined) return NaN;
    var s = String(v).trim().toLowerCase().replace(/,/g, '');
    if (!s) return NaN;
    if (/^-?\d*\.?\d+$/.test(s)) return parseFloat(s);
    var ft = parseLength(s);
    return isFinite(ft) ? ft * 12 : NaN;
  }
  function num(v) {
    if (typeof v === 'number') return v;
    if (v === null || v === undefined || v === '') return NaN;
    return parseLength(v);
  }

  // Wall shapes. Each reports area, the bottom length that takes starter, the top length that can meet a soffit,
  // the sloped rake length (both sides together) and the rectangle height (for placing openings).
  function rake(width, rise) { return 2 * Math.sqrt(Math.pow(width / 2, 2) + rise * rise); }
  var SHAPES = {
    rect: { label: 'Rectangle', dims: ['Width', 'Height'],
      calc: function (d) { return { area: d[0] * d[1], bottom: d[0], top: d[0], rake: 0, rectH: d[1], gableH: 0 }; },
      text: function (d) { return fmt(d[0]) + ' x ' + fmt(d[1]); } },
    gablewall: { label: 'Wall + gable', dims: ['Width', 'Wall height', 'Gable height'],
      calc: function (d) { return { area: d[0] * d[1] + d[0] * d[2] / 2, bottom: d[0], top: 0, rake: d[2] > 0 ? rake(d[0], d[2]) : 0, rectH: d[1], gableH: d[2] }; },
      text: function (d) { return fmt(d[0]) + ' x ' + fmt(d[1]) + ' + ' + fmt(d[0]) + ' x ' + fmt(d[2]) + ' / 2'; } },
    gable: { label: 'Gable only', dims: ['Width', 'Gable height'],
      calc: function (d) { return { area: d[0] * d[1] / 2, bottom: 0, top: 0, rake: d[1] > 0 ? rake(d[0], d[1]) : 0, rectH: 0, gableH: d[1] }; },
      text: function (d) { return fmt(d[0]) + ' x ' + fmt(d[1]) + ' / 2'; } },
    area: { label: 'Sq ft', dims: ['Square feet', 'Bottom length'], optional: [1],
      calc: function (d) { return { area: d[0], bottom: d[1], top: d[1], rake: 0, rectH: 0, gableH: 0 }; },
      text: function (d) { return fmt(d[0]) + ' sq ft'; } }
  };

  // Opening types. sides: how many sides get J-channel or lineal trim. ground: it reaches the bottom of the wall (no starter there).
  var OPENINGS = {
    window: { label: 'Window', sides: 4, ground: false, sill: true },
    door: { label: 'Door', sides: 3, ground: true, sill: false },
    garage: { label: 'Garage', sides: 3, ground: true, sill: false },
    other: { label: 'Other', sides: 4, ground: false, sill: false }
  };

  function openingCalc(o) {
    var t = OPENINGS[o.type] || OPENINGS.window;
    var errors = [];
    var w = parseInches(o.w), h = parseInches(o.h);
    if (!isFinite(w)) { errors.push('width is missing'); w = 0; } else if (w < 0) { errors.push('width cannot be negative'); w = 0; }
    if (!isFinite(h)) { errors.push('height is missing'); h = 0; } else if (h < 0) { errors.push('height cannot be negative'); h = 0; }
    var qty = o.qty === undefined || o.qty === '' ? 1 : num(o.qty);
    if (!isFinite(qty) || qty < 0) { errors.push('count must be 0 or more'); qty = 0; }
    var wf = w / 12, hf = h / 12;
    var perim = t.sides === 4 ? 2 * wf + 2 * hf : wf + 2 * hf; // feet of trim around one opening
    return { type: o.type in OPENINGS ? o.type : 'window', w: w, h: h, wf: wf, hf: hf, qty: qty,
      area: wf * hf, perim: perim, groundW: t.ground ? wf : 0, sillW: t.sill ? wf : 0, errors: errors };
  }

  // wall: { shape, dims: [..], qty, top: 'soffit' | 'none', openings: [{ type, w, h, qty }] }
  function wallCalc(wall) {
    var shape = SHAPES[wall.shape] || SHAPES.rect;
    var errors = [];
    var dims = shape.dims.map(function (name, i) {
      var raw = wall.dims ? wall.dims[i] : undefined;
      var optional = shape.optional && shape.optional.indexOf(i) >= 0;
      if (optional && (raw === undefined || raw === null || raw === '')) return 0;
      var v = num(raw);
      if (!isFinite(v)) { errors.push(name + ' is missing'); return 0; }
      if (v < 0) { errors.push(name + ' cannot be negative'); return 0; }
      return v;
    });
    var qty = wall.qty === undefined || wall.qty === '' ? 1 : num(wall.qty);
    if (!isFinite(qty) || qty < 0) { errors.push('Count must be 0 or more'); qty = 0; }
    var g = shape.calc(dims);
    var topSoffit = wall.top === 'soffit' && g.top > 0;
    var openings = (wall.openings || []).map(function (o, j) {
      var r = openingCalc(o);
      r.errors.forEach(function (e) { errors.push('Opening ' + (j + 1) + ' ' + e); });
      return r;
    });
    var openArea = 0, openPerim = 0, groundW = 0, sillW = 0, openCount = 0;
    openings.forEach(function (o) {
      openArea += o.area * o.qty; openPerim += o.perim * o.qty; groundW += o.groundW * o.qty; sillW += o.sillW * o.qty; openCount += o.qty;
    });
    if (g.area > 0 && openArea > g.area + EPS) errors.push('Openings add up to more than the wall');
    var netOne = Math.max(0, g.area - openArea);
    var starterOne = Math.max(0, g.bottom - groundW);
    var formula = shape.text(dims) + ' = ' + fmt(g.area) + ' sq ft' +
      (openArea ? ', minus ' + fmt(openArea) + ' sq ft of openings = ' + fmt(netOne) + ' sq ft' : '') +
      (qty !== 1 ? ', x ' + fmt(qty) + ' walls' : '') + ' = ' + fmt(netOne * qty) + ' sq ft of siding';
    return {
      dims: dims, qty: qty, shape: wall.shape in SHAPES ? wall.shape : 'rect',
      grossOne: g.area, openAreaOne: openArea, netOne: netOne,
      gross: g.area * qty, openArea: openArea * qty, net: netOne * qty,
      bottom: g.bottom * qty, starter: starterOne * qty, groundW: groundW * qty,
      soffitLine: topSoffit ? g.top * qty : 0, rake: g.rake * qty,
      openPerim: openPerim * qty, sillW: sillW * qty, openCount: openCount * qty,
      rectH: g.rectH, gableH: g.gableH, width: shape === SHAPES.area ? g.bottom : dims[0],
      openings: openings, formula: formula, errors: errors
    };
  }

  function withDefaults(s) {
    var o = {};
    for (var k in DEFAULTS) o[k] = (s && s[k] !== undefined && s[k] !== '' && s[k] !== null) ? s[k] : DEFAULTS[k];
    return o;
  }
  function bool(v) { return v === true || v === 'true'; }
  function positive(v, name, errors, fallback) {
    var n = num(v);
    if (!isFinite(n) || n <= 0) { errors.push(name + ' must be more than 0'); return fallback; }
    return n;
  }
  function nonneg(v, name, errors) {
    if (v === undefined || v === null || v === '') return 0;
    var n = num(v);
    if (!isFinite(n) || n < 0) { errors.push(name + ' must be 0 or more'); return 0; }
    return n;
  }
  function plural(n, one, many) { return n === 1 ? one : many; }

  // input: { walls: [...], corners: [{ kind: 'outside'|'inside', count, height }], extra: { roofLineFt, extraJFt }, wastePct, settings: {...} }
  function compute(input) {
    input = input || {};
    var s = withDefaults(input.settings);
    var errors = [], warnings = [];

    var walls = (input.walls || []).map(function (w, i) {
      var r = wallCalc(w);
      r.errors.forEach(function (e) { errors.push('Wall ' + (i + 1) + ': ' + e); });
      return r;
    });
    function sum(k) { return walls.reduce(function (a, w) { return a + w[k]; }, 0); }
    var grossArea = sum('gross'), openArea = sum('openArea'), netArea = sum('net');
    var bottomLf = sum('bottom'), groundW = sum('groundW'), starterBase = sum('starter');
    var soffitLine = sum('soffitLine'), rakeLf = sum('rake'), openPerim = sum('openPerim'), sillW = sum('sillW'), openCount = sum('openCount');

    var profile = PROFILES[s.profile] ? s.profile : 'custom';
    var vertical = profile !== 'custom' ? PROFILES[profile].vertical : bool(s.vertical);

    var complexity = WASTE_BY_COMPLEXITY[s.complexity] !== undefined ? s.complexity : DEFAULTS.complexity;
    var wastePct = input.wastePct === undefined || input.wastePct === '' || input.wastePct === null ? WASTE_BY_COMPLEXITY[complexity] : num(input.wastePct);
    if (!isFinite(wastePct) || wastePct < 0) { errors.push('Waste must be 0% or more'); wastePct = WASTE_BY_COMPLEXITY[complexity]; }

    var cov = positive(s.sqftPerBox, 'Coverage per box', errors, DEFAULTS.sqftPerBox);
    var outLen = positive(s.outsidePostFt, 'Outside corner post length', errors, DEFAULTS.outsidePostFt);
    var inLen = positive(s.insidePostFt, 'Inside corner length', errors, DEFAULTS.insidePostFt);
    var stLen = positive(s.starterPieceFt, 'Starter piece length', errors, DEFAULTS.starterPieceFt);
    var jLen = positive(s.jPieceFt, 'J-channel piece length', errors, DEFAULTS.jPieceFt);
    var fnLen = positive(s.finishPieceFt, 'Finish trim piece length', errors, DEFAULTS.finishPieceFt);
    var fcLen = positive(s.fChannelPieceFt, 'F-channel piece length', errors, DEFAULTS.fChannelPieceFt);
    var lnLen = positive(s.linealPieceFt, 'Lineal trim piece length', errors, DEFAULTS.linealPieceFt);
    var lapPct = nonneg(s.lapPct, 'Laps and cuts', errors);
    var wrapCov = positive(s.wrapSqftPerRoll, 'House wrap coverage', errors, DEFAULTS.wrapSqftPerRoll);
    var nps = positive(s.nailsPerSquare, 'Nails per square', errors, DEFAULTS.nailsPerSquare);
    var npl = positive(s.nailsPerLb, 'Nails per pound', errors, DEFAULTS.nailsPerLb);
    var lineal = s.openingTrim === 'lineal';
    var jAtSoffit = bool(s.jAtSoffit), soffit = bool(s.soffit), soffitOnRakes = bool(s.soffitOnRakes);
    var lap = 1 + lapPct / 100;
    var lapTxt = lapPct ? ' x ' + fmt(lap, 4) + ' (' + fmt(lapPct) + '% laps and cuts)' : '';

    var ex = input.extra || {};
    var roofLine = nonneg(ex.roofLineFt, 'Roof lines', errors);
    var extraJ = nonneg(ex.extraJFt, 'Other J-channel', errors);

    // Corners
    var outPosts = 0, inPosts = 0, outCount = 0, inCount = 0, outParts = [], inParts = [];
    (input.corners || []).forEach(function (c, i) {
      var kind = c.kind === 'inside' ? 'inside' : 'outside';
      var n = nonneg(c.count, 'Corner row ' + (i + 1) + ' count', errors);
      var hRaw = c.height;
      var h = hRaw === undefined || hRaw === '' || hRaw === null ? NaN : num(hRaw);
      if (n > 0 && (!isFinite(h) || h <= 0)) { errors.push('Corner row ' + (i + 1) + ': height is missing'); return; }
      if (!n) return;
      var len = kind === 'inside' ? inLen : outLen;
      var per = ceil(h / len);
      var txt = fmt(n) + ' x ' + 'ceil(' + fmt(h) + ' ft / ' + fmt(len) + ' ft) = ' + fmt(n) + ' x ' + per;
      if (kind === 'inside') { inPosts += n * per; inCount += n; inParts.push(txt); }
      else { outPosts += n * per; outCount += n; outParts.push(txt); }
    });

    if (walls.some(function (w) { return w.net > 0; }) && outCount === 0) warnings.push('No outside corners entered. Most houses have at least 4.');
    if (netArea > 0 && openArea / grossArea > 0.4) warnings.push('Openings are over 40% of the wall area. Check that window sizes are in inches.');

    // Siding
    var grossSiding = netArea * (1 + wastePct / 100);
    var squaresGross = grossSiding / 100;
    var boxes = ceil(grossSiding / cov);
    var squaresOrdered = boxes * cov / 100;

    // Starter (horizontal) or bottom J (vertical)
    var starterLf = vertical ? 0 : starterBase * lap;
    var starterPcs = ceil(starterLf / stLen);

    // J-channel
    var jOpen = lineal ? 0 : openPerim;
    var jSoffit = jAtSoffit ? soffitLine : 0;
    var jBottom = vertical ? starterBase : 0;
    var jRaw = jOpen + jSoffit + rakeLf + roofLine + extraJ + jBottom;
    var jLf = jRaw * lap;
    var jPcs = ceil(jLf / jLen);
    var jParts = [];
    if (!lineal) jParts.push(fmt(openPerim) + ' ft around openings');
    if (jAtSoffit) jParts.push(fmt(soffitLine) + ' ft under soffits');
    jParts.push(fmt(rakeLf) + ' ft gable rakes');
    if (roofLine) jParts.push(fmt(roofLine) + ' ft roof lines');
    if (extraJ) jParts.push(fmt(extraJ) + ' ft other');
    if (vertical) jParts.push(fmt(starterBase) + ' ft along the bottom (vertical siding)');

    // Finish (utility) trim: top of eave walls and under window sills
    var finishRaw = soffitLine + sillW;
    var finishLf = finishRaw * lap;
    var finishPcs = ceil(finishLf / fnLen);

    // F-channel for soffit
    var fRaw = soffit ? soffitLine + (soffitOnRakes ? rakeLf : 0) : 0;
    var fLf = fRaw * lap;
    var fPcs = ceil(fLf / fcLen);

    // Lineal trim around openings
    var linRaw = lineal ? openPerim : 0;
    var linLf = linRaw * lap;
    var linPcs = ceil(linLf / lnLen);

    // House wrap goes over the whole wall, openings included, then is cut in
    var wrapArea = grossArea * lap;
    var wrapRolls = ceil(wrapArea / wrapCov);

    // Nails
    var nails = Math.round(squaresOrdered * nps);
    var nailLbs = ceil(nails / npl);

    var items = [
      { key: 'squares', label: 'Siding squares (with waste)', qty: round(squaresGross, 2), unit: 'squares', group: 'siding',
        formula: fmt(grossArea) + ' sq ft of wall - ' + fmt(openArea) + ' sq ft of openings = ' + fmt(netArea) + ' sq ft, x ' + fmt(1 + wastePct / 100, 4) + ' (' + fmt(wastePct) + '% waste) = ' + fmt(grossSiding) + ' sq ft, / 100 = ' + fmt(squaresGross) + ' squares',
        check: 'All openings are subtracted. If you leave small windows in, lower the waste a little.' },
      { key: 'boxes', label: 'Siding boxes', qty: boxes, unit: plural(boxes, 'box', 'boxes'), group: 'siding',
        formula: fmt(grossSiding) + ' sq ft / ' + fmt(cov) + ' sq ft per box = ' + fmt(grossSiding / cov) + ', rounded up = ' + boxes + ' ' + plural(boxes, 'box', 'boxes') + ' (' + fmt(squaresOrdered) + ' squares)',
        check: 'Check the coverage on the carton. Most horizontal vinyl is 2 squares a box; board and batten is often 1.' },
      { key: 'outside', label: 'Outside corner posts', qty: outPosts, unit: plural(outPosts, 'post', 'posts'), group: 'trim',
        formula: outParts.length ? outParts.join(' + ') + ' = ' + outPosts + ' ' + plural(outPosts, 'post', 'posts') : 'No outside corners entered',
        check: 'A corner taller than one post needs two, lapped about 3/4 in. Check the post length; 10 ft and 20 ft are both made.' },
      { key: 'inside', label: 'Inside corners', qty: inPosts, unit: plural(inPosts, 'piece', 'pieces'), group: 'trim',
        formula: inParts.length ? inParts.join(' + ') + ' = ' + inPosts + ' ' + plural(inPosts, 'piece', 'pieces') : 'No inside corners entered',
        check: 'Some installers use two J-channels in an inside corner instead of a post; add them to Other J-channel if so.' },
      { key: 'starter', label: 'Starter strip', qty: starterPcs, unit: plural(starterPcs, 'piece', 'pieces'), group: 'trim',
        formula: vertical ? 'Vertical siding starts in J-channel along the bottom, so that length is in J-channel.' :
          '(' + fmt(bottomLf) + ' ft of wall bottoms - ' + fmt(groundW) + ' ft of doors)' + lapTxt + ' = ' + fmt(starterLf) + ' ft, / ' + fmt(stLen) + ' ft pieces = ' + fmt(starterLf / stLen) + ', rounded up = ' + starterPcs,
        check: 'Gable-only walls sit on the course below, so they take none. Check the piece length; 12 ft and 12 ft 6 in are common.' },
      { key: 'jchannel', label: 'J-channel', qty: jPcs, unit: plural(jPcs, 'piece', 'pieces'), group: 'trim',
        formula: '(' + jParts.join(' + ') + ' = ' + fmt(jRaw) + ' ft)' + lapTxt + ' = ' + fmt(jLf) + ' ft, / ' + fmt(jLen) + ' ft pieces = ' + fmt(jLf / jLen) + ', rounded up = ' + jPcs,
        check: 'Windows get all four sides, doors and garage doors three. Match the channel width to the siding, and use 3/4 in or wider for soffits.' },
      { key: 'finish', label: 'Utility (finish) trim', qty: finishPcs, unit: plural(finishPcs, 'piece', 'pieces'), group: 'trim',
        formula: '(' + fmt(soffitLine) + ' ft under soffits + ' + fmt(sillW) + ' ft under window sills)' + lapTxt + ' = ' + fmt(finishLf) + ' ft, / ' + fmt(fnLen) + ' ft pieces = ' + fmt(finishLf / fnLen) + ', rounded up = ' + finishPcs,
        check: 'Holds the cut top course under soffits and windows. Check the piece length.' },
      { key: 'fchannel', label: 'F-channel (soffit)', qty: fPcs, unit: plural(fPcs, 'piece', 'pieces'), group: 'trim',
        formula: soffit ? '(' + fmt(soffitLine) + ' ft along eave walls' + (soffitOnRakes ? ' + ' + fmt(rakeLf) + ' ft along rakes' : '') + ')' + lapTxt + ' = ' + fmt(fLf) + ' ft, / ' + fmt(fcLen) + ' ft pieces = ' + fmt(fLf / fcLen) + ', rounded up = ' + fPcs : 'Soffit is not included in this job',
        check: 'Only when the job includes soffit. Soffit panels and fascia are quoted separately.' },
      { key: 'opentrim', label: 'Window and door trim', qty: linPcs, unit: plural(linPcs, 'piece', 'pieces'), group: 'trim',
        formula: lineal ? fmt(openPerim) + ' ft around ' + fmt(openCount) + ' openings' + lapTxt + ' = ' + fmt(linLf) + ' ft, / ' + fmt(lnLen) + ' ft pieces = ' + fmt(linLf / lnLen) + ', rounded up = ' + linPcs : 'Set to J-channel around windows and doors, so this length is in J-channel. Switch to lineal trim in settings.',
        check: 'Wide lineal trim (about 3.5 in) is used in place of J-channel around openings. Check the piece length.' },
      { key: 'wrap', label: 'House wrap', qty: wrapRolls, unit: plural(wrapRolls, 'roll', 'rolls'), group: 'other',
        formula: fmt(grossArea) + ' sq ft of wall, openings included' + lapTxt + ' = ' + fmt(wrapArea) + ' sq ft, / ' + fmt(wrapCov) + ' sq ft per roll = ' + fmt(wrapArea / wrapCov) + ', rounded up = ' + wrapRolls,
        check: 'Set to a 9 ft x 150 ft roll. Use 900 for 9 x 100. Seam tape and cap fasteners are extra.' },
      { key: 'nails', label: 'Siding nails', qty: nailLbs, unit: plural(nailLbs, 'pound', 'pounds'), extra: fmt(nails, 0) + ' nails', group: 'other',
        formula: fmt(squaresOrdered) + ' squares ordered x ' + fmt(nps) + ' nails per square = ' + fmt(nails, 0) + ' nails, / ' + fmt(npl) + ' per pound = ' + fmt(nails / npl) + ', rounded up = ' + nailLbs + ' ' + plural(nailLbs, 'pound', 'pounds'),
        check: 'Use corrosion-resistant nails long enough for 3/4 in into the framing. Check the count per pound on the box.' }
    ];

    var trimLf = { starter: starterLf, jchannel: jLf, finish: finishLf, fchannel: fLf, opentrim: linLf };

    return {
      walls: walls, grossArea: grossArea, openArea: openArea, netArea: netArea, wastePct: wastePct, complexity: complexity,
      profile: profile, vertical: vertical,
      squaresNet: netArea / 100, squaresGross: squaresGross, squaresOrdered: squaresOrdered, boxes: boxes,
      outsidePosts: outPosts, insidePosts: inPosts, starterPcs: starterPcs, jPcs: jPcs, finishPcs: finishPcs, fPcs: fPcs,
      linealPcs: linPcs, wrapRolls: wrapRolls, nails: nails, nailLbs: nailLbs,
      starterLf: starterLf, jLf: jLf, finishLf: finishLf, fLf: fLf, linealLf: linLf, wrapArea: wrapArea,
      soffitLine: soffitLine, rakeLf: rakeLf, openPerim: openPerim, bottomLf: bottomLf, groundW: groundW, sillW: sillW,
      trimLf: trimLf, items: items, errors: errors, warnings: warnings
    };
  }

  return {
    DEFAULTS: DEFAULTS, PROFILES: PROFILES, WASTE_BY_COMPLEXITY: WASTE_BY_COMPLEXITY, COMPLEXITY_LABELS: COMPLEXITY_LABELS,
    SHAPES: SHAPES, OPENINGS: OPENINGS, parseLength: parseLength, parseInches: parseInches,
    wallCalc: wallCalc, openingCalc: openingCalc, compute: compute, fmt: fmt, round: round, ceil: ceil
  };
});
