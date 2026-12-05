// Parse the home progress line "X من Y مكتملة" (Arabic-Indic digits) that
// was copied with copyTextFrom, and store it under output.<KEY>_done/_total.
var digits = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9 };
function toNum(s) {
  var r = '';
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    r += digits[c] !== undefined ? digits[c] : c;
  }
  return parseInt(r, 10);
}
var text = maestro.copiedText;
var m = text.match(/(\S+)\s+من\s+(\S+)\s+مكتملة/);
if (!m) {
  throw new Error('Could not parse progress text: ' + text);
}
output[KEY + '_done'] = toNum(m[1]);
output[KEY + '_total'] = toNum(m[2]);
