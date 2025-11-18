// Lightweight SQL-backed API server (Express + mssql)
const express = require('express');
const cors = require('cors');
const { sql, poolPromise } = require('./db-config');


async function syncAndTaxInvoiceItems(pool, invoiceId) {
  try {
    console.log(`[Sync 1:N] Bắt đầu đồng bộ thuế cho Hóa đơn ID: ${invoiceId}...`);

    // 1. Lấy thông tin chính của Hóa đơn (để gán vào Giao dịch)
    const invoiceRes = await pool.request()
      .input('id', sql.Int, invoiceId)
      .query(`
        SELECT customerId, apartmentId, paidDate, status 
        FROM dbo.Invoices 
        WHERE Id = @id
      `);
    
    if (!invoiceRes.recordset.length) {
      console.error(`Không tìm thấy Hóa đơn ID: ${invoiceId}`);
      return;
    }
    const invoice = invoiceRes.recordset[0];

    // 2. Lấy TẤT CẢ các mục con (invoice items) của hóa đơn này
    const itemsRes = await pool.request()
      .input('id', sql.Int, invoiceId)
      .query(`
        SELECT categoryId, amount, description 
        FROM dbo.InvoiceItems 
        WHERE invoiceId = @id AND categoryId IS NOT NULL
      `);
    
    // 3. Xóa các Giao dịch và Thuế cũ liên quan đến hóa đơn này để đồng bộ lại
    //    (Database CASCADEs sẽ tự động xóa TransactionTaxes)
    await pool.request()
      .input('id', sql.Int, invoiceId)
      .query(`DELETE FROM dbo.Transactions WHERE invoiceId = @id`);

    // CHỈ TẠO GIAO DỊCH KHI HÓA ĐƠN ĐÃ THANH TOÁN
    // Nếu hóa đơn chỉ là 'pending' (chờ) hoặc 'overdue' (quá hạn)
    // chúng ta không nên tạo giao dịch (giao dịch = dòng tiền đã chạy)
    if (invoice.status !== 'paid' && invoice.status !== 'partial') {
        console.log(`Hóa đơn ${invoiceId} chưa thanh toán (status: ${invoice.status}). Không tạo giao dịch.`);
        return; 
    }

    // 4. Lặp qua các mục con (1:N) và tạo Giao dịch + gọi Tax Engine
    for (const item of itemsRes.recordset) {
      // 4a. Tạo Giao dịch
      const transRes = await pool.request()
        .input('amount', sql.Decimal(18, 2), item.amount)
        .input('date', sql.Date, invoice.paidDate || new Date()) // Dùng ngày thanh toán, nếu không có thì dùng hôm nay
        .input('categoryId', sql.Int, item.categoryId)
        .input('description', sql.NVarChar, item.description)
        .input('type', sql.NVarChar, 'income')
        .input('invoiceId', sql.Int, invoiceId)
        .input('customerId', sql.Int, invoice.customerId)
        .input('apartmentId', sql.Int, invoice.apartmentId)
        .input('status', sql.NVarChar, 'paid')
        .query(`
          INSERT INTO dbo.Transactions (amount, [date], categoryId, description, [type], invoiceId, customerId, apartmentId, status)
OUTPUT INSERTED.Id
          VALUES (@amount, @date, @categoryId, @description, @type, @invoiceId, @customerId, @apartmentId, @status);
        `);
      
      const newTransactionId = transRes.recordset[0].Id;

      // 4b. TỰ ĐỘNG GỌI "BỘ NÃO THUẾ"
      if (newTransactionId) {
        console.log(`Gọi Tax Engine cho Giao dịch ID: ${newTransactionId}`);
        await pool.request()
          .input('TransactionID', sql.Int, newTransactionId)
          .execute('dbo.sp_CalculateTaxesForTransaction');
      }
    }
    console.log(`Hoàn tất đồng bộ ${itemsRes.recordset.length} mục cho Hóa đơn ID: ${invoiceId}.`);

  } catch (err) {
    console.error(`Lỗi nghiêm trọng khi đồng bộ Hóa đơn ID ${invoiceId}:`, err);
  }
}

/**
 * (Hàm lõi 3) Lấy báo cáo VAT
 * @param {object} pool - Đối tượng poolPromise đã kết nối.
 * @param {object} sql - Đối tượng 'mssql'.
 * @param {number} month - Tháng (1-12)
 * @param {number} year - Năm
 * @returns {Promise<object>} - Báo cáo VAT (Input, Output, Net)
 */
async function getVatReport(pool, sql, month, year) {
    console.log(`[TaxEngine] Lấy báo cáo VAT cho ${month}/${year}`);
    
    // Chỉ lấy 2 TaxTypeID chính: 1 (VAT_OUTPUT) và 2 (VAT_INPUT)
    // (Bỏ qua các loại thuế khoán)
    
    const reportRequest = pool.request();
    const result = await reportRequest
        .input('Month', sql.Int, month)
        .input('Year', sql.Int, year)
        .input('VatOutputID', sql.Int, 1) // Giả định ID 1 = VAT_OUTPUT
        .input('VatInputID', sql.Int, 2)  // Giả định ID 2 = VAT_INPUT
        .query(`
            SELECT 
                -- 1. Tính tổng ĐẦU RA (OUTPUT)
                (SELECT ISNULL(SUM(tt.TaxAmount), 0)
                 FROM dbo.TransactionTaxes tt
                 JOIN dbo.Transactions t ON tt.TransactionID = t.Id
                 WHERE tt.TaxTypeID = @VatOutputID 
                   AND tt.TaxDirection = 'OUTPUT'
                   AND MONTH(t.[date]) = @Month 
                   AND YEAR(t.[date]) = @Year
                ) AS TotalOutputVAT,
                
                -- 2. Tính tổng ĐẦU VÀO (INPUT)
                (SELECT ISNULL(SUM(tt.TaxAmount), 0)
                 FROM dbo.TransactionTaxes tt
                 JOIN dbo.Transactions t ON tt.TransactionID = t.Id
                 WHERE tt.TaxTypeID = @VatInputID
                   AND tt.TaxDirection = 'INPUT'
                   AND MONTH(t.[date]) = @Month 
                   AND YEAR(t.[date]) = @Year
                ) AS TotalInputVAT
        `);

    const report = result.recordset[0];
    const totalOutputVAT = parseFloat(report.TotalOutputVAT);
    const totalInputVAT = parseFloat(report.TotalInputVAT);
    const netVATPayable = totalOutputVAT - totalInputVAT; // (Output - Input)

    return {
        month: month,
        year: year,
        totalOutputVAT: totalOutputVAT,
        totalInputVAT: totalInputVAT,
        netVATPayable: netVATPayable
    };
}

/**
 * (Hàm lõi 4) Lấy danh sách các quy tắc thuế
 * @param {object} pool - Đối tượng poolPromise đã kết nối.
 * @param {object} sql - Đối tượng 'mssql'.
 * @returns {Promise<array>} - Danh sách quy tắc
 */
async function getTaxRules(pool, sql) {
    console.log(`[TaxEngine] Lấy danh sách quy tắc thuế (Rules)`);
    
    const request = pool.request();
    const result = await request.query(`
        SELECT 
            r.Id, r.Name, r.CategoryID, r.TaxTypeID, r.IsExempt, 
            r.RateOverride, r.StartDate, r.EndDate, r.Priority,
            c.Name AS CategoryName,
            t.Name AS TaxTypeName, t.Code AS TaxTypeCode,
            t.DefaultRate, t.DefaultDirection
        FROM dbo.TaxRules r
        LEFT JOIN dbo.Categories c ON r.CategoryID = c.Id
        LEFT JOIN dbo.TaxTypes t ON r.TaxTypeID = t.Id
        ORDER BY r.Priority ASC, c.Name ASC
    `);
    
    return result.recordset;
}

// ===== KẾT THÚC TAX ENGINE LOGIC =====

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health/db', async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query('SELECT DB_NAME() AS db');
    return res.json({ ok: true, db: result.recordset?.[0]?.db });
  } catch (err) {
    console.error('[health/db] error:', err);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Auth (basic; register + login + me)
app.post('/auth/register', async (req, res) => {
  try {
    console.log('[auth/register] Request body:', req.body);
    const { fullName, email, password, role } = req.body || {};
    
    if (!email || !password) {
      console.log('[auth/register] Missing email or password');
      return res.status(400).json({ message: 'Thiếu email hoặc mật khẩu' });
    }
    
    const pool = await poolPromise;
    
    // Check if email already exists
    const exists = await pool.request()
      .input('email', sql.NVarChar, email)
      .query('SELECT TOP 1 Id FROM dbo.Users WHERE email = @email');
    
    if (exists.recordset.length > 0) {
      console.log('[auth/register] Email already exists:', email);
      return res.status(409).json({ message: 'Email đã tồn tại' });
    }
    
    // Generate token
    const token = `fake-jwt-token-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    // Insert new user
    const insert = await pool.request()
      .input('fullName', sql.NVarChar, fullName || null)
      .input('email', sql.NVarChar, email)
      .input('password', sql.NVarChar, password)
      .input('role', sql.NVarChar, role || 'manager')
      .input('token', sql.NVarChar, token)
      .query(`INSERT INTO dbo.Users (fullName, email, password, role, token)
              OUTPUT INSERTED.Id, INSERTED.fullName, INSERTED.email, INSERTED.role, INSERTED.token
              VALUES (@fullName, @email, @password, @role, @token)`);
    
    if (insert.recordset.length === 0) {
      console.log('[auth/register] Insert failed - no record returned');
      return res.status(500).json({ message: 'Lỗi tạo tài khoản' });
    }
    
    const newUser = insert.recordset[0];
    console.log('[auth/register] User created successfully:', newUser);
    
    return res.status(201).json(newUser);
  } catch (err) {
    console.error('[auth/register] SQL Error:', err);
    console.error('[auth/register] Error details:', {
      message: err.message,
      code: err.code,
      number: err.number
    });
    return res.status(500).json({ message: 'Lỗi đăng ký: ' + err.message });
  }
});

app.post('/auth/login', async (req, res) => {
  try {
    console.log('[auth/login] Request body:', req.body);
    const { email, password } = req.body || {};
    
    if (!email || !password) {
      console.log('[auth/login] Missing email or password');
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ thông tin' });
    }
    
    const pool = await poolPromise;
    
    // Find user by email and password
    const result = await pool.request()
      .input('email', sql.NVarChar, email)
      .input('password', sql.NVarChar, password)
      .query('SELECT TOP 1 Id, fullName, email, role, token FROM dbo.Users WHERE email = @email AND password = @password');
    
    if (result.recordset.length === 0) {
      console.log('[auth/login] Invalid credentials for email:', email);
      return res.status(401).json({ message: 'Email hoặc mật khẩu không đúng' });
    }
    
    let user = result.recordset[0];
    console.log('[auth/login] User found:', { id: user.Id, email: user.email, role: user.role });
    
    // Generate new token if user doesn't have one
    if (!user.token) {
      const newToken = `fake-jwt-token-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      await pool.request()
        .input('token', sql.NVarChar, newToken)
        .input('id', sql.BigInt, user.Id)
        .query('UPDATE dbo.Users SET token = @token WHERE Id = @id');
      user.token = newToken;
      console.log('[auth/login] Generated new token for user');
    }
    
    console.log('[auth/login] Login successful, returning user data');
    return res.json(user);
  } catch (err) {
    console.error('[auth/login] SQL Error:', err);
    console.error('[auth/login] Error details:', {
      message: err.message,
      code: err.code,
      number: err.number
    });
    return res.status(500).json({ message: 'Lỗi đăng nhập: ' + err.message });
  }
});

app.get('/auth/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
    if (!token) return res.status(401).json({ message: 'Unauthorized - No token' });
    const pool = await poolPromise;
    const result = await pool.request()
      .input('token', sql.NVarChar, token)
      .query('SELECT TOP 1 Id, fullName, email, role FROM dbo.Users WHERE token = @token');
    if (!result.recordset.length) return res.status(401).json({ message: 'Unauthorized' });
    return res.json(result.recordset[0]);
  } catch (err) {
    console.error('[auth/me] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy thông tin người dùng' });
  }
});

// Helper to run a simple SELECT * with optional order
// ⚠️ Duplicated logic note: prefer explicit field aliasing over this generic helper
// to keep API contracts stable. Retained only for a few legacy endpoints.
async function simpleList(res, table, orderBy) {
  try {
    const pool = await poolPromise;
    const query = `SELECT * FROM ${table} ${orderBy ? 'ORDER BY ' + orderBy : ''}`;
    const result = await pool.request().query(query);
    return res.json(result.recordset);
  } catch (err) {
    console.error(`[GET ${table}] error:`, err);
    return res.status(500).json({ message: `Lỗi lấy dữ liệu ${table}` });
  }
}

// Core lists
// Dashboard aggregates
app.get('/dashboard', async (req, res) => {
  try {
    const pool = await poolPromise;
    const [residents, apartments, income, expense] = await Promise.all([
      pool.request().query('SELECT COUNT(1) AS total FROM dbo.Customers'),
      pool.request().query('SELECT COUNT(1) AS total FROM dbo.Apartments'),
      pool.request().query("SELECT ISNULL(SUM(CASE WHEN [type]='income' THEN amount END),0) AS total FROM dbo.Transactions"),
      pool.request().query("SELECT ISNULL(SUM(CASE WHEN [type]='expense' THEN amount END),0) AS total FROM dbo.Transactions"),
    ]);
    return res.json({
      totalResidents: Number(residents.recordset[0].total || 0),
      totalApartments: Number(apartments.recordset[0].total || 0),
      totalRevenue: Number(income.recordset[0].total || 0),
      totalExpense: Number(expense.recordset[0].total || 0)
    });
  } catch (err) {
    console.error('[GET /dashboard] error:', err);
    return res.status(500).json({ message: 'Lỗi tải bảng điều khiển' });
  }
});

