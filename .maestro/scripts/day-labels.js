// Build the date-strip accessibility labels for yesterday, today and tomorrow,
// e.g. "أربعاء ٢". Matches the labels the home DateStrip renders.
var names = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
var arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
function toArabic(n) {
  var s = String(n);
  var r = '';
  for (var i = 0; i < s.length; i++) r += arabicDigits[parseInt(s.charAt(i), 10)];
  return r;
}
function label(offsetDays) {
  var d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return names[d.getDay()] + ' ' + toArabic(d.getDate());
}
output.YESTERDAY = label(-1);
output.TODAY = label(0);
output.TOMORROW = label(1);
