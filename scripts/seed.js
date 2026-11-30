const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('--- Starting Seed Data for Multi-Company HR System ---');

  // Clear existing data in order
  await prisma.auditLog.deleteMany();
  await prisma.appNotification.deleteMany();
  await prisma.fileMetadata.deleteMany();
  await prisma.socialInsuranceLog.deleteMany();
  await prisma.socialInsurance.deleteMany();
  await prisma.documentReadReceipt.deleteMany();
  await prisma.issuedDocument.deleteMany();
  await prisma.assetHandover.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.uniformTransaction.deleteMany();
  await prisma.uniformItem.deleteMany();
  await prisma.payrollItem.deleteMany();
  await prisma.payrollPeriod.deleteMany();
  await prisma.businessTrip.deleteMany();
  await prisma.leaveRequest.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.workShift.deleteMany();
  await prisma.contractAppendix.deleteMany();
  await prisma.contract.deleteMany();
  await prisma.employmentHistory.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.catalog.deleteMany();
  await prisma.userCompanyRole.deleteMany();
  await prisma.user.deleteMany();
  await prisma.branch.deleteMany();
  await prisma.company.deleteMany();

  const passwordHash = bcrypt.hashSync('123456', 10);

  // 1. Create System Admin
  const sysAdminUser = await prisma.user.create({
    data: {
      email: 'admin@system.com',
      passwordHash,
      fullName: 'Quản trị viên Hệ thống',
      phone: '0901111111',
      isSystemAdmin: true,
    },
  });

  // 2. Create Companies
  const companyA = await prisma.company.create({
    data: {
      code: 'NTVL',
      name: 'CÔNG TY CỔ PHẦN NAM THẮNG VĨNH LONG',
      taxCode: '1501108899',
      address: 'Số 123 Phó Cơ Điều, Phường 3, TP. Vĩnh Long, Tỉnh Vĩnh Long',
      phone: '02703888999',
      email: 'contact@namthangvl.vn',
      codePrefix: 'NTVL',
    },
  });

  const companyB = await prisma.company.create({
    data: {
      code: 'NTRG',
      name: 'CÔNG TY CỔ PHẦN NAM THẮNG RẠCH GIÁ',
      taxCode: '1702209988',
      address: 'Số 45 Lạc Hồng, Phường Vĩnh Lạc, TP. Rạch Giá, Kiên Giang',
      phone: '02973777888',
      email: 'contact@namthangrg.vn',
      codePrefix: 'NTRG',
    },
  });

  console.log(`Created Companies: ${companyA.name} & ${companyB.name}`);

  // 3. Create Catalogs for Company A
  const catalogsA = [
    { type: 'BRANCH', code: 'HN', name: 'Trụ sở chính Hà Nội' },
    { type: 'BRANCH', code: 'HCM', name: 'Chi nhánh TP. Hồ Chí Minh' },
    { type: 'DEPARTMENT', code: 'IT', name: 'Phòng Công nghệ Thông tin' },
    { type: 'DEPARTMENT', code: 'HR', name: 'Phòng Nhân sự' },
    { type: 'DEPARTMENT', code: 'ACC', name: 'Phòng Kế toán - Tài chính' },
    { type: 'POSITION', code: 'DEV_SR', name: 'Kỹ sư Phần mềm Senior' },
    { type: 'POSITION', code: 'HR_MGR', name: 'Trưởng phòng Nhân sự' },
    { type: 'POSITION', code: 'ACC_MGR', name: 'Kế toán trưởng' },
    { type: 'LEAVE_TYPE', code: 'ANNUAL', name: 'Nghỉ phép năm' },
    { type: 'LEAVE_TYPE', code: 'SICK', name: 'Nghỉ ốm hưởng BHXH' },
    { type: 'LEAVE_TYPE', code: 'MATERNITY', name: 'Nghỉ thai sản' },
    { type: 'UNIFORM_TYPE', code: 'SHIRT_M', name: 'Áo sơ mi nam công sở' },
    { type: 'UNIFORM_TYPE', code: 'SHIRT_F', name: 'Áo sơ mi nữ công sở' },
    { type: 'ASSET_GROUP', code: 'LAPTOP', name: 'Máy tính xách tay' },
    { type: 'ASSET_GROUP', code: 'PHONE', name: 'Điện thoại di động công vụ' },
    { type: 'CONTRACT_TYPE', code: 'HDLD', name: 'Hợp đồng lao động' },
    { type: 'CONTRACT_TYPE', code: 'HDTV', name: 'Hợp đồng thử việc' },
    { type: 'CONTRACT_TYPE', code: 'HDHKTD', name: 'Hợp đồng hợp tác kinh doanh' },
    { type: 'CONTRACT_TYPE', code: 'HDDV', name: 'Hợp đồng dịch vụ' },
  ];

  const catAMap = {};
  for (const cat of catalogsA) {
    const created = await prisma.catalog.create({
      data: {
        companyId: companyA.id,
        type: cat.type,
        code: cat.code,
        name: cat.name,
      },
    });
    catAMap[`${cat.type}_${cat.code}`] = created.id;
  }

  // 4. Work Shifts for Company A
  const shiftStandard = await prisma.workShift.create({
    data: {
      companyId: companyA.id,
      code: 'HC_01',
      name: 'Ca hành chính 8h-17h',
      startTime: '08:00',
      endTime: '17:00',
      breakStartTime: '12:00',
      breakEndTime: '13:00',
      requiredHours: 8,
    },
  });

  // 5. Users and Roles for Company A
  // A. Company Admin
  const adminA = await prisma.user.create({
    data: {
      email: 'admin@vtech.com',
      passwordHash,
      fullName: 'Nguyễn Văn Quản Trị (VTECH)',
      phone: '0988888881',
    },
  });
  await prisma.userCompanyRole.create({
    data: {
      userId: adminA.id,
      companyId: companyA.id,
      role: 'COMPANY_ADMIN',
    },
  });
  await prisma.userCompanyRole.create({
    data: {
      userId: adminA.id,
      companyId: companyB.id,
      role: 'COMPANY_ADMIN',
    },
  });
  await prisma.userCompanyRole.create({
    data: {
      userId: sysAdminUser.id,
      companyId: companyA.id,
      role: 'COMPANY_ADMIN',
    },
  });
  await prisma.userCompanyRole.create({
    data: {
      userId: sysAdminUser.id,
      companyId: companyB.id,
      role: 'COMPANY_ADMIN',
    },
  });

  // Catalogs for Company B (NTRG)
  for (const cat of catalogsA) {
    await prisma.catalog.create({
      data: {
        companyId: companyB.id,
        type: cat.type,
        code: cat.code,
        name: cat.name,
      },
    });
  }

  // B. HR Manager
  const hrA = await prisma.user.create({
    data: {
      email: 'hr@vtech.com',
      passwordHash,
      fullName: 'Trần Thị Nhân Sự',
      phone: '0988888882',
    },
  });
  await prisma.userCompanyRole.create({
    data: {
      userId: hrA.id,
      companyId: companyA.id,
      role: 'HR',
    },
  });

  // C. Department Manager (IT Manager)
  const managerA = await prisma.user.create({
    data: {
      email: 'manager@vtech.com',
      passwordHash,
      fullName: 'Lê Hoàng Trưởng Phòng IT',
      phone: '0988888883',
    },
  });
  await prisma.userCompanyRole.create({
    data: {
      userId: managerA.id,
      companyId: companyA.id,
      role: 'DEPT_MANAGER',
    },
  });

  // D. Payroll Accountant
  const accountantA = await prisma.user.create({
    data: {
      email: 'accountant@vtech.com',
      passwordHash,
      fullName: 'Phạm Minh Kế Toán',
      phone: '0988888884',
    },
  });
  await prisma.userCompanyRole.create({
    data: {
      userId: accountantA.id,
      companyId: companyA.id,
      role: 'ACCOUNTANT',
    },
  });

  // E. Regular Employee
  const employeeA = await prisma.user.create({
    data: {
      email: 'employee@vtech.com',
      passwordHash,
      fullName: 'Vũ Đức Nhân Viên',
      phone: '0988888885',
    },
  });
  await prisma.userCompanyRole.create({
    data: {
      userId: employeeA.id,
      companyId: companyA.id,
      role: 'EMPLOYEE',
    },
  });

  console.log('Seeded Users for Company A (NTVL)');

  // 5.1 Create Branches
  const branchA = await prisma.branch.create({
    data: {
      companyId: companyA.id,
      code: 'CN_VL',
      name: 'Trụ sở chính Vĩnh Long',
      address: companyA.address,
      phone: companyA.phone,
    },
  });

  const branchB = await prisma.branch.create({
    data: {
      companyId: companyB.id,
      code: 'CN_RG',
      name: 'Chi nhánh Rạch Giá',
      address: companyB.address,
      phone: companyB.phone,
    },
  });

  // 6. Create Employee Master Profiles in Company A
  const empManager = await prisma.employee.create({
    data: {
      companyId: companyA.id,
      employeeCode: 'NTVL001',
      userId: managerA.id,
      fullName: 'Lê Hoàng Trưởng Phòng IT',
      dob: '1988-05-15',
      gender: 'Nam',
      phone: '0988888883',
      email: 'manager@vtech.com',
      cccdNumber: '001088123456',
      cccdDate: '2021-06-10',
      cccdPlace: 'Cục Cảnh sát QLHC về TTXH',
      driverLicenseNumber: 'B2-99887766',
      driverLicenseExpiry: '2026-10-15', // Near expiry warning test!
      branchId: branchA.id,
      departmentId: catAMap['DEPARTMENT_IT'],
      positionId: catAMap['POSITION_DEV_SR'],
      joinDate: '2020-01-15',
      status: 'ACTIVE',
    },
  });

  const empDev = await prisma.employee.create({
    data: {
      companyId: companyA.id,
      employeeCode: 'NTVL002',
      userId: employeeA.id,
      fullName: 'Vũ Đức Nhân Viên',
      dob: '1995-10-20',
      gender: 'Nam',
      phone: '0988888885',
      email: 'employee@vtech.com',
      cccdNumber: '001095654321',
      cccdDate: '2022-01-20',
      cccdPlace: 'Cục Cảnh sát QLHC về TTXH',
      driverLicenseNumber: 'A1-11223344',
      driverLicenseExpiry: '2030-05-01',
      branchId: branchA.id,
      departmentId: catAMap['DEPARTMENT_IT'],
      positionId: catAMap['POSITION_DEV_SR'],
      managerId: empManager.id,
      joinDate: '2022-03-01',
      status: 'ACTIVE',
    },
  });

  // 7. Contracts for Employees
  const contract1 = await prisma.contract.create({
    data: {
      companyId: companyA.id,
      employeeId: empDev.id,
      contractNumber: '01/2026/HDLD/NTVL',
      contractType: 'HDLD',
      typeId: catAMap['CONTRACT_TYPE_HDLD'],
      signDate: '2026-03-01',
      startDate: '2026-03-01',
      endDate: '2029-03-01',
      baseSalary: 15000000,
      allowance: 2000000,
      status: 'ACTIVE',
      notes: 'Hợp đồng lao động chính thức 3 năm',
    },
  });

  const contract2 = await prisma.contract.create({
    data: {
      companyId: companyA.id,
      employeeId: empManager.id,
      contractNumber: '01/2026/HDTV/NTVL',
      contractType: 'HDTV',
      typeId: catAMap['CONTRACT_TYPE_HDTV'],
      signDate: '2026-01-15',
      startDate: '2026-01-15',
      endDate: '2026-03-15',
      baseSalary: 20000000,
      allowance: 3000000,
      status: 'ACTIVE',
      notes: 'Hợp đồng thử việc ban đầu 2 tháng',
    },
  });

  // 8. Attendance & Leave Requests
  await prisma.attendance.create({
    data: {
      companyId: companyA.id,
      employeeId: empDev.id,
      workDate: '2026-09-25',
      shiftId: shiftStandard.id,
      checkIn: '07:55',
      checkOut: '17:05',
      workDays: 1.0,
      lateMinutes: 0,
      earlyMinutes: 0,
      status: 'NORMAL',
    },
  });

  await prisma.leaveRequest.create({
    data: {
      companyId: companyA.id,
      employeeId: empDev.id,
      leaveTypeId: catAMap['LEAVE_TYPE_ANNUAL'],
      startDate: '2026-10-01',
      endDate: '2026-10-02',
      totalDays: 2.0,
      reason: 'Giải quyết việc gia đình',
      approvalStatus: 'PENDING',
    },
  });

  // 9. Payroll Period & Item
  const payrollPeriod = await prisma.payrollPeriod.create({
    data: {
      companyId: companyA.id,
      month: 9,
      year: 2026,
      name: 'Bảng lương Tháng 09/2026',
      status: 'DRAFT',
    },
  });

  await prisma.payrollItem.create({
    data: {
      payrollPeriodId: payrollPeriod.id,
      companyId: companyA.id,
      employeeId: empDev.id,
      baseSalary: 25000000,
      standardDays: 22,
      actualWorkDays: 22,
      paidLeaveDays: 0,
      overtimeHours: 4,
      overtimePay: 1200000,
      allowancesJson: JSON.stringify([{ name: 'Phụ cấp ăn trưa', amount: 1000000 }, { name: 'Phụ cấp Xăng xe', amount: 500000 }]),
      deductionsJson: JSON.stringify([{ name: 'BHXH 10.5%', amount: 2625000 }]),
      netSalary: 25075000,
      status: 'DRAFT',
    },
  });

  // 10. Uniform Stock & Assets
  const uniformShirt = await prisma.uniformItem.create({
    data: {
      companyId: companyA.id,
      itemCode: 'UNIF-01',
      itemName: 'Áo sơ mi nam VTECH',
      categoryId: catAMap['UNIFORM_TYPE_SHIRT_M'],
      size: 'L',
      color: 'Trắng',
      unit: 'Cái',
      minStock: 10,
      currentStock: 45,
    },
  });

  const laptopAsset = await prisma.asset.create({
    data: {
      companyId: companyA.id,
      assetCode: 'TS-IT-2024-009',
      assetName: 'MacBook Pro 16 inch M3',
      categoryId: catAMap['ASSET_GROUP_LAPTOP'],
      serialNumber: 'C02G1234MD6R',
      purchaseDate: '2024-01-10',
      purchaseCost: 55000000,
      status: 'IN_USE',
      currentHolderId: empDev.id,
      location: 'Trụ sở HN - Tầng 12',
    },
  });

  await prisma.assetHandover.create({
    data: {
      companyId: companyA.id,
      assetId: laptopAsset.id,
      employeeId: empDev.id,
      type: 'HANDOVER',
      date: '2024-01-11',
      handlerId: empManager.id,
      conditionNotes: 'Máy mới 100% nguyên hộp, sạc và cáp đi kèm',
    },
  });

  // 11. Social Insurance & Issued Document
  await prisma.socialInsurance.create({
    data: {
      companyId: companyA.id,
      employeeId: empDev.id,
      bhxhCode: '7912345678',
      status: 'ACTIVE',
      joinDate: '2022-03-01',
    },
  });

  await prisma.issuedDocument.create({
    data: {
      companyId: companyA.id,
      docNumber: 'QĐ-VTECH/2026/088',
      title: 'Quyết định ban hành Quy chế Làm việc Từ xa và Bảo mật Thông tin',
      issuedDate: '2026-08-01',
      effectiveDate: '2026-08-01',
      status: 'EFFECTIVE',
      version: '1.0',
    },
  });

  console.log('--- SEED COMPLETED SUCCESSFULLY! ---');
  console.log('Test Credentials:');
  console.log('System Admin: admin@system.com / 123456');
  console.log('Company Admin (VTECH): admin@vtech.com / 123456');
  console.log('HR Manager (VTECH): hr@vtech.com / 123456');
  console.log('IT Dept Manager (VTECH): manager@vtech.com / 123456');
  console.log('Accountant (VTECH): accountant@vtech.com / 123456');
  console.log('Employee (VTECH): employee@vtech.com / 123456');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
