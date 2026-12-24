/**
 * BCP Photo Delivery Portal — Google Apps Script backend
 *
 * Bound to the "BCP Portal" Google Sheet. Deploy as a Web app:
 *   Execute as: Me   |   Who has access: Anyone
 *
 * Data lives in the "Orders" sheet (one row per order). Payment screenshots are
 * stored in a private Drive folder. The customer's Google Drive photo link is
 * only ever returned by the API once the order status is APPROVED, which only
 * happens when the verified payments add up to the full total.
 *
 * Script Properties (Project Settings → Script properties):
 *   GOOGLE_CLIENT_ID  OAuth client ID used by the admin Google sign-in (required)
 *   ADMIN_EMAILS      comma-separated Google accounts allowed to review payments (required)
 *   SITE_URL          public URL of the site, e.g. https://bcp-portal.vercel.app (for email links)
 *   RESEND_API_KEY    Resend API key (optional — without it, email is reported as "not configured")
 *   MAIL_FROM         e.g. "Balloon Connect Photography <photos@yourdomain.com>"
 *   OWNER_EMAIL       where "payment proof submitted" emails go
 * Created automatically by setupPortal(): TOKEN_SECRET, PROOF_FOLDER_ID
 */

var SHEET_ORDERS = 'Orders';
var MSME_NO = 'UDYAM-TN-03-0160318';
var DEFAULT_PCTS = [10, 50, 30, 10]; // the standard payment split; the admin can set another one per order
// Wording for each release level (1-4), built from the order's own split, e.g. "10% + 50% (photo delivery)".
function unlockText_(pcts, level) {
  var p = pcts && pcts.length === 4 ? pcts : DEFAULT_PCTS;
  var f = function (n) { return String(Math.round(n * 100) / 100) + '%'; };
  if (level === 0) return 'no payment (visible straight away)';
  if (level === 1) return f(p[0]) + ' booking advance';
  if (level === 2) return f(p[0]) + ' + ' + f(p[1]) + ' (photo delivery)';
  if (level === 3) return f(p[0]) + ' + ' + f(p[1]) + ' + ' + f(p[2]);
  return '100% (full payment)';
}
// Percent split saved on the order (four stages, always totalling 100). Falls back to 10/50/30/10.
function payPlanOf_(o) {
  var raw = o && o.PayPlan;
  if (raw === undefined || raw === null || raw === '') return DEFAULT_PCTS.slice();
  var arr = raw;
  if (typeof raw === 'string') { try { arr = JSON.parse(raw); } catch (e) { arr = null; } }
  if (!Array.isArray(arr) || arr.length !== 4) return DEFAULT_PCTS.slice();
  var nums = arr.map(function (x) { return Number(x); });
  var sum = nums.reduce(function (a, b) { return a + b; }, 0);
  if (nums.some(function (n) { return !isFinite(n) || n < 0; }) || Math.abs(sum - 100) > 0.01) return DEFAULT_PCTS.slice();
  return nums;
}
function cleanPayPlan_(raw) {
  if (!Array.isArray(raw) || raw.length !== 4) throw new ApiError('invalid_plan', 'Enter a percentage for each of the four payment stages.');
  var nums = raw.map(function (x) { return Math.round(Number(String(x).replace(/[^0-9.\-]/g, '')) * 100) / 100; });
  if (nums.some(function (n) { return !isFinite(n) || n < 0 || n > 100; })) throw new ApiError('invalid_plan', 'Each stage must be between 0% and 100%.');
  var sum = Math.round(nums.reduce(function (a, b) { return a + b; }, 0) * 100) / 100;
  if (Math.abs(sum - 100) > 0.01) throw new ApiError('invalid_plan', 'The four stages add up to ' + sum + '%, they must total exactly 100%.');
  return nums;
}
var SHEET_CATALOG = 'Catalog';
var SHEET_EXPENSES = 'Expenses';
var EXPENSE_HEADERS = ['Id', 'Date', 'Category', 'Amount', 'Vendor', 'Mode', 'Note', 'By', 'CreatedAt', 'Deleted'];
var WORK_STATUS = ['Not started', 'In progress', 'Done'];
var HEADERS = [
  'Reference', 'CustomerName', 'Phone', 'Email', 'EventType', 'EventDate',
  'Total', 'Paid', 'Status', 'UTR', 'ProofFileId', 'SubmittedAt', 'ReviewNote',
  'DriveUrl', 'ReviewedAt', 'VerifiedAmount', 'OwnerEmailStatus',
  'CustomerEmailStatus', 'WhatsAppStatus', 'PaymentAmount', 'PaymentLog'
];
// Optional columns: added by setupPortal(); the API works without them (older sheets keep working).
var OPTIONAL_HEADERS = ['Stage', 'AlbumApprovedAt', 'AlbumComment', 'CopyNotice', 'PackageName', 'PackageDetails', 'Items', 'CustomerNote', 'DeliveryPlan', 'Discount', 'Links', 'DriveUnlock', 'Allocation', 'PayPlan', 'NoteLog', 'NoteSeen', 'PaymentAudit', 'Picks', 'ShareToken', 'Guests', 'Checklist'];
// Project stages, in order. A blank Stage means "Booked".
var STAGES = ['Booked', 'Shoot done', 'Copy files', 'Culling', 'Editing', 'Instagram prep', 'Album design', 'Customer review', 'Delivered'];
// Default payment split on every order. Photos unlock once the first two are paid.
var MILESTONES = [
  { key: 'booking', label: 'Booking advance', pct: 10, due: 'Due on booking' },
  { key: 'photos', label: 'Photo delivery', pct: 50, due: 'Due by the invoice due date' },
  { key: 'video', label: 'Video & album layout', pct: 30, due: 'Due by the invoice due date' },
  { key: 'album', label: 'Album & frame delivery', pct: 10, due: 'Due before print handover' }
];
var DEFAULT_DELIVERS = { booking: 'Your date is reserved', photos: 'Your edited photos', video: 'Your video and album layout', album: 'Your album and frame' };
var PHOTO_MILESTONE = 1; // index of the milestone that unlocks the photo gallery
var ST = {
  NOT_SUBMITTED: 'NOT_SUBMITTED',
  PENDING: 'PENDING',
  NEEDS_CORRECTION: 'NEEDS_CORRECTION',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  APPROVED: 'APPROVED'
};
var TZ = 'Asia/Kolkata';
var TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
var MAX_LOOKUP_FAILS = 5;
var LOOKUP_LOCK_SECONDS = 900;
var MAX_IMAGE_BYTES = 4 * 1024 * 1024;
var ADMIN_LIST_APPROVED_LIMIT = 40;

/* ───────────────────────────── HTTP entry points ───────────────────────────── */

function doGet() {
  return json_({ ok: true, service: 'bcp-portal' });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var handler = ROUTES[String(body.action || '')];
    if (!handler) throw new ApiError('unknown_action', 'Unknown request.');
    return json_({ ok: true, data: handler(body) });
  } catch (err) {
    if (err instanceof ApiError) {
      return json_({ ok: false, error: err.code, message: err.message });
    }
    console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: 'server_error', message: 'Something went wrong on our side. Please try again in a moment.' });
  }
}

var ROUTES = {
  lookup: actionLookup_,
  status: actionStatus_,
  submitProof: actionSubmitProof_,
  'admin.list': actionAdminList_,
  'admin.proof': actionAdminProof_,
  'admin.checkDrive': actionAdminCheckDrive_,
  'admin.decide': actionAdminDecide_,
  'admin.orders': actionAdminOrders_,
  'admin.saveOrder': actionAdminSaveOrder_,
  'admin.saveDetails': actionAdminSaveDetails_,
  'admin.recordCash': actionAdminRecordCash_,
  'admin.setStage': actionAdminSetStage_,
  'catalog.get': actionCatalogGet_,
  'admin.catalog': actionAdminCatalog_,
  'admin.saveCatalog': actionAdminSaveCatalog_,
  'admin.uploadImage': actionAdminUploadImage_,
  'admin.team': actionAdminTeam_,
  'admin.saveTeam': actionAdminSaveTeam_,
  'admin.saveAllocation': actionAdminSaveAllocation_,
  'admin.expenses': actionAdminExpenses_,
  'admin.saveExpense': actionAdminSaveExpense_,
  'admin.deleteExpense': actionAdminDeleteExpense_,
  'admin.deleteOrder': actionAdminDeleteOrder_,
  'admin.markNotesSeen': actionAdminMarkNotesSeen_,
  'admin.deletePayment': actionAdminDeletePayment_,
  'admin.galleryPicks': actionAdminGalleryPicks_,
  'admin.saveChecklist': actionAdminSaveChecklist_,
  'admin.backupStatus': actionAdminBackupStatus_,
  'admin.backupNow': actionAdminBackupNow_,
  shareLink: actionShareLink_,
  guestGallery: actionGuestGallery_,
  gallery: actionGallery_,
  gallerySave: actionGallerySave_,
  albumReview: actionAlbumReview_
};

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/* ─────────────────────────────── Customer actions ───────────────────────────── */

function actionLookup_(body) {
  // Either the booking reference or the mobile number is enough. If both are given, both must match.
  var ref = normRef_(body.ref);
  var phone = normPhone_(body.phone);
  if (!ref && phone.length < 10) {
    throw new ApiError('invalid_input', 'Enter your booking reference or the mobile number used for the booking.');
  }
  var key = ref || ('p' + phone.slice(-10));
  throttleCheck_(key);
  var found = ref ? findOrder_(ref) : findOrderByPhone_(phone);
  var phoneOk = !ref || phone.length < 10 || (found && normPhone_(found.order.Phone) === phone);
  if (!found || !phoneOk) {
    throttleFail_(key);
    throw new ApiError('not_found', "We couldn't find an order with those details. Check the booking reference or mobile number and try again.");
  }
  throttleClear_(key);
  return { token: makeToken_(normRef_(found.order.Reference)), order: publicOrder_(found.order) };
}

// Latest order (last row) booked with this mobile number.
function findOrderByPhone_(phone) {
  var data = readAll_();
  var phoneIdx = data.headers.indexOf('Phone');
  var tail = phone.slice(-10);
  for (var i = data.rows.length - 1; i >= 0; i--) {
    if (normPhone_(data.rows[i][phoneIdx]).slice(-10) === tail) {
      return { sheet: data.sheet, headers: data.headers, rowIndex: i + 2, order: rowToObj_(data.headers, data.rows[i]) };
    }
  }
  return null;
}

function actionStatus_(body) {
  var ref = verifyToken_(body.token);
  var found = findOrder_(ref);
  if (!found) throw new ApiError('not_found', 'We could not find this order any more.');
  return { order: publicOrder_(found.order) };
}

function actionSubmitProof_(body) {
  var ref = verifyToken_(body.token);

  var utr = String(body.utr || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(utr)) {
    throw new ApiError('invalid_utr', 'Enter only the last 5 digits of your UPI transaction ID / UTR.');
  }

  var img = body.image || {};
  var mime = String(img.mime || '');
  var hasAmount = body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== '';
  var amount = hasAmount ? Number(body.amount) : null;
  if (hasAmount && (!isFinite(amount) || amount <= 0 || Math.abs(round2_(amount) - amount) > 1e-9)) {
    throw new ApiError('invalid_amount', 'Enter the amount you paid as a number greater than zero (up to 2 decimals).');
  }
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mime) === -1 || typeof img.data !== 'string') {
    throw new ApiError('invalid_image', 'Please upload your payment screenshot as a JPG, PNG or WebP image.');
  }
  var bytes = Utilities.base64Decode(img.data);
  if (bytes.length < 1000 || !looksLikeImage_(bytes, mime)) {
    throw new ApiError('invalid_image', 'That file does not look like a valid image. Please upload the screenshot again.');
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new ApiError('image_too_large', 'That image is too large. Please upload a smaller screenshot (under 4 MB).');
  }

  var order;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var found = findOrder_(ref);
    if (!found) throw new ApiError('not_found', 'We could not find this order.');
    var o = found.order;
    var status = normStatus_(o.Status);
    if (status === ST.PENDING) throw new ApiError('already_pending', 'Your payment proof is already waiting for verification.');
    if (status === ST.APPROVED) throw new ApiError('already_approved', 'This payment has already been verified.');
    var due = publicOrder_(o).balance;
    if (due <= 0) throw new ApiError('no_payment_due', 'There is no balance due on this order.');
    if (amount === null) amount = due;
    if (amount > due + 1e-9) {
      throw new ApiError('amount_too_high', 'The amount cannot be more than the balance due (' + inr_(due) + ').');
    }

    var ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    var stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss');
    var file = proofFolder_().createFile(Utilities.newBlob(bytes, mime, ref + '_' + stamp + '.' + ext));

    updateRow_(found, {
      Status: ST.PENDING,
      UTR: utr,
      ProofFileId: file.getId(),
      SubmittedAt: new Date(),
      PaymentAmount: round2_(amount),
      ReviewNote: '',
      ReviewedAt: '',
      OwnerEmailStatus: '',
      CustomerEmailStatus: ''
    });
    order = findOrder_(ref).order;
  } finally {
    lock.releaseLock();
  }

  // Email happens after the lock is released; its real outcome is saved on the order.
  var result = notifyOwnerSubmitted_(order);
  var again = findOrder_(ref);
  updateRow_(again, { OwnerEmailStatus: result, WhatsAppStatus: 'not_enabled' });
  return { order: publicOrder_(findOrder_(ref).order) };
}

/* ───────────────────────────────── Admin actions ────────────────────────────── */

function actionAdminList_(body) {
  var admin = requireAdmin_(body);
  var data = readAll_();
  var utrRefs = {};
  data.rows.forEach(function (r) {
    var o = rowToObj_(data.headers, r);
    var u = String(o.UTR || '').trim().toUpperCase();
    if (u && normStatus_(o.Status) !== ST.NOT_SUBMITTED) {
      (utrRefs[u] = utrRefs[u] || []).push(String(o.Reference));
    }
  });

  var pending = [], needs = [], partial = [], approved = [];
  data.rows.forEach(function (r) {
    var o = rowToObj_(data.headers, r);
    var s = normStatus_(o.Status);
    if (s === ST.NOT_SUBMITTED || !String(o.Reference || '').trim()) return;
    var item = adminOrder_(o, utrRefs);
    if (s === ST.PENDING) pending.push(item);
    else if (s === ST.NEEDS_CORRECTION) needs.push(item);
    else if (s === ST.PARTIALLY_PAID) partial.push(item);
    else approved.push(item);
  });
  pending.sort(byTime_('submittedAt', 1));
  needs.sort(byTime_('reviewedAt', -1));
  partial.sort(byTime_('reviewedAt', -1));
  approved.sort(byTime_('reviewedAt', -1));

  return {
    admin: admin,
    pendingCount: pending.length,
    needsCorrectionCount: needs.length,
    partialCount: partial.length,
    orders: pending.concat(needs, partial, approved.slice(0, ADMIN_LIST_APPROVED_LIMIT)),
    channels: { email: emailConfigured_(), whatsapp: false }
  };
}

