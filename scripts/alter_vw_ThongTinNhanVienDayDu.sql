ALTER VIEW [dbo].[vw_ThongTinNhanVienDayDu]
AS
SELECT
    nv.maNhanVien              AS [MaNhanVien],
    nv.hoTen                   AS [HoTen],
    nv.ngaySinh                AS [NgaySinh],
    nv.gioiTinh                AS [GioiTinh],
    nv.danToc                   AS [DanToc],
    nv.tonGiao                  AS [TonGiao],
    nv.quocTich                 AS [QuocTich],
    nv.soDienThoai              AS [SoDienThoai],
    nv.email                    AS [Email],
    nv.diaChiThuongTru          AS [DiaChiThuongTru],
    nv.diaChiHienTai            AS [DiaChiHienTai],
    nv.lienHeKhanCap            AS [LienHeKhanCap],

    nv.soCccd                   AS [SoCCCD],
    nv.ngayCapCccd              AS [NgayCapCCCD],
    nv.noiCapCccd               AS [NoiCapCCCD],
    nv.ngayHetHanCccd           AS [NgayHetHanCCCD],

    nv.soGiayPhepLaiXe          AS [SoGiayPhepLaiXe],
    nv.hangGiayPhepLaiXe        AS [HangGiayPhepLaiXe],
    nv.ngayCapGiayPhepLaiXe     AS [NgayCapGiayPhepLaiXe],
    nv.ngayHetHanGiayPhepLaiXe  AS [NgayHetHanGiayPhepLaiXe],
    nv.noiCapGiayPhepLaiXe      AS [NoiCapGiayPhepLaiXe],

    nv.trinhDoVanHoa            AS [TrinhDoVanHoa],
    nv.trinhDoDaoTao            AS [TrinhDoDaoTao],
    nv.noiDaoTao                AS [NoiDaoTao],
    nv.namTotNghiep             AS [NamTotNghiep],
    nv.loaiTotNghiep            AS [LoaiTotNghiep],
    nv.tinhTrangHonNhan         AS [TinhTrangHonNhan],

    ct.ma                       AS [MaCongTy],
    ct.ten                      AS [TenCongTy],
    cn.ma                       AS [MaChiNhanh],
    cn.ten                      AS [NoiLamViec],
    cn.diaChi                   AS [DiaChiNoiLamViec],
    pb.ten                      AS [PhongBan],
    cv.ten                      AS [ChucVu],
    ql.maNhanVien               AS [MaQuanLy],
    ql.hoTen                    AS [NguoiQuanLy],

    nv.ngayVaoLam               AS [NgayVaoLam],
    nv.ngayNghiViec             AS [NgayNghiViec],
    nv.loaiNghiViec             AS [LoaiNghiViec],
    nv.lyDoNghiViec             AS [LyDoNghiViec],
    CASE
        WHEN nv.trangThai IN (N'ĐÃ NGHỈ VIỆC', N'ĐÃ CHẤM DỨT', N'NGHỈ VIỆC', N'ĐÃ SA THẢI', 'RESIGNED', 'TERMINATED')
            THEN N'Nghỉ việc'
        WHEN nv.trangThai IN ('DEBT_CHECKING', 'DEBT_CLEARED', N'CHỜ XNCN', N'XÁC NHẬN CÔNG NỢ', N'ĐANG XÁC NHẬN CÔNG NỢ', N'HOÀN THÀNH XÁC NHẬN CÔNG NỢ')
            THEN N'Xác nhận công nợ'
        WHEN nv.trangThai IN (N'THỬ VIỆC', 'PROBATION')
          OR (
              hd.trangThai IN (N'HOẠT ĐỘNG', 'ACTIVE')
              AND (lhd.ma = 'HDTV' OR hd.loaiHopDong IN (N'THỬ VIỆC', 'PROBATION'))
          )
            THEN N'Thử việc'
        ELSE N'Đang làm việc'
    END                         AS [TrangThaiLamViec],
    nv.trangThai                AS [TrangThaiNhanVien],
    nv.ghiChu                   AS [GhiChuNhanVien],

    hd.soHopDong                AS [SoHopDong],
    COALESCE(
        lhd.ten,
        CASE hd.loaiHopDong
            WHEN 'PROBATION' THEN N'Hợp đồng thử việc'
            WHEN N'THỬ VIỆC' THEN N'Hợp đồng thử việc'
            WHEN 'LABOR' THEN N'Hợp đồng lao động'
            WHEN N'LAO ĐỘNG' THEN N'Hợp đồng lao động'
            WHEN 'BUSINESS_COOPERATION' THEN N'Hợp đồng hợp tác kinh doanh'
            WHEN N'HỢP TÁC KINH DOANH' THEN N'Hợp đồng hợp tác kinh doanh'
            ELSE hd.loaiHopDong
        END
    )                           AS [LoaiHopDong],
    hd.ngayKy                   AS [NgayKyHopDong],
    hd.ngayBatDau               AS [NgayBatDauHopDong],
    hd.ngayKetThuc              AS [NgayKetThucHopDong],
    hd.trangThai                AS [TrangThaiHopDong],

    nv.ngayTao                  AS [NgayTaoNhanVien],
    nv.ngayCapNhat              AS [NgayCapNhatNhanVien],

    -- ID hợp đồng và công ty
    hd.id                       AS [IdHopDong],
    nv.idCongTy                 AS [IdCongTy],

    -- ID từ bảng danhMuc
    pb.id                       AS [IdPhongBan],
    cv.id                       AS [IdChucVu],
    lhd.id                      AS [IdLoaiHopDong],

    -- Cột mở rộng: Vị trí công việc, Khối nhân sự chi tiết & Khu vực công tác
    vt.ten                      AS [ViTriCongViec],
    nv.khoiNhanSuChiTiet        AS [KhoiNhanSuChiTiet],
    nv.khuVucCongTac            AS [KhuVucCongTac],
    vt.id                       AS [IdViTriCongViec]

