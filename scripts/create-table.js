const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  await prisma.$executeRawUnsafe(`
    IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'chuyenKhoVatTu')
    BEGIN
      CREATE TABLE dbo.chuyenKhoVatTu (
        id NVARCHAR(36) NOT NULL PRIMARY KEY,
        loaiChuyen NVARCHAR(30) NOT NULL,
        idCongTyGui NVARCHAR(36) NOT NULL,
        idChiNhanhGui NVARCHAR(36) NULL,
        idCongTyNhan NVARCHAR(36) NOT NULL,
        idChiNhanhNhan NVARCHAR(36) NULL,
        idDongPhuc NVARCHAR(36) NULL,
        idTaiSan NVARCHAR(36) NULL,
        maVatTu NVARCHAR(255) NOT NULL,
        tenVatTu NVARCHAR(255) NOT NULL,
        soLuong INT NOT NULL DEFAULT 1,
        trangThai NVARCHAR(30) NOT NULL DEFAULT 'PENDING',
        ngayChuyen NVARCHAR(10) NOT NULL,
        idNguoiGui NVARCHAR(36) NULL,
        tenNguoiGui NVARCHAR(255) NULL,
        idNguoiNhan NVARCHAR(36) NULL,
        tenNguoiNhan NVARCHAR(255) NULL,
        ghiChuGui NVARCHAR(MAX) NULL,
        lyDoTuChoi NVARCHAR(MAX) NULL,
        ngayTao DATETIME2 NOT NULL DEFAULT GETDATE(),
        ngayCapNhat DATETIME2 NOT NULL DEFAULT GETDATE()
      );
    END
  `);
  console.log('✅ Table chuyenKhoVatTu created/verified in SQL Server successfully!');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
