------------------------------------------------------------
-- 0. Drop database if exists (FULL RECREATE)
------------------------------------------------------------
IF DB_ID(N'QUANLYTHUCHI') IS NOT NULL
BEGIN
    ALTER DATABASE QUANLYTHUCHI SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE QUANLYTHUCHI;
END
GO

CREATE DATABASE QUANLYTHUCHI;
GO

USE QUANLYTHUCHI;
GO

------------------------------------------------------------
-- 2. CREATE TABLES (Parent tables first, Child tables last)
------------------------------------------------------------

-- CATEGORIES (no dependencies)
CREATE TABLE dbo.Categories
(
  Id INT NOT NULL PRIMARY KEY,
  name NVARCHAR(255) NOT NULL,
  type NVARCHAR(50) NOT NULL,
  description NVARCHAR(4000) NULL
);
CREATE INDEX IX_Categories_Type ON dbo.Categories(type);
CREATE UNIQUE INDEX UX_Categories_Name_Type ON dbo.Categories(name, type);
GO

-- CUSTOMERS (no dependencies)
CREATE TABLE dbo.Customers
(
  Id INT NOT NULL PRIMARY KEY,
  name NVARCHAR(255) NOT NULL,
  email NVARCHAR(255) NULL,
  phone NVARCHAR(50) NULL,
  address NVARCHAR(4000) NULL
);
CREATE INDEX IX_Customers_Email ON dbo.Customers(email);
CREATE INDEX IX_Customers_Name ON dbo.Customers(name);
GO

-- BUILDINGS (no dependencies)
CREATE TABLE dbo.Buildings
(
  Id INT NOT NULL PRIMARY KEY,
  name NVARCHAR(255) NOT NULL,
  address NVARCHAR(4000) NULL,
  floors NVARCHAR(50) NULL,
  totalApartments NVARCHAR(50) NULL,
  constructionYear NVARCHAR(50) NULL,
  status NVARCHAR(50) NULL
);
CREATE INDEX IX_Buildings_Status ON dbo.Buildings(status);
GO

-- USERS (no dependencies)
CREATE TABLE dbo.Users
(
  Id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  fullName NVARCHAR(255) NULL,
  email NVARCHAR(255) NULL,
  password NVARCHAR(255) NULL,
  role NVARCHAR(50) NULL,
  CreatedAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  UpdatedAt DATETIME2(7) NULL
);
CREATE UNIQUE INDEX UX_Users_Email ON dbo.Users(email) WHERE email IS NOT NULL;
CREATE INDEX IX_Users_Role ON dbo.Users(role);
GO

-- APARTMENTS (depends on: Customers, Buildings)
CREATE TABLE dbo.Apartments
(
  Id INT NOT NULL PRIMARY KEY,
  name NVARCHAR(100) NOT NULL,
  floor NVARCHAR(50) NULL,
  buildingId INT NULL,
  area DECIMAL(18,4) NULL,
  rooms NVARCHAR(50) NULL,
  customerId INT NULL,
  CONSTRAINT FK_Apts_Customers FOREIGN KEY (customerId) REFERENCES dbo.Customers(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Apts_Buildings FOREIGN KEY (buildingId) REFERENCES dbo.Buildings(Id) ON DELETE SET NULL
);
CREATE INDEX IX_Apartments_CustomerId ON dbo.Apartments(customerId);
CREATE INDEX IX_Apartments_BuildingId ON dbo.Apartments(buildingId);
GO

-- INVOICES (depends on: Customers, Apartments)
CREATE TABLE dbo.Invoices
(
  Id INT NOT NULL PRIMARY KEY,
  invoiceNumber NVARCHAR(100) NULL,
  customerId INT NULL,
  apartmentId INT NULL,
  issueDate DATE NOT NULL,
  dueDate DATE NOT NULL,
  status NVARCHAR(50) NULL,
  totalAmount DECIMAL(18,2) NULL,
  paidAmount DECIMAL(18,2) NULL,
  paidDate DATE NULL,
  notes NVARCHAR(4000) NULL,
  CONSTRAINT FK_Invoices_Customers FOREIGN KEY (customerId) REFERENCES dbo.Customers(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Invoices_Apartments FOREIGN KEY (apartmentId) REFERENCES dbo.Apartments(Id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX UX_Invoices_InvoiceNumber ON dbo.Invoices(invoiceNumber) WHERE invoiceNumber IS NOT NULL;
CREATE INDEX IX_Invoices_Status ON dbo.Invoices(status);
CREATE INDEX IX_Invoices_IssueDate ON dbo.Invoices(issueDate);
CREATE INDEX IX_Invoices_DueDate ON dbo.Invoices(dueDate);
GO

-- INVOICE ITEMS (depends on: Invoices, Categories)
CREATE TABLE dbo.InvoiceItems
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  invoiceId INT NOT NULL,
  description NVARCHAR(255) NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  categoryId INT NULL,
  CONSTRAINT FK_InvoiceItems_Invoices FOREIGN KEY (invoiceId) REFERENCES dbo.Invoices(Id) ON DELETE CASCADE,
  CONSTRAINT FK_InvoiceItems_Categories FOREIGN KEY (categoryId) REFERENCES dbo.Categories(Id) ON DELETE SET NULL
);
CREATE INDEX IX_InvoiceItems_InvoiceId ON dbo.InvoiceItems(invoiceId);
GO

-- CONTRACTORS (no dependencies)
CREATE TABLE dbo.Contractors
(
  Id INT NOT NULL PRIMARY KEY,
  name NVARCHAR(255) NOT NULL,
  taxCode NVARCHAR(100) NULL,
  address NVARCHAR(4000) NULL,
  phone NVARCHAR(50) NULL,
  email NVARCHAR(255) NULL,
  representativeName NVARCHAR(255) NULL,
  representativePosition NVARCHAR(255) NULL,
  status NVARCHAR(50) NULL
);
CREATE INDEX IX_Contractors_Name ON dbo.Contractors(name);
CREATE INDEX IX_Contractors_Status ON dbo.Contractors(status);
GO

-- TENDERS (depends on: Users) - Gộp tất cả cột audit và constraint
CREATE TABLE dbo.Tenders
(
  Id INT NOT NULL PRIMARY KEY,
  code NVARCHAR(100) NULL,
  name NVARCHAR(255) NOT NULL,
  description NVARCHAR(4000) NULL,
  estimatedBudget DECIMAL(18,2) NULL,
  startDate DATE NULL,
  endDate DATE NULL,
  status NVARCHAR(50) NULL DEFAULT 'DRAFT',
  createdBy BIGINT NULL,
  createdAt DATE NULL,
  closedAt DATETIME NULL,
  gradingStartedAt DATETIME NULL,
  awardedAt DATETIME NULL,
  cancelledAt DATETIME NULL,
  cancelledReason NVARCHAR(1000) NULL,
  CONSTRAINT FK_Tenders_Users FOREIGN KEY (createdBy) REFERENCES dbo.Users(Id) ON DELETE SET NULL,
  CONSTRAINT CK_Tenders_Status CHECK (status IN ('DRAFT', 'OPEN', 'CLOSED', 'GRADING', 'PENDING_APPROVAL', 'AWARDED', 'CANCELLED'))
);
CREATE UNIQUE INDEX UX_Tenders_Code ON dbo.Tenders(code) WHERE code IS NOT NULL;
CREATE INDEX IX_Tenders_Status ON dbo.Tenders(status);
GO

-- TENDER DOCUMENTS (depends on: Tenders)
CREATE TABLE dbo.TenderDocuments
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  tenderId INT NOT NULL,
  [value] NVARCHAR(4000) NULL,
  CONSTRAINT FK_TenderDocuments_Tenders FOREIGN KEY (tenderId) REFERENCES dbo.Tenders(Id) ON DELETE CASCADE
);
CREATE INDEX IX_TenderDocuments_TenderId ON dbo.TenderDocuments(tenderId);
GO

-- TENDER CRITERIA (depends on: Tenders, Users)
CREATE TABLE dbo.TenderCriteria
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  tenderId INT NOT NULL,
  Name NVARCHAR(255) NOT NULL,
  Description NVARCHAR(1000) NULL,
  MaxScore DECIMAL(18,2) NOT NULL CHECK (MaxScore > 0),
  Weight DECIMAL(5,2) NOT NULL CHECK (Weight >= 0 AND Weight <= 100),
  Type NVARCHAR(20) NOT NULL CHECK (Type IN ('TECHNICAL', 'FINANCIAL')),
  [Order] INT NULL DEFAULT 0,
  IsActive BIT NOT NULL DEFAULT 1,
  CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
  UpdatedAt DATETIME NULL,
  CreatedBy BIGINT NULL,
  CONSTRAINT FK_TenderCriteria_Tenders FOREIGN KEY (tenderId) REFERENCES dbo.Tenders(Id) ON DELETE CASCADE,
  CONSTRAINT FK_TenderCriteria_Users FOREIGN KEY (CreatedBy) REFERENCES dbo.Users(Id) ON DELETE SET NULL
);
CREATE INDEX IX_TenderCriteria_TenderId ON dbo.TenderCriteria(tenderId);
CREATE INDEX IX_TenderCriteria_Type ON dbo.TenderCriteria(Type);
CREATE INDEX IX_TenderCriteria_IsActive ON dbo.TenderCriteria(IsActive);
GO

-- BIDS (depends on: Tenders, Contractors, Users) - Gộp tất cả cột mới
CREATE TABLE dbo.Bids
(
  Id INT NOT NULL PRIMARY KEY,
  tenderId INT NOT NULL,
  contractorId INT NOT NULL,
  bidAmount DECIMAL(18,2) NOT NULL,
  bidDate DATE NOT NULL,
  technicalScore DECIMAL(18,4) NULL,
  financialScore DECIMAL(18,4) NULL,
  totalScore DECIMAL(18,4) NULL,
  ranking INT NULL,
  isWinner BIT DEFAULT 0,
  awardedAt DATETIME NULL,
  awardedBy BIGINT NULL,
  status NVARCHAR(50) NULL,
  CONSTRAINT FK_Bids_Tenders FOREIGN KEY (tenderId) REFERENCES dbo.Tenders(Id) ON DELETE CASCADE,
  CONSTRAINT FK_Bids_Contractors FOREIGN KEY (contractorId) REFERENCES dbo.Contractors(Id) ON DELETE CASCADE,
  CONSTRAINT FK_Bids_AwardedBy FOREIGN KEY (awardedBy) REFERENCES dbo.Users(Id) ON DELETE SET NULL
);
CREATE INDEX IX_Bids_TenderId ON dbo.Bids(tenderId);
CREATE INDEX IX_Bids_ContractorId ON dbo.Bids(contractorId);
CREATE INDEX IX_Bids_Status ON dbo.Bids(status);
CREATE INDEX IX_Bids_TotalScore ON dbo.Bids(totalScore);
CREATE INDEX IX_Bids_Ranking ON dbo.Bids(ranking);
CREATE INDEX IX_Bids_IsWinner ON dbo.Bids(isWinner);
GO

-- BID CRITERIA SCORES (depends on: Bids, TenderCriteria, Users)
CREATE TABLE dbo.BidCriteriaScores
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  bidId INT NOT NULL,
  criteriaId INT NOT NULL,
  score DECIMAL(18,2) NOT NULL CHECK (score >= 0),
  notes NVARCHAR(1000) NULL,
  scoredBy BIGINT NULL,
  scoredAt DATETIME NOT NULL DEFAULT GETDATE(),
  CONSTRAINT FK_BidCriteriaScores_Bids FOREIGN KEY (bidId) REFERENCES dbo.Bids(Id) ON DELETE CASCADE,
  CONSTRAINT FK_BidCriteriaScores_TenderCriteria FOREIGN KEY (criteriaId) REFERENCES dbo.TenderCriteria(Id) ON DELETE NO ACTION,
  CONSTRAINT FK_BidCriteriaScores_Users FOREIGN KEY (scoredBy) REFERENCES dbo.Users(Id) ON DELETE SET NULL,
  CONSTRAINT UQ_BidCriteriaScores_BidCriteria UNIQUE (bidId, criteriaId)
);
CREATE INDEX IX_BidCriteriaScores_BidId ON dbo.BidCriteriaScores(bidId);
CREATE INDEX IX_BidCriteriaScores_CriteriaId ON dbo.BidCriteriaScores(criteriaId);
CREATE INDEX IX_BidCriteriaScores_ScoredBy ON dbo.BidCriteriaScores(scoredBy);
GO

-- EMPLOYEE SALARIES (depends on: Users, Transactions - circular dependency, FK to Transactions added later)
CREATE TABLE dbo.EmployeeSalaries
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  employeeId BIGINT NOT NULL,
  [month] INT NOT NULL,
  [year] INT NOT NULL,
  bankName NVARCHAR(255) NULL,
  bankAccountNumber NVARCHAR(100) NULL,
  transferReference NVARCHAR(255) NULL,
  baseSalary DECIMAL(18,2) NOT NULL DEFAULT 0,
  allowances DECIMAL(18,2) NOT NULL DEFAULT 0,
  deductions DECIMAL(18,2) NOT NULL DEFAULT 0,
  netSalary DECIMAL(18,2) NOT NULL,
  standardWorkingDays FLOAT DEFAULT 26 NOT NULL,
  actualWorkingDays FLOAT NULL,
  paymentDate DATE NULL,
  transactionId INT NULL,
  status NVARCHAR(50) NOT NULL DEFAULT N'pending',
  allowanceDetails NVARCHAR(MAX) NULL,
  deductionDetails NVARCHAR(MAX) NULL,
  description NVARCHAR(4000) NULL,
  notes NVARCHAR(4000) NULL,
  approvedAt DATETIME2(7) NULL,
  approvedById BIGINT NULL,
  paidAt DATETIME2(7) NULL,
  paidById BIGINT NULL,
  acknowledgedAt DATETIME2(7) NULL,
  acknowledgedById BIGINT NULL,
  CreatedAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  UpdatedAt DATETIME2(7) NULL,
  CONSTRAINT FK_EmployeeSalaries_Users FOREIGN KEY (employeeId) REFERENCES dbo.Users(Id) ON DELETE CASCADE,
  CONSTRAINT FK_EmployeeSalaries_ApprovedBy FOREIGN KEY (approvedById) REFERENCES dbo.Users(Id),
  CONSTRAINT FK_EmployeeSalaries_PaidBy FOREIGN KEY (paidById) REFERENCES dbo.Users(Id),
  CONSTRAINT FK_EmployeeSalaries_AcknowledgedBy FOREIGN KEY (acknowledgedById) REFERENCES dbo.Users(Id)
);
GO

-- Indexes
CREATE INDEX IX_EmployeeSalaries_EmployeeId ON dbo.EmployeeSalaries(employeeId);
CREATE INDEX IX_EmployeeSalaries_MonthYear ON dbo.EmployeeSalaries([month], [year]);
CREATE INDEX IX_EmployeeSalaries_Status ON dbo.EmployeeSalaries(status);
CREATE INDEX IX_EmployeeSalaries_TransactionId ON dbo.EmployeeSalaries(transactionId);
CREATE UNIQUE INDEX UX_EmployeeSalaries_Employee_Month_Year ON dbo.EmployeeSalaries(employeeId, [month], [year]);
GO

-- TRANSACTIONS (depends on: Categories, Invoices, Bids, Tenders, Contractors, EmployeeSalaries, Apartments, Customers) - Gộp tất cả FK
CREATE TABLE dbo.Transactions
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  amount DECIMAL(18,2) NOT NULL,
  [date] DATE NOT NULL,
  categoryId INT NULL,
  description NVARCHAR(4000) NULL,
  [type] NVARCHAR(50) NOT NULL,
  invoiceId INT NULL,
  bidId INT NULL,
  tenderId INT NULL,
  contractorId INT NULL,
  employeeSalaryId INT NULL,
  status NVARCHAR(50) NULL,
  apartmentId INT NULL,
  customerId INT NULL,
  CONSTRAINT FK_Transactions_Categories FOREIGN KEY (categoryId) REFERENCES dbo.Categories(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Transactions_Invoices FOREIGN KEY (invoiceId) REFERENCES dbo.Invoices(Id) ON DELETE CASCADE,
  CONSTRAINT FK_Transactions_Bids FOREIGN KEY (bidId) REFERENCES dbo.Bids(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Transactions_Tenders FOREIGN KEY (tenderId) REFERENCES dbo.Tenders(Id) ON DELETE NO ACTION,
  CONSTRAINT FK_Transactions_Contractors FOREIGN KEY (contractorId) REFERENCES dbo.Contractors(Id) ON DELETE NO ACTION,
  CONSTRAINT FK_Transactions_EmployeeSalaries FOREIGN KEY (employeeSalaryId) REFERENCES dbo.EmployeeSalaries(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Transactions_Apartments FOREIGN KEY (apartmentId) REFERENCES dbo.Apartments(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Transactions_Customers FOREIGN KEY (customerId) REFERENCES dbo.Customers(Id) ON DELETE SET NULL
);
CREATE INDEX IX_Transactions_Date ON dbo.Transactions([date]);
CREATE INDEX IX_Transactions_Type ON dbo.Transactions([type]);
CREATE INDEX IX_Transactions_CategoryId ON dbo.Transactions(categoryId);
CREATE INDEX IX_Transactions_InvoiceId ON dbo.Transactions(invoiceId);
CREATE INDEX IX_Transactions_EmployeeSalaryId ON dbo.Transactions(employeeSalaryId);
GO

-- Add FK from EmployeeSalaries to Transactions (circular dependency resolved)
ALTER TABLE dbo.EmployeeSalaries
  ADD CONSTRAINT FK_EmployeeSalaries_Transactions FOREIGN KEY (transactionId) REFERENCES dbo.Transactions(Id) ON DELETE SET NULL;
GO

-- REPORTS (no dependencies)
CREATE TABLE dbo.Reports
(
  Id INT NOT NULL PRIMARY KEY,
  month INT NOT NULL,
  [year] INT NOT NULL,
  totalIncome DECIMAL(18,2) NOT NULL,
  totalExpense DECIMAL(18,2) NOT NULL,
  balance DECIMAL(18,2) NOT NULL
);
CREATE UNIQUE INDEX UX_Reports_MonthYear ON dbo.Reports(month, [year]);
GO

-- REPORT DETAILS (depends on: Reports)
CREATE TABLE dbo.ReportDetails
(
  Id INT NOT NULL PRIMARY KEY,
  reportId INT NOT NULL,
  CONSTRAINT FK_ReportDetails_Reports FOREIGN KEY (reportId) REFERENCES dbo.Reports(Id) ON DELETE CASCADE
);
CREATE INDEX IX_ReportDetails_ReportId ON dbo.ReportDetails(reportId);
GO

-- REPORT CATEGORY DETAILS (depends on: ReportDetails, Categories)
CREATE TABLE dbo.ReportCategoryDetails
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  reportDetailId INT NOT NULL,
  categoryId INT NULL,
  categoryName NVARCHAR(255) NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  [type] NVARCHAR(50) NULL,
  CONSTRAINT FK_RCD_ReportDetails FOREIGN KEY (reportDetailId) REFERENCES dbo.ReportDetails(Id) ON DELETE CASCADE,
  CONSTRAINT FK_RCD_Categories FOREIGN KEY (categoryId) REFERENCES dbo.Categories(Id) ON DELETE SET NULL
);
CREATE INDEX IX_RCD_ReportDetailId ON dbo.ReportCategoryDetails(reportDetailId);
CREATE INDEX IX_RCD_CategoryId ON dbo.ReportCategoryDetails(categoryId);
GO

-- REPORT INVOICE SUMMARY (depends on: ReportDetails)
CREATE TABLE dbo.ReportInvoiceSummary
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  reportDetailId INT NOT NULL UNIQUE,
  totalIssued DECIMAL(18,2) NOT NULL,
  totalPaid DECIMAL(18,2) NOT NULL,
  totalOverdue DECIMAL(18,2) NOT NULL,
  collectionRate DECIMAL(18,4) NOT NULL,
  CONSTRAINT FK_RIS_ReportDetails FOREIGN KEY (reportDetailId) REFERENCES dbo.ReportDetails(Id) ON DELETE CASCADE
);
GO

-- TAX TYPES (no dependencies)
CREATE TABLE dbo.TaxTypes
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  Code NVARCHAR(50) NOT NULL UNIQUE,
  Name NVARCHAR(255) NOT NULL,
  DefaultRate DECIMAL(5,2) NOT NULL,
  DefaultDirection NVARCHAR(10) NOT NULL,
  IsActive BIT NOT NULL DEFAULT 1
);
GO

