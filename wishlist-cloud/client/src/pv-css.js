  const pvCss = document.createElement('style');
  pvCss.textContent = `
  .wpv-zone{display:flex;flex-wrap:wrap;gap:14px;margin:4px 0 18px;align-items:flex-start}
  .wpv-card{position:relative;flex:1 1 320px;max-width:100%;min-width:0;background:#fff;border:2px dashed #7FA8D3;border-radius:16px;padding:12px 14px 14px;box-shadow:0 4px 14px rgba(20,40,80,.06);color:#1A2333;font-size:14px;line-height:1.45;word-break:keep-all;text-align:left;container-type:inline-size}
  .wpv-card.wide{flex-basis:100%}
  .wpv-card{scroll-margin-top:90px}
  html.wish-float .wpv-zone{margin-right:calc(var(--wishW) - 8px)}
  html.wish-sheet .wpv-card{scroll-margin-bottom:calc(var(--wishH) + 12px)}
  .wpv-card.wpv-new{animation:wpvIn 1.5s ease}
  @keyframes wpvIn{0%,40%{box-shadow:0 0 0 5px rgba(242,169,0,.55)}100%{box-shadow:0 4px 14px rgba(20,40,80,.06)}}
  .wpv-top{display:flex;align-items:center;gap:8px;margin-bottom:10px;min-width:0}
  .wpv-top b{font-size:15px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
  .wpv-tag{flex:none;font-size:11.5px;font-weight:700;color:#1F5A93;background:#E3EEF9;border-radius:999px;padding:2px 8px}
  .wpv-from{flex:none;font-size:11.5px;color:#7A5A00;background:#FFF3CC;border-radius:999px;padding:2px 8px}
  .wpv-x{flex:none;border:0;background:#EEF2F8;border-radius:8px;width:28px;height:28px;cursor:pointer;font-size:13px;color:#46526A}
  .wpv-body{display:flex;flex-direction:column;gap:10px;min-width:0}
  .wpv-h{font-size:12.5px;font-weight:700;color:#5A6680}
  .wpv-p{margin:0;color:#46526A}
  .wpv-note{display:flex;gap:9px;align-items:center;border-radius:11px;padding:9px 12px;background:#EEF5FC;color:#1F4E7E}
  .wpv-note>div{flex:1;min-width:0}
  .wpv-note.warn{background:#FFF4DE;color:#7A4A00}.wpv-note.bad{background:#FDECEC;color:#9B2222}.wpv-note.ok{background:#E7F5EE;color:#155E3D}.wpv-note.plain{background:#F4F7FB;color:#46526A}
  .wpv-note .ic{font-size:17px;flex:none}
  .wpv-kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}
  .wpv-kpi>div{background:#F4F7FB;border-radius:12px;padding:9px 11px;min-width:0}
  .wpv-kpi small{display:block;color:#5A6680;font-size:12px}.wpv-kpi b{display:block;font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wpv-kpi em{display:block;font-style:normal;font-size:12px;color:#5A6680}
  .wpv-list{display:flex;flex-direction:column;border:1px solid #E3EAF3;border-radius:12px;overflow:hidden}
  .wpv-li{display:flex;align-items:center;gap:10px;padding:8px 11px;border-top:1px solid #EEF2F8;min-width:0}
  .wpv-li:first-child{border-top:0}
  .wpv-li .m{flex:1;min-width:0}.wpv-li .m b{display:block;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wpv-li .m small{display:block;color:#5A6680;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .wpv-li .r{flex:none;font-weight:700;font-size:13.5px;white-space:nowrap}.wpv-li .r.tg{font-size:12px;border-radius:999px;padding:2px 8px}
  .wpv-li .hd{font-style:normal;color:#9AA9BF;cursor:grab;letter-spacing:-2px}
  .wpv-ic{flex:none;width:30px;height:30px;border-radius:9px;background:#EEF5FC;display:grid;place-items:center;font-size:15px}
  .wpv-ck{width:17px;height:17px;accent-color:#2F6FAE;flex:none}
  .wpv-bars{display:flex;flex-direction:column;gap:6px}
  .wpv-bars .br{display:grid;grid-template-columns:minmax(60px,32%) 1fr auto;gap:8px;align-items:center;font-size:13px}
  .wpv-bars .l{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wpv-bars .tr{height:10px;background:#EEF2F8;border-radius:99px;overflow:hidden}.wpv-bars .tr i{display:block;height:100%;background:#2F6FAE;border-radius:99px}.wpv-bars b{font-size:12.5px;white-space:nowrap}
  .wpv-svg{width:100%;height:120px;display:block}
  .wpv-svg rect:hover{opacity:.8}
  .wpv-ax{display:flex;justify-content:space-between;font-size:11px;color:#6B778C;margin-top:-4px;gap:2px}.wpv-ax span{flex:1;text-align:center;white-space:nowrap;overflow:hidden}
  .wpv-lg{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:12px;color:#46526A}.wpv-lg.col{flex-direction:column}.wpv-lg i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:5px;vertical-align:0}
  .wpv-lg i.ok{background:#1E8E5A}.wpv-lg i.bad{background:#D64545}.wpv-lg i.warn{background:#F2A900}.wpv-lg i.info{background:#2F6FAE}.wpv-lg i.mute{background:#C7D3E3}
  .wpv-donut{display:flex;gap:14px;align-items:center}.wpv-donut svg{width:110px;height:110px;flex:none;transform:rotate(0)}
  .wpv-tw{overflow-x:auto;border:1px solid #E3EAF3;border-radius:12px}
  .wpv-t{width:100%;border-collapse:collapse;font-size:13px}
  .wpv-t th{background:#F4F7FB;color:#46526A;font-weight:700;text-align:left;padding:7px 9px;white-space:nowrap;cursor:pointer}.wpv-t th.so{color:#1F5A93}
  .wpv-t td{padding:7px 9px;border-top:1px solid #EEF2F8;white-space:nowrap}.wpv-t td.n{text-align:right;font-variant-numeric:tabular-nums}
  .wpv-t tr.hi td{background:#FFF6DA}.wpv-t tr.dim td{color:#9AA9BF}
  .wpv-t tfoot td{font-weight:700;background:#F4F7FB;border-top:2px solid #D5DDE8;position:sticky;bottom:0}
  .wpv-t mark{background:#FFE27A;border-radius:3px;padding:0 1px}
  .wpv-chips,.wpv-btns{display:flex;flex-wrap:wrap;gap:6px}
  .wpv-chip{border:1px solid #CFDAE8;background:#fff;color:#46526A;border-radius:999px;padding:6px 12px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}
  .wpv-chip.on{background:#1F5A93;border-color:#1F5A93;color:#fff}
  .wpv-b{border:0;background:#2F6FAE;color:#fff;border-radius:10px;padding:9px 14px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;white-space:nowrap}
  .wpv-b.ghost{background:#EEF2F8;color:#1F4E7E}.wpv-b.sm{padding:5px 10px;font-size:12.5px;flex:none}
  .wpv-form{display:flex;flex-direction:column;gap:8px}
  .wpv-form label{display:flex;flex-direction:column;gap:3px;font-size:12.5px;color:#5A6680;font-weight:600}
  .wpv-form :is(input,select,textarea){font:inherit;font-size:14px;color:#1A2333;border:1px solid #CFDAE8;border-radius:9px;padding:8px 10px;background:#fff;min-width:0;width:100%;box-sizing:border-box}
  .wpv-tg .row{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid #EEF2F8}.wpv-tg .row:first-child{border-top:0}
  .wpv-tg .m{flex:1;min-width:0}.wpv-tg b{display:block;font-weight:600}.wpv-tg small{color:#5A6680;font-size:12px}
  .wpv-sw{flex:none;width:44px;height:26px;border-radius:99px;border:0;background:#CFD8E4;position:relative;cursor:pointer;padding:0}
  .wpv-sw i{position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .15s;box-shadow:0 1px 3px rgba(0,0,0,.2)}
  .wpv-sw.on{background:#2F6FAE}.wpv-sw.on i{left:21px}
  .wpv-steps{display:flex;gap:4px}
  .wpv-steps>div{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px;color:#6B778C;position:relative;text-align:center;min-width:0}
  .wpv-steps>div:not(:first-child)::before{content:"";position:absolute;top:13px;right:50%;width:100%;height:3px;background:#E3EAF3;z-index:0}
  .wpv-steps>div.done:not(:first-child)::before,.wpv-steps>div.now:not(:first-child)::before{background:#2F6FAE}
  .wpv-steps i{position:relative;z-index:1;font-style:normal;width:28px;height:28px;border-radius:50%;background:#E3EAF3;display:grid;place-items:center;font-weight:700;color:#5A6680}
  .wpv-steps .done i{background:#2F6FAE;color:#fff}.wpv-steps .now i{background:#F2A900;color:#3A2A00}.wpv-steps .now span{color:#1A2333;font-weight:700}
  .wpv-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center;font-size:12px}
  .wpv-cal b{color:#6B778C;font-size:11px}.wpv-cal span{padding:5px 0;border-radius:7px}
  .wpv-cal .mk.ok{background:#E2F3EA;color:#155E3D;font-weight:700}.wpv-cal .mk.bad{background:#FBE3E3;color:#9B2222;font-weight:700;text-decoration:line-through}.wpv-cal .mk.warn{background:#FFF0C7;color:#7A4A00;font-weight:700}.wpv-cal .mk.info{background:#DCEAF8;color:#1F4E7E;font-weight:700}
  .wpv-cal .td{outline:2px solid #2F6FAE}
  .wpv-push{background:#1F2533;color:#fff;border-radius:16px;padding:10px 13px;box-shadow:0 8px 20px rgba(0,0,0,.18)}
  .wpv-push .top{display:flex;justify-content:space-between;font-size:11.5px;color:#AFC0D8;margin-bottom:3px}.wpv-push .ap{font-weight:700;color:#DCE6F5}.wpv-push b{display:block;font-size:14px}.wpv-push div{font-size:13px;color:#DCE3EE}
  .wpv-timer{background:linear-gradient(135deg,#1F5A93,#2F6FAE);color:#fff;border-radius:14px;padding:12px 14px}
  .wpv-timer small{display:block;color:#CFE0F3}.wpv-timer b{display:block;font-size:30px;font-variant-numeric:tabular-nums;letter-spacing:1px}.wpv-timer em{font-style:normal;font-size:12.5px;color:#E3EEF9}
  .wpv-heat{display:grid;gap:3px;font-size:11px;align-items:center}.wpv-heat b{color:#6B778C;font-weight:600;text-align:center;white-space:nowrap}.wpv-heat b.rl{text-align:right;padding-right:4px}.wpv-heat i{display:block;height:20px;border-radius:5px}
  .wpv-search{display:flex;align-items:center;gap:8px;border:1px solid #CFDAE8;border-radius:12px;padding:8px 12px;background:#fff}.wpv-search span{color:#6B778C;font-size:16px}.wpv-search input{border:0;outline:0;font:inherit;font-size:14px;flex:1;min-width:0;background:none;color:#1A2333}
  .wpv-prog .t{display:flex;justify-content:space-between;gap:8px;font-size:13px}.wpv-prog .tr{position:relative;height:12px;border-radius:99px;background:#EEF2F8;margin-top:5px}.wpv-prog .tr i{display:block;height:100%;border-radius:99px;background:#2F6FAE}.wpv-prog em{position:absolute;top:-3px;width:2px;height:18px;background:#1A2333}
  .wpv-kv>div{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid #EEF2F8;font-size:13.5px}.wpv-kv>div:first-child{border-top:0}.wpv-kv span{color:#5A6680}
  .wpv-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:8px}
  .wpv-tile{display:flex;flex-direction:column;align-items:flex-start;gap:2px;border:1px solid #E3EAF3;background:#F8FAFD;border-radius:13px;padding:11px 12px;cursor:pointer;font:inherit;text-align:left;color:#1A2333;min-width:0}
  .wpv-tile .ic{font-size:21px}.wpv-tile b{font-size:14px}.wpv-tile small{color:#5A6680;font-size:12px}
  .wpv-imgs{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
  .wpv-img{position:relative;aspect-ratio:1;border-radius:10px;background:linear-gradient(135deg,#E2F0E6,#CFE6D6);color:#2E7D4F;display:grid;place-items:center}
  .wpv-img.big{grid-column:1/-1;aspect-ratio:16/8}.wpv-img svg{width:38%;height:38%}.wpv-img span{position:absolute;left:8px;bottom:6px;font-size:12px;color:#1D4D31;background:#ffffffcc;border-radius:6px;padding:1px 6px}
  .wpv-img .pv{position:absolute;top:50%;transform:translateY(-50%);border:0;width:30px;height:30px;border-radius:50%;background:#ffffffd9;cursor:pointer;font-size:17px}.wpv-img .pv.l{left:8px}.wpv-img .pv.r{right:8px}
  .wpv-qr{display:flex;gap:12px;align-items:center}.wpv-qr svg{width:92px;height:92px;flex:none;background:#fff;padding:5px;border:1px solid #E3EAF3;border-radius:8px}.wpv-qr b{display:block}.wpv-qr small{color:#5A6680}
  .wpv-keys{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px}.wpv-keys>div{display:flex;gap:8px;align-items:center;font-size:13px}
  .wpv-keys kbd{min-width:26px;text-align:center;font:inherit;font-size:12px;font-weight:700;background:#F4F7FB;border:1px solid #CFDAE8;border-bottom-width:3px;border-radius:7px;padding:2px 7px}
  .wpv-diff>div{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;padding:6px 0;border-top:1px solid #EEF2F8;font-size:13.5px}.wpv-diff>div:first-child{border-top:0}.wpv-diff small{color:#6B778C;min-width:64px}.wpv-diff s{color:#9AA9BF}.wpv-diff em{font-style:normal;font-size:12px;color:#B86E00}
  .wpv-flow{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:13px}.wpv-flow span{background:#F4F7FB;border:1px solid #E3EAF3;border-radius:9px;padding:5px 10px;font-weight:600}.wpv-flow span.on{background:#2F6FAE;color:#fff;border-color:#2F6FAE}.wpv-flow i{font-style:normal;color:#9AA9BF}
  .wpv-toast{position:absolute;left:12px;right:12px;bottom:10px;background:#1F2533;color:#fff;font-size:12.5px;border-radius:10px;padding:7px 10px;opacity:0;transform:translateY(6px);transition:.2s;pointer-events:none;z-index:2}.wpv-toast.on{opacity:1;transform:none}
  .wpv-float{position:fixed;left:16px;bottom:16px;z-index:89;width:min(340px,calc(100vw - 32px));display:flex;flex-direction:column;gap:10px;max-height:calc(100vh - 32px);overflow:auto}
  .wpv-float .wpv-card{flex:none;box-shadow:0 10px 30px rgba(15,25,45,.22)}
  @media (max-width:720px){ .wpv-float{bottom:140px;left:10px;width:calc(100vw - 20px)} }
  html.wish-sheet .wpv-float{bottom:calc(var(--wishH) + 12px)}
  .wpv-dot{display:inline-grid;place-items:center;min-width:17px;height:17px;padding:0 4px;margin-left:4px;border-radius:99px;background:#E5484D;color:#fff;font-size:10.5px;font-weight:700;line-height:1;vertical-align:middle;font-style:normal}
  @container (max-width:360px){ .wpv-kpi{grid-template-columns:1fr 1fr} .wpv-kpi b{font-size:17px} .wpv-donut{flex-direction:column;align-items:flex-start} .wpv-imgs{grid-template-columns:repeat(3,1fr)} }
  /* 화면 전체 모양 미리보기 */
  html.wpv-dark::after{content:"";position:fixed;inset:0;z-index:95;pointer-events:none;backdrop-filter:invert(.9) hue-rotate(180deg);-webkit-backdrop-filter:invert(.9) hue-rotate(180deg)}
  html.wpv-big main{zoom:1.18}
  html.wpv-mon main{zoom:1.38}
  /* 기능 후보 창의 👁 버튼 */
  .wp-row .wp-it{padding-right:84px}
  .wp-eye{position:absolute;right:44px;top:6px;width:32px;height:30px;border-radius:9px;border:1px solid #CFDAE8;background:#fff;color:#5A6680;cursor:pointer;display:grid;place-items:center;padding:0}
  .wp-eye svg{width:18px;height:18px}
  .wp-eye:hover{background:#EAF2FA}
  .wp-eye.on{background:#F2A900;border-color:#E09C00;color:#3A2A00}
  .wp-q button{white-space:nowrap}
  @container (max-width:380px){ .wp-q{gap:5px} .wp-q button{padding:5px 8px} .wp-q .wp-pvoff .lg{display:none} }
  @container (max-width:320px){ .wpv-from{display:none} }
  .wp-q .wp-pvoff{margin-left:auto;border-color:#E09C00;background:#FFF6DA;color:#7A4A00;font-weight:700}
  .wp-g li{position:relative;padding-right:40px}
  .wp-g li .wp-eye{right:0;top:0;width:30px;height:26px}
  `;
  document.head.appendChild(pvCss);
