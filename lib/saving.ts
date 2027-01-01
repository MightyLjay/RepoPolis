// Finds the files that save a project's data: what connects to the database, what the data looks like, and what reads and
// writes it. "How is data saved?" is about them, and not about "store.js", which a page keeps in memory until you close it.
import { isSupporting, isTest } from "./files.ts";
import type { RepoFile, RepoMap } from "./types.ts";
import { type Saves, savesOf } from "./sql.ts";
import { cutAtCapitals, nameOfFile } from "./words.ts";

export interface Saving {
  /** How much the file tells about it: usually 1. */
  tells: number;
  /** "It reads and writes the data." */
  does: string;
}

const CONNECTS = "It connects the code to the database.", DESCRIBES = "It describes what the data looks like.", WORKS = "It works with the database.", ON_DEVICE = "It works with what's kept on the device itself.";
/** What such a file does, by the last word of its name, or else of the folder it's in. */
const JOBS: [name: RegExp, does: string][] = [
  [/^(connections?|connect|dbconnect|dbconnection|conn)$/, CONNECTS],
  [/^(models?|entity|entities|schemas?)$/, DESCRIBES],
  [/^(repository|repositories|repo|repos|dao|daos)$/, "It reads and writes the data."],
];
/** Packages that a file only uses to save something, and to get it back. */
const DATABASES: Record<string, RegExp> = {
  javascript: /^((node|bun):sqlite|kysely|mongoose|mongodb|mysql2?|pg|pg-promise|postgres|sqlite3|better-sqlite3|mssql|oracledb|sequelize|knex|typeorm|objection|@mikro-orm\/.+|@prisma\/client|drizzle-orm|redbean-node|@nestjs\/(typeorm|mongoose|sequelize)|@libsql\/client|@neondatabase\/serverless|@vercel\/postgres|@planetscale\/database|@electric-sql\/pglite|@supabase\/supabase-js|(node-|react-native-)?appwrite|@react-native-firebase\/(firestore|database)|nedb|lowdb|dexie|idb|idb-keyval|localforage|expo-sqlite|@react-native-async-storage\/async-storage)(\/.+)?$/,
  python: /^(sqlite3|sqlalchemy|flask_sqlalchemy|sqlmodel|pymongo|motor|mongoengine|flask_pymongo|psycopg2?|asyncpg|aiosqlite|aiosql|aiomysql|pymysql|MySQLdb|mysql|flask_mysqldb|peewee|tortoise|pony|supabase|duckdb)\b/,
  java: /^(java\.sql|javax\.sql|(jakarta|javax)\.persistence|org\.hibernate|org\.jooq|org\.mybatis|com\.mongodb|androidx\.room|android\.database|io\.realm)\b/,
  go: /^(database\/sql|modernc\.org\/sqlite|gorm\.io\/.+|go\.mongodb\.org\/.+|github\.com\/(jinzhu\/gorm|jmoiron\/sqlx|jackc\/pgx|mattn\/go-sqlite3|go-sql-driver\/mysql|lib\/pq|uptrace\/bun)(\/.+)?)$/,
  rust: /^(diesel|diesel_async|sqlx|sea_orm|rusqlite|mongodb|tokio_postgres|deadpool_postgres|r2d2_\w+)$/,
  c_sharp: /^(Npgsql|Dapper|MongoDB|SQLite|MySql)\b/,
  swift: /^(CoreData|SwiftData|RealmSwift|GRDB|SQLite)$/,
  dart: /^(sqflite(_\w+)?|sqlite3|sqlite_async|cloud_firestore|firebase_database|hive(_ce)?(_flutter)?|isar(_\w+)?|drift(_flutter)?|moor(_flutter)?|floor|objectbox|realm(_dart)?|sembast(_\w+)?|mongo_dart|postgres|mysql1|mysql_client|supabase(_flutter)?|shared_preferences|get_storage)$/,
};
/** These only keep small things under a name, on the phone or in the browser: a few settings, and in a small app all there is. */
const KEEPS_ON_DEVICE = /^(shared_preferences|get_storage|localforage|idb-keyval|@react-native-async-storage\/async-storage)$/;
/** Of these only the whole name says it: an app can use Firebase for its database, or only to log people in. */
const DATABASES_OF_FIREBASE = /^@?firebase\/(firestore|database)(\/|$)/;
/** An editor adds "import java.sql.Struct" by itself when someone writes "struct", and a date isn't a database yet. */
const ONLY_A_TYPE = /^java\.sql\.(Struct|Array|Ref|Date|Time|Timestamp|Types)$/;
/** In C# and Visual Basic only a longer name says it: "System.Data.SqlClient". */
const DATABASES_OF_NET = /^(System\.Data\.(SqlClient|OleDb|Odbc|SQLite|SqlServerCe|OracleClient)|Microsoft\.Data\.Sql\w+|MySql\.Data|MySqlConnector|Oracle\.(ManagedDataAccess|DataAccess)|Npgsql|Dapper|MongoDB)\b/i;
/** Frameworks with a database of their own, which their files don't name. There the place of a file tells, or its name. */
const BY_PLACE: Record<string, RegExp> = {
  python: /(^|\/)models(\.py|\/[^/]+\.py)$/,
  java: /(Repository|Dao|DAO|DaoImpl|DAOImpl)\.(java|kt)$/,
  c_sharp: /(Repository|DbContext|Dao|DAO)\.cs$|(^|[./])Data\/[^/]*Context\.cs$/,
  php: /(^|\/)[Mm]odels\/.+\.php$|(_model|_Model|Repository)\.php$/,
  ruby: /(^|\/)app\/models\/.+\.rb$/,
};
/** The tables of the database, for Prisma, Rails and others. */
const TABLES = /(^|\/)(schema\.(prisma|sql|rb)|structure\.sql)$/;
/** These fill a database once, or change it step by step, or tell what went wrong. */
const NOW_AND_THEN = /(^|[/_.-])(migrations?|migrate|migrator|seeds?|seeders?|fixtures?|concerns|mocks?|fakes?|populate\w*)([/_.-]|$)|(seed|seeder|initiali[sz]er|exception|error)\.\w+$|(^|\/)(Test|Mock)[A-Z]/i;
/** "db.ts" and "dbConnection.js" are about the database, when other files show that there is one. */
const NAMED_SO = /^(db|database|mongo|mongodb|mongoose|prisma|sql)$|^(db|database)[-_ ]?(conn|con|connect|connection|config|helper|util|utils|manager|handler|context|provider|service|client)$|^connect\b.*\b(db|database|mongo)$/;
/** Small projects often keep everything in a file. What's called a database does that when it uses these, and nothing that could send the data somewhere else. */
const IN_A_FILE: Record<string, [writes: RegExp, tools: RegExp]> = {
  javascript: [/^(node:)?fs(\/promises|-extra)?$|^lowdb\b/, /^(node:)?(fs|path|url|os|util|crypto|events)(\/promises|-extra)?$|^lowdb\b|^(uuid|nanoid|lodash)$/],
  python: [/^(json|pickle|csv|shelve|tinydb)\b/, /^(json|pickle|csv|shelve|tinydb|os|sys|io|re|pathlib|shutil|tempfile|datetime|time|uuid|typing|dataclasses|collections|threading|logging|copy|hashlib|random|functools|contextlib|enum|abc|__future__)\b/],
  java: [/^java\.(io|nio)\b/, /^java\.(io|nio|util|time|text|math|lang)\b/],
};
/** Someone runs these once, or to see if it works. */
const ONCE = /(^|\/)scripts?\/[^/]+\.(py|[cm]?[jt]s|rb|dart)$|(^|\/)(jest|vitest)[.-]setup\.\w+$|(^|\/)((test|debug|backfill|dump|fix)[-_]|(check|count|show|drop|clear|reset)[-_]?(db|database|conn(ection)?|tables?|schema|columns?)(?![a-z]))[^/]*$/;