-- TAX RULES (depends on: TaxTypes, Categories)
CREATE TABLE dbo.TaxRules
(
  Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  Name NVARCHAR(255) NOT NULL,
  CategoryID INT NOT NULL,
  TaxTypeID INT NOT NULL,
  IsExempt BIT NOT NULL DEFAULT 0,
  RateOverride DECIMAL(5,2) NULL,
  IsTaxInclusive BIT NOT NULL DEFAULT 1,
  StartDate DATE NOT NULL,
  EndDate DATE NOT NULL,
  Priority INT NOT NULL DEFAULT 100,
  CONSTRAINT FK_TaxRules_TaxTypes FOREIGN KEY (TaxTypeID) REFERENCES dbo.TaxTypes(Id),
  CONSTRAINT FK_TaxRules_Categories FOREIGN KEY (CategoryID) REFERENCES dbo.Categories(Id) ON DELETE CASCADE
);
CREATE INDEX IX_TaxRules_Category_Date ON dbo.TaxRules(CategoryID, StartDate, EndDate);
GO

-- TRANSACTION TAXES (depends on: Transactions, TaxTypes)
CREATE TABLE dbo.TransactionTaxes
(
  Id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  TransactionID INT NOT NULL,
  TaxTypeID INT NOT NULL,
  BaseAmount DECIMAL(18,2) NOT NULL,
  AppliedRate DECIMAL(5,2) NOT NULL,
  TaxAmount DECIMAL(18,2) NOT NULL,
  TaxDirection NVARCHAR(10) NOT NULL,
  CreatedAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  CONSTRAINT FK_TransactionTaxes_Transactions FOREIGN KEY (TransactionID) REFERENCES dbo.Transactions(Id) ON DELETE CASCADE,
  CONSTRAINT FK_TransactionTaxes_TaxTypes FOREIGN KEY (TaxTypeID) REFERENCES dbo.TaxTypes(Id)
);
CREATE UNIQUE INDEX UX_TransactionTaxes_Unique ON dbo.TransactionTaxes(TransactionID, TaxTypeID);
GO

-- INVOICE TAXES (depends on: Invoices, TaxTypes)
CREATE TABLE dbo.InvoiceTaxes
(
  Id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  InvoiceID INT NOT NULL,
  TaxTypeID INT NOT NULL,
  TotalBaseAmount DECIMAL(18,2) NOT NULL,
  TotalTaxAmount DECIMAL(18,2) NOT NULL,
  CreatedAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  CONSTRAINT FK_InvoiceTaxes_Invoices FOREIGN KEY (InvoiceID) REFERENCES dbo.Invoices(Id) ON DELETE CASCADE,
  CONSTRAINT FK_InvoiceTaxes_TaxTypes FOREIGN KEY (TaxTypeID) REFERENCES dbo.TaxTypes(Id)
);
CREATE UNIQUE INDEX UX_InvoiceTaxes_Unique ON dbo.InvoiceTaxes(InvoiceID, TaxTypeID);
GO

-- AUDIT LOGS (depends on: Users)
CREATE TABLE dbo.AuditLogs
(
  Id BIGINT IDENTITY(1,1) PRIMARY KEY,
  action NVARCHAR(100) NOT NULL,
  entityType NVARCHAR(50) NOT NULL,
  entityId INT NOT NULL,
  userId BIGINT NULL,
  details NVARCHAR(MAX) NULL,
  ipAddress NVARCHAR(50) NULL,
  userAgent NVARCHAR(500) NULL,
  createdAt DATETIME NOT NULL DEFAULT GETDATE(),
  CONSTRAINT FK_AuditLogs_Users FOREIGN KEY (userId) REFERENCES dbo.Users(Id) ON DELETE SET NULL
);
CREATE INDEX IX_AuditLogs_Entity ON dbo.AuditLogs(entityType, entityId);
CREATE INDEX IX_AuditLogs_UserId ON dbo.AuditLogs(userId);
CREATE INDEX IX_AuditLogs_CreatedAt ON dbo.AuditLogs(createdAt);
GO

-- NEWS (depends on: Users, Buildings)
CREATE TABLE dbo.News
(
  Id INT NOT NULL PRIMARY KEY,
  title NVARCHAR(500) NOT NULL,
  content NVARCHAR(MAX) NULL,
  category NVARCHAR(100) NULL,
  status NVARCHAR(50) NULL DEFAULT 'draft',
  authorId BIGINT NULL,
  buildingId INT NULL,
  sendDate DATETIME2(7) NULL,
  publishedDate DATETIME2(7) NULL,
  images NVARCHAR(MAX) NULL DEFAULT '[]',
  createdAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  updatedAt DATETIME2(7) NULL,
  CONSTRAINT FK_News_Users FOREIGN KEY (authorId) REFERENCES dbo.Users(Id) ON DELETE SET NULL,
  CONSTRAINT FK_News_Buildings FOREIGN KEY (buildingId) REFERENCES dbo.Buildings(Id) ON DELETE SET NULL
);
CREATE INDEX IX_News_Status ON dbo.News(status);
CREATE INDEX IX_News_Category ON dbo.News(category);
CREATE INDEX IX_News_CreatedAt ON dbo.News(createdAt);
CREATE INDEX IX_News_AuthorId ON dbo.News(authorId);
CREATE INDEX IX_News_BuildingId ON dbo.News(buildingId);
GO

