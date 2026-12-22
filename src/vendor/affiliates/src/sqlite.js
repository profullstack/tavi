import { sqlStore } from "./sql.js";
/** Rewrite $1..$n to positional `?`, expanding params in order of appearance. */
export function toPositional(sql, params) {
    const out = [];
    const text = sql.replace(/\$(\d+)/g, (_m, n) => {
        out.push(params[Number(n) - 1]);
        return '?';
    });
    return { sql: text, params: out.map((v) => (v === undefined ? null : v)) };
}
/** Store on a synchronous SQLite handle. Creates its tables (prefix `aff_`) on first use. */
export function sqliteStore(db, opts = {}) {
    const anyDb = db;
    const prep = typeof anyDb.query === 'function' ? (sql) => anyDb.query(sql) : (sql) => anyDb.prepare(sql);
    return sqlStore(async (sql, params) => {
        const { sql: text, params: args } = toPositional(sql, params);
        if (args.length === 0 && /^\s*CREATE\s/i.test(text)) {
            anyDb.exec(text);
            return [];
        }
        const st = prep(text);
        if (st.reader === false && st.run) {
            // better-sqlite3 refuses .all() on statements that return no rows
            st.run(...args);
            return [];
        }
        const rows = st.all(...args);
        return Array.isArray(rows) ? rows : [];
    }, opts);
}
