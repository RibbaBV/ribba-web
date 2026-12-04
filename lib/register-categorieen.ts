/** Schoolaanbod gebruikt de landelijke code; een school kan eigen interne codes hebben. */
export type AangebodenCategorie = { value: string; label: string };
export type SchoolCategorieRij = { lesson_category_code: string; display_name: string | null; is_active: boolean };
export function inschrijfCategorieen(rows: SchoolCategorieRij[]): AangebodenCategorie[] {
  const uniek = new Map<string, AangebodenCategorie>();
  for (const row of rows) {
    if (!row.is_active || !row.lesson_category_code?.trim()) continue;
    const code = row.lesson_category_code;
    uniek.set(code, { value: code, label: row.display_name?.trim() || code });
  }
  return [...uniek.values()].sort((a, b) => a.value.localeCompare(b.value));
}
