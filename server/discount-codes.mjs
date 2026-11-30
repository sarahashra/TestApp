export const discountCodesKey = 'discountCodes';
const endpoint = '/api/admin/discount-codes';
const normalize = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
const empty = value => value === '' || value == null;
const reference = {
  code: 'NISA-8KL3BU', type: 'FIXED', value: 50, minOrderAmount: null,
  validFrom: '2026-10-18T15:49:18.715Z', validUntil: '2026-11-17T15:49:18.714Z',
  usageLimit: 1, usedCount: 0, enabled: true,
  createdAt: '2026-10-18T15:49:18.718Z', updatedAt: '2026-10-18T15:49:18.718Z',
};

export function discountAmount(subtotal, percent = 0) {
  return Math.round(subtotal * percent) / 100;
}

function listCodes(store) {
  return store.getSetting(discountCodesKey, [reference]).map(row => ({
    ...row, code: normalize(row.code), type: row.type === 'FIXED' ? 'FIXED' : 'PERCENT',
    value: row.value ?? row.percent,
    minOrderAmount: row.minOrderAmount ?? null, validFrom: row.validFrom ?? '',
    validUntil: row.validUntil ?? '', usageLimit: row.usageLimit ?? null, usedCount: row.usedCount ?? 0,
    enabled: row.enabled === true, createdAt: row.createdAt ?? '', updatedAt: row.updatedAt ?? '',
  }));
}

export function findDiscount(store, value) {
  const code = normalize(value);
  return code ? listCodes(store).find(row => row.code === code) : undefined;
}

export function evaluateDiscount(discount, subtotal) {
  if (!discount?.enabled || !Number.isFinite(subtotal) || subtotal <= 0) throw new Error('Invalid discount code');
  const now = Date.now();
  if (discount.validFrom && Date.parse(discount.validFrom) > now) throw new Error('This discount code is not active yet.');
  if (discount.validUntil && Date.parse(discount.validUntil) <= now) throw new Error('This discount code has expired.');
  if (discount.usageLimit !== null && discount.usedCount >= discount.usageLimit) throw new Error('This discount code has reached its usage limit.');
  if (discount.minOrderAmount !== null && subtotal < discount.minOrderAmount) {
    throw new Error('This discount code requires an order of at least ' + discount.minOrderAmount.toFixed(2) + ' EGP.');
  }
  const amount = discount.type === 'FIXED' ? discount.value : discountAmount(subtotal, discount.value);
  return Math.min(subtotal, amount);
}

export function planDiscountRedemption(store, code, subtotal) {
  const rows = listCodes(store);
  const previous = rows.find(row => row.code === normalize(code));
  const amount = evaluateDiscount(previous, subtotal);
  return { amount, rows: rows.map(row => row.code === previous.code ? { ...row, usedCount: row.usedCount + 1 } : row) };
}

function date(value) {
  if (empty(value)) return '';
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('Enter a valid date.');
  return new Date(value).toISOString();
}

function money(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1e8 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.001;
}

function validated(code, input, previous, importing = false) {
  if (!/^[A-Z0-9_-]{2,40}$/.test(code)) throw new Error('Use 2 to 40 letters, numbers, dashes or underscores for the code.');
  const legacy = input.type === undefined && input.percent !== undefined;
  const type = legacy ? 'PERCENT' : input.type;
  const value = legacy ? input.percent : input.value;
  if (type === 'PERCENT' ? !Number.isInteger(value) || value < (legacy ? 1 : 0) || value > 100 :
      type !== 'FIXED' || !money(value)) throw new Error('Enter a whole percentage from 0 to 100 or a valid fixed amount.');
  const minOrderAmount = empty(input.minOrderAmount) ? null : input.minOrderAmount;
  const usageLimit = empty(input.usageLimit) ? null : input.usageLimit;
  const usedCount = previous?.usedCount ?? (importing && !empty(input.usedCount) ? input.usedCount : 0);
  if (minOrderAmount !== null && !money(minOrderAmount)) throw new Error('Enter a valid minimum order amount.');
  if (usageLimit !== null && (!Number.isSafeInteger(usageLimit) || usageLimit < 0)) throw new Error('Enter a whole number for the usage limit.');
  if (!Number.isSafeInteger(usedCount) || usedCount < 0) throw new Error('Enter a valid usage count.');
  if (typeof input.enabled !== 'boolean') throw new Error('Choose whether the discount code is enabled.');
  const validFrom = date(input.validFrom);
  const validUntil = date(input.validUntil);
  if (validFrom && validUntil && validFrom >= validUntil) throw new Error('Valid until must be later than valid from.');
  const now = new Date().toISOString();
  return {
    code, type, value, minOrderAmount, validFrom, validUntil, usageLimit, usedCount, enabled: input.enabled,
    createdAt: previous?.createdAt || (importing && date(input.createdAt)) || now,
    updatedAt: (importing && date(input.updatedAt)) || now,
    ...(type === 'PERCENT' && { percent: value }),
  };
}

export function registerDiscountCodes(app, store, requireAdmin) {
  const success = (res, data) => res.json({ success: true, data });
  const error = (res, status, message) => res.status(status).json({ success: false, message });
  const save = (res, rows) => {
    store.setSetting(discountCodesKey, rows);
    return success(res, rows);
  };
  const existingRewards = () => new Set(store.getSetting('loyaltyCoupons', []).map(coupon => normalize(coupon.code)));

  app.get(endpoint, requireAdmin, (_req, res) => success(res, listCodes(store)));
  app.post(endpoint + '/bulk', requireAdmin, (req, res) => {
    const { codes, action } = req.body ?? {};
    if (!Array.isArray(codes) || !codes.length || !['enable', 'disable', 'delete'].includes(action)) {
      return error(res, 400, 'Select codes and an action.');
    }
    const selected = new Set(codes.map(normalize));
    const rows = listCodes(store);
    if (action === 'delete') return save(res, rows.filter(row => !selected.has(row.code)));
    const enabled = action === 'enable';
    const updatedAt = new Date().toISOString();
    return save(res, rows.map(row => selected.has(row.code) && row.enabled !== enabled ? { ...row, enabled, updatedAt } : row));
  });
  app.post(endpoint + '/import', requireAdmin, (req, res) => {
    const input = req.body?.codes;
    if (!Array.isArray(input) || !input.length || input.length > 500) return error(res, 400, 'Import between 1 and 500 codes.');
    const rows = listCodes(store);
    const known = new Set([...rows.map(row => row.code), ...existingRewards()]);
    const added = [];
    for (const [index, incoming] of input.entries()) {
      const code = normalize(incoming?.code);
      if (known.has(code)) continue;
      try {
        added.push(validated(code, incoming ?? {}, undefined, true));
        known.add(code);
      } catch (reason) {
        return error(res, 400, 'Row ' + (index + 2) + ' — ' + reason.message);
      }
    }
    return added.length ? save(res, [...rows, ...added]) : success(res, rows);
  });
  app.put(endpoint + '/:code', requireAdmin, (req, res) => {
    const code = normalize(req.params.code);
    const input = req.body ?? {};
    const rows = listCodes(store);
    const previous = rows.find(row => row.code === code);
    if ((previous && input.update !== true) || (!previous && existingRewards().has(code))) {
      return error(res, 409, 'This discount code already exists.');
    }
    if (!previous && input.update === true) return error(res, 404, 'Discount code not found.');
    let row;
    try {
      row = validated(code, input, previous);
    } catch (reason) {
      return error(res, 400, reason.message);
    }
    return save(res, previous ? rows.map(item => item.code === code ? row : item) : [...rows, row]);
  });
}
