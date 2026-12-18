# 從早到晚（DayFlow）Muse 連接說明

English version: see "Connecting Muse to DayFlow" below.

這份文件給 AI 助理（Muse）與開發者讀取，用來透過 OAuth 2.1 與 Dynamic Client Registration 連接使用者的「從早到晚」帳號，並在每天早上寫入或讀取當日時程。

## 1. OAuth 2.1 探索與動態註冊（Dynamic Client Registration）

- **OAuth 2.1 Discovery**：`https://vzvxaznjmvxukqqkdrrx.supabase.co/.well-known/oauth-authorization-server/auth/v1`
- **OIDC Discovery**：`https://vzvxaznjmvxukqqkdrrx.supabase.co/auth/v1/.well-known/openid-configuration`
- **Authorization Code + PKCE (S256)**：必要
- **Dynamic Client Registration**：已啟用，請從 Discovery 的 `registration_endpoint` 自動註冊你的 Muse Client，然後將授權連結提供給使用者在瀏覽器登入並點擊「同意連接」。

## 2. API 與 MCP 端點

- **Endpoint URL**：`https://vzvxaznjmvxukqqkdrrx.supabase.co/functions/v1/muse-schedule-api`
- **認證標頭**：`Authorization: Bearer <oauth_access_token>`
- **安全隔離**：伺服器只認 Access Token 對應的使用者本人 `user_id`，禁止代傳其他 `user_id`。

### 方式 A：MCP（Streamable HTTP / JSON-RPC 2.0 POST）
支援方法：`initialize`、`tools/list`、`tools/call`

可用工具：
1. `upsert_daily_schedule` — 寫入或更新指定日期時程（若該日已有 `items`，會依 `item.id` 保留使用者已打勾的 `done` 狀態）。
2. `get_daily_schedule` — 讀取指定日期（預設今天 Asia/Taipei）的 `blocks`、`items` 與 `busySlots`（見第 4 節）。寫入前先呼叫一次。

### 方式 B：REST API
- `GET https://vzvxaznjmvxukqqkdrrx.supabase.co/functions/v1/muse-schedule-api?date=YYYY-MM-DD&timezone=Asia/Taipei`：讀取當日時程，也會回傳 `busySlots`（`timezone` 可省略）
- `POST https://vzvxaznjmvxukqqkdrrx.supabase.co/functions/v1/muse-schedule-api` 或 `PUT https://vzvxaznjmvxukqqkdrrx.supabase.co/functions/v1/muse-schedule-api`：寫入當日時程（JSON body 同 `upsert_daily_schedule` 參數）

## 3. 時程 JSON 固定合約（請嚴格遵守，否則會被拒絕）

```json
{
  "schemaVersion": 1,
  "date": "2026-12-11",
  "timezone": "Asia/Taipei",
  "title": "今日時程",
  "blocks": [
    {
      "id": "2026-12-11-0830-breakfast",
      "start": "08:30",
      "end": "09:00",
      "title": "早餐加看晨報",
      "category": "meal",
      "note": "看完晨報再開始",
      "icon": "cup.and.saucer.fill",
      "color": "orange"
    }
  ],
  "items": [
    {
      "id": "todo-2026-12-11-01",
      "title": "回覆客戶提案",
      "category": "work",
      "priority": "high",
      "done": false,
      "note": ""
    }
  ]
}
```

### 欄位規則與白名單
- `schemaVersion`：必須為 `1`
- `date`：格式 `YYYY-MM-DD`（須為真實有效日曆日期）
- `timezone`：有效 IANA 時區名稱（例如 `Asia/Taipei`）
- `blocks`：非空陣列（最多 60 段），每段需有不重複 `id`、`start`/`end`（24 小時制 `HH:mm`，且 `end > start`）、互不重疊（只有兩個 `cal-` 開頭的時段彼此可以重疊，見第 4 節）
  - `blocks[].category` 僅限：`free`, `meal`, `study`, `work`, `exercise`, `entertainment`, `rest`, `sleep`, `other`
  - `blocks[].color` 僅限：`blue`, `green`, `orange`, `purple`, `pink`, `red`, `gray`, `teal`, `indigo`, `yellow`
  - `blocks[].icon`：SF Symbol 名稱字串
  - `blocks[].note`：字串（可為空字串 `""`）
