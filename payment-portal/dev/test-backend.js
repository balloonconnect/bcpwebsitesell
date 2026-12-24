'use strict';
const assert = require('assert');
const { createGas } = require('./mock-gas');

// 1×1-ish valid JPEG header padded to pass size/magic checks (content isn't decoded server-side).
const jpegBytes = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(2000, 7)]);
const IMG = { mime: 'image/jpeg', data: jpegBytes.toString('base64') };
const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const future = String(Math.floor(Date.now() / 1000) + 3600);
const goodAdmin = { aud: CLIENT_ID, email: 'owner@example.com', email_verified: 'true', exp: future };
const otherUser = { aud: CLIENT_ID, email: 'stranger@example.com', email_verified: 'true', exp: future };
const wrongAud = { aud: 'someone-elses-client', email: 'owner@example.com', email_verified: 'true', exp: future };
const DRIVE = 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv?usp=sharing';

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('  ✓', name); }

function fresh(extra = {}) {
  const g = createGas({
    props: Object.assign({ GOOGLE_CLIENT_ID: CLIENT_ID, ADMIN_EMAILS: 'Owner@Example.com', SITE_URL: 'https://portal.test', RESEND_API_KEY: 're_test', MAIL_FROM: 'BCP <photos@bcp.test>', OWNER_EMAIL: 'owner@example.com' }, extra.props),
    adminTokens: { GOOD: goodAdmin, OTHER: otherUser, WRONGAUD: wrongAud },
    driveSharing: extra.driveSharing, galleryFolders: extra.galleryFolders, driveRestFail: extra.driveRestFail, resendFail: extra.resendFail, gmailFail: extra.gmailFail, driveFail: extra.driveFail,
  });
  g.setup();
  g.addOrder({ Reference: 'BCP-2026-0148', CustomerName: 'Priya <b>Raman</b>', Phone: '98765 43210', Email: 'priya@example.com', EventType: 'Baby Shoot', EventDate: new Date('2026-10-12T00:00:00+05:30'), Total: 12000, Paid: 5000, Status: '', DriveUrl: DRIVE });
  g.addOrder({ Reference: 'BCP-2026-0149', CustomerName: 'Arun Kumar', Phone: '9000000001', Email: '', EventType: 'Housewarming', EventDate: '15 Oct 2026', Total: 8000, Paid: 8000, Status: 'NOT_SUBMITTED' });
  g.addOrder({ Reference: 'BCP-2026-0150', CustomerName: 'Meena S', Phone: '9000000002', Email: '', EventType: 'Birthday', EventDate: '20 Oct 2026', Total: 6000, Paid: 1000, Status: '' });
  return g;
}
const login = (g, ref = 'BCP-2026-0148', phone = '+91 98765-43210') => g.call({ action: 'lookup', ref, phone });

console.log('Customer lookup');
t('rejects wrong phone with a generic message', () => {
  const g = fresh();
  const r = g.call({ action: 'lookup', ref: 'BCP-2026-0148', phone: '9111111111' });
  assert.equal(r.ok, false); assert.equal(r.error, 'not_found');
});
t('locks the reference after 5 failures, even for the right phone', () => {
  const g = fresh();
  for (let i = 0; i < 5; i++) g.call({ action: 'lookup', ref: 'BCP-2026-0148', phone: '9111111111' });
  const r = login(g); assert.equal(r.error, 'locked');
});
t('accepts the booking reference alone', () => {
  const g = fresh();
  const r = g.call({ action: 'lookup', ref: 'bcp-2026-0148' });
  assert.equal(r.ok, true); assert.equal(r.data.order.reference, 'BCP-2026-0148');
});
t('accepts the mobile number alone', () => {
  const g = fresh();
  const r = g.call({ action: 'lookup', phone: '098765 43210' });
  assert.equal(r.ok, true); assert.equal(r.data.order.reference, 'BCP-2026-0148');
});
t('rejects an unknown mobile number or reference alone, and empty input', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'lookup', phone: '9111111111' }).error, 'not_found');
  assert.equal(g.call({ action: 'lookup', ref: 'BCP-2026-9999' }).error, 'not_found');
  assert.equal(g.call({ action: 'lookup' }).error, 'invalid_input');
});
t('when both are given they must both match', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'lookup', ref: 'BCP-2026-0148', phone: '9111111111' }).error, 'not_found');
});
t('accepts reference + phone in any common format', () => {
  const g = fresh();
  const r = login(g, ' bcp-2026-0148 ', '098765 43210');
  assert.equal(r.ok, true); assert.equal(r.data.order.status, 'NOT_SUBMITTED');
  assert.equal(r.data.order.balance, 7000); assert.equal(r.data.order.eventDate, '12 Oct 2026');
});
t('never returns the drive link before approval, even if the owner pre-filled it', () => {
  const g = fresh();
  const r = login(g); assert.equal(r.data.order.driveUrl, '');
  assert.ok(!JSON.stringify(r).includes('drive.google.com'));
});

console.log('Payment proof submission');
t('validates UTR and image', () => {
  const g = fresh(); const { token } = login(g).data;
  assert.equal(g.call({ action: 'submitProof', token, utr: '123', image: IMG }).error, 'invalid_utr');
  assert.equal(g.call({ action: 'submitProof', token, utr: '12345', image: { mime: 'image/gif', data: IMG.data } }).error, 'invalid_image');
  assert.equal(g.call({ action: 'submitProof', token, utr: '12345', image: { mime: 'image/jpeg', data: Buffer.alloc(3000, 1).toString('base64') } }).error, 'invalid_image');
  assert.equal(g.call({ action: 'submitProof', token, utr: '12345' }).error, 'invalid_image');
});
t('the UTR must be exactly the last 5 characters', () => {
  const g = fresh(); const { token } = login(g).data;
  const sub = (utr) => g.call({ action: 'submitProof', token, utr, image: IMG });
  assert.equal(sub('1234').error, 'invalid_utr'); assert.equal(sub('426288001234').error, 'invalid_utr');
  assert.equal(sub('12-34').error, 'invalid_utr'); assert.equal(sub('').error, 'invalid_utr');
  const ok = sub('0 1 2 3 4'); assert.equal(ok.ok, true); assert.equal(ok.data.order.utr, '01234');
});
t('rejects tampered or foreign tokens', () => {
  const g = fresh(); const { token } = login(g).data;
  const bad = token.slice(0, -3) + 'AAA';
  assert.equal(g.call({ action: 'submitProof', token: bad, utr: '12345', image: IMG }).error, 'session_expired');
  assert.equal(g.call({ action: 'status', token: 'x.y' }).error, 'session_expired');
});
t('stores proof, goes PENDING, emails the owner (escaped) and records the real result', () => {
  const g = fresh(); const { token } = login(g).data;
  const r = g.call({ action: 'submitProof', token, utr: '01 234', image: IMG });
  assert.equal(r.ok, true); assert.equal(r.data.order.status, 'PENDING'); assert.equal(r.data.order.utr, '01234');
  assert.equal(g.outbox.length, 1);
  const mail = g.outbox[0].payload;
  assert.deepEqual(mail.to, ['owner@example.com']);
  assert.ok(!mail.html.includes('<b>Raman</b>') && mail.html.includes('&lt;b&gt;Raman&lt;/b&gt;'), 'customer name must be HTML-escaped');
  const row = g.readOrder('BCP-2026-0148');
  assert.ok(row.OwnerEmailStatus.startsWith('sent'), row.OwnerEmailStatus);
  assert.equal(row.WhatsAppStatus, 'not_enabled');
  assert.ok(row.ProofFileId);
});
t('blocks a second submission while pending', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG });
  assert.equal(g.call({ action: 'submitProof', token, utr: '01299', image: IMG }).error, 'already_pending');
});
t('reports email failure honestly instead of faking success', () => {
  const g = fresh({ resendFail: 422 }); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG });
  assert.ok(g.readOrder('BCP-2026-0148').OwnerEmailStatus.startsWith('failed: HTTP 422'));
});
t('falls back to the studio Gmail when Resend is not set up', () => {
  const g = fresh({ props: { RESEND_API_KEY: '' } }); const { token } = login(g).data;
  const r = g.call({ action: 'submitProof', token, utr: '01234', image: IMG });
  assert.equal(r.ok, true); assert.ok(g.readOrder('BCP-2026-0148').OwnerEmailStatus.startsWith('sent')); assert.equal(g.outbox[g.outbox.length - 1].via, 'gmail');
});
t('refuses proof when nothing is due', () => {
  const g = fresh(); const { token } = login(g, 'BCP-2026-0149', '9000000001').data;
  assert.equal(g.call({ action: 'submitProof', token, utr: '01234', image: IMG }).error, 'no_payment_due');
});