function actionAdminProof_(body) {
  requireAdmin_(body);
  var found = findOrder_(normRef_(body.ref));
  if (!found) throw new ApiError('not_found', 'Order not found.');
  var id = String(found.order.ProofFileId || '').trim();
  if (!id) throw new ApiError('no_proof', 'No screenshot has been uploaded for this order.');
  try {
    var blob = DriveApp.getFileById(id).getBlob();
    return { mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
  } catch (err) {
    throw new ApiError('proof_unavailable', 'The screenshot file could not be opened from Drive.');
  }
}

function actionAdminCheckDrive_(body) {
  requireAdmin_(body);
  var url = cleanDriveUrl_(body.driveUrl);
  if (!url) throw new ApiError('invalid_drive_url', 'Enter a valid Google Drive folder or file link (https://drive.google.com/…).');
  return { driveUrl: url, share: checkDriveShare_(url) };
}

function actionAdminDecide_(body) {
  var admin = requireAdmin_(body);
  var ref = normRef_(body.ref);
  var decision = String(body.decision || '');
  var note = String(body.note || '').trim().slice(0, 600);
  var driveUrl = '';
  var received = null;

  if (decision === 'approve') {
    if (body.verified !== true) {
      throw new ApiError('not_verified', 'Confirm that you checked the payment in your bank / UPI app before approving.');
    }
    if (body.verifiedAmount !== undefined && body.verifiedAmount !== null && String(body.verifiedAmount).trim() !== '') {
      received = Number(body.verifiedAmount);
      if (!isFinite(received) || received <= 0 || Math.abs(round2_(received) - received) > 1e-9) {
        throw new ApiError('invalid_amount', 'Enter the amount you received as a number greater than zero (up to 2 decimals).');
      }
    }
    if (String(body.driveUrl || '').trim()) {
      driveUrl = cleanDriveUrl_(body.driveUrl);
      if (!driveUrl) throw new ApiError('invalid_drive_url', 'Enter a valid Google Drive folder or file link (https://drive.google.com/…).');
    }
  } else if (decision === 'reject') {
    if (note.length < 5) throw new ApiError('note_required', 'Add a short note so the customer knows what to correct.');
  } else {
    throw new ApiError('invalid_decision', 'Unknown decision.');
  }

  var order;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var found = findOrder_(ref);
    if (!found) throw new ApiError('not_found', 'Order not found.');
    var status = normStatus_(found.order.Status);
    if (status !== ST.PENDING) {
      throw new ApiError('not_pending', 'This order is not waiting for review (current status: ' + status.replace(/_/g, ' ').toLowerCase() + ').');
    }
    var cur = publicOrder_(found.order);
    var balance = cur.balance;
    if (decision === 'approve') {
      if (received === null) received = num_(found.order.PaymentAmount) || balance;
      if (received > balance + 1e-9) {
        throw new ApiError('amount_too_high', 'The amount received cannot be more than the balance due (' + inr_(balance) + ').');
      }
      var total = num_(found.order.Total);
      var newPaid = round2_(num_(found.order.Paid) + received);
      var complete = newPaid >= total - 1e-9;
      var photoLine = milestones_(total, 0, 0, itemsTotal_(itemsOf_(found.order)), null, payPlanOf_(found.order))[PHOTO_MILESTONE].upTo;
      if (newPaid >= photoLine - 1e-9 && lockDelivery_()) {
        driveUrl = driveUrl || cleanDriveUrl_(found.order.DriveUrl);
        if (!driveUrl) throw new ApiError('invalid_drive_url', 'This approval pays the photo-delivery milestone — add the Google Drive link for the photos (https://drive.google.com/…).');
      } else if (complete) {
        driveUrl = driveUrl || cleanDriveUrl_(found.order.DriveUrl);
        if (!driveUrl) throw new ApiError('invalid_drive_url', 'This approval completes the payment — add the Google Drive link for the photos (https://drive.google.com/…).');
      }
      // One line per verified payment: ISO time | amount | UTR (last 5) | verified by
      var logLine = [new Date().toISOString(), received, String(found.order.UTR || ''), admin].join('|');
      var patch = {
        Status: complete ? ST.APPROVED : ST.PARTIALLY_PAID,
        Paid: complete ? total : newPaid,
        ReviewNote: note, ReviewedAt: new Date(), VerifiedAmount: received,
        PaymentAmount: '', CustomerEmailStatus: '',
        PaymentLog: (String(found.order.PaymentLog || '') ? String(found.order.PaymentLog) + '\n' : '') + logLine
      };
      if (driveUrl) patch.DriveUrl = driveUrl;
      updateRow_(found, patch);
    } else {
      updateRow_(found, {
        Status: ST.NEEDS_CORRECTION, ReviewNote: note,
        ReviewedAt: new Date(), CustomerEmailStatus: ''
      });
    }
    order = findOrder_(ref).order;
  } finally {
    lock.releaseLock();
  }

  var outcome = decision === 'reject' ? 'reject' : (normStatus_(order.Status) === ST.APPROVED ? 'approve' : 'partial');
  var result = notifyCustomerDecision_(order, outcome);
  updateRow_(findOrder_(ref), { CustomerEmailStatus: result });
  var fresh = findOrder_(ref).order;
  return {
    reviewedBy: admin,
    order: adminOrder_(fresh, {}),
    driveCheck: (outcome === 'approve' || driveUrl) ? checkDriveShare_(driveUrl) : null
  };
}


/* ─────────────────────── Admin: all orders, create / edit, stage ─────────────── */

// Every order (including ones with no payment yet), newest first, for the admin order manager.
function actionAdminOrders_(body) {
  var admin = requireAdmin_(body);
  var data = readAll_();
  var orders = [];
  data.rows.forEach(function (r) {
    var o = rowToObj_(data.headers, r);
    if (!String(o.Reference || '').trim()) return;
    var a = adminOrder_(o, {});
    a.stage = String(o.Stage || '').trim();
    a.eventDateRaw = sheetDateIso_(o.EventDate);
    orders.push(a);
  });
  orders.reverse();
  return { admin: admin, stages: STAGES, orders: orders, nextRef: nextReference_(data), guestSheetUrl: guestSheetUrl_(), backup: backupStatus_() };
}

// Matches the references already used in the sheet: BCP-OCT26-001, BCP-OCT26-002, …
function nextReference_(data) {
  var code = Utilities.formatDate(new Date(), TZ, 'MMMyy').toUpperCase();
  var prefix = 'BCP-' + code + '-';
  var refIdx = data.headers.indexOf('Reference');
  var max = 0;
  data.rows.forEach(function (r) {
    var ref = normRef_(r[refIdx]);
    if (ref.indexOf(prefix) === 0) {
      var n = Number(ref.slice(prefix.length));
      if (isFinite(n)) max = Math.max(max, n);
    }
  });
  return prefix + ('000' + (max + 1)).slice(-3);
}

// EventDate may be a real date or text typed in the sheet ("25/10/2026", "2026-10-26", "15 Oct 2026").
function sheetDateIso_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var t = String(v == null ? '' : v).trim();
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(t);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  var d = new Date(t);
  return t && !isNaN(d) ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : '';
}

function parseMoney_(v, label) {
  var n = Number(String(v == null ? '' : v).replace(/[,\s₹]/g, ''));
  if (!isFinite(n) || n < 0 || Math.abs(round2_(n) - n) > 1e-9) {
    throw new ApiError('invalid_amount', label + ' must be a number (up to 2 decimals).');
  }
  return n;
}

// Extra items the studio adds after booking (e.g. extra album sheets). Stored as JSON in the Items column.
function parseItems_(raw) {
  var list = typeof raw === 'string' ? raw : JSON.stringify(raw || []);
  var arr;
  try { arr = JSON.parse(list || '[]'); } catch (e) { arr = []; }
  if (!Array.isArray(arr)) arr = [];
  if (arr.length > 40) throw new ApiError('invalid_items', 'Add at most 40 extra items.');
  return arr.map(function (it, i) {
    var name = String((it && it.name) || '').trim().slice(0, 80);
    var qty = Number(it && it.qty);
    var price = parseMoney_(it && it.price === undefined ? 0 : it.price, 'Item price');
    if (!name) throw new ApiError('invalid_items', 'Item ' + (i + 1) + ' needs a name.');
    if (!isFinite(qty) || qty < 1 || qty > 999 || Math.floor(qty) !== qty) throw new ApiError('invalid_items', 'Quantity for "' + name + '" must be a whole number from 1 to 999.');
    return { name: name, qty: qty, price: price, amount: round2_(qty * price) };
  });
}
// What each payment stage delivers, set per order by the studio (blank = the default wording is used).
var DELIVERY_KEYS = ['booking', 'photos', 'video', 'album'];
function parseDeliveryPlan_(raw) {
  var obj = raw;
  if (typeof raw === 'string') { try { obj = JSON.parse(raw || '{}'); } catch (e) { obj = {}; } }
  if (!obj || typeof obj !== 'object') obj = {};
  var out = {};
  DELIVERY_KEYS.forEach(function (k) { out[k] = String(obj[k] == null ? '' : obj[k]).trim().slice(0, 160); });
  return out;
}
// A discount on the package price (not on extra items): a percentage or a fixed amount, with a label the customer sees.
function parseDiscount_(raw, gross) {
  var d = raw;
  if (typeof raw === 'string') { try { d = JSON.parse(raw || '{}'); } catch (e) { d = {}; } }
  if (!d || typeof d !== 'object') d = {};
  var type = d.type === 'percent' ? 'percent' : 'amount';
  var value = d.value === undefined || d.value === '' || d.value === null ? 0 : parseMoney_(d.value, 'Discount');
  if (!value) return { label: '', type: type, value: 0, amount: 0 };
  if (type === 'percent' && value > 100) throw new ApiError('invalid_discount', 'A percentage discount cannot be more than 100%.');
  var amount = type === 'percent' ? round2_(gross * value / 100) : value;
  if (amount > gross + 1e-9) throw new ApiError('invalid_discount', 'The discount cannot be more than the package price.');
  return { label: String(d.label || '').trim().slice(0, 60) || 'Discount', type: type, value: value, amount: amount };
}
function discountOf_(o) {
  var raw = String(o.Discount || '');
  if (!raw) return { label: '', type: 'amount', value: 0, amount: 0 };
  try {
    var d = JSON.parse(raw);
    return { label: String(d.label || ''), type: d.type === 'percent' ? 'percent' : 'amount', value: num_(d.value), amount: num_(d.amount) };
  } catch (e) { return { label: '', type: 'amount', value: 0, amount: 0 }; }
}