// Categories CRUD with aliases matching UI
app.get('/categories', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT CAST(Id AS INT) AS id, ISNULL(name,'') AS name, ISNULL([type],'') AS type, ISNULL([description],'') AS description
      FROM dbo.Categories ORDER BY Id ASC`);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET categories] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách danh mục' });
  }
});

app.post('/categories', async (req, res) => {
  try {
    const pool = await poolPromise;
    const { name, type, description } = req.body || {};

    if (!name || String(name).trim() === '') {
      return res.status(400).json({ success: false, message: 'Tên danh mục là bắt buộc' });
    }

    // Thử nhiều lần để tránh race condition khi nhiều request cùng tạo cùng lúc
    const maxAttempts = 5;
    let inserted = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const nextIdRs = await pool.request().query('SELECT ISNULL(MAX(Id),0)+1 AS nextId FROM dbo.Categories');
      const nextId = nextIdRs.recordset?.[0]?.nextId || 1;

      try {
        const rs = await pool.request()
          .input('Id', sql.Int, nextId)
          .input('name', sql.NVarChar(200), String(name).trim())
          .input('type', sql.NVarChar(50), type ? String(type).trim() : null)
          .input('description', sql.NVarChar(1000), description ? String(description) : null)
          .query(`
            INSERT INTO dbo.Categories (Id, name, type, description)
            OUTPUT INSERTED.Id, INSERTED.name, INSERTED.type, INSERTED.description
            VALUES (@Id, @name, @type, @description)
          `);

        inserted = rs.recordset?.[0] || null;
        break; // thành công
      } catch (err) {
        // Nếu là lỗi duplicate key do race, thử lại; else ném lỗi
        if (err && (err.number === 2627 || err.number === 2601)) {
          continue;
        }
        throw err;
      }
    }

    if (!inserted) {
      return res.status(500).json({ success: false, message: 'Không thể tạo danh mục do xung đột Id. Vui lòng thử lại.' });
    }

    return res.status(201).json({ success: true, category: inserted });
  } catch (err) {
    console.error('[POST /categories] error:', err);
    return res.status(500).json({ success: false, message: 'Lỗi tạo danh mục', error: err.message });
  }
});

app.put('/categories/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { name, type, description } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('name', sql.NVarChar, name)
      .input('type', sql.NVarChar, type)
      .input('description', sql.NVarChar, description)
      .query(`UPDATE dbo.Categories SET name=@name, [type]=@type, [description]=@description
              OUTPUT INSERTED.Id, INSERTED.name, INSERTED.[type], INSERTED.[description]
              WHERE Id=@id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy danh mục' });
    const row = rs.recordset[0];
    return res.json({ id: row.Id, name: row.name, type: row.type, description: row.description });
  } catch (err) {
    console.error('[PUT categories/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật danh mục' });
  }
});

app.delete('/categories/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Categories WHERE Id=@id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE categories/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa danh mục' });
  }
});
// Customers with explicit field aliases expected by frontend
app.get('/customers', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(Id AS INT) AS id,
        ISNULL(name, '') AS name,
        ISNULL(email, '') AS email,
        ISNULL(phone, '') AS phone,
        ISNULL(address, '') AS address
      FROM dbo.Customers
      ORDER BY Id ASC
    `);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET customers] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách cư dân' });
  }
});

// Buildings with aliases used in UI
app.get('/buildings', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(Id AS INT) AS id,
        ISNULL(name, '') AS name,
        ISNULL(floors, 0) AS floors
      FROM dbo.Buildings
      ORDER BY Id ASC
    `);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET buildings] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách tòa nhà' });
  }
});
app.get('/apartments', async (req, res) => {
  const customerId = req.query.customerId;
  try {
    const pool = await poolPromise;
    if (customerId) {
      const result = await pool.request()
        .input('customerId', sql.Int, parseInt(customerId, 10))
        .query(`
          SELECT 
            CAST(Id AS INT) AS id,
            ISNULL(name, '') AS name,
            CAST(ISNULL(floor, 0) AS INT) AS floor,
            CAST(ISNULL(buildingId, 0) AS INT) AS buildingId,
            CAST(ISNULL(area, 0) AS INT) AS area,
            CAST(ISNULL(rooms, 0) AS INT) AS rooms,
            CAST(customerId AS INT) AS customerId
          FROM dbo.Apartments
          WHERE customerId = @customerId
          ORDER BY Id ASC`);
      return res.json(result.recordset);
    }
    const result = await pool.request().query(`
      SELECT 
        CAST(Id AS INT) AS id,
        ISNULL(name, '') AS name,
        CAST(ISNULL(floor, 0) AS INT) AS floor,
        CAST(ISNULL(buildingId, 0) AS INT) AS buildingId,
        CAST(ISNULL(area, 0) AS INT) AS area,
        CAST(ISNULL(rooms, 0) AS INT) AS rooms,
        CAST(customerId AS INT) AS customerId
      FROM dbo.Apartments
      ORDER BY Id ASC`);
    return res.json(result.recordset);
  } catch (err) {
    console.error('[GET apartments] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách căn hộ' });
  }
});

// Joined view for apartments (optional, for readable names)
app.get('/apartments/view', async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT 
        a.Id AS id,
        a.name,
        a.floor,
        a.buildingId,
        a.area,
        a.rooms,
        a.customerId,
        b.name AS buildingName,
        ISNULL(c.name, ISNULL(c.fullName, '')) AS residentName
      FROM dbo.Apartments a
      LEFT JOIN dbo.Buildings b ON a.buildingId = b.Id
      LEFT JOIN dbo.Customers c ON a.customerId = c.Id
      ORDER BY a.Id ASC`);
    return res.json(result.recordset);
  } catch (err) {
    console.error('[GET apartments/view] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách căn hộ (view)' });
  }
});

// Transactions CRUD with aliases
app.get('/transactions', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT CAST(Id AS INT) AS id,
             CONVERT(varchar(10), [date], 23) AS [date],
             CAST(amount AS float) AS amount,
             ISNULL([type],'') AS [type],
             ISNULL([description],'') AS [description],
             CAST(categoryId AS INT) AS categoryId,
             CAST(invoiceId AS INT) AS invoiceId
      FROM dbo.Transactions
      ORDER BY Id DESC`);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET transactions] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách giao dịch' });
  }
});

app.post('/transactions', async (req, res) => {
  try {
    const { date, amount, type, description, categoryId, invoiceId } = req.body || {};
    const pool = await poolPromise;

    const ins = await pool.request()
      .input('date', sql.Date, date)
      .input('amount', sql.Float, amount ? parseFloat(amount) : 0)
      .input('type', sql.NVarChar, type)
      .input('description', sql.NVarChar, description)
      .input('categoryId', sql.Int, categoryId || null)
      .input('invoiceId', sql.Int, invoiceId || null)
      .query(`
        /*  Xóa "Id" khỏi danh sách cột INSERT */
        INSERT INTO dbo.Transactions ([date], amount, [type], [description], categoryId, invoiceId, status)
        OUTPUT INSERTED.Id, CONVERT(varchar(10), INSERTED.[date], 23) AS [date], INSERTED.amount, INSERTED.[type], INSERTED.[description], INSERTED.categoryId, INSERTED.invoiceId
        /*  Xóa "@Id" khỏi danh sách VALUES */
        VALUES (@date, @amount, @type, @description, @categoryId, @invoiceId, 'paid')
      `);

    const newTransaction = ins.recordset[0];
    const newTransactionId = newTransaction.Id;
    if (newTransactionId && newTransaction.categoryId) {
        console.log(` Giao dịch thủ công ${newTransactionId} được tạo. Đang gọi Tax Engine...`);
        await pool.request()
            .input('TransactionID', sql.Int, newTransactionId)
            .execute('dbo.sp_CalculateTaxesForTransaction');
        console.log(`Hoàn tất tính thuế cho ${newTransactionId}.`);
    }

    return res.status(201).json(newTransaction);

  } catch (err) {
    console.error('[POST transactions] error:', err);
    return res.status(500).json({ message: 'Lỗi thêm giao dịch' });
  }
});

app.put('/transactions/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { date, amount, type, description, categoryId, invoiceId } = req.body || {};
    const pool = await poolPromise;
    
    // 1. Cập nhật giao dịch
    const up = await pool.request()
      .input('id', sql.Int, id)
      .input('date', sql.Date, date)
      .input('amount', sql.Float, amount ? parseFloat(amount) : 0)
      .input('type', sql.NVarChar, type)
      .input('description', sql.NVarChar, description)
      .input('categoryId', sql.Int, categoryId || null)
      .input('invoiceId', sql.Int, invoiceId || null)
.query(`UPDATE dbo.Transactions SET [date]=@date, amount=@amount, [type]=@type, [description]=@description, categoryId=@categoryId, invoiceId=@invoiceId
              OUTPUT INSERTED.Id, CONVERT(varchar(10), INSERTED.[date], 23) AS [date], INSERTED.amount, INSERTED.[type], INSERTED.[description], INSERTED.categoryId, INSERTED.invoiceId
              WHERE Id=@id`);

    if (!up.recordset.length) return res.status(404).json({ message: 'Không tìm thấy giao dịch' });

    const updatedTransaction = up.recordset[0];

    // 2. [LUỒNG TỰ ĐỘNG 2] Kích hoạt "bộ não" thuế để TÍNH TOÁN LẠI
    //    SP này rất thông minh: nó sẽ xóa thuế cũ và tính lại từ đầu.
    //    Nếu bạn xóa categoryId (thành null), nó sẽ xóa hết thuế cũ.
    console.log(`[Sync 2] Giao dịch thủ công ${id} được cập nhật. Đang TÁI TÍNH TOÁN thuế...`);
    await pool.request()
        .input('TransactionID', sql.Int, id) // Dùng 'id' từ params
        .execute('dbo.sp_CalculateTaxesForTransaction');
    console.log(`[Sync 2] Hoàn tất tái tính thuế cho ${id}.`);

    return res.json(updatedTransaction);

  } catch (err) {
    console.error('[PUT transactions/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật giao dịch' });
  }
});

app.delete('/transactions/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Transactions WHERE Id=@id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE transactions/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa giao dịch' });
  }
});

// Transaction view with joins
app.get('/transactions/view', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT t.Id AS id,
             CONVERT(varchar(10), t.[date], 23) AS [date],
             t.amount,
             t.[type],
             t.[description],
             t.categoryId,
             c.name AS categoryName,
             t.invoiceId,
             i.invoiceNumber
      FROM dbo.Transactions t
      LEFT JOIN dbo.Categories c ON t.categoryId = c.Id
      LEFT JOIN dbo.Invoices i ON t.invoiceId = i.Id
      ORDER BY t.Id DESC`);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET transactions/view] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách giao dịch (view)' });
  }
});

// Get transaction taxes (thuế của một giao dịch)
app.get('/transactions/:id/taxes', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ message: 'Invalid transaction id' });
    }

    const pool = await poolPromise;
    const result = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT 
          tt.Id,
          tt.TransactionID,
          tt.TaxTypeID,
          tt.BaseAmount,
          tt.AppliedRate,
          tt.TaxAmount,
          tt.TaxDirection,
          taxType.Code AS TaxTypeCode,
          taxType.Name AS TaxTypeName
        FROM dbo.TransactionTaxes tt
        JOIN dbo.TaxTypes taxType ON tt.TaxTypeID = taxType.Id
        WHERE tt.TransactionID = @id
        ORDER BY tt.TaxDirection DESC, taxType.Code ASC
      `);

    return res.json(result.recordset);
  } catch (err) {
    console.error('[GET /transactions/:id/taxes] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy thông tin thuế', error: err.message });
  }
});

// Get transactions with tax summary (tổng thuế của mỗi giao dịch)
app.get('/transactions/with-taxes', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        t.Id AS id,
        CONVERT(varchar(10), t.[date], 23) AS [date],
        CAST(t.amount AS float) AS amount,
        ISNULL(t.[type],'') AS [type],
        ISNULL(t.[description],'') AS [description],
        CAST(t.categoryId AS INT) AS categoryId,
        CAST(t.invoiceId AS INT) AS invoiceId,
        ISNULL(SUM(tt.TaxAmount), 0) AS totalTaxAmount,
        COUNT(tt.Id) AS taxCount
      FROM dbo.Transactions t
      LEFT JOIN dbo.TransactionTaxes tt ON t.Id = tt.TransactionID
      GROUP BY t.Id, t.[date], t.amount, t.[type], t.[description], t.categoryId, t.invoiceId
      ORDER BY t.Id DESC`);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET transactions/with-taxes] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách giao dịch kèm thuế' });
  }
});

// ===== Invoice Routes =====

// Get all invoices with joined customer and apartment details
app.get('/invoices', async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT 
        i.Id as id,
        i.invoiceNumber,
        CAST(i.customerId AS INT) AS customerId,
        CAST(i.apartmentId AS INT) AS apartmentId,
        CONVERT(varchar(10), i.issueDate, 23) as issueDate,
        CONVERT(varchar(10), i.dueDate, 23) as dueDate,
        i.status,
        CAST(i.totalAmount AS float) as totalAmount,
        CAST(i.paidAmount AS float) as paidAmount,
        CONVERT(varchar(10), i.paidDate, 23) as paidDate,
        ISNULL(i.notes, '') as notes,
        ISNULL(c.name, '') as customerName,
        ISNULL(a.name, '') as apartmentName,
        ISNULL(a.name, '') as apartment -- duplicate alias for frontends expecting 'apartment'
      FROM dbo.Invoices i
      LEFT JOIN dbo.Customers c ON i.customerId = c.Id
      LEFT JOIN dbo.Apartments a ON i.apartmentId = a.Id
      ORDER BY i.Id DESC
    `);
    return res.json(result.recordset);
  } catch (err) {
    console.error('[GET /invoices] error:', err);
    return res.status(500).json({ message: 'Error fetching invoices', error: err.message });
  }
});

