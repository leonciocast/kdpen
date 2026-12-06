/**
 * Real starter word lists for the sixteen themes in the guided "Choose a theme" step (4 categories x 4 themes).
 * The theme cards describe themselves with the first words of these lists, in the book language, so a Spanish
 * book shows Spanish words. Every word is a real word that fits a puzzle grid: the tests run each one through the
 * same word pipeline and blocklist as typed and AI words. The theme names themselves stay English (they are labels in
 * the app, which stays English); only what is printed in the book follows the book language.
 */
import type { WordsLang } from "@/lib/wordsLang";

export const THEME_WORDS: Record<string, Record<WordsLang, string[]>> = {
  Christmas: {
    en: ["Reindeer", "Snowman", "Stocking", "Ornament", "Sleigh", "Carols"],
    es: ["Reno", "Trineo", "Villancicos", "Nochebuena", "Adorno", "Estrella"],
  },
  Halloween: {
    en: ["Pumpkin", "Ghost", "Witch", "Costume", "Cobweb", "Lantern"],
    es: ["Calabaza", "Fantasma", "Bruja", "Disfraz", "Telaraña", "Murciélago"],
  },
  Summer: {
    en: ["Beach", "Sunshine", "Picnic", "Swimming", "Seashell", "Lemonade"],
    es: ["Playa", "Helado", "Picnic", "Natación", "Sombrilla", "Limonada"],
  },
  Thanksgiving: {
    en: ["Turkey", "Harvest", "Gravy", "Cranberry", "Family", "Grateful"],
    es: ["Pavo", "Cosecha", "Familia", "Gratitud", "Arándano", "Mesa"],
  },
  Gardening: {
    en: ["Seeds", "Trowel", "Compost", "Blossom", "Soil", "Greenhouse"],
    es: ["Semillas", "Pala", "Abono", "Flores", "Tierra", "Invernadero"],
  },
  Cooking: {
    en: ["Recipe", "Whisk", "Simmer", "Oven", "Spice", "Apron"],
    es: ["Receta", "Batidor", "Hervir", "Horno", "Especias", "Delantal"],
  },
  Travel: {
    en: ["Passport", "Suitcase", "Airport", "Journey", "Compass", "Postcard"],
    es: ["Pasaporte", "Maleta", "Aeropuerto", "Viaje", "Brújula", "Postal"],
  },
  Sports: {
    en: ["Soccer", "Tennis", "Swimming", "Baseball", "Cycling", "Golf"],
    es: ["Fútbol", "Tenis", "Natación", "Béisbol", "Ciclismo", "Golf"],
  },
  "Ocean animals": {
    en: ["Whales", "Dolphins", "Sea turtles", "Octopus", "Seahorse", "Starfish"],
    es: ["Ballenas", "Delfines", "Tortugas marinas", "Pulpo", "Caballito de mar", "Estrella de mar"],
  },
  "Farm animals": {
    en: ["Cows", "Hens", "Ducks", "Tractor", "Goats", "Barn"],
    es: ["Vacas", "Gallinas", "Patos", "Tractor", "Ovejas", "Granero"],
  },
  Birds: {
    en: ["Robins", "Owls", "Eagles", "Hummingbirds", "Sparrow", "Parrot"],
    es: ["Petirrojos", "Búhos", "Águilas", "Colibríes", "Gorrión", "Loro"],
  },
  Dinosaurs: {
    en: ["Tyrannosaurus", "Triceratops", "Fossils", "Volcano", "Stegosaurus", "Raptor"],
    es: ["Tiranosaurio", "Triceratops", "Fósiles", "Volcán", "Estegosaurio", "Velociraptor"],
  },
  "Bible verses": {
    en: ["Psalms", "Proverbs", "Faith", "Blessing", "Shepherd", "Hope"],
    es: ["Salmos", "Proverbios", "Fe", "Bendición", "Pastor", "Esperanza"],
  },
  Gratitude: {
    en: ["Thankful", "Blessings", "Kindness", "Joy", "Appreciate", "Grace"],
    es: ["Agradecido", "Bendiciones", "Bondad", "Alegría", "Aprecio", "Gracia"],
  },
  Mindfulness: {
    en: ["Breathe", "Calm", "Meditation", "Stillness", "Peace", "Gentle"],
    es: ["Respirar", "Calma", "Meditación", "Quietud", "Paz", "Serenidad"],
  },
  Prayer: {
    en: ["Blessing", "Hymn", "Amen", "Candle", "Peace", "Faith"],
    es: ["Bendición", "Himno", "Amén", "Vela", "Paz", "Fe"],
  },
};

/** How many words a theme card shows. */
export const THEME_WORDS_SHOWN = 4;

/** "Whales, dolphins, sea turtles, octopus": the first words of the theme's real list, in the book language; "" for a theme without a list. */
export function themeDescription(theme: string, lang: WordsLang): string {
  const list = THEME_WORDS[theme]?.[lang];
  if (!list?.length) return "";
  return list
    .slice(0, THEME_WORDS_SHOWN)
    .map((w, i) => (i === 0 ? w : w.charAt(0).toLowerCase() + w.slice(1)))
    .join(", ");
}

/** The guided themes' names in Spanish, for anything printed in a Spanish book that Booktol has to write itself (fallback titles). */
export const THEME_NAMES_ES: Record<string, string> = {
  Christmas: "Navidad",
  Halloween: "Halloween",
  Summer: "Verano",
  Thanksgiving: "Acción de Gracias",
  Gardening: "Jardinería",
  Cooking: "Cocina",
  Travel: "Viajes",
  Sports: "Deportes",
  "Ocean animals": "Animales del mar",
  "Farm animals": "Animales de granja",
  Birds: "Aves",
  Dinosaurs: "Dinosaurios",
  "Bible verses": "Versículos bíblicos",
  Gratitude: "Gratitud",
  Mindfulness: "Atención plena",
  Prayer: "Oración",
};
/** A theme as printed in the book: a guided theme in the book language, anything typed exactly as typed. */
export const themeName = (theme: string, lang: WordsLang) => (lang === "es" ? (THEME_NAMES_ES[theme] ?? theme) : theme);