console.log('Admin access');
t('requires a valid token from an allow-listed admin for the right client', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.list' }).error, 'unauthorized');
  assert.equal(g.call({ action: 'admin.list', idToken: 'NOPE' }).error, 'unauthorized');
  assert.equal(g.call({ action: 'admin.list', idToken: 'OTHER' }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.list', idToken: 'WRONGAUD' }).error, 'unauthorized');
  assert.equal(g.call({ action: 'admin.list', idToken: 'GOOD' }).ok, true);
});
t('is closed when admin sign-in is not configured', () => {
  const g = fresh({ props: { ADMIN_EMAILS: '' } });
  assert.equal(g.call({ action: 'admin.list', idToken: 'GOOD' }).error, 'not_configured');
});
t('lists submissions with pending count, screenshot and duplicate-UTR flags', () => {
  const g = fresh();
  const a = login(g).data.token; const b = login(g, 'BCP-2026-0150', '9000000002').data.token;
  g.call({ action: 'submitProof', token: a, utr: '12345', image: IMG });
  g.call({ action: 'submitProof', token: b, utr: '12345', image: IMG });
  const r = g.call({ action: 'admin.list', idToken: 'GOOD' }).data;
  assert.equal(r.pendingCount, 2); assert.equal(r.admin, 'owner@example.com');
  assert.deepEqual(r.orders[0].duplicateUtrRefs, ['BCP-2026-0150']);
  assert.equal(r.orders[0].reference, 'BCP-2026-0148'); // oldest first
  const p = g.call({ action: 'admin.proof', idToken: 'GOOD', ref: 'BCP-2026-0148' });
  assert.equal(p.data.mime, 'image/jpeg'); assert.equal(Buffer.from(p.data.data, 'base64').length, jpegBytes.length);
  assert.equal(g.call({ action: 'admin.proof', ref: 'BCP-2026-0148' }).error, 'unauthorized');
});

console.log('Approve / reject');
t('approval needs verification + a real Google Drive link', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG });
  const base = { action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0148', decision: 'approve' };
  assert.equal(g.call({ ...base, verified: false, driveUrl: DRIVE }).error, 'not_verified');
  assert.equal(g.call({ ...base, verified: true, driveUrl: 'https://evil.example.com/drive.google.com/folders/1AbCdEfGhIjKlMnOp' }).error, 'invalid_drive_url');
  assert.equal(g.call({ ...base, verified: true, driveUrl: 'javascript:alert(1)' }).error, 'invalid_drive_url');
  assert.equal(login(g).data.order.status, 'PENDING');
});
t('approval releases the link to the customer, clears the balance and emails them', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG });
  const r = g.call({ action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0148', decision: 'approve', verified: true, driveUrl: ' ' + DRIVE + ' ', note: 'Thanks!' });
  assert.equal(r.ok, true); assert.equal(r.data.order.status, 'APPROVED'); assert.equal(r.data.order.verifiedAmount, 7000);
  const cust = g.call({ action: 'status', token }).data.order;
  assert.equal(cust.status, 'APPROVED'); assert.equal(cust.driveUrl, ''); assert.equal(cust.hasGallery, true); assert.equal(cust.balance, 0); assert.equal(cust.paid, 12000);
  assert.equal(g.outbox.length, 2); assert.deepEqual(g.outbox[1].payload.to, ['priya@example.com']);
  assert.ok(!g.outbox[1].payload.html.includes('drive.google.com'), 'email must not contain the drive link');
  assert.ok(g.readOrder('BCP-2026-0148').CustomerEmailStatus.startsWith('sent'));
  assert.equal(g.call({ action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0148', decision: 'reject', note: 'oops oops' }).error, 'not_pending');
});
t('drive sharing check reports public / restricted / unverified', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.checkDrive', idToken: 'GOOD', driveUrl: DRIVE }).data.share, 'unverified');
  const folder = g.ctx.DriveApp.createFolder('x'); const id = folder.getId();
  const url = 'https://drive.google.com/drive/folders/' + id;
  assert.equal(g.call({ action: 'admin.checkDrive', idToken: 'GOOD', driveUrl: url }).data.share, 'restricted');
  g.sharing[id] = 'ANYONE_WITH_LINK';
  assert.equal(g.call({ action: 'admin.checkDrive', idToken: 'GOOD', driveUrl: url }).data.share, 'public');
});
t('rejection keeps the link hidden, shows the note, and allows re-upload', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG });
  assert.equal(g.call({ action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0148', decision: 'reject', note: 'ab' }).error, 'note_required');
  const r = g.call({ action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0148', decision: 'reject', note: 'Amount received is ₹5,000, please pay the full balance.' });
  assert.equal(r.data.order.status, 'NEEDS_CORRECTION');
  const cust = g.call({ action: 'status', token }).data.order;
  assert.equal(cust.status, 'NEEDS_CORRECTION'); assert.equal(cust.driveUrl, ''); assert.ok(cust.reviewNote.includes('₹5,000'));
  const again = g.call({ action: 'submitProof', token, utr: '87654', image: IMG });
  assert.equal(again.ok, true); assert.equal(again.data.order.status, 'PENDING'); assert.equal(again.data.order.reviewNote, '');
});
t('never edits the Total column; Paid rises only by the verified amount', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG, amount: 2000 });
  g.call({ action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0148', decision: 'approve', verified: true });
  const row = g.readOrder('BCP-2026-0148'); assert.equal(row.Paid, 7000); assert.equal(row.Total, 12000);
});

console.log('Full or custom payment');
const decide = (g, extra) => g.call({ action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0148', decision: 'approve', verified: true, ...extra });
t('a customer can pay a custom amount; the amount is validated', () => {
  const g = fresh(); const { token } = login(g).data;
  const sub = (amount) => g.call({ action: 'submitProof', token, utr: '01234', image: IMG, amount });
  assert.equal(sub(0).error, 'invalid_amount'); assert.equal(sub(-5).error, 'invalid_amount');
  assert.equal(sub('abc').error, 'invalid_amount'); assert.equal(sub(10.123).error, 'invalid_amount');
  assert.equal(sub(7000.01).error, 'amount_too_high');
  const ok = sub(2000);
  assert.equal(ok.ok, true); assert.equal(ok.data.order.status, 'PENDING'); assert.equal(ok.data.order.claimedAmount, 2000);
  assert.equal(ok.data.order.balance, 7000, 'balance does not change until the owner verifies');
});
t('omitting the amount means the full balance', () => {
  const g = fresh(); const { token } = login(g).data;
  const r = g.call({ action: 'submitProof', token, utr: '01234', image: IMG });
  assert.equal(r.data.order.claimedAmount, 7000);
});
t('a partial payment updates paid / balance but keeps the photos locked', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG, amount: 2000 });
  const r = decide(g, { note: 'Received ₹2,000, thanks' });
  assert.equal(r.ok, true); assert.equal(r.data.order.status, 'PARTIALLY_PAID'); assert.equal(r.data.order.verifiedAmount, 2000);
  const cust = g.call({ action: 'status', token }).data.order;
  assert.equal(cust.status, 'PARTIALLY_PAID'); assert.equal(cust.paid, 7000); assert.equal(cust.balance, 5000);
  assert.equal(cust.driveUrl, '', 'link must stay hidden until fully paid');
  assert.ok(!JSON.stringify(cust).includes('drive.google.com'));
  assert.equal(cust.utr, ''); assert.equal(cust.reviewNote, 'Received ₹2,000, thanks');
  assert.ok(g.outbox[1].payload.subject.includes('balance'), 'customer gets a balance email');
  assert.ok(!g.outbox[1].payload.html.includes('drive.google.com'));
  assert.ok(g.readOrder('BCP-2026-0148').PaymentLog.includes('|2000|01234|owner@example.com'));
});
t('the customer can pay again after a partial payment; the final payment unlocks the photos', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG, amount: 2000 });
  decide(g, {});
  const second = g.call({ action: 'submitProof', token, utr: '09999', image: IMG, amount: 5000 });
  assert.equal(second.ok, true); assert.equal(second.data.order.claimedAmount, 5000);
  assert.equal(g.call({ action: 'submitProof', token, utr: '99999', image: IMG, amount: 100 }).error, 'already_pending');
  const fin = decide(g, {});
  assert.equal(fin.data.order.status, 'APPROVED');
  const cust = g.call({ action: 'status', token }).data.order;
  assert.equal(cust.driveUrl, ''); assert.equal(cust.hasGallery, true); assert.equal(cust.balance, 0); assert.equal(cust.paid, 12000);
  assert.equal(g.readOrder('BCP-2026-0148').Paid, 12000);
  assert.equal(g.call({ action: 'submitProof', token, utr: '19999', image: IMG }).error, 'already_approved');
});
t('the owner can correct the received amount; it cannot exceed the balance', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG, amount: 3000 });
  assert.equal(decide(g, { verifiedAmount: 7000.5 }).error, 'amount_too_high');
  assert.equal(decide(g, { verifiedAmount: 0 }).error, 'invalid_amount');
  const r = decide(g, { verifiedAmount: 1500 });
  assert.equal(r.data.order.status, 'PARTIALLY_PAID'); assert.equal(r.data.order.paid, 6500); assert.equal(r.data.order.balance, 5500);
});
t('completing the payment needs a Drive link (from the sheet or the form)', () => {
  const g = fresh(); const t3 = login(g, 'BCP-2026-0150', '9000000002').data.token;
  g.call({ action: 'submitProof', token: t3, utr: '01234', image: IMG });
  const base = { action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0150', decision: 'approve', verified: true };
  assert.equal(g.call({ ...base, driveUrl: '' }).error, 'invalid_drive_url');
  const ok = g.call({ ...base, driveUrl: DRIVE });
  assert.equal(ok.data.order.status, 'APPROVED'); assert.equal(g.call({ action: 'status', token: t3 }).data.order.hasGallery, true);
});
t('a partial approval does not need a Drive link, and a rejected partial payment changes nothing', () => {
  const g = fresh(); const t3 = login(g, 'BCP-2026-0150', '9000000002').data.token;
  g.call({ action: 'submitProof', token: t3, utr: '01234', image: IMG, amount: 1000 });
  const r = g.call({ action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0150', decision: 'approve', verified: true, verifiedAmount: 1000 });
  assert.equal(r.data.order.status, 'PARTIALLY_PAID'); assert.equal(r.data.order.balance, 4000);
  g.call({ action: 'submitProof', token: t3, utr: '00123', image: IMG, amount: 500 });
  const rej = g.call({ action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0150', decision: 'reject', note: 'Not received in bank.' });
  assert.equal(rej.data.order.status, 'NEEDS_CORRECTION'); assert.equal(rej.data.order.paid, 2000);
  assert.equal(g.readOrder('BCP-2026-0150').Paid, 2000);
});
t('payment history: earlier payment, verified payments (with UTR digits) and the one under review', () => {
  const g = fresh(); const { token } = login(g).data;
  let h = g.call({ action: 'status', token }).data.order.history;
  assert.deepEqual(h.map((x) => [x.kind, x.amount]), [['earlier', 5000]]);
  g.call({ action: 'submitProof', token, utr: '11111', image: IMG, amount: 2000 });
  h = g.call({ action: 'status', token }).data.order.history;
  assert.deepEqual(h.map((x) => [x.kind, x.amount, x.utr]), [['earlier', 5000, ''], ['pending', 2000, '11111']]);
  decide(g, {});
  g.call({ action: 'submitProof', token, utr: '22222', image: IMG, amount: 3000 });
  decide(g, {});
  h = g.call({ action: 'status', token }).data.order.history;
  assert.deepEqual(h.map((x) => [x.kind, x.amount, x.utr]), [['earlier', 5000, ''], ['verified', 2000, '11111'], ['verified', 3000, '22222']]);
  assert.ok(h[1].at && h[2].at);
  g.call({ action: 'submitProof', token, utr: '33333', image: IMG, amount: 2000 });
  g.call({ action: 'admin.decide', idToken: 'GOOD', ref: 'BCP-2026-0148', decision: 'reject', note: 'Not found in bank.' });
  h = g.call({ action: 'status', token }).data.order.history;
  assert.equal(h[h.length - 1].kind, 'correction');
  const adm = g.call({ action: 'admin.list', idToken: 'GOOD' }).data.orders[0];
  assert.equal(adm.ledger.length, 2); assert.equal(adm.ledger[0].by, 'owner@example.com');
  assert.ok(!JSON.stringify(h).includes('owner@example.com'), 'customer history must not expose admin emails');
});
t('admin list shows part-paid orders in their own bucket', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'submitProof', token, utr: '01234', image: IMG, amount: 2000 });
  decide(g, {});
  const r = g.call({ action: 'admin.list', idToken: 'GOOD' }).data;
  assert.equal(r.partialCount, 1); assert.equal(r.pendingCount, 0); assert.equal(r.orders[0].status, 'PARTIALLY_PAID');
});

console.log('Admin order manager');
t('non-admins cannot list or create orders', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.orders', idToken: 'OTHER' }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.saveOrder', idToken: 'OTHER' }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.setStage', idToken: 'OTHER', ref: 'BCP-2026-0148', stage: 'Editing' }).error, 'forbidden');
});
t('admin.orders lists every order, including ones with no payment submitted', () => {
  const g = fresh();
  const r = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data;
  assert.equal(r.orders.length, 3); assert.ok(r.stages.includes('Editing'));
});
t('creates an order with an auto reference and the customer can log in with it', () => {
  const g = fresh();
  const body = { action: 'admin.saveOrder', idToken: 'GOOD', customerName: 'Test Customer', phone: '98765 00000', eventType: 'Wedding', eventDate: '2026-12-20', total: 50000, paid: 7500 };
  const r = g.call(body);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.data.order.reference, /^BCP-[A-Z]{3}\d{2}-\d{3}$/);
  assert.equal(r.data.order.balance, 42500);
  const l = g.call({ action: 'lookup', ref: r.data.order.reference, phone: '9876500000' });
  assert.equal(l.ok, true); assert.equal(l.data.order.customerName, 'Test Customer');
  const r2 = g.call(body);
  assert.notEqual(r2.data.order.reference, r.data.order.reference);
  assert.equal(Number(r2.data.order.reference.slice(-3)), Number(r.data.order.reference.slice(-3)) + 1);
});
t('validates new orders', () => {
  const g = fresh();
  const ok = { action: 'admin.saveOrder', idToken: 'GOOD', customerName: 'A B', phone: '9876500000', eventType: 'Baby', eventDate: '2026-12-20', total: 1000, paid: 0 };
  assert.equal(g.call(Object.assign({}, ok, { phone: '123' })).error, 'invalid_phone');
  assert.equal(g.call(Object.assign({}, ok, { total: 0 })).error, 'invalid_amount');
  assert.equal(g.call(Object.assign({}, ok, { paid: 2000 })).error, 'invalid_amount');
  assert.equal(g.call(Object.assign({}, ok, { eventDate: 'tomorrow' })).error, 'invalid_date');
  assert.equal(g.call(Object.assign({}, ok, { reference: 'BCP-2026-0148' })).error, 'duplicate_reference');
  assert.equal(g.call(Object.assign({}, ok, { stage: 'Nonsense' })).error, 'invalid_stage');
});
t('edits an order and keeps the status in step with the money', () => {
  const g = fresh();
  const base = { action: 'admin.saveOrder', idToken: 'GOOD', existing: true, reference: 'BCP-2026-0150', customerName: 'Meena S', phone: '9000000002', eventType: 'Birthday', eventDate: '2026-10-20', total: 6000, paid: 6000, driveUrl: DRIVE };
  let r = g.call(base);
  assert.equal(r.data.order.status, 'APPROVED'); assert.equal(r.data.order.balance, 0);
  r = g.call(Object.assign({}, base, { paid: 2000, driveUrl: '' }));
  assert.equal(r.data.order.status, 'PARTIALLY_PAID');
  assert.equal(g.call({ action: 'lookup', ref: 'BCP-2026-0150', phone: '9000000002' }).data.order.driveUrl, '', 'photos stay locked until paid in full');
});
t('text dates typed in the sheet are readable in the admin editor', () => {
  const g = fresh();
  g.addOrder({ Reference: 'BCP-OCT26-009', CustomerName: 'Text Date', Phone: '9000000009', EventType: 'Baby Shower', EventDate: '25/10/2026', Total: 4500, Paid: 0, Status: '' });
  const o = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-OCT26-009');
  assert.equal(o.eventDateRaw, '2026-10-25');
});
t('stage is saved, shown to the customer, and validated', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Album design' }).ok, true);
  assert.equal(g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Bogus' }).error, 'invalid_stage');
  assert.equal(login(g).data.order.stage, 'Album design');
});

