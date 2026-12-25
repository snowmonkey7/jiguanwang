// 共用模組：Firebase 連線、格式化、紀錄表單（全部選填、碼錶、照片）
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInAnonymously, signInWithEmailAndPassword, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  query, where, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, TEACHER_EMAIL } from "./config.js";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export {
  signInAnonymously, signInWithEmailAndPassword, onAuthStateChanged, signOut,
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  query, where, serverTimestamp, writeBatch, TEACHER_EMAIL
};

export const MAX_PHOTOS = 3;

// ---------- 格式 ----------
export const TYPE_LABEL = { car: "車子", thrower: "投擲器" };
export const TYPE_ICON = { car: "🚗", thrower: "🎯" };

export const pad = (n, l = 2) => String(n).padStart(l, "0");
export const isNil = (v) => v === null || v === undefined || v === "";

/** 製作時間：秒 → 「12 分 05 秒」 */
export function fmtBuild(sec) {
  if (isNil(sec)) return "—";
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m} 分 ${pad(s)} 秒`;
}

/** 運送時間：毫秒 → 計時器格式「00:12:345」（分:秒:毫秒） */
export function fmtTransport(ms) {
  if (isNil(ms)) return "—";
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const x = ms % 1000;
  return `${pad(m)}:${pad(s)}:${pad(x, 3)}`;
}

/** 碼錶顯示（製作時間用）：毫秒 → 「12:05」或「1:02:05」 */
export function fmtClock(ms) {
  const t = Math.floor(ms / 1000);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export const fmtNum = (v) => (isNil(v) ? "—" : String(v));

export function typePill(t) {
  return t ? `<span class="pill ${t}">${TYPE_LABEL[t]}</span>` : `<span class="pill none">未選</span>`;
}

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function tsMillis(t) {
  if (!t) return Date.now();
  if (typeof t.toMillis === "function") return t.toMillis();
  if (typeof t === "number") return t;
  return Date.now();
}

/** 日期新到舊，同一天以填寫時間新到舊 */
export function sortRecords(list) {
  return list.sort((a, b) => (b.date || "").localeCompare(a.date || "") || tsMillis(b.createdAt) - tsMillis(a.createdAt));
}

export function sortGroups(list) {
  return list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.name || "").localeCompare(b.name || "", "zh-Hant"));
}

// 安全使用 localStorage（某些環境會丟錯）
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};

// ---------- 提示訊息 ----------
export function toast(msg, kind = "ok") {
  let box = document.getElementById("toast-box");
  if (!box) {
    box = document.createElement("div");
    box.id = "toast-box";
    document.body.appendChild(box);
  }
  const t = document.createElement("div");
  t.className = `toast ${kind}`;
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.classList.add("hide"), 2600);
  setTimeout(() => t.remove(), 3100);
}

export function errMsg(e) {
  const code = e?.code || "";
  if (code.includes("permission-denied")) return "沒有權限（可能密碼已被老師更改，請重新進入）";
  if (code.includes("unavailable") || code.includes("network")) return "網路連線有問題，請稍後再試";
  return "發生錯誤：" + (e?.message || e);
}

// ---------- 照片壓縮 ----------
/** 把圖片（canvas / ImageBitmap / img / video）壓成 JPEG dataURL，控制在約 300KB 以內 */
export function compressImage(src, srcW, srcH) {
  const limits = [[1024, 0.72], [1024, 0.55], [800, 0.55], [640, 0.5]];
  let out = "";
  for (const [maxSide, q] of limits) {
    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const w = Math.round(srcW * scale), h = Math.round(srcH * scale);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0, w, h);
    out = c.toDataURL("image/jpeg", q);
    if (out.length < 400000) break;
  }
  return out;
}

async function fileToDataURL(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch {
    bmp = await new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img); img.onerror = rej;
      img.src = URL.createObjectURL(file);
    });
  }
  const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
  return compressImage(bmp, w, h);
}

/** 開啟相機拍照視窗，拍完回傳 dataURL（取消回傳 null） */
export function openCamera() {
  return new Promise((resolve) => {
    let stream = null;
    const close = openModal("📷 拍下作品", (body, closeFn) => {
      body.innerHTML = `
        <div class="cam-box"><video playsinline autoplay muted></video><p class="cam-msg">正在開啟相機…</p></div>
        <div class="form-actions" style="justify-content:center">
          <button type="button" class="btn ghost cam-flip" hidden>🔄 換鏡頭</button>
          <button type="button" class="btn primary big cam-snap" disabled>📸 拍照</button>
        </div>`;
      const video = body.querySelector("video");
      const msg = body.querySelector(".cam-msg");
      const snap = body.querySelector(".cam-snap");
      const flip = body.querySelector(".cam-flip");
      let facing = "environment";
      const stop = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; };
      async function start() {
        stop();
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 } }, audio: false });
          video.srcObject = stream;
          msg.hidden = true; snap.disabled = false;
          const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
          flip.hidden = cams.length < 2;
        } catch (e) {
          msg.hidden = false;
          msg.textContent = "無法開啟相機（可能沒有相機，或沒有允許使用）。請改用「選擇照片」。";
        }
      }
      snap.onclick = () => {
        const w = video.videoWidth, h = video.videoHeight;
        if (!w) return;
        const data = compressImage(video, w, h);
        stop(); closeFn(); resolve(data);
      };
      flip.onclick = () => { facing = facing === "environment" ? "user" : "environment"; start(); };
      start();
    }, () => { if (stream) stream.getTracks().forEach((t) => t.stop()); resolve(null); });
  });
}

// ---------- 碼錶 ----------
/**
 * @param {{display:HTMLElement, startBtn:HTMLElement, resetBtn:HTMLElement, fmt:(ms:number)=>string,
 *          onStop:(ms:number)=>void, persistKey?:string}} o
 */
function makeStopwatch(o) {
  let run = false, t0 = 0, acc = 0, raf = 0, timer = 0;
  const now = () => acc + (run ? Date.now() - t0 : 0);
  const save = () => { if (o.persistKey) (run || acc) ? store.set(o.persistKey, { run, t0, acc }) : store.del(o.persistKey); };
  function paint() {
    o.display.textContent = o.fmt(now());
    o.startBtn.textContent = run ? "停止" : acc ? "繼續" : "開始";
    o.startBtn.classList.toggle("danger", run);
  }
  function loop() { paint(); if (run) raf = requestAnimationFrame(loop); }
  function start() { run = true; t0 = Date.now(); save(); loop(); clearInterval(timer); timer = setInterval(paint, 500); }
  function stop() {
    acc += Date.now() - t0; run = false; cancelAnimationFrame(raf); clearInterval(timer);
    save(); paint(); o.onStop(Math.floor(acc));
  }
  function reset() { run = false; acc = 0; cancelAnimationFrame(raf); clearInterval(timer); save(); paint(); }
  o.startBtn.addEventListener("click", () => (run ? stop() : start()));
  o.resetBtn.addEventListener("click", reset);
  // 還原上次未結束的碼錶（例如不小心重新整理）
  const saved = o.persistKey && store.get(o.persistKey);
  if (saved) { acc = saved.acc || 0; if (saved.run) { t0 = saved.t0; run = true; loop(); timer = setInterval(paint, 500); } }
  paint();
  return { reset, get running() { return run; }, get hasTime() { return run || acc > 0; } };
}

// ---------- 紀錄表單（學生填寫、老師編輯共用） ----------
/**
 * @param {HTMLElement} host
 * @param {{initial?:object, submitLabel?:string, swKey?:string,
 *          loadPhotos?:()=>Promise<{id:string,data:string}[]>,
 *          onSubmit:(data:object, photos:{add:string[], remove:string[]})=>Promise<void>}} opts
 */
export function mountRecordForm(host, opts) {
  host.innerHTML = `
  <form class="rec-form" novalidate>
    <p class="hint top-hint">所有欄位都可以不填，有測到的再填就好。</p>
    <div class="form-grid">
      <label class="field">
        <span class="lbl">日期</span>
        <input type="date" name="date">
      </label>
      <div class="field">
        <span class="lbl">製作的東西</span>
        <div class="seg" role="radiogroup">
          <button type="button" data-type="car" role="radio">🚗 車子</button>
          <button type="button" data-type="thrower" role="radio">🎯 投擲器</button>
        </div>
      </div>
      <div class="field">
        <span class="lbl">製作時間</span>
        <div class="dur">
          <input type="number" name="bm" min="0" max="999" inputmode="numeric" placeholder="—"><em>分</em>
          <input type="number" name="bs" min="0" max="59" inputmode="numeric" placeholder="—"><em>秒</em>
          <button type="button" class="btn ghost sm sw-toggle" data-sw="build">⏱ 碼錶</button>
        </div>
        <div class="sw-panel" data-sw="build" hidden>
          <div class="sw-display">00:00</div>
          <div class="sw-btns">
            <button type="button" class="btn primary sw-start">開始</button>
            <button type="button" class="btn ghost sw-reset">歸零</button>
          </div>
          <p class="hint">按「停止」後，時間會自動填進「分、秒」。重新整理頁面也不會中斷。</p>
        </div>
      </div>
      <label class="field">
        <span class="lbl">重量</span>
        <div class="dur">
          <input type="number" name="weight" min="0" step="0.1" inputmode="decimal" placeholder="例如 250" class="wide"><em>公克</em>
        </div>
      </label>
    </div>

    <div class="type-box type-car" hidden>
      <div class="form-grid">
        <div class="field">
          <span class="lbl">運完 10 顆子彈的時間</span>
          <div class="dur">
            <input type="number" name="ts" min="0" max="599" inputmode="numeric" placeholder="—"><em>秒</em>
            <input type="number" name="tms" min="0" max="999" inputmode="numeric" placeholder="—" class="ms"><em>毫秒</em>
            <button type="button" class="btn ghost sm sw-toggle" data-sw="transport">⏱ 碼錶</button>
          </div>
          <div class="sw-panel" data-sw="transport" hidden>
            <div class="sw-display">00:00:000</div>
            <div class="sw-btns">
              <button type="button" class="btn primary sw-start">開始</button>
              <button type="button" class="btn ghost sw-reset">歸零</button>
            </div>
            <p class="hint">按「停止」後，時間會自動填進上面的格子。</p>
          </div>
        </div>
        <label class="field">
          <span class="lbl">成功運送的子彈數</span>
          <div class="dur">
            <input type="number" name="delivered" min="0" max="10" inputmode="numeric" placeholder="—"><em>/ 10 顆</em>
          </div>
        </label>
      </div>
    </div>

    <div class="type-box type-thrower" hidden>
      <div class="form-grid">
        <label class="field">
          <span class="lbl">投擲分數</span>
          <div class="dur">
            <input type="number" name="score" min="0" step="any" inputmode="decimal" placeholder="—" class="wide"><em>分</em>
          </div>
        </label>
      </div>
    </div>

    <div class="photo-box">
      <span class="lbl">📷 作品照片 <small class="muted">（最多 ${MAX_PHOTOS} 張）</small></span>
      <div class="photo-list"></div>
      <div class="photo-btns">
        <button type="button" class="btn ghost ph-cam">📸 拍照</button>
        <label class="btn ghost ph-pick">🖼 選擇照片<input type="file" accept="image/*" multiple hidden></label>
      </div>
    </div>

    <p class="form-msg" role="alert"></p>
    <div class="form-actions">
      <button type="submit" class="btn primary big">${esc(opts.submitLabel || "送出紀錄")}</button>
    </div>
  </form>`;

  const form = host.querySelector("form");
  const f = (n) => form.elements[n];
  const msg = form.querySelector(".form-msg");
  let type = null;

  function setType(t) {
    type = t;
    form.querySelectorAll(".seg button").forEach((b) => {
      const on = b.dataset.type === t;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", on);
    });
    form.querySelector(".type-car").hidden = t !== "car";
    form.querySelector(".type-thrower").hidden = t !== "thrower";
  }
  // 再按一次可以取消選擇
  form.querySelectorAll(".seg button").forEach((b) =>
    b.addEventListener("click", () => setType(type === b.dataset.type ? null : b.dataset.type)));

  // --- 碼錶 ---
  form.querySelectorAll(".sw-toggle").forEach((btn) => btn.addEventListener("click", () => {
    const p = form.querySelector(`.sw-panel[data-sw="${btn.dataset.sw}"]`);
    p.hidden = !p.hidden;
  }));
  const panel = (k) => form.querySelector(`.sw-panel[data-sw="${k}"]`);
  const swBuild = makeStopwatch({
    display: panel("build").querySelector(".sw-display"),
    startBtn: panel("build").querySelector(".sw-start"),
    resetBtn: panel("build").querySelector(".sw-reset"),
    fmt: fmtClock,
    persistKey: opts.swKey ? "jgw-sw-build-" + opts.swKey : null,
    onStop: (ms) => { const s = Math.round(ms / 1000); f("bm").value = Math.floor(s / 60); f("bs").value = s % 60; }
  });
  if (swBuild.hasTime) panel("build").hidden = false;
  const swTrans = makeStopwatch({
    display: panel("transport").querySelector(".sw-display"),
    startBtn: panel("transport").querySelector(".sw-start"),
    resetBtn: panel("transport").querySelector(".sw-reset"),
    fmt: (ms) => fmtTransport(Math.floor(ms)),
    onStop: (ms) => { f("ts").value = Math.floor(ms / 1000); f("tms").value = ms % 1000; }
  });

  // --- 照片 ---
  let existing = [];     // [{id, data}] 已存在資料庫
  let removed = [];      // 要刪除的 id
  let added = [];        // 新的 dataURL
  const list = form.querySelector(".photo-list");
  const camBtn = form.querySelector(".ph-cam");
  const pickLbl = form.querySelector(".ph-pick");
  const fileIn = pickLbl.querySelector("input");
  const count = () => existing.length + added.length;
  function drawPhotos() {
    const items = [
      ...existing.map((p) => ({ src: p.data, key: "e:" + p.id })),
      ...added.map((d, i) => ({ src: d, key: "a:" + i }))
    ];
    list.innerHTML = items.length ? items.map((it) => `
      <div class="thumb"><img src="${it.src}" alt="作品照片"><button type="button" class="x" data-k="${it.key}" aria-label="移除照片">✕</button></div>`).join("")
      : `<p class="hint" style="margin:0">還沒有照片</p>`;
    const full = count() >= MAX_PHOTOS;
    camBtn.disabled = full;
    pickLbl.classList.toggle("disabled", full);
    fileIn.disabled = full;
  }
  list.addEventListener("click", (e) => {
    const x = e.target.closest(".x");
    if (x) {
      const [kind, k] = x.dataset.k.split(":");
      if (kind === "e") { removed.push(k); existing = existing.filter((p) => p.id !== k); }
      else added.splice(+k, 1);
      drawPhotos();
      return;
    }
    const img = e.target.closest("img");
    if (img) showPhoto(img.src);
  });
  camBtn.addEventListener("click", async () => {
    if (!navigator.mediaDevices?.getUserMedia) { fileIn.click(); return; }
    const d = await openCamera();
    if (d && count() < MAX_PHOTOS) { added.push(d); drawPhotos(); }
  });
  fileIn.addEventListener("change", async () => {
    const files = [...fileIn.files];
    fileIn.value = "";
    for (const file of files) {
      if (count() >= MAX_PHOTOS) { toast(`最多 ${MAX_PHOTOS} 張照片`, "err"); break; }
      try { added.push(await fileToDataURL(file)); drawPhotos(); }
      catch { toast("這個檔案無法讀取", "err"); }
    }
  });

  // --- 填入 / 清除 ---
  function setValues(d = {}) {
    f("date").value = d.date || (d.id ? "" : todayStr());
    setType(d.type || null);
    const b = d.buildSec;
    f("bm").value = !isNil(b) ? Math.floor(b / 60) : "";
    f("bs").value = !isNil(b) ? b % 60 : "";
    f("weight").value = d.weight ?? "";
    const t = d.transportMs;
    f("ts").value = !isNil(t) ? Math.floor(t / 1000) : "";
    f("tms").value = !isNil(t) ? t % 1000 : "";
    f("delivered").value = d.delivered ?? "";
    f("score").value = d.throwScore ?? "";
    msg.textContent = "";
  }
  function reset() {
    const keep = { date: f("date").value, type };
    form.reset();
    setValues(keep);
    swBuild.reset(); swTrans.reset();
    form.querySelectorAll(".sw-panel").forEach((p) => (p.hidden = true));
    existing = []; removed = []; added = [];
    drawPhotos();
  }

  // --- 驗證：空白可以，有填就要合理 ---
  const intIn = (v, lo, hi) => Number.isInteger(+v) && +v >= lo && +v <= hi;
  function collect() {
    const v = (n) => f(n).value.trim();
    const d = v("date");
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return "日期格式不正確";
    const data = {
      date: d || null, type,
      buildSec: null, weight: null, transportMs: null, delivered: null, throwScore: null
    };
    if (v("bm") !== "" || v("bs") !== "") {
      const bm = v("bm") || "0", bs = v("bs") || "0";
      if (!intIn(bm, 0, 999)) return "製作時間的「分」要是 0～999 的整數";
      if (!intIn(bs, 0, 59)) return "製作時間的「秒」要是 0～59 的整數";
      data.buildSec = +bm * 60 + +bs;
    }
    if (v("weight") !== "") {
      const w = +v("weight");
      if (!(w > 0) || w > 100000) return "重量要是大於 0 的數字（公克）";
      data.weight = Math.round(w * 10) / 10;
    }
    if (type === "car") {
      if (v("ts") !== "" || v("tms") !== "") {
        const ts = v("ts") || "0", tms = v("tms") || "0";
        if (!intIn(ts, 0, 599)) return "運送時間的「秒」要是 0～599 的整數";
        if (!intIn(tms, 0, 999)) return "運送時間的「毫秒」要是 0～999 的整數";
        data.transportMs = +ts * 1000 + +tms;
      }
      if (v("delivered") !== "") {
        if (!intIn(v("delivered"), 0, 10)) return "成功運送的子彈數要是 0～10";
        data.delivered = +v("delivered");
      }
    }
    if (type === "thrower" && v("score") !== "") {
      const s = +v("score");
      if (!(s >= 0) || s > 100000) return "投擲分數要是 0 以上的數字";
      data.throwScore = s;
    }
    const anything = data.type || ["buildSec", "weight", "transportMs", "delivered", "throwScore"].some((k) => data[k] !== null) || count() > 0;
    if (!anything && !opts.initial?.id) return "這筆紀錄是空的，至少填一項或拍一張照片吧！";
    data.photoCount = count();
    return data;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = collect();
    if (typeof data === "string") { msg.textContent = "⚠ " + data; return; }
    msg.textContent = "";
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    const old = btn.textContent;
    if (added.length) btn.textContent = "上傳中…";
    try { await opts.onSubmit(data, { add: [...added], remove: [...removed] }); }
    finally { btn.disabled = false; btn.textContent = old; }
  });

  setValues(opts.initial || {});
  drawPhotos();
  if (opts.loadPhotos) {
    list.innerHTML = `<p class="hint" style="margin:0">照片載入中…</p>`;
    opts.loadPhotos().then((ps) => { existing = ps; drawPhotos(); }).catch(() => drawPhotos());
  }
  return { reset, setValues, form };
}

// ---------- 照片檢視 ----------
export function showPhoto(src) {
  openModal("作品照片", (body) => {
    body.parentElement.classList.add("wide");
    body.innerHTML = `<img src="${src}" class="photo-full" alt="作品照片">`;
  });
}

/** 顯示一筆紀錄的所有照片 */
export function showGallery(title, loader) {
  openModal(title, async (body) => {
    body.parentElement.classList.add("wide");
    body.innerHTML = `<p class="loading">照片載入中…</p>`;
    try {
      const ps = await loader();
      body.innerHTML = ps.length
        ? `<div class="gallery">${ps.map((p) => `<img src="${p.data}" alt="作品照片">`).join("")}</div>`
        : `<p class="empty">沒有照片</p>`;
      body.querySelectorAll(".gallery img").forEach((img) => img.addEventListener("click", () => showPhoto(img.src)));
    } catch (e) { body.innerHTML = `<p class="empty">${esc(errMsg(e))}</p>`; }
  });
}

// ---------- 小工具 ----------
export function openModal(title, bodyBuilder, onClose) {
  const wrap = document.createElement("div");
  wrap.className = "modal-wrap";
  wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head"><h3>${esc(title)}</h3><button type="button" class="x" aria-label="關閉">✕</button></div>
      <div class="modal-body"></div></div>`;
  document.body.appendChild(wrap);
  let closed = false;
  const close = (byUser) => {
    if (closed) return;
    closed = true; wrap.remove();
    if (byUser && onClose) onClose();
  };
  wrap.querySelector(".modal-head .x").addEventListener("click", () => close(true));
  wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(true); });
  bodyBuilder(wrap.querySelector(".modal-body"), () => close(false));
  return () => close(false);
}

export function confirmBox(text) {
  return new Promise((res) => {
    openModal("請確認", (body, close) => {
      body.innerHTML = `<p class="confirm-text">${esc(text)}</p>
        <div class="form-actions"><button class="btn ghost no">取消</button><button class="btn danger yes">確定</button></div>`;
      body.querySelector(".no").onclick = () => { close(); res(false); };
      body.querySelector(".yes").onclick = () => { close(); res(true); };
    }, () => res(false));
  });
}

// ---------- 照片存取 ----------
/** 讀取某筆紀錄的照片（學生需同時帶 groupId 才符合規則） */
export async function loadPhotos(recordId, groupId) {
  const snap = await getDocs(query(collection(db, "photos"), where("recordId", "==", recordId), where("groupId", "==", groupId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt));
}

/** 新增照片 */
export async function addPhotos(recordId, groupId, list) {
  for (const data of list) {
    await addDoc(collection(db, "photos"), { recordId, groupId, data, by: auth.currentUser.uid, createdAt: serverTimestamp() });
  }
}
