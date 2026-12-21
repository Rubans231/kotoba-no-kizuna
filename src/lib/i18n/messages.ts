/**
 * Interface text. English is the source and the fallback: a key a language lacks shows in English.
 * Add a language by adding a column here and setting `ui: true` in languages.ts.
 */
type Table = Record<string, string>;

const en: Table = {
  'page.home': 'Home', 'page.add': 'Add', 'page.browse': 'Browse', 'page.decks': 'Decks', 'page.stats': 'Stats', 'page.profile': 'Profile',
  'page.chat': 'Chat', 'page.headmaster': 'Headmaster', 'page.subjects': 'Subjects', 'page.lecture': 'Lecture', 'page.homework': 'Homework',
  'page.gacha': 'Summon', 'page.shop': 'Shop', 'page.settings': 'Settings', 'page.commissions': 'Commissions', 'page.collection': 'Collection',
  'page.abilities': 'Abilities', 'page.studio': 'Studio', 'page.archive': 'Archive', 'page.sandbox': 'Sandbox',
  'go.to': 'Go to {page}',
  'settings.title': 'Settings',
  'settings.language': 'Language',
  'language.interface': 'Interface language',
  'language.interface.hint': 'Menus, page names and buttons. Pages not translated yet stay in English.',
  'language.model': 'Language of the model',
  'language.model.hint': 'What companions, the headmaster, lectures and homework write to you in. Languages you are learning are still taught in that language.',
  'language.model.chat': 'In the chat this applies to every language except Japanese and Chinese: its answer format cannot hold them in the translation fields.',
  'language.partial': 'Not translated yet: shown in English.',
  'lecture.english': 'Translation',
  'home.recall': 'Do you remember "{word}"?',
  'lecture.on': 'on', 'lecture.off': 'off',
};

const ja: Table = {
  'page.home': 'ホーム', 'page.add': '追加', 'page.browse': '一覧', 'page.decks': 'デッキ', 'page.stats': '統計', 'page.profile': 'プロフィール',
  'page.chat': 'チャット', 'page.headmaster': '校長', 'page.subjects': '科目', 'page.lecture': '講義', 'page.homework': '宿題',
  'page.gacha': '召喚', 'page.shop': 'ショップ', 'page.settings': '設定', 'page.commissions': '依頼', 'page.collection': 'コレクション',
  'page.abilities': 'アビリティ', 'page.studio': 'スタジオ', 'page.archive': 'アーカイブ', 'page.sandbox': 'サンドボックス',
  'go.to': '{page}へ移動',
  'settings.title': '設定',
  'settings.language': '言語',
  'language.interface': 'インターフェースの言語',
  'language.interface.hint': 'メニュー、ページ名、ボタン。まだ翻訳されていないページは英語のままです。',
  'language.model': 'モデルの言語',
  'language.model.hint': 'コンパニオン、校長、講義、宿題があなたに書く言語。学習中の言語は、その言語で教えられます。',
  'language.model.chat': 'チャットでは、日本語と中国語以外に適用されます。回答形式が翻訳欄に日本語を入れられないためです。',
  'language.partial': 'まだ翻訳されていません。英語で表示されます。',
  'lecture.english': '翻訳',
  'home.recall': '「{word}」の意味、覚えていますか？',
  'lecture.on': 'オン', 'lecture.off': 'オフ',
};

const es: Table = {
  'page.home': 'Inicio', 'page.add': 'Añadir', 'page.browse': 'Explorar', 'page.decks': 'Mazos', 'page.stats': 'Estadísticas', 'page.profile': 'Perfil',
  'page.chat': 'Chat', 'page.headmaster': 'Director', 'page.subjects': 'Asignaturas', 'page.lecture': 'Clase', 'page.homework': 'Tareas',
  'page.gacha': 'Invocar', 'page.shop': 'Tienda', 'page.settings': 'Ajustes', 'page.commissions': 'Encargos', 'page.collection': 'Colección',
  'page.abilities': 'Habilidades', 'page.studio': 'Estudio', 'page.archive': 'Archivo', 'page.sandbox': 'Laboratorio',
  'go.to': 'Ir a {page}',
  'settings.title': 'Ajustes',
  'settings.language': 'Idioma',
  'language.interface': 'Idioma de la interfaz',
  'language.interface.hint': 'Menús, nombres de páginas y botones. Las páginas sin traducir siguen en inglés.',
  'language.model': 'Idioma del modelo',
  'language.model.hint': 'En qué te escriben los compañeros, el director, las clases y las tareas. Los idiomas que aprendes se siguen enseñando en ese idioma.',
  'language.model.chat': 'En el chat se aplica a todos los idiomas salvo japonés y chino: su formato de respuesta no admite esos caracteres en las traducciones.',
  'language.partial': 'Aún sin traducir: se muestra en inglés.',
  'lecture.english': 'Traducción',
  'home.recall': '¿Recuerdas «{word}»?',
  'lecture.on': 'sí', 'lecture.off': 'no',
};