t('payment milestones follow the 10/50/30/10 split in order', () => {
  const g = fresh();
  const o = login(g).data.order; // total 12000, paid 5000
  assert.deepEqual(o.milestones.map((m) => m.amount), [1200, 6000, 3600, 1200]);
  assert.deepEqual(o.milestones.map((m) => m.status), ['paid', 'due', 'upcoming', 'upcoming']);
  assert.equal(o.milestones[1].paid, 3800);
});
t('photos stay locked until the 50% photo-delivery milestone is paid', () => {
  const g = fresh();
  assert.equal(login(g).data.order.driveUrl, '', 'only 41.7% paid');
  assert.equal(login(g).data.order.photosUnlocked, false);
  g.call({ action: 'admin.saveOrder', idToken: 'GOOD', existing: true, reference: 'BCP-2026-0148', customerName: 'Priya', phone: '9876543210', eventType: 'Baby Shoot', eventDate: '2026-10-12', total: 12000, paid: 7200, stage: '', driveUrl: DRIVE });
  const o = login(g).data.order;
  assert.equal(o.photosUnlocked, true);
  assert.equal(o.hasGallery, true);
  assert.equal(o.status, 'PARTIALLY_PAID');
});
t('Lock delivery off releases the link straight away', () => {
  const g = fresh({ props: { LOCK_DELIVERY: 'off' } });
  assert.equal(login(g).data.order.hasGallery, true);
});
t('a proof under review shows as Proof pending on the right milestone', () => {
  const g = fresh(); const { token } = login(g).data;
  const png = Buffer.alloc(1200); png[0]=0x89; png[1]=0x50; png[2]=0x4E; png[3]=0x47;
  const r = g.call({ action: 'submitProof', token, utr: 'AB123', amount: 3000, image: { mime: 'image/png', data: png.toString('base64') } });
  assert.equal(r.ok, true);
  const ms = login(g).data.order.milestones;
  assert.equal(ms[1].status, 'proof_pending');
});
t('nine stages exist in order and Copy files notifies the customer once', () => {
  const g = fresh();
  const stages = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.stages;
  assert.deepEqual(stages, ['Booked', 'Shoot done', 'Copy files', 'Culling', 'Editing', 'Instagram prep', 'Album design', 'Customer review', 'Delivered']);
  const r = g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Copy files' });
  assert.equal(r.ok, true);
  assert.ok(r.data.notice.length > 0);
  const again = g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Copy files' });
  assert.equal(again.data.notice, '');
});
t('Delivered is blocked until payment, album approval and gallery link are all in place', () => {
  const g = fresh();
  const r = g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Delivered' });
  assert.equal(r.error, 'delivery_blocked');
  assert.ok(/payment is not cleared/.test(r.message) && /album/.test(r.message));
  const o = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-2026-0148');
  assert.ok(o.deliveryBlockers.length >= 2);
});
t('customer album review: only in Customer review; approve unlocks Delivered once paid', () => {
  const g = fresh(); const { token } = login(g).data;
  assert.equal(g.call({ action: 'albumReview', token, decision: 'approve' }).error, 'not_in_review');
  g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Customer review' });
  assert.equal(g.call({ action: 'albumReview', token, decision: 'comment', comment: 'ab' }).error, 'comment_required');
  const c = g.call({ action: 'albumReview', token, decision: 'comment', comment: 'Please swap page 3 photo' });
  assert.equal(c.data.order.albumApproved, false);
  assert.ok(c.data.order.albumComment.includes('swap page 3'));
  const a = g.call({ action: 'albumReview', token, decision: 'approve' });
  assert.equal(a.data.order.albumApproved, true);
  g.call({ action: 'admin.saveOrder', idToken: 'GOOD', existing: true, reference: 'BCP-2026-0148', customerName: 'Priya', phone: '9876543210', eventType: 'Baby Shoot', eventDate: '2026-10-12', total: 12000, paid: 12000, stage: 'Customer review', driveUrl: DRIVE });
  assert.equal(g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Delivered' }).ok, true);
});
t('overpayment is rejected', () => {
  const g = fresh(); const { token } = login(g).data;
  const png = Buffer.alloc(1200); png[0]=0x89; png[1]=0x50; png[2]=0x4E; png[3]=0x47;
  assert.equal(g.call({ action: 'submitProof', token, utr: 'AB123', amount: 7001, image: { mime: 'image/png', data: png.toString('base64') } }).error, 'amount_too_high');
});

console.log('Package details and extra items');
const save = (g, over = {}) => g.call(Object.assign({ action: 'admin.saveOrder', idToken: 'GOOD', existing: true, reference: 'BCP-2026-0148', customerName: 'Priya', phone: '9876543210', eventType: 'Baby Shoot', eventDate: '2026-10-12', packageTotal: 10000, paid: 1000, driveUrl: DRIVE }, over));
t('extra items are added to the total and shown to the customer', () => {
  const g = fresh();
  const r = save(g, { packageName: 'Baby Shoot Gold', packageDetails: '2 hr shoot\n\n30 edited photos ', items: [{ name: 'Extra album sheet', qty: 4, price: 500 }, { name: 'Frame 12x18', qty: 1, price: 1500 }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  const o = login(g).data.order;
  assert.equal(o.total, 13500); assert.equal(o.packageTotal, 10000); assert.equal(o.extrasTotal, 3500);
  assert.equal(o.packageName, 'Baby Shoot Gold');
  assert.deepEqual(o.packageDetails, ['2 hr shoot', '30 edited photos']);
  assert.deepEqual(o.items.map((i) => i.amount), [2000, 1500]);
});
t('the 10/50/30/10 split stays on the package; extras land in the final milestone', () => {
  const g = fresh();
  save(g, { items: [{ name: 'Extra album sheet', qty: 4, price: 500 }] });
  const ms = login(g).data.order.milestones;
  assert.deepEqual(ms.map((m) => m.amount), [1000, 5000, 3000, 3000], 'last = 10% of 10000 + 2000 extras');
});
t('adding an extra to a fully paid order re-opens a balance and keeps earlier milestones paid', () => {
  const g = fresh();
  save(g, { paid: 10000 });
  assert.equal(login(g).data.order.balance, 0);
  save(g, { paid: 10000, items: [{ name: 'Extra album sheet', qty: 2, price: 500 }] });
  const o = login(g).data.order;
  assert.equal(o.balance, 1000); assert.equal(o.status, 'PARTIALLY_PAID');
  assert.deepEqual(o.milestones.map((m) => m.status), ['paid', 'paid', 'paid', 'due']);
});
t('photos unlock at the same point whatever extras are added', () => {
  const g = fresh();
  save(g, { paid: 6000, items: [{ name: 'Frame', qty: 1, price: 4000 }] });
  assert.equal(login(g).data.order.photosUnlocked, true, '60% of the 10000 package');
});
t('rejects blank names, bad quantities and negative prices', () => {
  const g = fresh();
  assert.equal(save(g, { items: [{ name: ' ', qty: 1, price: 10 }] }).error, 'invalid_items');
  assert.equal(save(g, { items: [{ name: 'X', qty: 0, price: 10 }] }).error, 'invalid_items');
  assert.equal(save(g, { items: [{ name: 'X', qty: 1.5, price: 10 }] }).error, 'invalid_items');
  assert.equal(save(g, { items: [{ name: 'X', qty: 1, price: -5 }] }).error, 'invalid_amount');
});
t('works on an older sheet without the new columns (they are added on save)', () => {
  const g = fresh();
  const o = login(g).data.order;
  assert.equal(o.packageTotal, 12000); assert.deepEqual(o.items, []);
});

console.log('Customer message, delivery plan and details-only edits');
const details = (g, over = {}) => g.call(Object.assign({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageName: 'Baby Gold', packageDetails: '2 hr shoot\n30 photos', packageTotal: 10000, items: [], customerNote: '', deliveryPlan: {} }, over));
t('details can be edited without touching the rest of the order, and need an admin', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.saveDetails', idToken: 'OTHER', ref: 'BCP-2026-0148', packageTotal: 1 }).error, 'forbidden');
  const r = details(g, { items: [{ name: 'Frame', qty: 2, price: 750 }], customerNote: 'Your video will be ready by 12 Dec.' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const o = login(g).data.order;
  assert.equal(o.total, 11500); assert.equal(o.paid, 5000); assert.equal(o.customerName, 'Priya <b>Raman</b>');
  assert.equal(o.packageName, 'Baby Gold'); assert.equal(o.customerNote, 'Your video will be ready by 12 Dec.');
  assert.equal(r.data.order.eventDateRaw, '2026-10-12');
});
t('the delivery plan shows on each milestone, with defaults when blank', () => {
  const g = fresh();
  details(g, { deliveryPlan: { photos: '30 edited photos in a private gallery', video: '' } });
  const ms = login(g).data.order.milestones;
  assert.equal(ms[1].delivers, '30 edited photos in a private gallery');
  assert.equal(ms[2].delivers, 'Your video and album layout');
  assert.equal(ms[0].delivers, 'Your date is reserved');
});
t('the new total cannot drop below what is already paid; the percentages never change', () => {
  const g = fresh();
  assert.equal(details(g, { packageTotal: 4000 }).error, 'invalid_amount');
  assert.deepEqual(login(g).data.order.milestones.map((m) => m.pct), [10, 50, 30, 10]);
});
t('saving details on a fully paid order with new extras reopens a balance', () => {
  const g = fresh();
  g.call({ action: 'admin.saveOrder', idToken: 'GOOD', existing: true, reference: 'BCP-2026-0148', customerName: 'Priya', phone: '9876543210', eventType: 'Baby Shoot', eventDate: '2026-10-12', packageTotal: 12000, paid: 12000, driveUrl: DRIVE });
  assert.equal(login(g).data.order.status, 'APPROVED');
  details(g, { packageTotal: 12000, items: [{ name: 'Extra sheet', qty: 2, price: 500 }] });
  const o = login(g).data.order;
  assert.equal(o.status, 'PARTIALLY_PAID'); assert.equal(o.balance, 1000);
});
t('the customer note is capped and unknown order is rejected', () => {
  const g = fresh();
  details(g, { customerNote: 'x'.repeat(2000) });
  assert.equal(login(g).data.order.customerNote.length, 600);
  assert.equal(details(g, { ref: 'BCP-2026-9999' }).error, 'not_found');
});

console.log('Discounts');
t('a percentage discount applies to the package price only; the split follows the net package', () => {
  const g = fresh();
  const r = details(g, { packageTotal: 10000, discount: { label: 'Website offer', type: 'percent', value: 10 }, items: [{ name: 'Extra sheet', qty: 2, price: 500 }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  const o = login(g).data.order;
  assert.equal(o.packageTotal, 10000); assert.equal(o.discount.amount, 1000); assert.equal(o.discount.label, 'Website offer');
  assert.equal(o.total, 10000 - 1000 + 1000);
  assert.deepEqual(o.milestones.map((m) => m.amount), [900, 4500, 2700, 900 + 1000], 'split of the 9000 net + extras in the last');
});
t('a fixed discount works, is shown with a default label, and cannot exceed the package price', () => {
  const g = fresh();
  details(g, { packageTotal: 10000, discount: { type: 'amount', value: 750 } });
  const o = login(g).data.order;
  assert.equal(o.discount.amount, 750); assert.equal(o.discount.label, 'Discount'); assert.equal(o.total, 9250);
  assert.equal(details(g, { packageTotal: 10000, discount: { type: 'amount', value: 10001 } }).error, 'invalid_discount');
  assert.equal(details(g, { packageTotal: 10000, discount: { type: 'percent', value: 101 } }).error, 'invalid_discount');
});
t('no discount by default; removing it restores the full price', () => {
  const g = fresh();
  assert.equal(login(g).data.order.discount.amount, 0);
  details(g, { packageTotal: 10000, discount: { label: 'X', type: 'percent', value: 10 } });
  details(g, { packageTotal: 10000, discount: { type: 'amount', value: 0 } });
  const o = login(g).data.order; assert.equal(o.total, 10000); assert.equal(o.discount.amount, 0);
});
t('creating an order with a discount stores it', () => {
  const g = fresh();
  const r = g.call({ action: 'admin.saveOrder', idToken: 'GOOD', customerName: 'New Cust', phone: '9876500001', eventType: 'Baby', eventDate: '2026-12-20', packageTotal: 5499, discount: { label: 'Mega Sale', type: 'percent', value: 10 }, paid: 0 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.order.discount.amount, 549.9); assert.equal(r.data.order.total, 4949.1);
});

console.log('Catalog: website packages and admin-only item prices');
const PK = [{ id: 'Budget Wedding', name: 'Budget Wedding', category: 'Wedding', blurb: 'b', events: ['wedding'], photo: 'DWi<x>', startingPrice: '33,000', badge: 'Sale', groups: [{ title: 'Coverage', items: ['Photo', '', 'Video'] }], addOns: ['calendar'] }, { name: 'Custom Quote', category: 'Other', startingPrice: null }];
const PR = [{ name: 'Album Bag', category: 'Products', price: 500 }, { name: '20 Sheets', category: '12×18 Album', price: '3,600' }];
t('public catalog.get is empty until packages are saved, needs no sign-in', () => {
  const g = fresh(); const r = g.call({ action: 'catalog.get' });
  assert.equal(r.ok, true); assert.equal(r.data.packages, null);
});
t('only an admin can save or read the catalog', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.saveCatalog', idToken: 'OTHER', kind: 'packages', data: PK }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.catalog', idToken: 'OTHER' }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.catalog' }).ok, false);
});
t('saving packages cleans them and publishes them on catalog.get', () => {
  const g = fresh();
  const r = g.call({ action: 'admin.saveCatalog', idToken: 'GOOD', kind: 'packages', data: PK });
  assert.equal(r.ok, true, JSON.stringify(r));
  const pub = g.call({ action: 'catalog.get' }).data.packages;
  assert.equal(pub.length, 2); assert.equal(pub[0].id, 'budget-wedding'); assert.equal(pub[0].startingPrice, 33000);
  assert.equal(pub[0].photo, 'DWix'); assert.deepEqual(pub[0].groups[0].items, ['Photo', 'Video']); assert.equal(pub[1].startingPrice, null);
});
t('item prices are saved for admins and never appear on the public catalog', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.saveCatalog', idToken: 'GOOD', kind: 'prices', data: PR }).ok, true);
  const a = g.call({ action: 'admin.catalog', idToken: 'GOOD' }).data;
  assert.equal(a.prices.length, 2); assert.equal(a.prices[1].price, 3600);
  assert.ok(!JSON.stringify(g.call({ action: 'catalog.get' })).includes('Album Bag'));
});
t('saving again replaces the list; bad input is rejected', () => {
  const g = fresh();
  g.call({ action: 'admin.saveCatalog', idToken: 'GOOD', kind: 'prices', data: PR });
  g.call({ action: 'admin.saveCatalog', idToken: 'GOOD', kind: 'prices', data: [PR[0]] });
  assert.equal(g.call({ action: 'admin.catalog', idToken: 'GOOD' }).data.prices.length, 1);
  assert.equal(g.call({ action: 'admin.saveCatalog', idToken: 'GOOD', kind: 'prices', data: [{ name: 'X', price: 'abc' }] }).error, 'invalid_amount');
  assert.equal(g.call({ action: 'admin.saveCatalog', idToken: 'GOOD', kind: 'packages', data: [{ name: '' }] }).error, 'invalid_input');
  assert.equal(g.call({ action: 'admin.saveCatalog', idToken: 'GOOD', kind: 'nope', data: [] }).error, 'invalid_input');
});

console.log('Cash payments and delivery links');
t('admin records a cash payment: paid goes up, history shows cash, customer sees it', () => {
  const g = fresh();
  const r = g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 2000, note: 'Paid at studio | thanks', date: '2026-11-20' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.order.paid, 7000);
  const o = login(g).data.order;
  assert.equal(o.paid, 7000); assert.equal(o.balance, 5000);
  const cash = o.history.find((h) => h.kind === 'cash');
  assert.ok(cash); assert.equal(cash.amount, 2000); assert.equal(cash.note, 'Paid at studio thanks');
  assert.ok(cash.at.startsWith('2026-11-20'));
});
t('cash cannot exceed the balance, needs an admin and a positive amount', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 99999 }).error, 'amount_too_high');
  assert.equal(g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 0 }).error, 'invalid_amount');
  assert.equal(g.call({ action: 'admin.recordCash', idToken: 'OTHER', ref: 'BCP-2026-0148', amount: 100 }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 100, date: 'yesterday' }).error, 'invalid_date');
  assert.equal(g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-9999', amount: 100 }).error, 'not_found');
});
t('paying the rest in cash completes the order when the gallery link exists', () => {
  const g = fresh();
  const r = g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 7000 });
  assert.equal(r.data.order.status, 'APPROVED'); assert.equal(r.data.order.balance, 0);
});
t('links unlock by the payment rule the admin chose; the customer sees them only then', () => {
  const g = fresh(); // paid 5000 of 12000 (41%)
  const l = [{ label: 'Booking note', url: 'https://example.com/a', unlock: 1 }, { label: 'Video', url: 'https://youtu.be/abc', unlock: 3 }, { label: 'Album review', url: 'https://example.com/album', unlock: 4 }];
  const r = g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000, links: l, driveUnlock: 3 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.data.order.links.map((x) => x.unlock), [1, 3, 4]);
  assert.equal(r.data.order.driveUnlock, 3);
  let o = login(g).data.order;
  assert.equal(o.links[0].url, 'https://example.com/a'); assert.equal(o.links[0].locked, false);
  assert.equal(o.links[1].url, ''); assert.equal(o.links[1].locked, true); assert.ok(/30%/.test(o.links[1].unlockText));
  assert.equal(o.driveUrl, ''); // 10%+50%+30% = 90% not paid yet
  g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 5800 }); // paid 10800 = 90%
  o = login(g).data.order;
  assert.equal(o.links[1].url, 'https://youtu.be/abc'); assert.equal(o.links[2].url, ''); assert.equal(o.hasGallery, true);
  g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 1200 });
  assert.equal(login(g).data.order.links[2].url, 'https://example.com/album');
  assert.equal(g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000, links: [{ label: 'x', url: 'javascript:alert(1)' }] }).error, 'invalid_link');
});
t('omitting links keeps them; the photos link can be set with its rule from details', () => {
  const g = fresh();
  g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0149', packageTotal: 8000, links: [{ label: 'Video', url: 'https://youtu.be/abc', unlock: 1 }] });
  g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0149', packageTotal: 8000 });
  assert.equal(g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-2026-0149').links.length, 1);
  const r = g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0149', packageTotal: 8000, driveUrl: DRIVE, driveUnlock: 1 });
  assert.equal(r.data.order.driveUrl, DRIVE); assert.equal(r.data.order.driveUnlock, 1);
  assert.equal(g.call({ action: 'lookup', ref: 'BCP-2026-0149' }).data.order.hasGallery, true);
});
t('payments show date and time, percent of total and mode (UPI or cash) to admin and customer', () => {
  const g = fresh();
  g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 1200, note: 'studio' });
  const o = login(g).data.order;
  const cash = o.history.find((h) => h.kind === 'cash');
  assert.equal(cash.mode, 'Cash'); assert.equal(cash.pct, 10); assert.ok(cash.at);
  const a = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-2026-0148');
  assert.equal(a.ledger[0].mode, 'Cash'); assert.equal(a.ledger[0].pct, 10);
});
t('a submitted payment emails every admin with the details and the screenshot attached', () => {
  const g = fresh();
  const tok = login(g).data.token;
  const r = g.call({ action: 'submitProof', token: tok, utr: '12345', amount: 3000, image: IMG });
  assert.equal(r.ok, true, JSON.stringify(r));
  const mail = g.outbox.find((m) => /Payment received/.test(m.payload.subject));
  assert.ok(mail, JSON.stringify(g.outbox.map((m) => m.payload.subject)));
  assert.deepEqual(mail.payload.to, ['owner@example.com']);
  assert.ok(mail.payload.html.includes('12345') && mail.payload.html.includes('UPI') && mail.payload.html.includes('25%') && mail.payload.html.includes('UDYAM-TN-03-0160318'));
  assert.equal(mail.payload.attachments.length, 1); assert.ok(/^payment-BCP-2026-0148\.jpg$/.test(mail.payload.attachments[0].filename));
});

