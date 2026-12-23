import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPaddyShareSectionsText,
  DEFAULT_PADDY_SHARE_SECTION_ORDER,
  formatWhatsAppDate,
  generateNoPurchaseShareText,
  movePaddyShareSection,
  normalizePaddyShareSectionOrder,
} from './paddyShareUtils.ts';

const sampleStats = {
  totalRecBags: 100,
  totalRecWeight: 40,
  totalGodown: 60,
  totalGodownW: 24,
  totalShed: 35,
  totalShedW: 14,
  totalOpen: 5,
  totalOpenW: 2,
};

const pad = (num: number) => (num < 10 && num >= 0 ? `0${num}` : num);

test('generateNoPurchaseShareText matches exact 3-line WhatsApp format without reason', () => {
  const msg = generateNoPurchaseShareText({
    shareHeader: '_*Online खरेदी*_',
    centerName: 'ईळदा',
    dateStr: '2026-12-19',
  });
  assert.equal(
    msg,
    '_*Online खरेदी*_\n`खरेदी केंद्राचे नाव:-ईळदा`\nदिनांक:- 19/12/2026 ला खरेदी नाही'
  );
});

test('generateNoPurchaseShareText appends optional reason cleanly', () => {
  const msg = generateNoPurchaseShareText({
    shareHeader: '_*Online खरेदी*_',
    centerName: 'ईळदा',
    dateStr: '2026-12-20',
    reason: 'रविवार',
  });
  assert.equal(
    msg,
    '_*Online खरेदी*_\n`खरेदी केंद्राचे नाव:-ईळदा`\nदिनांक:- 20/12/2026 ला खरेदी नाही\nकारण:- रविवार'
  );
});

test('generateNoPurchaseShareText matches exact farmer kata-band WhatsApp message', () => {
  const msg = generateNoPurchaseShareText({
    dateStr: '2026-12-22',
    template: 'farmer_kata_band',
    dayWord: 'उद्या',
  });
  assert.equal(
    msg,
    'तांत्रिक अडचण निर्माण झाल्यामुळे उद्या दिनांक 22/12/2026 ला धान काटा बंद राहील येणाऱ्या गावांचे नंबर पुढे ढकलण्यात आले आहे'
  );
});

test('formatWhatsAppDate formats yyyy-MM-dd without timezone shifts', () => {
  assert.equal(formatWhatsAppDate('2026-12-19'), '19/12/2026');
  assert.equal(formatWhatsAppDate('2026-01-05'), '05/01/2026');
});

test('normalizePaddyShareSectionOrder removes duplicates/invalid keys and appends missing defaults', () => {
  assert.deepEqual(normalizePaddyShareSectionOrder(undefined), DEFAULT_PADDY_SHARE_SECTION_ORDER);
  assert.deepEqual(
    normalizePaddyShareSectionOrder(['open', 'invalid', 'open', 'total_weight']),
    ['open', 'total_weight', 'total_bags', 'godown', 'shed']
  );
});

test('movePaddyShareSection swaps adjacent items safely up and down', () => {
  const upOpen = movePaddyShareSection(DEFAULT_PADDY_SHARE_SECTION_ORDER, 'open', 'up');
  assert.deepEqual(upOpen, ['total_bags', 'total_weight', 'godown', 'open', 'shed']);

  // Boundaries remain unchanged
  assert.deepEqual(
    movePaddyShareSection(DEFAULT_PADDY_SHARE_SECTION_ORDER, 'total_bags', 'up'),
    DEFAULT_PADDY_SHARE_SECTION_ORDER
  );
  assert.deepEqual(
    movePaddyShareSection(DEFAULT_PADDY_SHARE_SECTION_ORDER, 'open', 'down'),
    DEFAULT_PADDY_SHARE_SECTION_ORDER
  );

  const downBags = movePaddyShareSection(DEFAULT_PADDY_SHARE_SECTION_ORDER, 'total_bags', 'down');
  assert.deepEqual(downBags, ['total_weight', 'total_bags', 'godown', 'shed', 'open']);
});

test('buildPaddyShareSectionsText preserves exact default output and respects custom order', () => {
  const defaultText = buildPaddyShareSectionsText(DEFAULT_PADDY_SHARE_SECTION_ORDER, sampleStats, pad);
  assert.equal(
    defaultText,
    `> *एकुण पोते:-*   *100*
> *एकुण वजन:-* *40.00*

> *गोदामात खरेदी*
* पोते   :- 60
* वजन :- 24.00
> *शेडमध्ये खरेदी*
* पोते   :- 35
* वजन :- 14.00
> *उघडयावर खरेदी*
* पोते    :- 05
* वजन  :- 2.00`
  );

  const customText = buildPaddyShareSectionsText(
    ['open', 'shed', 'godown', 'total_weight', 'total_bags'],
    sampleStats,
    pad
  );
  assert.equal(
    customText,
    `> *उघडयावर खरेदी*
* पोते    :- 05
* वजन  :- 2.00
> *शेडमध्ये खरेदी*
* पोते   :- 35
* वजन :- 14.00
> *गोदामात खरेदी*
* पोते   :- 60
* वजन :- 24.00

> *एकुण वजन:-* *40.00*
> *एकुण पोते:-*   *100*`
  );
});