// Extra delivery links the admin attaches to an order (video, album review, reel…). Optional, https only.
function parseLinks_(raw) {
  var list = raw;
  if (typeof list === 'string') { try { list = JSON.parse(list || '[]'); } catch (e) { list = []; } }
  if (!Array.isArray(list)) return [];
  var out = [];
  list.slice(0, 12).forEach(function (l) {
    var url = String((l && l.url) || '').trim();
    var label = String((l && l.label) || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 60);
    if (!url && !label) return;
    if (!/^https:\/\/[^\s<>"']+$/i.test(url) || url.length > 500) throw new ApiError('invalid_link', 'Link "' + (label || url.slice(0, 30)) + '" must start with https://');
    out.push({ label: label || 'Link', url: url, unlock: unlockOf_(l && l.unlock, 2) });
  });
  return out;
}
// 0 = visible without any payment, 1 = after the 10% booking, 2 = 10% + 50%, 3 = 10% + 50% + 30%, 4 = fully paid.
function unlockOf_(v, dflt) {
  if (v === undefined || v === null || String(v).trim() === '') return dflt;
  var n = Math.round(Number(v));
  return n >= 0 && n <= 4 ? n : dflt;
}
function released_(ms, paid, level) { return level < 1 || paid >= ms[level - 1].upTo - 1e-9; }
function driveUnlockOf_(o) { return unlockOf_(o.DriveUnlock, 2); }
function linksOf_(o) { try { return parseLinks_(o.Links); } catch (e) { return []; } }

function cleanNote_(v) { return String(v == null ? '' : v).trim().slice(0, 600); }

function itemsOf_(o) {
  try { return parseItems_(String(o.Items || '[]')); } catch (e) { return []; }
}
function itemsTotal_(items) { return round2_(items.reduce(function (n, it) { return n + it.amount; }, 0)); }

function parseIsoDate_(v) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
  if (!m) throw new ApiError('invalid_date', 'Enter the event date.');
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function stageOrBlank_(v) {
  var s = String(v || '').trim();
  if (!s || s === 'Booked') return '';
  if (STAGES.indexOf(s) === -1) throw new ApiError('invalid_stage', 'Unknown progress stage.');
  return s;
}

// Create a new order (no reference given) or edit an existing one (reference given and existing=true).
function actionAdminSaveOrder_(body) {
  var admin = requireAdmin_(body);
  var name = String(body.customerName || '').trim().slice(0, 120);
  var phone = normPhone_(body.phone);
  var email = String(body.email || '').trim().slice(0, 160);
  var eventType = String(body.eventType || '').trim().slice(0, 120);
  if (name.length < 2) throw new ApiError('invalid_name', 'Enter the customer name.');
  if (phone.length !== 10) throw new ApiError('invalid_phone', 'Enter the 10-digit mobile number.');
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('invalid_email', 'Enter a valid email or leave it blank.');
  if (!eventType) throw new ApiError('invalid_event', 'Enter the event type.');
  var eventDate = parseIsoDate_(body.eventDate);
  var items = parseItems_(body.items);
  var extras = itemsTotal_(items);
  var customerNote = cleanNote_(body.customerNote);
  var deliveryPlan = parseDeliveryPlan_(body.deliveryPlan);
  var payPlan = body.payPlan === undefined ? null : cleanPayPlan_(body.payPlan);
  var packageName = String(body.packageName || '').trim().slice(0, 120);
  var packageDetails = String(body.packageDetails || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 60).map(function (l) { return l.slice(0, 160); }).join('\n');
  // The form sends the package price; the order total is that plus any extra items. (Older callers may still send "total".)
  var gross = body.packageTotal !== undefined && body.packageTotal !== '' ? parseMoney_(body.packageTotal, 'Package price') : null;
  var discount = gross === null ? parseDiscount_(null, 0) : parseDiscount_(body.discount, gross);
  var total = gross !== null ? round2_(gross - discount.amount + extras) : parseMoney_(body.total, 'Total');
  var paid = parseMoney_(body.paid === undefined || body.paid === '' ? 0 : body.paid, 'Amount paid');
  if (total <= 0) throw new ApiError('invalid_amount', 'Total must be greater than zero.');
  if (paid > total + 1e-9) throw new ApiError('invalid_amount', 'Amount paid cannot be more than the total.');
  var stage = stageOrBlank_(body.stage);
  var links = parseLinks_(body.links);
  var driveUnlock = unlockOf_(body.driveUnlock, 2);
  var driveUrl = '';
  if (String(body.driveUrl || '').trim()) {
    driveUrl = cleanDriveUrl_(body.driveUrl);
    if (!driveUrl) throw new ApiError('invalid_drive_url', 'Enter a valid Google Drive folder or file link (https://drive.google.com/…).');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var ref;
  try {
    ensureOptionalColumns_();
    var data = readAll_();
    if (body.existing === true) {
      ref = normRef_(body.reference);
      var found = findOrder_(ref);
      if (!found) throw new ApiError('not_found', 'Order not found.');
      var status = normStatus_(found.order.Status);
      var patch = {
        CustomerName: name, Email: email, EventType: eventType, EventDate: eventDate,
        Total: total, Paid: paid, Stage: stage, PackageName: packageName, PackageDetails: packageDetails, Items: JSON.stringify(items),
        CustomerNote: customerNote, DeliveryPlan: JSON.stringify(deliveryPlan), Discount: JSON.stringify(discount), Links: JSON.stringify(links), DriveUnlock: driveUnlock
      };
      if (payPlan) patch.PayPlan = JSON.stringify(payPlan);
      if (stage === 'Delivered' && String(found.order.Stage || '').trim() !== 'Delivered') {
        var bl = deliveryBlockers_(found.order);
        if (bl.length) throw new ApiError('delivery_blocked', 'Cannot mark as Delivered yet: ' + bl.join('; ') + '.');
      }
      // Phone and reference are text so leading digits are never lost.
      updateRow_(found, patch);
      var pc = found.headers.indexOf('Phone') + 1;
      found.sheet.getRange(found.rowIndex, pc).setNumberFormat('@').setValue(phone);
      if (driveUrl) updateRow_(found, { DriveUrl: driveUrl });
      var drive = driveUrl || cleanDriveUrl_(found.order.DriveUrl);
      // Keep the status in step with the money, unless a payment proof is being reviewed.
      if (status !== ST.PENDING && status !== ST.NEEDS_CORRECTION) {
        var next = (paid >= total - 1e-9 && drive) ? ST.APPROVED : (paid > 0 ? ST.PARTIALLY_PAID : ST.NOT_SUBMITTED);
        if (next !== status) updateRow_(found, { Status: next });
      }
    } else {
      ref = normRef_(body.reference) || nextReference_(data);
      if (findOrder_(ref)) throw new ApiError('duplicate_reference', 'An order with this reference already exists.');
      var row = data.headers.map(function (h) {
        var v = {
          Reference: ref, CustomerName: name, Phone: phone, Email: email, EventType: eventType, EventDate: eventDate,
          Total: total, Paid: paid, Status: (paid >= total - 1e-9 && driveUrl) ? ST.APPROVED : (paid > 0 ? ST.PARTIALLY_PAID : ST.NOT_SUBMITTED),
          DriveUrl: driveUrl, Stage: stage, PackageName: packageName, PackageDetails: packageDetails, Items: JSON.stringify(items),
          CustomerNote: customerNote, DeliveryPlan: JSON.stringify(deliveryPlan), Discount: JSON.stringify(discount), Links: JSON.stringify(links), DriveUnlock: driveUnlock, PayPlan: payPlan ? JSON.stringify(payPlan) : ''
        }[h];
        return v === undefined ? '' : v;
      });
      data.sheet.appendRow(row);
      var r = data.sheet.getLastRow();
      data.sheet.getRange(r, data.headers.indexOf('Phone') + 1).setNumberFormat('@').setValue(phone);
      data.sheet.getRange(r, data.headers.indexOf('Reference') + 1).setNumberFormat('@').setValue(ref);
      SpreadsheetApp.flush();
    }
  } finally {
    lock.releaseLock();
  }
  var fresh = findOrder_(ref).order;
  var out = adminOrder_(fresh, {});
  out.stage = String(fresh.Stage || '').trim();
  return { savedBy: admin, order: out };
}

// Edit only the package, extra items, customer message and delivery plan of an existing order.
function actionAdminSaveDetails_(body) {
  var admin = requireAdmin_(body);
  var items = parseItems_(body.items);
  var extras = itemsTotal_(items);
  var pkg = parseMoney_(body.packageTotal, 'Package price');
  if (pkg <= 0) throw new ApiError('invalid_amount', 'Package price must be greater than zero.');
  var discount = parseDiscount_(body.discount, pkg);
  var links = body.links === undefined ? null : parseLinks_(body.links);
  var newDrive;
  if (body.driveUrl !== undefined) {
    newDrive = String(body.driveUrl || '').trim() ? cleanDriveUrl_(body.driveUrl) : '';
    if (String(body.driveUrl || '').trim() && !newDrive) throw new ApiError('invalid_drive_url', 'Enter a valid Google Drive folder or file link (https://drive.google.com/…).');
  }
  var newUnlock = body.driveUnlock === undefined ? null : unlockOf_(body.driveUnlock, 2);
  var newPlan = body.payPlan === undefined ? null : cleanPayPlan_(body.payPlan);
  var total = round2_(pkg - discount.amount + extras);
  var packageName = String(body.packageName || '').trim().slice(0, 120);
  var packageDetails = String(body.packageDetails || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 60).map(function (l) { return l.slice(0, 160); }).join('\n');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var ref = normRef_(body.ref || body.reference);
  try {
    ensureOptionalColumns_();
    var found = findOrder_(ref);
    if (!found) throw new ApiError('not_found', 'Order not found.');
    var status = normStatus_(found.order.Status);
    var oldTotal = num_(found.order.Total);
    var paid = num_(found.order.Paid);
    if (status === ST.APPROVED && paid < oldTotal) paid = oldTotal;
    if (paid > total + 1e-9) throw new ApiError('invalid_amount', 'The new total (' + inr_(total) + ') is less than the ' + inr_(paid) + ' already paid.');
    if (links) updateRow_(found, { Links: JSON.stringify(links) });
    if (newDrive !== undefined) updateRow_(found, { DriveUrl: newDrive });
    if (newUnlock !== null) updateRow_(found, { DriveUnlock: newUnlock });
    if (newPlan) updateRow_(found, { PayPlan: JSON.stringify(newPlan) });
    updateRow_(found, {
      Total: total, Paid: paid, PackageName: packageName, PackageDetails: packageDetails, Items: JSON.stringify(items),
      CustomerNote: cleanNote_(body.customerNote), DeliveryPlan: JSON.stringify(parseDeliveryPlan_(body.deliveryPlan)), Discount: JSON.stringify(discount)
    });
    if (status !== ST.PENDING && status !== ST.NEEDS_CORRECTION) {
      var next = (paid >= total - 1e-9 && cleanDriveUrl_(found.order.DriveUrl)) ? ST.APPROVED : (paid > 0 ? ST.PARTIALLY_PAID : ST.NOT_SUBMITTED);
      if (next !== status) updateRow_(found, { Status: next });
    }
  } finally {
    lock.releaseLock();
  }
  var fresh = findOrder_(ref).order;
  var out = adminOrder_(fresh, {});
  out.stage = String(fresh.Stage || '').trim();
  out.eventDateRaw = sheetDateIso_(fresh.EventDate);
  return { savedBy: admin, order: out };
}


/* ───────────────────────────── shoot allocation, team and expenses (admin only) ───────────────────────────── */

function allocationOf_(o) {
  var a = {};
  try { a = JSON.parse(String(o.Allocation || '{}')) || {}; } catch (e) { a = {}; }
  return cleanAllocation_(a);
}

function cleanStatus_(v) { var s = cleanText_(v, 20); return WORK_STATUS.indexOf(s) === -1 ? WORK_STATUS[0] : s; }

function cleanAllocation_(a) {
  a = a || {};
  var shoot = (Array.isArray(a.shoot) ? a.shoot : []).map(function (n) { return cleanText_(n, 60); }).filter(Boolean).slice(0, 12);
  return {
    shoot: shoot,
    shootTime: cleanText_(a.shootTime, 60),
    venue: cleanText_(a.venue, 160),
    design: cleanText_(a.design, 60),
    video: cleanText_(a.video, 60),
    shootStatus: cleanStatus_(a.shootStatus),
    designStatus: cleanStatus_(a.designStatus),
    videoStatus: cleanStatus_(a.videoStatus),
    note: cleanText_(a.note, 400)
  };
}

function actionAdminSaveAllocation_(body) {
  var admin = requireAdmin_(body);
  var found = findOrder_(normRef_(body.ref));
  if (!found) throw new ApiError('not_found', 'Order not found.');
  if (found.headers.indexOf('Allocation') === -1) ensureOptionalColumns_();
  found = findOrder_(normRef_(body.ref));
  var alloc = cleanAllocation_(body.allocation);
  updateRow_(found, { Allocation: JSON.stringify(alloc) });
  return { savedBy: admin, allocation: alloc };
}

// Permanently removes an order and everything tied to it. A full backup (all fields, payment history and the
// payment screenshots) is saved to a private Drive folder and emailed to the owners first; if the Drive backup
// cannot be saved, nothing is deleted. The email is best effort (it needs email to be set up).
function actionAdminDeleteOrder_(body) {
  var admin = requireAdmin_(body);
  var ref = normRef_(body.ref);
  var found = findOrder_(ref);
  if (!found) throw new ApiError('not_found', 'Order not found.');
  if (normRef_(body.confirm) !== ref) throw new ApiError('confirm_required', 'Type the order reference to confirm deletion.');
  var to = ownerRecipients_();
  if (!to.length) throw new ApiError('no_backup_recipient', 'No owner email is set, so a backup cannot be sent. Nothing was deleted.');

  var o = found.order;
  var files = [];
  var ids = {};
  var addId = function (id) { id = String(id || '').trim(); if (id && !ids[id]) { ids[id] = true; files.push(id); } };
  addId(o.ProofFileId);
  try {
    var it = proofFolder_().getFiles();
    while (it.hasNext()) {
      var f = it.next();
      if (String(f.getName()).indexOf(ref + '_') === 0) addId(f.getId());
    }
  } catch (e) { /* folder unavailable: only the main proof is handled */ }

  var attachments = [];
  var bytes = 0;
  var skipped = 0;
  files.forEach(function (id, i) {
    try {
      var blob = DriveApp.getFileById(id).getBlob();
      var data = blob.getBytes();
      if (bytes + data.length > 15 * 1024 * 1024) { skipped++; return; }
      bytes += data.length;
      var ct = blob.getContentType();
      attachments.push({ filename: ref + '-proof-' + (i + 1) + '.' + (ct === 'image/png' ? 'png' : ct === 'image/webp' ? 'webp' : ct === 'application/pdf' ? 'pdf' : 'jpg'), content: Utilities.base64Encode(data) });
    } catch (e) { skipped++; }
  });
  var shots = attachments.length;

  var json = {};
  found.headers.forEach(function (h) { var v = o[h]; json[h] = (v instanceof Date) ? v.toISOString() : v; });
  attachments.push({ filename: ref + '-backup.json', content: Utilities.base64Encode(Utilities.newBlob(JSON.stringify(json, null, 2), 'application/json', ref + '-backup.json').getBytes()) });
  var csvRows = String(o.PaymentLog || '').split('\n').filter(function (l) { return l.trim(); }).map(function (l) {
    return l.split('|').slice(0, 5).map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(',');
  });
  attachments.push({ filename: ref + '-payments.csv', content: Utilities.base64Encode(Utilities.newBlob('Date,Amount,UTR,By,Note\n' + csvRows.join('\n'), 'text/csv', ref + '-payments.csv').getBytes()) });

  var rows = Object.keys(json).filter(function (k) { return json[k] !== '' && json[k] != null; }).map(function (k) {
    return '<tr><td style="padding:3px 12px 3px 0;color:#8a8d96;vertical-align:top">' + esc_(k) + '</td><td style="padding:3px 0;white-space:pre-wrap">' + esc_(String(json[k])) + '</td></tr>';
  }).join('');
  var html = emailShell_('Order deleted — backup', '<p style="margin:0 0 12px">Order <b>' + esc_(ref) + '</b> (' + esc_(String(o.CustomerName || '')) + ') was deleted by ' + esc_(admin) + '. Attached: the full record, the payment history and ' + shots + ' payment screenshot(s)' + (skipped ? ' (' + skipped + ' file(s) could not be attached)' : '') + '.</p><table style="font-size:13px;border-collapse:collapse">' + rows + '</table>');
  var text = 'Order ' + ref + ' (' + String(o.CustomerName || '') + ') was deleted by ' + admin + '. Backup attached.';
  // 1) A copy in a private Drive folder (always required), 2) the same by email (best effort).
  var driveUrl = '';
  try {
    var props = PropertiesService.getScriptProperties();
    var root = null;
    var rid = props.getProperty('DELETED_FOLDER_ID');
    if (rid) { try { root = DriveApp.getFolderById(rid); } catch (e) { root = null; } }
    if (!root) { root = DriveApp.createFolder('BCP Deleted Orders (backup, private)'); props.setProperty('DELETED_FOLDER_ID', root.getId()); }
    var box = DriveApp.createFolder(ref + ' · ' + String(o.CustomerName || '').slice(0, 40) + ' · ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH.mm'));
    try { root.addFolder(box); DriveApp.getRootFolder().removeFolder(box); } catch (e) { /* keep it where it was created */ }
    attachments.forEach(function (a) {
      var ext = String(a.filename || '').split('.').pop().toLowerCase();
      var mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'pdf' ? 'application/pdf' : ext === 'json' ? 'application/json' : ext === 'csv' ? 'text/csv' : ext === 'doc' ? 'application/msword' : 'image/jpeg';
      box.createFile(Utilities.newBlob(Utilities.base64Decode(a.content), mime, a.filename));
    });
    driveUrl = 'https://drive.google.com/drive/folders/' + box.getId();
  } catch (err) {
    throw new ApiError('backup_failed', 'The backup could not be saved to Drive, so nothing was deleted. ' + String(err && err.message ? err.message : err).slice(0, 160));
  }
  var sent = sendEmail_(to, 'Backup before deletion — ' + ref + ' · ' + String(o.CustomerName || ''), html.replace('Attached:', 'Also saved in Drive: ' + driveUrl + ' — attached:'), text + ' Drive: ' + driveUrl, attachments);
  var emailed = String(sent).indexOf('sent') === 0;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var again = findOrder_(ref);
    if (!again) throw new ApiError('not_found', 'Order not found.');
    again.sheet.deleteRow(again.rowIndex);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  var trashed = 0;
  files.forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); trashed++; } catch (e) { /* ignore */ } });
  return { deleted: ref, backupTo: to, emailed: emailed, emailStatus: emailed ? '' : String(sent), driveUrl: driveUrl, files: trashed, deletedBy: admin };
}

function parseTeam_(raw) {
  var seen = {};
  return (Array.isArray(raw) ? raw : []).map(function (m) {
    return { name: cleanText_(m && m.name, 60), role: cleanText_(m && m.role, 40) };
  }).filter(function (m) {
    if (!m.name || seen[m.name.toLowerCase()]) return false;
    seen[m.name.toLowerCase()] = true;
    return true;
  }).slice(0, 40);
}

function actionAdminTeam_(body) {
  requireAdmin_(body);
  var t = catalogRead_('team');
  return { team: t ? parseTeam_(t.data) : [] };
}

function actionAdminSaveTeam_(body) {
  var admin = requireAdmin_(body);
  var team = parseTeam_(body.team);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { catalogWrite_('team', team, admin); } finally { lock.releaseLock(); }
  return { team: team, savedBy: admin };
}

function expensesSheet_() {
  var ss = portalSheet_();
  var sheet = ss.getSheetByName(SHEET_EXPENSES) || ss.insertSheet(SHEET_EXPENSES);
  if (sheet.getLastRow() === 0) sheet.getRange(1, 1, 1, EXPENSE_HEADERS.length).setValues([EXPENSE_HEADERS]);
  return sheet;
}

function expenseRows_() {
  var sheet = expensesSheet_();
  var n = sheet.getLastRow() - 1;
  if (n < 1) return [];
  var rows = sheet.getRange(2, 1, n, EXPENSE_HEADERS.length).getValues();
  var out = [];
  rows.forEach(function (r, i) {
    if (!String(r[0] || '').trim() || String(r[9] || '') === '1') return;
    out.push({ id: String(r[0]), date: sheetDateIso_(r[1]), category: String(r[2] || ''), amount: num_(r[3]), vendor: String(r[4] || ''), mode: String(r[5] || ''), note: String(r[6] || ''), by: String(r[7] || ''), row: i + 2 });
  });
  return out;
}

function actionAdminExpenses_(body) {
  requireAdmin_(body);
  var list = expenseRows_().map(function (e) { delete e.row; return e; });
  list.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  return { expenses: list };
}

