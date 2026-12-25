// Search key for Vietnamese: no tone or vowel marks, đ folded to d, lower case.
// Keep the original text for display and citations.
export function foldVietnamese(text) {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}
