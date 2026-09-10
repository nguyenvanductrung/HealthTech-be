const accents = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ';
export function foldVietnamese(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}
// No database extension or schema change. Only call with fixed, internal SQL expressions.
export function foldedSql(expression: string) {
  return `translate(lower(${expression}), '${accents}', '${foldVietnamese(accents)}')`;
}
export function searchTerms(query: string) {
  return foldVietnamese(query.trim()).split(/\s+/).filter(Boolean).slice(0, 12)
    .map(term => '%' + term.replace(/[\\%_]/g, char => '\\' + char) + '%');
}