function actionAdminSaveExpense_(body) {
  var admin = requireAdmin_(body);
  var date = String(body.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError('invalid_date', 'Enter the expense date.');
  var amount = parseMoney_(body.amount, 'Expense amount');
  if (amount <= 0) throw new ApiError('invalid_amount', 'Enter the expense amount.');
  var category = cleanText_(body.category, 40) || 'Other';
  var mode = cleanText_(body.mode, 20) || 'Cash';
  var vals = [date, category, amount, cleanText_(body.vendor, 80), mode, cleanText_(body.note, 200)];
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = expensesSheet_();
    var id = cleanText_(body.id, 40);
    var existing = id ? expenseRows_().filter(function (e) { return e.id === id; })[0] : null;
    if (existing) {
      sheet.getRange(existing.row, 2, 1, 6).setValues([vals]);
    } else {
      id = 'EX-' + Utilities.formatDate(new Date(), TZ, 'yyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
      sheet.getRange(sheet.getLastRow() + 1, 1, 1, EXPENSE_HEADERS.length).setValues([[id].concat(vals, [admin, new Date().toISOString(), ''])]);
    }
    return { id: id, savedBy: admin };
  } finally { lock.releaseLock(); }
}

// Soft delete: the row stays in the sheet (Deleted = 1) as an audit trail but is never returned again.
function actionAdminDeleteExpense_(body) {
  requireAdmin_(body);
  var id = cleanText_(body.id, 40);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var e = expenseRows_().filter(function (x) { return x.id === id; })[0];
    if (!e) throw new ApiError('not_found', 'Expense not found.');
    expensesSheet_().getRange(e.row, 10).setValue('1');
    return { id: id };
  } finally { lock.releaseLock(); }
}

/* ───────────────────────────── catalog: website packages + admin-only item prices ───────────────────────────── */

// Stored as JSON in a "Catalog" sheet (Key | Value | UpdatedAt | UpdatedBy). 'packages' is public (the website reads it);
// 'prices' (the internal item price list) is only ever returned to a signed-in admin.
function catalogRead_(key) {
  var sheet = portalSheet_().getSheetByName(SHEET_CATALOG);
  if (!sheet || sheet.getLastRow() < 2) return null;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === key) {
      try { return { data: JSON.parse(String(rows[i][1])), updatedAt: String(rows[i][2] || ''), updatedBy: String(rows[i][3] || '') }; } catch (e) { return null; }
    }
  }
  return null;
}

function catalogWrite_(key, data, admin) {
  var json = JSON.stringify(data);
  if (json.length > 45000) throw new ApiError('too_large', 'That list is too large to save. Remove some entries.');
  var ss = portalSheet_();
  var sheet = ss.getSheetByName(SHEET_CATALOG) || ss.insertSheet(SHEET_CATALOG);
  if (sheet.getLastRow() === 0) sheet.getRange(1, 1, 1, 4).setValues([['Key', 'Value', 'UpdatedAt', 'UpdatedBy']]);
  var now = new Date().toISOString();
  var last = sheet.getLastRow();
  var rows = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues() : [];
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === key) {
      sheet.getRange(i + 2, 1, 1, 4).setValues([[key, json, now, admin]]);
      return now;
    }
  }
  sheet.getRange(last + 1, 1, 1, 4).setValues([[key, json, now, admin]]);
  return now;
}

function cleanText_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max); }
function cleanSlug_(v) { return cleanText_(v, 60).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''); }

function parsePackages_(raw) {
  if (!Array.isArray(raw)) throw new ApiError('invalid_input', 'Packages must be a list.');
  if (raw.length > 40) throw new ApiError('invalid_input', 'At most 40 packages.');
  var seen = {};
  return raw.map(function (p, i) {
    p = p || {};
    var name = cleanText_(p.name, 80);
    if (!name) throw new ApiError('invalid_input', 'Package ' + (i + 1) + ' needs a name.');
    var id = cleanSlug_(p.id) || cleanSlug_(name) || ('package-' + (i + 1));
    if (seen[id]) id = id + '-' + (i + 1);
    seen[id] = true;
    var price = null;
    if (p.startingPrice !== null && p.startingPrice !== undefined && String(p.startingPrice).trim() !== '') {
      price = Number(String(p.startingPrice).replace(/[,\s₹]/g, ''));
      if (!isFinite(price) || price < 0 || price > 10000000) throw new ApiError('invalid_amount', 'Package "' + name + '" has an invalid price.');
      price = round2_(price);
    }
    var groups = (Array.isArray(p.groups) ? p.groups : []).slice(0, 8).map(function (g) {
      return { title: cleanText_(g && g.title, 80), items: (Array.isArray(g && g.items) ? g.items : []).slice(0, 30).map(function (x) { return cleanText_(x, 160); }).filter(Boolean) };
    }).filter(function (g) { return g.items.length; });
    var out = {
      id: id, name: name, category: cleanText_(p.category, 40) || 'Other', blurb: cleanText_(p.blurb, 240),
      events: (Array.isArray(p.events) ? p.events : []).slice(0, 12).map(function (x) { return cleanSlug_(x); }).filter(Boolean),
      photo: cleanText_(p.photo, 40).replace(/[^A-Za-z0-9_-]/g, ''), image: cleanImageUrl_(p.image), startingPrice: price,
      groups: groups, addOns: (Array.isArray(p.addOns) ? p.addOns : []).slice(0, 12).map(function (x) { return cleanText_(x, 60); }).filter(Boolean)
    };
    var badge = cleanText_(p.badge, 30);
    if (badge) out.badge = badge;
    return out;
  });
}

// Package images uploaded by the admin live in a public Drive folder; only those URLs are accepted.
function cleanImageUrl_(v) {
  var u = String(v || '').trim();
  return /^https:\/\/(lh3\.googleusercontent\.com\/d\/|drive\.google\.com\/thumbnail\?id=)[A-Za-z0-9_\-]{10,80}(=w\d{3,4}|&sz=w\d{3,4})?$/.test(u) ? u : '';
}

function packageImageFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PACKAGE_IMAGE_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate below */ } }
  var folder = DriveApp.createFolder('BCP Package Images');
  folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  props.setProperty('PACKAGE_IMAGE_FOLDER', folder.getId());
  return folder;
}

// Admin uploads a (pre-resized) picture for a package card; returns a public image URL.
function actionAdminUploadImage_(body) {
  var admin = requireAdmin_(body);
  var mime = String(body.mime || '').toLowerCase();
  var ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : '';
  if (!ext) throw new ApiError('invalid_image', 'Upload a JPEG, PNG or WebP picture.');
  var bytes;
  try { bytes = Utilities.base64Decode(String(body.data || '')); } catch (e) { throw new ApiError('invalid_image', 'That picture could not be read.'); }
  if (!bytes || bytes.length < 200) throw new ApiError('invalid_image', 'That picture could not be read.');
  if (bytes.length > 1800000) throw new ApiError('image_too_large', 'That picture is too large. Choose a smaller one.');
  var file = packageImageFolder_().createFile(Utilities.newBlob(bytes, mime, 'package-' + new Date().getTime() + '.' + ext));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { url: 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w1200', uploadedBy: admin };
}

function parsePrices_(raw) {
  if (!Array.isArray(raw)) throw new ApiError('invalid_input', 'Prices must be a list.');
  if (raw.length > 250) throw new ApiError('invalid_input', 'At most 250 items.');
  var seen = {};
  return raw.map(function (p, i) {
    p = p || {};
    var name = cleanText_(p.name, 100);
    if (!name) throw new ApiError('invalid_input', 'Item ' + (i + 1) + ' needs a name.');
    var price = Number(String(p.price).replace(/[,\s₹]/g, ''));
    if (!isFinite(price) || price < 0 || price > 10000000) throw new ApiError('invalid_amount', 'Item "' + name + '" has an invalid price.');
    var id = cleanSlug_(p.id) || cleanSlug_(name) || ('item-' + (i + 1));
    if (seen[id]) id = id + '-' + (i + 1);
    seen[id] = true;
    return { id: id, category: cleanText_(p.category, 40) || 'Other', name: name, price: round2_(price), unit: cleanText_(p.unit, 30) };
  });
}

// Public: only the website packages (never the internal item prices).
function actionCatalogGet_() {
  var r = catalogRead_('packages');
  return { packages: r ? r.data : null, updatedAt: r ? r.updatedAt : '' };
}

function actionAdminCatalog_(body) {
  requireAdmin_(body);
  var pk = catalogRead_('packages');
  var pr = catalogRead_('prices');
  return { packages: pk ? pk.data : null, prices: pr ? pr.data : null, packagesUpdatedAt: pk ? pk.updatedAt : '', pricesUpdatedAt: pr ? pr.updatedAt : '' };
}

function actionAdminSaveCatalog_(body) {
  var admin = requireAdmin_(body);
  var kind = String(body.kind || '');
  if (kind !== 'packages' && kind !== 'prices') throw new ApiError('invalid_input', 'Unknown list.');
  var data = kind === 'packages' ? parsePackages_(body.data) : parsePrices_(body.data);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var at;
  try { at = catalogWrite_(kind, data, admin); } finally { lock.releaseLock(); }
  return { kind: kind, data: data, updatedAt: at, savedBy: admin };
}

// Cash received in person: recorded in the payment log and added to Paid, so it shows on the customer's portal.
function actionAdminRecordCash_(body) {
  var admin = requireAdmin_(body);
  var ref = normRef_(body.ref);
  var amount = parseMoney_(body.amount, 'Cash amount');
  if (amount <= 0) throw new ApiError('invalid_amount', 'Enter the cash amount received.');
  var note = String(body.note || '').replace(/[|\r\n\s]+/g, ' ').trim().slice(0, 120);
  var at = new Date();
  if (String(body.date || '').trim()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date).trim())) throw new ApiError('invalid_date', 'Enter a valid date.');
    at = parseIsoDate_(body.date);
    if (at.getTime() > Date.now() + 86400000) throw new ApiError('invalid_date', 'The date cannot be in the future.');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureOptionalColumns_();
    var found = findOrder_(ref);
    if (!found) throw new ApiError('not_found', 'Order not found.');
    var status = normStatus_(found.order.Status);
    var cur = publicOrder_(found.order);
    if (amount > cur.balance + 1e-9) throw new ApiError('amount_too_high', 'The cash amount cannot be more than the balance due (' + inr_(cur.balance) + ').');
    var total = num_(found.order.Total);
    var newPaid = round2_(cur.paid + amount);
    var logLine = [at.toISOString(), amount, 'CASH', admin, note].join('|');
    var patch = { Paid: newPaid, PaymentLog: (String(found.order.PaymentLog || '') ? String(found.order.PaymentLog) + '\n' : '') + logLine };
    if (status !== ST.PENDING && status !== ST.NEEDS_CORRECTION) {
      patch.Status = (newPaid >= total - 1e-9 && cleanDriveUrl_(found.order.DriveUrl)) ? ST.APPROVED : ST.PARTIALLY_PAID;
    }
    updateRow_(found, patch);
  } finally {
    lock.releaseLock();
  }
  var fresh = findOrder_(ref).order;
  var out = adminOrder_(fresh, {});
  out.stage = String(fresh.Stage || '').trim();
  out.eventDateRaw = sheetDateIso_(fresh.EventDate);
  return { recordedBy: admin, order: out };
}

function actionAdminSetStage_(body) {
  var admin = requireAdmin_(body);
  var stage = stageOrBlank_(body.stage);
  var found = findOrder_(normRef_(body.ref));
  if (!found) throw new ApiError('not_found', 'Order not found.');
  if (found.headers.indexOf('Stage') === -1) {
    throw new ApiError('stage_column_missing', 'Run "BCP Portal → Set up sheet & folders" once to add the Stage column.');
  }
  if (stage === 'Delivered') {
    var blockers = deliveryBlockers_(found.order);
    if (blockers.length) throw new ApiError('delivery_blocked', 'Cannot mark as Delivered yet: ' + blockers.join('; ') + '.');
  }
  updateRow_(found, { Stage: stage });
  var notice = '';
  if (stage === 'Copy files' && !String(found.order.CopyNotice || '').trim()) {
    notice = notifyFilesCopied_(found.order);
    updateRow_(found, { CopyNotice: notice });
  }
  return { savedBy: admin, stage: stage, notice: notice, deliveryBlockers: deliveryBlockers_(findOrder_(found.order.Reference).order) };
}

// Customer sends the album decision from their project link.
function actionAlbumReview_(body) {
  var ref = verifyToken_(body.token);
  var decision = String(body.decision || '');
  var comment = String(body.comment || '').trim().slice(0, 600);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var order;
  var noteKind = '';
  var noteText = '';
  try {
    ensureOptionalColumns_();
    var found = findOrder_(ref);
    if (!found) throw new ApiError('not_found', 'We could not find this order.');
    if (String(found.order.Stage || '').trim() !== 'Customer review') {
      throw new ApiError('not_in_review', 'Your album is not ready for review yet.');
    }
    if (decision === 'approve') {
      updateRow_(found, { AlbumApprovedAt: new Date(), AlbumComment: comment ? stamp_() + ': ' + comment : String(found.order.AlbumComment || '') });
      noteKind = 'approve'; noteText = comment;
    } else if (decision === 'comment') {
      if (comment.length < 3) throw new ApiError('comment_required', 'Write what you would like changed.');
      updateRow_(found, { AlbumApprovedAt: '', AlbumComment: stamp_() + ': ' + comment });
      noteKind = 'changes'; noteText = comment;
    } else {
      throw new ApiError('invalid_decision', 'Unknown decision.');
    }
    updateRow_(found, { NoteLog: (String(found.order.NoteLog || '') ? String(found.order.NoteLog) + '\n' : '') + new Date().toISOString() + '|' + noteKind + '|' + noteText.replace(/[\r\n|]+/g, ' ') });
    order = findOrder_(ref).order;
  } finally {
    lock.releaseLock();
  }
  try { notifyOwnerComment_(order, noteKind, noteText); } catch (e) { /* the customer's request has already succeeded */ }
  return { order: publicOrder_(order) };
}

// Everything the customer has written to the studio, oldest first: { at, kind: 'approve' | 'changes', text }.
function notesOf_(o) {
  var out = [];
  String(o.NoteLog || '').split('\n').forEach(function (line) {
    var i = line.indexOf('|'); var j = line.indexOf('|', i + 1);
    if (i < 1 || j < 0) return;
    var at = line.slice(0, i);
    if (isNaN(new Date(at))) return;
    out.push({ at: at, kind: line.slice(i + 1, j), text: line.slice(j + 1) });
  });
  return out;
}