-- POSTS (depends on: Customers, Apartments)
CREATE TABLE dbo.Posts
(
  Id INT NOT NULL PRIMARY KEY,
  title NVARCHAR(500) NOT NULL,
  content NVARCHAR(MAX) NULL,
  senderId INT NULL,
  apartmentId INT NULL,
  topic NVARCHAR(100) NULL,
  status NVARCHAR(50) NULL DEFAULT 'pending',
  imageUrl NVARCHAR(MAX) NULL,
  createdAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  updatedAt DATETIME2(7) NULL,
  CONSTRAINT FK_Posts_Customers FOREIGN KEY (senderId) REFERENCES dbo.Customers(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Posts_Apartments FOREIGN KEY (apartmentId) REFERENCES dbo.Apartments(Id) ON DELETE SET NULL
);
CREATE INDEX IX_Posts_Status ON dbo.Posts(status);
CREATE INDEX IX_Posts_Topic ON dbo.Posts(topic);
CREATE INDEX IX_Posts_CreatedAt ON dbo.Posts(createdAt);
CREATE INDEX IX_Posts_SenderId ON dbo.Posts(senderId);
CREATE INDEX IX_Posts_ApartmentId ON dbo.Posts(apartmentId);
GO

-- COMMENTS (depends on: Customers, Apartments)
CREATE TABLE dbo.Comments
(
  Id INT NOT NULL PRIMARY KEY,
  title NVARCHAR(500) NULL,
  content NVARCHAR(MAX) NOT NULL,
  creatorId INT NULL,
  apartmentId INT NULL,
  type NVARCHAR(100) NULL,
  status NVARCHAR(50) NULL DEFAULT 'pending',
  feedbacks NVARCHAR(MAX) NULL DEFAULT '[]',
  isDeletedByAdmin BIT NULL DEFAULT 0,
  createdAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  updatedAt DATETIME2(7) NULL,
  CONSTRAINT FK_Comments_Customers FOREIGN KEY (creatorId) REFERENCES dbo.Customers(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Comments_Apartments FOREIGN KEY (apartmentId) REFERENCES dbo.Apartments(Id) ON DELETE SET NULL
);
CREATE INDEX IX_Comments_Status ON dbo.Comments(status);
CREATE INDEX IX_Comments_Type ON dbo.Comments(type);
CREATE INDEX IX_Comments_CreatedAt ON dbo.Comments(createdAt);
CREATE INDEX IX_Comments_CreatorId ON dbo.Comments(creatorId);
CREATE INDEX IX_Comments_ApartmentId ON dbo.Comments(apartmentId);
GO

-- NOTIFICATIONS (depends on: Users, Buildings, Notifications - self reference)
CREATE TABLE dbo.Notifications
(
  Id INT NOT NULL PRIMARY KEY,
  title NVARCHAR(500) NOT NULL,
  content NVARCHAR(MAX) NULL,
  type NVARCHAR(100) NULL DEFAULT 'Chung',
  senderId BIGINT NULL,
  buildingId INT NULL,
  images NVARCHAR(MAX) NULL DEFAULT '[]',
  sendDate DATETIME2(7) NULL,
  isActive BIT NULL DEFAULT 1,
  editedToId INT NULL,
  createdAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  updatedAt DATETIME2(7) NULL,
  CONSTRAINT FK_Notifications_Users FOREIGN KEY (senderId) REFERENCES dbo.Users(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Notifications_Buildings FOREIGN KEY (buildingId) REFERENCES dbo.Buildings(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Notifications_EditedTo FOREIGN KEY (editedToId) REFERENCES dbo.Notifications(Id) ON DELETE NO ACTION
);
CREATE INDEX IX_Notifications_Type ON dbo.Notifications(type);
CREATE INDEX IX_Notifications_IsActive ON dbo.Notifications(isActive);
CREATE INDEX IX_Notifications_SendDate ON dbo.Notifications(sendDate);
CREATE INDEX IX_Notifications_CreatedAt ON dbo.Notifications(createdAt);
CREATE INDEX IX_Notifications_SenderId ON dbo.Notifications(senderId);
CREATE INDEX IX_Notifications_BuildingId ON dbo.Notifications(buildingId);
GO

-- VOTES (depends on: Users, Buildings)
CREATE TABLE dbo.Votes
(
  Id INT NOT NULL PRIMARY KEY,
  Title NVARCHAR(500) NOT NULL,
  StartDate DATETIME2(7) NULL,
  EndDate DATETIME2(7) NULL,
  CreatedById BIGINT NULL,
  buildingId INT NULL,
  createdAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  updatedAt DATETIME2(7) NULL,
  CONSTRAINT FK_Votes_Users FOREIGN KEY (CreatedById) REFERENCES dbo.Users(Id) ON DELETE SET NULL,
  CONSTRAINT FK_Votes_Buildings FOREIGN KEY (buildingId) REFERENCES dbo.Buildings(Id) ON DELETE SET NULL
);
CREATE INDEX IX_Votes_StartDate ON dbo.Votes(StartDate);
CREATE INDEX IX_Votes_EndDate ON dbo.Votes(EndDate);
CREATE INDEX IX_Votes_CreatedAt ON dbo.Votes(createdAt);
CREATE INDEX IX_Votes_CreatedById ON dbo.Votes(CreatedById);
CREATE INDEX IX_Votes_BuildingId ON dbo.Votes(buildingId);
GO

-- VOTE RESULTS (depends on: Votes, Users, Customers)
CREATE TABLE dbo.VoteResults
(
  Id INT NOT NULL PRIMARY KEY,
  VoteId INT NOT NULL,
  UserId BIGINT NULL,
  ResidentId INT NULL,
  choice NVARCHAR(100) NULL,
  createdAt DATETIME2(7) NOT NULL DEFAULT (SYSUTCDATETIME()),
  CONSTRAINT FK_VoteResults_Votes FOREIGN KEY (VoteId) REFERENCES dbo.Votes(Id) ON DELETE CASCADE,
  CONSTRAINT FK_VoteResults_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(Id) ON DELETE SET NULL,
  CONSTRAINT FK_VoteResults_Customers FOREIGN KEY (ResidentId) REFERENCES dbo.Customers(Id) ON DELETE SET NULL
);
CREATE INDEX IX_VoteResults_VoteId ON dbo.VoteResults(VoteId);
CREATE INDEX IX_VoteResults_UserId ON dbo.VoteResults(UserId);
CREATE INDEX IX_VoteResults_ResidentId ON dbo.VoteResults(ResidentId);
GO
------------------------------------------------------------
-- STORED PROCEDURES
------------------------------------------------------------
-- TAX MODULE: Stored Procedures
------------------------------------------------------------
-- Stored Procedure: Tính thuế cho Transaction
IF OBJECT_ID('dbo.sp_CalculateTaxesForTransaction', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CalculateTaxesForTransaction;
GO

CREATE PROCEDURE dbo.sp_CalculateTaxesForTransaction
    @TransactionID INT
AS
BEGIN
    SET NOCOUNT ON;

    -- 1. Lấy chi tiết giao dịch gốc (base transaction)
    DECLARE @BaseAmount DECIMAL(18,2);
    DECLARE @CategoryID INT;
    DECLARE @TransactionDate DATE;

    SELECT 
        @BaseAmount = t.amount,
        @CategoryID = t.categoryId,
        @TransactionDate = t.[date]
    FROM 
        dbo.Transactions t
    WHERE 
        t.Id = @TransactionID;

    -- 2. Nếu không tìm thấy giao dịch hoặc không có category, thì thoát
    IF @BaseAmount IS NULL OR @CategoryID IS NULL
    BEGIN
        RETURN;
    END;

    -- 3. Xóa các mục thuế cũ (nếu có) để đảm bảo tính đúng đắn khi chạy lại
    DELETE FROM dbo.TransactionTaxes
    WHERE TransactionID = @TransactionID;

    -- 4. Tìm các quy tắc thuế (TaxRules) áp dụng cho category này và còn hiệu lực
    --   Và chèn kết quả tính toán vào bảng TransactionTaxes
    --   HỖ TRỢ TAX-INCLUSIVE (bóc tách thuế): Nếu IsTaxInclusive = 1, số tiền nhập đã bao gồm thuế
    INSERT INTO dbo.TransactionTaxes
    (
        TransactionID,
        TaxTypeID,
        BaseAmount,
        AppliedRate,
        TaxAmount,
        TaxDirection,
        CreatedAt
    )
    SELECT
        @TransactionID,
        rules.TaxTypeID,
        
        -- BaseAmount: Tiền hàng (chưa thuế)
        -- Nếu IsTaxInclusive = 1: Bóc tách thuế từ số tiền đã bao gồm thuế
        --   BaseAmount = TotalAmount / (1 + TaxRate/100)
        -- Nếu IsTaxInclusive = 0: Số tiền đã là chưa thuế
        --   BaseAmount = TotalAmount
        CASE 
            WHEN rules.IsTaxInclusive = 1 THEN 
                @BaseAmount / (1.0 + ISNULL(rules.RateOverride, taxType.DefaultRate) / 100.0)
            ELSE 
                @BaseAmount
        END AS BaseAmount,
        
        -- Sử dụng tỷ lệ ghi đè (RateOverride) nếu có, nếu không thì dùng tỷ lệ mặc định (DefaultRate)
        ISNULL(rules.RateOverride, taxType.DefaultRate) AS AppliedRate,
        
        -- TaxAmount: Số tiền thuế
        -- Nếu IsTaxInclusive = 1: TaxAmount = TotalAmount - BaseAmount (bóc tách)
        -- Nếu IsTaxInclusive = 0: TaxAmount = BaseAmount * TaxRate (tính trên số chưa thuế)
        CASE 
            WHEN rules.IsTaxInclusive = 1 THEN 
                @BaseAmount - (@BaseAmount / (1.0 + ISNULL(rules.RateOverride, taxType.DefaultRate) / 100.0))
            ELSE 
                @BaseAmount * ISNULL(rules.RateOverride, taxType.DefaultRate) / 100.0
        END AS TaxAmount,
        
        taxType.DefaultDirection AS TaxDirection,
        SYSUTCDATETIME()
    FROM
        dbo.TaxRules AS rules
    JOIN
        dbo.TaxTypes AS taxType ON rules.TaxTypeID = taxType.Id
    WHERE
        rules.CategoryID = @CategoryID
        AND rules.IsExempt = 0 -- Chỉ áp dụng cho các quy tắc không được miễn thuế
        AND @TransactionDate BETWEEN rules.StartDate AND rules.EndDate; -- Đảm bảo quy tắc còn hiệu lực

END;
GO

-- Stored Procedure: Tính thuế cho Invoice
IF OBJECT_ID('dbo.sp_CalculateTaxesForInvoice', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CalculateTaxesForInvoice;
GO

CREATE PROCEDURE dbo.sp_CalculateTaxesForInvoice
    @InvoiceID INT
AS
BEGIN
    SET NOCOUNT ON;

    -- 1. Khai báo bảng tạm để chứa Transaction IDs
    DECLARE @TransactionsToProcess TABLE (ID INT);
    
    INSERT INTO @TransactionsToProcess (ID)
    SELECT Id
    FROM dbo.Transactions
    WHERE invoiceId = @InvoiceID;

    -- 2. Lặp qua từng Transaction và gọi "bộ não" tính thuế chi tiết
    DECLARE @CurrentTransactionID INT;
    DECLARE transaction_cursor CURSOR FOR
    SELECT ID FROM @TransactionsToProcess;

    OPEN transaction_cursor;
    FETCH NEXT FROM transaction_cursor INTO @CurrentTransactionID;

    WHILE @@FETCH_STATUS = 0
    BEGIN
        -- Gọi "bộ não" (Core 1) cho từng giao dịch
        EXEC dbo.sp_CalculateTaxesForTransaction @TransactionID = @CurrentTransactionID;
        FETCH NEXT FROM transaction_cursor INTO @CurrentTransactionID;
    END;

    CLOSE transaction_cursor;
    DEALLOCATE transaction_cursor;

    -- 3. Tóm tắt kết quả vào dbo.InvoiceTaxes
    
    -- 3a. Xóa tóm tắt cũ
    DELETE FROM dbo.InvoiceTaxes WHERE InvoiceID = @InvoiceID;

    -- 3b. Tính và chèn tóm tắt mới
    INSERT INTO dbo.InvoiceTaxes
    (
        InvoiceID,
        TaxTypeID,
        TotalBaseAmount,
        TotalTaxAmount
    )
    SELECT
        @InvoiceID,
        tt.TaxTypeID,
        SUM(tt.BaseAmount) AS TotalBaseAmount,
        SUM(tt.TaxAmount) AS TotalTaxAmount
    FROM 
        dbo.TransactionTaxes tt
    WHERE 
        tt.TransactionID IN (SELECT ID FROM @TransactionsToProcess)
    -- Chỉ tóm tắt các khoản CÓ tính thuế (không phải miễn thuế)
    AND NOT EXISTS (
        SELECT 1 
        FROM dbo.TaxRules r
        JOIN dbo.Transactions tx ON tt.TransactionID = tx.Id
        WHERE tx.categoryId = r.CategoryID 
        AND r.TaxTypeID = tt.TaxTypeID
        AND r.IsExempt = 1
    )
    GROUP BY
        tt.TaxTypeID;

    -- 4. Trả về kết quả
    SELECT 
        (SELECT COUNT(*) FROM @TransactionsToProcess) AS TransactionsProcessed,
        (SELECT COUNT(*) FROM dbo.InvoiceTaxes WHERE InvoiceID = @InvoiceID) AS SummariesCreated;
END;
GO

-- Stored Procedure: Báo cáo kê khai thuế tổng hợp
IF OBJECT_ID('dbo.sp_GetComprehensiveTaxReport', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_GetComprehensiveTaxReport;
GO

CREATE PROCEDURE dbo.sp_GetComprehensiveTaxReport
    @Month INT,
    @Year INT
AS
BEGIN
    SET NOCOUNT ON;

    -- Quan trọng: Giả định mã (Code) trong bảng TaxTypes là
    -- 'VAT_OUTPUT', 'VAT_INPUT', 'VAT_RENTAL', 'PIT_RENTAL'
    
    SELECT
        -- 1. Trò chơi VAT (Dùng để cấn trừ)
        ISNULL(SUM(CASE WHEN types.Code = 'VAT_OUTPUT' THEN taxes.TaxAmount ELSE 0 END), 0) AS TotalVatOutput,
        ISNULL(SUM(CASE WHEN types.Code = 'VAT_INPUT' THEN taxes.TaxAmount ELSE 0 END), 0) AS TotalVatInput,
        
        -- 2. Trò chơi Thuế Thu Hộ (Nộp 100%, không cấn trừ)
        ISNULL(SUM(CASE WHEN types.Code = 'VAT_RENTAL' THEN taxes.TaxAmount ELSE 0 END), 0) AS TotalVatRental,
        ISNULL(SUM(CASE WHEN types.Code = 'PIT_RENTAL' THEN taxes.TaxAmount ELSE 0 END), 0) AS TotalPitRental
        
        -- (Có thể thêm các dòng SUM(CASE...) khác nếu có thêm loại thuế thu hộ)
        
    FROM 
        dbo.TransactionTaxes AS taxes
    JOIN 
        dbo.Transactions AS trans ON taxes.TransactionID = trans.Id
    JOIN 
        dbo.TaxTypes AS types ON taxes.TaxTypeID = types.Id
    WHERE 
        MONTH(trans.[date]) = @Month AND YEAR(trans.[date]) = @Year;
END;
GO

------------------------------------------------------------
-- TENDER MODULE: Stored Procedures for Score Calculation
------------------------------------------------------------

-- Stored Procedure: Tính Điểm Tài Chính
IF OBJECT_ID('dbo.sp_CalculateFinancialScores', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CalculateFinancialScores;
GO

CREATE PROCEDURE dbo.sp_CalculateFinancialScores
  @TenderId INT
AS
BEGIN
  SET NOCOUNT ON;
  
  DECLARE @LowestBidAmount DECIMAL(18,2);
  DECLARE @FinancialCriteriaMaxScore DECIMAL(18,2);
  DECLARE @ValidBidCount INT;
  
  -- 1. Lấy giá thấp nhất (chỉ tính bids hợp lệ)
  SELECT @LowestBidAmount = MIN(bidAmount)
  FROM dbo.Bids
  WHERE tenderId = @TenderId 
    AND bidAmount > 0 
    AND bidAmount IS NOT NULL;
  
  -- 2. Đếm số bids hợp lệ
  SELECT @ValidBidCount = COUNT(*)
  FROM dbo.Bids
  WHERE tenderId = @TenderId 
    AND bidAmount > 0 
    AND bidAmount IS NOT NULL;
  
  -- 3. Lấy MaxScore của Financial criteria
  SELECT @FinancialCriteriaMaxScore = MAX(MaxScore)
  FROM dbo.TenderCriteria
  WHERE tenderId = @TenderId AND Type = 'FINANCIAL' AND IsActive = 1;
  
  -- 4. Nếu không có Financial criteria, dùng 100 làm mặc định
  IF @FinancialCriteriaMaxScore IS NULL
    SET @FinancialCriteriaMaxScore = 100;
  
  -- 5. Tính điểm cho từng bid
  UPDATE b
  SET financialScore = CASE
      -- Nếu không có bid hợp lệ
      WHEN @LowestBidAmount IS NULL THEN 0
      -- Nếu chỉ có 1 bid hợp lệ
      WHEN @ValidBidCount = 1 THEN @FinancialCriteriaMaxScore
      -- Công thức chuẩn: (LowestBidAmount / CurrentBidAmount) * MaxScore
      WHEN b.bidAmount > 0 AND b.bidAmount IS NOT NULL
      THEN ROUND((@LowestBidAmount / b.bidAmount) * @FinancialCriteriaMaxScore, 2)
      ELSE 0
    END
  FROM dbo.Bids b
  WHERE b.tenderId = @TenderId;
  
  -- 6. Đảm bảo điểm không vượt quá MaxScore
  UPDATE b
  SET financialScore = @FinancialCriteriaMaxScore
  FROM dbo.Bids b
  WHERE b.tenderId = @TenderId 
    AND b.financialScore > @FinancialCriteriaMaxScore;
  
  SELECT @@ROWCOUNT AS UpdatedBids;
END
GO

-- Stored Procedure: Tính Điểm Kỹ Thuật
IF OBJECT_ID('dbo.sp_CalculateTechnicalScores', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CalculateTechnicalScores;
GO

CREATE PROCEDURE dbo.sp_CalculateTechnicalScores
  @TenderId INT
AS
BEGIN
  SET NOCOUNT ON;
  
  -- Tính điểm kỹ thuật cho từng bid
  UPDATE b
  SET technicalScore = CASE
      WHEN scores.totalWeightedScore > 0 AND scores.totalMaxWeightedScore > 0
      THEN ROUND((scores.totalWeightedScore / scores.totalMaxWeightedScore) * 100, 2)
      ELSE 0
    END
  FROM dbo.Bids b
  INNER JOIN (
    SELECT 
      bcs.bidId,
      SUM(bcs.score * tc.Weight) AS totalWeightedScore,
      SUM(tc.MaxScore * tc.Weight) AS totalMaxWeightedScore
    FROM dbo.BidCriteriaScores bcs
    INNER JOIN dbo.TenderCriteria tc ON bcs.criteriaId = tc.Id
    WHERE tc.tenderId = @TenderId AND tc.Type = 'TECHNICAL' AND tc.IsActive = 1
    GROUP BY bcs.bidId
  ) AS scores ON b.Id = scores.bidId
  WHERE b.tenderId = @TenderId;
  
  -- Set 0 cho các bids chưa có điểm kỹ thuật
  UPDATE b
  SET technicalScore = 0
  FROM dbo.Bids b
  WHERE b.tenderId = @TenderId AND b.technicalScore IS NULL;
  
  SELECT @@ROWCOUNT AS UpdatedBids;
END
GO

-- Stored Procedure: Tính Tổng Điểm và Ranking
IF OBJECT_ID('dbo.sp_CalculateTotalScoresAndRanking', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_CalculateTotalScoresAndRanking;
GO

CREATE PROCEDURE dbo.sp_CalculateTotalScoresAndRanking
  @TenderId INT
AS
BEGIN
  SET NOCOUNT ON;
  
  DECLARE @TechnicalWeight DECIMAL(5,2);
  DECLARE @FinancialWeight DECIMAL(5,2);
  DECLARE @TotalWeight DECIMAL(5,2);
  DECLARE @NormalizedTechnicalWeight DECIMAL(5,2);
  DECLARE @NormalizedFinancialWeight DECIMAL(5,2);
  
  -- Lấy tổng weight của Technical và Financial
  SELECT 
    @TechnicalWeight = ISNULL(SUM(CASE WHEN Type = 'TECHNICAL' THEN Weight ELSE 0 END), 0),
    @FinancialWeight = ISNULL(SUM(CASE WHEN Type = 'FINANCIAL' THEN Weight ELSE 0 END), 0)
  FROM dbo.TenderCriteria
  WHERE tenderId = @TenderId AND IsActive = 1;
  
  SET @TotalWeight = @TechnicalWeight + @FinancialWeight;
  
  -- Kiểm tra và normalize Weight nếu tổng != 100%
  IF @TotalWeight > 0
  BEGIN
    -- Normalize về 100% nếu tổng > 100% (trường hợp mỗi loại có tổng riêng = 100%)
    IF @TotalWeight > 100
    BEGIN
      -- Tính theo tỷ lệ: TechnicalWeight và FinancialWeight được normalize về tổng 100%
      SET @NormalizedTechnicalWeight = (@TechnicalWeight / @TotalWeight) * 100;
      SET @NormalizedFinancialWeight = (@FinancialWeight / @TotalWeight) * 100;
    END
    ELSE
    BEGIN
      -- Nếu tổng <= 100%, kiểm tra xem có đúng = 100% không
      IF ABS(@TotalWeight - 100) > 0.01
      BEGIN
        DECLARE @ErrorMsg NVARCHAR(500) = 'Tổng Weight của Technical và Financial phải = 100%%. Hiện tại: Technical = ' + 
          CAST(@TechnicalWeight AS NVARCHAR(10)) + '%%, Financial = ' + 
          CAST(@FinancialWeight AS NVARCHAR(10)) + '%%, Tổng = ' + 
          CAST(@TotalWeight AS NVARCHAR(10)) + '%%';
        RAISERROR(@ErrorMsg, 16, 1);
        RETURN;
      END
      SET @NormalizedTechnicalWeight = @TechnicalWeight;
      SET @NormalizedFinancialWeight = @FinancialWeight;
    END
  END
  ELSE
  BEGIN
    -- Không có criteria nào
    DECLARE @ErrorMsg2 NVARCHAR(500) = 'Gói thầu chưa có tiêu chí chấm thầu';
    RAISERROR(@ErrorMsg2, 16, 1);
    RETURN;
  END
  
  -- Tính TotalScore: (TechnicalScore * NormalizedTechnicalWeight / 100) + (FinancialScore * NormalizedFinancialWeight / 100)
  UPDATE b
  SET totalScore = ROUND(
    (ISNULL(b.technicalScore, 0) * @NormalizedTechnicalWeight / 100) + 
    (ISNULL(b.financialScore, 0) * @NormalizedFinancialWeight / 100), 
    2
  )
  FROM dbo.Bids b
  WHERE b.tenderId = @TenderId;
  
  -- Tính Ranking (1 = cao nhất, sắp xếp theo totalScore DESC, bidAmount ASC)
  WITH RankedBids AS (
    SELECT 
      Id,
      ROW_NUMBER() OVER (ORDER BY totalScore DESC, bidAmount ASC) AS rn
    FROM dbo.Bids
    WHERE tenderId = @TenderId
  )
  UPDATE b
  SET ranking = rb.rn
  FROM dbo.Bids b
  INNER JOIN RankedBids rb ON b.Id = rb.Id;
  
  -- Tự động set isWinner = 1 cho bid có ranking = 1 (người thắng)
  -- Reset isWinner = 0 cho các bid khác
  UPDATE b
  SET isWinner = CASE WHEN b.ranking = 1 THEN 1 ELSE 0 END
  FROM dbo.Bids b
  WHERE b.tenderId = @TenderId;
  
  SELECT @@ROWCOUNT AS UpdatedBids;
END
GO

------------------------------------------------------------
-- TENDER MODULE: Workflow State Machine
------------------------------------------------------------

-- Stored Procedure: Validate và Chuyển Trạng thái Tender
IF OBJECT_ID('dbo.sp_TransitionTenderStatus', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_TransitionTenderStatus;
GO

CREATE PROCEDURE dbo.sp_TransitionTenderStatus
  @TenderId INT,
  @NewStatus NVARCHAR(50),
  @UserId BIGINT,
  @CancelledReason NVARCHAR(1000) = NULL,
  @TransitionReason NVARCHAR(1000) = NULL
AS
BEGIN
  SET NOCOUNT ON;
  
  DECLARE @CurrentStatus NVARCHAR(50);
  DECLARE @TechnicalWeight DECIMAL(5,2);
  DECLARE @FinancialWeight DECIMAL(5,2);
  DECLARE @TechnicalCriteriaCount INT;
  DECLARE @FinancialCriteriaCount INT;
  DECLARE @ValidBidCount INT;
  DECLARE @BidsWithCompleteScores INT;
  DECLARE @WinnerBidId INT;
  DECLARE @UserRole NVARCHAR(50);
  DECLARE @ErrorMessage NVARCHAR(500);
  DECLARE @StartDate DATE;
  DECLARE @EndDate DATE;
  DECLARE @IsValidTransition BIT;
  DECLARE @ErrorMsg NVARCHAR(500);
  
  -- 1. Lấy trạng thái hiện tại
  SELECT @CurrentStatus = status
  FROM dbo.Tenders
  WHERE Id = @TenderId;
  
  IF @CurrentStatus IS NULL
  BEGIN
    RAISERROR('Không tìm thấy gói thầu', 16, 1);
    RETURN;
  END
  
  SELECT @UserRole = role
  FROM dbo.Users
  WHERE Id = @UserId;
  
  IF @UserRole IS NULL
  BEGIN
    RAISERROR('Không xác định được quyền của người dùng', 16, 1);
    RETURN;
  END
  
  -- 2. Validation theo từng transition
  SET @IsValidTransition = 0;
  
  IF @NewStatus = 'OPEN' AND @CurrentStatus = 'DRAFT'
  BEGIN
    SET @IsValidTransition = 1;
    -- DRAFT → OPEN: Kiểm tra criteria
    SELECT 
      @TechnicalCriteriaCount = COUNT(CASE WHEN Type = 'TECHNICAL' THEN 1 END),
      @FinancialCriteriaCount = COUNT(CASE WHEN Type = 'FINANCIAL' THEN 1 END),
      @TechnicalWeight = SUM(CASE WHEN Type = 'TECHNICAL' THEN Weight ELSE 0 END),
      @FinancialWeight = SUM(CASE WHEN Type = 'FINANCIAL' THEN Weight ELSE 0 END)
    FROM dbo.TenderCriteria
    WHERE tenderId = @TenderId AND IsActive = 1;
    
    IF @TechnicalCriteriaCount = 0
    BEGIN
      RAISERROR('Phải có ít nhất 1 tiêu chí kỹ thuật', 16, 1);
      RETURN;
    END
    
    IF @FinancialCriteriaCount = 0
    BEGIN
      RAISERROR('Phải có ít nhất 1 tiêu chí tài chính', 16, 1);
      RETURN;
    END
    
    IF @TechnicalWeight != 100
    BEGIN
      RAISERROR('Tổng Weight của tiêu chí kỹ thuật phải = 100%%', 16, 1);
      RETURN;
    END
    
    IF @FinancialWeight != 100
    BEGIN
      RAISERROR('Tổng Weight của tiêu chí tài chính phải = 100%%', 16, 1);
      RETURN;
    END
    
    -- Kiểm tra startDate và endDate
    SELECT @StartDate = startDate, @EndDate = endDate
    FROM dbo.Tenders WHERE Id = @TenderId;
    
    IF @StartDate > @EndDate
    BEGIN
      RAISERROR('Ngày bắt đầu phải <= ngày kết thúc', 16, 1);
      RETURN;
    END
  END
  ELSE IF @NewStatus = 'CLOSED' AND @CurrentStatus = 'OPEN'
  BEGIN
    SET @IsValidTransition = 1;
    -- OPEN → CLOSED: Cho phép (có thể tự động hoặc manual)
    -- Không cần validation đặc biệt
  END
  ELSE IF @NewStatus = 'GRADING' AND @CurrentStatus = 'CLOSED'
  BEGIN
    SET @IsValidTransition = 1;
    -- CLOSED → GRADING: Kiểm tra có bids hợp lệ
    SELECT @ValidBidCount = COUNT(*)
    FROM dbo.Bids
    WHERE tenderId = @TenderId AND bidAmount > 0 AND bidAmount IS NOT NULL;
    
    IF @ValidBidCount = 0
    BEGIN
      RAISERROR('Phải có ít nhất 1 hồ sơ dự thầu hợp lệ', 16, 1);
      RETURN;
    END
  END
  ELSE IF @NewStatus = 'PENDING_APPROVAL' AND @CurrentStatus = 'GRADING'
  BEGIN
    SET @IsValidTransition = 1;
    
    IF @UserRole <> 'tender_manager' AND @UserRole <> 'admin'
    BEGIN
      RAISERROR('Chỉ Tender Manager hoặc Admin mới được gửi phê duyệt', 16, 1);
      RETURN;
    END
    
    SELECT 
      @ValidBidCount = COUNT(*),
      @BidsWithCompleteScores = ISNULL(SUM(CASE WHEN technicalScore IS NOT NULL AND financialScore IS NOT NULL AND totalScore IS NOT NULL AND ranking IS NOT NULL THEN 1 ELSE 0 END), 0),
      @WinnerBidId = MAX(CASE WHEN ranking = 1 THEN Id ELSE NULL END)
    FROM dbo.Bids
    WHERE tenderId = @TenderId AND bidAmount > 0;
    
    IF @ValidBidCount = 0
    BEGIN
      RAISERROR('Chưa có hồ sơ dự thầu hợp lệ để gửi phê duyệt', 16, 1);
      RETURN;
    END
    
    IF @BidsWithCompleteScores < @ValidBidCount
    BEGIN
      RAISERROR('Phải chấm điểm đầy đủ cho tất cả hồ sơ trước khi gửi phê duyệt', 16, 1);
      RETURN;
    END
    
    IF @WinnerBidId IS NULL
    BEGIN
      RAISERROR('Phải tính xếp hạng trước khi gửi phê duyệt', 16, 1);
      RETURN;
    END
  END
  ELSE IF @NewStatus = 'GRADING' AND @CurrentStatus = 'PENDING_APPROVAL'
  BEGIN
    SET @IsValidTransition = 1;
    
    IF @UserRole <> 'admin'
    BEGIN
      RAISERROR('Chỉ Admin mới được trả hồ sơ về lại chấm điểm', 16, 1);
      RETURN;
    END
    
    IF @TransitionReason IS NULL OR LEN(LTRIM(RTRIM(@TransitionReason))) = 0
    BEGIN
      RAISERROR('Phải nhập lý do khi yêu cầu chấm điểm lại', 16, 1);
      RETURN;
    END
  END
  ELSE IF @NewStatus = 'AWARDED' AND @CurrentStatus = 'PENDING_APPROVAL'
  BEGIN
    SET @IsValidTransition = 1;
    
    IF @UserRole <> 'admin'
    BEGIN
      RAISERROR('Chỉ Admin mới được trao thầu', 16, 1);
      RETURN;
    END
    
    -- PENDING_APPROVAL → AWARDED: Kiểm tra điểm đầy đủ và có winner
    SELECT 
      @ValidBidCount = COUNT(*),
      @BidsWithCompleteScores = ISNULL(SUM(CASE WHEN technicalScore IS NOT NULL AND financialScore IS NOT NULL AND totalScore IS NOT NULL AND ranking IS NOT NULL THEN 1 ELSE 0 END), 0)
    FROM dbo.Bids
    WHERE tenderId = @TenderId AND bidAmount > 0;
    
    IF @BidsWithCompleteScores < @ValidBidCount
    BEGIN
      RAISERROR('Tất cả hồ sơ dự thầu phải có điểm đầy đủ', 16, 1);
      RETURN;
    END
    
    -- Kiểm tra có winner (ranking = 1)
    SELECT @WinnerBidId = Id
    FROM dbo.Bids
    WHERE tenderId = @TenderId AND ranking = 1 AND bidAmount > 0;
    
    IF @WinnerBidId IS NULL
    BEGIN
      RAISERROR('Phải có người thắng (ranking = 1)', 16, 1);
      RETURN;
    END
    
    -- Đánh dấu winner
    UPDATE dbo.Bids
    SET isWinner = 1, awardedAt = GETDATE(), awardedBy = @UserId
    WHERE Id = @WinnerBidId;
  END
  ELSE IF @NewStatus = 'CANCELLED'
  BEGIN
    SET @IsValidTransition = 1;
    -- Any → CANCELLED: Kiểm tra không được hủy khi đã AWARDED
    IF @CurrentStatus = 'AWARDED'
    BEGIN
      RAISERROR('Không thể hủy gói thầu đã được trao', 16, 1);
      RETURN;
    END
    
    IF @CancelledReason IS NULL OR LEN(LTRIM(RTRIM(@CancelledReason))) = 0
    BEGIN
      RAISERROR('Phải có lý do hủy', 16, 1);
      RETURN;
    END
  END
  
  -- Kiểm tra transition hợp lệ cho các trường hợp chưa được xử lý ở trên
  IF @IsValidTransition = 0
  BEGIN
    SET @ErrorMsg = N'Chuyển trạng thái không hợp lệ: ' + @CurrentStatus + N' → ' + @NewStatus;
    RAISERROR(@ErrorMsg, 16, 1);
    RETURN;
  END
  
  -- 3. Cập nhật trạng thái và audit fields
  IF @NewStatus = 'CLOSED'
  BEGIN
    UPDATE dbo.Tenders
    SET status = @NewStatus,
        closedAt = GETDATE()
    WHERE Id = @TenderId;
  END
  ELSE IF @NewStatus = 'GRADING'
  BEGIN
    UPDATE dbo.Tenders
    SET status = @NewStatus,
        gradingStartedAt = GETDATE()
    WHERE Id = @TenderId;
  END
  ELSE IF @NewStatus = 'AWARDED'
  BEGIN
    UPDATE dbo.Tenders
    SET status = @NewStatus,
        awardedAt = GETDATE()
    WHERE Id = @TenderId;
  END
  ELSE IF @NewStatus = 'CANCELLED'
  BEGIN
    UPDATE dbo.Tenders
    SET status = @NewStatus,
        cancelledAt = GETDATE(),
        cancelledReason = @CancelledReason
    WHERE Id = @TenderId;
  END
  ELSE
  BEGIN
    UPDATE dbo.Tenders
    SET status = @NewStatus
    WHERE Id = @TenderId;
  END
  
  -- 4. Log audit bổ sung khi từ chối kết quả chấm điểm
  IF (@CurrentStatus = 'PENDING_APPROVAL' AND @NewStatus = 'GRADING' AND @TransitionReason IS NOT NULL)
  BEGIN
    BEGIN TRY
      INSERT INTO dbo.AuditLogs (action, entityType, entityId, userId, details, createdAt)
      VALUES (
        'REJECT_GRADING_RESULT',
        'Tender',
        @TenderId,
        @UserId,
        @TransitionReason,
        GETDATE()
      );
    END TRY
    BEGIN CATCH
      PRINT 'Failed to log grading rejection: ' + ERROR_MESSAGE();
    END CATCH
  END
  
  -- 5. Log audit cho mọi transition
  BEGIN TRY
    INSERT INTO dbo.AuditLogs (action, entityType, entityId, userId, details, createdAt)
    VALUES (
      'TENDER_STATUS_TRANSITION',
      'Tender',
      @TenderId,
      @UserId,
      N'Chuyển trạng thái từ ' + @CurrentStatus + ' sang ' + @NewStatus,
      GETDATE()
    );
  END TRY
  BEGIN CATCH
    -- Log lỗi audit nhưng không fail transaction
    PRINT 'Failed to log audit: ' + ERROR_MESSAGE();
  END CATCH
  
  SELECT 1 AS Success, @NewStatus AS NewStatus;
END
GO



-- Stored Procedure: Tự động đóng thầu khi hết hạn
IF OBJECT_ID('dbo.sp_AutoCloseExpiredTenders', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_AutoCloseExpiredTenders;
GO

CREATE PROCEDURE dbo.sp_AutoCloseExpiredTenders
AS
BEGIN
  SET NOCOUNT ON;
  
  -- Đóng các tender có status = 'OPEN' và endDate <= GETDATE()
  UPDATE dbo.Tenders
  SET status = 'CLOSED',
      closedAt = GETDATE()
  WHERE status = 'OPEN'
    AND endDate <= CAST(GETDATE() AS DATE)
    AND closedAt IS NULL;
  
  SELECT @@ROWCOUNT AS ClosedTenders;
END
GO

------------------------------------------------------------
-- SEED DATA
-- Thứ tự: Lookup tables -> Entities -> Details -> Tax tables -> Media Consulting
------------------------------------------------------------
-- 1. USERS (No dependencies)
------------------------------------------------------------
INSERT INTO dbo.Users (fullName, email, password, role)
VALUES
(N'Nguyễn Văn An', N'an.nguyen@example.com', N'$2b$10$8XhOx7M9d1Uso4.F1DcqOOW0ndL0gzabBn7zuUilLK.TAdy/AxTVi', N'admin'),
(N'Trần Thị Bình', N'binh.tran@example.com', N'$2b$10$8XhOx7M9d1Uso4.F1DcqOOW0ndL0gzabBn7zuUilLK.TAdy/AxTVi', N'manager'),
(N'Lê Hữu Cường', N'cuong.le@example.com', N'$2b$10$8XhOx7M9d1Uso4.F1DcqOOW0ndL0gzabBn7zuUilLK.TAdy/AxTVi', N'staff'),
(N'Phạm Mai Dung', N'dung.pham@example.com', N'$2b$10$8XhOx7M9d1Uso4.F1DcqOOW0ndL0gzabBn7zuUilLK.TAdy/AxTVi', N'tender_manager'),
(N'Hoàng Gia Em', N'em.hoang@example.com', N'$2b$10$8XhOx7M9d1Uso4.F1DcqOOW0ndL0gzabBn7zuUilLK.TAdy/AxTVi', N'manager'),
(N'Trần Thị Trinh', N'tranthingoctrinh@123', N'$2b$10$oN4O5kWc0bbx4rBHqK/uD.JOcnEELj40nl.A6/qlEF80NqZ2CaRNW', N'media_consulting_manager'),
(N'Nguyễn Văn Media', N'media.consulting@example.com', N'$2b$10$8XhOx7M9d1Uso4.F1DcqOOW0ndL0gzabBn7zuUilLK.TAdy/AxTVi', N'media_consulting_manager'),
(N'Lê Thị Truyền Thông', N'truyenthong@example.com', N'$2b$10$8XhOx7M9d1Uso4.F1DcqOOW0ndL0gzabBn7zuUilLK.TAdy/AxTVi', N'media_consulting_manager');
GO

------------------------------------------------------------
-- 2. CATEGORIES (No dependencies)
------------------------------------------------------------
INSERT INTO dbo.Categories (Id, name, type, description) VALUES
(101, N'Phí dịch vụ', N'income', N'Thu phí dịch vụ định kỳ'),
(102, N'Bảo trì & sửa chữa (OPEX)', N'expense', N'Sửa chữa nhỏ, vật tư, nhân công'),
(103, N'Lương nhân viên', N'expense', N'Chi phí trả lương'),
(104, N'Điện nước', N'expense', N'Chi phí điện nước khu vực chung'),
(105, N'Phí gửi xe', N'income', N'Thu phí giữ xe cư dân'),
(106, N'Phí phạt', N'income', N'Phạt nội quy'),
(107, N'Phí sử dụng tiện ích', N'income', N'Phí hồ bơi/gym/BBQ'),
(108, N'Phí cho thuê mặt bằng / quảng cáo', N'income', N'Thu tiền cho thuê ki-ốt, biển quảng cáo'),
(109, N'Thu nhập lãi / hoàn trả / bồi thường', N'income', N'Lãi ngân hàng, hoàn trả, bồi thường'),
(110, N'Điện khu vực chung', N'expense', N'Điện hành lang, đèn chiếu sáng chung'),
(111, N'Nước khu vực chung', N'expense', N'Nước dùng cho vệ sinh chung, cây xanh'),
(112, N'Vệ sinh & thu gom rác', N'expense', N'Hợp đồng vệ sinh và thu gom rác sinh hoạt'),
(113, N'An ninh / bảo vệ', N'expense', N'Lương hoặc phí thuê dịch vụ bảo vệ'),
(114, N'Lương & phụ cấp nhân viên', N'expense', N'Lương quản lý, kỹ thuật, hành chính (tổng)'),
(115, N'Bảo hiểm tòa nhà', N'expense', N'Bảo hiểm tài sản/trách nhiệm'),
(116, N'Thuế & lệ phí', N'expense', N'Thuế, phí hành chính, chi phí pháp lý'),
(117, N'Chi phí văn phòng & quản trị', N'expense', N'Văn phòng phẩm, điện thoại, phần mềm'),
(118, N'Thuê ngoài / nhà thầu', N'expense', N'Thanh toán cho nhà thầu (dự án, nâng cấp)'),
(119, N'Phí quản lý chung', N'income', N'Phí quản lý định kỳ (căn hộ) — theo m² hoặc cố định'),
(120, N'Phí Bảo Trì 2% (Thu)', N'income', N'Khoản thu 2% quỹ bảo trì (Miễn VAT)'),
(121, N'Thu hộ Thuế Đất PNN', N'income', N'Khoản thu hộ cho cơ quan thuế (Miễn VAT)');
GO

------------------------------------------------------------
-- 3. CUSTOMERS (No dependencies)
------------------------------------------------------------
INSERT INTO dbo.Customers (Id, name, email, phone, address) VALUES
(201, N'Nguyễn Minh Khang', N'khang.nguyen@example.com', N'0901111222', N'Landmark 81, Lầu 12, Căn L1'),
(202, N'Trần Đức Anh', N'anh.tran@example.com', N'0902222333', N'Landmark 81, Lầu 14, Căn L2'),
(203, N'Lê Quốc Huy', N'huy.le@example.com', N'0903333444', N'Landmark 81, Lầu 10, Căn L3'),
(204, N'Phạm Gia Bảo', N'bao.pham@example.com', N'0904444555', N'Landmark 81, Lầu 11, Căn L4'),
(205, N'Hoàng Nhật Minh', N'minh.hoang@example.com', N'0905555666', N'Landmark 81, Lầu 9, Căn L5'),
(206, N'Võ Thị Hương', N'huong.vo@example.com', N'0906666777', N'Tòa nhà A, Lầu 15, Căn A-1501'),
(207, N'Đỗ Văn Thành', N'thanh.do@example.com', N'0907777888', N'Tòa nhà B, Lầu 8, Căn B-802'),
(208, N'Bùi Thị Mai', N'mai.bui@example.com', N'0908888999', N'Tòa nhà C, Lầu 12, Căn C-1203'),
(209, N'Ngô Minh Đức', N'duc.ngo@example.com', N'0909999000', N'Tòa nhà D, Lầu 5, Căn D-504'),
(210, N'Lý Thị Lan', N'lan.ly@example.com', N'0910000111', N'Tòa nhà A, Lầu 18, Căn A-1805'),
(211, N'Đặng Thu Thảo', N'thao.dang@example.com', N'0911222333', N'Tòa nhà A, Lầu 4, Căn A-401'),
(212, N'Trịnh Văn Hùng', N'hung.trinh@example.com', N'0912333444', N'Tòa nhà A, Lầu 5, Căn A-502'),
(213, N'Phan Thị Bích', N'bich.phan@example.com', N'0913444555', N'Tòa nhà A, Lầu 6, Căn A-603'),
(214, N'Vũ Quang Huy', N'huy.vu@example.com', N'0914555666', N'Tòa nhà A, Lầu 7, Căn A-704'),
(215, N'Đinh Ngọc Diệp', N'diep.dinh@example.com', N'0915666777', N'Tòa nhà B, Lầu 3, Căn B-301'),
(216, N'Hồ Tấn Tài', N'tai.ho@example.com', N'0916777888', N'Tòa nhà B, Lầu 4, Căn B-402'),
(217, N'Dương Minh Tuấn', N'tuan.duong@example.com', N'0917888999', N'Tòa nhà B, Lầu 5, Căn B-505'),
(218, N'Lương Thị Lan', N'lan.luong@example.com', N'0918999000', N'Tòa nhà B, Lầu 6, Căn B-606'),
(219, N'Mai Văn Đạt', N'dat.mai@example.com', N'0919000111', N'Tòa nhà C, Lầu 8, Căn C-801'),
(220, N'Tạ Thanh Hương', N'huong.ta@example.com', N'0920111222', N'Tòa nhà C, Lầu 9, Căn C-902'),
(221, N'Phùng Khắc Dũng', N'dung.phung@example.com', N'0921222333', N'Tòa nhà C, Lầu 10, Căn C-1003'),
(222, N'Cao Thị Hằng', N'hang.cao@example.com', N'0922333444', N'Tòa nhà C, Lầu 11, Căn C-1104'),
(223, N'Bạch Văn Long', N'long.bach@example.com', N'0923444555', N'Tòa nhà C, Lầu 12, Căn C-1205'),
(224, N'Châu Ngọc Tiên', N'tien.chau@example.com', N'0924555666', N'Tòa nhà D, Lầu 2, Căn D-201'),
(225, N'Thái Bá Nam', N'nam.thai@example.com', N'0925666777', N'Tòa nhà D, Lầu 3, Căn D-302'),
(226, N'Đàm Vĩnh Hưng', N'hung.dam@example.com', N'0926777888', N'Tòa nhà D, Lầu 4, Căn D-403'),
(227, N'Lưu Diệc Phi', N'phi.luu@example.com', N'0927888999', N'Tòa nhà D, Lầu 5, Căn D-505'),
(228, N'Khổng Tú Quỳnh', N'quynh.khong@example.com', N'0928999000', N'Tòa nhà E, Lầu 2, Căn E-201'),
(229, N'Mạc Văn Khoa', N'khoa.mac@example.com', N'0929000111', N'Tòa nhà E, Lầu 3, Căn E-302'),
(230, N'Trương Thế Vinh', N'vinh.truong@example.com', N'0930111222', N'Tòa nhà E, Lầu 4, Căn E-404');
GO


------------------------------------------------------------
-- 4. BUILDINGS (No dependencies)
------------------------------------------------------------
INSERT INTO dbo.Buildings (Id, name, address, floors, totalApartments, constructionYear, status) VALUES
(301, N'Tòa nhà A', N'123 Nguyễn Huệ, Q1, TP.HCM', N'20', N'120', N'2017', N'active'),
(302, N'Tòa nhà B', N'456 Lê Lợi, Q1, TP.HCM', N'15', N'90',  N'2018', N'active'),
(303, N'Tòa nhà C', N'789 Đồng Khởi, Q1, TP.HCM', N'25', N'150', N'2019', N'active'),
(304, N'Tòa nhà D', N'12 Phạm Ngũ Lão, Q1, TP.HCM', N'10', N'60',  N'2020', N'active'),
(305, N'Tòa nhà E', N'35 Trần Hưng Đạo, Q1, TP.HCM', N'12', N'72',  N'2016', N'inactive');
GO

------------------------------------------------------------
-- 5. APARTMENTS (Depends on: Customers, Buildings)
------------------------------------------------------------
INSERT INTO dbo.Apartments (Id, name, floor, buildingId, area, rooms, customerId) VALUES
(401, N'L-101', N'1',  301, 65.0000, N'101', 201),
(402, N'L-204', N'2',  301, 70.0000, N'204', 202),
(403, N'B-202', N'2',  302, 80.0000, N'202', 203),
(404, N'C-301', N'3',  303, 95.5000, N'301', 204),
(405, N'C-302', N'3',  303, 90.2500, N'302', 205),
(406, N'A-1501', N'15', 301, 75.5000, N'1501', 206),
(407, N'B-802', N'8', 302, 68.0000, N'802', 207),
(408, N'C-1203', N'12', 303, 88.7500, N'1203', 208),
(409, N'D-504', N'5', 304, 72.3000, N'504', 209),
(410, N'A-1805', N'18', 301, 82.0000, N'1805', 210),
(411, N'A-401', N'4', 301, 65.5000, N'401', 211), -- Tòa A
(412, N'A-502', N'5', 301, 72.0000, N'502', 212),
(413, N'A-603', N'6', 301, 85.0000, N'603', 213),
(414, N'A-704', N'7', 301, 90.5000, N'704', 214),
(415, N'B-301', N'3', 302, 60.0000, N'301', 215), -- Tòa B
(416, N'B-402', N'4', 302, 68.5000, N'402', 216),
(417, N'B-505', N'5', 302, 75.0000, N'505', 217),
(418, N'B-606', N'6', 302, 82.0000, N'606', 218),
(419, N'C-801', N'8', 303, 100.0000, N'801', 219), -- Tòa C
(420, N'C-902', N'9', 303, 95.0000, N'902', 220),
(421, N'C-1003', N'10', 303, 110.5000, N'1003', 221),
(422, N'C-1104', N'11', 303, 88.0000, N'1104', 222),
(423, N'C-1205', N'12', 303, 92.5000, N'1205', 223),
(424, N'D-201', N'2', 304, 55.0000, N'201', 224), -- Tòa D
(425, N'D-302', N'3', 304, 58.0000, N'302', 225),
(426, N'D-403', N'4', 304, 62.5000, N'403', 226),
(427, N'D-505', N'5', 304, 70.0000, N'505', 227),
(428, N'E-201', N'2', 305, 120.0000, N'201', 228), -- Tòa E
(429, N'E-302', N'3', 305, 135.0000, N'302', 229),
(430, N'E-404', N'4', 305, 115.0000, N'404', 230);
GO

------------------------------------------------------------
-- 6. INVOICES (Depends on: Customers, Apartments)
------------------------------------------------------------
INSERT INTO dbo.Invoices (Id, invoiceNumber, customerId, apartmentId, issueDate, dueDate, status, totalAmount, paidAmount, paidDate, notes) VALUES
(501, N'INV-2025-001', 201, 401, '2025-06-01', '2025-06-15', N'paid',    1500000, 1500000, '2025-06-05', N'Thanh toán đúng hạn'),
(502, N'INV-2025-002', 202, 402, '2025-06-01', '2025-06-15', N'partial', 2000000, 1200000, '2025-06-10', N'Đã thanh toán một phần'),
(503, N'INV-2025-003', 203, 403, '2025-06-01', '2025-06-20', N'pending', 1200000,       0, NULL,        N'Chờ thanh toán'),
(504, N'INV-2025-004', 204, 404, '2025-06-05', '2025-06-20', N'paid',    1800000, 1800000, '2025-06-12', N'OK'),
(505, N'INV-2025-005', 205, 405, '2025-06-10', '2025-06-25', N'overdue', 1700000,  500000, '2025-06-26', N'Quá hạn, còn thiếu'),
-- 5 hóa đơn mới cho 5 cư dân mới
(506, N'INV-2025-006', 206, 406, '2025-07-01', '2025-07-15', N'paid', 2200000, 2200000, '2025-07-08', N'Thanh toán đầy đủ'),
(507, N'INV-2025-007', 207, 407, '2025-07-01', '2025-07-15', N'partial', 1950000, 1000000, '2025-07-12', N'Đã thanh toán một phần'),
(508, N'INV-2025-008', 208, 408, '2025-07-05', '2025-07-20', N'pending', 2500000, 0, NULL, N'Chờ thanh toán'),
(509, N'INV-2025-009', 209, 409, '2025-07-10', '2025-07-25', N'paid', 1800000, 1800000, '2025-07-18', N'Thanh toán đúng hạn'),
(510, N'INV-2025-010', 210, 410, '2025-07-15', '2025-07-30', N'overdue', 2400000, 800000, '2025-08-01', N'Quá hạn thanh toán');
GO

------------------------------------------------------------
-- 7. INVOICE ITEMS (Depends on: Invoices, Categories)
------------------------------------------------------------
INSERT INTO dbo.InvoiceItems (invoiceId, description, amount, categoryId) VALUES
(501, N'Phí dịch vụ tháng 6/2025', 1200000, 101),
(501, N'Phí gửi xe tháng 6/2025',   300000, 105),
(502, N'Phí dịch vụ tháng 6/2025', 1200000, 101),
(502, N'Phí bảo trì tháng 6/2025',  800000, 120),
(503, N'Phí dịch vụ tháng 6/2025', 1200000, 101),
-- Invoice Items cho 5 hóa đơn mới (mỗi hóa đơn có 3 items trở lên)
-- Invoice 506: 3 items
(506, N'Phí dịch vụ tháng 7/2025', 1500000, 101),
(506, N'Phí gửi xe tháng 7/2025', 400000, 105),
(506, N'Phí sử dụng tiện ích tháng 7/2025', 300000, 107),
-- Invoice 507: 4 items
(507, N'Phí dịch vụ tháng 7/2025', 1200000, 101),
(507, N'Phí bảo trì tháng 7/2025', 500000, 120),
(507, N'Phí gửi xe tháng 7/2025', 150000, 105),
(507, N'Phí quản lý chung tháng 7/2025', 100000, 119),
-- Invoice 508: 3 items
(508, N'Phí dịch vụ tháng 7/2025', 1800000, 101),
(508, N'Phí bảo trì tháng 7/2025', 500000, 120),
(508, N'Phí sử dụng tiện ích tháng 7/2025', 200000, 107),
-- Invoice 509: 3 items
(509, N'Phí dịch vụ tháng 7/2025', 1200000, 101),
(509, N'Phí gửi xe tháng 7/2025', 350000, 105),
(509, N'Phí quản lý chung tháng 7/2025', 250000, 119),
-- Invoice 510: 4 items
(510, N'Phí dịch vụ tháng 7/2025', 1600000, 101),
(510, N'Phí bảo trì tháng 7/2025', 600000, 120),
(510, N'Phí gửi xe tháng 7/2025', 150000, 105),
(510, N'Phí sử dụng tiện ích tháng 7/2025', 50000, 107);
GO

------------------------------------------------------------
-- 8. CONTRACTORS (No dependencies)
------------------------------------------------------------
INSERT INTO dbo.Contractors (Id, name, taxCode, address, phone, email, representativeName, representativePosition, status) VALUES
(801, N'CTY TNHH Xây dựng ABC',       N'0310000001', N'123 Lê Lợi, Q1, TP.HCM', N'0909000001', N'contact@abc.com',         N'Nguyễn Văn Á', N'Giám đốc',           N'active'),
(802, N'CT CP Kỹ thuật Điện MNP',     N'0310000002', N'456 Nguyễn Huệ, Q1',     N'0909000002', N'info@mnp-electric.com',   N'Trần Thị Ấ',   N'Tổng giám đốc',       N'active'),
(803, N'CT TNHH Dịch vụ Vệ sinh SS',  N'0310000003', N'789 CMT8, Q3',            N'0909000003', N'contact@cleanss.com',    N'Phạm Văn Ẫ',   N'Giám đốc điều hành', N'active'),
(804, N'CT CP An Ninh Toàn Cầu',      N'0310000004', N'45 Nguyễn Cư Trinh, Q1', N'0909000004', N'sales@antoan.com',        N'Lê Thị Ân',     N'Trưởng phòng KD',     N'inactive'),
(805, N'CT TNHH Môi Trường Xanh',     N'0310000005', N'18 Phạm Văn Đồng, TP.HCM', N'0909000005', N'info@xanhmt.com',       N'Lê Quang Đạt', N'Giám đốc',           N'banned'),
-- 10 nhà thầu mới
(806, N'CTY TNHH Xây dựng Thành Công', N'0310000006', N'234 Nguyễn Trãi, Q5, TP.HCM', N'0909000006', N'info@thanhcong.com', N'Võ Minh Tuấn', N'Giám đốc', N'active'),
(807, N'CT CP Cơ điện lạnh Việt Nam', N'0310000007', N'567 Võ Văn Tần, Q3, TP.HCM', N'0909000007', N'contact@codienlanh.vn', N'Đỗ Thị Hương', N'Tổng giám đốc', N'active'),
(808, N'CT TNHH Dịch vụ Bảo trì Tổng hợp', N'0310000008', N'89 Điện Biên Phủ, Q.Bình Thạnh, TP.HCM', N'0909000008', N'service@baotri.com', N'Bùi Văn Hùng', N'Giám đốc điều hành', N'active'),
(809, N'CT CP Nước sạch Miền Nam', N'0310000009', N'123 Trường Chinh, Q.Tân Bình, TP.HCM', N'0909000009', N'info@nuocsach.vn', N'Ngô Thị Lan', N'Phó giám đốc', N'active'),
(810, N'CTY TNHH Thang máy Đông Dương', N'0310000010', N'456 Hoàng Văn Thụ, Q.Phú Nhuận, TP.HCM', N'0909000010', N'sales@thangmay.com', N'Phan Đức Thắng', N'Giám đốc', N'active'),
(811, N'CT CP Cảnh quan Đô thị', N'0310000011', N'789 Lê Đức Thọ, Q.Gò Vấp, TP.HCM', N'0909000011', N'contact@canhquan.vn', N'Trịnh Văn Nam', N'Tổng giám đốc', N'active'),
(812, N'CT TNHH An toàn Lao động Sài Gòn', N'0310000012', N'321 Nguyễn Văn Cừ, Q5, TP.HCM', N'0909000012', N'info@antoan.com', N'Lý Thị Mai', N'Giám đốc', N'active'),
(813, N'CT CP Vật liệu Xây dựng Hùng Vương', N'0310000013', N'654 Cách Mạng Tháng 8, Q10, TP.HCM', N'0909000013', N'sales@hungvuong.com', N'Hoàng Văn Đức', N'Phó giám đốc', N'active'),
(814, N'CT TNHH Dịch vụ Vệ sinh Công nghiệp', N'0310000014', N'987 Hậu Giang, Q6, TP.HCM', N'0909000014', N'contact@vesinhcn.com', N'Vũ Thị Hoa', N'Giám đốc điều hành', N'active'),
(815, N'CT CP Hệ thống PCCC Thành Đô', N'0310000015', N'147 Tân Hương, Q.Tân Phú, TP.HCM', N'0909000015', N'info@pccc.com', N'Đặng Văn Long', N'Giám đốc', N'active');
GO

------------------------------------------------------------
-- 9. TENDERS (Depends on: Users)
-- Cập nhật status để khớp với schema mới: DRAFT, OPEN, CLOSED, GRADING, AWARDED, CANCELLED
------------------------------------------------------------
INSERT INTO dbo.Tenders (Id, code, name, description, estimatedBudget, startDate, endDate, status, createdBy, createdAt) VALUES
(901, N'GT001', N'Vệ sinh khu vực chung',        N'Dịch vụ vệ sinh định kỳ',              200000000, '2025-06-01', '2025-07-01', N'OPEN', 4, '2025-06-01'),
(902, N'GT002', N'Chăm sóc cây xanh',            N'Bảo dưỡng & trồng mới cây xanh',       350000000, '2025-06-05', '2025-07-05', N'OPEN', 4, '2025-06-05'),
(903, N'GT003', N'Bảo trì hệ thống điện',        N'Kiểm tra, thay thế thiết bị điện',     500000000, '2025-06-10', '2025-07-20', N'CLOSED', 4, '2025-06-10'),
(904, N'GT004', N'Sơn lại tòa nhà B',            N'Sơn ngoại thất & khu vực chung',       800000000, '2025-06-15', '2025-08-30', N'OPEN', 4, '2025-06-15'),
(905, N'GT005', N'Lắp đặt hệ thống camera',      N'Camera giám sát toàn khu',            1200000000, '2025-06-20', '2025-09-01', N'AWARDED', 4, '2025-06-20'),
-- 10 gói thầu mới
(906, N'GT006', N'Nâng cấp hệ thống thang máy', N'Thay thế và nâng cấp hệ thống thang máy tòa A', 1500000000, '2025-07-01', '2025-08-15', N'OPEN', 4, '2025-07-01'),
(907, N'GT007', N'Lắp đặt hệ thống PCCC', N'Lắp đặt hệ thống phòng cháy chữa cháy toàn tòa nhà', 800000000, '2025-07-05', '2025-08-20', N'OPEN', 4, '2025-07-05'),
(908, N'GT008', N'Bảo trì hệ thống điều hòa', N'Bảo trì và sửa chữa hệ thống điều hòa không khí', 600000000, '2025-07-10', '2025-08-30', N'CLOSED', 4, '2025-07-10'),
(909, N'GT009', N'Thi công cảnh quan sân vườn', N'Thiết kế và thi công cảnh quan sân vườn tầng trệt', 450000000, '2025-07-15', '2025-09-10', N'GRADING', 4, '2025-07-15'),
(910, N'GT010', N'Cải tạo hệ thống cấp nước', N'Nâng cấp và cải tạo hệ thống cấp nước sinh hoạt', 700000000, '2025-07-20', '2025-09-15', N'OPEN', 4, '2025-07-20'),
(911, N'GT011', N'Lắp đặt hệ thống chiếu sáng LED', N'Thay thế đèn chiếu sáng bằng hệ thống LED tiết kiệm điện', 350000000, '2025-08-01', '2025-09-20', N'OPEN', 4, '2025-08-01'),
(912, N'GT012', N'Bảo trì hệ thống thông gió', N'Bảo trì và vệ sinh hệ thống thông gió tòa nhà', 280000000, '2025-08-05', '2025-09-25', N'CLOSED', 4, '2025-08-05'),
(913, N'GT013', N'Thi công lát gạch sảnh chính', N'Thi công lát gạch và trang trí sảnh chính tòa nhà', 550000000, '2025-08-10', '2025-10-05', N'PENDING_APPROVAL', 4, '2025-08-10'),
(914, N'GT014', N'Lắp đặt cửa tự động', N'Lắp đặt hệ thống cửa tự động cho lối vào chính', 320000000, '2025-08-15', '2025-10-10', N'OPEN', 4, '2025-08-15'),
(915, N'GT015', N'Bảo trì hệ thống báo cháy', N'Kiểm tra và bảo trì hệ thống báo cháy tự động', 400000000, '2025-08-20', '2025-10-15', N'DRAFT', 4, '2025-08-20');
GO

------------------------------------------------------------
-- 10. TENDER DOCUMENTS (Depends on: Tenders)
------------------------------------------------------------
INSERT INTO dbo.TenderDocuments (tenderId, [value]) VALUES
(901, N'/docs/gt001/specs.pdf'),
(901, N'/docs/gt001/scope.docx'),
(902, N'/docs/gt002/specs.pdf'),
(903, N'/docs/gt003/checklist.xlsx'),
(905, N'/docs/gt005/contract.pdf');
GO

------------------------------------------------------------
-- 11. TENDER CRITERIA (Depends on: Tenders, Users)
-- Dữ liệu mẫu cho module Tender với các tiêu chí kỹ thuật và tài chính
------------------------------------------------------------
INSERT INTO dbo.TenderCriteria (tenderId, Name, Description, MaxScore, Weight, Type, [Order], IsActive, CreatedBy) VALUES
-- Tender 901: Vệ sinh khu vực chung
(901, N'Kinh nghiệm triển khai', N'Kinh nghiệm thực hiện các dự án tương tự', 30, 30, N'TECHNICAL', 1, 1, 4),
(901, N'Năng lực tài chính', N'Khả năng tài chính của nhà thầu', 20, 20, N'TECHNICAL', 2, 1, 4),
(901, N'Phương án kỹ thuật', N'Phương án triển khai chi tiết', 50, 50, N'TECHNICAL', 3, 1, 4),
(901, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 902: Chăm sóc cây xanh
(902, N'Kinh nghiệm', N'Kinh nghiệm chăm sóc cây xanh', 40, 40, N'TECHNICAL', 1, 1, 4),
(902, N'Đội ngũ nhân sự', N'Trình độ và số lượng nhân sự', 30, 30, N'TECHNICAL', 2, 1, 4),
(902, N'Thiết bị', N'Thiết bị và công cụ', 30, 30, N'TECHNICAL', 3, 1, 4),
(902, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tiêu chí cho 10 gói thầu mới (giả định đã tạo khi còn DRAFT)
-- Tender 906: Nâng cấp hệ thống thang máy
(906, N'Kinh nghiệm lắp đặt thang máy', N'Số năm kinh nghiệm và số dự án đã thực hiện', 40, 40, N'TECHNICAL', 1, 1, 4),
(906, N'Chứng nhận chất lượng', N'Chứng nhận ISO, chứng chỉ kỹ thuật', 30, 30, N'TECHNICAL', 2, 1, 4),
(906, N'Phương án kỹ thuật', N'Phương án nâng cấp chi tiết và bảo hành', 30, 30, N'TECHNICAL', 3, 1, 4),
(906, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 907: Lắp đặt hệ thống PCCC
(907, N'Kinh nghiệm PCCC', N'Kinh nghiệm lắp đặt hệ thống PCCC', 35, 35, N'TECHNICAL', 1, 1, 4),
(907, N'Thiết bị và vật tư', N'Chất lượng thiết bị PCCC', 35, 35, N'TECHNICAL', 2, 1, 4),
(907, N'Đội ngũ kỹ thuật', N'Trình độ và số lượng kỹ thuật viên', 30, 30, N'TECHNICAL', 3, 1, 4),
(907, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 908: Bảo trì hệ thống điều hòa
(908, N'Kinh nghiệm bảo trì', N'Kinh nghiệm bảo trì hệ thống điều hòa', 40, 40, N'TECHNICAL', 1, 1, 4),
(908, N'Thời gian bảo hành', N'Thời gian bảo hành và dịch vụ sau bảo trì', 30, 30, N'TECHNICAL', 2, 1, 4),
(908, N'Phương án bảo trì', N'Kế hoạch bảo trì chi tiết', 30, 30, N'TECHNICAL', 3, 1, 4),
(908, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 909: Thi công cảnh quan sân vườn
(909, N'Kinh nghiệm thiết kế cảnh quan', N'Kinh nghiệm thiết kế và thi công cảnh quan', 35, 35, N'TECHNICAL', 1, 1, 4),
(909, N'Chất lượng vật liệu', N'Chất lượng cây xanh và vật liệu', 35, 35, N'TECHNICAL', 2, 1, 4),
(909, N'Thời gian thi công', N'Thời gian hoàn thành và bảo hành', 30, 30, N'TECHNICAL', 3, 1, 4),
(909, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 910: Cải tạo hệ thống cấp nước
(910, N'Kinh nghiệm cải tạo', N'Kinh nghiệm cải tạo hệ thống cấp nước', 40, 40, N'TECHNICAL', 1, 1, 4),
(910, N'Chất lượng vật tư', N'Chất lượng ống nước và phụ kiện', 30, 30, N'TECHNICAL', 2, 1, 4),
(910, N'Phương án thi công', N'Phương án thi công và bảo hành', 30, 30, N'TECHNICAL', 3, 1, 4),
(910, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 911: Lắp đặt hệ thống chiếu sáng LED
(911, N'Kinh nghiệm LED', N'Kinh nghiệm lắp đặt hệ thống LED', 35, 35, N'TECHNICAL', 1, 1, 4),
(911, N'Chất lượng đèn LED', N'Chất lượng và tuổi thọ đèn LED', 35, 35, N'TECHNICAL', 2, 1, 4),
(911, N'Tiết kiệm năng lượng', N'Mức độ tiết kiệm điện năng', 30, 30, N'TECHNICAL', 3, 1, 4),
(911, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 912: Bảo trì hệ thống thông gió
(912, N'Kinh nghiệm bảo trì', N'Kinh nghiệm bảo trì hệ thống thông gió', 40, 40, N'TECHNICAL', 1, 1, 4),
(912, N'Thời gian bảo hành', N'Thời gian bảo hành và dịch vụ', 30, 30, N'TECHNICAL', 2, 1, 4),
(912, N'Phương án bảo trì', N'Kế hoạch bảo trì định kỳ', 30, 30, N'TECHNICAL', 3, 1, 4),
(912, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 913: Thi công lát gạch sảnh chính
(913, N'Kinh nghiệm thi công', N'Kinh nghiệm thi công lát gạch', 35, 35, N'TECHNICAL', 1, 1, 4),
(913, N'Chất lượng gạch', N'Chất lượng và mẫu mã gạch', 35, 35, N'TECHNICAL', 2, 1, 4),
(913, N'Thời gian thi công', N'Thời gian hoàn thành và bảo hành', 30, 30, N'TECHNICAL', 3, 1, 4),
(913, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 914: Lắp đặt cửa tự động
(914, N'Kinh nghiệm lắp đặt', N'Kinh nghiệm lắp đặt cửa tự động', 40, 40, N'TECHNICAL', 1, 1, 4),
(914, N'Chất lượng cửa', N'Chất lượng và tính năng cửa tự động', 30, 30, N'TECHNICAL', 2, 1, 4),
(914, N'Bảo hành và bảo trì', N'Thời gian bảo hành và dịch vụ', 30, 30, N'TECHNICAL', 3, 1, 4),
(914, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4),
-- Tender 915: Bảo trì hệ thống báo cháy (DRAFT)
(915, N'Kinh nghiệm bảo trì', N'Kinh nghiệm bảo trì hệ thống báo cháy', 40, 40, N'TECHNICAL', 1, 1, 4),
(915, N'Thiết bị thay thế', N'Chất lượng thiết bị thay thế', 30, 30, N'TECHNICAL', 2, 1, 4),
(915, N'Thời gian bảo hành', N'Thời gian bảo hành và dịch vụ', 30, 30, N'TECHNICAL', 3, 1, 4),
(915, N'Giá dự thầu', N'Giá dự thầu (thấp nhất = 100 điểm)', 100, 100, N'FINANCIAL', 1, 1, 4);
GO

------------------------------------------------------------
-- 12. BIDS (Depends on: Tenders, Contractors, Users)
-- Cập nhật để khớp với schema mới (có totalScore, ranking, isWinner, awardedBy)
------------------------------------------------------------
INSERT INTO dbo.Bids (Id, tenderId, contractorId, bidAmount, bidDate, technicalScore, financialScore, totalScore, ranking, isWinner, status) VALUES
(1001, 901, 801, 180000000, '2025-06-10', 88.0000, 85.0000, 86.5000, 1, 0, N'approved'),
(1002, 901, 802, 190000000, '2025-06-11', 80.0000, 82.0000, 81.0000, 2, 0, N'pending'),
(1003, 902, 803, 320000000, '2025-06-12', 86.0000, 84.0000, 85.0000, 1, 0, N'pending'),
(1004, 903, 804, 470000000, '2025-06-15', 78.0000, 80.0000, 79.0000, 1, 0, N'rejected'),
(1005, 905, 805, 1150000000, '2025-06-25', 90.0000, 88.0000, 89.0000, 1, 1, N'approved'),
-- Hồ sơ dự thầu cho 10 gói thầu mới
-- Tender 906: Nâng cấp hệ thống thang máy
(1006, 906, 810, 1480000000, '2025-07-05', NULL, NULL, NULL, NULL, 0, N'pending'),
(1007, 906, 806, 1520000000, '2025-07-06', NULL, NULL, NULL, NULL, 0, N'pending'),
(1008, 906, 808, 1450000000, '2025-07-07', NULL, NULL, NULL, NULL, 0, N'pending'),
(1009, 906, 813, 1500000000, '2025-07-08', NULL, NULL, NULL, NULL, 0, N'pending'),
-- Tender 907: Lắp đặt hệ thống PCCC
(1010, 907, 815, 780000000, '2025-07-10', NULL, NULL, NULL, NULL, 0, N'pending'),
(1011, 907, 812, 820000000, '2025-07-11', NULL, NULL, NULL, NULL, 0, N'pending'),
(1012, 907, 808, 750000000, '2025-07-12', NULL, NULL, NULL, NULL, 0, N'pending'),
-- Tender 908: Bảo trì hệ thống điều hòa
(1013, 908, 807, 580000000, '2025-07-15', 85.5000, 92.0000, 88.7500, 1, 0, N'approved'),
(1014, 908, 808, 620000000, '2025-07-16', 82.0000, 87.0000, 84.5000, 2, 0, N'pending'),
(1015, 908, 806, 600000000, '2025-07-17', 80.0000, 88.0000, 84.0000, 3, 0, N'pending'),
-- Tender 909: Thi công cảnh quan sân vườn
(1016, 909, 811, 430000000, '2025-07-20', 88.0000, 90.0000, 89.0000, 1, 0, N'pending'),
(1017, 909, 806, 450000000, '2025-07-21', 85.0000, 88.0000, 86.5000, 2, 0, N'pending'),
(1018, 909, 808, 440000000, '2025-07-22', 82.0000, 89.0000, 85.5000, 3, 0, N'pending'),
-- Tender 910: Cải tạo hệ thống cấp nước
(1019, 910, 809, 680000000, '2025-07-25', NULL, NULL, NULL, NULL, 0, N'pending'),
(1020, 910, 808, 720000000, '2025-07-26', NULL, NULL, NULL, NULL, 0, N'pending'),
(1021, 910, 806, 700000000, '2025-07-27', NULL, NULL, NULL, NULL, 0, N'pending'),
(1022, 910, 813, 690000000, '2025-07-28', NULL, NULL, NULL, NULL, 0, N'pending'),
-- Tender 911: Lắp đặt hệ thống chiếu sáng LED
(1023, 911, 807, 340000000, '2025-08-05', NULL, NULL, NULL, NULL, 0, N'pending'),
(1024, 911, 808, 360000000, '2025-08-06', NULL, NULL, NULL, NULL, 0, N'pending'),
(1025, 911, 806, 350000000, '2025-08-07', NULL, NULL, NULL, NULL, 0, N'pending'),
-- Tender 912: Bảo trì hệ thống thông gió
(1026, 912, 808, 270000000, '2025-08-10', 87.0000, 91.0000, 89.0000, 1, 0, N'approved'),
(1027, 912, 814, 280000000, '2025-08-11', 84.0000, 89.0000, 86.5000, 2, 0, N'pending'),
(1028, 912, 807, 275000000, '2025-08-12', 81.0000, 90.0000, 85.5000, 3, 0, N'pending'),
-- Tender 913: Thi công lát gạch sảnh chính
(1029, 913, 806, 530000000, '2025-08-15', 90.0000, 92.0000, 91.0000, 1, 0, N'pending'),
(1030, 913, 813, 550000000, '2025-08-16', 88.0000, 89.0000, 88.5000, 2, 0, N'pending'),
(1031, 913, 808, 540000000, '2025-08-17', 85.0000, 91.0000, 88.0000, 3, 0, N'pending'),
-- Tender 914: Lắp đặt cửa tự động
(1032, 914, 810, 310000000, '2025-08-20', NULL, NULL, NULL, NULL, 0, N'pending'),
(1033, 914, 806, 330000000, '2025-08-21', NULL, NULL, NULL, NULL, 0, N'pending'),
(1034, 914, 808, 320000000, '2025-08-22', NULL, NULL, NULL, NULL, 0, N'pending');
-- Tender 915: Bảo trì hệ thống báo cháy (DRAFT - chưa có hồ sơ)
-- Không có hồ sơ vì gói thầu đang ở trạng thái DRAFT
GO

------------------------------------------------------------
-- 13. BID CRITERIA SCORES (Depends on: Bids, TenderCriteria, Users)
-- Dữ liệu mẫu cho điểm chi tiết theo từng tiêu chí
-- Sử dụng subquery để lấy đúng criteriaId dựa trên tenderId và Order
------------------------------------------------------------
-- Bid 1001 (Tender 901)
INSERT INTO dbo.BidCriteriaScores (bidId, criteriaId, score, notes, scoredBy)
SELECT 1001, Id, 
  CASE [Order] 
    WHEN 1 THEN 28 
    WHEN 2 THEN 18 
    WHEN 3 THEN 45 
    ELSE 85 
  END,
  CASE [Order]
    WHEN 1 THEN N'Kinh nghiệm tốt'
    WHEN 2 THEN N'Năng lực tài chính ổn định'
    WHEN 3 THEN N'Phương án kỹ thuật chi tiết'
    ELSE N'Giá hợp lý'
  END,
  4
FROM dbo.TenderCriteria WHERE tenderId = 901 AND IsActive = 1;

-- Bid 1002 (Tender 901)
INSERT INTO dbo.BidCriteriaScores (bidId, criteriaId, score, notes, scoredBy)
SELECT 1002, Id,
  CASE [Order]
    WHEN 1 THEN 25
    WHEN 2 THEN 16
    WHEN 3 THEN 40
    ELSE 82
  END,
  CASE [Order]
    WHEN 1 THEN N'Kinh nghiệm trung bình'
    WHEN 2 THEN N'Năng lực tài chính tốt'
    WHEN 3 THEN N'Phương án kỹ thuật đầy đủ'
    ELSE N'Giá cao hơn'
  END,
  4
FROM dbo.TenderCriteria WHERE tenderId = 901 AND IsActive = 1;

-- Bid 1003 (Tender 902)
INSERT INTO dbo.BidCriteriaScores (bidId, criteriaId, score, notes, scoredBy)
SELECT 1003, Id,
  CASE [Order]
    WHEN 1 THEN 38
    WHEN 2 THEN 28
    WHEN 3 THEN 27
    ELSE 84
  END,
  CASE [Order]
    WHEN 1 THEN N'Kinh nghiệm dồi dào'
    WHEN 2 THEN N'Đội ngũ chuyên nghiệp'
    WHEN 3 THEN N'Thiết bị hiện đại'
    ELSE N'Giá cạnh tranh'
  END,
  4
FROM dbo.TenderCriteria WHERE tenderId = 902 AND IsActive = 1;
GO

------------------------------------------------------------
-- 14. TRANSACTIONS (Depends on: Categories, Invoices, Bids, Tenders, Contractors, EmployeeSalaries, Apartments, Customers)
-- Dữ liệu mẫu với đủ các trường hợp để test module Thuế
------------------------------------------------------------
INSERT INTO dbo.Transactions ([amount], [date], categoryId, description, [type], invoiceId, bidId, tenderId, contractorId, status, apartmentId, customerId) VALUES
-- Income transactions (có VAT Output - tax-inclusive)
(1200000, '2025-06-05', 101, N'Thu phí dịch vụ - INV-2025-001', N'income', 501, NULL, NULL, NULL, N'paid', 401, 201),
(300000,  '2025-06-05', 105, N'Thu phí gửi xe - INV-2025-001',    N'income', 501, NULL, NULL, NULL, N'paid', 401, 201),
(1700000, '2025-06-26', 120, N'Thu phí bảo trì (một phần) - Miễn VAT', N'income', 505, NULL, NULL, NULL, N'paid', NULL, 205),
(5000000, '2025-06-15', 108, N'Thu phí cho thuê mặt bằng - VAT 5% + PIT 5%', N'income', NULL, NULL, NULL, NULL, N'paid', NULL, NULL),
-- Expense transactions (có VAT Input - tax-exclusive)
(25000000,'2025-06-10', 103, N'Chi lương nhân viên - Miễn VAT',     N'expense', NULL, NULL, NULL, NULL, N'paid', NULL, NULL),
(15000000,'2025-06-12', 104, N'Chi điện nước khu vực chung - VAT 10% Input',     N'expense', NULL, NULL, NULL, NULL, N'paid', NULL, NULL),
(5000000, '2025-06-20', 102, N'Chi bảo trì & sửa chữa - VAT 10% Input', N'expense', NULL, NULL, NULL, NULL, N'paid', NULL, NULL),
(3000000, '2025-06-25', 112, N'Chi vệ sinh & thu gom rác - VAT 10% Input', N'expense', NULL, NULL, NULL, NULL, N'paid', NULL, NULL),
(2000000, '2025-06-28', 116, N'Chi thuế & lệ phí - Miễn VAT', N'expense', NULL, NULL, NULL, NULL, N'paid', NULL, NULL),
-- Transactions cho 5 hóa đơn mới (mỗi invoice item = 1 transaction income)
-- Invoice 506: 3 transactions
(1500000, '2025-07-08', 101, N'Thu phí dịch vụ - INV-2025-006', N'income', 506, NULL, NULL, NULL, N'paid', 406, 206),
(400000, '2025-07-08', 105, N'Thu phí gửi xe - INV-2025-006', N'income', 506, NULL, NULL, NULL, N'paid', 406, 206),
(300000, '2025-07-08', 107, N'Thu phí sử dụng tiện ích - INV-2025-006', N'income', 506, NULL, NULL, NULL, N'paid', 406, 206),
-- Invoice 507: 4 transactions
(1200000, '2025-07-12', 101, N'Thu phí dịch vụ - INV-2025-007', N'income', 507, NULL, NULL, NULL, N'paid', 407, 207),
(500000, '2025-07-12', 120, N'Thu phí bảo trì - INV-2025-007', N'income', 507, NULL, NULL, NULL, N'paid', 407, 207),
(150000, '2025-07-12', 105, N'Thu phí gửi xe - INV-2025-007', N'income', 507, NULL, NULL, NULL, N'paid', 407, 207),
(100000, '2025-07-12', 119, N'Thu phí quản lý chung - INV-2025-007', N'income', 507, NULL, NULL, NULL, N'paid', 407, 207),
-- Invoice 508: 3 transactions (pending - chưa thanh toán)
(1800000, '2025-07-20', 101, N'Thu phí dịch vụ - INV-2025-008', N'income', 508, NULL, NULL, NULL, N'pending', 408, 208),
(500000, '2025-07-20', 120, N'Thu phí bảo trì - INV-2025-008', N'income', 508, NULL, NULL, NULL, N'pending', 408, 208),
(200000, '2025-07-20', 107, N'Thu phí sử dụng tiện ích - INV-2025-008', N'income', 508, NULL, NULL, NULL, N'pending', 408, 208),
-- Invoice 509: 3 transactions
(1200000, '2025-07-18', 101, N'Thu phí dịch vụ - INV-2025-009', N'income', 509, NULL, NULL, NULL, N'paid', 409, 209),
(350000, '2025-07-18', 105, N'Thu phí gửi xe - INV-2025-009', N'income', 509, NULL, NULL, NULL, N'paid', 409, 209),
(250000, '2025-07-18', 119, N'Thu phí quản lý chung - INV-2025-009', N'income', 509, NULL, NULL, NULL, N'paid', 409, 209),
-- Invoice 510: 4 transactions (overdue - quá hạn)
(1600000, '2025-08-01', 101, N'Thu phí dịch vụ - INV-2025-010', N'income', 510, NULL, NULL, NULL, N'paid', 410, 210),
(600000, '2025-08-01', 120, N'Thu phí bảo trì - INV-2025-010', N'income', 510, NULL, NULL, NULL, N'paid', 410, 210),
(150000, '2025-08-01', 105, N'Thu phí gửi xe - INV-2025-010', N'income', 510, NULL, NULL, NULL, N'paid', 410, 210),
(50000, '2025-08-01', 107, N'Thu phí sử dụng tiện ích - INV-2025-010', N'income', 510, NULL, NULL, NULL, N'paid', 410, 210),
-- 3 giao dịch chi mới (không trùng tên)
(12000000, '2025-07-15', 110, N'Chi điện khu vực chung tháng 7/2025 - VAT 10% Input', N'expense', NULL, NULL, NULL, NULL, N'paid', NULL, NULL),
(8500000, '2025-07-20', 111, N'Chi nước khu vực chung tháng 7/2025 - VAT 10% Input', N'expense', NULL, NULL, NULL, NULL, N'paid', NULL, NULL),
(18000000, '2025-07-25', 115, N'Chi bảo hiểm tòa nhà năm 2025 - VAT 10% Input', N'expense', NULL, NULL, NULL, NULL, N'paid', NULL, NULL);
GO

------------------------------------------------------------
-- 15. REPORTS (No dependencies)
------------------------------------------------------------
INSERT INTO dbo.Reports (Id, month, [year], totalIncome, totalExpense, balance) VALUES
(601, 5,  2025, 75000000, 50000000, 25000000),
(602, 6,  2025, 65000000, 52000000, 13000000),
(603, 7,  2025, 40000000, 45000000, -5000000),
(604, 8,  2025, 80000000, 60000000, 20000000),
(605, 12, 2024, 90000000, 85000000, 5000000);
GO

------------------------------------------------------------
-- 16. REPORT DETAILS (Depends on: Reports)
------------------------------------------------------------
INSERT INTO dbo.ReportDetails (Id, reportId) VALUES
(701, 601), (702, 602), (703, 603), (704, 604), (705, 605);
GO

------------------------------------------------------------
-- 17. REPORT CATEGORY DETAILS (Depends on: ReportDetails, Categories)
------------------------------------------------------------
INSERT INTO dbo.ReportCategoryDetails (reportDetailId, categoryId, categoryName, amount, [type]) VALUES
(701, 101, N'Phí dịch vụ',     30000000, N'income'),
(701, 120, N'Phí bảo trì',     20000000, N'income'),
(701, 103, N'Lương nhân viên', 25000000, N'expense'),
(702, 101, N'Phí dịch vụ',     35000000, N'income'),
(702, 104, N'Điện nước',       17000000, N'expense');
GO

------------------------------------------------------------
-- 18. REPORT INVOICE SUMMARY (Depends on: ReportDetails)
------------------------------------------------------------
INSERT INTO dbo.ReportInvoiceSummary (reportDetailId, totalIssued, totalPaid, totalOverdue, collectionRate) VALUES
(701, 8000000,  6500000, 1500000, 81.2500),
(702, 9000000,  7000000, 2000000, 77.7778),
(703, 5000000,  3000000, 2000000, 60.0000),
(704, 12000000, 9000000, 3000000, 75.0000),
(705, 15000000, 13000000, 2000000, 86.6667);
GO

------------------------------------------------------------
-- 19. TAX TYPES (No dependencies)
------------------------------------------------------------
SET IDENTITY_INSERT dbo.TaxTypes ON;
INSERT INTO dbo.TaxTypes (Id, Code, Name, DefaultRate, DefaultDirection, IsActive) VALUES
(1, 'VAT_OUTPUT', N'Thuế GTGT Đầu ra', 10.00, 'OUTPUT', 1),
(2, 'VAT_INPUT', N'Thuế GTGT Đầu vào', 10.00, 'INPUT', 1),
(3, 'MAINTENANCE_FEE', N'Phí Bảo Trì 2% (Miễn thuế)', 0.00, 'OUTPUT', 1),
(4, 'VAT_RENTAL', N'Thuế GTGT (Cho thuê khoán)', 5.00, 'OUTPUT', 1),
(5, 'PIT_RENTAL', N'Thuế TNCN (Cho thuê khoán)', 5.00, 'OUTPUT', 1),
(6, 'LAND_TAX', N'Thuế Đất PNN (Thu hộ)', 0.00, 'OUTPUT', 1);
SET IDENTITY_INSERT dbo.TaxTypes OFF;
GO

------------------------------------------------------------
-- 20. TAX RULES (Depends on: TaxTypes, Categories)
-- Mapping các categories với TaxTypes, bao gồm cả tax-inclusive và tax-exclusive
------------------------------------------------------------
DECLARE @VatOut INT = (SELECT Id FROM dbo.TaxTypes WHERE Code = 'VAT_OUTPUT');
DECLARE @VatIn INT  = (SELECT Id FROM dbo.TaxTypes WHERE Code = 'VAT_INPUT');
DECLARE @MaintFee INT = (SELECT Id FROM dbo.TaxTypes WHERE Code = 'MAINTENANCE_FEE');
DECLARE @VatRental INT = (SELECT Id FROM dbo.TaxTypes WHERE Code = 'VAT_RENTAL');
DECLARE @PitRental INT = (SELECT Id FROM dbo.TaxTypes WHERE Code = 'PIT_RENTAL');
DECLARE @LandTax INT = (SELECT Id FROM dbo.TaxTypes WHERE Code = 'LAND_TAX');
DECLARE @StartDate DATE = '2000-01-01';
DECLARE @EndDate DATE = '2099-12-31';

-- Income categories - VAT Output (tax-inclusive = 1)
-- Tất cả các quy tắc thuế mặc định là TAX-INCLUSIVE (IsTaxInclusive = 1)
-- Vì trong thực tế, khi kế toán nhập số tiền thu được, đó là số tiền đã bao gồm thuế
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 101)
INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
VALUES (N'VAT 10% Phí Dịch Vụ', 101, @VatOut, 0, 10.00, 1, @StartDate, @EndDate, 100);

IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 105)
INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
VALUES (N'VAT 10% Phí Gửi Xe', 105, @VatOut, 0, 10.00, 1, @StartDate, @EndDate, 100);

IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 106)
INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
VALUES (N'VAT 10% Phí Phạt', 106, @VatOut, 0, 10.00, 1, @StartDate, @EndDate, 100);

IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 107)
INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
VALUES (N'VAT 10% Phí Tiện Ích', 107, @VatOut, 0, 10.00, 1, @StartDate, @EndDate, 100);

IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 109)
INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
VALUES (N'VAT 10% Lãi/Hoàn trả', 109, @VatOut, 0, 10.00, 1, @StartDate, @EndDate, 100);

IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 119)
INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
VALUES (N'VAT 10% Phí Quản Lý', 119, @VatOut, 0, 10.00, 1, @StartDate, @EndDate, 100);

-- Cho thuê mặt bằng (108): VAT 5% + PIT 5% (tax-inclusive)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 108)
BEGIN
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'Thuế Khoán 5% VAT (Cho thuê)', 108, @VatRental, 0, 5.00, 1, @StartDate, @EndDate, 50);

  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'Thuế Khoán 5% PIT (Cho thuê)', 108, @PitRental, 0, 5.00, 1, @StartDate, @EndDate, 50);
END;

-- Phí bảo trì 2% (120): Miễn VAT
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 120)
INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
VALUES (N'Miễn Thuế Phí Bảo Trì 2%', 120, @MaintFee, 1, NULL, 1, @StartDate, @EndDate, 10);

-- Thu hộ thuế đất (121): Miễn VAT
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 121)
INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
VALUES (N'Miễn Thuế Thu Hộ Thuế Đất', 121, @LandTax, 1, NULL, 1, @StartDate, @EndDate, 10);

-- Expense categories - VAT Input (tax-exclusive = 0)
-- VAT Input rules for expense categories (thường là tax-exclusive vì hóa đơn mua vào đã tách rõ)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 102)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'VAT 10% Input (OPEX)', 102, @VatIn, 0, 10.00, 0, @StartDate, @EndDate, 100);

-- Lương nhân viên KHÔNG chịu thuế GTGT (theo luật thuế Việt Nam)
-- Chỉ có thuế TNCN (thuế của người lao động, doanh nghiệp khấu trừ và nộp thay)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 103)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'Miễn thuế GTGT - Lương nhân viên', 103, @VatIn, 1, NULL, 0, @StartDate, @EndDate, 100);

IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 110)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'VAT 10% Input (Điện Chung)', 110, @VatIn, 0, 10.00, 0, @StartDate, @EndDate, 100);

-- Điện nước (104): Có thể có VAT Input nếu có hóa đơn (thường là tax-exclusive)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 104)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'VAT 10% Input (Điện Nước)', 104, @VatIn, 0, 10.00, 0, @StartDate, @EndDate, 100);

-- Nước khu vực chung (111): Có thể có VAT Input nếu có hóa đơn (thường là tax-exclusive)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 111)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'VAT 10% Input (Nước Chung)', 111, @VatIn, 0, 10.00, 0, @StartDate, @EndDate, 100);

-- Vệ sinh & thu gom rác (112): Dịch vụ thuê ngoài, có VAT Input (tax-exclusive)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 112)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'VAT 10% Input (Vệ sinh & Rác)', 112, @VatIn, 0, 10.00, 0, @StartDate, @EndDate, 100);

