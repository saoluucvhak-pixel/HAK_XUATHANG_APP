'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const previousTZ = process.env.TZ;
before(() => {
  process.env.TZ = 'Asia/Ho_Chi_Minh';
});
after(() => {
  if (previousTZ === undefined) delete process.env.TZ;
  else process.env.TZ = previousTZ;
});

global.window = global;
global.HAK = {};
require('../app/js/util.js');
const CM = require('../app/js/customs-model.js');
const Filters = (() => {
  global.HAKCore = { sf: require('../app/libs/hak-smart-filter/core.js') };
  require('../app/libs/hak-smart-filter/browser.js');
  require('../app/js/hak-filters.js');
  return global.HAK.Filters;
})();

test('ngày nghiệp vụ lấy ngày địa phương lúc 00:30 UTC+7', () => {
  const instant = new Date('2026-11-12T00:30:00+07:00');
  assert.equal(HAK.Util.localDateISO(instant), '2026-11-12');
});

test('statusLog mặc định dùng ngày địa phương lúc 00:30 UTC+7', () => {
  const declaration = CM.newDecl({ no: 'QA-1', status: 'opened' });
  const RealDate = global.Date;
  global.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : ['2026-11-12T00:30:00+07:00']));
    }
  };
  try {
    CM.setStatus(declaration, 'waiting');
  } finally {
    global.Date = RealDate;
  }
  assert.equal(declaration.statusLog.at(-1).at, '2026-11-12');
});

test('dateMatch chuẩn hóa timestamp theo múi giờ địa phương lúc 00:30 UTC+7', () => {
  const timestamp = new Date('2026-11-12T00:30:00+07:00').getTime();
  assert.equal(Filters.day(timestamp), '2026-11-12');
  assert.equal(Filters.dateMatch(timestamp, '2026-11-12', '2026-11-12'), true);
});

test('ngày sự kiện Xuất hàng từ fromTs được xuất theo ngày địa phương UTC+7', () => {
  global.HAK.NumFmt = require('../app/js/numfmt.js');
  global.HAK.CustomsModel = CM;
  global.HAK.ContractModel = require('../app/js/contract-model.js');
  const contract = global.HAK.ContractModel.parent({ id: 'qa-contract', type: 'xuatban', details: [] });
  global.HAK.Catalog = { core: { get: () => ({ contracts: [contract], customers: [], customs: [] }) } };
  const ContractFile = require('../app/js/contract-file.js');
  const model = ContractFile.build('qa-contract', [
    {
      key: 'qa-contract',
      lots: [{ fromTs: new Date('2026-11-12T00:30:00+07:00').getTime(), ship: 'QA', trips: 1, delKg: 1000, from: '', to: '' }],
    },
  ]);
  assert.equal(model.ev.find((event) => event[1] === 'Xuất hàng')[0], '2026-11-12');
});
