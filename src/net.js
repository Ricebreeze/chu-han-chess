/* =======================================================================
 *  楚河汉界 · 技能象棋   ——  联机（WebRTC 点对点，手动交换信令，无需服务器）
 * ======================================================================= */
var Net = (function () {
  'use strict';

  const ICE = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.miwifi.com:3478' }
  ];

  let pc = null, dc = null, role = null, opened = false;

  function hooks() { return window.__netHooks || {}; }

  /* ------------------------ 文本编解码 ------------------------ */
  function b64(ab) {
    const u = new Uint8Array(ab);
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < u.length; i += CH) {
      s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
    }
    return btoa(s);
  }
  function unb64(str) {
    const s = atob(str);
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u.buffer;
  }

  async function pack(obj) {
    const s = JSON.stringify(obj);
    const raw = new TextEncoder().encode(s);
    if (typeof CompressionStream === 'undefined') {
      return 'P0' + b64(raw.buffer);
    }
    const cs = new CompressionStream('deflate-raw');
    const stream = new Blob([raw]).stream().pipeThrough(cs);
    const ab = await new Response(stream).arrayBuffer();
    return 'P1' + b64(ab);
  }

  async function unpack(text) {
    const str = String(text).replace(/\s+/g, '');
    const tag = str.slice(0, 2);
    const body = str.slice(2);
    if (tag === 'P1') {
      const ds = new DecompressionStream('deflate-raw');
      const stream = new Blob([unb64(body)]).stream().pipeThrough(ds);
      const txt = await new Response(stream).text();
      return JSON.parse(txt);
    }
    if (tag === 'P0') {
      return JSON.parse(new TextDecoder().decode(unb64(body)));
    }
    throw new Error('码格式不正确');
  }

  /* ------------------------ 连接 ------------------------ */
  function waitIce(conn, ms) {
    return new Promise(resolve => {
      if (conn.iceGatheringState === 'complete') return resolve();
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      const timer = setTimeout(finish, ms || 3200);
      conn.onicegatheringstatechange = () => {
        if (conn.iceGatheringState === 'complete') { clearTimeout(timer); finish(); }
      };
      conn.onicecandidate = e => { if (!e.candidate) { clearTimeout(timer); finish(); } };
    });
  }

  function wire() {
    dc.onopen = () => {
      opened = true;
      const h = hooks(); if (h.onOpen) h.onOpen();
    };
    dc.onmessage = e => {
      let msg = null;
      try { msg = JSON.parse(e.data); } catch (err) { return; }
      const h = hooks(); if (h.onData) h.onData(msg);
    };
    dc.onclose = () => {
      opened = false;
      const h = hooks(); if (h.onClose) { try { h.onClose(); } catch (e) {} }
    };
  }

  function basePC() {
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('当前环境不支持 WebRTC 联机');
    }
    const conn = new RTCPeerConnection({ iceServers: ICE, iceCandidatePoolSize: 4 });
    return conn;
  }

  async function host(onCode) {
    role = 'host';
    pc = basePC();
    dc = pc.createDataChannel('cq', { ordered: true });
    wire();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIce(pc, 3200);
    const code = await pack({ v: 1, t: 'offer', sdp: pc.localDescription.sdp });
    if (onCode) onCode(code);
    return code;
  }

  async function hostAccept(answerCode) {
    if (!pc) throw new Error('请先生成房间码');
    const msg = await unpack(answerCode);
    if (msg.t !== 'answer') throw new Error('这不是应答码');
    await pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
  }

  async function join(offerCode) {
    role = 'guest';
    const msg = await unpack(offerCode);
    if (msg.t !== 'offer') throw new Error('这不是房间码');
    pc = basePC();
    pc.ondatachannel = e => { dc = e.channel; wire(); };
    await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    await waitIce(pc, 3200);
    return await pack({ v: 1, t: 'answer', sdp: pc.localDescription.sdp });
  }

  function send(obj) {
    if (dc && dc.readyState === 'open') {
      try { dc.send(JSON.stringify(obj)); } catch (e) { /* ignore */ }
    }
  }

  function close() {
    try { if (dc) dc.close(); } catch (e) {}
    try { if (pc) pc.close(); } catch (e) {}
    dc = null; pc = null; opened = false;
  }

  return {
    host, join, hostAccept, send, close,
    get pc() { return pc; },
    get role() { return role; },
    get connected() { return opened; }
  };
})();