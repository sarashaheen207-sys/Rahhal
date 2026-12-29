// حسابات شمسية مبسطة (معادلات NOAA العامة) — دقة نحو دقيقة أو دقيقتين، دون التوقيت الصيفي ودون تضاريس الأفق.
const rad = Math.PI / 180;
export function dayOfYear(m, d) { return Math.floor((Date.UTC(2025, m - 1, d) - Date.UTC(2025, 0, 0)) / 864e5); }
export function solar(doy, hourUTC = 12) {
  const g = (2 * Math.PI / 365) * (doy - 1 + (hourUTC - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)); // دقائق
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  return { eq, decl }; // decl بالراديان
}
// أوقات الشروق والغروب بالتوقيت المحلي (tz = فرق الساعات عن UTC)
export function sunTimes(lat, lon, doy, tz) {
  const { eq, decl } = solar(doy, 12 - tz);
  const c = (Math.cos(90.833 * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));
  const noon = 720 - 4 * lon - eq + tz * 60;
  if (c > 1) return { polar: 'night', noon: noon / 60, decl: decl / rad };
  if (c < -1) return { polar: 'day', noon: noon / 60, decl: decl / rad };
  const ha = Math.acos(c) / rad;
  return { rise: (noon - 4 * ha) / 60, set: (noon + 4 * ha) / 60, noon: noon / 60, len: (8 * ha) / 60, decl: decl / rad };
}
// النقطة التي تتعامد عليها الشمس في لحظة (UTC)
export function subsolar(doy, hourUTC) {
  const { eq, decl } = solar(doy, hourUTC);
  let lon = -15 * (hourUTC - 12 + eq / 60);
  lon = ((lon + 540) % 360) - 180;
  return { lat: decl / rad, lon };
}
// ارتفاع الشمس فوق الأفق لموقع في لحظة
export function sunAltitude(lat, lon, doy, hourUTC) {
  const { eq, decl } = solar(doy, hourUTC);
  const tst = hourUTC * 60 + eq + 4 * lon; const ha = (tst / 4 - 180) * rad;
  return Math.asin(Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(ha)) / rad;
}
export function hm(h) { if (h == null || isNaN(h)) return '—'; h = ((h % 24) + 24) % 24; let H = Math.floor(h), M = Math.round((h - H) * 60); if (M === 60) { H = (H + 1) % 24; M = 0; } return `${String(H).padStart(2, '0')}:${String(M).padStart(2, '0')}`; }
// نقطة الندى (معادلة ماغنوس) — درجة الحرارة °س والرطوبة النسبية %
export function dewPoint(T, RH) { const a = 17.62, b = 243.12, g = Math.log(Math.max(1, RH) / 100) + a * T / (b + T); return b * g / (a - g); }
