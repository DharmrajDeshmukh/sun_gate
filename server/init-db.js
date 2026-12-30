import { DB_PATH, getDb } from './db.js';

const db = getDb();
const paperCount = db.prepare('SELECT COUNT(*) as cnt FROM papers').get().cnt;
const questionCount = db.prepare('SELECT COUNT(*) as cnt FROM questions').get().cnt;
const attemptCount = db.prepare('SELECT COUNT(*) as cnt FROM attempts').get().cnt;

console.log(`[sun_gate] SQLite ready at ${DB_PATH}`);
console.log(`[sun_gate] Papers: ${paperCount} | Questions: ${questionCount} | Attempts: ${attemptCount}`);
db.close();
