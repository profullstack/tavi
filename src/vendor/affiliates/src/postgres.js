import { sqlStore } from "./sql.js";
/** Store on Postgres. Creates its tables (prefix `aff_`) on first use. */
export function postgresStore(pool, opts = {}) {
    return sqlStore(async (sql, params) => {
        const res = await pool.query(sql, params.map((v) => (v === undefined ? null : v)));
        return res?.rows ?? [];
    }, opts, 'postgres');
}
