// Word lists and files used by the matrix check (scripts/matrix-check.mts). Everything here is typed or
// uploaded into the real app; the checker then looks for exactly these words and clues in the exported PDF.
export type Lang = "en" | "es";

export interface Theme {
  name: string;
  words: string[];
}
export interface ClueTheme {
  name: string;
  clues: [string, string][];
}

export const WS_THEMES: Record<Lang, Theme[]> = {
  en: [
    { name: "Fruit Basket", words: ["APPLE", "BANANA", "CHERRY", "MANGO", "LEMON", "GRAPE", "PEACH", "PLUM", "KIWI", "MELON"] },
    { name: "Ocean Life", words: ["DOLPHIN", "WHALE", "SHARK", "OCTOPUS", "CRAB", "TURTLE", "SEAL", "SQUID", "STARFISH", "CORAL"] },
  ],
  es: [
    { name: "Frutas y verduras", words: ["MANZANA", "PLÁTANO", "CEREZA", "MANGO", "LIMÓN", "UVA", "MELOCOTÓN", "CIRUELA", "KIWI", "SANDÍA"] },
    { name: "Vida en el mar", words: ["DELFÍN", "BALLENA", "TIBURÓN", "PULPO", "CANGREJO", "TORTUGA", "FOCA", "CALAMAR", "ESTRELLA DE MAR", "CORAL"] },
    { name: "Con eñe", words: ["PIÑA", "NIÑO", "MONTAÑA", "CAÑA", "ESPAÑA", "SEÑAL", "CABAÑA", "PEQUEÑO", "MAÑANA", "OTOÑO"] },
  ],
};
export const WS_STEADY_NAME: Record<Lang, string> = { en: "Backyard Garden", es: "Jardín de casa" };
export const WS_STEADY_WORDS: Record<Lang, string[]> = {
  en: ["ROSE", "TULIP", "DAISY", "LILY", "ORCHID", "VIOLET", "POPPY", "IRIS", "PEONY", "LAVENDER", "SUNFLOWER", "JASMINE"],
  es: ["ROSA", "TULIPÁN", "MARGARITA", "AZUCENA", "ORQUÍDEA", "VIOLETA", "AMAPOLA", "LIRIO", "PEONÍA", "LAVANDA", "GIRASOL", "JAZMÍN", "PIÑONES", "OTOÑO"],
};

export const CW_THEMES: Record<Lang, ClueTheme[]> = {
  en: [
    { name: "Safari", clues: [["LION", "King of the jungle"], ["TIGER", "Big cat with stripes"], ["ZEBRA", "Striped animal of the plains"], ["HIPPO", "Large river horse"], ["RHINO", "Horned animal"], ["GIRAFFE", "Tallest animal"], ["MONKEY", "Swings from trees"], ["ELEPHANT", "Has a long trunk"]] },
    { name: "Garden", clues: [["ROSE", "Thorny red flower"], ["TULIP", "Spring bulb flower"], ["DAISY", "White petals, yellow centre"], ["LILY", "Flower of the pond"], ["ORCHID", "Delicate exotic bloom"], ["PEONY", "Large pink spring flower"], ["IRIS", "Flag flower"], ["POPPY", "Red field flower"]] },
  ],
  es: [
    { name: "Casa y familia", clues: [["ABUELA", "La madre de tu padre o madre"], ["NIÑO", "¿Cómo se llama un chico joven?"], ["CORAZÓN", "Órgano que bombea la sangre"], ["CAFÉ", "¡Bebida caliente de la mañana!"], ["CANCIÓN", "Melodía con letra que se canta"], ["MAÑANA", "El día que viene después de hoy"], ["PIÑA", "Fruta tropical con corona de hojas"], ["ESTRELLA", "Brilla en el cielo de noche"]] },
    { name: "Naturaleza", clues: [["JARDÍN", "Lugar donde crecen las flores"], ["PINGÜINO", "Ave del hielo blanco y negro"], ["ÁRBOL", "Planta alta con tronco y ramas"], ["MONTAÑA", "Gran elevación natural del terreno"], ["OTOÑO", "Estación después del verano"], ["CAÑA", "Tallo largo y hueco"], ["ESPAÑA", "País de la península ibérica"], ["CABAÑA", "Casita rústica en el campo"]] },
  ],
};

export const flatClues = (themes: ClueTheme[]) => themes.flatMap((t) => t.clues);

// ---------------------------------------------------------------- import files
const csvEsc = (v: string) => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const wsCsv = (themes: Theme[], sep = ",") => ["Word", "Theme"].join(sep) + "\n" + themes.flatMap((t) => t.words.map((w) => [w, t.name].map(csvEsc).join(sep))).join("\n") + "\n";
export const wsPlain = (themes: Theme[]) => themes.map((t) => `${t.name}\n${t.words.join("\n")}`).join("\n\n") + "\n";
export const wsTsv = (themes: Theme[]) => themes.flatMap((t) => t.words.map((w) => `${t.name}\t${w}`)).join("\n") + "\n";
export const wsMd = (themes: Theme[]) => themes.map((t) => `## ${t.name}\n\n${t.words.map((w) => `- ${w}`).join("\n")}`).join("\n\n") + "\n";
export const cwCsv = (themes: ClueTheme[], sep = ",") => ["Word", "Clue", "Theme"].join(sep) + "\n" + themes.flatMap((t) => t.clues.map(([w, c]) => [w, c, t.name].map(csvEsc).join(sep))).join("\n") + "\n";
export const cwPlain = (themes: ClueTheme[]) => themes.map((t) => `${t.name}\n${t.clues.map(([w, c]) => `${w} - ${c}`).join("\n")}`).join("\n\n") + "\n";
export const cwTsv = (themes: ClueTheme[]) => themes.flatMap((t) => t.clues.map(([w, c]) => `${w}\t${c}\t${t.name}`)).join("\n") + "\n";
export const cwMd = (themes: ClueTheme[]) => themes.map((t) => `## ${t.name}\n\n${t.clues.map(([w, c]) => `- ${w} - ${c}`).join("\n")}`).join("\n\n") + "\n";