-- An ninh / bảo vệ (113): 
-- Nếu là dịch vụ thuê ngoài → có VAT Input
-- Nếu là lương nhân viên → không chịu thuế GTGT (nhưng mô tả nói "Lương hoặc phí thuê dịch vụ")
-- Để an toàn, giả định là dịch vụ thuê ngoài (có VAT Input)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 113)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'VAT 10% Input (An ninh/Bảo vệ)', 113, @VatIn, 0, 10.00, 0, @StartDate, @EndDate, 100);

-- Lương & phụ cấp nhân viên (114): KHÔNG chịu thuế GTGT (giống 103)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 114)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'Miễn thuế GTGT - Lương & Phụ cấp', 114, @VatIn, 1, NULL, 0, @StartDate, @EndDate, 100);

-- Bảo hiểm tòa nhà (115): Có VAT Input nếu có hóa đơn (tax-exclusive)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 115)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'VAT 10% Input (Bảo hiểm)', 115, @VatIn, 0, 10.00, 0, @StartDate, @EndDate, 100);

-- Thuế & lệ phí (116): KHÔNG chịu thuế GTGT (thuế không chịu thuế)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 116)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'Miễn thuế GTGT - Thuế & Lệ phí', 116, @VatIn, 1, NULL, 0, @StartDate, @EndDate, 100);