// Get invoice by ID with details and items
app.get('/invoices/:id', async (req, res) => {
  try {
    const pool = await poolPromise;
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ message: 'Invalid invoice id' });

    const invRs = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT 
          i.Id as id,
          i.invoiceNumber,
          CAST(i.customerId AS INT) AS customerId,
          CAST(i.apartmentId AS INT) AS apartmentId,
          CONVERT(varchar(10), i.issueDate, 23) as issueDate,
          CONVERT(varchar(10), i.dueDate, 23) as dueDate,
          i.status,
          CAST(i.totalAmount AS float) as totalAmount,
          CAST(i.paidAmount AS float) as paidAmount,
          CONVERT(varchar(10), i.paidDate, 23) as paidDate,
          ISNULL(i.notes, '') as notes,
          ISNULL(c.name, '') as customerName,
          ISNULL(a.name, '') as apartmentName,
          ISNULL(a.name, '') as apartment
        FROM dbo.Invoices i
        LEFT JOIN dbo.Customers c ON i.customerId = c.Id
        LEFT JOIN dbo.Apartments a ON i.apartmentId = a.Id
        WHERE i.Id = @id
      `);

    if (!invRs.recordset.length) return res.status(404).json({ message: 'Invoice not found' });
    const invoice = invRs.recordset[0];

    const itemsRs = await pool.request()
      .input('invoiceId', sql.Int, id)
      .query(`SELECT Id, invoiceId, ISNULL(description,'') AS description, CAST(amount AS float) AS amount FROM dbo.InvoiceItems WHERE invoiceId = @invoiceId ORDER BY Id ASC`);

    return res.json({ invoice, items: itemsRs.recordset });
  } catch (err) {
    console.error('[GET /invoices/:id] error:', err);
    return res.status(500).json({ message: 'Error fetching invoice', error: err.message });
  }
});

// Create new invoice (resolve apartment id if frontend sent name/label)
app.post('/invoices', async (req, res) => {
  const body = req.body || {};
  const { customerId, apartmentId, issueDate, dueDate, status, notes, items } = body;

  // 1. Kiểm tra đầu vào
  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'Hóa đơn phải có ít nhất 1 mục (items).' });
  }

  const pool = await poolPromise;
  const transaction = new sql.Transaction(pool); // Bắt đầu DB Transaction

  try {
    await transaction.begin(); // Bắt đầu giao dịch

    // 2. Xử lý logic nghiệp vụ (Đã đúng)
    const customerIdInt = customerId ? parseInt(customerId, 10) : null;
    const apartmentIdInt = apartmentId ? parseInt(apartmentId, 10) : null;
    
    // 3. Tạo ID và Số hóa đơn (Đã đúng)
    const nextIdRs = await transaction.request().query('SELECT ISNULL(MAX(Id),0)+1 AS nextId FROM dbo.Invoices');
    const newInvoiceId = nextIdRs.recordset[0].nextId;
    const invoiceNumber = body.invoiceNumber || `INV-${new Date().getFullYear()}-${String(newInvoiceId).slice(-3).padStart(3, '0')}`;
    
    // Tính tổng tiền từ items
    let calculatedTotal = 0;
    for (const item of items) {
        const amount = parseFloat(item.amount);
        if (!isNaN(amount)) {
            calculatedTotal += amount;
        }
    }
    const paidAmount = parseFloat(body.paidAmount) || 0;

    // 4. Thêm hóa đơn chính (CHA) TRƯỚC (Đã đúng)
    await transaction.request()
      .input('Id', sql.Int, newInvoiceId)
      .input('invoiceNumber', sql.NVarChar(50), invoiceNumber)
      .input('customerId', sql.Int, customerIdInt)
      .input('apartmentId', sql.Int, apartmentIdInt) // Đã nhận '401' (Tốt)
      .input('issueDate', sql.Date, issueDate || new Date())
      .input('dueDate', sql.Date, dueDate || new Date())
      .input('status', sql.NVarChar(50), status || 'pending')
      .input('totalAmount', sql.Decimal(18, 2), calculatedTotal)
      .input('paidAmount', sql.Decimal(18, 2), paidAmount)
      .input('paidDate', sql.Date, body.paidDate || null)
      .input('notes', sql.NVarChar(255), notes || null)
      .query(`
        INSERT INTO dbo.Invoices (Id, invoiceNumber, customerId, apartmentId, issueDate, dueDate, status, totalAmount, paidAmount, paidDate, notes)
        VALUES (@Id, @invoiceNumber, @customerId, @apartmentId, @issueDate, @dueDate, @status, @totalAmount, @paidAmount, @paidDate, @notes);
      `);

    // 5. Thêm các mục con (CON) SAU
    for (const item of items) {
      let categoryIdToInsert = parseInt(item.categoryId, 10);     
      // Kiểm tra xem nó có phải là số không
      if (isNaN(categoryIdToInsert)) {
        // NẾU LÀ CHỮ (ví dụ: "Phí quản lý chung")
          console.log(`[POST /invoices] Chú ý: categoryId là string "${item.categoryId}". Đang tra cứu ID...`);
          
          // Phải dùng 'transaction.request()' vì chúng ta đang ở trong một transaction
          const categoryResult = await transaction.request() 
              .input('categoryName', sql.NVarChar, item.categoryId.trim()) // .trim() để xóa khoảng trắng
              .query('SELECT Id FROM dbo.Categories WHERE name = @categoryName');
              
          if (categoryResult.recordset.length > 0) {
              categoryIdToInsert = categoryResult.recordset[0].Id;
              console.log(`[POST /invoices] Đã tìm thấy ID: ${categoryIdToInsert}`);
          } else {
              // Nếu không tìm thấy category -> Báo lỗi và HỦY Giao dịch
              console.error(`[POST /invoices] Lỗi: Không tìm thấy Category ID cho tên: "${item.categoryId}"`);
              throw new Error(`Danh mục không hợp lệ: "${item.categoryId}"`);
          }
      }

      await transaction.request()
        .input('invoiceId', sql.Int, newInvoiceId)
        .input('description', sql.NVarChar, item.description || '')
        .input('amount', sql.Decimal(18, 2), parseFloat(item.amount))
        .input('categoryId', sql.Int, categoryIdToInsert) // <-- Dùng ID đã được xác thực
        .query(`
            INSERT INTO dbo.InvoiceItems (invoiceId, description, amount, categoryId)
            VALUES (@invoiceId, @description, @amount, @categoryId);
        `);
    }

    // 6. Commit DB Transaction
    await transaction.commit();

    // 7. KÍCH HOẠT "LUỒNG TỰ ĐỘNG 1" (nếu trạng thái là 'paid')
    if (status === 'paid' || status === 'partial') {
      // (Đảm bảo hàm syncAndTaxInvoiceItems tồn tại trong file này)
      await syncAndTaxInvoiceItems(pool, newInvoiceId); 
    }

    // 8. Lấy dữ liệu đầy đủ để trả về frontend
    const completeRs = await pool.request().input('id', sql.Int, newInvoiceId).query(`
      SELECT 
        i.*, 
        ISNULL(c.name, '') as customerName,
        ISNULL(a.name, '') as apartmentName
      FROM dbo.Invoices i
      LEFT JOIN dbo.Customers c ON i.customerId = c.Id
      LEFT JOIN dbo.Apartments a ON i.apartmentId = a.Id
      WHERE i.Id = @id
    `);

    return res.status(201).json({ success: true, invoice: completeRs.recordset[0] });

  } catch (err) {
    console.error('[POST /invoices] Lỗi Transaction:', err);
    console.error('Payload debug:', req.body);
    await transaction.rollback(); // Hoàn tác nếu có lỗi
return res.status(500).json({ success: false, message: 'Lỗi tạo hóa đơn', error: err.message });
  }
});

// Update PUT /invoices/:id endpoint: remove unused variable assignment
app.put('/invoices/:id', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
        return res.status(400).json({ message: 'Invalid invoice id' });
    }
    const body = req.body || {};
    // Lấy các trường
    const {
        customerId,
        apartmentId,
        issueDate,
        dueDate,
        status,
        notes,
        items,
        paidAmount,
        paidDate
    } = body;

    const hasItems = Array.isArray(items) && items.length > 0;
    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    try {
        await transaction.begin();
        const customerIdInt = customerId ? parseInt(customerId, 10) : null;
        const apartmentIdInt = apartmentId ? parseInt(apartmentId, 10) : null;
        const finalPaidAmount = parseFloat(paidAmount) || 0;
        if (hasItems) {
            console.log(`[PUT /invoices/${id}] Đang cập nhật đầy đủ (với items)...`);

            // 1. Tính tổng tiền mới
            let calculatedTotal = 0;
            for (const item of items) {
                const amount = parseFloat(item.amount);
                if (!isNaN(amount)) calculatedTotal += amount;
            }

            // 2. Update bảng Invoices
            await transaction.request()
                .input('id', sql.Int, id)
                .input('customerId', sql.Int, customerIdInt)
                .input('apartmentId', sql.Int, apartmentIdInt)
                .input('issueDate', sql.Date, issueDate || null)
                .input('dueDate', sql.Date, dueDate || null)
                .input('status', sql.NVarChar(50), status || null)
                .input('totalAmount', sql.Decimal(18, 2), calculatedTotal)
                .input('paidAmount', sql.Decimal(18, 2), finalPaidAmount)
                .input('paidDate', sql.Date, paidDate || null)
                .input('notes', sql.NVarChar(255), notes || null)
                .query(`
                    UPDATE dbo.Invoices
                    SET customerId = @customerId,
                        apartmentId = @apartmentId,
                        issueDate = @issueDate,
                        dueDate = @dueDate,
                        status = @status,
                        totalAmount = @totalAmount,
                        paidAmount = @paidAmount,
                        paidDate = @paidDate,
                        notes = @notes
                    WHERE Id = @id
                `);

            // 3. Xóa items cũ
            await transaction.request()
                .input('id', sql.Int, id)
                .query(`DELETE FROM dbo.InvoiceItems WHERE invoiceId = @id`);

            // 4. Insert items mới
            for (const item of items) {
                let categoryIdToInsert = parseInt(item.categoryId, 10);

                // SMART BUFFER nếu gửi categoryId là string
                if (isNaN(categoryIdToInsert)) {
                    console.log(
                        `[PUT /invoices] Chú ý: categoryId là string "${item.categoryId}". Đang tra cứu ID...`
                    );

                    const categoryResult = await transaction.request()
                        .input('categoryName', sql.NVarChar, item.categoryId.trim())
                        .query(`
                            SELECT Id 
                            FROM dbo.Categories 
                            WHERE name = @categoryName
                        `);

                    if (categoryResult.recordset.length > 0) {
                        categoryIdToInsert = categoryResult.recordset[0].Id;
                    } else {
                        throw new Error(`Danh mục không hợp lệ: "${item.categoryId}"`);
                    }
                }

                await transaction.request()
                    .input('invoiceId', sql.Int, id)
                    .input('description', sql.NVarChar, item.description || '')
                    .input('amount', sql.Decimal(18, 2), parseFloat(item.amount))
                    .input('categoryId', sql.Int, categoryIdToInsert)
                    .query(`
                        INSERT INTO dbo.InvoiceItems (invoiceId, description, amount, categoryId)
                        VALUES (@invoiceId, @description, @amount, @categoryId)
                    `);
            }
        } else {
            console.log(`[PUT /invoices/${id}] Đang cập nhật nhanh (chỉ status/paidAmount)...`);

            await transaction.request()
                .input('id', sql.Int, id)
                .input('status', sql.NVarChar(50), status || null)
                .input('paidAmount', sql.Decimal(18, 2), finalPaidAmount)
                .input('paidDate', sql.Date, paidDate || null)
                .input('notes', sql.NVarChar(255), notes || null)
                .query(`
                    UPDATE dbo.Invoices
                    SET status = @status,
                        paidAmount = @paidAmount,
                        paidDate = @paidDate,
                        notes = @notes
                    WHERE Id = @id
                `);
        }

        // Commit
        await transaction.commit();

        // Đồng bộ + tính thuế (nếu đã thanh toán)
        if (status === 'paid' || status === 'partial') {
            await syncAndTaxInvoiceItems(pool, id);
        }

        // Trả về dữ liệu mới nhất
        const completeRs = await pool.request()
            .input('id', sql.Int, id)
            .query(`
                SELECT 
                    i.*,
                    ISNULL(c.name, '') AS customerName,
                    ISNULL(a.name, '') AS apartmentName
                FROM dbo.Invoices i
                LEFT JOIN dbo.Customers c ON i.customerId = c.Id
                LEFT JOIN dbo.Apartments a ON i.apartmentId = a.Id
                WHERE i.Id = @id
            `);

        return res.json({
            success: true,
            invoice: completeRs.recordset[0]
        });

    } catch (err) {
        console.error(`[PUT /invoices/${id}] Lỗi Transaction:`, err);
        console.error('Payload debug:', req.body);

        await transaction.rollback();

        return res.status(500).json({
            success: false,
            message: 'Lỗi cập nhật hóa đơn',
            error: err.message
        });
    }
});


// Delete invoice
app.delete('/invoices/:id', async (req, res) => {
  try {
    const pool = await poolPromise;
    const id = parseInt(req.params.id);
    const result = await pool.request()
      .input('id', sql.Int, id)
      .query('DELETE FROM dbo.Invoices WHERE Id = @id');

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    return res.json({ message: 'Invoice deleted successfully' });
  } catch (err) {
    console.error('[DELETE /invoices/:id] error:', err);
    return res.status(500).json({ message: 'Error deleting invoice' });
  }
});

// Get summary view with customer and apartment details
app.get('/invoices/view', async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT 
        i.Id as id,
        i.invoiceNumber,
        i.issueDate,
        i.dueDate,
        i.status,
        i.totalAmount,
        i.paidAmount,
        ISNULL(c.name, '') as customerName,
        ISNULL(a.name, '') as apartmentName
      FROM dbo.Invoices i
      LEFT JOIN dbo.Customers c ON i.customerId = c.Id
      LEFT JOIN dbo.Apartments a ON i.apartmentId = a.Id
      ORDER BY i.issueDate DESC
    `);
    return res.json(result.recordset);
  } catch (err) {
    console.error('[GET /invoices/view] error:', err);
    return res.status(500).json({ message: 'Error fetching invoices view' });
  }
});

// Reports list normalized
app.get('/reports', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT CAST(Id AS INT) AS id,
             CAST([month] AS INT) AS [month],
             CAST([year] AS INT) AS [year],
             CAST(totalIncome AS float) AS totalIncome,
             CAST(totalExpense AS float) AS totalExpense,
             CAST(balance AS float) AS balance
      FROM dbo.Reports
      ORDER BY Id DESC`);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET reports] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách báo cáo' });
  }
});

app.get('/reports/view', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT r.Id AS id, r.[month], r.[year], r.totalIncome, r.totalExpense, r.balance,
             rd.Id AS detailId
      FROM dbo.Reports r
      LEFT JOIN dbo.ReportDetails rd ON rd.reportId = r.Id
      ORDER BY r.Id DESC`);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET reports/view] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy báo cáo (view)' });
  }
});
app.get('/reportDetails', (req, res) => simpleList(res, 'dbo.ReportDetails', 'Id ASC'));

