const assert = require('node:assert/strict');
const { gridValue, assessHour, estimate } = require('./frost.js');
const start = Date.parse('2026-12-18T00:00:00Z');
const hour = 3600000;
const layer = (value, uom = 'wmoUnit:percent') => ({ uom, values: [{ validTime: '2026-12-18T00:00:00Z/PT12H', value }] });
const grid = (dew = 0, cloud = 0) => ({ dewpoint: layer(dew, 'wmoUnit:degC'), skyCover: layer(cloud) });
const period = (temperature = 35, offset = 0, extra = {}) => ({
  temperature, temperatureUnit: 'F', windSpeed: '2 mph', shortForecast: 'Clear',
  startTime: new Date(start + offset * hour).toISOString(),
  endTime: new Date(start + (offset + 1) * hour).toISOString(), ...extra
});
assert.equal(assessHour(period(), grid(), start).level, 'high', 'Exposed glass can frost above 32°F');
assert.equal(assessHour(period(60), grid(), start).level, 'low', 'Warm nights are low risk');
assert.equal(assessHour(period(29), grid(-20), start).level, 'low', 'Cold alone does not imply frost in dry air');
assert.equal(assessHour(period(), grid(0, 100), start).level, 'low', 'Clouds reduce radiative cooling');
assert.equal(assessHour(period(34), grid(0, 100), start).level, 'moderate');
assert.equal(assessHour(period(35, 0, { windSpeed: '10 to 15 mph' }), grid(), start).level, 'low');
assert.equal(assessHour(period(35, 0, { windSpeed: 'Calm' }), grid(), start).level, 'high');
assert.equal(assessHour(period(), grid(null), start), null, 'Null moisture must not become zero');
assert.equal(assessHour(period(35, 0, { relativeHumidity: { value: 90 } }), grid(null), start).level, 'high');
assert.equal(assessHour(period(35, 0, { dewpoint: { value: 32, unitCode: 'wmoUnit:degF' } }), grid(null), start).level, 'high');
assert.equal(assessHour(period(), { skyCover: layer(null) }, start), null);
assert.equal(gridValue(layer(20), start + 12 * hour), null, 'Intervals are exclusive at their end');
assert.equal(gridValue({ values: [{ validTime: '2026-12-18T00:00:00Z/P1DT2H30M', value: 50 }] }, start + 26 * hour), 50);
assert.equal(gridValue({ values: [{ validTime: '2026-12-18T00:00:00Z/2026-12-18T02:00:00Z', value: 70 }] }, start + hour), 70);
assert.equal(estimate([period(60)], grid(), start, start + hour, start).level, 'low');
assert.equal(estimate([period(60)], grid(), start, start + 2 * hour, start).level, 'unavailable', 'Missing hours cannot imply low risk');
assert.equal(estimate([], grid(), start, start + hour, start).level, 'unavailable');
assert.equal(estimate([period()], null, start, start + hour, start).level, 'unavailable');
const partial = estimate([period()], grid(), start, start + 2 * hour, start);
assert.equal(partial.level, 'high');
assert.equal(partial.complete, false);
const split = estimate([period(), period(60, 1), period(35, 2)], grid(), start, start + 3 * hour, start);
assert.deepEqual(split.window, [start, start + hour], 'Do not bridge separate frost windows');
assert.equal(split.complete, true);
assert.equal(estimate([period(35, 0, { shortForecast: 'Chance Freezing Rain' })], grid(), start, start + hour, start).icing, true);
assert.equal(estimate([period(35, 0, { shortForecast: 'Rain' })], grid(), start, start + hour, start).icing, false);
assert.equal(estimate([period()], grid(), start, start + hour, start + 2 * hour).level, 'unavailable', 'Expired hours cannot contribute');
assert.deepEqual(estimate([period()], grid(), start, start + hour, start + hour / 2).window, [start + hour / 2, start + hour]);
console.log('Frost checks passed: cooling, moisture, units, intervals, coverage, icing, and expired forecasts.');
