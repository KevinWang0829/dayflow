# 從早到晚（DayFlow）Muse 連接說明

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
2. `get_daily_schedule` — 讀取指定日期（預設今天 Asia/Taipei）的 `blocks` 與 `items`。

### 方式 B：REST API
- `GET https://vzvxaznjmvxukqqkdrrx.supabase.co/functions/v1/muse-schedule-api?date=YYYY-MM-DD`：讀取當日時程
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
- `blocks`：非空陣列（最多 60 段），每段需有不重複 `id`、`start`/`end`（24 小時制 `HH:mm`，且 `end > start`）、互不重疊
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
