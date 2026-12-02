export const SELECTION_FORMAT = 'book-of-questions-selection';
export const MAX_SELECTION_BYTES = 16384;

export function validateQuestionIds(ids) {
  if (!Array.isArray(ids) || ids.length > 99) throw new Error('Use a selection of up to 99 question numbers.');
  for (const id of ids) if (!Number.isInteger(id) || id < 1 || id > 99) throw new Error('Question numbers must be whole numbers from 1 to 99.');
  return [...new Set(ids)].sort((a, b) => a - b);
}
export function parseSelection(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_SELECTION_BYTES) throw new Error('The selection file must be 16 KB or smaller.');
  let value;
  try { value = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (!value || value.format !== SELECTION_FORMAT || value.version !== 1) throw new Error('Choose a Book of Questions selection export (version 1).');
  return validateQuestionIds(value.questionIds);
}
export function exportSelection(ids) {
  return JSON.stringify({format: SELECTION_FORMAT, version: 1, questionIds: validateQuestionIds(ids)}, null, 2) + '\n';
}
export function mergeSelection(current, imported) {
  return validateQuestionIds([...new Set([...validateQuestionIds(current), ...validateQuestionIds(imported)])]);
}
export function readStoredSelection(getStorage) {
  let text;
  try { text = getStorage().getItem('boq-selection'); } catch { return {ids: [], status: 'unavailable'}; }
  if (text === null) return {ids: [], status: 'empty'};
  try { return {ids: validateQuestionIds(JSON.parse(text)), status: 'stored'}; }
  catch { return {ids: [], status: 'invalid'}; }
}
export function writeStoredSelection(getStorage, ids) {
  const text = JSON.stringify(validateQuestionIds(ids));
  try { getStorage().setItem('boq-selection', text); return true; } catch { return false; }
}
