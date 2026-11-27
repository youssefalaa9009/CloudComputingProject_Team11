const { neon } = require('@neondatabase/serverless');

let sql;

function query(text, params = []) {
  if (!sql) sql = neon(process.env.DATABASE_URL);
  return sql.query(text, params);
}

module.exports = { query };
