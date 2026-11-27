// A2UI 칸만 따로 띄워 보는 시험 페이지. 콘솔에서 show(글자)로 화면 코드를 넣어 본다.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { A2uiPane, a2uiPrompt } from './a2ui.jsx';
import { makeTools } from './bank.js';
import './app.css';

function Test() {
  const [s, setS] = useState(null);
  useEffect(() => {
    window.a2uiPrompt = a2uiPrompt;
    window.show = text => { const log = []; window.log = log; setS({ text, streaming: false, tools: makeTools(log), id: Date.now() }); };
  }, []);
  return <div className="phone" style={{ width: 380 }}>{s && <A2uiPane key={s.id} {...s} register={api => { window.api = api; }} />}</div>;
}
createRoot(document.getElementById('root')).render(<Test />);
