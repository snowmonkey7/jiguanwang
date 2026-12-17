// ============================================================
//  機關王練習紀錄 — Firebase 設定檔
//  1. 把 Firebase 主控台「專案設定 → 你的應用程式」裡的設定貼到下面
//  2. TEACHER_EMAIL 填你在 Firebase「Authentication」建立的老師帳號
//     （同一個 Email 也要填進 firestore.rules 第 6 行）
// ============================================================

export const firebaseConfig = {
  apiKey: "請貼上 apiKey",
  authDomain: "請貼上 authDomain",
  projectId: "請貼上 projectId",
  storageBucket: "請貼上 storageBucket",
  messagingSenderId: "請貼上 messagingSenderId",
  appId: "請貼上 appId"
};

export const TEACHER_EMAIL = "teacher@example.com";