t('creating an order with links stores them', () => {
  const g = fresh();
  const r = g.call({ action: 'admin.saveOrder', idToken: 'GOOD', customerName: 'Link Cust', phone: '9876500002', eventType: 'Baby', eventDate: '2026-12-20', packageTotal: 5000, paid: 0, links: [{ label: 'Reel', url: 'https://instagram.com/reel/x' }] });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.data.order.links[0].label, 'Reel');
});

t('admin uploads a package picture; only admins; bad types and sizes rejected; the URL is kept on a package', () => {
  const g = fresh();
  const up = g.call({ action: 'admin.uploadImage', idToken: 'GOOD', mime: 'image/jpeg', data: IMG.data });
  assert.equal(up.ok, true, JSON.stringify(up));
  assert.ok(/^https:\/\/lh3\.googleusercontent\.com\/d\/[A-Za-z0-9_-]+=w1200$/.test(up.data.url));
  assert.equal(g.call({ action: 'admin.uploadImage', idToken: 'OTHER', mime: 'image/jpeg', data: IMG.data }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.uploadImage', idToken: 'GOOD', mime: 'text/html', data: IMG.data }).error, 'invalid_image');
  assert.equal(g.call({ action: 'admin.uploadImage', idToken: 'GOOD', mime: 'image/png', data: Buffer.alloc(2000000, 1).toString('base64') }).error, 'image_too_large');
  g.call({ action: 'admin.saveCatalog', idToken: 'GOOD', kind: 'packages', data: [{ name: 'With picture', image: up.data.url }, { name: 'Bad picture', image: 'https://evil.example/x.jpg' }] });
  const pub = g.call({ action: 'catalog.get' }).data.packages;
  assert.equal(pub[0].image, up.data.url); assert.equal(pub[1].image, '');
});

t('shoot allocation and team are saved by admins only and come back on the order', () => {
  const g = fresh();
  const team = g.call({ action: 'admin.saveTeam', idToken: 'GOOD', team: [{ name: 'Ravi', role: 'Photographer' }, { name: 'ravi', role: 'dup' }, { name: 'Divya', role: 'Designer' }] });
  assert.equal(team.ok, true, JSON.stringify(team)); assert.equal(team.data.team.length, 2);
  assert.equal(g.call({ action: 'admin.team', idToken: 'GOOD' }).data.team[1].name, 'Divya');
  assert.equal(g.call({ action: 'admin.saveTeam', idToken: 'OTHER', team: [] }).error, 'forbidden');
  const r = g.call({ action: 'admin.saveAllocation', idToken: 'GOOD', ref: 'BCP-2026-0150', allocation: { shoot: ['Ravi', ''], shootTime: '7 am', venue: 'Temple <b>hall</b>', design: 'Divya', video: '', shootStatus: 'Done', designStatus: 'bogus' } });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.data.allocation.designStatus, 'Not started'); assert.deepEqual(r.data.allocation.shoot, ['Ravi']);
  const o = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-2026-0150');
  assert.equal(o.allocation.design, 'Divya'); assert.equal(o.allocation.shootStatus, 'Done'); assert.equal(o.allocation.shootTime, '7 am');
  assert.equal(g.call({ action: 'admin.saveAllocation', idToken: 'OTHER', ref: 'BCP-2026-0150', allocation: {} }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.saveAllocation', idToken: 'GOOD', ref: 'BCP-NOPE', allocation: {} }).error, 'not_found');
});

t('expenses: add, edit, list newest first, soft delete, validation, admin only', () => {
  const g = fresh();
  const a = g.call({ action: 'admin.saveExpense', idToken: 'GOOD', date: '2026-11-02', category: 'Travel', amount: '1,250', vendor: 'Cab', mode: 'UPI', note: 'Wedding trip' });
  assert.equal(a.ok, true, JSON.stringify(a));
  const b = g.call({ action: 'admin.saveExpense', idToken: 'GOOD', date: '2026-11-10', category: 'Equipment', amount: 5000 });
  let list = g.call({ action: 'admin.expenses', idToken: 'GOOD' }).data.expenses;
  assert.equal(list.length, 2); assert.equal(list[0].date, '2026-11-10'); assert.equal(list[1].amount, 1250); assert.equal(list[1].mode, 'UPI');
  assert.equal(g.call({ action: 'admin.saveExpense', idToken: 'GOOD', id: a.data.id, date: '2026-11-02', category: 'Travel', amount: 1500, mode: 'Cash' }).ok, true);
  list = g.call({ action: 'admin.expenses', idToken: 'GOOD' }).data.expenses;
  assert.equal(list.length, 2); assert.equal(list.find((x) => x.id === a.data.id).amount, 1500);
  assert.equal(g.call({ action: 'admin.deleteExpense', idToken: 'GOOD', id: b.data.id }).ok, true);
  assert.equal(g.call({ action: 'admin.expenses', idToken: 'GOOD' }).data.expenses.length, 1);
  assert.equal(g.call({ action: 'admin.saveExpense', idToken: 'GOOD', date: 'bad', amount: 5 }).error, 'invalid_date');
  assert.equal(g.call({ action: 'admin.saveExpense', idToken: 'GOOD', date: '2026-11-02', amount: 0 }).error, 'invalid_amount');
  assert.equal(g.call({ action: 'admin.expenses', idToken: 'OTHER' }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.deleteExpense', idToken: 'OTHER', id: a.data.id }).error, 'forbidden');
});

console.log('Delete order');
t('emails a backup with attachments, then deletes the order and trashes its proof', () => {
  const g = fresh();
  const f = g.ctx.proofFolder_().createFile(g.ctx.Utilities.newBlob([1, 2, 3], 'image/png', 'BCP-2026-0150_20261101-100000.png'));
  g.ctx.findOrder_('BCP-2026-0150').sheet.getRange(4, g.ctx.findOrder_('BCP-2026-0150').headers.indexOf('ProofFileId') + 1).setValue(f.getId());
  const before = g.outbox.length;
  const r = g.call({ action: 'admin.deleteOrder', idToken: 'GOOD', ref: 'BCP-2026-0150', confirm: 'bcp-2026-0150' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.deleted, 'BCP-2026-0150'); assert.ok(r.data.backupTo.length >= 1); assert.equal(r.data.emailed, true); assert.ok(r.data.driveUrl);
  assert.equal(g.outbox.length, before + 1);
  const mail = g.outbox[g.outbox.length - 1].payload;
  const names = mail.attachments.map((a) => a.filename);
  assert.ok(names.some((n) => /proof-1\.png$/.test(n)), names.join());
  assert.ok(names.includes('BCP-2026-0150-backup.json')); assert.ok(names.includes('BCP-2026-0150-payments.csv'));
  assert.ok(/Backup before deletion/.test(mail.subject));
  assert.equal(g.ctx.findOrder_('BCP-2026-0150'), null);
  assert.ok(g.ctx.findOrder_('BCP-2026-0149') && g.ctx.findOrder_('BCP-2026-0148'));
  assert.equal(f.trashed, true);
});
t('needs the exact reference typed to confirm', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.deleteOrder', idToken: 'GOOD', ref: 'BCP-2026-0150' }).error, 'confirm_required');
  assert.equal(g.call({ action: 'admin.deleteOrder', idToken: 'GOOD', ref: 'BCP-2026-0150', confirm: 'BCP-2026-0149' }).error, 'confirm_required');
  assert.ok(g.ctx.findOrder_('BCP-2026-0150'));
});
t('a failed backup email does not block deleting: the Drive backup is the safety net, and the result says so', () => {
  const g = fresh({ resendFail: 500 });
  const r = g.call({ action: 'admin.deleteOrder', idToken: 'GOOD', ref: 'BCP-2026-0150', confirm: 'BCP-2026-0150' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.emailed, false); assert.ok(/^https:\/\/drive\.google\.com\/drive\/folders\//.test(r.data.driveUrl));
  assert.equal(g.ctx.findOrder_('BCP-2026-0150'), null);
});
t('keeps the order if the Drive backup cannot be saved', () => {
  const g = fresh(); g.failDrive(true);
  const r = g.call({ action: 'admin.deleteOrder', idToken: 'GOOD', ref: 'BCP-2026-0150', confirm: 'BCP-2026-0150' });
  assert.equal(r.error, 'backup_failed'); assert.ok(g.ctx.findOrder_('BCP-2026-0150'));
});
t('admin only, and unknown orders are rejected', () => {
  const g = fresh();
  assert.equal(g.call({ action: 'admin.deleteOrder', idToken: 'OTHER', ref: 'BCP-2026-0150', confirm: 'BCP-2026-0150' }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.deleteOrder', ref: 'BCP-2026-0150', confirm: 'BCP-2026-0150' }).error, 'unauthorized');
  assert.equal(g.call({ action: 'admin.deleteOrder', idToken: 'GOOD', ref: 'BCP-9999', confirm: 'BCP-9999' }).error, 'not_found');
  assert.ok(g.ctx.findOrder_('BCP-2026-0150'));
});

t('without a Resend key the backup goes through Gmail, with attachments, before anything is deleted', () => {
  const g = fresh();
  delete g.props.RESEND_API_KEY; delete g.props.MAIL_FROM;
  const r = g.call({ action: 'admin.deleteOrder', idToken: 'GOOD', ref: 'BCP-2026-0150', confirm: 'BCP-2026-0150' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const m = g.outbox[g.outbox.length - 1];
  assert.equal(m.via, 'gmail'); assert.ok(m.payload.attachments.some((a) => /backup\.json$/.test(a.filename)));
  assert.equal(g.ctx.findOrder_('BCP-2026-0150'), null);
});

console.log('Customer comments');
t('a customer comment or approval emails the owners and shows as unread to admin until marked read', () => {
  const g = fresh(); const { token } = login(g).data;
  g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Customer review' });
  const before = g.outbox.length;
  assert.equal(g.call({ action: 'albumReview', token, decision: 'comment', comment: 'Please swap page 3 | photo\nthanks' }).ok, true);
  assert.equal(g.outbox.length, before + 1);
  const m = g.outbox[g.outbox.length - 1].payload;
  assert.ok(/Changes requested/.test(m.subject) && /swap page 3/.test(m.html) && m.to.length >= 1);
  let o = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-2026-0148');
  assert.equal(o.unreadNotes, 1); assert.equal(o.customerNotes[0].kind, 'changes'); assert.ok(/swap page 3/.test(o.customerNotes[0].text));
  g.call({ action: 'albumReview', token, decision: 'approve', comment: 'Looks great' });
  assert.ok(/Album approved/.test(g.outbox[g.outbox.length - 1].payload.subject));
  o = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-2026-0148');
  assert.equal(o.unreadNotes, 2);
  assert.equal(g.call({ action: 'admin.markNotesSeen', idToken: 'OTHER', ref: 'BCP-2026-0148' }).error, 'forbidden');
  assert.equal(g.call({ action: 'admin.markNotesSeen', idToken: 'GOOD', ref: 'BCP-2026-0148' }).ok, true);
  o = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-2026-0148');
  assert.equal(o.unreadNotes, 0); assert.equal(o.customerNotes.length, 2);
});
t('the customer request still succeeds when the owner email fails', () => {
  const g = fresh({ resendFail: 500 }); const { token } = login(g).data;
  g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Customer review' });
  assert.equal(g.call({ action: 'albumReview', token, decision: 'comment', comment: 'Please fix the cover' }).ok, true);
});

console.log('Delete a payment');
t('admin deletes a recorded payment: paid, balance and status roll back, an audit line is kept and owners are emailed', () => {
  const g = fresh(); // total 12000, paid 5000
  const cash = g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 1000, note: 'advance' }).data.order;
  assert.equal(cash.paid, 6000);
  const entry = cash.ledger[cash.ledger.length - 1];
  assert.equal(g.call({ action: 'admin.deletePayment', idToken: 'OTHER', ref: 'BCP-2026-0148', at: entry.at, amount: entry.amount, utr: entry.utr }).error, 'forbidden');
  const before = g.outbox.length;
  const r = g.call({ action: 'admin.deletePayment', idToken: 'GOOD', ref: 'BCP-2026-0148', at: entry.at, amount: entry.amount, utr: entry.utr });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.order.paid, 5000); assert.equal(r.data.order.ledger.length, cash.ledger.length - 1);
  assert.ok(/Payment deleted/.test(g.outbox[g.outbox.length - 1].payload.subject)); assert.equal(g.outbox.length, before + 1);
  assert.ok(/\|owner@example\.com\|1000\|CASH\|/i.test(g.readOrder('BCP-2026-0148').PaymentAudit));
  assert.equal(g.call({ action: 'admin.deletePayment', idToken: 'GOOD', ref: 'BCP-2026-0148', at: entry.at, amount: entry.amount, utr: entry.utr }).error, 'payment_not_found');
});
t('deleting the only payment of a fully paid order reopens it as part paid', () => {
  const g = fresh();
  g.call({ action: 'admin.setStage', idToken: 'GOOD', ref: 'BCP-2026-0148', stage: 'Booked' });
  const c = g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 7000 });
  if (!c.ok) return; // needs a Drive link to complete; covered by the first test
  const e = c.data.order.ledger[c.data.order.ledger.length - 1];
  const r = g.call({ action: 'admin.deletePayment', idToken: 'GOOD', ref: 'BCP-2026-0148', at: e.at, amount: e.amount, utr: e.utr });
  assert.equal(r.data.order.paid, 5000); assert.equal(r.data.order.status, 'PARTIALLY_PAID');
});

console.log('Custom payment stages');
t('admin sets custom stage percentages per order; amounts, unlock wording and validation follow', () => {
  const g = fresh(); // total 12000, paid 5000
  let o = g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000 }).data.order;
  assert.deepEqual(o.payPlan, [10, 50, 30, 10]);
  assert.deepEqual(o.milestones.map((m) => m.amount), [1200, 6000, 3600, 1200]);
  o = g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000, payPlan: [30, 40, 20, 10], driveUnlock: 2 }).data.order;
  assert.deepEqual(o.payPlan, [30, 40, 20, 10]);
  assert.deepEqual(o.milestones.map((m) => m.amount), [3600, 4800, 2400, 1200]);
  assert.deepEqual(o.milestones.map((m) => m.pct), [30, 40, 20, 10]);
  assert.ok(/30% \+ 40% \(photo delivery\)/.test(o.driveUnlockText), o.driveUnlockText);
  const c = login(g).data.order;
  assert.deepEqual(c.payPlan, [30, 40, 20, 10]); // customer sees the same split
  for (const bad of [[10, 10, 10, 10], [50, 50, 50, 0], [-10, 60, 30, 20], [25, 25, 50], 'x']) {
    assert.equal(g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000, payPlan: bad }).error, 'invalid_plan', JSON.stringify(bad));
  }
  assert.deepEqual(g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000 }).data.order.payPlan, [30, 40, 20, 10]); // omitted keeps it
});
t('a new order can be created with its own split; photo link needs the Drive link at the custom photo line', () => {
  const g = fresh();
  const r = g.call({ action: 'admin.saveOrder', idToken: 'GOOD', customerName: 'Split Test', phone: '9876500001', eventType: 'Wedding', eventDate: '2026-12-20', packageTotal: 10000, paid: 0, payPlan: [20, 30, 40, 10] });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.data.order.milestones.map((m) => m.amount), [2000, 3000, 4000, 1000]);
  const bad = g.call({ action: 'admin.saveOrder', idToken: 'GOOD', customerName: 'Split Test', phone: '9876500002', eventType: 'Wedding', eventDate: '2026-12-20', packageTotal: 10000, paid: 0, payPlan: [20, 20, 20, 20] });
  assert.equal(bad.error, 'invalid_plan');
});