app.get('/contractors', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(Id AS INT) AS id,
        ISNULL(name, '') AS name,
        ISNULL(taxCode, '') AS taxCode,
        ISNULL(email, '') AS email,
        ISNULL(phone, '') AS phone,
        ISNULL(address, '') AS address,
        ISNULL(representativeName, '') AS representativeName,
        ISNULL(representativePosition, '') AS representativePosition,
        ISNULL(status, 'active') AS status
      FROM dbo.Contractors
      ORDER BY Id ASC
    `);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET contractors] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách nhà thầu' });
  }
});

app.get('/tenders', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(Id AS INT) AS id,
        ISNULL(code, '') AS code,
        ISNULL(name, '') AS name,
        ISNULL(description, '') AS description,
        CAST(ISNULL(estimatedBudget, 0) AS FLOAT) AS estimatedBudget,
        CONVERT(varchar(10), startDate, 23) AS startDate,
        CONVERT(varchar(10), endDate, 23) AS endDate,
        ISNULL(status, 'dang_mo_thau') AS status
      FROM dbo.Tenders
      ORDER BY Id DESC
    `);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET tenders] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách gói thầu' });
  }
});
app.get('/bids', async (req, res) => {
  try {
    const pool = await poolPromise;
    const { tenderId, contractorId } = req.query;
    if (tenderId) {
      const rs = await pool.request().input('tId', sql.Int, parseInt(tenderId, 10)).query('SELECT * FROM dbo.Bids WHERE tenderId = @tId ORDER BY Id DESC');
      return res.json(rs.recordset);
    }
    if (contractorId) {
      const rs = await pool.request().input('cId', sql.Int, parseInt(contractorId, 10)).query('SELECT * FROM dbo.Bids WHERE contractorId = @cId ORDER BY Id DESC');
      return res.json(rs.recordset);
    }
    const rs = await pool.request().query('SELECT * FROM dbo.Bids ORDER BY Id DESC');
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET bids] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy danh sách hồ sơ dự thầu' });
  }
});

// ===== CRUD: Customers =====
app.post('/customers', async (req, res) => {
  try {
    const { name, email, phone, address } = req.body || {};
    const pool = await poolPromise;

    // Do bảng Customers.Id không phải IDENTITY trong DB script, tự tạo Id kế tiếp
    const next = await pool.request().query('SELECT ISNULL(MAX(Id),0)+1 AS nextId FROM dbo.Customers');
    const nextId = next.recordset?.[0]?.nextId || 1;

    const rs = await pool.request()
      .input('Id', sql.Int, nextId)
      .input('name', sql.NVarChar, name)
      .input('email', sql.NVarChar, email)
      .input('phone', sql.NVarChar, phone)
      .input('address', sql.NVarChar, address)
      .query(`INSERT INTO dbo.Customers (Id, name, email, phone, address)
              OUTPUT INSERTED.Id, INSERTED.name, INSERTED.email, INSERTED.phone, INSERTED.address
              VALUES (@Id, @name, @email, @phone, @address)`);
    return res.status(201).json(rs.recordset[0]);
  } catch (err) {
    console.error('[POST customers] error:', err);
    return res.status(500).json({ message: 'Lỗi thêm cư dân' });
  }
});

app.put('/customers/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { name, email, phone, address } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('name', sql.NVarChar, name)
      .input('email', sql.NVarChar, email)
      .input('phone', sql.NVarChar, phone)
      .input('address', sql.NVarChar, address)
      .query(`UPDATE dbo.Customers SET name=@name, email=@email, phone=@phone, address=@address
              OUTPUT INSERTED.Id, INSERTED.name, INSERTED.email, INSERTED.phone, INSERTED.address
              WHERE Id=@id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy cư dân' });
    return res.json(rs.recordset[0]);
  } catch (err) {
    console.error('[PUT customers/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật cư dân' });
  }
});

app.delete('/customers/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Customers WHERE Id=@id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE customers/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa cư dân' });
  }
});

// ===== CRUD: Apartments =====
app.post('/apartments', async (req, res) => {
  try {
    const { name, floor, buildingId, area, rooms, customerId } = req.body || {};
    if (!name || String(name).trim() === '') {
      return res.status(400).json({ success: false, message: 'Tên căn hộ (name) là bắt buộc' });
    }

    const pool = await poolPromise;

    // Tính nextId và thử insert, thao tác retry để tránh race condition
    const maxAttempts = 5;
    let inserted = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const nextIdRs = await pool.request().query('SELECT ISNULL(MAX(Id),0)+1 AS nextId FROM dbo.Apartments');
      const nextId = nextIdRs.recordset?.[0]?.nextId || 1;

      try {
        const rs = await pool.request()
          .input('Id', sql.Int, nextId)
          .input('name', sql.NVarChar(100), String(name).trim())
          .input('floor', sql.NVarChar(50), floor != null && floor !== '' ? String(floor) : null)
          .input('buildingId', sql.Int, buildingId != null && buildingId !== '' ? parseInt(buildingId, 10) : null)
          .input('area', sql.Decimal(18,4), area != null && area !== '' ? parseFloat(area) : null)
          .input('rooms', sql.NVarChar(50), rooms != null && rooms !== '' ? String(rooms) : null)
          .input('customerId', sql.Int, customerId != null && customerId !== '' ? parseInt(customerId, 10) : null)
          .query(`
            INSERT INTO dbo.Apartments (Id, name, floor, buildingId, area, rooms, customerId)
            OUTPUT INSERTED.Id, INSERTED.name, INSERTED.floor, INSERTED.buildingId, INSERTED.area, INSERTED.rooms, INSERTED.customerId
            VALUES (@Id, @name, @floor, @buildingId, @area, @rooms, @customerId)
          `);

        inserted = rs.recordset?.[0] || null;
        break; // insert thành công
      } catch (err) {
        // Nếu là lỗi duplicate key, thử lại; ngược lại throw
        if (err && (err.number === 2627 || err.number === 2601)) {
          continue; // tính lại nextId và thử insert lại
        }
        throw err;
      }
    }

    if (!inserted) {
      return res.status(500).json({ success: false, message: 'Không thể tạo căn hộ do xung đột Id. Vui lòng thử lại.' });
    }

    return res.status(201).json({ success: true, apartment: inserted });
  } catch (err) {
    console.error('[POST apartments] error:', err);
    return res.status(500).json({ success: false, message: 'Lỗi thêm căn hộ', error: err.message });
  }
});

app.put('/apartments/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { name, floor, buildingId, area, rooms, customerId } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('name', sql.NVarChar, name)
      .input('floor', sql.Int, floor ? parseInt(floor, 10) : null)
      .input('buildingId', sql.Int, buildingId ? parseInt(buildingId, 10) : null)
      .input('area', sql.Int, area ? parseInt(area, 10) : null)
      .input('rooms', sql.Int, rooms ? parseInt(rooms, 10) : null)
      .input('customerId', sql.Int, customerId === null || customerId === '' ? null : parseInt(customerId, 10))
      .query(`UPDATE dbo.Apartments SET name=@name, floor=@floor, buildingId=@buildingId, area=@area, rooms=@rooms, customerId=@customerId
              OUTPUT INSERTED.Id, INSERTED.name, INSERTED.floor, INSERTED.buildingId, INSERTED.area, INSERTED.rooms, INSERTED.customerId
              WHERE Id=@id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy căn hộ' });
    return res.json(rs.recordset[0]);
  } catch (err) {
    console.error('[PUT apartments/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật căn hộ' });
  }
});

app.delete('/apartments/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Apartments WHERE Id=@id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE apartments/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa căn hộ' });
  }
});

// ===== CRUD: Contractors =====
app.post('/contractors', async (req, res) => {
  try {
    const { name, taxCode, email, phone, address, representativeName, representativePosition, status } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('name', sql.NVarChar, name)
      .input('taxCode', sql.NVarChar, taxCode)
      .input('email', sql.NVarChar, email)
      .input('phone', sql.NVarChar, phone)
      .input('address', sql.NVarChar, address)
      .input('representativeName', sql.NVarChar, representativeName)
      .input('representativePosition', sql.NVarChar, representativePosition)
      .input('status', sql.NVarChar, status || 'active')
      .query(`INSERT INTO dbo.Contractors (name, taxCode, email, phone, address, representativeName, representativePosition, status)
              OUTPUT INSERTED.Id, INSERTED.name, INSERTED.taxCode, INSERTED.email, INSERTED.phone, INSERTED.address, INSERTED.representativeName, INSERTED.representativePosition, INSERTED.status
              VALUES (@name, @taxCode, @email, @phone, @address, @representativeName, @representativePosition, @status)`);
    return res.status(201).json(rs.recordset[0]);
  } catch (err) {
    console.error('[POST contractors] error:', err);
    return res.status(500).json({ message: 'Lỗi thêm nhà thầu' });
  }
});

app.put('/contractors/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { name, taxCode, email, phone, address, representativeName, representativePosition, status } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('name', sql.NVarChar, name)
      .input('taxCode', sql.NVarChar, taxCode)
      .input('email', sql.NVarChar, email)
      .input('phone', sql.NVarChar, phone)
      .input('address', sql.NVarChar, address)
      .input('representativeName', sql.NVarChar, representativeName)
      .input('representativePosition', sql.NVarChar, representativePosition)
      .input('status', sql.NVarChar, status || 'active')
      .query(`UPDATE dbo.Contractors SET name=@name, taxCode=@taxCode, email=@email, phone=@phone, address=@address, representativeName=@representativeName, representativePosition=@representativePosition, status=@status
              OUTPUT INSERTED.Id, INSERTED.name, INSERTED.taxCode, INSERTED.email, INSERTED.phone, INSERTED.address, INSERTED.representativeName, INSERTED.representativePosition, INSERTED.status
              WHERE Id=@id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy nhà thầu' });
    return res.json(rs.recordset[0]);
  } catch (err) {
    console.error('[PUT contractors/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật nhà thầu' });
  }
});

app.delete('/contractors/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Contractors WHERE Id=@id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE contractors/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa nhà thầu' });
  }
});

// ===== CRUD: Tenders =====
app.post('/tenders', async (req, res) => {
  try {
    const { code, name, description, estimatedBudget, startDate, endDate, status } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('code', sql.NVarChar, code)
      .input('name', sql.NVarChar, name)
      .input('description', sql.NVarChar, description)
      .input('estimatedBudget', sql.Float, estimatedBudget ? parseFloat(estimatedBudget) : 0)
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate)
      .input('status', sql.NVarChar, status || 'dang_mo_thau')
      .query(`INSERT INTO dbo.Tenders (code, name, description, estimatedBudget, startDate, endDate, status)
              OUTPUT INSERTED.Id, INSERTED.code, INSERTED.name, INSERTED.description, INSERTED.estimatedBudget, CONVERT(varchar(10), INSERTED.startDate, 23) AS startDate, CONVERT(varchar(10), INSERTED.endDate, 23) AS endDate, INSERTED.status
              VALUES (@code, @name, @description, @estimatedBudget, @startDate, @endDate, @status)`);
    return res.status(201).json(rs.recordset[0]);
  } catch (err) {
    console.error('[POST tenders] error:', err);
    return res.status(500).json({ message: 'Lỗi thêm gói thầu' });
  }
});

app.put('/tenders/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { code, name, description, estimatedBudget, startDate, endDate, status } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('code', sql.NVarChar, code)
      .input('name', sql.NVarChar, name)
      .input('description', sql.NVarChar, description)
      .input('estimatedBudget', sql.Float, estimatedBudget ? parseFloat(estimatedBudget) : 0)
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate)
      .input('status', sql.NVarChar, status || 'dang_mo_thau')
      .query(`UPDATE dbo.Tenders SET code=@code, name=@name, description=@description, estimatedBudget=@estimatedBudget, startDate=@startDate, endDate=@endDate, status=@status
              OUTPUT INSERTED.Id, INSERTED.code, INSERTED.name, INSERTED.description, INSERTED.estimatedBudget, CONVERT(varchar(10), INSERTED.startDate, 23) AS startDate, CONVERT(varchar(10), INSERTED.endDate, 23) AS endDate, INSERTED.status
              WHERE Id=@id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy gói thầu' });
    return res.json(rs.recordset[0]);
  } catch (err) {
    console.error('[PUT tenders/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật gói thầu' });
  }
});

app.delete('/tenders/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Tenders WHERE Id=@id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE tenders/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa gói thầu' });
  }
});

// ===== CRUD: Bids =====
app.post('/bids', async (req, res) => {
  try {
    const { tenderId, contractorId, bidAmount, bidDate, status } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('tenderId', sql.Int, parseInt(tenderId, 10))
      .input('contractorId', sql.Int, parseInt(contractorId, 10))
      .input('bidAmount', sql.Float, bidAmount ? parseFloat(bidAmount) : 0)
      .input('bidDate', sql.Date, bidDate)
      .input('status', sql.NVarChar, status || 'dang_xet_duyet')
      .query(`INSERT INTO dbo.Bids (tenderId, contractorId, bidAmount, bidDate, status)
              OUTPUT INSERTED.Id, INSERTED.tenderId, INSERTED.contractorId, INSERTED.bidAmount, CONVERT(varchar(10), INSERTED.bidDate, 23) AS bidDate, INSERTED.status
              VALUES (@tenderId, @contractorId, @bidAmount, @bidDate, @status)`);
    return res.status(201).json(rs.recordset[0]);
  } catch (err) {
    console.error('[POST bids] error:', err);
    return res.status(500).json({ message: 'Lỗi thêm hồ sơ dự thầu' });
  }
});

