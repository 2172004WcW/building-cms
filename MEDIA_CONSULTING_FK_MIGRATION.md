# Migration Guide: Media Consulting Foreign Keys

## Tổng quan thay đổi

Đã cập nhật các bảng Media Consulting để có liên kết rõ ràng với các bảng khác trong hệ thống thông qua Foreign Keys.

## Thay đổi Database Schema

### 1. Bảng News
**Trước:**
- `author NVARCHAR(255)` - Tên tác giả dạng text

**Sau:**
- `authorId BIGINT NULL` - FK → `Users(Id)` - Người tạo tin tức
- `buildingId INT NULL` - FK → `Buildings(Id)` - Tin tức có thể gắn với tòa nhà cụ thể

**Foreign Keys:**
- `FK_News_Users` → `Users(Id) ON DELETE SET NULL`
- `FK_News_Buildings` → `Buildings(Id) ON DELETE SET NULL`

### 2. Bảng Posts
**Trước:**
- `senderName NVARCHAR(255)` - Tên người gửi dạng text

**Sau:**
- `senderId INT NULL` - FK → `Customers(Id)` - Cư dân gửi bài viết
- `apartmentId INT NULL` - FK → `Apartments(Id)` - Bài viết từ căn hộ nào

**Foreign Keys:**
- `FK_Posts_Customers` → `Customers(Id) ON DELETE SET NULL`
- `FK_Posts_Apartments` → `Apartments(Id) ON DELETE SET NULL`

### 3. Bảng Comments
**Trước:**
- `creator NVARCHAR(255)` - Tên người tạo dạng text

**Sau:**
- `creatorId INT NULL` - FK → `Customers(Id)` - Cư dân gửi góp ý
- `apartmentId INT NULL` - FK → `Apartments(Id)` - Góp ý từ căn hộ nào

**Foreign Keys:**
- `FK_Comments_Customers` → `Customers(Id) ON DELETE SET NULL`
- `FK_Comments_Apartments` → `Apartments(Id) ON DELETE SET NULL`

### 4. Bảng Notifications
**Trước:**
- `sender NVARCHAR(255)` - Tên người gửi dạng text

**Sau:**
- `senderId BIGINT NULL` - FK → `Users(Id)` - Người gửi thông báo
- `buildingId INT NULL` - FK → `Buildings(Id)` - Thông báo có thể gắn với tòa nhà cụ thể
- `editedToId INT NULL` - FK → `Notifications(Id)` - Thông báo được chỉnh sửa từ thông báo nào (đã có sẵn)

**Foreign Keys:**
- `FK_Notifications_Users` → `Users(Id) ON DELETE SET NULL`
- `FK_Notifications_Buildings` → `Buildings(Id) ON DELETE SET NULL`
- `FK_Notifications_EditedTo` → `Notifications(Id) ON DELETE NO ACTION` (đã có sẵn)

### 5. Bảng Votes
**Trước:**
- `CreatedBy NVARCHAR(255)` - Tên người tạo dạng text

**Sau:**
- `CreatedById BIGINT NULL` - FK → `Users(Id)` - Người tạo biểu quyết
- `buildingId INT NULL` - FK → `Buildings(Id)` - Biểu quyết có thể gắn với tòa nhà cụ thể

**Foreign Keys:**
- `FK_Votes_Users` → `Users(Id) ON DELETE SET NULL`
- `FK_Votes_Buildings` → `Buildings(Id) ON DELETE SET NULL`

### 6. Bảng VoteResults
**Trước:**
- `UserId INT NULL` - Không có FK
- `Resident_id INT NULL` - Không có FK (tên cột không chuẩn)

**Sau:**
- `UserId BIGINT NULL` - FK → `Users(Id)` - Người dùng hệ thống bỏ phiếu
- `ResidentId INT NULL` - FK → `Customers(Id)` - Cư dân bỏ phiếu (đổi tên cột)

**Foreign Keys:**
- `FK_VoteResults_Users` → `Users(Id) ON DELETE SET NULL`
- `FK_VoteResults_Customers` → `Customers(Id) ON DELETE SET NULL`

## Cần cập nhật Backend API (sql-server.js)

### 1. News API

**GET /news** - Cần JOIN với Users và Buildings:
```sql
SELECT 
  n.Id, n.title, n.content, n.category, n.status,
  n.authorId, u.fullName AS authorName,  -- Lấy tên từ Users
  n.buildingId, b.name AS buildingName,  -- Lấy tên từ Buildings
  n.sendDate, n.publishedDate, n.images, n.createdAt, n.updatedAt
FROM dbo.News n
LEFT JOIN dbo.Users u ON n.authorId = u.Id
LEFT JOIN dbo.Buildings b ON n.buildingId = b.Id
ORDER BY n.Id DESC
```

**POST /news** - Thay đổi:
```javascript
// Trước:
const { title, content, category, status, author, ... } = req.body;
.input('author', sql.NVarChar, author || '')

// Sau:
const { title, content, category, status, authorId, buildingId, ... } = req.body;
.input('authorId', sql.BigInt, authorId || null)
.input('buildingId', sql.Int, buildingId || null)
```