const fr: Table = {
  'page.home': 'Accueil', 'page.add': 'Ajouter', 'page.browse': 'Parcourir', 'page.decks': 'Paquets', 'page.stats': 'Statistiques', 'page.profile': 'Profil',
  'page.chat': 'Chat', 'page.headmaster': 'Directeur', 'page.subjects': 'Matières', 'page.lecture': 'Cours', 'page.homework': 'Devoirs',
  'page.gacha': 'Invocation', 'page.shop': 'Boutique', 'page.settings': 'Réglages', 'page.commissions': 'Commandes', 'page.collection': 'Collection',
  'page.abilities': 'Capacités', 'page.studio': 'Studio', 'page.archive': 'Archives', 'page.sandbox': 'Bac à sable',
  'go.to': 'Aller à {page}',
  'settings.title': 'Réglages',
  'settings.language': 'Langue',
  'language.interface': "Langue de l'interface",
  'language.interface.hint': "Menus, noms des pages et boutons. Les pages non traduites restent en anglais.",
  'language.model': 'Langue du modèle',
  'language.model.hint': "La langue dans laquelle les compagnons, le directeur, les cours et les devoirs vous écrivent. Les langues que vous apprenez restent enseignées dans cette langue.",
  'language.model.chat': "Dans le chat, cela vaut pour toutes les langues sauf le japonais et le chinois : son format de réponse ne les accepte pas dans les traductions.",
  'language.partial': 'Pas encore traduit : affiché en anglais.',
  'lecture.english': 'Traduction',
  'home.recall': 'Te souviens-tu de « {word} » ?',
  'lecture.on': 'oui', 'lecture.off': 'non',
};

const de: Table = {
  'page.home': 'Start', 'page.add': 'Hinzufügen', 'page.browse': 'Durchsuchen', 'page.decks': 'Stapel', 'page.stats': 'Statistik', 'page.profile': 'Profil',
  'page.chat': 'Chat', 'page.headmaster': 'Schulleiter', 'page.subjects': 'Fächer', 'page.lecture': 'Unterricht', 'page.homework': 'Hausaufgaben',
  'page.gacha': 'Beschwören', 'page.shop': 'Laden', 'page.settings': 'Einstellungen', 'page.commissions': 'Aufträge', 'page.collection': 'Sammlung',
  'page.abilities': 'Fähigkeiten', 'page.studio': 'Studio', 'page.archive': 'Archiv', 'page.sandbox': 'Sandkasten',
  'go.to': 'Gehe zu {page}',
  'settings.title': 'Einstellungen',
  'settings.language': 'Sprache',
  'language.interface': 'Sprache der Oberfläche',
  'language.interface.hint': 'Menüs, Seitennamen und Schaltflächen. Seiten ohne Übersetzung bleiben englisch.',
  'language.model': 'Sprache des Modells',
  'language.model.hint': 'In welcher Sprache Begleiter, Schulleiter, Unterricht und Hausaufgaben dir schreiben. Sprachen, die du lernst, werden weiter in dieser Sprache unterrichtet.',
  'language.model.chat': 'Im Chat gilt das für alle Sprachen außer Japanisch und Chinesisch: Das Antwortformat nimmt sie in den Übersetzungsfeldern nicht an.',
  'language.partial': 'Noch nicht übersetzt: wird englisch angezeigt.',
  'lecture.english': 'Übersetzung',
  'home.recall': 'Erinnerst du dich an „{word}“?',
  'lecture.on': 'an', 'lecture.off': 'aus',
};

export const MESSAGES: Record<string, Table> = { en, ja, es, fr, de };

/** `{name}` in a message is replaced from `vars`. */
export function translate(code: string, key: string, vars?: Record<string, string>): string {
  const text = MESSAGES[code]?.[key] ?? en[key] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '') : text;
}
