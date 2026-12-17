/* Roofing material math. Pure functions, no DOM. Works in the browser (window.RoofCalc) and in Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RoofCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Common industry coverage figures. Every one is editable in the page.
  var DEFAULTS = {
    pitch: 6,                    // rise in inches per 12 in of run
    complexity: 'moderate',
    bundlesPerSquare: 3,         // most laminated and 3-tab shingles
    starterLfPerBundle: 105,     // varies a lot by brand (about 100 to 120 LF)
    starterOnRakes: true,        // many manufacturers want starter on rakes too
    capLfPerBundle: 25,          // hip and ridge cap, varies by brand (about 20 to 33 LF)
    underlaymentSqftPerRoll: 1000, // synthetic 10-square roll; #15 felt is 400, #30 felt is 200
    iwsSqftPerRoll: 200,         // ice and water shield, 3 ft x 66.7 ft roll
    iwsEaveWidthFt: 3,           // one 3 ft course up from the eave; use 6 for two courses
    iwsValleyWidthFt: 3,         // one 3 ft sheet centered in each valley
    dripEdgePieceFt: 10,
    lapPct: 10,                  // extra for laps and cuts on accessories
    shinglesPerBundle: 22,       // laminated is often 16 to 22, 3-tab is 26
    nailsPerShingle: 4,          // 6 in high-wind areas or as the wrapper requires
    nailsPerBox: 7200            // coil box, 60 coils of 120
  };

  var WASTE_BY_COMPLEXITY = { simple: 10, moderate: 15, complex: 20 };
  var COMPLEXITY_LABELS = {
    simple: 'Simple gable',
    moderate: 'Hips or a few valleys',
    complex: 'Cut up: many valleys, dormers'
  };

  var EPS = 1e-9;
  function ceil(x) { var c = Math.ceil(x - EPS); return c > 0 ? c : 0; } // never -0 or negative
  function round(x, d) { var m = Math.pow(10, d || 0); return Math.round((x + (x >= 0 ? EPS : -EPS)) * m) / m; }
  function num(v) {
    if (typeof v === 'number') return v;
    if (v === null || v === undefined || v === '') return NaN;
    return parseLength(v);
  }
  function fmt(x, d) {
    var r = round(x, d === undefined ? 2 : d);
    return r.toLocaleString('en-US', { maximumFractionDigits: d === undefined ? 2 : d });
  }

  // Accepts 12, 12.5, 12' 6", 12'6, 12 ft 6 in, 6". Returns feet, or NaN.
  function parseLength(v) {
    if (typeof v === 'number') return v;
    var s = String(v).trim().toLowerCase().replace(/,/g, '');
    if (!s) return NaN;
    if (/^-?\d*\.?\d+$/.test(s)) return parseFloat(s);
    var m = s.match(/^(\d*\.?\d+)\s*(?:'|ft|feet|foot)\s*(?:(\d*\.?\d+)\s*(?:"|''|in|inch|inches)?)?$/);
    if (m) return parseFloat(m[1]) + (m[2] ? parseFloat(m[2]) / 12 : 0);
    m = s.match(/^(\d*\.?\d+)\s*(?:"|''|in|inch|inches)$/);
    if (m) return parseFloat(m[1]) / 12;
    return NaN;
  }

  // Slope factor: true (on-roof) length per unit of horizontal run.
  function pitchFactor(rise) {
    var r = Number(rise) / 12;
    return Math.sqrt(1 + r * r);
  }

  // Rake (or common rafter) length on the roof from its horizontal run.
  function rakeLength(run, rise) { return Number(run) * pitchFactor(rise); }
  // Hip or valley length on the roof where both roof planes share one pitch, from the common run.
  function hipLength(run, rise) { var r = Number(rise) / 12; return Number(run) * Math.sqrt(2 + r * r); }

  var SHAPES = {
    rect: { label: 'Rectangle', dims: ['Length', 'Width'], area: function (d) { return d[0] * d[1]; }, text: function (d) { return fmt(d[0]) + ' x ' + fmt(d[1]); } },
    tri: { label: 'Triangle', dims: ['Base', 'Height'], area: function (d) { return d[0] * d[1] / 2; }, text: function (d) { return fmt(d[0]) + ' x ' + fmt(d[1]) + ' / 2'; } },
    trap: { label: 'Trapezoid', dims: ['Top', 'Bottom', 'Height'], area: function (d) { return (d[0] + d[1]) / 2 * d[2]; }, text: function (d) { return '(' + fmt(d[0]) + ' + ' + fmt(d[1]) + ') / 2 x ' + fmt(d[2]); } },
    area: { label: 'Sq ft', dims: ['Square feet'], area: function (d) { return d[0]; }, text: function (d) { return fmt(d[0]) + ' sq ft'; } }
  };

  // facet: { shape, dims: [..], measured: 'plan' | 'slope', pitch, qty }
  function facetArea(f, defaultPitch) {
    var shape = SHAPES[f.shape] || SHAPES.rect;
    var errors = [];
    var dims = shape.dims.map(function (name, i) {
      var v = num(f.dims ? f.dims[i] : undefined);
      if (!isFinite(v)) { errors.push(name + ' is missing'); return 0; }
      if (v < 0) { errors.push(name + ' cannot be negative'); return 0; }
      return v;
    });
    var qty = f.qty === undefined || f.qty === '' ? 1 : num(f.qty);
    if (!isFinite(qty) || qty < 0) { errors.push('Count must be 0 or more'); qty = 0; }
    var pitch = f.pitch === undefined || f.pitch === '' ? defaultPitch : num(f.pitch);
    if (!isFinite(pitch) || pitch < 0) { errors.push('Pitch must be 0 or more'); pitch = 0; }
    var base = shape.area(dims);
    var plan = f.measured !== 'slope';
    var factor = plan ? pitchFactor(pitch) : 1;
    var trueArea = base * factor * qty;
    var formula = shape.text(dims) + ' = ' + fmt(base) + ' sq ft' +
      (plan ? ' x ' + fmt(factor, 4) + ' (' + fmt(pitch, 2) + '/12 pitch factor)' : ' (measured on the roof)') +
      (qty !== 1 ? ' x ' + fmt(qty) + ' facets' : '') + ' = ' + fmt(trueArea) + ' sq ft';
    return { base: base, factor: factor, pitch: pitch, qty: qty, trueArea: trueArea, planArea: plan ? base * qty : null, formula: formula, errors: errors };
  }

  function withDefaults(s) {
    var o = {};
    for (var k in DEFAULTS) o[k] = (s && s[k] !== undefined && s[k] !== '' && s[k] !== null) ? s[k] : DEFAULTS[k];
    return o;
  }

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

  // input: { facets: [...], edges: { eave, rake, ridge, hip, valley }, wastePct, settings: {...} }
  function compute(input) {
    input = input || {};
    var s = withDefaults(input.settings);
    var errors = [], warnings = [];

    var defaultPitch = num(s.pitch);
    if (!isFinite(defaultPitch) || defaultPitch < 0) defaultPitch = DEFAULTS.pitch;

    var facets = (input.facets || []).map(function (f, i) {
      var r = facetArea(f, defaultPitch);
      r.errors.forEach(function (e) { errors.push('Facet ' + (i + 1) + ': ' + e); });
      return r;
    });
    var trueArea = facets.reduce(function (a, f) { return a + f.trueArea; }, 0);

    var e = input.edges || {};
    var eave = nonneg(e.eave, 'Eaves', errors), rake = nonneg(e.rake, 'Rakes', errors),
      ridge = nonneg(e.ridge, 'Ridges', errors), hip = nonneg(e.hip, 'Hips', errors),
      valley = nonneg(e.valley, 'Valleys', errors);

    var complexity = WASTE_BY_COMPLEXITY[s.complexity] !== undefined ? s.complexity : DEFAULTS.complexity;
    var wastePct = input.wastePct === undefined || input.wastePct === '' || input.wastePct === null ? WASTE_BY_COMPLEXITY[complexity] : num(input.wastePct);
    if (!isFinite(wastePct) || wastePct < 0) { errors.push('Waste must be 0% or more'); wastePct = WASTE_BY_COMPLEXITY[complexity]; }

    var bps = positive(s.bundlesPerSquare, 'Bundles per square', errors, DEFAULTS.bundlesPerSquare);
    var starterCov = positive(s.starterLfPerBundle, 'Starter coverage', errors, DEFAULTS.starterLfPerBundle);
    var capCov = positive(s.capLfPerBundle, 'Cap coverage', errors, DEFAULTS.capLfPerBundle);
    var ulCov = positive(s.underlaymentSqftPerRoll, 'Underlayment coverage', errors, DEFAULTS.underlaymentSqftPerRoll);
    var iwsCov = positive(s.iwsSqftPerRoll, 'Ice and water coverage', errors, DEFAULTS.iwsSqftPerRoll);
    var iwsEaveW = nonneg(s.iwsEaveWidthFt, 'Ice and water eave width', errors);
    var iwsValleyW = nonneg(s.iwsValleyWidthFt, 'Ice and water valley width', errors);
    var dripLen = positive(s.dripEdgePieceFt, 'Drip edge length', errors, DEFAULTS.dripEdgePieceFt);
    var lapPct = nonneg(s.lapPct, 'Laps and cuts', errors);
    var spb = positive(s.shinglesPerBundle, 'Shingles per bundle', errors, DEFAULTS.shinglesPerBundle);
    var nps = positive(s.nailsPerShingle, 'Nails per shingle', errors, DEFAULTS.nailsPerShingle);
    var npb = positive(s.nailsPerBox, 'Nails per box', errors, DEFAULTS.nailsPerBox);
    var starterOnRakes = s.starterOnRakes === true || s.starterOnRakes === 'true';
    var lap = 1 + lapPct / 100;
    var lapTxt = lapPct ? ' x ' + fmt(lap, 4) + ' (' + fmt(lapPct) + '% laps and cuts)' : '';

    var pitches = facets.filter(function (f) { return f.trueArea > 0; }).map(function (f) { return f.pitch; });
    if (pitches.some(function (p) { return p < 2; })) warnings.push('A facet is under 2/12. Asphalt shingles are not made for slopes that low; quote low-slope roofing for it.');
    else if (pitches.some(function (p) { return p < 4; })) warnings.push('A facet is between 2/12 and 4/12. Most shingle makers require double underlayment or full ice and water shield there; check the wrapper.');
    if (pitches.some(function (p) { return p > 21; })) warnings.push('A facet is steeper than 21/12. Shingle makers call for extra nails and hand-sealing there; check the wrapper.');

    var grossArea = trueArea * (1 + wastePct / 100);
    var squaresGross = grossArea / 100;
    var bundles = ceil(squaresGross * bps);
    var squaresOrdered = bundles / bps;

    var starterLf = (eave + (starterOnRakes ? rake : 0)) * lap;
    var starterBundles = ceil(starterLf / starterCov);
    var capLf = (ridge + hip) * lap;
    var capBundles = ceil(capLf / capCov);
    var ulArea = trueArea * lap;
    var ulRolls = ceil(ulArea / ulCov);
    var iwsArea = (eave * iwsEaveW + valley * iwsValleyW) * lap;
    var iwsRolls = ceil(iwsArea / iwsCov);
    var dripLf = (eave + rake) * lap;
    var dripPieces = ceil(dripLf / dripLen);
    var nails = bundles * spb * nps;
    var nailBoxes = ceil(nails / npb);

    var items = [
      { key: 'squares', label: 'Roof squares (with waste)', qty: round(squaresGross, 2), unit: 'squares',
        formula: fmt(trueArea) + ' sq ft x ' + fmt(1 + wastePct / 100, 4) + ' (' + fmt(wastePct) + '% waste) = ' + fmt(grossArea) + ' sq ft, / 100 = ' + fmt(squaresGross) + ' squares',
        check: 'Waste is set by roof type. Raise it for a cut-up roof or a starter course on every rake.' },
      { key: 'bundles', label: 'Shingle bundles', qty: bundles, unit: 'bundles',
        formula: fmt(squaresGross) + ' squares x ' + fmt(bps) + ' bundles per square = ' + fmt(squaresGross * bps) + ', rounded up = ' + bundles + ' bundles (' + fmt(squaresOrdered) + ' squares)',
        check: 'Check bundles per square on the shingle wrapper. Most are 3; some heavy shingles are 4 or 5.' },
      { key: 'starter', label: 'Starter strip', qty: starterBundles, unit: 'bundles',
        formula: '(' + fmt(eave) + ' ft eaves' + (starterOnRakes ? ' + ' + fmt(rake) + ' ft rakes' : '') + ')' + lapTxt + ' = ' + fmt(starterLf) + ' ft, / ' + fmt(starterCov) + ' ft per bundle = ' + fmt(starterLf / starterCov) + ', rounded up = ' + starterBundles,
        check: 'Check the feet per bundle on the starter you quote; it runs about 100 to 120 ft by brand.' },
      { key: 'cap', label: 'Hip and ridge cap', qty: capBundles, unit: 'bundles',
        formula: '(' + fmt(ridge) + ' ft ridges + ' + fmt(hip) + ' ft hips)' + lapTxt + ' = ' + fmt(capLf) + ' ft, / ' + fmt(capCov) + ' ft per bundle = ' + fmt(capLf / capCov) + ', rounded up = ' + capBundles,
        check: 'Check the feet per bundle on the cap shingle; it runs about 20 to 33 ft by brand.' },
      { key: 'underlayment', label: 'Underlayment', qty: ulRolls, unit: 'rolls',
        formula: fmt(trueArea) + ' sq ft' + lapTxt + ' = ' + fmt(ulArea) + ' sq ft, / ' + fmt(ulCov) + ' sq ft per roll = ' + fmt(ulArea / ulCov) + ', rounded up = ' + ulRolls,
        check: 'Set to a 10-square synthetic roll. Use 400 for #15 felt or 200 for #30 felt, and check the roll label.' },
      { key: 'iws', label: 'Ice and water shield', qty: iwsRolls, unit: 'rolls',
        formula: '(' + fmt(eave) + ' ft eaves x ' + fmt(iwsEaveW) + ' ft + ' + fmt(valley) + ' ft valleys x ' + fmt(iwsValleyW) + ' ft)' + lapTxt + ' = ' + fmt(iwsArea) + ' sq ft, / ' + fmt(iwsCov) + ' sq ft per roll = ' + fmt(iwsArea / iwsCov) + ', rounded up = ' + iwsRolls,
        check: 'Code usually wants it from the eave to 24 in inside the wall line; with overhangs that can take two courses (6 ft). Check the roll size too.' },
      { key: 'drip', label: 'Drip edge', qty: dripPieces, unit: 'pieces',
        formula: '(' + fmt(eave) + ' ft eaves + ' + fmt(rake) + ' ft rakes)' + lapTxt + ' = ' + fmt(dripLf) + ' ft, / ' + fmt(dripLen) + ' ft pieces = ' + fmt(dripLf / dripLen) + ', rounded up = ' + dripPieces,
        check: 'Set to 10 ft pieces. Check the length of the drip edge you quote.' },
      { key: 'nails', label: 'Roofing nails', qty: nails, unit: 'nails', extra: nailBoxes + (nailBoxes === 1 ? ' box' : ' boxes'),
        formula: bundles + ' bundles x ' + fmt(spb) + ' shingles per bundle x ' + fmt(nps) + ' nails per shingle = ' + fmt(nails, 0) + ' nails, / ' + fmt(npb, 0) + ' per box = ' + fmt(nails / npb) + ', rounded up = ' + nailBoxes + (nailBoxes === 1 ? ' box' : ' boxes'),
        check: 'Field shingles only; starter and cap need a few more. Check shingles per bundle and whether the wrapper wants 6 nails in high-wind areas.' }
    ];

    return {
      facets: facets, trueArea: trueArea, wastePct: wastePct, complexity: complexity,
      squaresNet: trueArea / 100, squaresGross: squaresGross, squaresOrdered: squaresOrdered,
      bundles: bundles, starterBundles: starterBundles, capBundles: capBundles,
      underlaymentRolls: ulRolls, iwsRolls: iwsRolls, dripPieces: dripPieces, nails: nails, nailBoxes: nailBoxes,
      starterLf: starterLf, capLf: capLf, iwsArea: iwsArea, dripLf: dripLf,
      items: items, errors: errors, warnings: warnings
    };
  }

  return {
    DEFAULTS: DEFAULTS, WASTE_BY_COMPLEXITY: WASTE_BY_COMPLEXITY, COMPLEXITY_LABELS: COMPLEXITY_LABELS,
    SHAPES: SHAPES, parseLength: parseLength, pitchFactor: pitchFactor, rakeLength: rakeLength, hipLength: hipLength, facetArea: facetArea,
    compute: compute, fmt: fmt, round: round
  };
});
