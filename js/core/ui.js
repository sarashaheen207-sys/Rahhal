// أدوات واجهة صغيرة تبني عناصر التحكم في لوحة التجربة
let uid = 0;
const $ = (t, cls, html) => { const e = document.createElement(t); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Panel {
  constructor(el, hint) { this.el = el; this.hint = hint; el.innerHTML = ''; }
  h(t) { this.el.appendChild($('h4', '', esc(t))); return this; }
  p(html, cls = 'note') { const e = $('p', cls, html); this.el.appendChild(e); return e; }
  div(cls = '', html = '') { const e = $('div', cls, html); this.el.appendChild(e); return e; }
  slider(label, min, max, step, value, fmt, on, tip) {
    const id = 'c' + (++uid), w = $('div', 'ctl');
    w.innerHTML = `<label for="${id}"><span>${esc(label)}</span><output></output></label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">`;
    const inp = w.querySelector('input'), out = w.querySelector('output');
    const upd = (user) => { const v = +inp.value; out.textContent = fmt ? fmt(v) : v; on?.(v, user); if (user && tip) this.hint?.(typeof tip === 'function' ? tip(v) : tip); };
    inp.addEventListener('input', () => upd(true));
    this.el.appendChild(w); upd(false);
    return { el: w, input: inp, set: v => { inp.value = v; upd(false); }, get: () => +inp.value };
  }
  seg(opts, value, on, cls = '') {
    const w = $('div', 'seg ' + cls); let cur = value;
    const btns = opts.map(([v, t, tip]) => {
      const b = $('button', v === value ? 'on' : '', esc(t)); b.type = 'button';
      b.addEventListener('click', () => { set(v); on?.(v, true); if (tip) this.hint?.(tip); });
      w.appendChild(b); return [v, b];
    });
    const set = v => { cur = v; btns.forEach(([x, b]) => b.classList.toggle('on', x === v)); };
    this.el.appendChild(w);
    return { el: w, set, get: () => cur };
  }
  check(label, value, on, tip) {
    const id = 'k' + (++uid), w = $('label', 'chk'); w.htmlFor = id;
    w.innerHTML = `<input type="checkbox" id="${id}" ${value ? 'checked' : ''}><span>${esc(label)}</span>`;
    const inp = w.querySelector('input'); inp.addEventListener('change', () => { on?.(inp.checked, true); if (tip && inp.checked) this.hint?.(tip); });
    this.el.appendChild(w); return { el: w, input: inp, set: v => { inp.checked = v; } };
  }
  button(t, on, cls = 'btn small', tip) { const b = $('button', cls, esc(t)); b.type = 'button'; b.addEventListener('click', () => { on?.(); if (tip) this.hint?.(tip); }); this.el.appendChild(b); return b; }
  row() { const r = $('div', 'row'); this.el.appendChild(r); const sub = Object.create(this); sub.el = r; return sub; }
  read(items) { // [[id, label]]
    const w = $('div', 'read'); const map = {};
    items.forEach(([k, l]) => { const d = $('div', '', `<b>—</b>${esc(l)}`); w.appendChild(d); map[k] = d.querySelector('b'); });
    this.el.appendChild(w);
    return { set: (k, v) => { if (map[k] && map[k].textContent !== String(v)) map[k].textContent = v; } };
  }
  bars(rows) { // [[label, value0..1, text, color]]
    const w = $('div', 'bars'); const draw = rs => { w.innerHTML = rs.map(([l, v, t, c]) => `<div class="b"><span>${esc(l)}</span><span><i style="width:${Math.max(2, Math.min(100, v * 100)).toFixed(0)}%;${c ? 'background:' + c : ''}"></i></span><span>${esc(t)}</span></div>`).join(''); };
    draw(rows); this.el.appendChild(w); return { draw };
  }
}