/** In Java a class with these describes what's saved: an owner, a pet. Unless its name says that it does something. */
const ENTITY = /^((jakarta|javax)\.persistence|org\.hibernate|androidx\.room)\b/m;
const WORKS_FOR = /(Service|Servlet|Controller|Config|Configuration|Manager|Util|Utils|Helper|Factory|Listener|Main|App|Application|Test)(Impl)?$/;

/** In "folder_repository_impl.dart" nothing says which database it is, only the "database.dart" that it uses. */
const NAMED_FOR_DATA = /(repository|repo|dao|data_?source)(_?impl)?$/i;

/** "It adds to the table scores." */
const writes = ({ how, tables }: Saves) =>
  tables.length > 2 ? `It ${how} ${tables.length} tables of the database.` : `It ${how} the table${tables.length > 1 ? "s" : ""} ${tables.join(" and ")}.`;
/** Cutting a name into words takes longest, so most files are out before that. */
const isCalledDatabase = (name: string) => /db|database|mongo|prisma|sql/i.test(name) && NAMED_SO.test(cutAtCapitals(name).toLowerCase());
const hasOnlyItsTypes = ({ imports }: RepoFile) => {
  const fromSql = imports.filter((name) => name.startsWith("java.sql"));
  return fromSql.length > 0 && fromSql.every((name) => ONLY_A_TYPE.test(name));
};
const lastWord = (name: string) => cutAtCapitals(name).toLowerCase().split(/[^a-z0-9]+/).filter((word) => word && word !== "impl").at(-1) ?? "";
const languageOf = ({ language }: RepoFile) => ({ typescript: "javascript", tsx: "javascript", kotlin: "java" })[language as string] ?? language;

