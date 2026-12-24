import ExcelJS from 'exceljs'
import type { Gender } from '@prisma/client'
import { AppError } from '../../lib/errors.js'
import { normalizeAdmissionNo, normalizeClassLabel } from '../../lib/identifiers.js'
import { hashPassword } from '../../lib/password.js'
import { isValidEmail, normalizePhone } from '../../lib/phone.js'
import { prisma } from '../../lib/prisma.js'
import { recordAudit } from '../../lib/audit.js'

export type UploadedExcel = {
  originalname: string
  size: number
  buffer: Buffer
}

type ParsedImportRow = {
  rowNumber: number
  admissionNo: string
  name: string
  className: string
  gender: string
  dobValue: ExcelJS.CellValue
  phone: string
  guardianName: string
  guardianPhone: string
  guardianEmail: string
}

export type ValidatedImportRow = {
  rowNumber: number
  admissionNo: string
  name: string
  className: string
  classArmId: string | null
  gender: Gender | null
  dob: string | null
  phone: string
  guardianName: string | null
  guardianPhone: string | null
  guardianEmail: string | null
  errors: string[]
}

type ValidRow = {
  rowNumber: number
  admissionNo: string
  name: string
  className: string
  classArmId: string
  phone: string
  gender: Gender | null
  dob: Date | null
  guardianName: string
  guardianPhone: string
  guardianEmail: string
}

const HEADER_ALIASES: Record<string, string[]> = {
  admissionNo: ['admissionno', 'admissionnumber', 'admission', 'admissionid'],
  name: ['fullname', 'name', 'studentname', 'studentfullname'],
  className: ['classarm', 'classarmname', 'class', 'classname'],
  gender: ['gender', 'sex'],
  dob: ['dateofbirth', 'dob', 'birthdate'],
  phone: ['phone', 'phonenumber', 'studentphone', 'studentphonenumber'],
  guardianName: ['guardianname', 'parentguardianname', 'guardian', 'parentname'],
  guardianPhone: ['guardianphone', 'guardianphonenumber', 'parentphone', 'parentphonenumber'],
  guardianEmail: ['guardianemail', 'guardianemailaddress', 'parentemail', 'parentemailaddress'],
}

const REQUIRED_HEADERS: Array<{ key: string; label: string }> = [
  { key: 'admissionNo', label: 'Admission No' },
  { key: 'name', label: 'Full Name' },
  { key: 'className', label: 'Class/Arm' },
  { key: 'phone', label: 'Phone' },
]

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('')
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text
    }
    if ('result' in value && value.result !== undefined && value.result !== null) {
      return String(value.result)
    }
    return ''
  }
  return String(value).trim()
}

function parseGender(raw: string): { value: Gender | null; error?: string } {
  const normalized = raw.trim().toUpperCase()
  if (!normalized) return { value: null }
  if (normalized === 'M' || normalized === 'MALE' || normalized === 'BOY') return { value: 'MALE' }
  if (normalized === 'F' || normalized === 'FEMALE' || normalized === 'GIRL') return { value: 'FEMALE' }
  if (normalized === 'OTHER') return { value: 'OTHER' }
  return { value: null, error: 'Gender must be MALE, FEMALE or OTHER' }
}