- `items`：陣列（可為 `[]`，最多 100 項），每項需有不重複 `id`
  - `items[].category` **僅限**：`work`, `study`, `other`（不可使用 `meal`、`exercise` 等時段分類）
  - `items[].priority` 僅限：`high`, `medium`, `low`
  - `items[].done`：布林值（`false` / `true`）
  - `items[].note`：字串（可為空字串 `""`）
- **請求上限**：Payload 上限 `64 KB`；寫入頻率限制每帳號每分鐘最多 `20` 次。

## 4. Apple 行事曆行程（busySlots）

使用者在 App 裡分享 Apple 行事曆後，讀取時程時會多回傳 `busySlots`：今天和明天還沒結束的行程。每筆有 `id`（`cal-` 開頭）、`title`、`start`/`end`（`HH:mm`，依 `timezone` 參數，預設用時程的時區）與 `startsAt`/`endsAt`（ISO 8601）。沒有分享時不會有任何行程。

- 寫入前先讀一次當天時程，其他時段不要排在 `busySlots` 的時間上。
- 可以把 `busySlots` 裡的行程放進時程，當成一個 block，`id` 用它的 `id`。這個 block 的 `title`、`note`、`category`、`icon`、`color` 由你來寫，例如改成更清楚的名稱、在備註寫要準備什麼；這只改從早到晚的時程，不會改到 Apple 行事曆。`start`/`end` 一律以行事曆為準，送出的時間會被改回行事曆的時間。
- 重寫時程時保留這個 `id`；不要自己編 `cal-` 開頭的 `id`。
- 行程彼此重疊時，把重疊的整段都當成忙碌；不要自己刪掉或移動其中一個，告訴使用者哪幾個撞在一起，讓使用者決定。
- 時段不能重疊，只有兩個 `cal-` 時段彼此可以；否則整份時程會被拒絕。

---

# Connecting Muse to DayFlow

This document is for AI assistants (Muse) and developers. It explains how to connect to a user's DayFlow account with OAuth 2.1 and Dynamic Client Registration, and how to write or read the day's schedule every morning.

## 1. OAuth 2.1 discovery and Dynamic Client Registration

- **OAuth 2.1 Discovery**: `https://vzvxaznjmvxukqqkdrrx.supabase.co/.well-known/oauth-authorization-server/auth/v1`
- **OIDC Discovery**: `https://vzvxaznjmvxukqqkdrrx.supabase.co/auth/v1/.well-known/openid-configuration`
- **Authorization Code + PKCE (S256)**: required
- **Dynamic Client Registration**: enabled. Register your Muse client through the `registration_endpoint` from Discovery, then give the user the authorization link to open in a browser, sign in, and tap "Allow".

## 2. API and MCP endpoint

- **Endpoint URL**: `https://vzvxaznjmvxukqqkdrrx.supabase.co/functions/v1/muse-schedule-api`
- **Auth header**: `Authorization: Bearer <oauth_access_token>`
- **Isolation**: the server only uses the `user_id` that the access token belongs to. Do not send another `user_id`.

### Option A: MCP (Streamable HTTP / JSON-RPC 2.0 POST)
Supported methods: `initialize`, `tools/list`, `tools/call`