app.put('/bids/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { tenderId, contractorId, bidAmount, bidDate, status } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('tenderId', sql.Int, tenderId ? parseInt(tenderId, 10) : null)
      .input('contractorId', sql.Int, contractorId ? parseInt(contractorId, 10) : null)
      .input('bidAmount', sql.Float, bidAmount ? parseFloat(bidAmount) : null)
      .input('bidDate', sql.Date, bidDate)
      .input('status', sql.NVarChar, status)
      .query(`UPDATE dbo.Bids SET 
                tenderId = COALESCE(@tenderId, tenderId),
                contractorId = COALESCE(@contractorId, contractorId),
                bidAmount = COALESCE(@bidAmount, bidAmount),
                bidDate = COALESCE(@bidDate, bidDate),
                status = COALESCE(@status, status)
              OUTPUT INSERTED.Id, INSERTED.tenderId, INSERTED.contractorId, INSERTED.bidAmount, CONVERT(varchar(10), INSERTED.bidDate, 23) AS bidDate, INSERTED.status
              WHERE Id=@id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy hồ sơ dự thầu' });
    return res.json(rs.recordset[0]);
  } catch (err) {
    console.error('[PUT bids/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật hồ sơ dự thầu' });
  }
});

app.delete('/bids/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Bids WHERE Id=@id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE bids/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa hồ sơ dự thầu' });
  }
});

/**
 * API 1: Lấy danh sách TẤT CẢ các quy tắc thuế
 * (Dùng cho Tab 3: TaxRulesViewer)
 */
app.get('/taxes/rules', async (req, res) => {
    try {
        const pool = await poolPromise;
        const rules = await getTaxRules(pool, sql); // Gọi hàm engine
        return res.json({
            message: `Lấy thành công ${rules.length} quy tắc thuế.`,
            data: rules
        });
    } catch (err) {
        console.error('[GET /taxes/rules] error:', err);
        return res.status(500).json({ error: 'Lỗi máy chủ nội bộ', details: err.message });
    }
});

/**
 * API 2: Kích hoạt tính thuế cho MỘT Giao dịch
 */
app.post('/taxes/calculate/transaction', async (req, res) => {
    const { transactionId } = req.body;
    if (!transactionId || isNaN(parseInt(transactionId))) {
        return res.status(400).json({ error: 'Thiếu hoặc transactionId không hợp lệ.' });
    }
    
    const txId = parseInt(transactionId);

    try {
        const pool = await poolPromise;
        
        // 1. Gọi "bộ não" SQL
        await pool.request()
            .input('TransactionID', sql.Int, txId)
            .execute('dbo.sp_CalculateTaxesForTransaction');
        
        // 2. Lấy kết quả mà "bộ não" vừa lưu (để trả về cho UI)
        const results = await pool.request()
            .input('TransactionID', sql.Int, txId)
            .query('SELECT * FROM dbo.TransactionTaxes WHERE TransactionID = @TransactionID');

        return res.json({
            message: `Tính thuế thành công cho TransactionID: ${txId}.`,
            data: results.recordset
        });
    } catch (err) {
        console.error(`[POST /taxes/calculate/transaction] (ID: ${txId}) error:`, err);
        return res.status(500).json({ error: 'Lỗi máy chủ nội bộ', details: err.message });
    }
});

/**
 * API 3: Kích hoạt tính thuế cho MỘT Hóa đơn
 * (Dùng cho Tab 1: InvoiceTaxCalculator)
 */
app.post('/taxes/calculate/invoice/:invoiceId', async (req, res) => { 
    const { invoiceId } = req.params;
    if (!invoiceId || isNaN(parseInt(invoiceId))) {
        return res.status(400).json({ error: 'Thiếu hoặc invoiceId không hợp lệ.' });
    } 
    const invId = parseInt(invoiceId);
    try {
        const pool = await poolPromise;
        
        // 1. Gọi "bộ não" SQL (đã nâng cấp)
        const spResult = await pool.request()
            .input('InvoiceID', sql.Int, invId)
            .execute('dbo.sp_CalculateTaxesForInvoice');

        const transactionsProcessed = spResult.recordset[0].TransactionsProcessed;

        // 2. Lấy kết quả tóm tắt và chi tiết
        const [summaryResult, detailsResult] = await Promise.all([
            // Lấy tóm tắt
            pool.request()
                .input('InvoiceID', sql.Int, invId)
                .query(`
                    SELECT it.*, tt.Name AS TaxTypeName, tt.DefaultDirection AS TaxDirection
                    FROM dbo.InvoiceTaxes it
                    JOIN dbo.TaxTypes tt ON it.TaxTypeID = tt.Id
                    WHERE it.InvoiceID = @InvoiceID
                `),
            // Lấy chi tiết
            pool.request()
                .input('InvoiceID', sql.Int, invId)
                .query(`
                    SELECT 
                        tt.TransactionID, tt.BaseAmount, tt.AppliedRate, tt.TaxAmount, 
                        tx.description AS TransactionDescription,
                        t.Name AS TaxTypeName, t.DefaultDirection AS TaxDirection
                     FROM dbo.TransactionTaxes tt
                    JOIN dbo.Transactions tx ON tt.TransactionID = tx.Id
                    JOIN dbo.TaxTypes t ON tt.TaxTypeID = t.Id
                    WHERE tx.invoiceId = @InvoiceID
                `)
        ]);
        
        // 3. Gói kết quả trả về
        const report = {
            invoiceId: invId,
            transactionsProcessed: transactionsProcessed,
            summary: summaryResult.recordset,
            details: detailsResult.recordset
        };

        return res.json({
            message: `Tính thuế thành công cho InvoiceID: ${invId}.`,
            data: report
        });
    } catch (err) {
        console.error(`[POST /taxes/calculate/invoice] (ID: ${invId}) error:`, err);
        return res.status(500).json({ error: 'Lỗi máy chủ nội bộ', details: err.message });
    }
});

/**
 * API 4: Lấy Báo Cáo VAT (Input/Output/Net)
 * (Dùng cho Tab 2: VatReport)
 */
app.get('/taxes/report/vat', async (req, res) => {
    const { month, year } = req.query;

    if (!month || !year || isNaN(parseInt(month)) || isNaN(parseInt(year))) {
        return res.status(400).json({ error: 'Thiếu hoặc (month, year) không hợp lệ.' });
    }

    try {
        const pool = await poolPromise;
        const report = await getVatReport(pool, sql, parseInt(month), parseInt(year));
        
        return res.json({
            message: `Lấy báo cáo VAT thành công cho ${month}/${year}.`,
            data: report
        });
    } catch (err) {
        console.error(`[GET /taxes/report/vat] (Tháng: ${month}/${year}) error:`, err);
        return res.status(500).json({ error: 'Lỗi máy chủ nội bộ', details: err.message });
    }
});

/**
 * API 5: Lấy Báo Cáo Thuế Phải Nộp Nhà Nước
 * LOGIC ĐÚNG: Tách biệt 2 loại báo cáo:
 * 1. Báo cáo VAT: VAT_OUTPUT - VAT_INPUT (có thể bù trừ)
 * 2. Báo cáo Thuế Thu Hộ: VAT_RENTAL + PIT_RENTAL (không thể bù trừ với VAT_INPUT)
 */
app.get('/taxes/report/payable', async (req, res) => {
    const { month, year } = req.query;

    if (!month || !year || isNaN(parseInt(month)) || isNaN(parseInt(year))) {
        return res.status(400).json({ error: 'Thiếu hoặc (month, year) không hợp lệ.' });
    }

    try {
        const pool = await poolPromise;
        const reportRequest = pool.request();
        const result = await reportRequest
            .input('Month', sql.Int, parseInt(month))
            .input('Year', sql.Int, parseInt(year))
            .query(`
                SELECT 
                    tt.Id AS TaxTypeID,
                    tt.Code AS TaxTypeCode,
                    tt.Name AS TaxTypeName,
                    tt.DefaultDirection,
                    ISNULL(SUM(CASE WHEN MONTH(t.[date]) = @Month AND YEAR(t.[date]) = @Year THEN ttx.TaxAmount ELSE 0 END), 0) AS TotalTaxAmount,
                    COUNT(DISTINCT CASE WHEN MONTH(t.[date]) = @Month AND YEAR(t.[date]) = @Year THEN ttx.TransactionID ELSE NULL END) AS TransactionCount
                FROM dbo.TaxTypes tt
                LEFT JOIN dbo.TransactionTaxes ttx ON tt.Id = ttx.TaxTypeID
                LEFT JOIN dbo.Transactions t ON ttx.TransactionID = t.Id
                WHERE tt.IsActive = 1
                GROUP BY tt.Id, tt.Code, tt.Name, tt.DefaultDirection
                HAVING ISNULL(SUM(CASE WHEN MONTH(t.[date]) = @Month AND YEAR(t.[date]) = @Year THEN ttx.TaxAmount ELSE 0 END), 0) > 0
                ORDER BY tt.DefaultDirection DESC, tt.Code ASC
            `);

        // TÁCH BIỆT THEO LOẠI THUẾ:
        // 1. VAT (TaxTypeID 1, 2): Có thể bù trừ giữa OUTPUT và INPUT
        const vatOutput = result.recordset.find(t => t.TaxTypeCode === 'VAT_OUTPUT');
        const vatInput = result.recordset.find(t => t.TaxTypeCode === 'VAT_INPUT');
        const vatOutputAmount = vatOutput ? parseFloat(vatOutput.TotalTaxAmount || 0) : 0;
        const vatInputAmount = vatInput ? parseFloat(vatInput.TotalTaxAmount || 0) : 0;
        const vatNet = vatOutputAmount - vatInputAmount; // VAT có thể bù trừ

        // 2. Thuế Thu Hộ (TaxTypeID 4, 5): VAT_RENTAL và PIT_RENTAL - KHÔNG thể bù trừ với VAT_INPUT
        const vatRental = result.recordset.find(t => t.TaxTypeCode === 'VAT_RENTAL');
        const pitRental = result.recordset.find(t => t.TaxTypeCode === 'PIT_RENTAL');
        const vatRentalAmount = vatRental ? parseFloat(vatRental.TotalTaxAmount || 0) : 0;
        const pitRentalAmount = pitRental ? parseFloat(pitRental.TotalTaxAmount || 0) : 0;
        const withholdingTaxTotal = vatRentalAmount + pitRentalAmount; // Thuế thu hộ phải nộp

        // 3. Các loại thuế khác (OUTPUT khác VAT và Thuế Thu Hộ)
        const otherOutputTaxes = result.recordset.filter(t => 
            t.DefaultDirection === 'OUTPUT' 
            && t.TaxTypeCode !== 'VAT_OUTPUT' 
            && t.TaxTypeCode !== 'VAT_RENTAL' 
            && t.TaxTypeCode !== 'PIT_RENTAL'
        );
        const otherOutputTotal = otherOutputTaxes.reduce((sum, t) => sum + parseFloat(t.TotalTaxAmount || 0), 0);

        // 4. Tổng kết: VAT Net + Thuế Thu Hộ + Các thuế khác
        const totalNetPayable = vatNet + withholdingTaxTotal + otherOutputTotal;
        
        // Đảm bảo luôn trả về cấu trúc đầy đủ, ngay cả khi không có dữ liệu

        return res.json({
            message: `Lấy báo cáo thuế phải nộp thành công cho ${month}/${year}.`,
            data: {
                month: parseInt(month),
                year: parseInt(year),
                // Báo cáo VAT (có thể bù trừ)
                vatReport: {
                    output: vatOutputAmount,
                    input: vatInputAmount,
                    net: vatNet,
                    details: [
                        vatOutput ? {
                            taxTypeId: vatOutput.TaxTypeID,
                            taxTypeCode: vatOutput.TaxTypeCode,
                            taxTypeName: vatOutput.TaxTypeName,
                            totalAmount: vatOutputAmount,
                            transactionCount: vatOutput.TransactionCount
                        } : null,
                        vatInput ? {
                            taxTypeId: vatInput.TaxTypeID,
                            taxTypeCode: vatInput.TaxTypeCode,
                            taxTypeName: vatInput.TaxTypeName,
                            totalAmount: vatInputAmount,
                            transactionCount: vatInput.TransactionCount
                        } : null
                    ].filter(Boolean)
                },
                // Báo cáo Thuế Thu Hộ (không thể bù trừ)
                withholdingTaxReport: {
                    total: withholdingTaxTotal,
                    details: [
                        vatRental ? {
                            taxTypeId: vatRental.TaxTypeID,
                            taxTypeCode: vatRental.TaxTypeCode,
                            taxTypeName: vatRental.TaxTypeName,
                            totalAmount: vatRentalAmount,
                            transactionCount: vatRental.TransactionCount
                        } : null,
                        pitRental ? {
                            taxTypeId: pitRental.TaxTypeID,
                            taxTypeCode: pitRental.TaxTypeCode,
                            taxTypeName: pitRental.TaxTypeName,
                            totalAmount: pitRentalAmount,
                            transactionCount: pitRental.TransactionCount
                        } : null
                    ].filter(Boolean)
                },
                // Các loại thuế khác
                otherTaxes: {
                    total: otherOutputTotal,
                    details: otherOutputTaxes.map(t => ({
                        taxTypeId: t.TaxTypeID,
                        taxTypeCode: t.TaxTypeCode,
                        taxTypeName: t.TaxTypeName,
                        totalAmount: parseFloat(t.TotalTaxAmount || 0),
                        transactionCount: t.TransactionCount
                    }))
                },
                // Tổng kết cuối cùng
                totalNetPayable: totalNetPayable
            }
        });
    } catch (err) {
        console.error(`[GET /taxes/report/payable] (Tháng: ${month}/${year}) error:`, err);
        return res.status(500).json({ error: 'Lỗi máy chủ nội bộ', details: err.message });
    }
});

/**
 * API 6: Lấy Báo Cáo Kê Khai Thuế Tổng Hợp (Đã sửa logic - Dùng Stored Procedure)
 * (Dùng cho Tab 3 "Thuế Phải Nộp Nhà Nước")
 * Phương pháp mới: Sử dụng Stored Procedure để đơn giản hóa và tối ưu hiệu suất
 */
app.get('/taxes/report/comprehensive', async (req, res) => {
    const { month, year } = req.query;

    if (!month || !year || isNaN(parseInt(month)) || isNaN(parseInt(year))) {
        return res.status(400).json({ error: 'Thiếu hoặc (month, year) không hợp lệ.' });
    }

    try {
        const pool = await poolPromise;
        
        // 1. Gọi "bộ não" SQL mới (Stored Procedure)
        let result;
        try {
            result = await pool.request()
                .input('Month', sql.Int, parseInt(month))
                .input('Year', sql.Int, parseInt(year))
                .execute('dbo.sp_GetComprehensiveTaxReport');
        } catch (spError) {
            // Nếu SP chưa tồn tại, fallback về query trực tiếp
            console.warn(`[GET /taxes/report/comprehensive] SP not found, using direct query:`, spError.message);
            
            // Fallback: Query trực tiếp từ TransactionTaxes
            const fallbackResult = await pool.request()
                .input('Month', sql.Int, parseInt(month))
                .input('Year', sql.Int, parseInt(year))
                .query(`
                    SELECT
                        ISNULL(SUM(CASE WHEN types.Code = 'VAT_OUTPUT' THEN taxes.TaxAmount ELSE 0 END), 0) AS TotalVatOutput,
                        ISNULL(SUM(CASE WHEN types.Code = 'VAT_INPUT' THEN taxes.TaxAmount ELSE 0 END), 0) AS TotalVatInput,
                        ISNULL(SUM(CASE WHEN types.Code = 'VAT_RENTAL' THEN taxes.TaxAmount ELSE 0 END), 0) AS TotalVatRental,
                        ISNULL(SUM(CASE WHEN types.Code = 'PIT_RENTAL' THEN taxes.TaxAmount ELSE 0 END), 0) AS TotalPitRental
                    FROM 
                        dbo.TransactionTaxes AS taxes
                    JOIN 
                        dbo.Transactions AS trans ON taxes.TransactionID = trans.Id
                    JOIN 
                        dbo.TaxTypes AS types ON taxes.TaxTypeID = types.Id
                    WHERE 
                        MONTH(trans.[date]) = @Month AND YEAR(trans.[date]) = @Year
                `);
            
            result = { recordset: fallbackResult.recordset };
        }

        if (!result.recordset || result.recordset.length === 0) {
            // Trả về dữ liệu mặc định nếu không có dữ liệu
            const emptyReport = {
                month: parseInt(month),
                year: parseInt(year),
                outputDetails: [],
                inputDetails: [],
                totalPayable: 0,
                totalRefundable: 0,
                totalInput: 0,
                vatReport: {
                    output: 0,
                    input: 0,
                    net: 0,
                    details: []
                },
                withholdingTaxReport: {
                    total: 0,
                    details: []
                },
                otherTaxes: {
                    total: 0,
                    details: []
                },
                totalNetPayable: 0
            };
            return res.json({
                message: `Lấy báo cáo tổng hợp thành công cho ${month}/${year} (không có dữ liệu).`,
                data: emptyReport
            });
        }

        const rawData = result.recordset[0];
        // rawData sẽ là: { TotalVatOutput, TotalVatInput, TotalVatRental, TotalPitRental }

        // 2. [LOGIC NGHIỆP VỤ ĐÚNG]
        
        // --- Trò chơi 1: Tính toán VAT ---
        const totalVatOutput = parseFloat(rawData.TotalVatOutput || 0);
        const totalVatInput = parseFloat(rawData.TotalVatInput || 0);
        const netVAT = totalVatOutput - totalVatInput;
        
        // Tiền VAT phải nộp (nếu > 0)
        const vatPayable = (netVAT > 0) ? netVAT : 0; 
        // Tiền VAT được hoàn/khấu trừ (nếu < 0)
        const vatRefundable = (netVAT < 0) ? Math.abs(netVAT) : 0;

        // --- Trò chơi 2: Tính Thuế Thu Hộ ---
        const totalVatRental = parseFloat(rawData.TotalVatRental || 0);
        const totalPitRental = parseFloat(rawData.TotalPitRental || 0);
        const totalWithholding = totalVatRental + totalPitRental;

        // --- Kết quả cuối cùng ---
        
        // Tổng tiền phải nộp cho nhà nước = (Thuế thu hộ) + (VAT phải nộp nếu có)
        const finalTotalPayable = totalWithholding + vatPayable;

        // 3. Gói dữ liệu trả về cho Frontend (tương thích với cấu trúc cũ)
        const report = {
            month: parseInt(month),
            year: parseInt(year),
            
            // Dữ liệu chi tiết cho 2 bảng (OUTPUT và INPUT)
            outputDetails: [
                { type: 'Thuế GTGT Đầu ra', code: 'VAT_OUTPUT', amount: totalVatOutput },
                { type: 'Thuế GTGT (Cho thuê khoán)', code: 'VAT_RENTAL', amount: totalVatRental },
                { type: 'Thuế TNCN (Cho thuê khoán)', code: 'PIT_RENTAL', amount: totalPitRental }
            ].filter(item => item.amount > 0), // Chỉ hiển thị các loại có số tiền > 0
            
            inputDetails: [
                { type: 'Thuế GTGT Đầu vào', code: 'VAT_INPUT', amount: totalVatInput }
            ].filter(item => item.amount > 0), // Chỉ hiển thị các loại có số tiền > 0
            
            // Dữ liệu cho các thẻ tổng kết
            totalPayable: finalTotalPayable,  // Thẻ ĐỎ (Tổng Phải Nộp)
            totalRefundable: vatRefundable,   // Thẻ XANH LÁ (Thuế Được Hoàn)
            totalInput: totalVatInput,         // Thẻ XANH DƯƠNG (Tổng Được Khấu Trừ)
            
            // Tương thích với cấu trúc cũ (để frontend có thể dùng cả 2 API)
            vatReport: {
                output: totalVatOutput,
                input: totalVatInput,
                net: netVAT,
                details: [
                    totalVatOutput > 0 ? {
                        taxTypeId: 1, // Giả định VAT_OUTPUT có ID = 1
                        taxTypeCode: 'VAT_OUTPUT',
                        taxTypeName: 'Thuế GTGT Đầu ra',
                        totalAmount: totalVatOutput,
                        transactionCount: 0 // SP không trả về số lượng, có thể query thêm nếu cần
                    } : null,
                    totalVatInput > 0 ? {
                        taxTypeId: 2, // Giả định VAT_INPUT có ID = 2
                        taxTypeCode: 'VAT_INPUT',
                        taxTypeName: 'Thuế GTGT Đầu vào',
                        totalAmount: totalVatInput,
                        transactionCount: 0
                    } : null
                ].filter(Boolean)
            },
            withholdingTaxReport: {
                total: totalWithholding,
                details: [
                    totalVatRental > 0 ? {
                        taxTypeId: 4, // Giả định VAT_RENTAL có ID = 4
                        taxTypeCode: 'VAT_RENTAL',
                        taxTypeName: 'Thuế GTGT (Cho thuê khoán)',
                        totalAmount: totalVatRental,
                        transactionCount: 0
                    } : null,
                    totalPitRental > 0 ? {
                        taxTypeId: 5, // Giả định PIT_RENTAL có ID = 5
                        taxTypeCode: 'PIT_RENTAL',
                        taxTypeName: 'Thuế TNCN (Cho thuê khoán)',
                        totalAmount: totalPitRental,
                        transactionCount: 0
                    } : null
                ].filter(Boolean)
            },
            otherTaxes: {
                total: 0,
                details: []
            },
            totalNetPayable: finalTotalPayable
        };
        
        return res.json({
            message: `Lấy báo cáo tổng hợp thành công cho ${month}/${year}.`,
            data: report
        });
    } catch (err) {
        console.error(`[GET /taxes/report/comprehensive] (Tháng: ${month}/${year}) error:`, err);
        return res.status(500).json({ error: 'Lỗi máy chủ nội bộ', details: err.message });
    }
});

// ===== CRUD: News =====
app.get('/news', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(n.Id AS INT) AS id,
        ISNULL(n.title, '') AS title,
        ISNULL(n.content, '') AS content,
        ISNULL(n.category, '') AS category,
        ISNULL(n.status, 'draft') AS status,
        CAST(n.authorId AS BIGINT) AS authorId,
        ISNULL(u.fullName, '') AS author,
        CAST(n.buildingId AS INT) AS buildingId,
        ISNULL(b.name, '') AS buildingName,
        ISNULL(n.sendDate, GETDATE()) AS sendDate,
        ISNULL(n.publishedDate, NULL) AS publishedDate,
        ISNULL(n.images, '[]') AS images,
        ISNULL(n.createdAt, GETDATE()) AS createdAt,
        ISNULL(n.updatedAt, NULL) AS updatedAt
      FROM dbo.News n
      LEFT JOIN dbo.Users u ON n.authorId = u.Id
      LEFT JOIN dbo.Buildings b ON n.buildingId = b.Id
      ORDER BY n.Id DESC
    `);
    // Parse images JSON if it's a string
    const news = rs.recordset.map(item => ({
      ...item,
      images: typeof item.images === 'string' ? JSON.parse(item.images || '[]') : (item.images || [])
    }));
    return res.json(news);
  } catch (err) {
    console.error('[GET news] error:', err);
    return res.json([]); // Return empty array instead of error
  }
});