-- Chi phí văn phòng & quản trị (117): Có VAT Input nếu có hóa đơn (tax-exclusive)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 117)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'VAT 10% Input (Văn phòng & Quản trị)', 117, @VatIn, 0, 10.00, 0, @StartDate, @EndDate, 100);

-- Thuê ngoài / nhà thầu (118): Dịch vụ thuê ngoài, có VAT Input (tax-exclusive)
IF EXISTS (SELECT 1 FROM dbo.Categories WHERE Id = 118)
  INSERT INTO dbo.TaxRules (Name, CategoryID, TaxTypeID, IsExempt, RateOverride, IsTaxInclusive, StartDate, EndDate, Priority)
  VALUES (N'VAT 10% Input (Thuê ngoài/Nhà thầu)', 118, @VatIn, 0, 10.00, 0, @StartDate, @EndDate, 100);
GO

------------------------------------------------------------
-- 21. MEDIA CONSULTING MODULE SEED DATA
------------------------------------------------------------

-- NEWS (Media Consulting)
-- Users: 6=Trần Thị Trinh, 7=Nguyễn Văn Media, 8=Lê Thị Truyền Thông
-- Buildings: 301=Tòa A, 302=Tòa B, 303=Tòa C
INSERT INTO dbo.News (Id, title, content, category, status, authorId, buildingId, sendDate, publishedDate, images) VALUES
(2001, N'Thông báo về việc nâng cấp hệ thống thang máy', N'Nội dung chi tiết về việc nâng cấp hệ thống thang máy trong tháng tới...', N'Thông báo', N'published', 6, 301, '2025-01-15 08:00:00', '2025-01-15 08:00:00', N'[]'),
(2002, N'Chương trình khuyến mãi dịch vụ mới', N'Giới thiệu các gói dịch vụ mới với nhiều ưu đãi hấp dẫn...', N'Khuyến mãi', N'published', 7, 302, '2025-01-16 09:00:00', '2025-01-16 09:00:00', N'[]'),
(2003, N'Hướng dẫn sử dụng ứng dụng quản lý', N'Hướng dẫn chi tiết cách sử dụng ứng dụng quản lý tòa nhà...', N'Hướng dẫn', N'published', 8, 303, '2025-01-17 10:00:00', '2025-01-17 10:00:00', N'[]'),
(2004, N'Lịch bảo trì định kỳ tháng 2/2025', N'Thông báo lịch bảo trì các thiết bị trong tháng 2...', N'Bảo trì', N'draft', 6, 301, NULL, NULL, N'[]'),
(2005, N'Kết quả cuộc họp ban quản lý', N'Tóm tắt nội dung và quyết định từ cuộc họp ban quản lý...', N'Tin tức', N'published', 7, NULL, '2025-01-18 14:00:00', '2025-01-18 14:00:00', N'[]'),
(2006, N'Thông báo về việc thu phí dịch vụ', N'Thông báo về mức phí dịch vụ mới áp dụng từ tháng 3...', N'Thông báo', N'published', 8, 302, '2025-01-19 08:30:00', '2025-01-19 08:30:00', N'[]'),
(2007, N'Chương trình văn nghệ kỷ niệm', N'Thông báo về chương trình văn nghệ kỷ niệm ngày thành lập...', N'Sự kiện', N'published', 6, 303, '2025-01-20 10:00:00', '2025-01-20 10:00:00', N'[]'),
(2008, N'Hướng dẫn đăng ký dịch vụ online', N'Hướng dẫn cách đăng ký các dịch vụ qua ứng dụng...', N'Hướng dẫn', N'published', 7, NULL, '2025-01-21 11:00:00', '2025-01-21 11:00:00', N'[]'),
(2009, N'Thông báo về an ninh tòa nhà', N'Các biện pháp an ninh mới được áp dụng...', N'An ninh', N'published', 8, 301, '2025-01-22 09:00:00', '2025-01-22 09:00:00', N'[]'),
(2010, N'Tin tức về cải thiện dịch vụ', N'Các cải tiến mới trong dịch vụ quản lý tòa nhà...', N'Tin tức', N'draft', 6, NULL, NULL, NULL, N'[]');
GO