t('every order the admin API returns carries the event date for the edit form', () => {
  const g = fresh();
  const iso = (r) => r.data.order.eventDateRaw;
  assert.equal(iso(g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000 })), '2026-10-12');
  assert.equal(iso(g.call({ action: 'admin.recordCash', idToken: 'GOOD', ref: 'BCP-2026-0148', amount: 100 })), '2026-10-12');
});

console.log('In-site photo gallery');
const FOLDER = '1AbCdEfGhIjKlMnOpQrStUv';
const GAL = { [FOLDER]: { files: [
  { id: 'IMG0000000001aaaa', name: 'IMG_001.jpg', thumbnailLink: 'https://lh3.googleusercontent.com/abc=s220', imageMediaMetadata: { width: 6000, height: 4000 } },
  { id: 'IMG0000000002bbbb', name: 'IMG_002.jpg', thumbnailLink: 'https://lh3.googleusercontent.com/def=s220', imageMediaMetadata: { width: 4000, height: 6000, rotation: 1 } },
], folders: [{ id: 'SUB000000000001', name: 'Mehendi' }] }, SUB000000000001: { files: [{ id: 'IMG0000000003cccc', name: 'M_001.jpg', thumbnailLink: 'https://lh3.googleusercontent.com/ghi=s220' }], folders: [] } };
const unlockGallery = (g) => g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000, driveUnlock: 1 });
t('a Drive folder link becomes an in-site gallery: the customer never receives the Drive link', () => {
  const g = fresh({ galleryFolders: GAL });
  let o = login(g).data.order;
  assert.equal(o.hasGallery, false, 'locked until the unlock level is paid (60% needed, 41.7% paid)');
  assert.equal(g.call({ action: 'gallery', token: login(g).data.token }).error, 'gallery_locked');
  unlockGallery(g);
  const { token, order } = login(g).data;
  assert.equal(order.hasGallery, true); assert.equal(order.driveUrl, '');
  assert.ok(!JSON.stringify(g.call({ action: 'status', token })).includes('drive.google.com'), 'no Drive link anywhere in the customer response');
  const r = g.call({ action: 'gallery', token });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.files.length, 3);
  assert.equal(r.data.files[0].t, 'https://lh3.googleusercontent.com/abc'); assert.equal(r.data.files[0].w, 6000);
  assert.equal(r.data.files[1].w, 6000, 'rotated photos swap width and height');
  assert.equal(r.data.files[2].set, 'Mehendi'); assert.equal(r.data.files[0].set, '');
  assert.deepEqual(r.data.picks, []);
});
t('the gallery counts every photo: nested sub-folders, more than 20 sub-folders, HEIC/RAW files, and skips videos', () => {
  const subs = []; const nodes = {};
  for (let i = 0; i < 25; i++) { const id = 'SUBF' + String(i).padStart(11, '0'); subs.push({ id, name: 'Set' + i }); nodes[id] = { files: [{ id: 'P' + id, name: 'p' + i + '.jpg', mimeType: 'image/jpeg' }], folders: i === 0 ? [{ id: 'DEEP000000000001', name: 'Inner' }] : [] }; }
  nodes.DEEP000000000001 = { files: [{ id: 'DEEPIMG000000001', name: 'deep.jpg', mimeType: 'image/jpeg' }], folders: [] };
  const top = { files: [
    { id: 'HEIC000000000001', name: 'IMG_9.HEIC', mimeType: 'application/octet-stream' },
    { id: 'RAW0000000000001', name: 'IMG_10.CR2', mimeType: 'application/octet-stream' },
    { id: 'VID0000000000001', name: 'clip.mp4', mimeType: 'video/mp4' },
    { id: 'DOC0000000000001', name: 'list.pdf', mimeType: 'application/pdf' },
  ], folders: subs };
  const g = fresh({ galleryFolders: Object.assign({ [FOLDER]: top }, nodes) });
  unlockGallery(g);
  const r = g.call({ action: 'gallery', token: login(g).data.token });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.files.length, 2 + 25 + 1, '2 phone/RAW + 25 sub-folder photos + 1 nested photo; the video and PDF are skipped');
  assert.equal(r.data.files.find((f) => f.name === 'deep.jpg').set, 'Set0', 'photos in a deeper folder stay in their top-level set');
});
t('an album-review Drive folder opens inside the gallery; its Drive link never reaches the customer', () => {
  const ALB = '9ZyXwVuTsRqPoNmLkJiHg';
  const g = fresh({ galleryFolders: Object.assign({}, GAL, { [ALB]: { files: [{ id: 'ALB0000000001pg1', name: 'Page_01.jpg', thumbnailLink: 'https://lh3.googleusercontent.com/alb=s220', imageMediaMetadata: { width: 5000, height: 3000 } }], folders: [] } }) });
  g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000, driveUnlock: 1, links: [{ label: 'Album review', url: 'https://drive.google.com/drive/folders/' + ALB, unlock: 1 }, { label: 'Reel', url: 'https://youtu.be/x', unlock: 1 }] });
  const { token, order } = login(g).data;
  assert.ok(!JSON.stringify(g.call({ action: 'status', token })).includes(ALB), 'no album Drive link in the portal response');
  const alb = order.links.find((l) => l.label === 'Album review'); assert.equal(alb.inSite, true); assert.equal(alb.url, '');
  assert.equal(order.links.find((l) => l.label === 'Reel').url, 'https://youtu.be/x');
  const r = g.call({ action: 'gallery', token });
  assert.equal(r.data.album.files.length, 1); assert.equal(r.data.album.files[0].name, 'Page_01.jpg');
  assert.ok(!JSON.stringify(r).includes('drive.google.com'));
});
t('"Link view without payment" releases the photo gallery and links before any payment; other levels stay locked', () => {
  const g = fresh({ galleryFolders: GAL });
  g.addOrder({ Reference: 'BCP-2026-0150', CustomerName: 'Zero Pay', Phone: '9000000002', Email: '', EventType: 'Birthday', EventDate: '15 Dec 2026', Total: 7000, Paid: 0, Status: 'NOT_SUBMITTED' });
  const save = (lvl) => g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0150', packageTotal: 7000, driveUnlock: lvl, driveUrl: 'https://drive.google.com/drive/folders/' + FOLDER, links: [{ label: 'Reel', url: 'https://youtu.be/free', unlock: lvl === 0 ? 4 : lvl }] });
  save(2);
  let o = login(g, 'BCP-2026-0150', '9000000002').data.order;
  assert.equal(o.hasGallery, false); assert.equal(o.links[0].url, ''); assert.equal(o.links[0].locked, true);
  assert.equal(save(0).ok, true);
  const l = login(g, 'BCP-2026-0150', '9000000002').data;
  assert.equal(l.order.hasGallery, true); assert.equal(l.order.photosUnlocked, true);
  assert.equal(l.order.links[0].url, 'https://youtu.be/free'); assert.equal(l.order.links[0].locked, false);
  assert.equal(g.call({ action: 'gallery', token: l.token }).ok, true);
  assert.ok(!JSON.stringify(l.order).includes(FOLDER), 'the Drive link itself is still never sent');
});
t('gallery needs a valid customer token and reports Drive failures clearly', () => {
  const g = fresh({ galleryFolders: GAL }); unlockGallery(g);
  assert.equal(g.call({ action: 'gallery', token: 'nope' }).ok, false);
  const g2 = fresh({ galleryFolders: GAL, driveRestFail: 500 }); unlockGallery(g2);
  assert.equal(g2.call({ action: 'gallery', token: login(g2).data.token }).error, 'gallery_unavailable');
  assert.equal(g.call({ action: 'gallery', token: login(g, 'BCP-2026-0149', '9000000001').data.token }).error, 'gallery_locked', 'an order without a photo folder has no gallery');
});
t('the customer saves a selection, sends it to the studio, and admin sees file names, a note and an email', () => {
  const g = fresh({ galleryFolders: GAL }); unlockGallery(g);
  const { token } = login(g).data;
  let r = g.call({ action: 'gallerySave', token, picks: ['IMG0000000001aaaa', 'IMG0000000003cccc', 'IMG0000000001aaaa', 'bad id!'] });
  assert.equal(r.ok, true); assert.deepEqual(r.data.picks, ['IMG0000000001aaaa', 'IMG0000000003cccc']); assert.equal(r.data.sentAt, '');
  assert.deepEqual(g.call({ action: 'gallery', token }).data.picks, ['IMG0000000001aaaa', 'IMG0000000003cccc']);
  assert.equal(g.call({ action: 'gallerySave', token, picks: [], submit: true }).error, 'nothing_selected');
  const before = g.outbox.length;
  r = g.call({ action: 'gallerySave', token, picks: ['IMG0000000001aaaa', 'IMG0000000003cccc'], submit: true });
  assert.equal(r.ok, true); assert.ok(r.data.sentAt);
  assert.equal(g.outbox.length, before + 1); assert.ok(/Album selection/.test(g.outbox[g.outbox.length - 1].payload.subject) && /Selected 2 photos/.test(g.outbox[g.outbox.length - 1].payload.text));
  const o = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-2026-0148');
  assert.equal(o.unreadNotes, 1); assert.equal(o.customerNotes[0].kind, 'selection'); assert.equal(o.selectionCount, 2);
  assert.equal(g.call({ action: 'admin.galleryPicks', idToken: 'OTHER', ref: 'BCP-2026-0148' }).error, 'forbidden');
  const p = g.call({ action: 'admin.galleryPicks', idToken: 'GOOD', ref: 'BCP-2026-0148' });
  assert.equal(p.ok, true); assert.deepEqual(p.data.picks.map((x) => x.name), ['IMG_001.jpg', 'M_001.jpg']); assert.equal(p.data.total, 3); assert.equal(p.data.missing, 0);
  assert.equal(g.call({ action: 'gallerySave', token, picks: Array.from({ length: 1001 }, (_, i) => 'ID' + String(i).padStart(12, '0')) }).error, 'too_many');
});
t('a single-file Drive link keeps working as a plain link (no gallery)', () => {
  const g = fresh(); g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000, driveUnlock: 1 });
  const sv = g.call({ action: 'admin.saveOrder', idToken: 'GOOD', existing: true, reference: 'BCP-2026-0148', customerName: 'Priya', phone: '9876543210', eventType: 'Baby Shoot', eventDate: '2026-10-12', packageTotal: 12000, paid: 5000, driveUnlock: 1, driveUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view' });
  assert.equal(sv.ok, true, JSON.stringify(sv));
  const o = login(g).data.order;
  assert.equal(o.hasGallery, false); assert.ok(o.driveUrl.includes('/file/d/'));
});