FROM dbo.nhanVien AS nv

INNER JOIN dbo.congTy AS ct
    ON ct.id = nv.idCongTy

LEFT JOIN dbo.chiNhanh AS cn
    ON cn.id = nv.idChiNhanh

LEFT JOIN dbo.danhMuc AS pb
    ON pb.id = nv.idPhongBan
   AND pb.loai IN (N'PHÒNG BAN', 'DEPARTMENT')

LEFT JOIN dbo.danhMuc AS cv
    ON cv.id = nv.idChucVu
   AND cv.loai IN (N'CHỨC VỤ', 'POSITION')

LEFT JOIN dbo.danhMuc AS vt
    ON vt.id = nv.idViTriCongViec
   AND vt.loai IN (N'VỊ TRÍ CÔNG VIỆC', 'JOB_TITLE')

LEFT JOIN dbo.nhanVien AS ql
    ON ql.id = nv.idQuanLy

OUTER APPLY (
    SELECT TOP (1)
        h.id,
        h.idLoai,
        h.soHopDong,
        h.loaiHopDong,
        h.ngayKy,
        h.ngayBatDau,
        h.ngayKetThuc,
        h.trangThai,
        h.ngayTao
    FROM dbo.hopDong AS h
    WHERE h.idNhanVien = nv.id
      AND h.idCongTy = nv.idCongTy
    ORDER BY
        CASE
            WHEN h.trangThai IN (N'HOẠT ĐỘNG', 'ACTIVE') THEN 0
            ELSE 1
        END,
        TRY_CONVERT(date, h.ngayBatDau, 23) DESC,
        h.ngayTao DESC,
        h.id DESC
) AS hd

LEFT JOIN dbo.danhMuc AS lhd
    ON lhd.id = hd.idLoai
   AND lhd.loai IN (N'LOẠI HỢP ĐỒNG', 'CONTRACT_TYPE');