-- POSTS (Media Consulting)
-- Customers: 201-205 (cư dân)
-- Apartments: 401-405
INSERT INTO dbo.Posts (Id, title, content, senderId, apartmentId, topic, status, imageUrl) VALUES
(3001, N'Ý kiến về việc cải thiện khu vực chung', N'Tôi đề xuất cải thiện khu vực chung với thêm cây xanh và ghế ngồi...', 201, 401, N'Đề xuất', N'approved', NULL),
(3002, N'Phản ánh về hệ thống thang máy', N'Thang máy tòa A thường xuyên bị lỗi, cần kiểm tra và sửa chữa...', 202, 402, N'Phản ánh', N'pending', NULL),
(3003, N'Đề xuất lắp đặt camera an ninh', N'Đề xuất lắp đặt thêm camera tại khu vực sảnh và bãi đỗ xe...', 203, 403, N'Đề xuất', N'approved', NULL),
(3004, N'Cảm ơn ban quản lý', N'Cảm ơn ban quản lý đã xử lý nhanh vấn đề rò rỉ nước...', 204, 404, N'Cảm ơn', N'approved', NULL),
(3005, N'Ý kiến về giờ giấc hoạt động', N'Đề xuất điều chỉnh giờ hoạt động của phòng gym...', 205, 405, N'Đề xuất', N'pending', NULL),
(3006, N'Phản ánh về tiếng ồn', N'Có tiếng ồn từ căn hộ bên cạnh, cần xử lý...', 201, 401, N'Phản ánh', N'pending', NULL),
(3007, N'Đề xuất tổ chức sự kiện', N'Đề xuất tổ chức chương trình giao lưu cho cư dân...', 202, 402, N'Đề xuất', N'approved', NULL),
(3008, N'Ý kiến về phí dịch vụ', N'Đề xuất giảm phí dịch vụ trong mùa dịch...', 203, 403, N'Đề xuất', N'pending', NULL),
(3009, N'Cảm ơn về dịch vụ bảo vệ', N'Cảm ơn đội ngũ bảo vệ đã hỗ trợ tận tình...', 204, 404, N'Cảm ơn', N'approved', NULL),
(3010, N'Phản ánh về vệ sinh', N'Khu vực thang máy cần được vệ sinh thường xuyên hơn...', 205, 405, N'Phản ánh', N'pending', NULL);
GO