**PUT /news/:id** - Tương tự, thay `author` bằng `authorId` và thêm `buildingId`

### 2. Posts API

**GET /posts** - Cần JOIN với Customers và Apartments:
```sql
SELECT 
  p.Id, p.title, p.content, p.topic, p.status,
  p.senderId, c.name AS senderName,  -- Lấy tên từ Customers
  p.apartmentId, a.name AS apartmentName,  -- Lấy tên từ Apartments
  p.imageUrl, p.createdAt, p.updatedAt
FROM dbo.Posts p
LEFT JOIN dbo.Customers c ON p.senderId = c.Id
LEFT JOIN dbo.Apartments a ON p.apartmentId = a.Id
ORDER BY p.Id DESC
```

**POST /posts** - Thay đổi:
```javascript
// Trước:
const { title, content, senderName, ... } = req.body;
.input('senderName', sql.NVarChar, senderName || '')

// Sau:
const { title, content, senderId, apartmentId, ... } = req.body;
.input('senderId', sql.Int, senderId || null)
.input('apartmentId', sql.Int, apartmentId || null)
```

### 3. Comments API

**GET /comments** - Cần JOIN với Customers và Apartments:
```sql
SELECT 
  c.Id, c.title, c.content, c.type, c.status,
  c.creatorId, cust.name AS creatorName,  -- Lấy tên từ Customers
  c.apartmentId, a.name AS apartmentName,  -- Lấy tên từ Apartments
  c.feedbacks, c.isDeletedByAdmin, c.createdAt, c.updatedAt
FROM dbo.Comments c
LEFT JOIN dbo.Customers cust ON c.creatorId = cust.Id
LEFT JOIN dbo.Apartments a ON c.apartmentId = a.Id
ORDER BY c.Id DESC
```

**POST /comments** - Thay đổi:
```javascript
// Trước:
const { title, content, creator, ... } = req.body;
.input('creator', sql.NVarChar, creator || '')

// Sau:
const { title, content, creatorId, apartmentId, ... } = req.body;
.input('creatorId', sql.Int, creatorId || null)
.input('apartmentId', sql.Int, apartmentId || null)
```

### 4. Notifications API

**GET /notifications** - Cần JOIN với Users và Buildings:
```sql
SELECT 
  n.Id, n.title, n.content, n.type,
  n.senderId, u.fullName AS senderName,  -- Lấy tên từ Users
  n.buildingId, b.name AS buildingName,  -- Lấy tên từ Buildings
  n.images, n.sendDate, n.isActive, n.editedToId, n.createdAt, n.updatedAt
FROM dbo.Notifications n
LEFT JOIN dbo.Users u ON n.senderId = u.Id
LEFT JOIN dbo.Buildings b ON n.buildingId = b.Id
ORDER BY n.Id DESC
```

**POST /notifications** - Thay đổi:
```javascript
// Trước:
const { title, content, type, sender, ... } = req.body;
.input('sender', sql.NVarChar, sender || '')

// Sau:
const { title, content, type, senderId, buildingId, ... } = req.body;
.input('senderId', sql.BigInt, senderId || null)
.input('buildingId', sql.Int, buildingId || null)
```

### 5. Votes API

**GET /votes** - Cần JOIN với Users và Buildings:
```sql
SELECT 
  v.Id, v.Title, v.StartDate, v.EndDate,
  v.CreatedById, u.fullName AS CreatedByName,  -- Lấy tên từ Users
  v.buildingId, b.name AS buildingName,  -- Lấy tên từ Buildings
  v.createdAt, v.updatedAt
FROM dbo.Votes v
LEFT JOIN dbo.Users u ON v.CreatedById = u.Id
LEFT JOIN dbo.Buildings b ON v.buildingId = b.Id
ORDER BY v.Id DESC
```

**POST /votes** - Thay đổi:
```javascript
// Trước:
const { Title, StartDate, EndDate, CreatedBy, ... } = req.body;
.input('CreatedBy', sql.NVarChar, CreatedBy || '')

// Sau:
const { Title, StartDate, EndDate, CreatedById, buildingId, ... } = req.body;
.input('CreatedById', sql.BigInt, CreatedById || null)
.input('buildingId', sql.Int, buildingId || null)
```

### 6. VoteResults API

**GET /vote-results** - Cần JOIN với Users, Customers, và Votes:
```sql
SELECT 
  vr.Id, vr.VoteId, vr.choice, vr.createdAt,
  vr.UserId, u.fullName AS userName,  -- Lấy tên từ Users
  vr.ResidentId, c.name AS residentName,  -- Lấy tên từ Customers
  v.Title AS voteTitle  -- Lấy tiêu đề từ Votes
FROM dbo.VoteResults vr
LEFT JOIN dbo.Users u ON vr.UserId = u.Id
LEFT JOIN dbo.Customers c ON vr.ResidentId = c.Id
LEFT JOIN dbo.Votes v ON vr.VoteId = v.Id
ORDER BY vr.createdAt DESC
```

