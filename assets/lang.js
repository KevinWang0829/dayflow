// 中英切換。放在 <head> 裡同步載入，畫面出來前就決定語言。
// 順序：網址 ?lang=en|zh → 上次按的選擇 → 瀏覽器的第一語言（中文顯示中文，其他顯示英文）。
(() => {
  const KEY = 'dayflow.lang', root = document.documentElement;
  const valid = v => (v === 'en' || v === 'zh') ? v : null;
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const save = v => { try { localStorage.setItem(KEY, v); } catch {} };

  const asked = valid(new URLSearchParams(location.search).get('lang'));
  if (asked) save(asked);
  const browser = (navigator.languages && navigator.languages[0]) || navigator.language || 'zh';
  let lang = asked || valid(read()) || (/^zh/i.test(browser) ? 'zh' : 'en');

  // 屬性與 <title> 的英文寫在 data-en-*；中文是原本的值，第一次換掉前先記下來。
  const ATTRS = ['alt', 'aria-label', 'placeholder', 'content', 'src', 'srcset', 'href'];
  function swap() {
    const title = document.querySelector('title[data-en]');
    if (title) { title.dataset.zh ??= title.textContent; document.title = title.dataset[lang]; }
    ATTRS.forEach(name => document.querySelectorAll(`[data-en-${name}]`).forEach(n => {
      if (!n.hasAttribute(`data-zh-${name}`)) n.setAttribute(`data-zh-${name}`, n.getAttribute(name) || '');
      n.setAttribute(name, n.getAttribute(`data-${lang}-${name}`));
    }));
  }
  function apply() {
    root.dataset.lang = lang;
    root.lang = lang === 'en' ? 'en' : 'zh-Hant';
    swap();
  }
  apply();

  document.addEventListener('DOMContentLoaded', () => {
    swap();
    document.querySelectorAll('.lang-btn').forEach(btn => btn.addEventListener('click', () => {
      lang = lang === 'en' ? 'zh' : 'en';
      save(lang);
      apply();
      dispatchEvent(new Event('resize')); // 手繪劃線照文字寬度重畫
    }));
  });

  // 程式寫進畫面的文字也放兩種語言，切換時才會跟著換。
  window.setText = (node, zh, en) => {
    node.replaceChildren(...[['zh-Hant', zh], ['en', en]].map(([code, text]) => {
      const t = document.createElement('x-t'); t.lang = code; t.textContent = text; return t;
    }));
  };
})();