-- COMMENTS (Media Consulting)
-- Customers: 201-205 (cư dân)
-- Apartments: 401-405
INSERT INTO dbo.Comments (Id, title, content, creatorId, apartmentId, type, status, feedbacks) VALUES
(4001, N'Góp ý về dịch vụ', N'Tôi muốn góp ý về chất lượng dịch vụ vệ sinh...', 201, 401, N'Góp ý', N'resolved', N'[{"content": "Cảm ơn bạn đã góp ý. Chúng tôi sẽ cải thiện ngay.", "author": "Trần Thị Trinh", "createdAt": "2025-01-15T10:00:00"}]'),
(4002, N'Đề xuất cải thiện', N'Đề xuất cải thiện hệ thống thông gió...', 202, 402, N'Đề xuất', N'resolved', N'[{"content": "Đề xuất của bạn rất hay. Chúng tôi sẽ xem xét.", "author": "Nguyễn Văn Media", "createdAt": "2025-01-16T09:00:00"}]'),
(4003, N'Phản ánh sự cố', N'Có sự cố về hệ thống điện tại tầng 5...', 203, 403, N'Phản ánh', N'pending', N'[]'),
(4004, N'Góp ý về an ninh', N'Đề xuất tăng cường an ninh vào ban đêm...', 204, 404, N'Góp ý', N'resolved', N'[{"content": "Chúng tôi sẽ tăng cường tuần tra vào ban đêm.", "author": "Lê Thị Truyền Thông", "createdAt": "2025-01-17T14:00:00"}]'),
(4005, N'Đề xuất hoạt động', N'Đề xuất tổ chức hoạt động thể thao cho cư dân...', 205, 405, N'Đề xuất', N'pending', N'[]'),
(4006, N'Góp ý về bãi đỗ xe', N'Bãi đỗ xe cần được quản lý tốt hơn...', 201, 401, N'Góp ý', N'resolved', N'[{"content": "Chúng tôi sẽ cải thiện hệ thống quản lý bãi đỗ xe.", "author": "Trần Thị Trinh", "createdAt": "2025-01-18T11:00:00"}]'),
(4007, N'Phản ánh về tiếng ồn', N'Có tiếng ồn từ công trình xây dựng gần đó...', 202, 402, N'Phản ánh', N'pending', N'[]'),
(4008, N'Đề xuất dịch vụ mới', N'Đề xuất thêm dịch vụ giặt ủi cho cư dân...', 203, 403, N'Đề xuất', N'resolved', N'[{"content": "Chúng tôi sẽ nghiên cứu và triển khai dịch vụ này.", "author": "Nguyễn Văn Media", "createdAt": "2025-01-19T15:00:00"}]'),
(4009, N'Góp ý về vệ sinh', N'Khu vực sảnh cần được vệ sinh thường xuyên hơn...', 204, 404, N'Góp ý', N'pending', N'[]'),
(4010, N'Cảm ơn ban quản lý', N'Cảm ơn ban quản lý đã xử lý nhanh các vấn đề...', 205, 405, N'Cảm ơn', N'resolved', N'[{"content": "Cảm ơn bạn đã đánh giá cao công việc của chúng tôi.", "author": "Lê Thị Truyền Thông", "createdAt": "2025-01-20T10:00:00"}]');
GO