Available tools:
1. `upsert_daily_schedule` — write or update the schedule for a date (if that day already has `items`, the user's checked `done` state is kept by `item.id`).
2. `get_daily_schedule` — read the `blocks`, `items` and `busySlots` for a date (defaults to today in Asia/Taipei, so pass the date if the user is in another time zone; see section 4). Call it before writing.

### Option B: REST API
- `GET https://vzvxaznjmvxukqqkdrrx.supabase.co/functions/v1/muse-schedule-api?date=YYYY-MM-DD&timezone=America/New_York`: read the day's schedule, including `busySlots` (`timezone` is optional)
- `POST https://vzvxaznjmvxukqqkdrrx.supabase.co/functions/v1/muse-schedule-api` or `PUT https://vzvxaznjmvxukqqkdrrx.supabase.co/functions/v1/muse-schedule-api`: write the day's schedule (JSON body takes the same parameters as `upsert_daily_schedule`)

## 3. Fixed JSON contract (follow it strictly, or the request is rejected)

Write titles and notes in the user's language, and use the user's own time zone.

```json
{
  "schemaVersion": 1,
  "date": "2026-12-11",
  "timezone": "America/New_York",
  "title": "Today",
  "blocks": [
    {
      "id": "2026-12-11-0830-breakfast",
      "start": "08:30",
      "end": "09:00",
      "title": "Breakfast and the news",
      "category": "meal",
      "note": "Read the news first",
      "icon": "cup.and.saucer.fill",
      "color": "orange"
    }
  ],
  "items": [
    {
      "id": "todo-2026-12-11-01",
      "title": "Reply to the client proposal",
      "category": "work",
      "priority": "high",
      "done": false,
      "note": ""
    }
  ]
}
```

### Field rules and allowed values
- `schemaVersion`: must be `1`
- `date`: `YYYY-MM-DD` (must be a real calendar date)
- `timezone`: a valid IANA time zone name (for example `America/New_York`)
- `blocks`: non-empty array (up to 60 blocks). Each needs a unique `id` and `start`/`end` (24-hour `HH:mm`, with `end > start`), and blocks must not overlap (except two blocks whose ids start with `cal-`; see section 4)
  - `blocks[].category` must be one of: `free`, `meal`, `study`, `work`, `exercise`, `entertainment`, `rest`, `sleep`, `other`
  - `blocks[].color` must be one of: `blue`, `green`, `orange`, `purple`, `pink`, `red`, `gray`, `teal`, `indigo`, `yellow`
  - `blocks[].icon`: an SF Symbol name
  - `blocks[].note`: a string (may be `""`)
- `items`: array (may be `[]`, up to 100 items). Each needs a unique `id`
  - `items[].category` must be **only** one of: `work`, `study`, `other` (block categories such as `meal` or `exercise` are not allowed)
  - `items[].priority` must be one of: `high`, `medium`, `low`
  - `items[].done`: boolean (`false` / `true`)
  - `items[].note`: a string (may be `""`)
- **Limits**: payload up to `64 KB`; up to `20` writes per account per minute.

## 4. Apple Calendar events (busySlots)

When the user shares Apple Calendar in the app, reading the schedule also returns `busySlots`: events still ahead today and tomorrow. Each has an `id` (starting with `cal-`), `title`, `start`/`end` (`HH:mm` in the `timezone` you pass, or else the schedule's time zone) and `startsAt`/`endsAt` (ISO 8601). Without sharing there are no events.

- Read the day's schedule before writing, and don't place other blocks over `busySlots`.
- You may add any `busySlot` to the schedule as a block, with its `id` as the block `id`. Write the block's `title`, `note`, `category`, `icon` and `color` as you like, for example a clearer title or what to prepare; this changes DayFlow only, never Apple Calendar. Its `start`/`end` always come from the calendar: any you send is replaced with the calendar's.
- Keep that `id` when you rewrite the schedule, and never invent an `id` starting with `cal-`.
- Events may overlap each other. Treat the whole overlapping span as busy, never drop or move one yourself, and tell the user which ones clash so they can choose.
- Blocks may not overlap, except two `cal-` blocks with each other; otherwise the whole schedule is rejected.