// Removes one recorded payment (a line of the order's payment log) and takes that amount back off the order's
// paid total. A line is kept in the order's PaymentAudit column and the owners are emailed, so nothing vanishes silently.
function actionAdminDeletePayment_(body) {
  var admin = requireAdmin_(body);
  var ref = normRef_(body.ref);
  var wantAt = new Date(String(body.at || '')).getTime();
  var wantAmount = Number(body.amount);
  var wantUtr = String(body.utr == null ? '' : body.utr);
  if (isNaN(wantAt) || !(wantAmount > 0)) throw new ApiError('invalid_payment', 'Choose the payment to delete.');
  var removed = null;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureOptionalColumns_();
    var found = findOrder_(ref);
    if (!found) throw new ApiError('not_found', 'Order not found.');
    var lines = String(found.order.PaymentLog || '').split('\n');
    var idx = -1;
    lines.forEach(function (line, i) {
      if (idx !== -1) return;
      var p = line.split('|');
      if (p.length < 3) return;
      var at = new Date(p[0]).getTime();
      if (!isNaN(at) && at === wantAt && Math.abs(num_(p[1]) - wantAmount) < 0.005 && String(p[2]) === wantUtr) idx = i;
    });
    if (idx === -1) throw new ApiError('payment_not_found', 'That payment was not found. Refresh and try again.');
    removed = lines.splice(idx, 1)[0].split('|');
    var status = normStatus_(found.order.Status);
    var cur = publicOrder_(found.order);
    var total = num_(found.order.Total);
    var newPaid = Math.max(0, round2_(cur.paid - wantAmount));
    var patch = {
      Paid: newPaid,
      PaymentLog: lines.filter(function (l) { return l.trim(); }).join('\n'),
      PaymentAudit: (String(found.order.PaymentAudit || '') ? String(found.order.PaymentAudit) + '\n' : '') + [new Date().toISOString(), admin, wantAmount, wantUtr, new Date(wantAt).toISOString()].join('|')
    };
    if (status !== ST.PENDING && status !== ST.NEEDS_CORRECTION) {
      patch.Status = (newPaid >= total - 1e-9 && cleanDriveUrl_(found.order.DriveUrl)) ? ST.APPROVED : (newPaid > 0 ? ST.PARTIALLY_PAID : ST.NOT_SUBMITTED);
    }
    updateRow_(found, patch);
  } finally {
    lock.releaseLock();
  }
  var fresh = findOrder_(ref).order;
  try { notifyOwnerPaymentDeleted_(fresh, wantAmount, wantUtr === 'CASH' ? 'Cash' : 'UPI', new Date(wantAt), admin); } catch (e) { /* best effort */ }
  var out = adminOrder_(fresh, {});
  return { deletedBy: admin, order: out };
}

function notifyOwnerPaymentDeleted_(o, amount, mode, at, admin) {
  var to = ownerRecipients_();
  if (!to.length) return 'not_configured';
  var pub = publicOrder_(o);
  var html = emailShell_('Payment record deleted',
    '<p style="margin:0 0 12px">' + esc_(admin) + ' deleted a payment from <b>' + esc_(pub.reference) + '</b> (' + esc_(pub.customerName) + ').</p>' +
    '<p style="margin:0 0 12px"><b>' + esc_(inr_(amount)) + '</b> · ' + esc_(mode) + ' · ' + esc_(Utilities.formatDate(at, TZ, 'dd MMM yyyy, hh:mm a')) + '</p>' +
    '<p style="margin:0;color:#5c5f68">Paid is now ' + esc_(inr_(pub.paid)) + ' of ' + esc_(inr_(pub.total)) + '.</p>', '', '');
  return sendEmail_(to, 'Payment deleted — ' + pub.reference + ' · ' + inr_(amount), html, admin + ' deleted ' + inr_(amount) + ' (' + mode + ') from ' + pub.reference + '. Paid is now ' + inr_(pub.paid) + '.');
}

function actionAdminMarkNotesSeen_(body) {
  requireAdmin_(body);
  var ref = normRef_(body.ref);
  ensureOptionalColumns_();
  var found = findOrder_(ref);
  if (!found) throw new ApiError('not_found', 'Order not found.');
  updateRow_(found, { NoteSeen: 'seen:' + new Date().toISOString() }); // prefixed so Sheets keeps it as text
  return { ref: ref };
}

// Tells the owners straight away when a customer approves the album or asks for changes.
function notifyOwnerComment_(o, kind, text, names) {
  var to = ownerRecipients_();
  if (!to.length) return 'not_configured';
  var pub = publicOrder_(o);
  var adminLink = siteUrl_() ? siteUrl_() + '/admin/' : '';
  var what = kind === 'approve' ? 'approved the album' : kind === 'selection' ? 'sent their album selection' : 'asked for changes to the album';
  var html = emailShell_(
    kind === 'approve' ? 'Customer approved the album' : kind === 'selection' ? 'Customer sent their album selection' : 'Customer comment — changes requested',
    '<p style="margin:0 0 12px"><b>' + esc_(pub.customerName) + '</b> (' + esc_(pub.reference) + ') ' + what + '.</p>' +
    (names && names.length ? '<p style="margin:0 0 12px"><b>Selected for the album (' + names.length + '):</b></p><p style="margin:0 0 12px;padding:12px 14px;background:#f6f4f0;border-radius:8px;font-size:13px;line-height:1.6">' + names.slice(0, 80).map(function (n) { return esc_(n.name); }).join(', ') + (names.length > 80 ? ' … and ' + (names.length - 80) + ' more (see the attached Word file)' : '') + '</p>' : '') +
    (text ? '<p style="margin:0 0 12px;padding:12px 14px;background:#f6f4f0;border-radius:8px;white-space:pre-wrap">' + esc_(text) + '</p>' : '<p style="margin:0 0 12px;color:#5c5f68">No comment was written.</p>') +
    '<p style="margin:0;color:#5c5f68">' + esc_(String(o.Phone || '')) + (o.Email ? ' · ' + esc_(String(o.Email)) : '') + ' · ' + esc_(stamp_()) + '</p>',
    'Open admin', adminLink);
  var attachments = [];
  if (names && names.length) {
    attachments.push({ filename: pub.reference + '-album-selection.doc', content: Utilities.base64Encode(Utilities.newBlob(selectionDocHtml_(pub, names), 'application/msword', 'sel.doc').getBytes()) });
  }
  return sendEmail_(to, (kind === 'approve' ? 'Album approved — ' : kind === 'selection' ? 'Album selection — ' : 'Changes requested — ') + pub.reference + ' · ' + pub.customerName, html, pub.customerName + ' (' + pub.reference + ') ' + what + (text ? ': ' + text : '.') + (adminLink ? ' ' + adminLink : ''), attachments);
}

// A Word-openable list of the photos the customer chose for the album (HTML saved as .doc).
function selectionDocHtml_(pub, names) {
  var rows = names.map(function (n, i) { return '<tr><td>' + (i + 1) + '</td><td>' + esc_(n.name) + '</td><td>' + esc_(n.set || '') + '</td></tr>'; }).join('');
  return '<html><head><meta charset="utf-8"></head><body style="font-family:Calibri,Arial,sans-serif">' +
    '<h2>Album selection — ' + esc_(pub.customerName) + '</h2>' +
    '<p>' + esc_(pub.reference) + ' · ' + esc_(pub.eventType || '') + ' · ' + names.length + ' photos · ' + esc_(stamp_()) + '</p>' +
    '<table border="1" cellspacing="0" cellpadding="4"><tr><th>#</th><th>File name</th><th>Folder</th></tr>' + rows + '</table></body></html>';
}

function notifyFilesCopied_(o) {
  var to = String(o.Email || '').trim();
  if (!to) return 'skipped: no customer email';
  var pub = publicOrder_(o);
  var link = siteUrl_() ? siteUrl_() + '/account/' : '';
  var html = emailShell_('Files copied and backed up',
    '<p style="margin:0">Hi ' + esc_(pub.customerName) + ', your ' + esc_(pub.eventType || 'shoot') + ' files have been copied and safely backed up. Next we start culling your photos.</p>',
    'Track my project', link);
  return sendEmail_(to, 'Files copied and backed up — ' + pub.reference, html,
    'Hi ' + pub.customerName + ', your files have been copied and backed up.' + (link ? ' Track: ' + link : ''));
}

/* ───────────────────────────── Order model helpers ──────────────────────────── */

// Verified payments recorded in PaymentLog, oldest first.
function ledger_(o) {
  var out = [];
  String(o.PaymentLog || '').split('\n').forEach(function (line) {
    var p = line.split('|');
    if (p.length < 3) return;
    var at = new Date(p[0]);
    var amount = num_(p[1]);
    if (isNaN(at) || amount <= 0) return;
    var total = num_(o.Total);
    out.push({ at: at.toISOString(), amount: amount, utr: p[2], by: p[3] || '', note: p[4] || '', mode: p[2] === 'CASH' ? 'Cash' : 'UPI', pct: total > 0 ? Math.round(amount / total * 1000) / 10 : 0 });
  });
  return out;
}

// What the customer sees as "payment history".
function pctOf_(amount, o) { var t = num_(o.Total); return t > 0 ? Math.round(amount / t * 1000) / 10 : 0; }

function historyFor_(o, status, paid) {
  var rows = ledger_(o);
  var logged = rows.reduce(function (n, r) { return n + r.amount; }, 0);
  var history = [];
  var earlier = round2_(paid - logged);
  if (earlier > 0) history.push({ kind: 'earlier', at: '', amount: earlier, utr: '' });
  rows.forEach(function (r) {
    if (r.utr === 'CASH') history.push({ kind: 'cash', at: r.at, amount: r.amount, utr: '', note: r.note, mode: 'Cash', pct: r.pct });
    else history.push({ kind: 'verified', at: r.at, amount: r.amount, utr: r.utr, mode: 'UPI', pct: r.pct });
  });
  if (status === ST.PENDING) {
    history.push({ kind: 'pending', at: iso_(o.SubmittedAt), amount: num_(o.PaymentAmount), utr: String(o.UTR || '').trim(), mode: 'UPI', pct: pctOf_(num_(o.PaymentAmount), o) });
  } else if (status === ST.NEEDS_CORRECTION && num_(o.PaymentAmount) > 0) {
    history.push({ kind: 'correction', at: iso_(o.SubmittedAt), amount: num_(o.PaymentAmount), utr: String(o.UTR || '').trim() });
  }
  return history;
}

function publicOrder_(o) {
  var status = normStatus_(o.Status);
  var total = num_(o.Total);
  var paid = num_(o.Paid);
  if (status === ST.APPROVED) paid = total;
  var balance = Math.max(0, round2_(total - paid));
  var pendingAmt = status === ST.PENDING ? num_(o.PaymentAmount) : 0;
  var items = itemsOf_(o);
  var extras = itemsTotal_(items);
  var discount = discountOf_(o);
  var plan = parseDeliveryPlan_(o.DeliveryPlan);
  var pcts = payPlanOf_(o);
  var ms = milestones_(total, paid, pendingAmt, extras, plan, pcts);
  var photosUnlocked = !lockDelivery_() || released_(ms, paid, driveUnlockOf_(o));
  var driveLink = photosUnlocked && (paid > 0 || driveUnlockOf_(o) === 0) ? cleanDriveUrl_(o.DriveUrl) : '';
  var hasGallery = !!(driveLink && driveFolderId_(driveLink));
  var picks = picksOf_(o);
  return {
    reference: String(o.Reference || '').trim(),
    packageName: String(o.PackageName || '').trim(),
    packageDetails: String(o.PackageDetails || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean),
    packageTotal: round2_(total - extras + discount.amount),
    discount: discount,
    extrasTotal: extras,
    items: items,
    customerNote: String(o.CustomerNote || '').trim(),
    deliveryPlan: plan,
    links: linksOf_(o).filter(function (l) { return !sameDrive_(l.url, o.DriveUrl); }).map(function (l) {
      // "View without payment" on the order (level 0) opens every link, whatever its own rule says
      var open = !lockDelivery_() || driveUnlockOf_(o) === 0 || released_(ms, paid, l.unlock);
      // an album-review Drive folder is shown inside the gallery; its Drive link is never sent to the customer
      var inSite = isAlbumLabel_(l.label) && !!driveFolderId_(l.url);
      return { label: l.label, url: open && !inSite ? l.url : '', locked: !open, unlockText: unlockText_(pcts, l.unlock), inSite: inSite };
    }),
    customerName: String(o.CustomerName || '').trim(),
    eventType: String(o.EventType || '').trim(),
    eventDate: fmtDate_(o.EventDate),
    total: total,
    paid: paid,
    balance: balance,
    status: status,
    stage: String(o.Stage || '').trim(),
    utr: (status === ST.PENDING || status === ST.NEEDS_CORRECTION || status === ST.APPROVED) ? String(o.UTR || '').trim() : '',
    submittedAt: iso_(o.SubmittedAt),
    claimedAmount: status === ST.PENDING ? num_(o.PaymentAmount) : 0,
    history: historyFor_(o, status, paid),
    reviewNote: (status === ST.NEEDS_CORRECTION || status === ST.PARTIALLY_PAID) ? String(o.ReviewNote || '') : '',
    milestones: ms,
    lockDelivery: lockDelivery_(),
    photosUnlocked: photosUnlocked,
    albumApproved: !!String(o.AlbumApprovedAt || '').trim(),
    albumApprovedAt: iso_(o.AlbumApprovedAt),
    albumComment: String(o.AlbumComment || '').split('\n').pop(),
    // The gallery link is held back until the photo-delivery milestone is paid (when Lock delivery is on).
    driveUnlockText: unlockText_(pcts, driveUnlockOf_(o)),
    payPlan: pcts,
    // A photo FOLDER is shown as an in-site gallery, so its Drive link is never sent to the customer.
    driveUrl: hasGallery ? '' : driveLink,
    hasGallery: hasGallery,
    selectionCount: picks.ids.length,
    selectionSentAt: picks.at,
    checklist: checklistOf_(o)
  };
}

function lockDelivery_() {
  return String(PropertiesService.getScriptProperties().getProperty('LOCK_DELIVERY') || 'on').toLowerCase() !== 'off';
}

// Milestones are paid in order against the running total. status: paid | proof_pending | due | upcoming.
function milestones_(total, paid, pending, extras, plan, pcts) {
  pcts = pcts && pcts.length === 4 ? pcts : DEFAULT_PCTS;
  // The order's split (10/50/30/10 by default) applies to the package price; any extra items added later fall into the final milestone.
  var base = round2_(total - (extras || 0));
  var out = [];
  var cum = 0;
  var used = 0;
  MILESTONES.forEach(function (m, i) {
    var amount = i === MILESTONES.length - 1 ? round2_(total - used) : round2_(base * pcts[i] / 100);
    used = round2_(used + amount);
    var start = cum;
    cum = round2_(cum + amount);
    out.push({ key: m.key, label: m.label, pct: pcts[i], due: m.due, delivers: (plan && plan[m.key]) || DEFAULT_DELIVERS[m.key], amount: amount, upTo: cum, start: start, status: '' });
  });
  var dueSet = false;
  out.forEach(function (m) {
    if (paid >= m.upTo - 1e-9) m.status = 'paid';
    else if (pending > 0 && paid + pending > m.start + 1e-9) m.status = 'proof_pending';
    else if (!dueSet) { m.status = 'due'; dueSet = true; }
    else m.status = 'upcoming';
    m.paid = Math.max(0, Math.min(m.amount, round2_(paid - m.start)));
  });
  return out;
}

// What still stops a project from being marked Delivered.
function deliveryBlockers_(o) {
  var pub = publicOrder_(o);
  var b = [];
  if (pub.balance > 0) b.push('payment is not cleared (' + inr_(pub.balance) + ' balance)');
  if (!pub.albumApproved) b.push('the customer has not approved the album');
  if (!cleanDriveUrl_(o.DriveUrl)) b.push('the gallery link has not been added');
  return b;
}

