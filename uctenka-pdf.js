/* Účtenka jako PDF – bez cizích knihoven.
   Účtenka se nakreslí do <canvas> (A4, 150 dpi) a vloží jako obrázek JPEG do jednoduchého PDF.
   Používá pokladna (index.html) i stránka účtenky (doklad.html).
   UctenkaPDF.build({receipt, soldAt, issuer:{name,address,ico}, items:[{type,size,price}], pay, unpaid, account}) → Promise<File> */
(function () {
  var TYPES = { smrk: 'Smrk stříbrný', jedle: 'Jedle kavkazská' };
  var SIZES = { s: 'do 150 cm', m: '150–200 cm', l: '200–230 cm', xl: 'nad 230 cm' };
  var PAY = { cash: 'hotově', card: 'platební kartou', qr: 'bankovním převodem (QR platba)' };
  var FONT = 'Inter, "Helvetica Neue", Roboto, Arial, sans-serif';
  var W = 1240, H = 1754, M = 120; // A4 při 150 dpi, okraj ~2 cm

  function kc(n) { return (Math.round(n) || 0).toLocaleString('cs-CZ').replace(/\s/g, ' ') + ' Kč'; }
  function yy(d) { return String(d.getFullYear()).slice(2); }
  function receiptNo(r, d) { return 'STROM' + yy(d) + '-' + String(r).padStart(4, '0'); }
  function toIban(input) {
    var x = String(input || '').replace(/\s+/g, '').toUpperCase(); if (/^CZ\d{22}$/.test(x)) return x;
    var m = x.match(/^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/); if (!m) return null;
    var bban = m[3] + (m[1] || '').padStart(6, '0') + m[2].padStart(10, '0');
    return 'CZ' + String(98n - (BigInt(bban + '123500') % 97n)).padStart(2, '0') + bban;
  }
  function loadQr() {
    return new Promise(function (ok) {
      if (window.QRCode) return ok();
      var s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
      s.onload = s.onerror = function () { ok(); }; document.head.appendChild(s);
    });
  }
  function qrCanvas(text) {
    if (!window.QRCode) return null;
    var box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(box);
    try { new window.QRCode(box, { text: text, width: 512, height: 512, correctLevel: window.QRCode.CorrectLevel.M }); return box.querySelector('canvas'); }
    catch (e) { return null; } finally { box.remove(); }
  }
  function wrap(ctx, text, maxW) {
    var words = String(text).split(' '), lines = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur); return lines;
  }

  async function draw(d) {
    if (document.fonts && document.fonts.load) {
      try { await Promise.all(['400', '600', '700'].map(function (w) { return document.fonts.load(w + ' 30px Inter'); })); } catch (e) {}
    }
    var date = new Date(d.soldAt), no = receiptNo(d.receipt, date);
    var items = d.items && d.items.length ? d.items : [];
    var total = items.reduce(function (t, x) { return t + (Number(x.price) || 0); }, 0);
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d');
    x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H);
    var fg = '#17211B', muted = '#5B6B60', line = '#C9D3CB', pine = '#1A3527';
    function txt(t, px, weight, color, xx, y, align) { x.font = (weight || 400) + ' ' + px + 'px ' + FONT; x.fillStyle = color || fg; x.textAlign = align || 'left'; x.textBaseline = 'alphabetic'; x.fillText(t, xx, y); }
    function label(t, y) { x.save(); if ('letterSpacing' in x) x.letterSpacing = '2px'; txt(t.toUpperCase(), 22, 700, muted, M, y); x.restore(); }
    function rule(y, w, col) { x.fillStyle = col || line; x.fillRect(M, y, W - 2 * M, w || 2); }

    var y = M + 50;
    txt('Účtenka', 64, 700, fg, M, y); y += 52;
    txt(no, 32, 400, muted, M, y); y += 80;

    var is = d.issuer || {};
    label('Prodávající', y); y += 42;
    [is.name, is.address, is.ico ? 'IČO: ' + is.ico : ''].filter(Boolean).forEach(function (l) { txt(l, 30, 400, fg, M, y); y += 42; });
    y += 30;
    label('Datum prodeje', y); y += 42;
    txt(date.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric' }) + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0'), 30, 400, fg, M, y);
    y += 80;

    var xQty = 960, xPrice = W - M;
    txt('Položka', 24, 600, muted, M, y); txt('Množství', 24, 600, muted, xQty, y, 'right'); txt('Cena', 24, 600, muted, xPrice, y, 'right');
    y += 18; rule(y); y += 2;
    items.forEach(function (it) {
      x.font = '400 30px ' + FONT;
      var lines = wrap(x, 'Vánoční stromek – ' + (TYPES[it.type] || '') + ', ' + (SIZES[it.size] || ''), xQty - M - 130);
      var top = y + 46;
      lines.forEach(function (l, i) { txt(l, 30, 400, fg, M, top + i * 40); });
      txt('1 ks', 30, 400, fg, xQty, top, 'right'); txt(kc(it.price), 30, 400, fg, xPrice, top, 'right');
      y = top + (lines.length - 1) * 40 + 24; rule(y); y += 2;
    });
    y += 40; rule(y, 4, fg); y += 58;
    txt('Celkem', 42, 700, fg, M, y); txt(kc(total), 42, 700, fg, xPrice, y, 'right');
    y += 80;

    var iban = d.unpaid ? toIban(d.account) : null;
    if (d.unpaid && d.account) {
      var vs = yy(date) + String(d.receipt).padStart(4, '0');
      var boxH = 400, qs = 320;
      x.strokeStyle = pine; x.lineWidth = 4; x.beginPath();
      if (x.roundRect) x.roundRect(M, y, W - 2 * M, boxH, 20); else x.rect(M, y, W - 2 * M, boxH); x.stroke();
      var tx = M + 40;
      if (iban) {
        await loadQr();
        var spd = 'SPD*1.0*ACC:' + iban + '*AM:' + total.toFixed(2) + '*CC:CZK*X-VS:' + vs + '*MSG:Vanocni ' + (items.length > 1 ? 'stromky ' : 'stromek ') + no;
        var qc = qrCanvas(spd);
        if (qc) { x.imageSmoothingEnabled = false; x.drawImage(qc, M + 40, y + 40, qs, qs); tx = M + 40 + qs + 50; }
      }
      var ty = y + 80;
      txt('K ÚHRADĚ', 22, 700, muted, tx, ty);
      ty += 62; txt(kc(total), 52, 700, fg, tx, ty);
      ty += 56; txt('Číslo účtu: ' + d.account, 28, 400, fg, tx, ty);
      if (iban && !/^CZ/i.test(String(d.account).replace(/\s/g, ''))) { ty += 42; txt('IBAN: ' + iban.replace(/(.{4})/g, '$1 ').trim(), 24, 400, fg, tx, ty); }
      ty += 42; txt('Variabilní symbol: ' + vs, 28, 700, fg, tx, ty);
      if (iban) { ty += 46; txt('Naskenujte QR kód v bankovní aplikaci.', 24, 400, muted, tx, ty); }
      y += boxH + 70;
    }
    txt(d.unpaid ? 'Zatím nezaplaceno.' : 'Zaplaceno ' + (PAY[d.pay] || '') + '.', 26, 400, muted, M, y); y += 40;
    txt('Nejsem plátce DPH.', 26, 400, muted, M, y);
    return { canvas: c, no: no, multi: items.length > 1 };
  }

  function bytes(s) { var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; }
  function makePdf(jpeg, w, h) {
    var parts = [], len = 0, offs = [];
    function add(p) { if (typeof p === 'string') p = bytes(p); parts.push(p); len += p.length; }
    function obj(n, body) { offs[n] = len; add(n + ' 0 obj\n'); body(); add('\nendobj\n'); }
    var PW = 595.28, PH = 841.89, content = 'q ' + PW + ' 0 0 ' + PH + ' 0 0 cm /Im0 Do Q';
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, function () { add('<< /Type /Catalog /Pages 2 0 R >>'); });
    obj(2, function () { add('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'); });
    obj(3, function () { add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>'); });
    obj(4, function () { add('<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n'); add(jpeg); add('\nendstream'); });
    obj(5, function () { add('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'); });
    var xref = len, t = 'xref\n0 6\n0000000000 65535 f \n';
    for (var i = 1; i <= 5; i++) t += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    add(t + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    var out = new Uint8Array(len), p = 0; parts.forEach(function (a) { out.set(a, p); p += a.length; }); return out;
  }

  async function build(d) {
    var r = await draw(d);
    var blob = await new Promise(function (ok) { r.canvas.toBlob(ok, 'image/jpeg', 0.92); });
    var jpeg = new Uint8Array(await blob.arrayBuffer());
    var pdf = makePdf(jpeg, r.canvas.width, r.canvas.height);
    var f = new File([pdf], 'Uctenka-' + r.no + '.pdf', { type: 'application/pdf' });
    f.image = new File([blob], 'Uctenka-' + r.no + '.jpg', { type: 'image/jpeg' });
    return f;
  }
  window.UctenkaPDF = { build: build };
})();