function parseDobValue(value: ExcelJS.CellValue): { value: Date | null; error?: string } {
  if (value === null || value === undefined || value === '') return { value: null }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return { value: null, error: 'Date of birth is invalid' }
    return { value: new Date(value.toISOString().slice(0, 10)) }
  }
  if (typeof value === 'number') {
    const utcDays = Math.floor(value - 25569)
    const date = new Date(utcDays * 86400 * 1000)
    if (Number.isNaN(date.getTime())) return { value: null, error: 'Date of birth is invalid' }
    return { value: date }
  }
  const raw = cellText(value).trim()
  if (!raw) return { value: null }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return { value: null, error: 'Date of birth must use YYYY-MM-DD' }
  }
  const date = new Date(`${raw}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    return { value: null, error: 'Date of birth is invalid' }
  }
  return { value: date }
}

function assertHeaders(worksheet: ExcelJS.Worksheet) {
  const headerIndexes = new Map<string, number>()
  worksheet.getRow(1).eachCell({ includeEmpty: false }, (cell, columnNumber) => {
    const key = normalizeHeader(cellText(cell.value))
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(key) && !headerIndexes.has(field)) {
        headerIndexes.set(field, columnNumber)
      }
    }
  })

  const missing = REQUIRED_HEADERS.filter((header) => !headerIndexes.has(header.key)).map(
    (header) => header.label,
  )
  if (missing.length > 0) {
    throw new AppError(
      400,
      'IMPORT_TEMPLATE_INVALID',
      `The spreadsheet is missing required columns: ${missing.join(', ')}`,
    )
  }
  return headerIndexes
}

export async function parseImportWorkbook(buffer: Buffer): Promise<ParsedImportRow[]> {
  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0])
  } catch {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'The uploaded file is not a valid Excel workbook')
  }
  const worksheet = workbook.worksheets[0]
  if (!worksheet) {
    throw new AppError(400, 'IMPORT_TEMPLATE_INVALID', 'The workbook does not contain a worksheet')
  }
  const columns = assertHeaders(worksheet)

  const rows: ParsedImportRow[] = []
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return
    const text = (field: string) => {
      const column = columns.get(field)
      return column ? cellText(row.getCell(column).value) : ''
    }
    const rawDob = columns.get('dob') ? row.getCell(columns.get('dob')!).value : null
    const rowData: ParsedImportRow = {
      rowNumber,
      admissionNo: text('admissionNo'),
      name: text('name'),
      className: text('className'),
      gender: text('gender'),
      dobValue: rawDob,
      phone: text('phone'),
      guardianName: text('guardianName'),
      guardianPhone: text('guardianPhone'),
      guardianEmail: text('guardianEmail'),
    }
    const textValues = [
      rowData.admissionNo,
      rowData.name,
      rowData.className,
      rowData.gender,
      rowData.phone,
      rowData.guardianName,
      rowData.guardianPhone,
      rowData.guardianEmail,
    ]
    if (textValues.every((value) => value === '') && (rawDob === null || rawDob === undefined || rawDob === '')) {
      return
    }
    rows.push(rowData)
  })

  return rows
}

async function validateImportRows(schoolId: string, parsedRows: ParsedImportRow[]) {
  const [classArms, existingStudents] = await Promise.all([
    prisma.classArm.findMany({
      where: { schoolId },
      select: { id: true, level: true, arm: true },
    }),
    prisma.studentProfile.findMany({
      where: { schoolId },
      select: { admissionNo: true, phone: true },
    }),
  ])

  const classMap = new Map(
    classArms.map((classArm) => [
      normalizeClassLabel(`${classArm.level}${classArm.arm}`),
      classArm.id,
    ]),
  )
  const existingAdmissions = new Set(existingStudents.map((student) => student.admissionNo))
  const existingPhones = new Set(existingStudents.map((student) => student.phone))
  const seenAdmissions = new Map<string, number>()
  const seenPhones = new Map<string, number>()

  const rows: ValidatedImportRow[] = []
  const valid: ValidRow[] = []

  for (const raw of parsedRows) {
    const errors: string[] = []
    const admissionNo = normalizeAdmissionNo(raw.admissionNo)
    if (!admissionNo) {
      errors.push('Admission number is required')
    } else {
      const duplicateRow = seenAdmissions.get(admissionNo)
      if (duplicateRow !== undefined) {
        errors.push(`Admission number duplicates row ${duplicateRow}`)
      } else {
        seenAdmissions.set(admissionNo, raw.rowNumber)
      }
      if (existingAdmissions.has(admissionNo)) {
        errors.push('Admission number already exists in this school')
      }
    }

    const name = raw.name.trim()
    if (!name) errors.push('Full name is required')
    else if (name.length < 2) errors.push('Full name is too short')
    else if (name.length > 100) errors.push('Full name is too long')

    const className = raw.className.trim()
    let classArmId: string | null = null
    if (!className) {
      errors.push('Class/Arm is required')
    } else {
      classArmId = classMap.get(normalizeClassLabel(className)) ?? null
      if (!classArmId) {
        errors.push(`Unknown class "${className}". Add it under Academics first.`)
      }
    }

    let phone = raw.phone.trim()
    let normalizedPhone: string | null = null
    if (!phone) {
      errors.push('Phone number is required')
    } else {
      normalizedPhone = normalizePhone(phone)
      if (!normalizedPhone) {
        errors.push('Phone number is invalid')
      } else {
        phone = normalizedPhone
        const duplicateRow = seenPhones.get(normalizedPhone)
        if (duplicateRow !== undefined) {
          errors.push(`Phone number duplicates row ${duplicateRow}`)
        } else {
          seenPhones.set(normalizedPhone, raw.rowNumber)
        }
        if (existingPhones.has(normalizedPhone)) {
          errors.push('Phone number is already used by another student in this school')
        }
      }
    }

    const genderCheck = parseGender(raw.gender)
    if (genderCheck.error) errors.push(genderCheck.error)
    const dobCheck = parseDobValue(raw.dobValue)
    if (dobCheck.error) errors.push(dobCheck.error)

    let guardianPhone: string | null = null
    if (raw.guardianPhone.trim()) {
      guardianPhone = normalizePhone(raw.guardianPhone)
      if (!guardianPhone) errors.push('Guardian phone number is invalid')
    }

    let guardianEmail: string | null = null
    if (raw.guardianEmail.trim()) {
      guardianEmail = raw.guardianEmail.trim().toLowerCase()
      if (!isValidEmail(guardianEmail)) errors.push('Guardian email is invalid')
    }

    const row: ValidatedImportRow = {
      rowNumber: raw.rowNumber,
      admissionNo,
      name,
      className,
      classArmId,
      gender: genderCheck.value,
      dob: dobCheck.value ? dobCheck.value.toISOString().slice(0, 10) : null,
      phone,
      guardianName: raw.guardianName.trim() || null,
      guardianPhone,
      guardianEmail,
      errors,
    }
    rows.push(row)

    if (errors.length === 0 && classArmId && normalizedPhone) {
      valid.push({
        rowNumber: raw.rowNumber,
        admissionNo,
        name,
        className,
        classArmId,
        phone: normalizedPhone,
        gender: genderCheck.value,
        dob: dobCheck.value,
        guardianName: raw.guardianName.trim(),
        guardianPhone: guardianPhone ?? '',
        guardianEmail: guardianEmail ?? '',
      })
    }
  }

  return {
    rows,
    valid,
    summary: {
      totalRows: rows.length,
      validRows: valid.length,
      invalidRows: rows.length - valid.length,
    },
  }
}

export function ensureExcelFile(file: UploadedExcel | undefined): UploadedExcel {
  if (!file) {
    throw new AppError(400, 'FILE_REQUIRED', 'Choose an Excel (.xlsx) file to upload')
  }
  if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Upload an .xlsx Excel file')
  }
  return file
}

export async function validateImportFile(schoolId: string, file: UploadedExcel | undefined) {
  const upload = ensureExcelFile(file)
  const parsed = await parseImportWorkbook(upload.buffer)
  if (parsed.length > 1000) {
    throw new AppError(400, 'IMPORT_TOO_LARGE', 'Import at most 1000 students at a time')
  }
  const validation = await validateImportRows(schoolId, parsed)
  return {
    fileName: upload.originalname,
    fileSize: upload.size,
    summary: validation.summary,
    rows: validation.rows,
  }
}

export async function commitImportFile(
  schoolId: string,
  actorUserId: string,
  file: UploadedExcel | undefined,
) {
  const upload = ensureExcelFile(file)
  const parsed = await parseImportWorkbook(upload.buffer)
  if (parsed.length === 0) {
    throw new AppError(400, 'EMPTY_IMPORT', 'The spreadsheet has no student rows')
  }
  if (parsed.length > 1000) {
    throw new AppError(400, 'IMPORT_TOO_LARGE', 'Import at most 1000 students at a time')
  }

  const validation = await validateImportRows(schoolId, parsed)
  if (validation.summary.invalidRows > 0) {
    const invalidRows = validation.rows.filter((row) => row.errors.length > 0)
    await prisma.importJob.create({
      data: {
        schoolId,
        createdById: actorUserId,
        fileName: upload.originalname,
        fileSize: upload.size,
        status: 'FAILED',
        report: {
          totalRows: validation.summary.totalRows,
          created: 0,
          invalidRows: invalidRows.map((row) => ({
            rowNumber: row.rowNumber,
            errors: row.errors,
          })),
        },
      },
    })
    throw new AppError(
      422,
      'IMPORT_VALIDATION_FAILED',
      'Fix the import errors before committing',
      invalidRows.map((row) => ({
        path: `row ${row.rowNumber}`,
        message: row.errors.join('; '),
      })),
    )
  }

  const passwordHashes = await Promise.all(validation.valid.map((row) => hashPassword(row.phone)))

  const result = await prisma.$transaction(async (tx) => {
    const report = {
      totalRows: validation.summary.totalRows,
      created: validation.valid.length,
      invalidRows: 0,
    }
    const job = await tx.importJob.create({
      data: {
        schoolId,
        createdById: actorUserId,
        fileName: upload.originalname,
        fileSize: upload.size,
        status: 'COMPLETED',
        report,
      },
    })

    for (let index = 0; index < validation.valid.length; index += 1) {
      const row = validation.valid[index]!
      const user = await tx.user.create({
        data: {
          username: row.admissionNo,
          name: row.name,
          phone: row.phone,
          passwordHash: passwordHashes[index]!,
          mustChangePassword: true,
        },
        select: { id: true },
      })
      await tx.studentProfile.create({
        data: {
          schoolId,
          userId: user.id,
          admissionNo: row.admissionNo,
          classArmId: row.classArmId,
          phone: row.phone,
          gender: row.gender,
          dob: row.dob ? new Date(`${row.dob.toISOString().slice(0, 10)}T00:00:00.000Z`) : null,
          guardianName: row.guardianName || null,
          guardianPhone: row.guardianPhone || null,
          guardianEmail: row.guardianEmail || null,
        },
      })
      await tx.membership.create({
        data: { userId: user.id, schoolId, role: 'STUDENT' },
      })
    }

    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'students.imported',
      targetType: 'ImportJob',
      targetId: job.id,
      metadata: { created: validation.valid.length, fileName: upload.originalname },
    })

    return { job, created: validation.valid.length }
  })

  return {
    job: {
      id: result.job.id,
      fileName: result.job.fileName,
      fileSize: result.job.fileSize,
      status: result.job.status,
      report: result.job.report,
      createdAt: result.job.createdAt,
    },
    created: result.created,
    students: validation.valid.map((row) => ({
      admissionNo: row.admissionNo,
      name: row.name,
      className: row.className,
      phone: row.phone,
    })),
  }
}

export async function buildImportTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'SAM'
  const sheet = workbook.addWorksheet('Students')
  sheet.columns = [
    { header: 'Admission No', key: 'admissionNo', width: 20 },
    { header: 'Full Name', key: 'name', width: 28 },
    { header: 'Class/Arm', key: 'className', width: 18 },
    { header: 'Gender', key: 'gender', width: 12 },
    { header: 'Date of Birth', key: 'dob', width: 16 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Guardian Name', key: 'guardianName', width: 26 },
    { header: 'Guardian Phone', key: 'guardianPhone', width: 18 },
    { header: 'Guardian Email', key: 'guardianEmail', width: 28 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.addRow({
    admissionNo: 'ADM/2026/001',
    name: 'Ada Obi',
    className: 'SS 3 A',
    gender: 'FEMALE',
    dob: '2010-05-14',
    phone: '08031234567',
    guardianName: 'Mr Obi',
    guardianPhone: '08039876543',
    guardianEmail: 'guardian@example.com',
  })
  sheet.addRow({
    admissionNo: 'ADM/2026/002',
    name: 'Chidi Eze',
    className: 'SS 3 A',
    gender: 'MALE',
    dob: '2010-09-02',
    phone: '08051234568',
    guardianName: 'Mrs Eze',
    guardianPhone: '08059876544',
    guardianEmail: '',
  })
  sheet.getColumn(6).numFmt = '@'

  const instructions = workbook.addWorksheet('Instructions')
  instructions.columns = [
    { header: 'Column', key: 'column', width: 20 },
    { header: 'Required', key: 'required', width: 12 },
    { header: 'Notes', key: 'notes', width: 80 },
  ]
  instructions.getRow(1).font = { bold: true }
  instructions.addRow({ column: 'Admission No', required: 'Yes', notes: 'Unique per school. Becomes the student username.' })
  instructions.addRow({ column: 'Full Name', required: 'Yes', notes: 'Student full name.' })
  instructions.addRow({ column: 'Class/Arm', required: 'Yes', notes: 'Must match a class arm configured under Academics, e.g. SS 3 A.' })
  instructions.addRow({ column: 'Gender', required: 'No', notes: 'MALE, FEMALE or OTHER.' })
  instructions.addRow({ column: 'Date of Birth', required: 'No', notes: 'Use YYYY-MM-DD.' })
  instructions.addRow({ column: 'Phone', required: 'Yes', notes: 'Unique per school. Initial password is this phone number; keep the column as text to preserve leading zeros.' })
  instructions.addRow({ column: 'Guardian Name', required: 'No', notes: 'Parent or guardian name.' })
  instructions.addRow({ column: 'Guardian Phone', required: 'No', notes: 'Parent or guardian phone number.' })
  instructions.addRow({ column: 'Guardian Email', required: 'No', notes: 'Parent or guardian email address.' })

  return Buffer.from(await workbook.xlsx.writeBuffer())
}

export async function buildCredentialWorkbook(
  students: Array<{
    admissionNo: string
    name: string
    classArm: { label: string }
    phone: string
  }>,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'SAM'
  const sheet = workbook.addWorksheet('Credential slips')
  sheet.columns = [
    { header: 'Admission No', key: 'admissionNo', width: 20 },
    { header: 'Student Name', key: 'name', width: 28 },
    { header: 'Class/Arm', key: 'className', width: 18 },
    { header: 'Phone / Initial Password', key: 'password', width: 24 },
    { header: 'Note', key: 'note', width: 70 },
  ]
  sheet.getRow(1).font = { bold: true }
  for (const student of students) {
    sheet.addRow({
      admissionNo: student.admissionNo,
      name: student.name,
      className: student.classArm.label,
      password: student.phone,
      note: 'Initial password is the student phone number. The student must change it at first login and verify a recovery channel.',
    })
  }
  return Buffer.from(await workbook.xlsx.writeBuffer())
}
