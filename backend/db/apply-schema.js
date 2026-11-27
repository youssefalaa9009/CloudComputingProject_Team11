require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const db = require('../shared/db');

async function main() {
  const folder = path.join(__dirname, 'schema');
  const files = fs.readdirSync(folder).sort();

  for (const file of files) {
    if (!file.endsWith('.sql')) continue;

    const lines = fs.readFileSync(path.join(folder, file), 'utf8').split('\n');
    const sqlLines = [];
    for (const line of lines) {
      if (!line.trim().startsWith('--')) {
        sqlLines.push(line);
      }
    }

    const statements = sqlLines.join('\n').split(';');
    let count = 0;
    for (const statement of statements) {
      if (statement.trim() !== '') {
        await db.query(statement);
        count++;
      }
    }
    console.log('applied ' + file + ' (' + count + ' statements)');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