function adminOrder_(o, utrRefs) {
  var base = publicOrder_(o);
  var u = String(o.UTR || '').trim().toUpperCase();
  var others = ((utrRefs && utrRefs[u]) || []).filter(function (r) { return r !== base.reference; });
  base.phone = String(o.Phone || '').trim();
  base.email = String(o.Email || '').trim();
  base.reviewNote = String(o.ReviewNote || '');
  base.driveUrl = cleanDriveUrl_(o.DriveUrl);
  base.driveUnlock = driveUnlockOf_(o);
  base.links = linksOf_(o);
  base.guests = guestsOf_(o).slice(-100).reverse().map(function (x) { return { name: String(x.n || ''), phone: String(x.p || ''), at: String(x.at || ''), visits: Number(x.v) || 1 }; });
  var notes = notesOf_(o);
  var seen = String(o.NoteSeen || '').replace(/^seen:/, '').trim();
  base.customerNotes = notes;
  base.unreadNotes = notes.filter(function (n) { return !seen || new Date(n.at) > new Date(seen); }).length;
  base.stage = String(o.Stage || '').trim();
  base.eventDateRaw = sheetDateIso_(o.EventDate);
  base.allocation = allocationOf_(o);
  base.reviewedAt = iso_(o.ReviewedAt);
  base.verifiedAmount = o.VerifiedAmount === '' ? null : num_(o.VerifiedAmount);
  base.ledger = ledger_(o);
  base.deliveryBlockers = deliveryBlockers_(o);
  base.utr = String(o.UTR || '').trim();
  base.hasProof = !!String(o.ProofFileId || '').trim();
  base.duplicateUtrRefs = others;
  base.notifications = {
    ownerEmail: String(o.OwnerEmailStatus || ''),
    customerEmail: String(o.CustomerEmailStatus || ''),
    whatsapp: String(o.WhatsAppStatus || '')
  };
  return base;
}

function byTime_(key, dir) {
  return function (a, b) {
    var x = a[key] ? Date.parse(a[key]) : 0;
    var y = b[key] ? Date.parse(b[key]) : 0;
    return (x - y) * dir;
  };
}

function normStatus_(v) {
  var s = String(v || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  return ST[s] ? s : ST.NOT_SUBMITTED;
}
function normRef_(v) { return String(v || '').trim().toUpperCase().replace(/\s+/g, ''); }
function normPhone_(v) { return String(v == null ? '' : v).replace(/\D/g, '').slice(-10); }
function num_(v) { var n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; }
function round2_(n) { return Math.round(n * 100) / 100; }
function iso_(v) { return v instanceof Date && !isNaN(v) ? v.toISOString() : ''; }
function fmtDate_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, TZ, 'dd MMM yyyy');
  return String(v == null ? '' : v).trim();
}

/* ─────────────────────────────── Sheet access ───────────────────────────────── */

// Adds any missing optional column to the Orders sheet, so the studio never has to re-run setupPortal() after an update.
function ensureOptionalColumns_() {
  var sheet = ordersSheet_();
  var existing = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0].map(function (h) { return String(h).trim(); });
  OPTIONAL_HEADERS.forEach(function (h) {
    if (existing.indexOf(h) === -1) {
      existing.push(h);
      sheet.getRange(1, existing.length).setValue(h);
    }
  });
}

function ordersSheet_() {
  var sheet = portalSheet_().getSheetByName(SHEET_ORDERS);
  if (!sheet) throw new Error('Orders sheet is missing. Run setupPortal() once from the Apps Script editor.');
  return sheet;
}

function readAll_() {
  var sheet = ordersSheet_();
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  HEADERS.forEach(function (h) {
    if (headers.indexOf(h) === -1) throw new Error('Orders sheet is missing the "' + h + '" column. Run setupPortal().');
  });
  return { sheet: sheet, headers: headers, rows: values.slice(1) };
}

function rowToObj_(headers, row) {
  var o = {};
  headers.forEach(function (h, i) { o[h] = row[i]; });
  return o;
}

function findOrder_(ref) {
  if (!ref) return null;
  var data = readAll_();
  var refIdx = data.headers.indexOf('Reference');
  for (var i = 0; i < data.rows.length; i++) {
    if (normRef_(data.rows[i][refIdx]) === ref) {
      return { sheet: data.sheet, headers: data.headers, rowIndex: i + 2, order: rowToObj_(data.headers, data.rows[i]) };
    }
  }
  return null;
}

// Writes only the named cells, so any formulas in other columns are left untouched.
function updateRow_(found, patch) {
  if (!found) return;
  Object.keys(patch).forEach(function (key) {
    var col = found.headers.indexOf(key);
    if (col === -1) return;
    found.sheet.getRange(found.rowIndex, col + 1).setValue(patch[key]);
  });
  SpreadsheetApp.flush();
}

function proofFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PROOF_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (err) { /* recreate below */ }
  }
  var folder = DriveApp.createFolder('BCP Payment Proofs (private)');
  props.setProperty('PROOF_FOLDER_ID', folder.getId());
  return folder;
}

/* ───────────────────────── Tokens, throttling & admin auth ──────────────────── */

function secret_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('TOKEN_SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('TOKEN_SECRET', s);
  }
  return s;
}

function sign_(payload) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_()));
}

function makeToken_(ref) {
  var payload = Utilities.base64EncodeWebSafe(ref + '|' + (Date.now() + TOKEN_TTL_MS));
  return payload + '.' + sign_(payload);
}

function verifyToken_(token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 2 || sign_(parts[0]) !== parts[1]) {
    throw new ApiError('session_expired', 'Your session has expired. Please look up your order again.');
  }
  var decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString().split('|');
  if (decoded.length !== 2 || Number(decoded[1]) < Date.now()) {
    throw new ApiError('session_expired', 'Your session has expired. Please look up your order again.');
  }
  return decoded[0];
}

function throttleKey_(ref) { return 'lk_' + ref; }
function throttleCheck_(ref) {
  var n = Number(CacheService.getScriptCache().get(throttleKey_(ref)) || 0);
  if (n >= MAX_LOOKUP_FAILS) {
    throw new ApiError('locked', 'Too many unsuccessful attempts. Please wait 15 minutes and try again, or contact us on WhatsApp.');
  }
}
function throttleFail_(ref) {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get(throttleKey_(ref)) || 0) + 1;
  cache.put(throttleKey_(ref), String(n), LOOKUP_LOCK_SECONDS);
}
function throttleClear_(ref) { CacheService.getScriptCache().remove(throttleKey_(ref)); }

/**
 * Verifies a Google ID token (from Google sign-in on the admin screen) and checks the
 * account is on the ADMIN_EMAILS allow-list. Returns the admin's email.
 */
function requireAdmin_(body) {
  var idToken = String(body.idToken || '');
  if (!idToken) throw new ApiError('unauthorized', 'Please sign in to continue.');
  var props = PropertiesService.getScriptProperties();
  var clientId = props.getProperty('GOOGLE_CLIENT_ID');
  var allowed = String(props.getProperty('ADMIN_EMAILS') || '')
    .split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  if (!clientId || !allowed.length) {
    throw new ApiError('not_configured', 'Admin sign-in is not configured yet (GOOGLE_CLIENT_ID / ADMIN_EMAILS).');
  }

  var cache = CacheService.getScriptCache();
  var cacheKey = 'adm_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken));
  var email = cache.get(cacheKey);

  if (!email) {
    var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new ApiError('unauthorized', 'Your sign-in has expired. Please sign in again.');
    var info = JSON.parse(res.getContentText());
    var expiresIn = Number(info.exp) - Math.floor(Date.now() / 1000);
    if (info.aud !== clientId || String(info.email_verified) !== 'true' || !(expiresIn > 0)) {
      throw new ApiError('unauthorized', 'Your sign-in could not be verified. Please sign in again.');
    }
    email = String(info.email || '').toLowerCase();
    if (allowed.indexOf(email) === -1) {
      throw new ApiError('forbidden', 'This Google account is not authorised to review payments.');
    }
    cache.put(cacheKey, email, Math.max(1, Math.min(300, expiresIn)));
  }
  return email;
}

/* ─────────────────────────────── Drive link helpers ─────────────────────────── */

function driveId_(url) {
  var m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(url) ||
          /\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(url) ||
          /[?&]id=([A-Za-z0-9_-]{10,})/.exec(url);
  return m ? m[1] : '';
}

// Returns a cleaned https://drive.google.com/... link, or '' if it is not one.
function cleanDriveUrl_(v) {
  var url = String(v || '').trim();
  if (!/^https:\/\/drive\.google\.com\/[^\s<>"']+$/i.test(url)) return '';
  return driveId_(url) ? url : '';
}

// 'public' (anyone with the link can open it), 'restricted', or 'unverified' (script can't see it).
function checkDriveShare_(url) {
  var id = driveId_(url);
  if (!id) return 'unverified';
  var item = null;
  try { item = DriveApp.getFolderById(id); } catch (e1) {
    try { item = DriveApp.getFileById(id); } catch (e2) { return 'unverified'; }
  }
  try {
    var access = item.getSharingAccess();
    return (access === DriveApp.Access.ANYONE || access === DriveApp.Access.ANYONE_WITH_LINK) ? 'public' : 'restricted';
  } catch (e3) {
    return 'unverified';
  }
}


/* ─────────────────────────────── In-site photo gallery ─────────────────────────────── */
// The studio pastes a Google Drive FOLDER link on the order. The customer then views, selects and downloads
// those photos on the site itself and never sees (or needs access to) the Drive link. The script owns the
// folder, so it lists the images through the Drive API and hands out their thumbnail links.

var GALLERY_MAX_FILES = 3000;
var GALLERY_MAX_PICKS = 1000;

function driveFolderId_(url) {
  var m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(String(url || ''));
  return m ? m[1] : '';
}

function driveList_(query, fields) {
  var out = [];
  var pageToken = '';
  do {
    var url = 'https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(query) +
      '&fields=' + encodeURIComponent('nextPageToken,files(' + fields + ')') +
      '&pageSize=1000&orderBy=name_natural&supportsAllDrives=true&includeItemsFromAllDrives=true' +
      (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
    var resp = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) throw new ApiError('gallery_unavailable', 'The photo gallery could not be loaded right now. Please try again in a moment.');
    var body = JSON.parse(resp.getContentText());
    out = out.concat(body.files || []);
    pageToken = body.nextPageToken || '';
  } while (pageToken && out.length < GALLERY_MAX_FILES);
  return out;
}

// Every photo in the folder and in all its sub-folders (up to 3 levels deep). Each top-level sub-folder becomes a
// named set (e.g. "Mehendi"); photos in folders below it stay in that set. Phone/camera formats that Drive does not
// label as image/* (HEIC, RAW, DNG ...) are included by file extension so the count matches the Drive folder.
var GALLERY_PHOTO_EXT = /\.(jpe?g|png|gif|webp|bmp|tiff?|heic|heif|avif|dng|cr2|cr3|nef|arw|orf|rw2|raf)$/i;
function galleryFiles_(folderId) {
  var fields = 'id,name,mimeType,thumbnailLink,imageMediaMetadata(width,height,rotation)';
  var imgQ = function (id) { return "'" + id + "' in parents and trashed=false and mimeType contains 'image/'"; };
  var rawQ = function (id) { return "'" + id + "' in parents and trashed=false and mimeType='application/octet-stream'"; };
  var shape = function (f, set) {
    var md = f.imageMediaMetadata || {};
    var w = Number(md.width) || 0, h = Number(md.height) || 0;
    if (md.rotation === 1 || md.rotation === 3 || md.rotation === 90 || md.rotation === 270) { var t = w; w = h; h = t; }
    return { id: f.id, name: String(f.name || ''), set: set, w: w, h: h, t: String(f.thumbnailLink || '').replace(/=[sw]\d+(-[a-z0-9-]+)?$/i, '') };
  };
  var seen = {}, all = [];
  var add = function (list, set) {
    list.forEach(function (f) {
      if (seen[f.id]) return;
      if (f.mimeType && String(f.mimeType).indexOf('image/') !== 0 && !GALLERY_PHOTO_EXT.test(String(f.name || ''))) return;
      seen[f.id] = 1; all.push(shape(f, set));
    });
  };
  var queue = [{ id: folderId, set: '', depth: 0 }], visited = 0;
  while (queue.length && visited < 60 && all.length < GALLERY_MAX_FILES) {
    var cur = queue.shift(); visited++;
    add(driveList_(imgQ(cur.id), fields), cur.set);
    add(driveList_(rawQ(cur.id), fields), cur.set);
    if (cur.depth >= 3) continue;
    driveList_("'" + cur.id + "' in parents and trashed=false and mimeType='application/vnd.google-apps.folder'", 'id,name').forEach(function (sf) {
      queue.push({ id: sf.id, set: cur.depth === 0 ? String(sf.name || '') : cur.set, depth: cur.depth + 1 });
    });
  }
  return all.slice(0, GALLERY_MAX_FILES);
}

function picksOf_(o) {
  try {
    var p = JSON.parse(String(o.Picks || '') || '{}');
    return { ids: Array.isArray(p.ids) ? p.ids.filter(function (x) { return typeof x === 'string'; }).slice(0, GALLERY_MAX_PICKS) : [], at: String(p.at || '') };
  } catch (e) { return { ids: [], at: '' }; }
}

function galleryOrder_(token) {
  var ref = verifyToken_(token);
  var found = findOrder_(ref);
  if (!found) throw new ApiError('not_found', 'We could not find this order any more.');
  var pub = publicOrder_(found.order);
  if (!pub.hasGallery) throw new ApiError('gallery_locked', 'Your photos are not unlocked yet.');
  return { found: found, ref: ref, folderId: driveFolderId_(cleanDriveUrl_(found.order.DriveUrl)) };
}

function isAlbumLabel_(label) { return /album|review/i.test(String(label || '')); }

function actionGallery_(body) {
  var g = galleryOrder_(body.token);
  var files = galleryFiles_(g.folderId);
  var picks = picksOf_(g.found.order);
  var known = {};
  files.forEach(function (f) { known[f.id] = true; });
  var album = null;
  try {
    var pub = publicOrder_(g.found.order);
    var raw = linksOf_(g.found.order);
    for (var i = 0; i < raw.length && !album; i++) {
      var pl = pub.links.filter(function (x) { return x.label === raw[i].label && x.inSite && !x.locked; })[0];
      var fid = pl ? driveFolderId_(raw[i].url) : '';
      if (fid) album = { label: String(raw[i].label || 'Album review'), files: galleryFiles_(fid) };
    }
  } catch (e) { album = null; }
  return { files: files, picks: picks.ids.filter(function (id) { return known[id]; }), sentAt: picks.at, album: album };
}

function actionGallerySave_(body) {
  var g = galleryOrder_(body.token);
  var raw = Array.isArray(body.picks) ? body.picks : [];
  var seen = {};
  var ids = [];
  raw.forEach(function (id) {
    id = String(id || '');
    if (/^[A-Za-z0-9_-]{10,80}$/.test(id) && !seen[id]) { seen[id] = true; ids.push(id); }
  });
  if (ids.length > GALLERY_MAX_PICKS) throw new ApiError('too_many', 'You can select up to ' + GALLERY_MAX_PICKS + ' photos.');
  var submit = body.submit === true;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var order;
  var text = '';
  try {
    ensureOptionalColumns_();
    var found = findOrder_(g.ref);
    if (!found) throw new ApiError('not_found', 'We could not find this order any more.');
    var prev = picksOf_(found.order);
    var at = prev.at;
    var patch = {};
    if (submit) {
      if (!ids.length) throw new ApiError('nothing_selected', 'Select at least one photo first.');
      at = new Date().toISOString();
      text = 'Selected ' + ids.length + ' photo' + (ids.length === 1 ? '' : 's');
      patch.NoteLog = (String(found.order.NoteLog || '') ? String(found.order.NoteLog) + '\n' : '') + at + '|selection|' + text;
    }
    patch.Picks = JSON.stringify({ ids: ids, at: at });
    updateRow_(found, patch);
    order = findOrder_(g.ref).order;
  } finally {
    lock.releaseLock();
  }
  if (submit) {
    try {
      var byId = {};
      galleryFiles_(g.folderId).forEach(function (f) { byId[f.id] = f; });
      var names = ids.map(function (id) { return byId[id] ? { name: byId[id].name, set: byId[id].set } : null; }).filter(Boolean);
      notifyOwnerComment_(order, 'selection', text, names);
    } catch (e) {
      try { notifyOwnerComment_(order, 'selection', text); } catch (e2) { /* the customer's selection is already saved */ }
    }
  }
  var p = picksOf_(order);
  return { picks: p.ids, sentAt: p.at };
}

// What the customer chose, with file names, so the studio can find them in the Drive folder.
function actionAdminGalleryPicks_(body) {
  requireAdmin_(body);
  var found = findOrder_(normRef_(body.ref));
  if (!found) throw new ApiError('not_found', 'Order not found.');
  var picks = picksOf_(found.order);
  var folderId = driveFolderId_(cleanDriveUrl_(found.order.DriveUrl));
  if (!folderId) throw new ApiError('no_folder', 'This order has no Google Drive photo folder link.');
  var files = galleryFiles_(folderId);
  var byId = {};
  files.forEach(function (f) { byId[f.id] = f; });
  var chosen = picks.ids.filter(function (id) { return byId[id]; }).map(function (id) { var f = byId[id]; return { id: f.id, name: f.name, set: f.set, t: f.t }; });
  return { picks: chosen, missing: picks.ids.length - chosen.length, sentAt: picks.at, total: files.length };
}

/* ───────────── Delivery checklist, share link and guest visitors ───────────── */

// True when a link points at the same Drive folder/file as the order's photo link (so it is not listed twice).
function sameDrive_(url, driveUrl) {
  var a = String(url || '').trim(), b = String(driveUrl || '').trim();
  if (!a || !b) return false;
  if (a === b) return true;
  var fa = driveFolderId_(a), fb = driveFolderId_(b);
  return !!(fa && fb && fa === fb);
}

function cleanChecklist_(raw, prev) {
  var list = raw;
  if (typeof list === 'string') { try { list = JSON.parse(list || '[]'); } catch (e) { list = []; } }
  if (!Array.isArray(list)) return [];
  var before = {};
  (prev || []).forEach(function (x) { before[x.t] = x; });
  var now = new Date().toISOString();
  var out = [];
  list.slice(0, 40).forEach(function (x) {
    var t = String((x && x.t) || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 120);
    if (!t) return;
    var done = !!(x && (x.d === true || x.d === 1 || x.d === '1'));
    var was = before[t];
    out.push({ t: t, d: done, at: done ? ((was && was.d && was.at) || now) : '' });
  });
  return out;
}

function checklistOf_(o) {
  try {
    var l = JSON.parse(String(o.Checklist || '') || '[]');
    return Array.isArray(l) ? l.slice(0, 40).map(function (x) { return { t: String(x.t || ''), d: !!x.d, at: String(x.at || '') }; }) : [];
  } catch (e) { return []; }
}

function actionAdminSaveChecklist_(body) {
  requireAdmin_(body);
  var ref = normRef_(body.ref);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureOptionalColumns_();
    var found = findOrder_(ref);
    if (!found) throw new ApiError('not_found', 'Order not found.');
    var list = cleanChecklist_(body.checklist, checklistOf_(found.order));
    updateRow_(found, { Checklist: JSON.stringify(list) });
    return { ref: ref, checklist: list };
  } finally {
    lock.releaseLock();
  }
}

function guestsOf_(o) {
  try {
    var g = JSON.parse(String(o.Guests || '') || '[]');
    return Array.isArray(g) ? g.slice(0, 300) : [];
  } catch (e) { return []; }
}

// The customer's private friends-and-family link: created the first time it is asked for.
function actionShareLink_(body) {
  var g = galleryOrder_(body.token);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureOptionalColumns_();
    var found = findOrder_(g.ref);
    if (!found) throw new ApiError('not_found', 'We could not find this order any more.');
    var tok = String(found.order.ShareToken || '').trim();
    if (!/^[A-Za-z0-9]{16,40}$/.test(tok)) {
      tok = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 28);
      updateRow_(found, { ShareToken: tok });
    }
    return { share: tok };
  } finally {
    lock.releaseLock();
  }
}