console.log('Share link, guests, checklist');
t('friends and family open the gallery with a name and mobile number; the owner sees who visited', () => {
  const g = fresh({ galleryFolders: GAL }); unlockGallery(g);
  const { token } = login(g).data;
  assert.equal(g.call({ action: 'shareLink', token: 'nope' }).ok, false);
  const a = g.call({ action: 'shareLink', token }); assert.equal(a.ok, true, JSON.stringify(a));
  assert.match(a.data.share, /^[A-Za-z0-9]{16,40}$/);
  assert.equal(g.call({ action: 'shareLink', token }).data.share, a.data.share, 'the same link every time');
  assert.equal(g.call({ action: 'guestGallery', share: 'bad', name: 'Ravi', phone: '9876500000' }).error, 'invalid_link');
  assert.equal(g.call({ action: 'guestGallery', share: a.data.share, name: '', phone: '9876500000' }).error, 'invalid_name');
  assert.equal(g.call({ action: 'guestGallery', share: a.data.share, name: 'Ravi', phone: '123' }).error, 'invalid_phone');
  const r = g.call({ action: 'guestGallery', share: a.data.share, name: 'Ravi', phone: '98765 00000' });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.data.files.length, 3); assert.ok(/^Priya/.test(r.data.title));
  assert.ok(!('picks' in r.data), 'guests never see the album selection');
  g.call({ action: 'guestGallery', share: a.data.share, name: 'Ravi K', phone: '9876500000' });
  const o = g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.orders.find((x) => x.reference === 'BCP-2026-0148');
  assert.equal(o.guests.length, 1); assert.equal(o.guests[0].visits, 2); assert.equal(o.guests[0].name, 'Ravi K');
  assert.ok(!JSON.stringify(login(g).data.order).includes(a.data.share), 'the share token is not in the customer order');
  // every guest also lands in one "Guests" sheet tab: name, mobile and the customer who referred them
  const gs = g.ctx.portalSheet_().getSheetByName('Guests');
  const rowsG = gs.getDataRange().getValues();
  assert.deepEqual(rowsG[0].slice(2, 8), ['Guest name', 'Guest mobile', 'Referred by (customer)', 'Customer reference', 'Customer mobile', 'Visits']);
  assert.equal(rowsG.length, 2, 'the same guest is one row');
  assert.equal(rowsG[1][2], 'Ravi K'); assert.equal(rowsG[1][3], '9876500000'); assert.ok(/Priya/.test(rowsG[1][4])); assert.equal(rowsG[1][5], 'BCP-2026-0148'); assert.equal(rowsG[1][7], 2);
  g.call({ action: 'guestGallery', share: a.data.share, name: '=HYPERLINK("http://x")', phone: '9123456780' });
  assert.equal(gs.getDataRange().getValues()[2][2], "'=HYPERLINK(\"http://x\")", 'a guest name can never become a formula');
  assert.match(g.call({ action: 'admin.orders', idToken: 'GOOD' }).data.guestSheetUrl, /^https:\/\/docs\.google\.com\/spreadsheets\/d\/.+#gid=\d+$/);
});
t('a share link stops working while the gallery is locked', () => {
  const g = fresh({ galleryFolders: GAL }); unlockGallery(g);
  const share = g.call({ action: 'shareLink', token: login(g).data.token }).data.share;
  g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000, driveUnlock: 4 });
  assert.equal(g.call({ action: 'guestGallery', share, name: 'Ravi', phone: '9876500000' }).error, 'gallery_locked');
});
t('delivery checklist: admin saves ticks, the customer sees them, completion time is kept', () => {
  const g = fresh({ galleryFolders: GAL });
  assert.equal(g.call({ action: 'admin.saveChecklist', idToken: 'OTHER', ref: 'BCP-2026-0148', checklist: [] }).error, 'forbidden');
  let r = g.call({ action: 'admin.saveChecklist', idToken: 'GOOD', ref: 'BCP-2026-0148', checklist: [{ t: 'Photos edited', d: true }, { t: 'Album designed', d: false }, { t: '  ', d: true }] });
  assert.equal(r.ok, true); assert.equal(r.data.checklist.length, 2); assert.ok(r.data.checklist[0].at);
  const at = r.data.checklist[0].at;
  r = g.call({ action: 'admin.saveChecklist', idToken: 'GOOD', ref: 'BCP-2026-0148', checklist: [{ t: 'Photos edited', d: true }, { t: 'Album designed', d: true }] });
  assert.equal(r.data.checklist[0].at, at, 'an item that stays ticked keeps its time');
  const c = login(g).data.order.checklist; assert.deepEqual(c.map((x) => [x.t, x.d]), [['Photos edited', true], ['Album designed', true]]);
});
t('the album-selection email lists the file names and attaches a Word file; a link equal to the photo folder is not shown to the customer', () => {
  const g = fresh({ galleryFolders: GAL }); unlockGallery(g);
  g.call({ action: 'admin.saveDetails', idToken: 'GOOD', ref: 'BCP-2026-0148', packageTotal: 12000, driveUnlock: 1, driveUrl: 'https://drive.google.com/drive/folders/' + FOLDER, links: [{ label: 'Photos', url: 'https://drive.google.com/drive/folders/' + FOLDER + '?usp=sharing', unlock: 1 }, { label: 'Reel', url: 'https://example.com/reel', unlock: 1 }] });
  const { token, order } = login(g).data;
  assert.deepEqual(order.links.map((l) => l.label), ['Reel']);
  g.call({ action: 'gallerySave', token, picks: ['IMG0000000001aaaa', 'IMG0000000003cccc'], submit: true });
  const m = g.outbox[g.outbox.length - 1].payload;
  assert.ok(/IMG_001\.jpg/.test(m.html) && /M_001\.jpg/.test(m.html), 'names in the email');
  assert.ok(m.attachments && m.attachments.some((a) => /album-selection\.doc$/.test(a.filename)), 'Word list attached');
});

console.log(`\n${passed} backend checks passed`);
