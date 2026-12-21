// 전체 메뉴 아이콘: 실제 iM뱅크 앱 캡처(앱 캡쳐/IMG_1122~1128)를 보고 같은 모양·색으로 다시 그린 것
// 위쪽 바로가기 4개(인증서·보안·고객센터·설정)와 메뉴 제목 옆 아이콘 6개(조회·관리·이체·공과금·예적금·카드·퇴직연금)
const Svg = ({ size, children }) => <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">{children}</svg>;
const Grad = ({ id, from, to, x2 = 1, y2 = 1 }) => <defs><linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient></defs>;
// ₩ 표시: 가운데(cx, cy) 기준, s는 크기 배율
const Won = ({ cx = 24, cy = 24, s = 1, color = '#fff' }) => <g transform={`translate(${cx} ${cy}) scale(${s})`} fill="none" stroke={color} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M-10-6l4 12 6-11 6 11 4-12M-12 0h24" /></g>;

/* ── 위쪽 바로가기 ── */
export const CertIcon = ({ size = 34 }) => <Svg size={size}><Grad id="mi-cert" from="#74AEF7" to="#4E89EE" />
  <rect x="3" y="8" width="38" height="28" rx="4" fill="url(#mi-cert)" /><rect x="9" y="15" width="15" height="3.4" rx="1.7" fill="#fff" /><rect x="9" y="21.5" width="10" height="3.4" rx="1.7" fill="#fff" />
  <path d="M33 38v7l3-2 3 2v-7z" fill="#555B6E" /><circle cx="36" cy="33" r="7.5" fill="#B6B9EE" /></Svg>;
export const ShieldIcon = ({ size = 34 }) => <Svg size={size}><Grad id="mi-shield" from="#C2E66A" to="#21AF97" x2="0" />
  <path d="M24 3l17 5.5v13c0 11-7.5 19-17 23.5C14.5 40.5 7 32.5 7 21.5v-13z" fill="url(#mi-shield)" />
  <path d="M19.5 22v-3.5a4.5 4.5 0 019 0V22" fill="none" stroke="#fff" strokeWidth="3" /><rect x="16" y="21" width="16" height="12" rx="2.5" fill="#fff" /><circle cx="24" cy="27" r="2" fill="#3BB596" /></Svg>;
export const HeadsetIcon = ({ size = 34 }) => <Svg size={size}>
  <path d="M10 26v-4a14 14 0 0128 0v4" fill="none" stroke="#6B7588" strokeWidth="3.4" strokeLinecap="round" />
  <rect x="5" y="22" width="8" height="14" rx="4" fill="#3FA58C" /><rect x="35" y="22" width="8" height="14" rx="4" fill="#3FA58C" />
  <path d="M9 36c0 5 4 7.5 11 7.5" fill="none" stroke="#6B7588" strokeWidth="3" strokeLinecap="round" /><rect x="19" y="40.5" width="9" height="6" rx="3" fill="#6B7588" /></Svg>;
export const GearIcon = ({ size = 34 }) => <Svg size={size}><Grad id="mi-gear" from="#B2BEDC" to="#8795BD" />
  <g fill="url(#mi-gear)">{[0, 45, 90, 135, 180, 225, 270, 315].map(a => <rect key={a} x="18.5" y="3.5" width="11" height="12" rx="4.5" transform={`rotate(${a} 24 24)`} />)}<circle cx="24" cy="24" r="15" /></g>
  <circle cx="24" cy="24" r="7" fill="none" stroke="#535A70" strokeWidth="3.6" /><circle cx="24" cy="24" r="5.2" fill="#C7CFE5" /></Svg>;

/* ── 메뉴 제목 옆 ── */
const LookupIcon = ({ size }) => <Svg size={size}><Grad id="mi-look" from="#E3E8F5" to="#C3CDE8" />
  <rect x="2" y="9" width="36" height="28" rx="4" fill="url(#mi-look)" /><path d="M2 13a4 4 0 014-4h28a4 4 0 014 4v3H2z" fill="#97A3C6" /><rect x="7" y="21" width="9" height="3" rx="1.5" fill="#fff" />
  <circle cx="33" cy="33" r="7.5" fill="#E8EEF8" stroke="#3B9884" strokeWidth="3.4" /><path d="M38.5 38.5l5 5" stroke="#3B9884" strokeWidth="3.6" strokeLinecap="round" /></Svg>;
const TransferIcon = ({ size }) => <Svg size={size}><Grad id="mi-trans" from="#72E3C6" to="#36B79A" />
  <path d="M22 4a20 20 0 0115.4 7.3L46 24l-8.6 12.7A20 20 0 1122 4z" fill="url(#mi-trans)" /><Won cx={22} cy={24} s={0.85} /></Svg>;
const BillIcon = ({ size }) => <Svg size={size}><Grad id="mi-bill" from="#DCE3F4" to="#BCC8E6" x2="0" />
  <path d="M10 6h28v34c-2.3 0-2.3 3-4.7 3s-2.3-3-4.6-3-2.3 3-4.7 3-2.3-3-4.7-3-2.3 3-4.6 3-2.4-3-4.7-3z" fill="url(#mi-bill)" /><rect x="5" y="3" width="38" height="5" rx="2.5" fill="#6E7486" /><Won cy={22} s={0.75} color="#8F99BA" /></Svg>;
const SavingIcon = ({ size }) => <Svg size={size}><Grad id="mi-save" from="#F4AE62" to="#EA7A5C" />
  <circle cx="24" cy="24" r="20" fill="url(#mi-save)" /><Won s={0.85} /></Svg>;
const CardIcon = ({ size }) => <Svg size={size}><Grad id="mi-card" from="#DDE7FA" to="#C2D2F2" />
  <rect x="3" y="8" width="42" height="32" rx="4" fill="url(#mi-card)" /><path d="M3 12a4 4 0 014-4h34a4 4 0 014 4v4H3z" fill="#5C9DF3" /><rect x="10" y="24" width="8" height="8" rx="2" fill="#5C9DF3" /></Svg>;
const PensionIcon = ({ size }) => <Svg size={size}><Grad id="mi-pen" from="#F4AE62" to="#EA7A5C" />
  <path d="M23 19C22 9 16 2 8 1c-1 9 5 17 15 18zM25 19c1-10 7-17 15-18 1 9-5 17-15 18z" fill="#7CCB5C" />
  <rect x="7" y="17" width="34" height="29" rx="5" fill="url(#mi-pen)" /><Won cy={32} s={0.75} /></Svg>;

export const SECTION_ICON = { '조회·관리': LookupIcon, '이체': TransferIcon, '공과금': BillIcon, '예적금': SavingIcon, '카드': CardIcon, '퇴직연금': PensionIcon };