app.get('/news/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT 
          CAST(n.Id AS INT) AS id,
          ISNULL(n.title, '') AS title,
          ISNULL(n.content, '') AS content,
          ISNULL(n.category, '') AS category,
          ISNULL(n.status, 'draft') AS status,
          CAST(n.authorId AS BIGINT) AS authorId,
          ISNULL(u.fullName, '') AS author,
          CAST(n.buildingId AS INT) AS buildingId,
          ISNULL(b.name, '') AS buildingName,
          ISNULL(n.sendDate, GETDATE()) AS sendDate,
          ISNULL(n.publishedDate, NULL) AS publishedDate,
          ISNULL(n.images, '[]') AS images,
          ISNULL(n.createdAt, GETDATE()) AS createdAt,
          ISNULL(n.updatedAt, NULL) AS updatedAt
        FROM dbo.News n
        LEFT JOIN dbo.Users u ON n.authorId = u.Id
        LEFT JOIN dbo.Buildings b ON n.buildingId = b.Id
        WHERE n.Id = @id
      `);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy tin tức' });
    const item = rs.recordset[0];
    item.images = typeof item.images === 'string' ? JSON.parse(item.images || '[]') : (item.images || []);
    return res.json(item);
  } catch (err) {
    console.error('[GET news/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy tin tức' });
  }
});

app.post('/news', async (req, res) => {
  try {
    const { title, content, category, status, authorId, buildingId, sendDate, publishedDate, images } = req.body || {};
    const pool = await poolPromise;
    const nextIdRs = await pool.request().query('SELECT ISNULL(MAX(Id),0)+1 AS nextId FROM dbo.News');
    const nextId = nextIdRs.recordset?.[0]?.nextId || 1;
    const rs = await pool.request()
      .input('Id', sql.Int, nextId)
      .input('title', sql.NVarChar, title)
      .input('content', sql.NVarChar, content)
      .input('category', sql.NVarChar, category || 'Tin tức')
      .input('status', sql.NVarChar, status || 'draft')
      .input('authorId', sql.BigInt, authorId || null)
      .input('buildingId', sql.Int, buildingId || null)
      .input('sendDate', sql.DateTime2, sendDate ? new Date(sendDate) : new Date())
      .input('publishedDate', sql.DateTime2, publishedDate ? new Date(publishedDate) : null)
      .input('images', sql.NVarChar, JSON.stringify(images || []))
      .query(`INSERT INTO dbo.News (Id, title, content, category, status, authorId, buildingId, sendDate, publishedDate, images, createdAt)
              OUTPUT INSERTED.Id, INSERTED.title, INSERTED.content, INSERTED.category, INSERTED.status, 
                     INSERTED.authorId, INSERTED.buildingId, INSERTED.sendDate, INSERTED.publishedDate, INSERTED.images, INSERTED.createdAt
              VALUES (@Id, @title, @content, @category, @status, @authorId, @buildingId, @sendDate, @publishedDate, @images, GETDATE())`);
    const item = rs.recordset[0];
    // Get author and building names
    if (item.authorId) {
      const userRs = await pool.request().input('id', sql.BigInt, item.authorId).query('SELECT fullName FROM dbo.Users WHERE Id = @id');
      item.author = userRs.recordset[0]?.fullName || '';
    } else {
      item.author = '';
    }
    if (item.buildingId) {
      const buildingRs = await pool.request().input('id', sql.Int, item.buildingId).query('SELECT name FROM dbo.Buildings WHERE Id = @id');
      item.buildingName = buildingRs.recordset[0]?.name || '';
    } else {
      item.buildingName = '';
    }
    item.images = typeof item.images === 'string' ? JSON.parse(item.images || '[]') : (item.images || []);
    return res.status(201).json(item);
  } catch (err) {
    console.error('[POST news] error:', err);
    return res.status(500).json({ message: 'Lỗi tạo tin tức' });
  }
});

app.put('/news/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { title, content, category, status, authorId, buildingId, sendDate, publishedDate, images } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('title', sql.NVarChar, title)
      .input('content', sql.NVarChar, content)
      .input('category', sql.NVarChar, category)
      .input('status', sql.NVarChar, status)
      .input('authorId', sql.BigInt, authorId || null)
      .input('buildingId', sql.Int, buildingId || null)
      .input('sendDate', sql.DateTime2, sendDate ? new Date(sendDate) : null)
      .input('publishedDate', sql.DateTime2, publishedDate ? new Date(publishedDate) : null)
      .input('images', sql.NVarChar, JSON.stringify(images || []))
      .query(`UPDATE dbo.News SET 
                title = @title,
                content = @content,
                category = @category,
                status = @status,
                authorId = @authorId,
                buildingId = @buildingId,
                sendDate = @sendDate,
                publishedDate = @publishedDate,
                images = @images,
                updatedAt = GETDATE()
              OUTPUT INSERTED.Id, INSERTED.title, INSERTED.content, INSERTED.category, INSERTED.status,
                     INSERTED.authorId, INSERTED.buildingId, INSERTED.sendDate, INSERTED.publishedDate, INSERTED.images, INSERTED.updatedAt
              WHERE Id = @id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy tin tức' });
    const item = rs.recordset[0];
    // Get author and building names
    if (item.authorId) {
      const userRs = await pool.request().input('userId', sql.BigInt, item.authorId).query('SELECT fullName FROM dbo.Users WHERE Id = @userId');
      item.author = userRs.recordset[0]?.fullName || '';
    } else {
      item.author = '';
    }
    if (item.buildingId) {
      const buildingRs = await pool.request().input('buildingId', sql.Int, item.buildingId).query('SELECT name FROM dbo.Buildings WHERE Id = @buildingId');
      item.buildingName = buildingRs.recordset[0]?.name || '';
    } else {
      item.buildingName = '';
    }
    item.images = typeof item.images === 'string' ? JSON.parse(item.images || '[]') : (item.images || []);
    return res.json(item);
  } catch (err) {
    console.error('[PUT news/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật tin tức' });
  }
});

app.delete('/news/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.News WHERE Id = @id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE news/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa tin tức' });
  }
});

