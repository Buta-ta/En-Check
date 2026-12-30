// Une échéance est un rappel, jamais une décision ni une suppression.
export function dateLocaleRevue(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export function revueConventionEchue(row, aujourdHui = dateLocaleRevue()) {
  return typeof row?.review_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.review_on) && row.review_on <= aujourdHui
}

export function filtrerConventionsRevue(rows, filtre, aujourdHui = dateLocaleRevue()) {
  if (filtre === 'echues') return rows.filter((row) => revueConventionEchue(row, aujourdHui))
  if (filtre === 'incompletes') return rows.filter((row) => !row.completed_at)
  return rows
}