-- NOTIFICATIONS (Media Consulting)
-- Users: 6=Trần Thị Trinh, 7=Nguyễn Văn Media, 8=Lê Thị Truyền Thông
-- Buildings: 301=Tòa A, 302=Tòa B, 303=Tòa C
INSERT INTO dbo.Notifications (Id, title, content, type, senderId, buildingId, images, sendDate, isActive, editedToId) VALUES
(5001, N'Thông báo bảo trì hệ thống nước', N'Sẽ có bảo trì hệ thống nước vào ngày 25/01/2025 từ 8h-12h...', N'Bảo trì', 6, 301, N'[]', '2025-01-22 08:00:00', 1, NULL),
(5002, N'Thông báo khẩn cấp về an ninh', N'Yêu cầu cư dân cảnh giác với người lạ...', N'Khẩn Cấp', 7, 302, N'[]', '2025-01-21 18:00:00', 1, NULL),
(5003, N'Thông báo sự kiện văn nghệ', N'Chương trình văn nghệ sẽ diễn ra vào tối 28/01/2025...', N'Sự kiện', 8, 303, N'[]', '2025-01-23 10:00:00', 1, NULL),
(5004, N'Thông báo về vệ sinh', N'Lịch vệ sinh định kỳ sẽ được thực hiện vào thứ 2 hàng tuần...', N'Vệ sinh', 6, 301, N'[]', '2025-01-24 09:00:00', 1, NULL),
(5005, N'Thông báo thanh toán phí', N'Thông báo về việc thanh toán phí dịch vụ tháng 2...', N'Thanh toán phí', 7, NULL, N'[]', '2025-01-25 08:00:00', 1, NULL),
(5006, N'Thông báo về an ninh', N'Tăng cường an ninh vào các ngày lễ...', N'An ninh', 8, 302, N'[]', '2025-01-26 14:00:00', 1, NULL),
(5007, N'Thông báo cuộc họp', N'Cuộc họp ban quản lý sẽ diễn ra vào ngày 30/01/2025...', N'Cuộc họp', 6, 303, N'[]', '2025-01-27 10:00:00', 1, NULL),
(5008, N'Cảnh báo thời tiết', N'Cảnh báo mưa lớn trong những ngày tới...', N'Cảnh báo thời tiết', 7, NULL, N'[]', '2025-01-28 07:00:00', 1, NULL),
(5009, N'Giới thiệu dịch vụ mới', N'Giới thiệu dịch vụ đặt phòng hội nghị online...', N'Giới thiệu dịch vụ', 8, 301, N'[]', '2025-01-29 11:00:00', 1, NULL),
(5010, N'Thông báo chung', N'Thông báo về các quy định mới trong tòa nhà...', N'Chung', 6, NULL, N'[]', '2025-01-30 08:00:00', 1, NULL);
GO

-- VOTES (Media Consulting)
-- Users: 6=Trần Thị Trinh, 7=Nguyễn Văn Media, 8=Lê Thị Truyền Thông
-- Buildings: 301=Tòa A, 302=Tòa B, 303=Tòa C
INSERT INTO dbo.Votes (Id, Title, StartDate, EndDate, CreatedById, buildingId) VALUES
(6001, N'Biểu quyết về việc nâng cấp hệ thống thang máy', '2025-01-15 08:00:00', '2025-02-15 18:00:00', 6, 301),
(6002, N'Biểu quyết về mức phí dịch vụ năm 2025', '2025-01-20 08:00:00', '2025-02-20 18:00:00', 7, NULL),
(6003, N'Biểu quyết về việc tổ chức sự kiện văn nghệ', '2025-01-10 08:00:00', '2025-01-25 18:00:00', 8, 303),
(6004, N'Biểu quyết về giờ hoạt động phòng gym', '2025-01-18 08:00:00', '2025-02-18 18:00:00', 6, 302),
(6005, N'Biểu quyết về việc lắp đặt camera an ninh', '2025-01-12 08:00:00', '2025-02-12 18:00:00', 7, 301);
GO

-- VOTERESULTS (Media Consulting)
-- Users: 1-8 (có thể là admin, manager, hoặc media_consulting_manager bỏ phiếu)
-- Customers: 201-205 (cư dân bỏ phiếu)
INSERT INTO dbo.VoteResults (Id, VoteId, UserId, ResidentId, choice) VALUES
(7001, 6001, 1, NULL, N'Đồng ý'),
(7002, 6001, 2, NULL, N'Đồng ý'),
(7003, 6001, NULL, 201, N'Không đồng ý'),
(7004, 6001, NULL, 202, N'Đồng ý'),
(7005, 6001, NULL, 203, N'Đồng ý'),
(7006, 6002, 1, NULL, N'Đồng ý'),
(7007, 6002, 2, NULL, N'Không đồng ý'),
(7008, 6002, NULL, 204, N'Đồng ý'),
(7009, 6003, 1, NULL, N'Đồng ý'),
(7010, 6003, 2, NULL, N'Đồng ý'),
(7011, 6003, NULL, 205, N'Đồng ý'),
(7012, 6003, NULL, 201, N'Không đồng ý'),
(7013, 6004, 1, NULL, N'Đồng ý'),
(7014, 6004, NULL, 202, N'Đồng ý'),
(7015, 6005, 1, NULL, N'Đồng ý'),
(7016, 6005, 2, NULL, N'Đồng ý'),
(7017, 6005, NULL, 203, N'Đồng ý'),
(7018, 6005, NULL, 204, N'Đồng ý'),
(7019, 6005, NULL, 205, N'Đồng ý');
GO

INSERT INTO dbo.EmployeeSalaries (employeeId, [month], [year], baseSalary, allowances, deductions, netSalary, standardWorkingDays, actualWorkingDays, status, description, bankName, bankAccountNumber, paymentDate, allowanceDetails, deductionDetails)
VALUES
-- User 2: Trần Thị Bình (manager) - Lương cao, đủ công
(2, 1, 2025, 15000000, 2000000, 1500000, 15500000, 26, 26, N'paid', N'Lương tháng 1/2025 - Đủ công', N'Vietcombank', N'1234567890', '2025-02-05', N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":500000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng hiệu suất","amount":700000}]', N'[{"name":"BHXH","amount":800000},{"name":"BHYT","amount":200000},{"name":"BHTN","amount":300000},{"name":"Thuế TNCN","amount":200000}]'),
(2, 2, 2025, 15000000, 2000000, 1500000, 15500000, 26, 26, N'paid', N'Lương tháng 2/2025 - Đủ công', N'Vietcombank', N'1234567890', '2025-03-05', N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":500000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng hiệu suất","amount":700000}]', N'[{"name":"BHXH","amount":800000},{"name":"BHYT","amount":200000},{"name":"BHTN","amount":300000},{"name":"Thuế TNCN","amount":200000}]'),
(2, 3, 2025, 15000000, 2000000, 1500000, 15500000, 26, 24, N'confirmed', N'Lương tháng 3/2025 - Thiếu 2 ngày công', N'Vietcombank', N'1234567890', NULL, N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":500000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng hiệu suất","amount":700000}]', N'[{"name":"BHXH","amount":800000},{"name":"BHYT","amount":200000},{"name":"BHTN","amount":300000},{"name":"Thuế TNCN","amount":200000}]'),

-- User 4: Phạm Mai Dung (tender_manager) - Lương trung bình, nhiều trường hợp
(4, 11, 2024, 12000000, 1500000, 1200000, 12300000, 26, 26, N'received', N'Lương tháng 11/2024 - Đã nhận', N'Techcombank', N'9876543210', '2024-12-05', N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng dự án","amount":300000}]', N'[{"name":"BHXH","amount":650000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":250000},{"name":"Thuế TNCN","amount":150000}]'),
(4, 12, 2024, 12000000, 1500000, 1200000, 12300000, 26, 28, N'paid', N'Lương tháng 12/2024 - Thừa 2 ngày công', N'Techcombank', N'9876543210', '2025-01-05', N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng dự án","amount":300000}]', N'[{"name":"BHXH","amount":650000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":250000},{"name":"Thuế TNCN","amount":150000}]'),
(4, 1, 2025, 12000000, 1500000, 1200000, 12300000, 26, 26, N'paid', N'Lương tháng 1/2025 - Đủ công', N'Techcombank', N'9876543210', '2025-02-05', N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng dự án","amount":300000}]', N'[{"name":"BHXH","amount":650000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":250000},{"name":"Thuế TNCN","amount":150000}]'),
(4, 2, 2025, 12000000, 1500000, 1200000, 12300000, 26, 20, N'pending', N'Lương tháng 2/2025 - Thiếu 6 ngày công (nghỉ phép)', N'Techcombank', N'9876543210', NULL, N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng dự án","amount":300000}]', N'[{"name":"BHXH","amount":650000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":250000},{"name":"Thuế TNCN","amount":150000}]'),

-- User 5: Hoàng Gia Em (manager) - Lương cao, đủ công
(5, 1, 2025, 16000000, 2500000, 1600000, 16900000, 26, 26, N'paid', N'Lương tháng 1/2025 - Đủ công', N'BIDV', N'1122334455', '2025-02-05', N'[{"name":"Phụ cấp ăn trưa","amount":600000},{"name":"Phụ cấp xăng xe","amount":600000},{"name":"Phụ cấp điện thoại","amount":400000},{"name":"Thưởng hiệu suất","amount":900000}]', N'[{"name":"BHXH","amount":850000},{"name":"BHYT","amount":200000},{"name":"BHTN","amount":350000},{"name":"Thuế TNCN","amount":200000}]'),
(5, 2, 2025, 16000000, 2500000, 1600000, 16900000, 26, 26, N'confirmed', N'Lương tháng 2/2025 - Đã xác nhận', N'BIDV', N'1122334455', '2025-03-05', N'[{"name":"Phụ cấp ăn trưa","amount":600000},{"name":"Phụ cấp xăng xe","amount":600000},{"name":"Phụ cấp điện thoại","amount":400000},{"name":"Thưởng hiệu suất","amount":900000}]', N'[{"name":"BHXH","amount":850000},{"name":"BHYT","amount":200000},{"name":"BHTN","amount":350000},{"name":"Thuế TNCN","amount":200000}]'),

-- User 6: Trần Thị Trinh (media_consulting_manager) - Lương trung bình
(6, 1, 2025, 11000000, 1800000, 1100000, 11700000, 26, 26, N'paid', N'Lương tháng 1/2025', N'VPBank', N'5566778899', '2025-02-05', N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng sáng tạo","amount":600000}]', N'[{"name":"BHXH","amount":600000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":200000},{"name":"Thuế TNCN","amount":150000}]'),
(6, 2, 2025, 11000000, 1800000, 1100000, 11700000, 26, 22, N'pending', N'Lương tháng 2/2025 - Thiếu 4 ngày công', N'VPBank', N'5566778899', NULL, N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng sáng tạo","amount":600000}]', N'[{"name":"BHXH","amount":600000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":200000},{"name":"Thuế TNCN","amount":150000}]'),

-- User 7: Nguyễn Văn Media (media_consulting_manager) - Lương trung bình
(7, 1, 2025, 10000000, 1500000, 1000000, 10500000, 26, 26, N'paid', N'Lương tháng 1/2025', N'ACB', N'9988776655', '2025-02-05', N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng sáng tạo","amount":300000}]', N'[{"name":"BHXH","amount":550000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":200000},{"name":"Thuế TNCN","amount":100000}]'),
(7, 2, 2025, 10000000, 1500000, 1000000, 10500000, 26, 26, N'confirmed', N'Lương tháng 2/2025', N'ACB', N'9988776655', '2025-03-05', N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng sáng tạo","amount":300000}]', N'[{"name":"BHXH","amount":550000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":200000},{"name":"Thuế TNCN","amount":100000}]'),

-- User 8: Lê Thị Truyền Thông (media_consulting_manager) - Lương trung bình
(8, 1, 2025, 10500000, 1600000, 1050000, 11050000, 26, 26, N'paid', N'Lương tháng 1/2025', N'Sacombank', N'4433221100', '2025-02-05', N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng sáng tạo","amount":400000}]', N'[{"name":"BHXH","amount":570000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":200000},{"name":"Thuế TNCN","amount":130000}]'),
(8, 2, 2025, 10500000, 1600000, 1050000, 11050000, 26, 24, N'pending', N'Lương tháng 2/2025 - Thiếu 2 ngày công', N'Sacombank', N'4433221100', NULL, N'[{"name":"Phụ cấp ăn trưa","amount":500000},{"name":"Phụ cấp xăng xe","amount":400000},{"name":"Phụ cấp điện thoại","amount":300000},{"name":"Thưởng sáng tạo","amount":400000}]', N'[{"name":"BHXH","amount":570000},{"name":"BHYT","amount":150000},{"name":"BHTN","amount":200000},{"name":"Thuế TNCN","amount":130000}]');

GO

-- Trigger: Niêm phong Tiêu chí (Criteria Freeze)
IF OBJECT_ID('dbo.TR_TenderCriteria_Freeze', 'TR') IS NOT NULL
  DROP TRIGGER dbo.TR_TenderCriteria_Freeze;
GO

CREATE TRIGGER dbo.TR_TenderCriteria_Freeze
ON dbo.TenderCriteria
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
  SET NOCOUNT ON;

  DECLARE @ActiveStatus NVARCHAR(50);

  SELECT TOP 1 @ActiveStatus = t.status
  FROM (
    SELECT tenderId FROM inserted
    UNION
    SELECT tenderId FROM deleted
  ) AS tc
  INNER JOIN dbo.Tenders t ON t.Id = tc.tenderId
  WHERE ISNULL(t.status, 'DRAFT') <> 'DRAFT';

  IF @ActiveStatus IS NOT NULL
  BEGIN
    RAISERROR(
      N'Không thể sửa Tiêu chí khi gói thầu đang hoạt động. Trạng thái hiện tại: %s',
      16,
      1,
      @ActiveStatus
    );
    ROLLBACK TRANSACTION;
    RETURN;
  END
END;
GO

SELECT TOP 20 * FROM dbo.Transactions ORDER BY Id DESC;


SELECT TOP 10 * FROM dbo.Invoices ORDER BY Id DESC;


SELECT * FROM dbo.EmployeeSalaries;


select * from Users