function findByShare_(tok) {
  tok = String(tok || '').trim();
  if (!/^[A-Za-z0-9]{16,40}$/.test(tok)) return null;
  var data = readAll_();
  var idx = data.headers.indexOf('ShareToken');
  var refIdx = data.headers.indexOf('Reference');
  if (idx === -1) return null;
  for (var i = 0; i < data.rows.length; i++) {
    if (String(data.rows[i][idx] || '').trim() === tok) return findOrder_(normRef_(data.rows[i][refIdx]));
  }
  return null;
}

// Friends and family: name + mobile number, then they see the gallery (view and download only).
/* ───── One Google Sheet tab ("Guests") listing everyone who opened a shared gallery, with the customer who referred them ───── */
var SHEET_GUESTS = 'Guests';
var GUEST_HEADERS = ['First visit', 'Last visit', 'Guest name', 'Guest mobile', 'Referred by (customer)', 'Customer reference', 'Customer mobile', 'Visits'];
function guestSheet_() {
  var ss = portalSheet_();
  var sh = ss.getSheetByName(SHEET_GUESTS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_GUESTS);
    sh.getRange(1, 1, 1, GUEST_HEADERS.length).setValues([GUEST_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function guestSheetUrl_() {
  try {
    var sh = guestSheet_();
    var ss = portalSheet_();
    return String(ss.getUrl()) + '#gid=' + sh.getSheetId();
  } catch (e) { return ''; }
}
// Text typed by a guest is written as plain text, never as a spreadsheet formula (=, +, -, @ at the start).
function plainCell_(v) { var t = String(v == null ? '' : v); return /^[=+\-@]/.test(t) ? "'" + t : t; }
// Adds the guest to the sheet, or bumps the visit count when the same mobile opened the same customer's gallery before. Never throws.
function logGuestToSheet_(order, name, phone10, at) {
  try {
    var sh = guestSheet_();
    var ref = String(order.Reference || '').trim();
    var when = Utilities.formatDate(new Date(at), TZ, 'dd MMM yyyy, HH:mm');
    var last = sh.getLastRow();
    var rows = last > 1 ? sh.getRange(2, 1, last - 1, GUEST_HEADERS.length).getValues() : [];
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][5]) === ref && String(rows[i][3]).replace(/\D/g, '').slice(-10) === phone10) {
        var r = i + 2;
        sh.getRange(r, 2).setValue(when);
        sh.getRange(r, 3).setValue(plainCell_(name));
        sh.getRange(r, 8).setValue((Number(rows[i][7]) || 1) + 1);
        return;
      }
    }
    var n = last + 1;
    sh.getRange(n, 4).setNumberFormat('@');
    sh.getRange(n, 7).setNumberFormat('@');
    sh.getRange(n, 1, 1, GUEST_HEADERS.length).setValues([[when, when, plainCell_(name), phone10, plainCell_(String(order.CustomerName || '').trim()), ref, String(order.Phone || '').replace(/\D/g, '').slice(-10), 1]]);
  } catch (e) { /* the guest still gets the gallery; the sheet is a convenience */ }
}

function actionGuestGallery_(body) {
  var name = String(body.name || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 60);
  var phone = String(body.phone || '').replace(/\D/g, '');
  if (name.length < 2) throw new ApiError('invalid_name', 'Please enter your name.');
  if (phone.length < 10 || phone.length > 15) throw new ApiError('invalid_phone', 'Please enter a valid mobile number.');
  var found = findByShare_(body.share);
  if (!found) throw new ApiError('invalid_link', 'This gallery link is not valid any more. Please ask for a new one.');
  var pub = publicOrder_(found.order);
  if (!pub.hasGallery) throw new ApiError('gallery_locked', 'This gallery is not open yet.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureOptionalColumns_();
    var again = findOrder_(normRef_(found.order.Reference));
    var guests = guestsOf_(again.order);
    var p10 = phone.slice(-10);
    var hit = null;
    guests.forEach(function (x) { if (String(x.p) === p10) hit = x; });
    var at = new Date().toISOString();
    if (hit) { hit.n = name; hit.at = at; hit.v = (hit.v || 1) + 1; }
    else guests.push({ n: name, p: p10, at: at, v: 1 });
    updateRow_(again, { Guests: JSON.stringify(guests.slice(-300)) });
    logGuestToSheet_(again.order, name, p10, at);
  } finally {
    lock.releaseLock();
  }
  var folderId = driveFolderId_(cleanDriveUrl_(found.order.DriveUrl));
  return { files: galleryFiles_(folderId), title: pub.customerName, eventType: pub.eventType };
}

/* ─────────────────────────────────── Email (Resend) ─────────────────────────── */

function emailConfigured_() {
  var p = PropertiesService.getScriptProperties();
  return !!(p.getProperty('RESEND_API_KEY') && p.getProperty('MAIL_FROM'));
}

