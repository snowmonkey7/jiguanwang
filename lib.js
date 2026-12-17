// 共用模組：Firebase 連線、格式化、紀錄表單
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

// ---------- 格式 ----------
export const TYPE_LABEL = { car: "車子", thrower: "投擲器" };
export const TYPE_ICON = { car: "🚗", thrower: "🎯" };

export const pad = (n, l = 2) => String(n).padStart(l, "0");

/** 製作時間：秒 → 「12 分 05 秒」 */
export function fmtBuild(sec) {
  if (sec == null || sec === "") return "—";
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m} 分 ${pad(s)} 秒`;
}

/** 運送時間：毫秒 → 計時器格式「00:12:345」（分:秒:毫秒） */
export function fmtTransport(ms) {
  if (ms == null || ms === "") return "—";
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const x = ms % 1000;
  return `${pad(m)}:${pad(s)}:${pad(x, 3)}`;
}

export const fmtNum = (v) => (v == null || v === "" ? "—" : String(v));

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

// ---------- 紀錄表單（學生填寫、老師編輯共用） ----------
/**
 * @param {HTMLElement} host
 * @param {{initial?:object, submitLabel?:string, onSubmit:(data:object)=>Promise<void>}} opts
 */
export function mountRecordForm(host, opts) {
  const uid = Math.random().toString(36).slice(2, 7);
  host.innerHTML = `
  <form class="rec-form" novalidate>
    <div class="form-grid">
      <label class="field">
        <span class="lbl">日期</span>
        <input type="date" name="date" required>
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
          <input type="number" name="bm" min="0" max="999" inputmode="numeric" placeholder="0"><em>分</em>
          <input type="number" name="bs" min="0" max="59" inputmode="numeric" placeholder="0"><em>秒</em>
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
            <input type="number" name="ts" min="0" max="599" inputmode="numeric" placeholder="0"><em>秒</em>
            <input type="number" name="tms" min="0" max="999" inputmode="numeric" placeholder="000" class="ms"><em>毫秒</em>
            <button type="button" class="btn ghost sm sw-toggle">⏱ 碼錶</button>
          </div>
          <div class="sw-panel" hidden>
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
            <input type="number" name="delivered" min="0" max="10" inputmode="numeric" placeholder="0"><em>/ 10 顆</em>
          </div>
        </label>
      </div>
    </div>

    <div class="type-box type-thrower" hidden>
      <div class="form-grid">
        <label class="field">
          <span class="lbl">投擲分數</span>
          <div class="dur">
            <input type="number" name="score" min="0" step="any" inputmode="decimal" placeholder="0" class="wide"><em>分</em>
          </div>
        </label>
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
  form.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => setType(b.dataset.type)));

  // --- 碼錶 ---
  const swPanel = form.querySelector(".sw-panel");
  const swDisp = form.querySelector(".sw-display");
  const swStart = form.querySelector(".sw-start");
  let swRun = false, swT0 = 0, swAcc = 0, swRaf = 0;
  const swNow = () => swAcc + (swRun ? performance.now() - swT0 : 0);
  function swTick() {
    swDisp.textContent = fmtTransport(Math.floor(swNow()));
    if (swRun) swRaf = requestAnimationFrame(swTick);
  }
  form.querySelector(".sw-toggle").addEventListener("click", () => { swPanel.hidden = !swPanel.hidden; });
  swStart.addEventListener("click", () => {
    if (!swRun) {
      swRun = true; swT0 = performance.now();
      swStart.textContent = "停止"; swStart.classList.add("danger");
      swTick();
    } else {
      swAcc += performance.now() - swT0; swRun = false;
      cancelAnimationFrame(swRaf);
      swStart.textContent = "繼續"; swStart.classList.remove("danger");
      const ms = Math.floor(swAcc);
      swDisp.textContent = fmtTransport(ms);
      f("ts").value = Math.floor(ms / 1000);
      f("tms").value = ms % 1000;
    }
  });
  form.querySelector(".sw-reset").addEventListener("click", () => {
    swRun = false; swAcc = 0; cancelAnimationFrame(swRaf);
    swStart.textContent = "開始"; swStart.classList.remove("danger");
    swDisp.textContent = fmtTransport(0);
  });

  // --- 填入 / 清除 ---
  function setValues(d = {}) {
    f("date").value = d.date || todayStr();
    setType(d.type || null);
    const b = d.buildSec;
    f("bm").value = b != null ? Math.floor(b / 60) : "";
    f("bs").value = b != null ? b % 60 : "";
    f("weight").value = d.weight ?? "";
    const t = d.transportMs;
    f("ts").value = t != null ? Math.floor(t / 1000) : "";
    f("tms").value = t != null ? t % 1000 : "";
    f("delivered").value = d.delivered ?? "";
    f("score").value = d.throwScore ?? "";
    msg.textContent = "";
  }
  function reset() {
    const keep = { date: f("date").value, type };
    form.reset();
    setValues(keep);
    form.querySelector(".sw-reset").click();
    swPanel.hidden = true;
  }

  // --- 驗證 ---
  const intIn = (v, lo, hi) => v !== "" && Number.isInteger(+v) && +v >= lo && +v <= hi;
  function collect() {
    const v = (n) => f(n).value.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v("date"))) return "請選擇日期";
    if (!type) return "請選擇製作的東西（車子或投擲器）";
    const bm = v("bm") === "" ? "0" : v("bm");
    const bs = v("bs") === "" ? "0" : v("bs");
    if (v("bm") === "" && v("bs") === "") return "請填製作時間";
    if (!intIn(bm, 0, 999)) return "製作時間的「分」要是 0～999 的整數";
    if (!intIn(bs, 0, 59)) return "製作時間的「秒」要是 0～59 的整數";
    const w = v("weight");
    if (w === "" || !(+w > 0) || +w > 100000) return "請填正確的重量（公克）";
    const data = {
      date: v("date"), type,
      buildSec: +bm * 60 + +bs,
      weight: Math.round(+w * 10) / 10,
      transportMs: null, delivered: null, throwScore: null
    };
    if (type === "car") {
      const ts = v("ts") === "" ? "0" : v("ts");
      const tms = v("tms") === "" ? "0" : v("tms");
      if (v("ts") === "" && v("tms") === "") return "請填運完 10 顆子彈的時間";
      if (!intIn(ts, 0, 599)) return "運送時間的「秒」要是 0～599 的整數";
      if (!intIn(tms, 0, 999)) return "運送時間的「毫秒」要是 0～999 的整數";
      if (!intIn(v("delivered"), 0, 10)) return "成功運送的子彈數要是 0～10";
      data.transportMs = +ts * 1000 + +tms;
      data.delivered = +v("delivered");
    } else {
      const s = v("score");
      if (s === "" || !(+s >= 0) || +s > 100000) return "請填投擲分數";
      data.throwScore = +s;
    }
    return data;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = collect();
    if (typeof data === "string") { msg.textContent = "⚠ " + data; return; }
    msg.textContent = "";
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try { await opts.onSubmit(data); } finally { btn.disabled = false; }
  });

  setValues(opts.initial || {});
  return { reset, setValues, form };
}

// ---------- 小工具 ----------
export function openModal(title, bodyBuilder) {
  const wrap = document.createElement("div");
  wrap.className = "modal-wrap";
  wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head"><h3>${esc(title)}</h3><button class="x" aria-label="關閉">✕</button></div>
      <div class="modal-body"></div></div>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.querySelector(".x").addEventListener("click", close);
  wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
  bodyBuilder(wrap.querySelector(".modal-body"), close);
  return close;
}

export function confirmBox(text) {
  return new Promise((res) => {
    openModal("請確認", (body, close) => {
      body.innerHTML = `<p class="confirm-text">${esc(text)}</p>
        <div class="form-actions"><button class="btn ghost no">取消</button><button class="btn danger yes">確定</button></div>`;
      body.querySelector(".no").onclick = () => { close(); res(false); };
      body.querySelector(".yes").onclick = () => { close(); res(true); };
    });
  });
}
