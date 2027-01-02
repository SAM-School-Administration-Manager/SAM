import ExcelJS from 'exceljs'
import { AppError } from './errors.js'

export const IMPORT_COLUMNS = [
  { key: 'admissionNo', header: 'Admission No', width: 18 },
  { key: 'fullName', header: 'Full Name', width: 28 },
  { key: 'className', header: 'Class', width: 16 },
  { key: 'email', header: 'Email', width: 28 },
  { key: 'phone', header: 'Phone', width: 18 },
  { key: 'gender', header: 'Gender', width: 12 },
  { key: 'dateOfBirth', header: 'Date of Birth', width: 16 },
  { key: 'guardianName', header: 'Guardian Name', width: 24 },
  { key: 'guardianPhone', header: 'Guardian Phone', width: 18 },
] as const

export type ImportColumnKey = (typeof IMPORT_COLUMNS)[number]['key']

export type StudentImportRow = {
  rowNumber: number
  admissionNo: string
  fullName: string
  className: string
  email: string
  phone: string
  gender: string
  dateOfBirth: string
  guardianName: string
  guardianPhone: string
}

const REQUIRED_IMPORT_COLUMNS: ImportColumnKey[] = [
  'admissionNo',
  'fullName',
  'className',
  'email',
  'phone',
]

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, '')
}

function cellValueText(cell: ExcelJS.Cell): string {
  const value = cell.value
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') return value.text.trim()
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('').trim()
    }
    if ('result' in value) {
      const result = (value as { result?: unknown }).result
      return result === null || result === undefined ? '' : String(result).trim()
    }
  }
  return String(value).trim()
}

function dateCellText(cell: ExcelJS.Cell): string {
  const value = cell.value
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'number' && Number.isFinite(value)) {
    const utcMillis = Math.round((value - 25569) * 86400 * 1000)
    const date = new Date(utcMillis)
    if (!Number.isNaN(date.getTime())) return date.toISOString().slice(0, 10)
  }
  return cellValueText(cell)
}

export async function buildImportTemplateWorkbook(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'SAM'
  workbook.title = 'SAM student import template'

  const students = workbook.addWorksheet('Students')
  students.columns = IMPORT_COLUMNS.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width,
  }))
  students.getRow(1).font = { bold: true }
  students.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1DA' },
  }
  students.views = [{ state: 'frozen', ySplit: 1 }]

  students.addRow({
    admissionNo: 'SAM/2026/001',
    fullName: 'Ada Obi',
    className: 'JSS 1 A',
    email: 'ada.obi@example.com',
    phone: '08012345678',
    gender: 'Female',
    dateOfBirth: '2012-09-14',
    guardianName: 'Mr Obi',
    guardianPhone: '08087654321',
  })
  students.addRow({
    admissionNo: 'SAM/2026/002',
    fullName: 'Tunde Ade',
    className: 'JSS 1 A',
    email: 'tunde.ade@example.com',
    phone: '08023456789',
    gender: 'Male',
    dateOfBirth: '2012-03-02',
    guardianName: 'Mrs Ade',
    guardianPhone: '',
  })

  const instructions = workbook.addWorksheet('Instructions')
  instructions.columns = [{ width: 110 }]
  const lines = [
    'How to use this template',
    '',
    '1. Enter one student per row on the Students sheet. Required columns: Admission No, Full Name, Class, Email, Phone.',
    '2. The import is done into the selected session. Class must match a class/arm already created in that session (for example JSS 1 A).',
    '3. Email and Phone are compulsory. Email receives the fee RRR notification and Phone receives the SMS slip link.',
    '4. If an admission number already exists in the school and is not yet enrolled in the selected session, the existing student identity is enrolled into this session without creating a duplicate.',
    '5. Date of Birth should be a date cell or text in YYYY-MM-DD format. Gender and guardian details are optional.',
    '6. Initial passwords are generated from the fields you choose during the import after upload. The combination must be at least 8 characters.',
    '7. Do not add or rename columns in the Students sheet. Delete the sample rows before uploading.',
    '8. Students log in at their school web address with their Admission No and initial password, then must change password and verify an announcement channel.',
  ]
  for (const line of lines) {
    instructions.addRow([line])
  }
  instructions.getRow(1).font = { bold: true, size: 14 }

  const buffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(buffer)
}

export async function parseStudentImportWorkbook(buffer: Buffer): Promise<StudentImportRow[]> {
  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer)
  } catch {
    throw new AppError(400, 'INVALID_FILE', 'Upload a valid .xlsx Excel file')
  }

  const sheet = workbook.getWorksheet('Students') ?? workbook.worksheets[0]
  if (!sheet) {
    throw new AppError(400, 'INVALID_TEMPLATE', 'The workbook has no worksheet')
  }

  const headerRow = sheet.getRow(1)
  const columnIndexes = new Map<ImportColumnKey, number>()
  const knownHeaders = new Map(
    IMPORT_COLUMNS.map((column) => [normalizeHeader(column.header), column.key]),
  )

  headerRow.eachCell((cell, colNumber) => {
    const key = knownHeaders.get(normalizeHeader(cellValueText(cell)))
    if (key) columnIndexes.set(key, colNumber)
  })

  const missing = IMPORT_COLUMNS.filter(
    (column) => REQUIRED_IMPORT_COLUMNS.includes(column.key) && !columnIndexes.has(column.key),
  ).map((column) => column.header)
  if (missing.length > 0) {
    throw new AppError(
      400,
      'INVALID_TEMPLATE',
      `Missing required column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Download the template and try again.`,
    )
  }

  const rows: StudentImportRow[] = []
  for (let rowNumber = 2; rowNumber <= sheet.actualRowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber)
    const read = (key: ImportColumnKey): string => {
      const col = columnIndexes.get(key)
      return col ? cellValueText(row.getCell(col)) : ''
    }
    const rowData: StudentImportRow = {
      rowNumber,
      admissionNo: read('admissionNo'),
      fullName: read('fullName'),
      className: read('className'),
      email: read('email'),
      phone: read('phone'),
      gender: read('gender'),
      dateOfBirth: columnIndexes.has('dateOfBirth')
        ? dateCellText(row.getCell(columnIndexes.get('dateOfBirth')!))
        : '',
      guardianName: read('guardianName'),
      guardianPhone: read('guardianPhone'),
    }
    if (Object.values(rowData).every((value) => value === '' || typeof value === 'number')) {
      continue
    }
    rows.push(rowData)
    if (rows.length > 2000) {
      throw new AppError(400, 'TOO_MANY_ROWS', 'Import at most 2,000 students at a time')
    }
  }

  return rows
}
