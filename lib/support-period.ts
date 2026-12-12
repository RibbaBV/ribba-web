// Eén schrijfwijze voor een periodekeuze op de supportpagina's.
// "1 dag" in plaats van "1 dagen", en op elke pagina hetzelfde woord.
export const dagenLabel = (dagen: number): string => (dagen === 1 ? '1 dag' : `${dagen} dagen`);