// ===== CRUD: Posts =====
app.get('/posts', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(p.Id AS INT) AS id,
        ISNULL(p.title, '') AS title,
        ISNULL(p.content, '') AS content,
        CAST(p.senderId AS INT) AS senderId,
        ISNULL(c.name, '') AS senderName,
        CAST(p.apartmentId AS INT) AS apartmentId,
        ISNULL(a.name, '') AS apartmentName,
        ISNULL(p.topic, '') AS topic,
        ISNULL(p.status, 'pending') AS status,
        ISNULL(p.imageUrl, '') AS imageUrl,
        ISNULL(p.createdAt, GETDATE()) AS createdAt,
        ISNULL(p.updatedAt, NULL) AS updatedAt
      FROM dbo.Posts p
      LEFT JOIN dbo.Customers c ON p.senderId = c.Id
      LEFT JOIN dbo.Apartments a ON p.apartmentId = a.Id
      ORDER BY p.Id DESC
    `);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET posts] error:', err);
    return res.json([]);
  }
});

app.get('/posts/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT 
          CAST(p.Id AS INT) AS id,
          ISNULL(p.title, '') AS title,
          ISNULL(p.content, '') AS content,
          CAST(p.senderId AS INT) AS senderId,
          ISNULL(c.name, '') AS senderName,
          CAST(p.apartmentId AS INT) AS apartmentId,
          ISNULL(a.name, '') AS apartmentName,
          ISNULL(p.topic, '') AS topic,
          ISNULL(p.status, 'pending') AS status,
          ISNULL(p.imageUrl, '') AS imageUrl,
          ISNULL(p.createdAt, GETDATE()) AS createdAt,
          ISNULL(p.updatedAt, NULL) AS updatedAt
        FROM dbo.Posts p
        LEFT JOIN dbo.Customers c ON p.senderId = c.Id
        LEFT JOIN dbo.Apartments a ON p.apartmentId = a.Id
        WHERE p.Id = @id
      `);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy bài viết' });
    return res.json(rs.recordset[0]);
  } catch (err) {
    console.error('[GET posts/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy bài viết' });
  }
});

app.post('/posts', async (req, res) => {
  try {
    const { title, content, senderId, apartmentId, topic, status, imageUrl } = req.body || {};
    console.log('[POST posts] Received data:', { title, content: content?.substring(0, 50), senderId, apartmentId, topic, status, imageUrlLength: imageUrl?.length });
    
    if (!title || !title.trim()) {
      return res.status(400).json({ message: 'Tiêu đề không được để trống' });
    }
    
    const pool = await poolPromise;
    const nextIdRs = await pool.request().query('SELECT ISNULL(MAX(Id),0)+1 AS nextId FROM dbo.Posts');
    const nextId = nextIdRs.recordset?.[0]?.nextId || 1;
    
    // Xử lý imageUrl: giữ nguyên vì database đã hỗ trợ NVARCHAR(MAX)
    const finalImageUrl = imageUrl || '';
    
    const rs = await pool.request()
      .input('Id', sql.Int, nextId)
      .input('title', sql.NVarChar(500), title.trim())
      .input('content', sql.NVarChar(sql.MAX), content || '')
      .input('senderId', sql.Int, senderId || null)
      .input('apartmentId', sql.Int, apartmentId || null)
      .input('topic', sql.NVarChar(100), topic || '')
      .input('status', sql.NVarChar(50), status || 'pending')
      .input('imageUrl', sql.NVarChar(sql.MAX), finalImageUrl) // Dùng MAX để hỗ trợ base64 dài
      .query(`INSERT INTO dbo.Posts (Id, title, content, senderId, apartmentId, topic, status, imageUrl, createdAt)
              OUTPUT INSERTED.Id, INSERTED.title, INSERTED.content, INSERTED.senderId, INSERTED.apartmentId, INSERTED.topic, INSERTED.status, INSERTED.imageUrl, INSERTED.createdAt, INSERTED.updatedAt
              VALUES (@Id, @title, @content, @senderId, @apartmentId, @topic, @status, @imageUrl, GETDATE())`);
    
    if (!rs.recordset || rs.recordset.length === 0) {
      return res.status(500).json({ message: 'Không thể tạo bài viết' });
    }
    
    const item = rs.recordset[0];
    // Get sender and apartment names
    if (item.senderId) {
      const customerRs = await pool.request().input('id', sql.Int, item.senderId).query('SELECT name FROM dbo.Customers WHERE Id = @id');
      item.senderName = customerRs.recordset[0]?.name || '';
    } else {
      item.senderName = '';
    }
    if (item.apartmentId) {
      const apartmentRs = await pool.request().input('id', sql.Int, item.apartmentId).query('SELECT name FROM dbo.Apartments WHERE Id = @id');
      item.apartmentName = apartmentRs.recordset[0]?.name || '';
    } else {
      item.apartmentName = '';
    }
    
    return res.status(201).json(item);
  } catch (err) {
    console.error('[POST posts] error:', err);
    console.error('[POST posts] error details:', err.message, err.stack);
    return res.status(500).json({ message: 'Lỗi tạo bài viết: ' + (err.message || 'Unknown error') });
  }
});

app.put('/posts/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { title, content, senderId, apartmentId, topic, status, imageUrl } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('title', sql.NVarChar, title)
      .input('content', sql.NVarChar, content)
      .input('senderId', sql.Int, senderId || null)
      .input('apartmentId', sql.Int, apartmentId || null)
      .input('topic', sql.NVarChar, topic)
      .input('status', sql.NVarChar, status)
      .input('imageUrl', sql.NVarChar, imageUrl)
      .query(`UPDATE dbo.Posts SET 
                title = @title,
                content = @content,
                senderId = @senderId,
                apartmentId = @apartmentId,
                topic = @topic,
                status = @status,
                imageUrl = @imageUrl,
                updatedAt = GETDATE()
              OUTPUT INSERTED.Id, INSERTED.title, INSERTED.content, INSERTED.senderId, INSERTED.apartmentId, INSERTED.topic, INSERTED.status, INSERTED.imageUrl, INSERTED.createdAt, INSERTED.updatedAt
              WHERE Id = @id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy bài viết' });
    const item = rs.recordset[0];
    // Get sender and apartment names
    if (item.senderId) {
      const customerRs = await pool.request().input('senderId', sql.Int, item.senderId).query('SELECT name FROM dbo.Customers WHERE Id = @senderId');
      item.senderName = customerRs.recordset[0]?.name || '';
    } else {
      item.senderName = '';
    }
    if (item.apartmentId) {
      const apartmentRs = await pool.request().input('apartmentId', sql.Int, item.apartmentId).query('SELECT name FROM dbo.Apartments WHERE Id = @apartmentId');
      item.apartmentName = apartmentRs.recordset[0]?.name || '';
    } else {
      item.apartmentName = '';
    }
    return res.json(item);
  } catch (err) {
    console.error('[PUT posts/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật bài viết' });
  }
});

app.delete('/posts/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Posts WHERE Id = @id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE posts/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa bài viết' });
  }
});

// ===== CRUD: Comments =====
app.get('/comments', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(c.Id AS INT) AS id,
        ISNULL(c.title, '') AS title,
        ISNULL(c.content, '') AS content,
        CAST(c.creatorId AS INT) AS creatorId,
        ISNULL(cust.name, '') AS creator,
        CAST(c.apartmentId AS INT) AS apartmentId,
        ISNULL(a.name, '') AS apartmentName,
        ISNULL(c.type, '') AS type,
        ISNULL(c.status, 'pending') AS status,
        ISNULL(c.feedbacks, '[]') AS feedbacks,
        ISNULL(c.isDeletedByAdmin, 0) AS isDeletedByAdmin,
        ISNULL(c.createdAt, GETDATE()) AS createdAt,
        ISNULL(c.updatedAt, NULL) AS updatedAt
      FROM dbo.Comments c
      LEFT JOIN dbo.Customers cust ON c.creatorId = cust.Id
      LEFT JOIN dbo.Apartments a ON c.apartmentId = a.Id
      ORDER BY c.Id DESC
    `);
    const comments = rs.recordset.map(item => ({
      ...item,
      feedbacks: typeof item.feedbacks === 'string' ? JSON.parse(item.feedbacks || '[]') : (item.feedbacks || [])
    }));
    return res.json(comments);
  } catch (err) {
    console.error('[GET comments] error:', err);
    return res.json([]);
  }
});

app.get('/comments/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT 
          CAST(c.Id AS INT) AS id,
          ISNULL(c.title, '') AS title,
          ISNULL(c.content, '') AS content,
          CAST(c.creatorId AS INT) AS creatorId,
          ISNULL(cust.name, '') AS creator,
          CAST(c.apartmentId AS INT) AS apartmentId,
          ISNULL(a.name, '') AS apartmentName,
          ISNULL(c.type, '') AS type,
          ISNULL(c.status, 'pending') AS status,
          ISNULL(c.feedbacks, '[]') AS feedbacks,
          ISNULL(c.isDeletedByAdmin, 0) AS isDeletedByAdmin,
          ISNULL(c.createdAt, GETDATE()) AS createdAt,
          ISNULL(c.updatedAt, NULL) AS updatedAt
        FROM dbo.Comments c
        LEFT JOIN dbo.Customers cust ON c.creatorId = cust.Id
        LEFT JOIN dbo.Apartments a ON c.apartmentId = a.Id
        WHERE c.Id = @id
      `);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy góp ý' });
    const item = rs.recordset[0];
    item.feedbacks = typeof item.feedbacks === 'string' ? JSON.parse(item.feedbacks || '[]') : (item.feedbacks || []);
    return res.json(item);
  } catch (err) {
    console.error('[GET comments/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy góp ý' });
  }
});

app.post('/comments', async (req, res) => {
  try {
    const { title, content, creatorId, apartmentId, type, status, feedbacks } = req.body || {};
    const pool = await poolPromise;
    const nextIdRs = await pool.request().query('SELECT ISNULL(MAX(Id),0)+1 AS nextId FROM dbo.Comments');
    const nextId = nextIdRs.recordset?.[0]?.nextId || 1;
    const rs = await pool.request()
      .input('Id', sql.Int, nextId)
      .input('title', sql.NVarChar, title)
      .input('content', sql.NVarChar, content)
      .input('creatorId', sql.Int, creatorId || null)
      .input('apartmentId', sql.Int, apartmentId || null)
      .input('type', sql.NVarChar, type || '')
      .input('status', sql.NVarChar, status || 'pending')
      .input('feedbacks', sql.NVarChar, JSON.stringify(feedbacks || []))
      .query(`INSERT INTO dbo.Comments (Id, title, content, creatorId, apartmentId, type, status, feedbacks, createdAt)
              OUTPUT INSERTED.Id, INSERTED.title, INSERTED.content, INSERTED.creatorId, INSERTED.apartmentId, INSERTED.type, INSERTED.status, INSERTED.feedbacks, INSERTED.isDeletedByAdmin, INSERTED.createdAt, INSERTED.updatedAt
              VALUES (@Id, @title, @content, @creatorId, @apartmentId, @type, @status, @feedbacks, GETDATE())`);
    const item = rs.recordset[0];
    // Get creator and apartment names
    if (item.creatorId) {
      const customerRs = await pool.request().input('id', sql.Int, item.creatorId).query('SELECT name FROM dbo.Customers WHERE Id = @id');
      item.creator = customerRs.recordset[0]?.name || '';
    } else {
      item.creator = '';
    }
    if (item.apartmentId) {
      const apartmentRs = await pool.request().input('id', sql.Int, item.apartmentId).query('SELECT name FROM dbo.Apartments WHERE Id = @id');
      item.apartmentName = apartmentRs.recordset[0]?.name || '';
    } else {
      item.apartmentName = '';
    }
    item.feedbacks = typeof item.feedbacks === 'string' ? JSON.parse(item.feedbacks || '[]') : (item.feedbacks || []);
    return res.status(201).json(item);
  } catch (err) {
    console.error('[POST comments] error:', err);
    return res.status(500).json({ message: 'Lỗi tạo góp ý' });
  }
});

app.put('/comments/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    const updateFields = [];
    const request = pool.request().input('id', sql.Int, id);
    
    if (req.body.title !== undefined) {
      updateFields.push('title = @title');
      request.input('title', sql.NVarChar, req.body.title);
    }
    if (req.body.content !== undefined) {
      updateFields.push('content = @content');
      request.input('content', sql.NVarChar, req.body.content);
    }
    if (req.body.creatorId !== undefined) {
      updateFields.push('creatorId = @creatorId');
      request.input('creatorId', sql.Int, req.body.creatorId || null);
    }
    if (req.body.apartmentId !== undefined) {
      updateFields.push('apartmentId = @apartmentId');
      request.input('apartmentId', sql.Int, req.body.apartmentId || null);
    }
    if (req.body.status !== undefined) {
      updateFields.push('status = @status');
      request.input('status', sql.NVarChar, req.body.status);
    }
    if (req.body.isDeletedByAdmin !== undefined) {
      updateFields.push('isDeletedByAdmin = @isDeletedByAdmin');
      request.input('isDeletedByAdmin', sql.Bit, req.body.isDeletedByAdmin ? 1 : 0);
    }
    if (req.body.feedbacks !== undefined) {
      updateFields.push('feedbacks = @feedbacks');
      request.input('feedbacks', sql.NVarChar, JSON.stringify(req.body.feedbacks || []));
    }
    
    updateFields.push('updatedAt = GETDATE()');
    
    const rs = await request.query(`UPDATE dbo.Comments SET ${updateFields.join(', ')}
              OUTPUT INSERTED.Id, INSERTED.title, INSERTED.content, INSERTED.creatorId, INSERTED.apartmentId, INSERTED.type, INSERTED.status, INSERTED.feedbacks, INSERTED.isDeletedByAdmin, INSERTED.createdAt, INSERTED.updatedAt
              WHERE Id = @id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy góp ý' });
    const item = rs.recordset[0];
    // Get creator and apartment names
    if (item.creatorId) {
      const customerRs = await pool.request().input('creatorId', sql.Int, item.creatorId).query('SELECT name FROM dbo.Customers WHERE Id = @creatorId');
      item.creator = customerRs.recordset[0]?.name || '';
    } else {
      item.creator = '';
    }
    if (item.apartmentId) {
      const apartmentRs = await pool.request().input('apartmentId', sql.Int, item.apartmentId).query('SELECT name FROM dbo.Apartments WHERE Id = @apartmentId');
      item.apartmentName = apartmentRs.recordset[0]?.name || '';
    } else {
      item.apartmentName = '';
    }
    item.feedbacks = typeof item.feedbacks === 'string' ? JSON.parse(item.feedbacks || '[]') : (item.feedbacks || []);
    return res.json(item);
  } catch (err) {
    console.error('[PUT comments/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật góp ý' });
  }
});

app.delete('/comments/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Comments WHERE Id = @id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE comments/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa góp ý' });
  }
});

