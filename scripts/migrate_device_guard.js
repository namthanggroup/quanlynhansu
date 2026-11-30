const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  console.log('Running safe additive SQL migration for nam-thang-device-guard (dbo.thietBiDangNhap)...');

  await prisma.$executeRawUnsafe(`
    IF COL_LENGTH('dbo.nguoiDung', 'ngayDangNhapCuoi') IS NULL
    BEGIN
      ALTER TABLE dbo.nguoiDung ADD ngayDangNhapCuoi DATETIME2 NULL;
    END
  `);

  await prisma.$executeRawUnsafe(`
    IF COL_LENGTH('dbo.nguoiDung', 'soThietBiToiDa') IS NULL
    BEGIN
      ALTER TABLE dbo.nguoiDung ADD soThietBiToiDa INT NOT NULL CONSTRAINT DF_nguoiDung_soThietBiToiDa DEFAULT 1;
    END
  `);

  await prisma.$executeRawUnsafe(`
    IF COL_LENGTH('dbo.nguoiDung', 'khoaTotp') IS NULL
    BEGIN
      ALTER TABLE dbo.nguoiDung ADD khoaTotp NVARCHAR(128) NULL;
    END
  `);

  await prisma.$executeRawUnsafe(`
    IF COL_LENGTH('dbo.nguoiDung', 'batTotp') IS NULL
    BEGIN
      ALTER TABLE dbo.nguoiDung ADD batTotp BIT NOT NULL CONSTRAINT DF_nguoiDung_batTotp DEFAULT 0;
    END
  `);

  await prisma.$executeRawUnsafe(`
    IF COL_LENGTH('dbo.nguoiDung', 'maKhoiPhuc') IS NULL
    BEGIN
      ALTER TABLE dbo.nguoiDung ADD maKhoiPhuc NVARCHAR(64) NULL;
    END
  `);

  await prisma.$executeRawUnsafe(`
    IF OBJECT_ID('dbo.thietBiDangNhap', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.thietBiDangNhap (
        id NVARCHAR(36) NOT NULL PRIMARY KEY,
        idNguoiDung NVARCHAR(36) NOT NULL,
        tenDangNhap NVARCHAR(255) NOT NULL,
        maThietBi NVARCHAR(128) NOT NULL,
        maDoiChieu NVARCHAR(32) NOT NULL,
        tenThietBi NVARCHAR(255) NOT NULL,
        thongTinTrinhDuyet NVARCHAR(255) NULL,
        thongTinHeDieuHanh NVARCHAR(255) NULL,
        thongTinGpu NVARCHAR(500) NULL,
        thongTinManHinh NVARCHAR(128) NULL,
        vanTayPhanCung NVARCHAR(128) NOT NULL,
        khoaCongKhai NVARCHAR(MAX) NULL,
        cheDoKhoa NVARCHAR(32) NOT NULL CONSTRAINT DF_thietBiDangNhap_cheDoKhoa DEFAULT 'WEBCRYPTO',
        diaChiIp NVARCHAR(64) NULL,
        trangThaiThietBi NVARCHAR(32) NOT NULL CONSTRAINT DF_thietBiDangNhap_trangThai DEFAULT 'PENDING',
        ngayTao DATETIME2 NOT NULL CONSTRAINT DF_thietBiDangNhap_ngayTao DEFAULT SYSUTCDATETIME(),
        hoatDongCuoi DATETIME2 NOT NULL CONSTRAINT DF_thietBiDangNhap_hoatDongCuoi DEFAULT SYSUTCDATETIME(),
        ngayDuyet DATETIME2 NULL,
        nguoiDuyet NVARCHAR(255) NULL,
        ghiChu NVARCHAR(255) NULL,
        ngayHetHan DATETIME2 NULL,
        lyDoThuHoi NVARCHAR(500) NULL,
        CONSTRAINT FK_thietBiDangNhap_nguoiDung FOREIGN KEY (idNguoiDung)
          REFERENCES dbo.nguoiDung(id) ON DELETE CASCADE
      );

      CREATE UNIQUE INDEX UX_thietBiDangNhap_user_dev
        ON dbo.thietBiDangNhap(tenDangNhap, maThietBi);

      CREATE INDEX IX_thietBiDangNhap_userId
        ON dbo.thietBiDangNhap(idNguoiDung);
    END
  `);

  console.log('dbo.thietBiDangNhap created & verified successfully!');
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
