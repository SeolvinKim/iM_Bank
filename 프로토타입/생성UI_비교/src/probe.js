// 화면을 들여다보고 조작하는 작은 함수들. 페이지 안과 HTML 칸(격리된 iframe) 안에서 같은 코드를 쓴다.
// iframe에는 글자 그대로 넣으므로 import를 쓰지 않는다. 맨 끝 export 줄은 넣을 때 뗀다.
const PROBE = {
  snapshot(root) {
    const text = (root.innerText || '').replace(/\s+/g, ' ').trim();
    const svgs = [...root.querySelectorAll('svg')].filter(s => s.getBoundingClientRect().width > 120 && s.querySelector('path,polyline,line,rect,circle'));
    return {
      text: text.slice(0, 4000), textLen: text.length, h: Math.round(root.scrollHeight || root.getBoundingClientRect().height),
      sliders: root.querySelectorAll('input[type=range],[role=slider]').length,
      charts: svgs.length + root.querySelectorAll('canvas').length,
      buttons: root.querySelectorAll('button,[role=button]').length,
    };
  },
  // 첫 슬라이더를 다른 값으로 옮긴다. 옮겼으면 true
  moveSlider(root) {
    const el = root.querySelector('input[type=range],[role=slider]');
    if (!el) return false;
    if (el.matches('input')) {
      const min = +el.min || 0, max = +el.max || 100, step = +el.step || 1, cur = +el.value;
      let v = min + Math.round(((max - min) * 0.25) / step) * step;
      if (v === cur) v = min + Math.round(((max - min) * 0.75) / step) * step;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); // React가 값 변경을 알아채게
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    } else { // 키보드로 움직이는 슬라이더(role=slider)
      el.focus();
      const key = +el.getAttribute('aria-valuenow') >= +el.getAttribute('aria-valuemax') ? 'ArrowLeft' : 'ArrowRight';
      for (let i = 0; i < 4; i++) el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
    return true;
  },
  // 은행 기능으로 보이는 버튼을 누른다. 누른 버튼의 글자를 돌려준다
  clickAction(root) {
    const bs = [...root.querySelectorAll('button,[role=button]')].filter(b => !b.disabled && b.getBoundingClientRect().width > 0);
    const b = bs.find(x => /자동이체|이체|설정|신청|가입|시작|실행/.test(x.innerText)) || bs.at(-1);
    if (!b) return null;
    b.click();
    return b.innerText.trim().slice(0, 30);
  },
};
export { PROBE };
