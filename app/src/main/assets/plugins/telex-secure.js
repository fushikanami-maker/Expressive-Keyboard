/* @plugin { "id": "telex-vn", "name": "Telex Vietnamese", "version": "5.0", "permissions": ["read_text"] } */

(function() {
  'use strict';

  // ============== BẢNG DẤU ==============
  var TONE_KEYS = {'s':1,'f':2,'r':3,'x':4,'j':5,'z':0};
  var TM = {
    'a':['a','á','à','ả','ã','ạ'],'ă':['ă','ắ','ằ','ẳ','ẵ','ặ'],'â':['â','ấ','ầ','ẩ','ẫ','ậ'],
    'e':['e','é','è','ẻ','ẽ','ẹ'],'ê':['ê','ế','ề','ể','ễ','ệ'],'i':['i','í','ì','ỉ','ĩ','ị'],
    'o':['o','ó','ò','ỏ','õ','ọ'],'ô':['ô','ố','ồ','ổ','ỗ','ộ'],'ơ':['ơ','ớ','ờ','ở','ỡ','ợ'],
    'u':['u','ú','ù','ủ','ũ','ụ'],'ư':['ư','ứ','ừ','ử','ữ','ự'],'y':['y','ý','ỳ','ỷ','ỹ','ỵ']
  };

  // Map ngược: ký tự có dấu → ký tự gốc (O(1) lookup)
  var C2B = {};
  var b, arr, i;
  for (b in TM) {
    arr = TM[b];
    for (i = 0; i < arr.length; i++) { C2B[arr[i]] = b; C2B[arr[i].toUpperCase()] = b; }
  }
  C2B['đ'] = 'd'; C2B['Đ'] = 'd';

  // Từ điển tiếng Anh (Top 100)
  var EN = {};
  var enList = ['the','be','to','of','and','a','in','that','have','i','it','for','not','on','with','he','as','you','do','at','this','but','his','by','from','they','we','say','her','she','or','an','will','my','one','all','would','there','their','what','so','up','out','if','about','who','get','which','go','me','when','make','can','like','time','no','just','him','know','take','people','into','year','your','good','some','could','them','see','other','than','then','now','look','only','come','its','over','think','also','back','after','use','two','how','our','work','first','well','way','even','new','want','because','any','these','give','day','most','us','hello','world','test','code','app','file','data','user','system','function','return','true','false','null','undefined','console','log','var','let','const','async','await','try','catch','class','import','export','default','if','else','for','while'];
  for (i = 0; i < enList.length; i++) EN[enList[i]] = true;

  // ============== TRẠNG THÁI ==============
  var word = '';      // Từ đang gõ (đã transform)
  var rawWord = '';   // Từ gốc (chưa transform, để undo)
  var stack = [];     // Stack các transform để undo
  var pendingUo = false;
  var isEnglish = false;

  // ============== HÀM HỖ TRỢ ==============
  function base(c) {
    if (!c) return '';
    var r = C2B[c];
    if (r) return r;
    if (c === 'd' || c === 'D') return 'd';
    return c.toLowerCase();
  }

  function isVowel(c) { return 'aăâeêioôơuưy'.indexOf(base(c)) !== -1; }

  function isUpper(c) { return c && c !== c.toLowerCase() && c === c.toUpperCase(); }

  function preserveCase(newChar, ref) {
    return isUpper(ref) ? newChar.toUpperCase() : newChar.toLowerCase();
  }

  function getToneIndex(c) {
    var b = base(c), l = (c || '').toLowerCase(), v = TM[b];
    return v ? v.indexOf(l) : 0;
  }

  function applyTone(c, t) {
    var v = TM[base(c)];
    return v ? preserveCase(v[t] || v[0], c) : c;
  }

  // ============== TÌM VỊ TRÍ ĐẶT DẤU ==============
  function findTonePos(w) {
    if (!w) return -1;
    var n = w.length, vs = -1, i;
    for (i = 0; i < n; i++) { if (isVowel(w[i])) { vs = i; break; } }
    if (vs === -1) return -1;
    var ve = vs;
    for (i = vs; i < n; i++) { if (isVowel(w[i])) ve = i; else break; }
    var ini = w.substring(0, vs);
    var vow = w.substring(vs, ve + 1);
    var fin = w.substring(ve + 1);
    var vb = vow.split('').map(base);
    var st = ini.length, hf = fin.length > 0;
    if (vb.length === 1) return st;
    if (vb.length === 2) {
      var pr = vb.join('');
      if (pr === 'iê' || pr === 'ia' || pr === 'uô' || pr === 'ua' || pr === 'ươ' || pr === 'ưa' || pr === 'yê') return st + 1;
      if (pr === 'oa' || pr === 'oe' || pr === 'uy' || pr === 'uê') return hf ? st + 1 : st;
      return st + 1;
    }
    if (vb.length === 3) return st + 1;
    return st + vow.length - 1;
  }

  // ============== TRANSFORM "uo" → "ươ" ==============
  function hasPendingUo() {
    if (word.length < 2) return false;
    return base(word[word.length-2]) === 'u' && base(word[word.length-1]) === 'o';
  }

  function doUoTransform() {
    if (word.length < 2) return;
    var i = word.length - 2, u = word[i], o = word[i+1];
    var newU = preserveCase('ư', u);
    var newO = applyTone(preserveCase('ơ', o), getToneIndex(o));
    word = word.substring(0, i) + newU + newO;
    stack.push({t:'uo', pos:i, from:u+o, to:newU+newO});
  }

  // ============== NHẬN DIỆN NGÔN NGỮ ==============
  function detectLang(w) {
    if (!w) return 'unknown';
    var l = w.toLowerCase();
    var i;
    for (i = 0; i < l.length; i++) {
      if (C2B[l[i]] && C2B[l[i]] !== l[i].toLowerCase()) return 'vi';
    }
    if (EN[l]) return 'en';
    if (l.length >= 2) {
      var end = l.substring(l.length - 2);
      if (end === 'ng' || end === 'nh' || end === 'ch' || end === 'th') return 'vi';
    }
    return 'unknown';
  }

  // ============== XỬ LÝ PHÍM CHỮ ==============
  function processLetter(k) {
    var lk = k.toLowerCase();
    var last = word ? word[word.length-1] : '';
    var lb = base(last);
    var sl = word.length > 1 ? word[word.length-2] : '';
    var slb = base(sl);

    // Hủy transform: aww → aw
    if (lk === 'w' && lb === 'w') {
      var lt = stack[stack.length-1];
      if (lt && lt.t === 'w') {
        stack.pop();
        word = word.substring(0, word.length-1) + lt.orig + 'w';
        return;
      }
    }

    // Delayed uo → ươ
    if (hasPendingUo() && lk >= 'a' && lk <= 'z') {
      doUoTransform();
      pendingUo = false;
    }

    // Các transform cơ bản
    if (lk === 'a' && lb === 'a') { word = word.slice(0,-1) + preserveCase('â', last); stack.push({t:'l', pos:word.length-1, from:last, to:'â', orig:'a'}); return; }
    if (lk === 'e' && lb === 'e') { word = word.slice(0,-1) + preserveCase('ê', last); stack.push({t:'l', pos:word.length-1, from:last, to:'ê', orig:'e'}); return; }
    if (lk === 'o' && lb === 'o') { word = word.slice(0,-1) + preserveCase('ô', last); stack.push({t:'l', pos:word.length-1, from:last, to:'ô', orig:'o'}); return; }
    if (lk === 'd' && lb === 'd') { word = word.slice(0,-1) + preserveCase('đ', last); stack.push({t:'l', pos:word.length-1, from:last, to:'đ', orig:'d'}); return; }

    if (lk === 'w') {
      if (lb === 'a') { word = word.slice(0,-1) + preserveCase('ă', last); stack.push({t:'w', pos:word.length-1, from:last, to:'ă', orig:'a'}); return; }
      if (lb === 'o') { word = word.slice(0,-1) + preserveCase('ơ', last); stack.push({t:'w', pos:word.length-1, from:last, to:'ơ', orig:'o'}); return; }
      if (lb === 'u') { word = word.slice(0,-1) + preserveCase('ư', last); stack.push({t:'w', pos:word.length-1, from:last, to:'ư', orig:'u'}); return; }
      if (slb === 'u' && lb === 'o') {
        var u = word[word.length-2], o = word[word.length-1];
        word = word.slice(0,-2) + preserveCase('ư', u) + preserveCase('ơ', o);
        stack.push({t:'uow', pos:word.length-2, from:u+o, to:word.substring(word.length-2)});
        return;
      }
      word += 'ư'; stack.push({t:'w', pos:word.length-1, from:'', to:'ư', orig:''}); return;
    }

    // Ký tự bình thường
    word += k;
    if (hasPendingUo()) pendingUo = true;
    isEnglish = (detectLang(word) === 'en');
  }

  // ============== XỬ LÝ PHÍM DẤU ==============
  function processTone(k) {
    if (isEnglish) return false;
    var lk = k.toLowerCase();
    if (!TONE_KEYS.hasOwnProperty(lk) || !word) return false;
    if (pendingUo && hasPendingUo()) { doUoTransform(); pendingUo = false; }

    var pos = findTonePos(word);
    if (pos < 0) return false;

    word = word.substring(0, pos) + applyTone(word[pos], TONE_KEYS[lk]) + word.substring(pos + 1);
    stack.push({t:'tone', pos:pos});
    return true;
  }

  // ============== BACKSPACE ==============
  function processBackspace() {
    if (!stack.length) { if (word) word = word.slice(0,-1); return; }
    var l = stack.pop();
    if (l.t === 'tone') {
      word = word.substring(0, l.pos) + applyTone(word[l.pos], 0) + word.substring(l.pos + 1);
    } else {
      word = word.substring(0, l.pos) + l.from + word.substring(l.pos + l.to.length);
    }
    pendingUo = hasPendingUo();
    isEnglish = (detectLang(word) === 'en');
  }

  // ============== COMMIT TỪ ==============
  function commitWord() {
    if (!word) return;
    try {
      kb.replaceBefore(word.length, word);
    } catch (e) {}
    word = '';
    stack = [];
    pendingUo = false;
    isEnglish = false;
  }

  // ============== KIỂM TRA FIELD ==============
  function shouldSkip() {
    try {
      var f = kb.field();
      if (!f) return false;
      if (f.password) return true;
      if (f.inputType) {
        var it = String(f.inputType);
        if (it.indexOf('url') !== -1 || it.indexOf('email') !== -1 || it.indexOf('password') !== -1) return true;
      }
      var tb = kb.textBefore(50) || '';
      if (tb.indexOf('http') !== -1 || tb.indexOf('www.') !== -1 || tb.indexOf('.com') !== -1 || tb.indexOf('@') !== -1) return true;
      return false;
    } catch (e) {
      return false;
    }
  }

  // ============== HOOK VÀO BÀN PHÍM ==============
  kb.on('key', function(e) {
    try {
      if (shouldSkip()) return;

      var t = e.text;
      if (t === null || t === undefined) return;
      t = String(t);
      if (t.length === 0) return;

      var code = t.charCodeAt(0);
      var isLetter = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
      var isTone = (code === 115 || code === 102 || code === 114 || code === 120 || code === 106 || code === 122);
      var isBoundary = (code === 32 || code === 13 || code === 10 || (code >= 48 && code <= 57));

      // Phím boundary (space, enter, số) → commit từ
      if (isBoundary) {
        commitWord();
        return; // Để app tự xử lý phím
      }

      // Ký tự khác (dấu câu, symbol) → commit từ
      if (!isLetter && !isTone) {
        commitWord();
        return;
      }

      // Từ tiếng Anh → không transform
      if (isEnglish && isLetter) return;

      // Phím dấu
      if (isTone && processTone(t)) {
        try { kb.replaceBefore(word.length, word); } catch(e) {}
        return false;
      }

      // Phím chữ
      if (isLetter) {
        processLetter(t);
        try { kb.replaceBefore(word.length, word); } catch(e) {}
        return false;
      }
    } catch (e) {}
  });

  kb.on('backspace', function() {
    try {
      if (shouldSkip()) return;
      if (word) {
        processBackspace();
        if (word) { try { kb.replaceBefore(word.length, word); } catch(e) {} }
        else { try { kb.deleteBefore(1); } catch(e) {} }
        return false;
      }
    } catch (e) {}
  });

  kb.on('word', function() { word=''; stack=[]; pendingUo=false; isEnglish=false; });
  kb.on('start', function() { word=''; stack=[]; pendingUo=false; isEnglish=false; });
})();