// ===== CRUD: Notifications =====
app.get('/notifications', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(n.Id AS INT) AS id,
        ISNULL(n.title, '') AS title,
        ISNULL(n.content, '') AS content,
        ISNULL(n.type, 'Chung') AS type,
        CAST(n.senderId AS BIGINT) AS senderId,
        ISNULL(u.fullName, '') AS sender,
        CAST(n.buildingId AS INT) AS buildingId,
        ISNULL(b.name, '') AS buildingName,
        ISNULL(n.images, '[]') AS images,
        ISNULL(n.sendDate, GETDATE()) AS sendDate,
        ISNULL(n.isActive, 1) AS isActive,
        ISNULL(n.editedToId, NULL) AS editedToId,
        ISNULL(n.createdAt, GETDATE()) AS createdAt,
        ISNULL(n.updatedAt, NULL) AS updatedAt
      FROM dbo.Notifications n
      LEFT JOIN dbo.Users u ON n.senderId = u.Id
      LEFT JOIN dbo.Buildings b ON n.buildingId = b.Id
      ORDER BY n.Id DESC
    `);
    const notifications = rs.recordset.map(item => ({
      ...item,
      images: typeof item.images === 'string' ? JSON.parse(item.images || '[]') : (item.images || [])
    }));
    return res.json(notifications);
  } catch (err) {
    console.error('[GET notifications] error:', err);
    return res.json([]);
  }
});

app.get('/notifications/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT 
          CAST(n.Id AS INT) AS id,
          ISNULL(n.title, '') AS title,
          ISNULL(n.content, '') AS content,
          ISNULL(n.type, 'Chung') AS type,
          CAST(n.senderId AS BIGINT) AS senderId,
          ISNULL(u.fullName, '') AS sender,
          CAST(n.buildingId AS INT) AS buildingId,
          ISNULL(b.name, '') AS buildingName,
          ISNULL(n.images, '[]') AS images,
          ISNULL(n.sendDate, GETDATE()) AS sendDate,
          ISNULL(n.isActive, 1) AS isActive,
          ISNULL(n.editedToId, NULL) AS editedToId,
          ISNULL(n.createdAt, GETDATE()) AS createdAt,
          ISNULL(n.updatedAt, NULL) AS updatedAt
        FROM dbo.Notifications n
        LEFT JOIN dbo.Users u ON n.senderId = u.Id
        LEFT JOIN dbo.Buildings b ON n.buildingId = b.Id
        WHERE n.Id = @id
      `);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy thông báo' });
    const item = rs.recordset[0];
    item.images = typeof item.images === 'string' ? JSON.parse(item.images || '[]') : (item.images || []);
    return res.json(item);
  } catch (err) {
    console.error('[GET notifications/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy thông báo' });
  }
});

app.post('/notifications', async (req, res) => {
  try {
    const { title, content, type, senderId, buildingId, images, sendDate, isActive } = req.body || {};
    const pool = await poolPromise;
    const nextIdRs = await pool.request().query('SELECT ISNULL(MAX(Id),0)+1 AS nextId FROM dbo.Notifications');
    const nextId = nextIdRs.recordset?.[0]?.nextId || 1;
    const rs = await pool.request()
      .input('Id', sql.Int, nextId)
      .input('title', sql.NVarChar, title)
      .input('content', sql.NVarChar, content)
      .input('type', sql.NVarChar, type || 'Chung')
      .input('senderId', sql.BigInt, senderId || null)
      .input('buildingId', sql.Int, buildingId || null)
      .input('images', sql.NVarChar, JSON.stringify(images || []))
      .input('sendDate', sql.DateTime2, sendDate ? new Date(sendDate) : new Date())
      .input('isActive', sql.Bit, isActive !== false ? 1 : 0)
      .query(`INSERT INTO dbo.Notifications (Id, title, content, type, senderId, buildingId, images, sendDate, isActive, createdAt)
              OUTPUT INSERTED.Id, INSERTED.title, INSERTED.content, INSERTED.type, INSERTED.senderId, INSERTED.buildingId, INSERTED.images, INSERTED.sendDate, INSERTED.isActive, INSERTED.editedToId, INSERTED.createdAt, INSERTED.updatedAt
              VALUES (@Id, @title, @content, @type, @senderId, @buildingId, @images, @sendDate, @isActive, GETDATE())`);
    const item = rs.recordset[0];
    // Get sender and building names
    if (item.senderId) {
      const userRs = await pool.request().input('id', sql.BigInt, item.senderId).query('SELECT fullName FROM dbo.Users WHERE Id = @id');
      item.sender = userRs.recordset[0]?.fullName || '';
    } else {
      item.sender = '';
    }
    if (item.buildingId) {
      const buildingRs = await pool.request().input('id', sql.Int, item.buildingId).query('SELECT name FROM dbo.Buildings WHERE Id = @id');
      item.buildingName = buildingRs.recordset[0]?.name || '';
    } else {
      item.buildingName = '';
    }
    item.images = typeof item.images === 'string' ? JSON.parse(item.images || '[]') : (item.images || []);
    return res.status(201).json(item);
  } catch (err) {
    console.error('[POST notifications] error:', err);
    return res.status(500).json({ message: 'Lỗi tạo thông báo' });
  }
});

app.put('/notifications/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { title, content, type, senderId, buildingId, images, sendDate, isActive, editedToId, previousNotificationId } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('title', sql.NVarChar, title)
      .input('content', sql.NVarChar, content)
      .input('type', sql.NVarChar, type)
      .input('senderId', sql.BigInt, senderId || null)
      .input('buildingId', sql.Int, buildingId || null)
      .input('images', sql.NVarChar, JSON.stringify(images || []))
      .input('sendDate', sql.DateTime2, sendDate ? new Date(sendDate) : null)
      .input('isActive', sql.Bit, isActive !== false ? 1 : 0)
      .input('editedToId', sql.Int, editedToId || previousNotificationId || null)
      .query(`UPDATE dbo.Notifications SET 
                title = @title,
                content = @content,
                type = @type,
                senderId = @senderId,
                buildingId = @buildingId,
                images = @images,
                sendDate = @sendDate,
                isActive = @isActive,
                editedToId = @editedToId,
                updatedAt = GETDATE()
              OUTPUT INSERTED.Id, INSERTED.title, INSERTED.content, INSERTED.type, INSERTED.senderId, INSERTED.buildingId, INSERTED.images, INSERTED.sendDate, INSERTED.isActive, INSERTED.editedToId, INSERTED.createdAt, INSERTED.updatedAt
              WHERE Id = @id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy thông báo' });
    const item = rs.recordset[0];
    // Get sender and building names
    if (item.senderId) {
      const userRs = await pool.request().input('senderId', sql.BigInt, item.senderId).query('SELECT fullName FROM dbo.Users WHERE Id = @senderId');
      item.sender = userRs.recordset[0]?.fullName || '';
    } else {
      item.sender = '';
    }
    if (item.buildingId) {
      const buildingRs = await pool.request().input('buildingId', sql.Int, item.buildingId).query('SELECT name FROM dbo.Buildings WHERE Id = @buildingId');
      item.buildingName = buildingRs.recordset[0]?.name || '';
    } else {
      item.buildingName = '';
    }
    item.images = typeof item.images === 'string' ? JSON.parse(item.images || '[]') : (item.images || []);
    return res.json(item);
  } catch (err) {
    console.error('[PUT notifications/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật thông báo' });
  }
});

app.delete('/notifications/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Notifications WHERE Id = @id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE notifications/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa thông báo' });
  }
});

// ===== CRUD: Votes =====
app.get('/votes', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(v.Id AS INT) AS Id,
        ISNULL(v.Title, '') AS Title,
        ISNULL(v.StartDate, GETDATE()) AS StartDate,
        ISNULL(v.EndDate, GETDATE()) AS EndDate,
        CAST(v.CreatedById AS BIGINT) AS CreatedById,
        ISNULL(u.fullName, '') AS CreatedBy,
        CAST(v.buildingId AS INT) AS buildingId,
        ISNULL(b.name, '') AS buildingName,
        ISNULL(v.createdAt, GETDATE()) AS createdAt,
        ISNULL(v.updatedAt, NULL) AS updatedAt
      FROM dbo.Votes v
      LEFT JOIN dbo.Users u ON v.CreatedById = u.Id
      LEFT JOIN dbo.Buildings b ON v.buildingId = b.Id
      ORDER BY v.Id DESC
    `);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET votes] error:', err);
    return res.json([]);
  }
});

app.get('/votes/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT 
          CAST(v.Id AS INT) AS Id,
          ISNULL(v.Title, '') AS Title,
          ISNULL(v.StartDate, GETDATE()) AS StartDate,
          ISNULL(v.EndDate, GETDATE()) AS EndDate,
          CAST(v.CreatedById AS BIGINT) AS CreatedById,
          ISNULL(u.fullName, '') AS CreatedBy,
          CAST(v.buildingId AS INT) AS buildingId,
          ISNULL(b.name, '') AS buildingName,
          ISNULL(v.createdAt, GETDATE()) AS createdAt,
          ISNULL(v.updatedAt, NULL) AS updatedAt
        FROM dbo.Votes v
        LEFT JOIN dbo.Users u ON v.CreatedById = u.Id
        LEFT JOIN dbo.Buildings b ON v.buildingId = b.Id
        WHERE v.Id = @id
      `);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy biểu quyết' });
    return res.json(rs.recordset[0]);
  } catch (err) {
    console.error('[GET votes/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi lấy biểu quyết' });
  }
});

app.post('/votes', async (req, res) => {
  try {
    const { Title, StartDate, EndDate, CreatedById, buildingId } = req.body || {};
    const pool = await poolPromise;
    const nextIdRs = await pool.request().query('SELECT ISNULL(MAX(Id),0)+1 AS nextId FROM dbo.Votes');
    const nextId = nextIdRs.recordset?.[0]?.nextId || 1;
    const rs = await pool.request()
      .input('Id', sql.Int, nextId)
      .input('Title', sql.NVarChar, Title)
      .input('StartDate', sql.DateTime2, StartDate ? new Date(StartDate) : new Date())
      .input('EndDate', sql.DateTime2, EndDate ? new Date(EndDate) : new Date())
      .input('CreatedById', sql.BigInt, CreatedById || null)
      .input('buildingId', sql.Int, buildingId || null)
      .query(`INSERT INTO dbo.Votes (Id, Title, StartDate, EndDate, CreatedById, buildingId, createdAt)
              OUTPUT INSERTED.Id, INSERTED.Title, INSERTED.StartDate, INSERTED.EndDate, INSERTED.CreatedById, INSERTED.buildingId, INSERTED.createdAt, INSERTED.updatedAt
              VALUES (@Id, @Title, @StartDate, @EndDate, @CreatedById, @buildingId, GETDATE())`);
    const item = rs.recordset[0];
    // Get CreatedBy and building names
    if (item.CreatedById) {
      const userRs = await pool.request().input('id', sql.BigInt, item.CreatedById).query('SELECT fullName FROM dbo.Users WHERE Id = @id');
      item.CreatedBy = userRs.recordset[0]?.fullName || '';
    } else {
      item.CreatedBy = '';
    }
    if (item.buildingId) {
      const buildingRs = await pool.request().input('id', sql.Int, item.buildingId).query('SELECT name FROM dbo.Buildings WHERE Id = @id');
      item.buildingName = buildingRs.recordset[0]?.name || '';
    } else {
      item.buildingName = '';
    }
    return res.status(201).json(item);
  } catch (err) {
    console.error('[POST votes] error:', err);
    return res.status(500).json({ message: 'Lỗi tạo biểu quyết' });
  }
});

app.put('/votes/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { Title, StartDate, EndDate, CreatedById, buildingId } = req.body || {};
    const pool = await poolPromise;
    const rs = await pool.request()
      .input('id', sql.Int, id)
      .input('Title', sql.NVarChar, Title)
      .input('StartDate', sql.DateTime2, StartDate ? new Date(StartDate) : null)
      .input('EndDate', sql.DateTime2, EndDate ? new Date(EndDate) : null)
      .input('CreatedById', sql.BigInt, CreatedById || null)
      .input('buildingId', sql.Int, buildingId || null)
      .query(`UPDATE dbo.Votes SET 
                Title = @Title,
                StartDate = @StartDate,
                EndDate = @EndDate,
                CreatedById = @CreatedById,
                buildingId = @buildingId,
                updatedAt = GETDATE()
              OUTPUT INSERTED.Id, INSERTED.Title, INSERTED.StartDate, INSERTED.EndDate, INSERTED.CreatedById, INSERTED.buildingId, INSERTED.createdAt, INSERTED.updatedAt
              WHERE Id = @id`);
    if (!rs.recordset.length) return res.status(404).json({ message: 'Không tìm thấy biểu quyết' });
    const item = rs.recordset[0];
    // Get CreatedBy and building names
    if (item.CreatedById) {
      const userRs = await pool.request().input('CreatedById', sql.BigInt, item.CreatedById).query('SELECT fullName FROM dbo.Users WHERE Id = @CreatedById');
      item.CreatedBy = userRs.recordset[0]?.fullName || '';
    } else {
      item.CreatedBy = '';
    }
    if (item.buildingId) {
      const buildingRs = await pool.request().input('buildingId', sql.Int, item.buildingId).query('SELECT name FROM dbo.Buildings WHERE Id = @buildingId');
      item.buildingName = buildingRs.recordset[0]?.name || '';
    } else {
      item.buildingName = '';
    }
    return res.json(item);
  } catch (err) {
    console.error('[PUT votes/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi cập nhật biểu quyết' });
  }
});

app.delete('/votes/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('DELETE FROM dbo.Votes WHERE Id = @id');
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[DELETE votes/:id] error:', err);
    return res.status(500).json({ message: 'Lỗi xóa biểu quyết' });
  }
});

// ===== CRUD: VoteResults =====
app.get('/vote-results', async (req, res) => {
  try {
    const pool = await poolPromise;
    const rs = await pool.request().query(`
      SELECT 
        CAST(vr.Id AS INT) AS id,
        CAST(vr.VoteId AS INT) AS VoteId,
        ISNULL(v.Title, '') AS voteTitle,
        CAST(vr.UserId AS BIGINT) AS UserId,
        ISNULL(u.fullName, '') AS userName,
        CAST(vr.ResidentId AS INT) AS ResidentId,
        ISNULL(c.name, '') AS residentName,
        ISNULL(vr.choice, '') AS choice,
        ISNULL(vr.createdAt, GETDATE()) AS createdAt
      FROM dbo.VoteResults vr
      LEFT JOIN dbo.Votes v ON vr.VoteId = v.Id
      LEFT JOIN dbo.Users u ON vr.UserId = u.Id
      LEFT JOIN dbo.Customers c ON vr.ResidentId = c.Id
      ORDER BY vr.createdAt DESC
    `);
    return res.json(rs.recordset);
  } catch (err) {
    console.error('[GET vote-results] error:', err);
    return res.json([]);
  }
});

// Start server (port align with frontend sql default 3002)
const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  console.log(`✓ SQL Server API đang chạy tại http://localhost:${PORT}`);
});


