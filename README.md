# Pocket Note

記賬、待辦和備忘錄放在同一個 App 裡。資料存在這支手機上，備份放進你自己的 Google 雲端硬碟。沒有 Pocket Note 的伺服器。第一個版本給 Android 用，金額以港幣記。

<p align="center">
  <img src="Screenshots/ledger.jpg" alt="記賬" width="200" />
  <img src="Screenshots/todo.jpg" alt="待辦事項" width="200" />
  <img src="Screenshots/memo.jpg" alt="備忘錄" width="200" />
  <img src="Screenshots/settings.jpg" alt="設置" width="200" />
</p>

<p align="center">
  記賬 · 待辦事項 · 備忘錄 · 設置
</p>

## 下載

到 [Releases](https://github.com/BrianPJFRANK/PocketNote/releases) 下載 `PocketNote-v1.0.apk`，傳到手機後安裝。若系統詢問，允許安裝未知來源的應用程式。

介面有繁體中文、簡體中文和英文，可在設置裡切換。

## 三個模組

左側抽屜切換記賬、待辦事項和備忘錄。三個畫面各自獨立，一筆生活開支也可以同時變成待辦提醒。

**記賬。** 記下支出、收入和轉帳，帳戶可以是現金、銀行卡或信用卡。可以看流水、預算和報表。拍照或從信箱讀到的帳單會先變成待確認的一筆，改完再儲存才入帳。

**待辦事項。** 日曆、所有任務和統計。任務可以有子任務、優先級、到期日，以及到期前的本機提醒。每月固定支出可以連到一筆待辦，完成時再決定要不要入帳。

**備忘錄。** 寫下來、釘選、搜尋。刪除後進垃圾桶，保留 30 天。可以為單篇上鎖；設好密碼之後，也能用生物辨識打開。

## 資料在哪裡

正在用的那一份在手機裡。登入自己的 Google 帳號後，備份上傳到雲端硬碟的 `PocketNote/pocketnote-backup.json`，並保留最近 5 份。這是換機時取回，不是兩支手機同時改、再自動合併。

也可以另存 CSV、Excel 或 JSON。匯出不會改動那 5 份雲端備份。

可以先設一組密碼，再選擇要不要打開生物辨識。App 鎖預設關閉，打開後才需要解鎖才能進入。備忘錄上鎖用的是同一組密碼，跟要不要鎖住整個 App 是兩件事。