**POST /vote-results** (nếu có) - Thay đổi:
```javascript
// Trước:
const { VoteId, UserId, Resident_id, choice } = req.body;
.input('Resident_id', sql.Int, Resident_id || null)

// Sau:
const { VoteId, UserId, ResidentId, choice } = req.body;
.input('UserId', sql.BigInt, UserId || null)
.input('ResidentId', sql.Int, ResidentId || null)
```

## Cần cập nhật Frontend

### 1. Form Components

**NewsForm.jsx / NewsUpdateForm.jsx:**
- Thay `author` (text input) → `authorId` (dropdown select Users)
- Thêm `buildingId` (dropdown select Buildings, optional)

**PostForm.jsx:**
- Thay `senderName` (text input) → `senderId` (dropdown select Customers)
- Thêm `apartmentId` (dropdown select Apartments, optional)

**CommentList.jsx / CommentDetails.jsx:**
- Hiển thị `creatorName` từ JOIN thay vì `creator`
- Hiển thị `apartmentName` từ JOIN

**NotificationForm.jsx / NotificationUpdateForm.jsx:**
- Thay `sender` (text input) → `senderId` (dropdown select Users)
- Thêm `buildingId` (dropdown select Buildings, optional)

**VoteForm.jsx:**
- Thay `CreatedBy` (text input) → `CreatedById` (dropdown select Users, hoặc tự động lấy từ current user)
- Thêm `buildingId` (dropdown select Buildings, optional)

**VoteResults.jsx:**
- Hiển thị `userName` và `residentName` từ JOIN
- Đổi `Resident_id` → `ResidentId` trong API calls

### 2. List Components

Tất cả các List components cần cập nhật để hiển thị thông tin từ JOIN:
- `NewsList.jsx`: Hiển thị `authorName` và `buildingName`
- `PostList.jsx`: Hiển thị `senderName` và `apartmentName`
- `CommentList.jsx`: Hiển thị `creatorName` và `apartmentName`
- `NotificationList.jsx`: Hiển thị `senderName` và `buildingName`
- `VoteList.jsx`: Hiển thị `CreatedByName` và `buildingName`

## Migration Script cho Database hiện tại

Nếu database đã có dữ liệu, cần chạy script migration:

```sql
-- 1. Thêm các cột mới
ALTER TABLE dbo.News ADD authorId BIGINT NULL, buildingId INT NULL;
ALTER TABLE dbo.Posts ADD senderId INT NULL, apartmentId INT NULL;
ALTER TABLE dbo.Comments ADD creatorId INT NULL, apartmentId INT NULL;
ALTER TABLE dbo.Notifications ADD senderId BIGINT NULL, buildingId INT NULL;
ALTER TABLE dbo.Votes ADD CreatedById BIGINT NULL, buildingId INT NULL;
ALTER TABLE dbo.VoteResults ADD ResidentId INT NULL;

-- 2. Migrate dữ liệu (nếu có)
-- Cần map tên người dùng sang ID (thủ công hoặc script)
-- Ví dụ: UPDATE dbo.News SET authorId = 6 WHERE author = 'Trần Thị Trinh';

-- 3. Xóa các cột cũ
ALTER TABLE dbo.News DROP COLUMN author;
ALTER TABLE dbo.Posts DROP COLUMN senderName;
ALTER TABLE dbo.Comments DROP COLUMN creator;
ALTER TABLE dbo.Notifications DROP COLUMN sender;
ALTER TABLE dbo.Votes DROP COLUMN CreatedBy;
ALTER TABLE dbo.VoteResults DROP COLUMN Resident_id;

-- 4. Thêm Foreign Keys
ALTER TABLE dbo.News ADD CONSTRAINT FK_News_Users FOREIGN KEY (authorId) REFERENCES dbo.Users(Id) ON DELETE SET NULL;
ALTER TABLE dbo.News ADD CONSTRAINT FK_News_Buildings FOREIGN KEY (buildingId) REFERENCES dbo.Buildings(Id) ON DELETE SET NULL;
-- ... (tương tự cho các bảng khác)
```

## Lưu ý quan trọng

1. **Backward Compatibility**: Nếu muốn giữ tương thích ngược, có thể giữ cả 2 trường (cũ và mới) trong một thời gian, sau đó xóa trường cũ.

2. **Data Migration**: Nếu database đã có dữ liệu, cần script migration để map tên người dùng sang ID.

3. **Frontend Forms**: Cần cập nhật tất cả forms để sử dụng dropdown select thay vì text input.

4. **API Response**: Cần đảm bảo API response vẫn trả về tên người dùng (từ JOIN) để frontend không bị ảnh hưởng.

5. **Testing**: Cần test kỹ tất cả các chức năng CRUD sau khi cập nhật.

## Checklist

- [x] Cập nhật Database Schema (QUANLYTHUCHI.txt)
- [x] Cập nhật Seed Data
- [ ] Cập nhật Backend API (sql-server.js)
- [ ] Cập nhật Frontend Forms
- [ ] Cập nhật Frontend List Components
- [ ] Test tất cả chức năng CRUD
- [ ] Tạo Migration Script (nếu database đã có dữ liệu)