function esc_(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function inr_(n) { return '₹' + Number(n).toLocaleString('en-IN'); }

function stamp_() { return Utilities.formatDate(new Date(), TZ, 'dd MMM, HH:mm'); }

// Returns 'sent · …', 'failed: …' or 'not_configured'. Never throws.
function sendEmail_(to, subject, html, text, attachments) {
  var p = PropertiesService.getScriptProperties();
  var key = p.getProperty('RESEND_API_KEY');
  var from = p.getProperty('MAIL_FROM');
  if (!to) return 'not_configured';
  // No Resend account set up: send through the studio's own Gmail instead (needs the one-time Gmail permission).
  if (!key || !from) return sendViaGmail_(to, subject, html, text, attachments);
  try {
    var res = UrlFetchApp.fetch('https://api.resend.com/emails', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + key },
      payload: JSON.stringify(attachments && attachments.length ? { from: from, to: Array.isArray(to) ? to : [to], subject: subject, html: html, text: text, attachments: attachments } : { from: from, to: Array.isArray(to) ? to : [to], subject: subject, html: html, text: text }),
      muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    if (code >= 200 && code < 300) return 'sent · ' + stamp_();
    var detail = '';
    try { detail = JSON.parse(res.getContentText()).message || ''; } catch (e) { /* ignore */ }
    return ('failed: HTTP ' + code + (detail ? ' – ' + detail : '')).slice(0, 220);
  } catch (err) {
    return ('failed: ' + (err && err.message ? err.message : err)).slice(0, 220);
  }
}

// Fallback sender: the Gmail account that owns this script. Plain Resend-style attachments are converted to blobs.
function sendViaGmail_(to, subject, html, text, attachments) {
  try {
    var opts = { htmlBody: html, name: 'Balloon Connect Photography' };
    if (attachments && attachments.length) {
      opts.attachments = attachments.map(function (a) {
        var ext = String(a.filename || '').split('.').pop().toLowerCase();
        var mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'pdf' ? 'application/pdf' : ext === 'json' ? 'application/json' : ext === 'csv' ? 'text/csv' : 'image/jpeg';
        return Utilities.newBlob(Utilities.base64Decode(a.content), mime, a.filename);
      });
    }
    MailApp.sendEmail(Array.isArray(to) ? to.join(',') : to, subject, text || '', opts);
    return 'sent · ' + stamp_();
  } catch (err) {
    return ('failed: ' + (err && err.message ? err.message : err)).slice(0, 220);
  }
}

// Run this once from the Apps Script editor (Run button) to give the script permission to send email from this Gmail account.
function authorizeEmail() {
  var to = ownerRecipients_();
  var r = to.length ? sendViaGmail_(to, 'BCP portal: email is working', '<p>This test confirms the portal can send email from this Gmail account.</p>', 'This test confirms the portal can send email from this Gmail account.') : 'no owner email set';
  Logger.log(r);
  return r;
}

function siteUrl_() {
  return String(PropertiesService.getScriptProperties().getProperty('SITE_URL') || '').replace(/\/+$/, '');
}

function emailFooter_() { return '<p style="margin:22px 0 0;padding-top:14px;border-top:1px solid #eee;font-size:12px;color:#8a8d96">Balloon Connect Photography · MSME: ' + MSME_NO + '</p>'; }

function emailShell_(heading, bodyHtml, ctaLabel, ctaUrl) {
  var cta = ctaUrl
    ? '<p style="margin:24px 0 0"><a href="' + esc_(ctaUrl) + '" style="background:#F26A21;color:#292B32;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:12px;display:inline-block">' + esc_(ctaLabel) + '</a></p>'
    : '';
  return '<div style="font-family:Inter,Arial,sans-serif;background:#FFF9F4;padding:24px"><div style="max-width:520px;margin:auto;background:#fff;border-radius:16px;padding:28px;color:#292B32">' +
    (siteUrl_() ? '<img src="' + esc_(siteUrl_()) + '/assets/logo-192.png" width="56" height="56" alt="" style="display:block;margin:0 0 8px">' : '') +
    '<p style="margin:0 0 6px;font-size:13px;color:#8a8d96">Balloon Connect Photography</p>' +
    '<h1 style="margin:0 0 16px;font-size:22px">' + esc_(heading) + '</h1>' + bodyHtml + cta + emailFooter_() + '</div></div>';
}

function ownerRecipients_() {
  var p = PropertiesService.getScriptProperties();
  var list = [];
  [p.getProperty('OWNER_EMAIL'), p.getProperty('ADMIN_EMAILS')].forEach(function (v) {
    String(v || '').split(/[,;\s]+/).forEach(function (e) { e = e.trim(); if (/^\S+@\S+\.\S+$/.test(e) && list.indexOf(e.toLowerCase()) === -1) list.push(e.toLowerCase()); });
  });
  return list;
}

// Sent as soon as a customer submits a payment: every detail plus the payment screenshot attached.
function notifyOwnerSubmitted_(o) {
  var to = ownerRecipients_();
  if (!to.length) return 'not_configured';
  var pub = publicOrder_(o);
  var adminLink = siteUrl_() ? siteUrl_() + '/admin/' : '';
  var claimed = num_(o.PaymentAmount);
  var row = function (k, v) { return '<tr><td style="color:#8a8d96;padding:2px 16px 2px 0;vertical-align:top">' + k + '</td><td>' + v + '</td></tr>'; };
  var when = o.SubmittedAt ? Utilities.formatDate(new Date(o.SubmittedAt), TZ, 'dd MMM yyyy, hh:mm a') : stamp_();
  var next = (pub.milestones || []).filter(function (m) { return m.status === 'proof_pending' || m.status === 'due'; })[0];
  var html = emailShell_(
    'Payment received — please verify',
    '<p style="margin:0 0 12px"><b>' + esc_(pub.customerName) + '</b> paid for <b>' + esc_(pub.reference) + '</b>. The payment screenshot is attached.</p>' +
    '<table style="font-size:15px;line-height:1.6">' +
    row('Amount paid', '<b>' + esc_(inr_(claimed)) + '</b> (' + pctOf_(claimed, o) + '% of the total)') +
    row('Payment mode', 'UPI') + row('UTR (last 5)', esc_(pub.utr)) + row('Date &amp; time', esc_(when)) +
    row('Customer', esc_(pub.customerName) + ' · ' + esc_(String(o.Phone || '')) + (o.Email ? ' · ' + esc_(String(o.Email)) : '')) +
    row('Event', esc_(pub.eventType) + (pub.eventDate ? ' · ' + esc_(pub.eventDate) : '')) +
    (pub.packageName ? row('Package', esc_(pub.packageName)) : '') +
    row('Order total', esc_(inr_(pub.total))) + row('Paid before this', esc_(inr_(pub.paid))) +
    row('Balance after this', '<b>' + esc_(inr_(Math.max(0, round2_(pub.balance - claimed)))) + '</b>') +
    (next ? row('Payment stage', esc_(next.pct + '% · ' + next.label)) : '') + '</table>' +
    '<p style="margin:16px 0 0;color:#5c5f68">Check the payment in your bank / UPI app before approving.</p>',
    'Review payment', adminLink);
  var text = 'Payment received from ' + pub.customerName + ' for ' + pub.reference + '. Amount ' + inr_(claimed) + ' (' + pctOf_(claimed, o) + '%), UPI, UTR ' + pub.utr + ', ' + when + '. Total ' + inr_(pub.total) + ', balance after this ' + inr_(Math.max(0, round2_(pub.balance - claimed))) + (adminLink ? '. Review: ' + adminLink : '.');
  var attachments = [];
  try {
    var id = String(o.ProofFileId || '').trim();
    if (id) {
      var blob = DriveApp.getFileById(id).getBlob();
      attachments.push({ filename: 'payment-' + pub.reference + '.' + (blob.getContentType() === 'image/png' ? 'png' : blob.getContentType() === 'image/webp' ? 'webp' : 'jpg'), content: Utilities.base64Encode(blob.getBytes()) });
    }
  } catch (e) { /* send without the attachment */ }
  return sendEmail_(to, 'Payment received ' + inr_(claimed) + ' — ' + pub.reference + ' · ' + pub.customerName, html, text, attachments);
}

function notifyCustomerDecision_(o, decision) {
  var to = String(o.Email || '').trim();
  if (!to) return 'skipped: no customer email';
  var pub = publicOrder_(o);
  var link = siteUrl_() ? siteUrl_() + '/?ref=' + encodeURIComponent(pub.reference) : '';
  var html, subject, text;
  if (decision === 'approve') {
    subject = 'Your photos are ready — ' + pub.reference;
    html = emailShell_('Your photos are ready!',
      '<p style="margin:0">Hi ' + esc_(pub.customerName) + ', your payment has been verified. Open your delivery page to view and download your photos.</p>',
      'View my photos', link);
    text = 'Hi ' + pub.customerName + ', your payment is verified and your photos are ready. ' + (link ? 'Open: ' + link : '');
  } else if (decision === 'partial') {
    subject = 'Payment received — balance ' + inr_(pub.balance) + ' — ' + pub.reference;
    html = emailShell_('Payment received',
      '<p style="margin:0 0 12px">Hi ' + esc_(pub.customerName) + ', we have verified your payment. You have paid ' + inr_(pub.paid) + ' of ' + inr_(pub.total) + '.</p>' +
      '<p style="margin:0">Your photos unlock once the remaining balance of <strong>' + inr_(pub.balance) + '</strong> is paid and verified.</p>',
      'Pay the balance', link);
    text = 'Hi ' + pub.customerName + ', we verified your payment. Paid ' + inr_(pub.paid) + ' of ' + inr_(pub.total) + '. Balance ' + inr_(pub.balance) + ' — photos unlock once it is paid. ' + (link ? 'Open: ' + link : '');
  } else {
    subject = 'Payment needs a correction — ' + pub.reference;
    html = emailShell_('Payment needs a correction',
      '<p style="margin:0 0 12px">Hi ' + esc_(pub.customerName) + ', we could not verify your payment proof yet.</p>' +
      '<p style="margin:0;padding:12px 14px;background:#FFF1E8;border-radius:10px">' + esc_(pub.reviewNote) + '</p>',
      'Upload proof again', link);
    text = 'Hi ' + pub.customerName + ', we could not verify your payment proof: ' + pub.reviewNote + (link ? ' Upload again: ' + link : '');
  }
  return sendEmail_(to, subject, html, text);
}

/* ───────────────────────────────── Image sniffing ───────────────────────────── */

function looksLikeImage_(b, mime) {
  var u = function (i) { return (b[i] + 256) % 256; };
  if (mime === 'image/jpeg') return u(0) === 0xFF && u(1) === 0xD8 && u(2) === 0xFF;
  if (mime === 'image/png') return u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4E && u(3) === 0x47;
  if (mime === 'image/webp') return u(0) === 0x52 && u(1) === 0x49 && u(2) === 0x46 && u(3) === 0x46 && u(8) === 0x57 && u(9) === 0x45 && u(10) === 0x42 && u(11) === 0x50;
  return false;
}

/* ───────────────────────── Daily backup to Google Drive ─────────────────────────
 * Every night (about 2 am IST) the whole portal is copied into the private Drive folder
 * "BCP Daily Backups (private)", one sub-folder per day (YYYY-MM-DD):
 *   - a full Google Sheet copy (Orders, Catalog, Expenses, Guests - all admin data)
 *   - the same data as an .xlsx file
 *   - the same data as a .json file (easy to import into a new server/hosting)
 *   - settings.json: non-secret settings and the Drive folder ids (secrets are listed by name only)
 * Plus one shared folder "Files mirror" with copies of the payment proofs and package images (new files only each night).
 * Daily folders are kept for 30 days; the 1st of each month is kept for 12 months.
 * Run installDailyBackup() once (menu: BCP Portal > Turn on daily backup) to switch it on.
 */
var BACKUP_KEEP_DAYS = 30;
var BACKUP_KEEP_MONTHS = 12;
var SECRET_PROPS = ['TOKEN_SECRET', 'RESEND_API_KEY'];

function backupRoot_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('BACKUP_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate below */ } }
  var folder = DriveApp.createFolder('BCP Daily Backups (private)');
  props.setProperty('BACKUP_FOLDER_ID', folder.getId());
  return folder;
}

function backupDayFolder_(root, day) {
  var it = root.getFoldersByName(day);
  var f = it.hasNext() ? it.next() : root.createFolder(day);
  var files = f.getFiles();
  while (files.hasNext()) files.next().setTrashed(true); // re-running the same day replaces that day's files
  return f;
}

function backupSettings_() {
  var all = PropertiesService.getScriptProperties().getProperties();
  var out = {};
  Object.keys(all).sort().forEach(function (k) {
    out[k] = SECRET_PROPS.indexOf(k) !== -1 ? '(secret - set it again on the new server; not stored in the backup)' : all[k];
  });
  return out;
}

function runBackup_() {
  var ss = portalSheet_();
  var now = new Date();
  var day = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  var root = backupRoot_();
  var folder = backupDayFolder_(root, day);

  DriveApp.getFileById(ss.getId()).makeCopy('BCP Portal data ' + day + ' (sheet copy)', folder);

  var token = ScriptApp.getOAuthToken();
  var xlsx = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx', { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (xlsx.getResponseCode() === 200) folder.createFile(xlsx.getBlob().setName('BCP Portal data ' + day + '.xlsx'));

  var data = { exportedAt: now.toISOString(), spreadsheetId: ss.getId(), sheets: {} };
  var counts = {};
  ss.getSheets().forEach(function (sh) {
    var rows = sh.getLastRow() > 0 ? sh.getDataRange().getValues() : [];
    data.sheets[sh.getName()] = rows.map(function (r) { return r.map(function (v) { return v instanceof Date ? v.toISOString() : v; }); });
    counts[sh.getName()] = Math.max(0, rows.length - 1);
  });
  folder.createFile('admin-data-' + day + '.json', JSON.stringify(data), 'application/json');
  folder.createFile('settings-' + day + '.json', JSON.stringify(backupSettings_(), null, 2), 'application/json');

  var mirrored = mirrorFiles_(root, now.getTime());
  pruneBackups_(root, now);
  var info = { at: now.toISOString(), day: day, url: folder.getUrl(), rootUrl: root.getUrl(), counts: counts, files: mirrored, ok: true };
  PropertiesService.getScriptProperties().setProperty('LAST_BACKUP', JSON.stringify(info));
  return info;
}

// Copies payment proofs and package images into "Files mirror" (inside the backup folder).
// Incremental: a file already copied is skipped, so only new files are copied each night.
// Customer photo folders are not copied (they can be many GB) - their links are in the Orders data.
function mirrorFiles_(root, started) {
  var mirror = root.getFoldersByName('Files mirror');
  mirror = mirror.hasNext() ? mirror.next() : root.createFolder('Files mirror');
  var props = PropertiesService.getScriptProperties();
  var sources = [['Payment proofs', props.getProperty('PROOF_FOLDER_ID')], ['Package images', props.getProperty('PACKAGE_IMAGE_FOLDER')], ['Deleted orders', props.getProperty('DELETED_FOLDER_ID')]];
  var copied = 0, skipped = 0, partial = false;
  sources.forEach(function (src) {
    if (!src[1]) return;
    var from; try { from = DriveApp.getFolderById(src[1]); } catch (e) { return; }
    var dest = mirror.getFoldersByName(src[0]); dest = dest.hasNext() ? dest.next() : mirror.createFolder(src[0]);
    var have = {}; var ex = dest.getFiles(); while (ex.hasNext()) have[ex.next().getName()] = true;
    (function walk(folder, target) {
      var files = folder.getFiles();
      while (files.hasNext()) {
        if (Date.now() - started > 4.5 * 60 * 1000) { partial = true; return; }
        var f = files.next(); var nm = f.getId() + '_' + f.getName();
        if (have[nm]) { skipped++; continue; }
        try { f.makeCopy(nm, target); copied++; have[nm] = true; } catch (e) { /* skip unreadable */ }
      }
      var subs = folder.getFolders();
      while (subs.hasNext() && !partial) {
        var sf = subs.next(); var t = target.getFoldersByName(sf.getName()); t = t.hasNext() ? t.next() : target.createFolder(sf.getName());
        walk(sf, t);
      }
    })(from, dest);
  });
  return { copied: copied, skipped: skipped, partial: partial };
}

function pruneBackups_(root, now) {
  var dayMs = 24 * 60 * 60 * 1000;
  var it = root.getFolders();
  while (it.hasNext()) {
    var f = it.next();
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f.getName());
    if (!m) continue;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    var age = (now.getTime() - d.getTime()) / dayMs;
    var keep = age <= BACKUP_KEEP_DAYS || (m[3] === '01' && age <= BACKUP_KEEP_MONTHS * 31);
    if (!keep) { try { f.setTrashed(true); } catch (e) { /* ignore */ } }
  }
}

// Trigger target - also safe to run by hand.
function dailyBackup() {
  try {
    return runBackup_();
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    var info = { at: new Date().toISOString(), ok: false, error: String(err && err.message || err).slice(0, 300) };
    PropertiesService.getScriptProperties().setProperty('LAST_BACKUP', JSON.stringify(info));
    try { sendOwnerBackupFailed_(info.error); } catch (e2) { /* ignore */ }
    throw err;
  }
}

function sendOwnerBackupFailed_(msg) {
  var to = String(PropertiesService.getScriptProperties().getProperty('OWNER_EMAIL') || '').split(',')[0].trim();
  if (!to) return;
  MailApp.sendEmail(to, 'BCP daily backup failed', 'The nightly Google Drive backup did not complete.\n\n' + msg + '\n\nOpen the BCP Portal sheet > BCP Portal > Back up now to retry.');
}

// Run once to switch on the nightly backup (about 2 am IST).
function installDailyBackup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyBackup') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyBackup').timeBased().everyDays(1).atHour(2).inTimezone(TZ).create();
  var info = runBackup_();
  try { SpreadsheetApp.getUi().alert('Daily backup is on', 'First backup saved:\n' + info.url, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* run from editor */ }
  return info;
}

function backupStatus_() {
  var raw = PropertiesService.getScriptProperties().getProperty('LAST_BACKUP');
  var on = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dailyBackup'; });
  var last = null;
  try { last = raw ? JSON.parse(raw) : null; } catch (e) { last = null; }
  return { scheduled: on, last: last };
}

function actionAdminBackupStatus_(body) { requireAdmin_(body); return backupStatus_(); }

function actionAdminBackupNow_(body) {
  requireAdmin_(body);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new ApiError('busy', 'A backup is already running. Try again in a minute.');
  try { dailyBackup(); } finally { lock.releaseLock(); }
  return backupStatus_();
}

/* ───────────────────────── One-time setup & owner helpers ───────────────────── */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('BCP Portal')
    .addItem('1. Set up sheet & folders', 'setupPortal')
    .addItem('Add a demo order', 'addDemoOrder')
    .addItem('Check configuration', 'checkConfiguration')
    .addItem('Turn on daily backup', 'installDailyBackup')
    .addItem('Back up now', 'dailyBackup')
    .addToUi();
}

function setupPortal() {
  var ss = portalSheet_();
  var sheet = ss.getSheetByName(SHEET_ORDERS) || ss.insertSheet(SHEET_ORDERS);
  if (sheet.getLastRow() === 0) {
    var all = HEADERS.concat(OPTIONAL_HEADERS);
    sheet.getRange(1, 1, 1, all.length).setValues([all]);
  } else {
    var existing = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0].map(String);
    HEADERS.concat(OPTIONAL_HEADERS).forEach(function (h) {
      if (existing.indexOf(h) === -1) {
        existing.push(h);
        sheet.getRange(1, existing.length).setValue(h);
      }
    });
  }
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#292B32').setFontColor('#FFFFFF');
  sheet.setFrozenRows(1);

  var phoneCol = headers.indexOf('Phone') + 1;
  var refCol = headers.indexOf('Reference') + 1;
  var statusCol = headers.indexOf('Status') + 1;
  sheet.getRange(2, phoneCol, sheet.getMaxRows() - 1, 1).setNumberFormat('@');
  sheet.getRange(2, refCol, sheet.getMaxRows() - 1, 1).setNumberFormat('@');
  sheet.getRange(2, statusCol, sheet.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(Object.keys(ST), true).setAllowInvalid(false).build());

  secret_();
  proofFolder_();
  checkConfiguration();
}

function addDemoOrder() {
  var sheet = ordersSheet_();
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  var demo = {
    Reference: 'BCP-DEMO-0001', CustomerName: 'Demo Customer', Phone: '9999999999', Email: '',
    EventType: 'Baby Shoot', EventDate: new Date(), Total: 12000, Paid: 5000, Status: ST.NOT_SUBMITTED
  };
  var row = headers.map(function (h) { return demo[h] === undefined ? '' : demo[h]; });
  sheet.appendRow(row);
  var r = sheet.getLastRow();
  sheet.getRange(r, headers.indexOf('Phone') + 1).setNumberFormat('@').setValue('9999999999');
}

function checkConfiguration() {
  var p = PropertiesService.getScriptProperties();
  var lines = [];
  var need = function (k, why) { lines.push((p.getProperty(k) ? '✔ ' : '✘ ') + k + ' — ' + why); };
  need('GOOGLE_CLIENT_ID', 'required for admin Google sign-in');
  need('ADMIN_EMAILS', 'required: who may approve payments');
  need('SITE_URL', 'recommended: links inside emails');
  need('RESEND_API_KEY', 'optional: real email notifications');
  need('MAIL_FROM', 'optional: sender for emails');
  need('OWNER_EMAIL', 'optional: where owner alerts are sent');
  lines.push((p.getProperty('PROOF_FOLDER_ID') ? '✔ ' : '✘ ') + 'Payment proof folder');
  lines.push((backupStatus_().scheduled ? '✔ ' : '✘ ') + 'Daily Drive backup (run Turn on daily backup)');
  var msg = lines.join('\n');
  console.log(msg);
  try { SpreadsheetApp.getUi().alert('BCP Portal configuration', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* run from editor */ }
  return msg;
}


// Works both container-bound and standalone: standalone projects read the
// spreadsheet id from the SHEET_ID script property.
function portalSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  return SpreadsheetApp.getActiveSpreadsheet();
}