/** The files that have a part in saving data. Empty for a project that keeps nothing, or that we can't tell it of. */
export function savingFiles(map: RepoMap): Map<string, Saving> {
  const saving = new Map<string, Saving>(), onDevice = new Set<string>();
  for (const file of map.files) {
    const { path, web } = file, saves = savesOf(file);
    if (!file.bytes || file.made || file.library || /\.d\.[cm]?ts$/.test(path) || isSupporting(path) || isTest(path)) continue;
    const language = languageOf(file), packages = DATABASES[language], name = nameOfFile(path).replace(/\.\w+$/, "");
    const isNamedSo = isCalledDatabase(name);
    // A part of the screen in "editor.tsx" only takes the type of a post from the database.
    const add = (does: string, tells = 1) => saving.set(path, { does, tells: NOW_AND_THEN.test(path) ? 0.2 : /\.[jt]sx$/.test(path) ? 0.3 : isNamedSo ? 1.3 : tells });
    if (TABLES.test(path)) add("It lists the tables of the database.");
    else if (web?.is === "connection") add(CONNECTS, 1.3);
    else if ((packages && file.external.some((name) => packages.test(name) && !(name === "java.sql" && hasOnlyItsTypes(file)))) || (language === "javascript" && file.imports.some((name) => DATABASES_OF_FIREBASE.test(name))) || (/^(c_sharp|visual_basic)$/.test(language) && file.imports.some((name) => DATABASES_OF_NET.test(name))) || BY_PLACE[language]?.test(path)) {
      const used = packages ? file.external.filter((name) => packages.test(name)) : [], isOnDevice = used.length > 0 && used.every((name) => KEEPS_ON_DEVICE.test(name)) && !file.imports.some((name) => DATABASES_OF_FIREBASE.test(name));
      if (isOnDevice) onDevice.add(path);
      const does = [name, path.split("/").at(-2) ?? ""].map((word) => JOBS.find(([job]) => job.test(lastWord(word)))?.[1]).find(Boolean)
        ?? (isOnDevice ? ON_DEVICE : isNamedSo || lastWord(name) === "database" ? CONNECTS : saves ? writes(saves) : ENTITY.test(file.external.join("\n")) && !WORKS_FOR.test(name) ? DESCRIBES : WORKS);
      add(does, does === WORKS || does === ON_DEVICE ? 0.8 : does === DESCRIBES ? 0.9 : does === CONNECTS ? 1.3 : 1);
    } else if (saves) add(writes(saves), 0.8);
  }
  if (saving.size) for (const file of map.files) {
    if (!saving.has(file.path) && file.parsedBy !== "none" && file.bytes && !file.made && !file.library && isCalledDatabase(nameOfFile(file.path).replace(/\.\w+$/, "")) && !isSupporting(file.path) && !isTest(file.path)) saving.set(file.path, { does: WORKS, tells: 1.1 });
  }
  // A repository uses a data source, and that one uses the database. Without a name of its own, a file only passes others on.
  const named = saving.size ? map.files.filter((f) => !saving.has(f.path) && f.symbols?.length && !f.made && !f.library && NAMED_FOR_DATA.test(nameOfFile(f.path).replace(/\.\w+$/, "")) && !isSupporting(f.path) && !isTest(f.path) && !NOW_AND_THEN.test(f.path)) : [];
  for (let step = 0; step < 2 && named.length; step++) {
    const names = new Set(named.map((f) => f.path));
    for (const path of new Set(map.edges.filter((e) => e.type === "import" && names.has(e.from) && saving.has(e.to) && !onDevice.has(e.to)).map((e) => e.from))) saving.set(path, { does: "It reads and writes the data.", tells: 1 });
  }
  if (!saving.size) for (const file of map.files) {
    const [writes, tools] = IN_A_FILE[languageOf(file)] ?? [];
    if (writes && file.external.every((name) => tools!.test(name)) && !file.made && !file.library && isCalledDatabase(nameOfFile(file.path).replace(/\.\w+$/, "")) && !isSupporting(file.path) && !isTest(file.path) && !ONCE.test(file.path) && file.external.some((name) => writes.test(name))) saving.set(file.path, { does: "It keeps the data in a file.", tells: 1.3 });
  }
  // A screen shows what "db/category.dart" got for it, a script changes the data once, and a phone keeps a few settings itself. The files that do the saving every day say more.
  const isBeside = ({ path, onScreen }: RepoFile) => onScreen === "window" || onScreen === "screen" || ONCE.test(path) || onDevice.has(path), savers = map.files.filter((f) => saving.has(f.path));
  if (savers.some((f) => !isBeside(f) && saving.get(f.path)!.tells > 0.5)) for (const f of savers) if (isBeside(f)) saving.get(f.path)!.tells *= 0.4;
  return saving;
}
